/**
 * Cross-platform (macOS / Windows / Linux) LAN & USB Tablet Cast Receiver for dsh-oh-my-finals.
 *
 * Transport & Real-Time Streaming:
 * - LAN Wi-Fi / USB Tethering (0.0.0.0:<port>, per-session random token, multi-IP aware)
 * - USB Direct Bridge via `adb reverse tcp:<port> tcp:<port>` (macOS & Windows, zero Wi-Fi)
 * - Server-Sent Events (SSE) push channel to DSH desktop UI so mid-stroke frames stream in real time
 *   (~160ms live throttled JPEG in RAM, lossless PNG persisted on stroke end / AI grade)
 *
 * Pro Tablet Companion Web App:
 * - World-space camera transform: 2-finger pinch-to-zoom (50%-400%) + pan + wheel zoom + zoom HUD
 * - Adjustable line/grid spacing (24-72px) with generous defaults (44px ruled / 36px grid)
 * - Dual-layer canvas: bottom paper layer is NEVER erased by strokes/erasers
 * - Mid-stroke real-time live sync (~5-6 FPS non-overlapping pump) + lossless final sync
 * - Auto browser fullscreen on first touch + dedicated Fullscreen & Immersive toolbar collapse
 * - Long-press to erase, whole-stroke & pixel eraser, continuous width slider, palm rejection,
 *   120Hz getCoalescedEvents + pressure sensitivity, highlighter, undo/redo, multi-page scratchpad
 */

import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir, networkInterfaces } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { makeQrSvg } from './qr.js'

const __castDir = dirname(fileURLToPath(import.meta.url))
const BUNDLED_BIN_DIR = join(__castDir, '..', 'bin', `${process.platform}-${process.arch}`)
const BUNDLED_BIN_ROOT = join(__castDir, '..', 'bin')
const MAX_FRAME_BYTES = 12 * 1024 * 1024
const IS_WIN = process.platform === 'win32'

function detectLanIps() {
  const nets = networkInterfaces()
  const ranked = []
  for (const [iface, addrs] of Object.entries(nets)) {
    if (!Array.isArray(addrs)) continue
    for (const a of addrs) {
      if (a.family !== 'IPv4' || a.internal) continue
      const ip = a.address
      if (ip.startsWith('169.254.')) continue
      let score = 0
      let kind = 'LAN'
      const low = iface.toLowerCase()
      if (/rndis|usb|bridge|ncm|ethernet/.test(low) || ip.startsWith('192.168.42.') || ip.startsWith('172.20.10.')) {
        kind = 'USB/共享'
        score += 22
      } else if (/^en[01]$|wi-?fi|wlan/.test(low)) {
        kind = 'Wi-Fi'
        score += 32
      } else if (/^en/.test(low)) {
        kind = '网卡'
        score += 15
      }
      if (ip.startsWith('192.168.')) score += 25
      else if (ip.startsWith('10.')) score += 20
      else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) score += 15
      if (/utun|tun|tap|veth|docker|wsl|vmware|vbox/.test(low)) {
        kind = '虚拟网卡'
        score -= 40
      }
      ranked.push({ iface, ip, kind, score })
    }
  }
  ranked.sort((a, b) => b.score - a.score)
  return ranked
}

function execText(cmd, args, timeout = 6000) {
  return new Promise((resolveExec) => {
    execFile(cmd, args, { timeout, maxBuffer: 512 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      resolveExec({
        ok: !err,
        stdout: String(stdout || ''),
        stderr: String(stderr || (err ? err.message : '')),
      })
    })
  })
}

export function findExecutable(baseName, extraPaths = []) {
  const exe = IS_WIN ? `${baseName}.exe` : baseName
  const pathDirs = String(process.env.PATH || '').split(IS_WIN ? ';' : ':').filter(Boolean)
  const candidates = [...extraPaths, ...pathDirs.map(d => join(d, exe))]
  for (const p of candidates) {
    if (p && existsSync(p)) return p
  }
  return null
}

function ensureBundledBinaryUnpacked(binPath) {
  if (existsSync(binPath)) return binPath
  const gzPath = `${binPath}.gz`
  if (!existsSync(gzPath)) return null
  try {
    const raw = gunzipSync(readFileSync(gzPath))
    const tmpPath = `${binPath}.tmp-${process.pid}`
    writeFileSync(tmpPath, raw)
    if (!IS_WIN) {
      try { chmodSync(tmpPath, 0o755) } catch {}
    }
    renameSync(tmpPath, binPath)
    if (!IS_WIN) {
      try { chmodSync(binPath, 0o755) } catch {}
    }
    return binPath
  } catch {
    return null
  }
}

export function findAdbBinary() {
  const home = homedir()
  const exe = IS_WIN ? 'adb.exe' : 'adb'
  const bundled = [join(BUNDLED_BIN_DIR, exe), join(BUNDLED_BIN_ROOT, exe)]
  for (const bp of bundled) {
    ensureBundledBinaryUnpacked(bp)
  }
  const extras = IS_WIN
    ? [
        ...bundled,
        join(process.env.LOCALAPPDATA || join(home, 'AppData', 'Local'), 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
        join(home, '.local', 'bin', 'adb.exe'),
        join(home, 'scoop', 'shims', 'adb.exe'),
        'C:\\platform-tools\\adb.exe',
      ]
    : [
        ...bundled,
        join(home, '.local', 'bin', 'adb'),
        join(home, 'bin', 'adb'),
        '/opt/homebrew/bin/adb',
        '/usr/local/bin/adb',
        join(home, 'Library', 'Android', 'sdk', 'platform-tools', 'adb'),
        join(home, 'Android', 'Sdk', 'platform-tools', 'adb'),
      ]
  return findExecutable('adb', extras)
}

export function getBundledBinInfo() {
  const adbPath = findAdbBinary()
  return {
    bundledDir: BUNDLED_BIN_DIR,
    adbPath,
    adbBundled: Boolean(adbPath && (adbPath.startsWith(BUNDLED_BIN_DIR) || adbPath.startsWith(BUNDLED_BIN_ROOT))),
  }
}

function readRawBody(req, maxBytes = MAX_FRAME_BYTES) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = []
    let total = 0
    req.on('data', (c) => {
      total += c.length
      if (total > maxBytes) {
        rejectBody(new Error('图片体积超过 12MB 限制'))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => resolveBody(Buffer.concat(chunks)))
    req.on('error', rejectBody)
  })
}

function parseDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/)
  if (!m) return null
  const mediaType = m[1] === 'image/jpg' ? 'image/jpeg' : m[1]
  const buffer = Buffer.from(m[2].replace(/\s+/g, ''), 'base64')
  return { mediaType, buffer }
}

function renderTabletCompanionHtml(token) {
  const safeToken = JSON.stringify(token)
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="theme-color" content="#18181b" />
<title>刷题 · 平板手写草稿纸</title>
<style>
  :root {
    --bar-bg: rgba(24, 24, 27, 0.92);
    --bar-bd: rgba(255, 255, 255, 0.12);
    --fg: #f4f4f6;
    --muted: #a1a1aa;
    --brand: #5686fe;
    --green: #4ed17e;
    --red: #f25a5a;
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; }
  html, body {
    margin: 0; padding: 0; height: 100%; width: 100%;
    background: #18181b; color: var(--fg);
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", system-ui, sans-serif;
    overflow: hidden; overscroll-behavior: none;
  }
  .app { position: relative; width: 100%; height: 100dvh; display: flex; flex-direction: column; overflow: hidden; }

  /* Full-bleed Dual-Layer Paper + Ink Stage */
  .stage { position: relative; flex: 1; min-height: 0; width: 100%; overflow: hidden; background: #fff; }
  canvas.layer { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  #paperLayer { pointer-events: none; z-index: 1; }
  #inkLayer { touch-action: none; cursor: crosshair; z-index: 2; }

  /* Top Floating Capsule Toolbar (collapsible in Immersive Mode!) */
  .dock-top {
    position: relative; z-index: 20;
    height: 50px; padding: 5px 10px;
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    background: var(--bar-bg); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
    border-bottom: 1px solid var(--bar-bd); flex-shrink: 0;
    transition: margin-top 0.2s ease, opacity 0.18s ease;
  }
  .app.immersive .dock-top { margin-top: -50px; opacity: 0; pointer-events: none; }

  .immersive-pill {
    position: fixed; top: 10px; right: 10px; z-index: 30;
    display: none; align-items: center; gap: 5px; padding: 4px 6px;
    border-radius: 99px; background: var(--bar-bg); backdrop-filter: blur(12px);
    border: 1px solid var(--bar-bd); box-shadow: 0 6px 20px rgba(0,0,0,0.35);
  }
  .app.immersive .immersive-pill { display: inline-flex; }

  .grp { display: flex; align-items: center; gap: 5px; min-width: 0; }
  .pill-seg {
    display: inline-flex; align-items: center; padding: 2px; border-radius: 9px;
    background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.08); gap: 2px;
  }
  .tbtn {
    height: 31px; min-width: 31px; padding: 0 8px; border-radius: 8px;
    border: 1px solid transparent; background: transparent; color: var(--muted);
    font-size: 12px; font-weight: 500; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center; gap: 4px;
    white-space: nowrap; transition: background 0.12s, color 0.12s, border-color 0.12s;
  }
  .tbtn:hover { color: var(--fg); background: rgba(255,255,255,0.08); }
  .tbtn.active { background: rgba(255,255,255,0.14); color: var(--fg); font-weight: 600; border-color: rgba(255,255,255,0.14); }
  .tbtn.brand { background: var(--brand); color: #fff; font-weight: 600; }
  .tbtn.cta { background: #f4f4f6; color: #151517; font-weight: 600; padding: 0 12px; }
  .tbtn:disabled { opacity: 0.35; pointer-events: none; }
  .tbtn svg { width: 14px; height: 14px; stroke: currentColor; fill: none; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; flex-shrink: 0; }

  .dot-live { width: 7px; height: 7px; border-radius: 50%; background: var(--green); flex-shrink: 0; transition: box-shadow 0.12s, background 0.12s; }
  .dot-live.syncing { background: var(--brand); box-shadow: 0 0 8px var(--brand); }

  .swatch {
    width: 21px; height: 21px; border-radius: 50%; border: 2px solid rgba(255,255,255,0.25);
    cursor: pointer; transition: transform 0.12s, border-color 0.12s; flex-shrink: 0; padding: 0;
  }
  .swatch.active { transform: scale(1.16); border-color: #fff; box-shadow: 0 0 0 2px var(--brand); }

  /* Floating Popovers */
  .popover {
    position: fixed; top: 56px; left: 50%; transform: translateX(-50%);
    z-index: 40; min-width: 268px; max-width: calc(100vw - 24px);
    padding: 12px 14px; border-radius: 13px;
    background: rgba(24, 24, 27, 0.96); backdrop-filter: blur(16px);
    border: 1px solid rgba(255,255,255,0.14); box-shadow: 0 14px 36px rgba(0,0,0,0.45);
    display: none; flex-direction: column; gap: 11px;
  }
  .popover.open { display: flex; }
  .pop-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 12.5px; color: var(--muted); }
  .slider-wrap { display: flex; align-items: center; gap: 10px; }
  input[type=range].omf-range { flex: 1; accent-color: var(--brand); height: 4px; cursor: pointer; }
  .dot-preview {
    width: 26px; height: 26px; border-radius: 8px; background: rgba(255,255,255,0.08);
    display: flex; align-items: center; justify-content: center; flex-shrink: 0;
  }
  .dot-preview span { border-radius: 50%; display: block; background: #fff; }

  /* Bottom-Right Floating Page Pill (Clean, Zero Zoom HUD or Hint Noise!) */
  .hud-right {
    position: fixed; bottom: 14px; right: 14px; z-index: 25;
    display: inline-flex; align-items: center;
  }
  .float-pill {
    display: inline-flex; align-items: center; gap: 3px; padding: 3px 6px;
    border-radius: 99px; background: var(--bar-bg); backdrop-filter: blur(12px);
    border: 1px solid var(--bar-bd); font-size: 12px; color: var(--fg);
    box-shadow: 0 6px 20px rgba(0,0,0,0.28);
  }
  .float-pill button {
    height: 26px; min-width: 26px; padding: 0 5px; border-radius: 99px; border: none;
    background: transparent; color: var(--muted); cursor: pointer; font-size: 13.5px;
    display: inline-flex; align-items: center; justify-content: center;
  }
  .float-pill button:hover { background: rgba(255,255,255,0.12); color: #fff; }
  .float-pill button:disabled { opacity: 0.3; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; }

  .erase-ring {
    position: fixed; z-index: 35; pointer-events: none;
    border-radius: 50%; border: 2px solid var(--red);
    background: rgba(242, 90, 90, 0.14);
    transform: translate(-50%, -50%); display: none;
  }

  .alt-panel {
    position: absolute; inset: 0; z-index: 15; overflow-y: auto;
    background: #151517; padding: 20px; display: none; flex-direction: column; gap: 14px; align-items: center;
  }
  .alt-panel.active { display: flex; }
  .card {
    width: 100%; max-width: 640px; border-radius: 14px;
    background: #1e1e21; border: 1px solid rgba(255,255,255,0.1);
    padding: 22px; display: flex; flex-direction: column; gap: 12px;
  }
  .preview-img { max-width: 100%; max-height: 55vh; border-radius: 10px; border: 1px solid rgba(255,255,255,0.1); display: none; object-fit: contain; background: #0d0d0f; }
  .codebox { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; background: #141416; border: 1px solid rgba(255,255,255,0.08); border-radius: 9px; padding: 10px 12px; word-break: break-all; color: #9ea3ad; user-select: text; -webkit-user-select: text; }

  .toast {
    position: fixed; top: 58px; left: 50%; transform: translateX(-50%); z-index: 50;
    background: rgba(20, 20, 23, 0.94); border: 1px solid rgba(255,255,255,0.16); color: #fff;
    padding: 6px 14px; border-radius: 99px; font-size: 12.5px; font-weight: 500;
    pointer-events: none; opacity: 0; transition: opacity 0.16s;
  }
  .toast.show { opacity: 1; }
  @media (max-width: 780px) {
    .hide-sm { display: none !important; }
    .dock-top { padding: 4px 6px; gap: 4px; }
    .tbtn { padding: 0 6px; font-size: 11.5px; }
  }
</style>
</head>
<body>
<div class="app" id="appRoot">
  <!-- Minimal Floating Capsule Toolbar -->
  <div class="dock-top">
    <div class="grp">
      <span class="dot-live" id="syncDot" title="实时同步已连接"></span>
      <div class="pill-seg">
        <button class="tbtn active" data-mode="draw">手写</button>
        <button class="tbtn" data-mode="upload">传图</button>
        <button class="tbtn hide-sm" data-mode="api">接口</button>
      </div>
      <div class="pill-seg" id="undoGrp">
        <button class="tbtn" id="btnUndo" title="撤销"><svg viewBox="0 0 24 24"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg></button>
        <button class="tbtn" id="btnRedo" title="重做"><svg viewBox="0 0 24 24"><path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7"/></svg></button>
      </div>
    </div>

    <div class="grp" id="drawCenterTools">
      <div class="pill-seg">
        <button class="tbtn active" id="toolPen" title="钢笔（点开调粗细）"><svg viewBox="0 0 24 24"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/></svg><span class="hide-sm" id="penSizeBadge">2.4</span></button>
        <button class="tbtn" id="toolHi" title="荧光笔"><svg viewBox="0 0 24 24"><path d="M9 11l-6 6v3h9l3-3"/><path d="M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/></svg></button>
        <button class="tbtn" id="toolEraser" title="橡皮（点开切换整笔/像素模式；书写时长按也可擦除）"><svg viewBox="0 0 24 24"><path d="M20 20H7L3 16a2 2 0 0 1 0-2.8L13.2 3a2 2 0 0 1 2.8 0l5 5a2 2 0 0 1 0 2.8L11.8 20"/></svg></button>
      </div>

      <div class="grp hide-sm">
        <button class="swatch active" data-col="#18181b" style="background:#18181b" title="墨黑"></button>
        <button class="swatch" data-col="#1d4ed8" style="background:#1d4ed8" title="深蓝"></button>
        <button class="swatch" data-col="#dc2626" style="background:#dc2626" title="朱红"></button>
        <button class="swatch" data-col="#15803d" style="background:#15803d" title="墨绿"></button>
        <button class="swatch" data-col="#7c3aed" style="background:#7c3aed" title="批注紫"></button>
      </div>

      <button class="tbtn" id="btnPaper" title="切换纸张模板与行距/格距">纸张</button>
      <button class="tbtn" id="btnPalm" title="防误触：开启后触控笔写字、单指/双指可拖动画布与缩放">防误触</button>
      <button class="tbtn" id="btnClear" title="清空当前页"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg></button>
    </div>

    <div class="grp">
      <button class="tbtn" id="btnFullscreen" title="进入/退出浏览器全屏"><svg viewBox="0 0 24 24"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg><span class="hide-sm" id="fsLabel">全屏</span></button>
      <button class="tbtn" id="btnImmersive" title="收起顶部工具栏，专注书写"><svg viewBox="0 0 24 24"><polyline points="18 15 12 9 6 15"/></svg></button>
      <button class="tbtn cta" id="btnGrade">发给 AI 判题</button>
    </div>
  </div>

  <!-- Immersive Mode Floating Corner Restore Pill -->
  <div class="immersive-pill">
    <button class="tbtn" id="btnExitImmersive" style="height:26px">展开工具栏</button>
    <button class="tbtn cta" id="btnGradeMini" style="height:26px;padding:0 10px">AI 判题</button>
  </div>

  <!-- Tool Size / Color / Eraser Popover -->
  <div class="popover" id="toolPopover">
    <div class="pop-row">
      <span id="popTitle" style="font-weight:600;color:#fff">钢笔粗细</span>
      <span id="popVal" class="mono" style="color:#fff">2.4 px</span>
    </div>
    <div class="slider-wrap">
      <input type="range" class="omf-range" id="sizeSlider" min="0.8" max="12" step="0.2" value="2.4" />
      <div class="dot-preview"><span id="sizePreviewDot" style="width:6px;height:6px"></span></div>
    </div>
    <div class="pop-row" id="penPresetRow">
      <button class="tbtn" data-preset="1.4" style="flex:1;background:rgba(255,255,255,0.06)">极细 1.4</button>
      <button class="tbtn" data-preset="2.4" style="flex:1;background:rgba(255,255,255,0.06)">标准 2.4</button>
      <button class="tbtn" data-preset="4.2" style="flex:1;background:rgba(255,255,255,0.06)">加粗 4.2</button>
    </div>
    <div class="pop-row" style="justify-content:flex-start;gap:10px">
      <span style="font-size:12px">颜色</span>
      <button class="swatch" data-col="#18181b" style="background:#18181b"></button>
      <button class="swatch" data-col="#1d4ed8" style="background:#1d4ed8"></button>
      <button class="swatch" data-col="#dc2626" style="background:#dc2626"></button>
      <button class="swatch" data-col="#15803d" style="background:#15803d"></button>
      <button class="swatch" data-col="#7c3aed" style="background:#7c3aed"></button>
      <button class="swatch" data-col="#ea580c" style="background:#ea580c"></button>
    </div>
    <div class="pop-row" id="eraserModeRow" style="display:none">
      <span>擦除模式</span>
      <div class="pill-seg">
        <button class="tbtn active" id="erStroke" style="height:26px">整笔擦除</button>
        <button class="tbtn" id="erPixel" style="height:26px">像素局部擦</button>
      </div>
    </div>
    <div class="pop-row">
      <span>长按 0.45s 自动变橡皮</span>
      <button class="tbtn active" id="btnLongPressToggle" style="height:26px">已开启</button>
    </div>
    <div class="pop-row">
      <span>首次触屏自动全屏</span>
      <button class="tbtn active" id="btnAutoFsToggle" style="height:26px">已开启</button>
    </div>
  </div>

  <!-- Paper Template + Line/Grid Spacing Popover -->
  <div class="popover" id="paperPopover" style="min-width:268px">
    <div class="pop-row"><span style="font-weight:600;color:#fff">纸张模板（擦除不伤底纹）</span></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px">
      <button class="tbtn active" data-paper="ruled" style="background:rgba(255,255,255,0.08)">横线纸</button>
      <button class="tbtn" data-paper="grid" style="background:rgba(255,255,255,0.06)">方格纸</button>
      <button class="tbtn" data-paper="dot" style="background:rgba(255,255,255,0.06)">点阵纸</button>
      <button class="tbtn" data-paper="white" style="background:rgba(255,255,255,0.06)">纯白纸</button>
      <button class="tbtn" data-paper="cream" style="background:rgba(255,255,255,0.06)">米黄横线</button>
      <button class="tbtn" data-paper="dark" style="background:rgba(255,255,255,0.06)">暗夜黑板</button>
    </div>
    <div class="pop-row" style="margin-top:2px">
      <span>横线 / 方格间距</span>
      <span id="spacingVal" class="mono" style="color:#fff">44 px</span>
    </div>
    <div class="slider-wrap">
      <input type="range" class="omf-range" id="spacingSlider" min="24" max="76" step="2" value="44" />
    </div>
  </div>

  <!-- Dual-Layer World-Space Stage -->
  <div class="stage">
    <canvas id="paperLayer" class="layer"></canvas>
    <canvas id="inkLayer" class="layer"></canvas>

    <div class="alt-panel" id="panelUpload">
      <div class="card" style="text-align:center;align-items:center">
        <div style="font-size:15.5px;font-weight:600">上传截屏 / 拍草稿纸</div>
        <div style="font-size:13px;color:var(--muted)">在享做笔记 / 云记 / GoodNotes / 纸上写完大题后，直接选图或拍照传到电脑端判题。</div>
        <div class="grp" style="justify-content:center;gap:10px;margin-top:4px">
          <label class="tbtn cta" style="height:36px;padding:0 16px">选相册 / 截屏<input id="filePick" type="file" accept="image/*" style="display:none" /></label>
          <label class="tbtn" style="height:36px;padding:0 16px;background:rgba(255,255,255,0.1);color:#fff">直接拍照<input id="camPick" type="file" accept="image/*" capture="environment" style="display:none" /></label>
        </div>
        <img id="upPreview" class="preview-img" alt="预览" />
      </div>
    </div>

    <div class="alt-panel" id="panelApi">
      <div class="card">
        <div style="font-size:14.5px;font-weight:600">自动化推图接口（Tasker / MacroDroid / iOS 快捷指令）</div>
        <div style="font-size:13px;color:var(--muted)">直接 HTTP POST 图片到此地址即可实时投屏；末尾加 <code>&amp;grade=1</code> 自动触发 AI 判题：</div>
        <div class="codebox" id="apiEndpoint"></div>
        <button class="tbtn cta" id="btnCopyApi" style="align-self:flex-start">复制接口地址</button>
      </div>
    </div>
  </div>

  <!-- Bottom-Right Floating Page Pill (Zoom HUD & Hint Text Removed!) -->
  <div class="hud-right" id="hudRight">
    <div class="float-pill">
      <button id="btnPrevPage" title="上一页">‹</button>
      <span id="pageLabel" class="mono" style="padding:0 5px">1 / 1</span>
      <button id="btnNextPage" title="下一页">›</button>
      <button id="btnAddPage" title="新增一页">+</button>
    </div>
  </div>
</div>

<div class="erase-ring" id="eraseRing"></div>
<div class="toast" id="toast"></div>

<script>
const TOKEN = ${safeToken};
const FRAME_URL = location.origin + '/frame?t=' + encodeURIComponent(TOKEN);
const STORAGE_KEY = 'omf_pad_v3_pages';
document.getElementById('apiEndpoint').textContent = 'POST ' + FRAME_URL;

const toastEl = document.getElementById('toast');
let toastTimer = null;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2000);
}

const appRoot = document.getElementById('appRoot');
const paperCanvas = document.getElementById('paperLayer');
const inkCanvas = document.getElementById('inkLayer');
const pCtx = paperCanvas.getContext('2d');
const iCtx = inkCanvas.getContext('2d');
const eraseRing = document.getElementById('eraseRing');
const syncDot = document.getElementById('syncDot');

const PAPER_LABELS = { ruled: '横线纸', grid: '方格纸', dot: '点阵纸', white: '纯白纸', cream: '米黄横线', dark: '暗夜黑板' };

let state = {
  mode: 'draw',
  tool: 'pen',
  eraserMode: 'stroke',
  longPressErase: true,
  autoFullscreen: true,
  palmRejection: false,
  paper: 'ruled',
  paperSpacing: 44,     // generous default line/grid spacing (user-adjustable 24..76px!)
  color: '#18181b',
  penWidth: 2.4,
  hiWidth: 16,
  eraserWidth: 22,
  pages: [{ strokes: [], redo: [] }],
  pageIdx: 0,
};

// World-space Camera (enables buttery pinch-to-zoom & pan on any tablet!)
let cam = { x: 0, y: 0, scale: 1 };
const MIN_SCALE = 0.5, MAX_SCALE = 4.0;

try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  if (saved && Array.isArray(saved.pages) && saved.pages.length) {
    state.pages = saved.pages.map(pg => ({ strokes: Array.isArray(pg.strokes) ? pg.strokes : [], redo: [] }));
    state.pageIdx = Math.min(saved.pageIdx || 0, state.pages.length - 1);
    if (saved.paper && PAPER_LABELS[saved.paper]) state.paper = saved.paper;
    if (saved.paperSpacing) state.paperSpacing = Number(saved.paperSpacing) || 44;
    if (saved.penWidth) state.penWidth = Number(saved.penWidth) || 2.4;
    if (typeof saved.autoFullscreen === 'boolean') state.autoFullscreen = saved.autoFullscreen;
  }
} catch {}

function curPage() { return state.pages[state.pageIdx]; }

function saveLocal() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      paper: state.paper,
      paperSpacing: state.paperSpacing,
      penWidth: state.penWidth,
      autoFullscreen: state.autoFullscreen,
      pageIdx: state.pageIdx,
      pages: state.pages.map(pg => ({ strokes: pg.strokes.slice(-500) })),
    }));
  } catch {}
}

let viewW = 1, viewH = 1, dpr = 1;

function resizeCanvases() {
  const rect = inkCanvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  viewW = rect.width;
  viewH = rect.height;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  paperCanvas.width = inkCanvas.width = Math.round(viewW * dpr);
  paperCanvas.height = inkCanvas.height = Math.round(viewH * dpr);
  renderAll();
}

function screenToWorld(sx, sy) {
  return [(sx - cam.x) / cam.scale, (sy - cam.y) / cam.scale];
}

function setZoomAround(nextScale, pivotSx, pivotSy) {
  const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, nextScale));
  const wx = (pivotSx - cam.x) / cam.scale;
  const wy = (pivotSy - cam.y) / cam.scale;
  cam.scale = clamped;
  cam.x = pivotSx - wx * clamped;
  cam.y = pivotSy - wy * clamped;
  renderAll();
  triggerLiveSync();
}

function renderAll() {
  drawPaperLayer();
  redrawInkLayer();
}

// Shared Paper Background Renderer (used by both live canvas & multi-page export!)
function drawPaperOnCtx(ctx, w, h, camera) {
  const p = state.paper;
  const bgMap = {
    ruled: '#ffffff', grid: '#ffffff', dot: '#ffffff', white: '#ffffff',
    cream: '#fbf8f1', dark: '#161619',
  };
  ctx.fillStyle = bgMap[p] || '#ffffff';
  ctx.fillRect(0, 0, w, h);

  const stepWorld = p === 'grid' ? Math.max(20, state.paperSpacing - 6) : state.paperSpacing;
  const minWx = -camera.x / camera.scale;
  const maxWx = (w - camera.x) / camera.scale;
  const minWy = -camera.y / camera.scale;
  const maxWy = (h - camera.y) / camera.scale;

  ctx.save();
  ctx.translate(camera.x, camera.y);
  ctx.scale(camera.scale, camera.scale);

  if (p === 'ruled' || p === 'cream') {
    ctx.strokeStyle = p === 'cream' ? 'rgba(130, 118, 92, 0.24)' : 'rgba(100, 116, 139, 0.22)';
    ctx.lineWidth = 1 / camera.scale;
    const startY = Math.floor(minWy / stepWorld) * stepWorld;
    ctx.beginPath();
    for (let y = startY; y <= maxWy; y += stepWorld) { ctx.moveTo(minWx, y); ctx.lineTo(maxWx, y); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.18)';
    ctx.beginPath();
    ctx.moveTo(56, minWy); ctx.lineTo(56, maxWy);
    ctx.stroke();
  } else if (p === 'grid') {
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.19)';
    ctx.lineWidth = 1 / camera.scale;
    const startX = Math.floor(minWx / stepWorld) * stepWorld;
    const startY = Math.floor(minWy / stepWorld) * stepWorld;
    ctx.beginPath();
    for (let x = startX; x <= maxWx; x += stepWorld) { ctx.moveTo(x, minWy); ctx.lineTo(x, maxWy); }
    for (let y = startY; y <= maxWy; y += stepWorld) { ctx.moveTo(minWx, y); ctx.lineTo(maxWx, y); }
    ctx.stroke();
  } else if (p === 'dot') {
    ctx.fillStyle = 'rgba(100, 116, 139, 0.36)';
    const startX = Math.floor(minWx / stepWorld) * stepWorld;
    const startY = Math.floor(minWy / stepWorld) * stepWorld;
    const r = Math.max(1.1, 1.5 / Math.sqrt(camera.scale));
    for (let x = startX; x <= maxWx; x += stepWorld) {
      for (let y = startY; y <= maxWy; y += stepWorld) {
        ctx.fillRect(x - r * 0.5, y - r * 0.5, r, r);
      }
    }
  }
  ctx.restore();
}

// Paper Layer in World Coordinates (scales naturally when zooming & NEVER erased!)
function drawPaperLayer() {
  pCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawPaperOnCtx(pCtx, viewW, viewH, cam);
}

function effectiveInkColor(rawColor) {
  if (state.paper === 'dark' && (rawColor === '#18181b' || rawColor === '#111113')) return '#f4f4f6';
  return rawColor;
}

function drawSingleStroke(ctx, st) {
  const pts = st.pts;
  if (!pts || !pts.length) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (st.kind === 'pixel-erase') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.lineWidth = st.width;
  } else if (st.kind === 'highlighter') {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = st.color === '#18181b' ? '#facc15' : st.color;
    ctx.lineWidth = st.width;
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = effectiveInkColor(st.color);
    ctx.lineWidth = st.width;
  }

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0][0], pts[0][1], Math.max(0.5, st.width / 2), 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
    ctx.restore();
    return;
  }

  if (st.kind === 'pen' && pts[0].length >= 3) {
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1], p1 = pts[i];
      const pr = ((p0[2] || 0.5) + (p1[2] || 0.5)) * 0.5;
      ctx.lineWidth = Math.max(0.5, st.width * (0.55 + pr * 0.9));
      ctx.beginPath();
      if (i === 1) {
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
      } else {
        const prev = pts[i - 2];
        ctx.moveTo((prev[0] + p0[0]) / 2, (prev[1] + p0[1]) / 2);
        ctx.quadraticCurveTo(p0[0], p0[1], (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
      }
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1], cur = pts[i];
      ctx.quadraticCurveTo(prev[0], prev[1], (prev[0] + cur[0]) / 2, (prev[1] + cur[1]) / 2);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
    ctx.stroke();
  }
  ctx.restore();
}

function redrawInkLayer() {
  iCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  iCtx.clearRect(0, 0, viewW, viewH);
  iCtx.save();
  iCtx.translate(cam.x, cam.y);
  iCtx.scale(cam.scale, cam.scale);
  const strokes = curPage().strokes;
  for (let i = 0; i < strokes.length; i++) drawSingleStroke(iCtx, strokes[i]);
  iCtx.restore();
  updatePageUI();
}

function pointSegDistSq(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return (px - x1) * (px - x1) + (py - y1) * (py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const nx = x1 + t * dx, ny = y1 + t * dy;
  return (px - nx) * (px - nx) + (py - ny) * (py - ny);
}

function eraseWholeStrokesAtWorld(wx, wy, worldRadius) {
  const pg = curPage();
  let removed = false;
  const kept = [];
  for (const st of pg.strokes) {
    if (st.kind === 'pixel-erase') { kept.push(st); continue; }
    const pts = st.pts;
    let hit = false;
    const hitR2 = Math.pow(worldRadius + (st.width || 2) * 0.5, 2);
    if (pts.length === 1) {
      const dx = wx - pts[0][0], dy = wy - pts[0][1];
      if (dx * dx + dy * dy <= hitR2) hit = true;
    } else {
      for (let i = 1; i < pts.length; i++) {
        if (pointSegDistSq(wx, wy, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= hitR2) { hit = true; break; }
      }
    }
    if (hit) { removed = true; pg.redo.push(st); }
    else kept.push(st);
  }
  if (removed) { pg.strokes = kept; redrawInkLayer(); }
  return removed;
}

// ===== Auto Browser Fullscreen + Immersive Mode =====
let autoFsTried = false;
function isNativeFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}
function updateFsUI() {
  const on = isNativeFullscreen();
  document.getElementById('btnFullscreen').classList.toggle('active', on);
  document.getElementById('fsLabel').textContent = on ? '退全屏' : '全屏';
}
async function enterBrowserFullscreen(silent) {
  const el = document.documentElement;
  const fn = el.requestFullscreen || el.webkitRequestFullscreen;
  if (typeof fn === 'function') {
    try {
      await fn.call(el);
      updateFsUI();
      return true;
    } catch {
      if (!silent) toast('浏览器拦截了全屏，已切换为沉浸满屏');
    }
  } else if (!silent) {
    appRoot.classList.toggle('immersive');
    toast('已切换沉浸满屏（iPad Safari 点分享→添加到主屏幕可隐藏地址栏）');
  }
  return false;
}
async function toggleFullscreen() {
  if (isNativeFullscreen()) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (typeof exit === 'function') { try { await exit.call(document); } catch {} }
    updateFsUI();
  } else {
    await enterBrowserFullscreen(false);
  }
}
document.addEventListener('fullscreenchange', () => { updateFsUI(); setTimeout(resizeCanvases, 60); });
document.addEventListener('webkitfullscreenchange', () => { updateFsUI(); setTimeout(resizeCanvases, 60); });

// Auto-trigger fullscreen smoothly on the very first tap/pen gesture if enabled
function maybeAutoFullscreen() {
  if (!state.autoFullscreen || autoFsTried || isNativeFullscreen()) return;
  autoFsTried = true;
  enterBrowserFullscreen(true);
}

// ===== Multi-Touch Pinch-Zoom + Pan + Stylus Writing + Long-Press Erase =====
const activeTouches = new Map(); // pointerId -> { sx, sy }
let pinchState = null;           // { dist, midSx, midSy, startScale, startCamX, startCamY }
let panPointerId = null;         // 1-finger pan when palmRejection is ON
let panLast = null;

let drawPointerId = null;
let curStroke = null;
let longPressTimer = null;
let tempErasing = false;
let downScreenPt = null;
let movedBeyondHold = false;
let dirtyErase = false;

function closePopovers() {
  document.getElementById('toolPopover').classList.remove('open');
  document.getElementById('paperPopover').classList.remove('open');
}
function showEraseRing(clientX, clientY, r) {
  eraseRing.style.display = 'block';
  eraseRing.style.left = clientX + 'px';
  eraseRing.style.top = clientY + 'px';
  eraseRing.style.width = (r * 2) + 'px';
  eraseRing.style.height = (r * 2) + 'px';
}
function hideEraseRing() { eraseRing.style.display = 'none'; }

function screenPtOf(e) {
  const r = inkCanvas.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}

function cancelActiveDraw() {
  clearTimeout(longPressTimer);
  hideEraseRing();
  // Remove tiny accidental dot if user placed 2nd finger immediately for pinch-zoom
  if (curStroke && curStroke.pts.length <= 4 && curPage().strokes[curPage().strokes.length - 1] === curStroke) {
    curPage().strokes.pop();
    redrawInkLayer();
  }
  drawPointerId = null;
  curStroke = null;
  tempErasing = false;
}

function beginPinchIfTwoTouches() {
  if (activeTouches.size < 2) return false;
  cancelActiveDraw();
  panPointerId = null;
  const pts = Array.from(activeTouches.values());
  const dx = pts[1].sx - pts[0].sx, dy = pts[1].sy - pts[0].sy;
  pinchState = {
    dist: Math.hypot(dx, dy) || 1,
    midSx: (pts[0].sx + pts[1].sx) / 2,
    midSy: (pts[0].sy + pts[1].sy) / 2,
    startScale: cam.scale,
    startCamX: cam.x,
    startCamY: cam.y,
  };
  return true;
}

inkCanvas.addEventListener('pointerdown', (e) => {
  closePopovers();
  maybeAutoFullscreen();
  e.preventDefault();
  try { inkCanvas.setPointerCapture(e.pointerId); } catch {}

  const [sx, sy] = screenPtOf(e);

  // Track touch pointers for 2-finger pinch-zoom & pan (always works, even with palmRejection ON!)
  if (e.pointerType === 'touch') {
    activeTouches.set(e.pointerId, { sx, sy });
    if (activeTouches.size >= 2) {
      beginPinchIfTwoTouches();
      return;
    }
    // When palmRejection (stylus-only writing) is ON, 1 finger pans the sheet effortlessly!
    if (state.palmRejection) {
      panPointerId = e.pointerId;
      panLast = { sx, sy };
      return;
    }
  }

  if (pinchState || drawPointerId !== null) return;
  drawPointerId = e.pointerId;
  downScreenPt = [sx, sy];
  movedBeyondHold = false;
  dirtyErase = false;

  const [wx, wy] = screenToWorld(sx, sy);
  const pr = (e.pointerType === 'pen' && e.pressure > 0 && e.pressure <= 1) ? e.pressure : 0.5;
  const barrelEraser = (e.pointerType === 'pen' && (e.buttons === 32 || e.button === 5 || e.button === 2));
  tempErasing = barrelEraser;

  if (state.tool === 'eraser' || tempErasing) {
    startEraserAt(wx, wy, e.clientX, e.clientY);
    return;
  }

  curStroke = {
    kind: state.tool === 'highlighter' ? 'highlighter' : 'pen',
    color: state.color,
    width: (state.tool === 'highlighter' ? state.hiWidth : state.penWidth) / cam.scale,
    pts: [[wx, wy, pr]],
  };
  curPage().strokes.push(curStroke);
  curPage().redo = [];
  redrawInkLayer();
  triggerLiveSync();

  clearTimeout(longPressTimer);
  if (state.longPressErase) {
    longPressTimer = setTimeout(() => {
      if (drawPointerId === null || movedBeyondHold || pinchState) return;
      if (curStroke && curPage().strokes[curPage().strokes.length - 1] === curStroke) {
        curPage().strokes.pop();
        redrawInkLayer();
      }
      curStroke = null;
      tempErasing = true;
      if (navigator.vibrate) try { navigator.vibrate(18); } catch {}
      toast('长按已切换为橡皮，拖动擦除，松手恢复书写');
      const [ewx, ewy] = screenToWorld(downScreenPt[0], downScreenPt[1]);
      startEraserAt(ewx, ewy, e.clientX, e.clientY);
    }, 450);
  }
});

function startEraserAt(wx, wy, clientX, clientY) {
  const screenRad = Math.max(8, state.eraserWidth * 0.65);
  const worldRad = screenRad / cam.scale;
  showEraseRing(clientX, clientY, screenRad);
  if (state.eraserMode === 'stroke') {
    if (eraseWholeStrokesAtWorld(wx, wy, worldRad)) { dirtyErase = true; triggerLiveSync(); }
  } else {
    curStroke = { kind: 'pixel-erase', width: state.eraserWidth / cam.scale, pts: [[wx, wy]] };
    curPage().strokes.push(curStroke);
    curPage().redo = [];
    redrawInkLayer();
    dirtyErase = true;
    triggerLiveSync();
  }
}

inkCanvas.addEventListener('pointermove', (e) => {
  e.preventDefault();
  const [sx, sy] = screenPtOf(e);

  // Handle 2-finger pinch-zoom + pan
  if (e.pointerType === 'touch' && activeTouches.has(e.pointerId)) {
    activeTouches.set(e.pointerId, { sx, sy });
    if (pinchState && activeTouches.size >= 2) {
      const pts = Array.from(activeTouches.values());
      const dist = Math.hypot(pts[1].sx - pts[0].sx, pts[1].sy - pts[0].sy) || 1;
      const midSx = (pts[0].sx + pts[1].sx) / 2;
      const midSy = (pts[0].sy + pts[1].sy) / 2;
      const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, pinchState.startScale * (dist / pinchState.dist)));
      const anchorWx = (pinchState.midSx - pinchState.startCamX) / pinchState.startScale;
      const anchorWy = (pinchState.midSy - pinchState.startCamY) / pinchState.startScale;
      cam.scale = nextScale;
      cam.x = midSx - anchorWx * nextScale;
      cam.y = midSy - anchorWy * nextScale;
      renderAll();
      triggerLiveSync();
      return;
    }
    if (panPointerId === e.pointerId && panLast) {
      cam.x += sx - panLast.sx;
      cam.y += sy - panLast.sy;
      panLast = { sx, sy };
      renderAll();
      triggerLiveSync();
      return;
    }
  }

  if (drawPointerId !== e.pointerId) return;
  const events = (typeof e.getCoalescedEvents === 'function') ? e.getCoalescedEvents() : [e];
  const samples = events.length ? events : [e];
  let changed = false;

  for (const ev of samples) {
    const [esx, esy] = screenPtOf(ev);
    if (!movedBeyondHold && downScreenPt) {
      if (Math.hypot(esx - downScreenPt[0], esy - downScreenPt[1]) > 7) {
        movedBeyondHold = true;
        clearTimeout(longPressTimer);
      }
    }
    const [wx, wy] = screenToWorld(esx, esy);
    const pr = (ev.pointerType === 'pen' && ev.pressure > 0 && ev.pressure <= 1) ? ev.pressure : 0.5;

    if (state.tool === 'eraser' || tempErasing) {
      const screenRad = Math.max(8, state.eraserWidth * 0.65);
      showEraseRing(ev.clientX, ev.clientY, screenRad);
      if (state.eraserMode === 'stroke') {
        if (eraseWholeStrokesAtWorld(wx, wy, screenRad / cam.scale)) { dirtyErase = true; changed = true; }
      } else if (curStroke) {
        curStroke.pts.push([wx, wy]);
        dirtyErase = true;
        changed = true;
      }
    } else if (curStroke) {
      const last = curStroke.pts[curStroke.pts.length - 1];
      const minWorldStep = 1.2 / cam.scale;
      if (!last || Math.hypot(wx - last[0], wy - last[1]) >= minWorldStep) {
        curStroke.pts.push([wx, wy, pr]);
        changed = true;
      }
    }
  }

  if (changed) {
    redrawInkLayer();
    // REAL-TIME MID-STROKE LIVE SYNC!
    triggerLiveSync();
  }
});

function finishPointer(e) {
  if (e.pointerType === 'touch') {
    activeTouches.delete(e.pointerId);
    if (activeTouches.size < 2) pinchState = null;
    if (panPointerId === e.pointerId) { panPointerId = null; panLast = null; }
  }
  if (drawPointerId !== e.pointerId) return;
  clearTimeout(longPressTimer);
  hideEraseRing();
  const hadAction = Boolean(curStroke || dirtyErase);
  curStroke = null;
  tempErasing = false;
  drawPointerId = null;
  if (hadAction) {
    saveLocal();
    // Instant lightweight binary JPEG sync (~25KB, ~15ms); debounce heavy lossless PNG until writing pauses!
    triggerLiveSync();
    scheduleIdleLosslessBackup();
  }
}
inkCanvas.addEventListener('pointerup', finishPointer);
inkCanvas.addEventListener('pointercancel', finishPointer);

// Wheel / Trackpad zoom support
inkCanvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const [sx, sy] = screenPtOf(e);
  if (e.ctrlKey || Math.abs(e.deltaY) > 0) {
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoomAround(cam.scale * factor, sx, sy);
  }
}, { passive: false });

// ===== Real-Time Mid-Stroke Streaming Pump (Zero-Backlog Single-Flight!) =====
let liveInFlight = false;
let livePending = false;
let lastLivePushAt = 0;
let liveTimer = null;
let idleBackupTimer = null;
const LIVE_INTERVAL_MS = 85; // ~12 FPS ultra-responsive raw binary JPEG sync!

function cancelIdleBackup() {
  if (idleBackupTimer) { clearTimeout(idleBackupTimer); idleBackupTimer = null; }
}

function scheduleIdleLosslessBackup() {
  cancelIdleBackup();
  idleBackupTimer = setTimeout(() => {
    idleBackupTimer = null;
    if (!drawPointerId) pushIdleCurrentPagePng();
  }, 950);
}

function exportLiveBlob(cb) {
  const out = document.createElement('canvas');
  const scale = Math.min(1, 1920 / Math.max(1, paperCanvas.width));
  out.width = Math.max(1, Math.round(paperCanvas.width * scale));
  out.height = Math.max(1, Math.round(paperCanvas.height * scale));
  const octx = out.getContext('2d');
  octx.drawImage(paperCanvas, 0, 0, out.width, out.height);
  octx.drawImage(inkCanvas, 0, 0, out.width, out.height);
  if (typeof out.toBlob === 'function') {
    out.toBlob((blob) => {
      if (blob && blob.type === 'image/webp' && blob.size > 0) return cb(blob, 'image/webp');
      out.toBlob((jb) => cb(jb, 'image/jpeg'), 'image/jpeg', 0.92);
    }, 'image/webp', 0.92);
  } else {
    cb(null, 'image/jpeg');
  }
}

function exportCompositeDataUrl(isLivePreview) {
  const out = document.createElement('canvas');
  const scale = isLivePreview ? Math.min(1, 1920 / Math.max(1, paperCanvas.width)) : 1;
  out.width = Math.max(1, Math.round(paperCanvas.width * scale));
  out.height = Math.max(1, Math.round(paperCanvas.height * scale));
  const octx = out.getContext('2d');
  octx.drawImage(paperCanvas, 0, 0, out.width, out.height);
  octx.drawImage(inkCanvas, 0, 0, out.width, out.height);
  return isLivePreview ? out.toDataURL('image/jpeg', 0.92) : out.toDataURL('image/png');
}

// Render ANY page (Page 1, Page 2, ...) cleanly onto an offscreen dual-layer composite so AI receives ALL pages!
function renderPageToPng(pg, pageIndex) {
  if (pageIndex === state.pageIdx && Math.abs(cam.scale - 1) < 0.01 && Math.abs(cam.x) < 1 && Math.abs(cam.y) < 1) {
    return exportCompositeDataUrl(false);
  }
  const w = Math.max(300, viewW), h = Math.max(200, viewH);
  let fitCam = { x: 0, y: 0, scale: 1 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const st of (pg.strokes || [])) {
    if (st.kind === 'pixel-erase') continue;
    for (const pt of (st.pts || [])) {
      if (pt[0] < minX) minX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] > maxY) maxY = pt[1];
    }
  }
  if (isFinite(minX) && (minX < 0 || minY < 0 || maxX > w || maxY > h)) {
    const pad = 40;
    const bw = Math.max(100, maxX - minX + pad * 2);
    const bh = Math.max(100, maxY - minY + pad * 2);
    const s = Math.min(1, w / bw, h / bh);
    fitCam = { x: (w - (maxX + minX) * s) / 2, y: (h - (maxY + minY) * s) / 2, scale: s };
  }

  const out = document.createElement('canvas');
  const inkTmp = document.createElement('canvas');
  out.width = inkTmp.width = Math.round(w * dpr);
  out.height = inkTmp.height = Math.round(h * dpr);
  const octx = out.getContext('2d');
  const tctx = inkTmp.getContext('2d');
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  tctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  drawPaperOnCtx(octx, w, h, fitCam);
  tctx.save();
  tctx.translate(fitCam.x, fitCam.y);
  tctx.scale(fitCam.scale, fitCam.scale);
  for (const st of (pg.strokes || [])) drawSingleStroke(tctx, st);
  tctx.restore();

  octx.setTransform(1, 0, 0, 1, 0, 0);
  octx.drawImage(inkTmp, 0, 0);
  return out.toDataURL('image/png');
}

function exportAllPagesForSync() {
  const out = [];
  state.pages.forEach((pg, idx) => {
    const hasInk = (pg.strokes || []).some(s => s.kind !== 'pixel-erase');
    if (hasInk || state.pages.length === 1) {
      out.push({ pageNumber: idx + 1, dataUrl: renderPageToPng(pg, idx) });
    }
  });
  if (!out.length) {
    out.push({ pageNumber: state.pageIdx + 1, dataUrl: exportCompositeDataUrl(false) });
  }
  return out;
}

function triggerLiveSync() {
  cancelIdleBackup();
  const now = performance.now();
  const wait = Math.max(0, LIVE_INTERVAL_MS - (now - lastLivePushAt));
  if (liveInFlight) { livePending = true; return; }
  if (wait === 0) {
    flushLiveFrame();
  } else if (!liveTimer) {
    liveTimer = setTimeout(() => { liveTimer = null; flushLiveFrame(); }, wait);
  }
}

async function flushLiveFrame() {
  if (liveInFlight) { livePending = true; return; }
  liveInFlight = true;
  livePending = false;
  lastLivePushAt = performance.now();
  syncDot.classList.add('syncing');
  try {
    const res = await new Promise((resolveBlob) => exportLiveBlob((blob, mime) => resolveBlob({ blob, mime })));
    if (res && res.blob && res.blob.size > 0) {
      await fetch(FRAME_URL + '&live=1&src=tablet-canvas', {
        method: 'POST',
        headers: { 'Content-Type': res.mime || 'image/jpeg' },
        body: res.blob,
      });
    } else {
      const dataUrl = exportCompositeDataUrl(true);
      await fetch(FRAME_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl, source: 'tablet-canvas', live: true }),
      });
    }
  } catch {}
  finally {
    liveInFlight = false;
    syncDot.classList.remove('syncing');
    if (livePending) triggerLiveSync();
  }
}

let lastUploadedDataUrl = null;
async function sendFinalDataUrl(dataUrl, source, requestGrade, pagesPayload) {
  syncDot.classList.add('syncing');
  try {
    const body = { dataUrl, source, live: false, requestGrade: !!requestGrade };
    if (Array.isArray(pagesPayload) && pagesPayload.length) body.pages = pagesPayload;
    const r = await fetch(FRAME_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    if (requestGrade) {
      const cnt = (pagesPayload && pagesPayload.length) || 1;
      toast(cnt > 1 ? ('已打包全部 ' + cnt + ' 页并触发 AI 判题！') : '已推送高清画面并触发 AI 判题！');
    }
  } catch (err) {
    toast('同步失败：' + err.message);
  } finally {
    syncDot.classList.remove('syncing');
  }
}

async function pushIdleCurrentPagePng() {
  if (liveInFlight) return;
  try {
    const out = document.createElement('canvas');
    out.width = Math.max(1, paperCanvas.width);
    out.height = Math.max(1, paperCanvas.height);
    const octx = out.getContext('2d');
    octx.drawImage(paperCanvas, 0, 0);
    octx.drawImage(inkCanvas, 0, 0);
    const blob = await new Promise((res) => out.toBlob(res, 'image/png'));
    if (blob && blob.size > 0) {
      await fetch(FRAME_URL + '&live=0&src=tablet-canvas', {
        method: 'POST',
        headers: { 'Content-Type': 'image/png' },
        body: blob,
      });
    }
  } catch {}
}

function pushFinalFrame(requestGrade) {
  const allPages = exportAllPagesForSync();
  const currentUrl = exportCompositeDataUrl(false);
  return sendFinalDataUrl(currentUrl, 'tablet-canvas', requestGrade, allPages);
}

// ===== Toolbar Wiring =====
const toolPopover = document.getElementById('toolPopover');
const paperPopover = document.getElementById('paperPopover');
const sizeSlider = document.getElementById('sizeSlider');
const sizePreviewDot = document.getElementById('sizePreviewDot');
const spacingSlider = document.getElementById('spacingSlider');
const spacingVal = document.getElementById('spacingVal');
const popTitle = document.getElementById('popTitle');
const popVal = document.getElementById('popVal');

function syncToolUI() {
  document.getElementById('toolPen').classList.toggle('active', state.tool === 'pen');
  document.getElementById('toolHi').classList.toggle('active', state.tool === 'highlighter');
  document.getElementById('toolEraser').classList.toggle('active', state.tool === 'eraser');
  document.getElementById('penSizeBadge').textContent = state.penWidth.toFixed(1);
  document.getElementById('btnPalm').classList.toggle('active', state.palmRejection);
  document.getElementById('erStroke').classList.toggle('active', state.eraserMode === 'stroke');
  document.getElementById('erPixel').classList.toggle('active', state.eraserMode === 'pixel');
  document.getElementById('btnLongPressToggle').textContent = state.longPressErase ? '已开启' : '已关闭';
  document.getElementById('btnLongPressToggle').classList.toggle('active', state.longPressErase);
  document.getElementById('btnAutoFsToggle').textContent = state.autoFullscreen ? '已开启' : '已关闭';
  document.getElementById('btnAutoFsToggle').classList.toggle('active', state.autoFullscreen);
  spacingSlider.value = String(state.paperSpacing);
  spacingVal.textContent = state.paperSpacing + ' px';
  document.querySelectorAll('.swatch').forEach(sw => sw.classList.toggle('active', sw.dataset.col === state.color));
  document.querySelectorAll('#paperPopover [data-paper]').forEach(b => b.classList.toggle('active', b.dataset.paper === state.paper));
}

function openToolPopover(kind) {
  paperPopover.classList.remove('open');
  const isEr = kind === 'eraser', isHi = kind === 'highlighter';
  popTitle.textContent = isEr ? '橡皮尺寸' : (isHi ? '荧光笔粗细' : '钢笔粗细');
  sizeSlider.min = isEr ? '10' : (isHi ? '10' : '0.8');
  sizeSlider.max = isEr ? '48' : (isHi ? '32' : '12');
  sizeSlider.step = isEr || isHi ? '1' : '0.2';
  const val = isEr ? state.eraserWidth : (isHi ? state.hiWidth : state.penWidth);
  sizeSlider.value = String(val);
  updateSliderPreview(val, kind);
  document.getElementById('penPresetRow').style.display = (!isEr && !isHi) ? 'flex' : 'none';
  document.getElementById('eraserModeRow').style.display = isEr ? 'flex' : 'none';
  toolPopover.classList.add('open');
}

function updateSliderPreview(val, kind) {
  const v = Number(val);
  popVal.textContent = v.toFixed(kind === 'pen' ? 1 : 0) + ' px';
  const sz = Math.max(3, Math.min(22, kind === 'pen' ? v * 1.8 : v * 0.5));
  sizePreviewDot.style.width = sz + 'px';
  sizePreviewDot.style.height = sz + 'px';
  sizePreviewDot.style.background = kind === 'eraser' ? '#f25a5a' : (state.color === '#18181b' ? '#f4f4f6' : state.color);
}

document.getElementById('toolPen').addEventListener('click', () => {
  const already = state.tool === 'pen';
  state.tool = 'pen'; syncToolUI();
  if (already && toolPopover.classList.contains('open')) closePopovers();
  else openToolPopover('pen');
});
document.getElementById('toolHi').addEventListener('click', () => {
  const already = state.tool === 'highlighter';
  state.tool = 'highlighter'; syncToolUI();
  if (already && toolPopover.classList.contains('open')) closePopovers();
  else openToolPopover('highlighter');
});
document.getElementById('toolEraser').addEventListener('click', () => {
  const already = state.tool === 'eraser';
  state.tool = 'eraser'; syncToolUI();
  if (already && toolPopover.classList.contains('open')) closePopovers();
  else openToolPopover('eraser');
});

sizeSlider.addEventListener('input', (e) => {
  const v = Number(e.target.value);
  if (state.tool === 'eraser') state.eraserWidth = v;
  else if (state.tool === 'highlighter') state.hiWidth = v;
  else state.penWidth = v;
  updateSliderPreview(v, state.tool); syncToolUI(); saveLocal();
});
document.querySelectorAll('#penPresetRow [data-preset]').forEach(btn => {
  btn.addEventListener('click', () => {
    state.penWidth = Number(btn.dataset.preset);
    sizeSlider.value = String(state.penWidth);
    updateSliderPreview(state.penWidth, 'pen'); syncToolUI(); saveLocal();
  });
});
document.querySelectorAll('.swatch').forEach(sw => {
  sw.addEventListener('click', () => {
    state.color = sw.dataset.col;
    if (state.tool === 'eraser') state.tool = 'pen';
    syncToolUI(); updateSliderPreview(state.penWidth, state.tool);
  });
});
document.getElementById('erStroke').addEventListener('click', () => { state.eraserMode = 'stroke'; syncToolUI(); });
document.getElementById('erPixel').addEventListener('click', () => { state.eraserMode = 'pixel'; syncToolUI(); });
document.getElementById('btnLongPressToggle').addEventListener('click', () => { state.longPressErase = !state.longPressErase; syncToolUI(); });
document.getElementById('btnAutoFsToggle').addEventListener('click', () => { state.autoFullscreen = !state.autoFullscreen; syncToolUI(); saveLocal(); });

document.getElementById('btnPaper').addEventListener('click', () => {
  toolPopover.classList.remove('open');
  paperPopover.classList.toggle('open');
});
document.querySelectorAll('#paperPopover [data-paper]').forEach(btn => {
  btn.addEventListener('click', () => {
    state.paper = btn.dataset.paper;
    syncToolUI(); renderAll(); saveLocal(); pushFinalFrame(false);
  });
});
spacingSlider.addEventListener('input', (e) => {
  state.paperSpacing = Number(e.target.value);
  syncToolUI(); drawPaperLayer(); saveLocal(); triggerLiveSync();
});

document.getElementById('btnPalm').addEventListener('click', () => {
  state.palmRejection = !state.palmRejection; syncToolUI();
  toast(state.palmRejection ? '防误触已开：触控笔书写，单指/双指可拖动画布与缩放' : '防误触已关：手指与触控笔均可书写');
});
document.getElementById('btnFullscreen').addEventListener('click', toggleFullscreen);
document.getElementById('btnImmersive').addEventListener('click', () => {
  closePopovers();
  appRoot.classList.add('immersive');
  enterBrowserFullscreen(true);
  setTimeout(resizeCanvases, 220);
});
document.getElementById('btnExitImmersive').addEventListener('click', () => {
  appRoot.classList.remove('immersive');
  setTimeout(resizeCanvases, 220);
});

// Undo / Redo / Clear / Pages
document.getElementById('btnUndo').addEventListener('click', () => {
  const pg = curPage(); if (!pg.strokes.length) return;
  pg.redo.push(pg.strokes.pop()); redrawInkLayer(); saveLocal(); pushFinalFrame(false);
});
document.getElementById('btnRedo').addEventListener('click', () => {
  const pg = curPage(); if (!pg.redo.length) return;
  pg.strokes.push(pg.redo.pop()); redrawInkLayer(); saveLocal(); pushFinalFrame(false);
});
document.getElementById('btnClear').addEventListener('click', () => {
  if (!curPage().strokes.length) return;
  curPage().redo = [...curPage().strokes]; curPage().strokes = [];
  redrawInkLayer(); saveLocal(); pushFinalFrame(false);
  toast('已清空当前页（点撤销可找回）');
});

function updatePageUI() {
  document.getElementById('pageLabel').textContent = (state.pageIdx + 1) + ' / ' + state.pages.length;
  document.getElementById('btnPrevPage').disabled = state.pageIdx === 0;
  document.getElementById('btnNextPage').disabled = state.pageIdx >= state.pages.length - 1;
  document.getElementById('btnUndo').disabled = curPage().strokes.length === 0;
  document.getElementById('btnRedo').disabled = curPage().redo.length === 0;
}
document.getElementById('btnPrevPage').addEventListener('click', () => {
  if (state.pageIdx > 0) { state.pageIdx--; cam = { x: 0, y: 0, scale: 1 }; renderAll(); saveLocal(); pushFinalFrame(false); }
});
document.getElementById('btnNextPage').addEventListener('click', () => {
  if (state.pageIdx < state.pages.length - 1) { state.pageIdx++; cam = { x: 0, y: 0, scale: 1 }; renderAll(); saveLocal(); pushFinalFrame(false); }
});
document.getElementById('btnAddPage').addEventListener('click', () => {
  state.pages.push({ strokes: [], redo: [] }); state.pageIdx = state.pages.length - 1;
  cam = { x: 0, y: 0, scale: 1 }; renderAll(); saveLocal(); pushFinalFrame(false);
  toast('已新建第 ' + (state.pageIdx + 1) + ' 页草稿纸');
});

document.querySelectorAll('[data-mode]').forEach(btn => {
  btn.addEventListener('click', () => {
    closePopovers();
    document.querySelectorAll('[data-mode]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.mode = btn.dataset.mode;
    const isDraw = state.mode === 'draw';
    document.getElementById('drawCenterTools').style.display = isDraw ? 'flex' : 'none';
    document.getElementById('undoGrp').style.display = isDraw ? 'inline-flex' : 'none';
    document.getElementById('hudRight').style.display = isDraw ? 'inline-flex' : 'none';
    document.getElementById('panelUpload').classList.toggle('active', state.mode === 'upload');
    document.getElementById('panelApi').classList.toggle('active', state.mode === 'api');
  });
});

function triggerGrade() {
  if (state.mode === 'upload' && lastUploadedDataUrl) sendFinalDataUrl(lastUploadedDataUrl, 'tablet-upload', true);
  else pushFinalFrame(true);
}
document.getElementById('btnGrade').addEventListener('click', triggerGrade);
document.getElementById('btnGradeMini').addEventListener('click', triggerGrade);

function handleFileInput(input) {
  input.addEventListener('change', () => {
    const file = input.files && input.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      lastUploadedDataUrl = reader.result;
      const img = document.getElementById('upPreview');
      img.src = lastUploadedDataUrl; img.style.display = 'block';
      sendFinalDataUrl(lastUploadedDataUrl, 'tablet-upload', false);
      toast('已同步图片到电脑');
    };
    reader.readAsDataURL(file);
  });
}
handleFileInput(document.getElementById('filePick'));
handleFileInput(document.getElementById('camPick'));
document.getElementById('btnCopyApi').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(FRAME_URL); toast('接口地址已复制'); } catch { toast('请手动长按复制'); }
});

window.addEventListener('resize', resizeCanvases);
syncToolUI();
setTimeout(resizeCanvases, 30);
</script>
</body>
</html>`
}

export class CastManager {
  constructor() {
    this.server = null
    this.port = null
    this.token = null
    this.ip = '127.0.0.1'
    this.allIps = []
    this.rootDir = null
    this.context = null
    this.frameId = 0
    this.latestBuffer = null
    this.latestMediaType = null
    this.latestMeta = null
    this.latestPages = []
    this.gradeRequestedAt = 0
    this.usbConnectedDevice = null
    this.sseClients = new Set()
  }

  addSseClient(res) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    })
    res.write(`event: status\ndata: ${JSON.stringify(this.getStatus())}\n\n`)
    this.sseClients.add(res)
    const heartbeat = setInterval(() => {
      try { res.write(': ping\n\n') } catch { this.removeSseClient(res, heartbeat) }
    }, 20000)
    res.on('close', () => this.removeSseClient(res, heartbeat))
  }

  removeSseClient(res, timer) {
    if (timer) clearInterval(timer)
    this.sseClients.delete(res)
  }

  broadcast(eventName, data) {
    if (!this.sseClients.size) return
    const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`
    for (const res of Array.from(this.sseClients)) {
      try { res.write(payload) } catch { this.sseClients.delete(res) }
    }
  }

  _persistFrame(buffer, mediaType, fileStem = 'latest') {
    if (!this.rootDir) return null
    try {
      const castDir = join(this.rootDir, '.omf-cast')
      mkdirSync(castDir, { recursive: true })
      const ext = mediaType === 'image/jpeg' ? 'jpg' : (mediaType === 'image/webp' ? 'webp' : 'png')
      const savedPath = join(castDir, `${fileStem}.${ext}`)
      writeFileSync(savedPath, buffer)
      return savedPath
    } catch {
      return null
    }
  }

  pushFrame({ buffer, mediaType, source = 'tablet', questionId = null, live = false, requestGrade = false, pages = null }) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error('空图片数据')
    if (buffer.length > MAX_FRAME_BYTES) throw new Error('图片体积超过 12MB 限制')
    const mt = mediaType || 'image/png'
    this.frameId += 1
    const now = Date.now()
    const savedPath = live ? (this.latestMeta && this.latestMeta.savedPath) : this._persistFrame(buffer, mt, 'latest')
    this.latestBuffer = buffer
    this.latestMediaType = mt

    if (!live) {
      if (Array.isArray(pages) && pages.length > 0) {
        const storedPages = []
        for (let i = 0; i < pages.length; i++) {
          const p = pages[i]
          if (!p || !Buffer.isBuffer(p.buffer) || !p.buffer.length) continue
          const pNum = Number(p.pageNumber) || (i + 1)
          const pMt = p.mediaType || 'image/png'
          const pSaved = this._persistFrame(p.buffer, pMt, `page-${pNum}`)
          storedPages.push({
            pageNumber: pNum,
            buffer: p.buffer,
            mediaType: pMt,
            savedPath: pSaved,
            sizeKb: Math.max(1, Math.round(p.buffer.length / 1024)),
          })
        }
        if (storedPages.length) this.latestPages = storedPages
      } else {
        this.latestPages = [{
          pageNumber: 1,
          buffer,
          mediaType: mt,
          savedPath,
          sizeKb: Math.max(1, Math.round(buffer.length / 1024)),
        }]
      }
    }

    if (requestGrade) this.gradeRequestedAt = now
    const pageCount = Math.max(1, this.latestPages.length)
    this.latestMeta = {
      id: this.frameId,
      updatedAt: now,
      mediaType: mt,
      sizeKb: Math.max(1, Math.round(buffer.length / 1024)),
      source,
      live: Boolean(live),
      pageCount,
      questionId: questionId || (this.context && this.context.questionId) || null,
      savedPath,
      gradeRequestedAt: this.gradeRequestedAt,
    }
    this.broadcast('frame', { frame: this.latestMeta, gradeRequestedAt: this.gradeRequestedAt })
    return this.latestMeta
  }

  clearFrame() {
    this.latestBuffer = null
    this.latestMediaType = null
    this.latestMeta = null
    this.latestPages = []
    this.gradeRequestedAt = 0
    this.broadcast('status', this.getStatus())
  }

  ackGradeRequest() {
    this.gradeRequestedAt = 0
    if (this.latestMeta) this.latestMeta = { ...this.latestMeta, gradeRequestedAt: 0 }
  }

  setContext(ctxObj) {
    this.context = ctxObj || null
  }

  selectIp(ip) {
    if (this.allIps.some(x => x.ip === ip)) this.ip = ip
    const st = this.getStatus()
    this.broadcast('status', st)
    return st
  }

  getLatestFrame(pageIndex = null) {
    if (!this.latestBuffer) return null
    if (pageIndex != null && this.latestPages.length > 0) {
      const p = this.latestPages[Math.max(0, Math.min(pageIndex, this.latestPages.length - 1))]
      if (p) {
        return {
          buffer: p.buffer,
          mediaType: p.mediaType || 'image/png',
          base64: p.buffer.toString('base64'),
          meta: this.latestMeta,
        }
      }
    }
    const pagesOut = this.latestPages.length > 0
      ? this.latestPages.map(p => ({
          pageNumber: p.pageNumber,
          mediaType: p.mediaType || 'image/png',
          base64: p.buffer.toString('base64'),
          savedPath: p.savedPath,
          sizeKb: p.sizeKb,
        }))
      : [{
          pageNumber: 1,
          mediaType: this.latestMediaType || 'image/png',
          base64: this.latestBuffer.toString('base64'),
          savedPath: this.latestMeta && this.latestMeta.savedPath,
          sizeKb: this.latestMeta && this.latestMeta.sizeKb,
        }]
    return {
      buffer: this.latestBuffer,
      mediaType: this.latestMediaType || 'image/png',
      base64: this.latestBuffer.toString('base64'),
      meta: this.latestMeta,
      pages: pagesOut,
    }
  }

  getStatus() {
    const running = Boolean(this.server && this.port)
    const url = running ? `http://${this.ip}:${this.port}/?t=${this.token}` : null
    const usbUrl = running ? `http://127.0.0.1:${this.port}/?t=${this.token}` : null
    const apiUrl = running ? `http://${this.ip}:${this.port}/frame?t=${this.token}` : null
    let qrSvg = null
    if (url) {
      try { qrSvg = makeQrSvg(url, { pixelSize: 138 }) } catch { qrSvg = null }
    }
    return {
      running,
      platform: process.platform,
      port: this.port,
      ip: this.ip,
      allIps: this.allIps,
      token: this.token,
      url,
      usbUrl,
      apiUrl,
      qrSvg,
      adbAvailable: Boolean(findAdbBinary()),
      usbConnectedDevice: this.usbConnectedDevice,
      context: this.context,
      frame: this.latestMeta,
      gradeRequestedAt: this.gradeRequestedAt,
    }
  }

  async start(rootDir, preferredPort = 3927) {
    this.rootDir = rootDir
    const ranked = detectLanIps()
    this.allIps = ranked.map(x => ({ iface: x.iface, ip: x.ip, kind: x.kind }))
    if (this.server && this.port) {
      if (!this.allIps.some(x => x.ip === this.ip) && this.allIps.length) this.ip = this.allIps[0].ip
      return this.getStatus()
    }

    this.ip = ranked.length ? ranked[0].ip : '127.0.0.1'
    this.token = randomBytes(6).toString('hex')

    const handleLanReq = async (req, res) => {
      const u = new URL(req.url || '/', `http://${this.ip}`)
      const t = u.searchParams.get('t') || req.headers['x-cast-token'] || ''
      if (t !== this.token) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Invalid cast session token')
        return
      }
      if (req.method === 'GET' && (u.pathname === '/' || u.pathname === '/index.html')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end(renderTabletCompanionHtml(this.token))
        return
      }
      if (req.method === 'GET' && u.pathname === '/status') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end(JSON.stringify({ ok: true, frameId: this.frameId }))
        return
      }
      if (req.method === 'POST' && u.pathname === '/frame') {
        try {
          const ct = String(req.headers['content-type'] || '').toLowerCase()
          const raw = await readRawBody(req, 36 * 1024 * 1024)
          let parsed = null
          let parsedPages = null
          let source = u.searchParams.get('src') || 'tablet-http'
          let live = u.searchParams.get('live') === '1'
          let requestGrade = u.searchParams.get('grade') === '1'
          if (ct.includes('application/json')) {
            const json = JSON.parse(raw.toString('utf8'))
            parsed = parseDataUrl(json.dataUrl)
            if (json.source) source = String(json.source)
            if (json.live) live = true
            if (json.requestGrade) requestGrade = true
            if (Array.isArray(json.pages) && json.pages.length) {
              parsedPages = json.pages.map((pg, idx) => {
                const dec = parseDataUrl(pg && pg.dataUrl)
                return dec ? { pageNumber: Number(pg.pageNumber) || (idx + 1), buffer: dec.buffer, mediaType: dec.mediaType } : null
              }).filter(Boolean)
            }
          } else if (ct.startsWith('image/')) {
            const mt = ct.split(';')[0].trim()
            parsed = { mediaType: mt === 'image/jpg' ? 'image/jpeg' : mt, buffer: raw }
          } else {
            if (raw.length > 4 && raw[0] === 0x89 && raw[1] === 0x50) parsed = { mediaType: 'image/png', buffer: raw }
            else if (raw.length > 3 && raw[0] === 0xff && raw[1] === 0xd8) parsed = { mediaType: 'image/jpeg', buffer: raw }
          }
          if (!parsed || !parsed.buffer.length) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ ok: false, error: '无法解析图片格式（仅支持 PNG/JPEG/WebP）' }))
            return
          }
          const meta = this.pushFrame({
            buffer: parsed.buffer,
            mediaType: parsed.mediaType,
            source,
            live,
            requestGrade,
            pages: parsedPages,
          })
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ ok: true, frame: meta }))
        } catch (err) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }))
        }
        return
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Not found')
    }

    const listenOn = (port) => new Promise((resolveListen, rejectListen) => {
      const srv = createServer(handleLanReq)
      srv.once('error', rejectListen)
      srv.listen(port, '0.0.0.0', () => {
        srv.removeListener('error', rejectListen)
        resolveListen(srv)
      })
    })

    try {
      this.server = await listenOn(preferredPort)
    } catch {
      this.server = await listenOn(0)
    }
    const addr = this.server.address()
    this.port = typeof addr === 'object' && addr ? addr.port : preferredPort
    const st = this.getStatus()
    this.broadcast('status', st)
    return st
  }

  async setupUsbDirect(rootDir, autoOpenBrowser = true) {
    await this.start(rootDir)
    const adb = findAdbBinary()
    if (!adb) {
      return {
        ok: false,
        needInstall: 'adb',
        error: IS_WIN
          ? '本机未检测到 adb。可将 adb.exe 放入插件 bin/win32-x64/ 目录，或运行 `winget install Google.PlatformTools`，也可使用「局域网」扫码手写纸。'
          : '本机未检测到 adb。可将 adb 放入插件 bin/darwin-arm64/ 目录，或运行 `brew install android-platform-tools`，也可使用「局域网」扫码手写纸。',
        status: this.getStatus(),
      }
    }

    const devRes = await execText(adb, ['devices'])
    const lines = devRes.stdout.split(/\r?\n/).slice(1).map(l => l.trim()).filter(Boolean)
    const authorized = lines.find(l => /\tdevice$/.test(l))
    const unauthorized = lines.find(l => /\tunauthorized$/.test(l))
    if (!authorized) {
      this.usbConnectedDevice = null
      return {
        ok: false,
        error: unauthorized
          ? '检测到 USB 安卓设备但未授权：请在平板弹出的「允许 USB 调试」对话框点允许后重试。'
          : '未检测到开启 USB 调试的安卓设备。请用数据线连接平板并在「开发者选项」打开 USB 调试；也可直接开安卓「USB 网络共享」用局域网地址连接。',
        status: this.getStatus(),
      }
    }

    const serial = authorized.split('\t')[0]
    const rev = await execText(adb, ['-s', serial, 'reverse', `tcp:${this.port}`, `tcp:${this.port}`])
    if (!rev.ok) {
      return {
        ok: false,
        error: '建立 USB 隧道失败：' + (rev.stderr || rev.stdout || 'unknown'),
        status: this.getStatus(),
      }
    }

    this.usbConnectedDevice = serial
    const usbUrl = `http://127.0.0.1:${this.port}/?t=${this.token}`
    let opened = false
    if (autoOpenBrowser) {
      const openRes = await execText(adb, ['-s', serial, 'shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', usbUrl])
      opened = openRes.ok
    }
    const st = this.getStatus()
    this.broadcast('status', st)
    return { ok: true, serial, usbUrl, opened, status: st }
  }

  stop() {
    if (this.server) {
      try { this.server.close() } catch { /* ignore */ }
      this.server = null
      this.port = null
      this.usbConnectedDevice = null
      this.broadcast('status', this.getStatus())
    }
  }

  dispose() {
    this.stop()
    for (const res of Array.from(this.sseClients)) {
      try { res.end() } catch { /* ignore */ }
    }
    this.sseClients.clear()
  }
}
