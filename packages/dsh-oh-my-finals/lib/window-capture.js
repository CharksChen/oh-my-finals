/**
 * Native Cross-Platform (macOS & Windows + Android ADB) Window & Screen Capture Manager
 * for dsh-oh-my-finals.
 *
 * Why this exists:
 * DeepSeek Harness Desktop (Electron) explicitly disables browser `getDisplayMedia()`
 * (`setDisplayMediaRequestHandler(() => callback({}))`), so pure browser screen-sharing
 * cannot see desktop projection windows (AirPlay, LetsView, Sidecar, ApowerMirror, etc.).
 *
 * This module enumerates & captures live desktop windows, connected displays, and USB ADB
 * devices directly from the Node.js host with zero third-party native dependencies:
 * - macOS: JXA CoreGraphics/AppKit enumeration + `screencapture -l <wid> -x -o` / `-D <idx>`
 * - Windows: PowerShell C# Win32 `EnumWindows` + `PrintWindow(PW_RENDERFULLCONTENT)` / `CopyFromScreen`
 * - Android USB (macOS & Windows): `adb -s <serial> exec-out screencap -p` (zero OS screen-recording permission needed!)
 */

import { execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findAdbBinary, getBundledBinInfo } from './cast-server.js'

const IS_MAC = process.platform === 'darwin'
const IS_WIN = process.platform === 'win32'
const START_CODE_4 = Buffer.from([0x00, 0x00, 0x00, 0x01])
export const CAPTURE_ENGINE_VERSION = 6

function parseInlineDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/)
  if (!m) return null
  const mediaType = m[1] === 'image/jpg' ? 'image/jpeg' : m[1]
  const buffer = Buffer.from(m[2].replace(/\s+/g, ''), 'base64')
  if (!buffer.length) return null
  return { ok: true, buffer, mediaType }
}

function hex2(b) {
  return (b & 0xff).toString(16).padStart(2, '0')
}

export function calcBestH264Size(w, h, maxLong = 1536) {
  if (!w || !h) return null
  const longEdge = Math.max(w, h)
  if (longEdge <= maxLong) {
    return {
      width: Math.max(16, Math.round(w / 16) * 16),
      height: Math.max(16, Math.round(h / 16) * 16),
    }
  }
  const scale = maxLong / longEdge
  return {
    width: Math.max(16, Math.round((w * scale) / 16) * 16),
    height: Math.max(16, Math.round((h * scale) / 16) * 16),
  }
}

/**
 * Low-latency Annex-B H.264 Access Unit assembler for Android `screenrecord --output-format=h264 -`.
 * Emits complete WebCodecs-ready Annex-B Access Units immediately upon next start-code arrival,
 * plus an adaptive 22–45ms tail flush so the very last pen stroke never stalls on a static screen.
 */
export class AnnexBAccessUnitParser {
  constructor({ onConfig, onAccessUnit, onTextError } = {}) {
    this.onConfig = onConfig || (() => {})
    this.onAccessUnit = onAccessUnit || (() => {})
    this.onTextError = onTextError || (() => {})
    this.buf = Buffer.alloc(0)
    this.sps = null
    this.pps = null
    this.spsBody = null
    this.ppsBody = null
    this.codec = null
    this.lastConfigSig = ''
    this.pendingNonVcl = []
    this.pendingVcl = []
    this.pendingIsKey = false
    this.flushTimer = null
    this.sawStartCode = false
  }

  _findStartCodes(b) {
    const out = []
    const len = b.length
    for (let i = 0; i < len - 2; i++) {
      if (b[i] === 0 && b[i + 1] === 0) {
        if (b[i + 2] === 1) {
          out.push({ pos: i, len: 3 })
          i += 2
        } else if (i + 3 < len && b[i + 2] === 0 && b[i + 3] === 1) {
          out.push({ pos: i, len: 4 })
          i += 3
        }
      }
    }
    return out
  }

  _flushAu() {
    if (!this.pendingVcl.length) return
    let data
    if (this.pendingIsKey) {
      const parts = []
      if (this.sps) parts.push(this.sps)
      if (this.pps) parts.push(this.pps)
      for (const p of this.pendingNonVcl) parts.push(p)
      for (const p of this.pendingVcl) parts.push(p)
      data = Buffer.concat(parts)
    } else {
      const parts = [...this.pendingNonVcl, ...this.pendingVcl]
      data = parts.length === 1 ? parts[0] : Buffer.concat(parts)
    }
    const isKey = this.pendingIsKey
    this.pendingNonVcl = []
    this.pendingVcl = []
    this.pendingIsKey = false
    this.onAccessUnit({ isKey, data, codec: this.codec || 'avc1.42c028' })
  }

  _emitConfigIfReady() {
    if (!this.spsBody || !this.ppsBody || !this.codec) return
    const spsBase64 = this.spsBody.toString('base64')
    const ppsBase64 = this.ppsBody.toString('base64')
    const sig = `${this.codec}|${spsBase64}|${ppsBase64}`
    if (sig === this.lastConfigSig) return
    this.lastConfigSig = sig
    this.onConfig({ codec: this.codec, spsBase64, ppsBase64 })
  }

  _consumeNal(nalBody) {
    if (!nalBody || !nalBody.length) return
    const nalType = nalBody[0] & 0x1f
    const prefixed = Buffer.concat([START_CODE_4, nalBody])
    if (nalType === 7) {
      this._flushAu()
      this.sps = prefixed
      this.spsBody = Buffer.from(nalBody)
      if (nalBody.length >= 4) {
        this.codec = `avc1.${hex2(nalBody[1])}${hex2(nalBody[2])}${hex2(nalBody[3])}`
      }
      this._emitConfigIfReady()
    } else if (nalType === 8) {
      this._flushAu()
      this.pps = prefixed
      this.ppsBody = Buffer.from(nalBody)
      this._emitConfigIfReady()
    } else if (nalType === 6 || nalType === 9) {
      this._flushAu()
      this.pendingNonVcl.push(prefixed)
    } else if (nalType === 5 || nalType === 1) {
      // In H.264 slice header, bit 7 of byte 1 is the leading bit of Exp-Golomb first_mb_in_slice (1 => 0 => start of new frame)
      const isFirstSlice = nalBody.length > 1 && (nalBody[1] & 0x80) !== 0
      if (this.pendingVcl.length > 0 && isFirstSlice) {
        this._flushAu()
      }
      this.pendingVcl.push(prefixed)
      if (nalType === 5) this.pendingIsKey = true
    }
  }

  _flushTail() {
    this.flushTimer = null
    if (!this.buf.length) return
    const scs = this._findStartCodes(this.buf)
    if (!scs.length) return
    const last = scs[scs.length - 1]
    const nalBody = this.buf.subarray(last.pos + last.len)
    if (!nalBody.length) return
    const nalType = nalBody[0] & 0x1f
    if (nalType === 1 || nalType === 5) {
      this._consumeNal(nalBody)
      this._flushAu()
      this.buf = Buffer.alloc(0)
    }
  }

  push(chunk) {
    if (!chunk || !chunk.length) return
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : Buffer.from(chunk)
    const scs = this._findStartCodes(this.buf)
    if (!scs.length) {
      if (!this.sawStartCode && this.buf.length >= 6) {
        const txt = this.buf.toString('utf8', 0, Math.min(this.buf.length, 512))
        if (/ERROR:|INVALID_LAYER_STACK|Unknown option|Usage:|unable|failed/i.test(txt)) {
          this.onTextError(txt.trim())
          this.buf = Buffer.alloc(0)
          return
        }
      }
      if (this.buf.length > 131072) this.buf = this.buf.subarray(this.buf.length - 4)
      return
    }

    this.sawStartCode = true
    for (let i = 0; i < scs.length - 1; i++) {
      const start = scs[i].pos + scs[i].len
      const end = scs[i + 1].pos
      if (end > start) {
        this._consumeNal(this.buf.subarray(start, end))
      }
    }

    const last = scs[scs.length - 1]
    this.buf = Buffer.from(this.buf.subarray(last.pos))

    const tailBody = this.buf.subarray(last.len)
    if (tailBody.length >= 4) {
      const tailType = tailBody[0] & 0x1f
      if (tailType === 1 || tailType === 5) {
        // Active motion flushes in 0ms on the next start code; idle tail flush protects bursty Wi-Fi keyframes (~68ms spread) without feeling laggy!
        const delay = tailType === 5 ? 220 : 110
        this.flushTimer = setTimeout(() => this._flushTail(), delay)
      }
    }
  }

  end() {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    this._flushTail()
    this._flushAu()
    this.buf = Buffer.alloc(0)
  }
}

function encodePacket(type, payloadBuf, tsMs = null) {
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(payloadBuf || '')
  if (tsMs != null) {
    const hdr = Buffer.allocUnsafe(9)
    hdr[0] = type
    hdr.writeUInt32BE(payload.length, 1)
    hdr.writeUInt32BE((tsMs >>> 0), 5)
    return Buffer.concat([hdr, payload])
  }
  const hdr = Buffer.allocUnsafe(5)
  hdr[0] = type
  hdr.writeUInt32BE(payload.length, 1)
  return Buffer.concat([hdr, payload])
}

async function probeAdbDisplay(adb, serial, maxLong = 1536) {
  const cmd = 'echo SDK=$(getprop ro.build.version.sdk); wm size 2>/dev/null; dumpsys input 2>/dev/null | grep -m1 SurfaceOrientation; dumpsys window displays 2>/dev/null | grep -m1 mCurrentRotation'
  const r = await execFileAsync(adb, ['-s', String(serial), 'shell', cmd], { timeout: 2800 })
  const text = String(r.stdout || '')
  const sdkMatch = text.match(/SDK=(\d+)/)
  const sdk = sdkMatch ? Number(sdkMatch[1]) : 31
  const sizeMatch = text.match(/Override size:\s*(\d+)x(\d+)/i) || text.match(/Physical size:\s*(\d+)x(\d+)/i)
  let width = sizeMatch ? Number(sizeMatch[1]) : 0
  let height = sizeMatch ? Number(sizeMatch[2]) : 0
  const rotNum = text.match(/SurfaceOrientation:\s*(\d)/)
  const rotText = text.match(/mCurrentRotation=ROTATION_(\d+)/)
  const isRotated = (rotNum && (rotNum[1] === '1' || rotNum[1] === '3')) || (rotText && (rotText[1] === '90' || rotText[1] === '270'))
  if (isRotated && width && height) {
    const tmp = width
    width = height
    height = tmp
  }
  return { sdk, width, height, streamSize: calcBestH264Size(width, height, maxLong) }
}

const PROJECTION_APP_RE = /airplay|quicktime|letsview|apowermirror|vysor|mirror|cast|sidecar|spacedesk|superdisplay|duet|xiaomi|miui|huawei|honor|lenovo|smart\s*connect|samsung\s*flow|goodnotes|notability|onenote|freeform|notes|xournal|excalidraw|concepts|marginnote|liquidtext|幕享|乐播|傲软|投屏|镜像|多屏|随航|笔记|白板|平板/i
const TERMINAL_OWNER_RE = /^(终端|Terminal|iTerm2?|Warp|WezTerm|Alacritty|kitty|WindowsTerminal|cmd|powershell|pwsh)$/i
const IGNORED_MAC_OWNERS_RE = /^(Window Server|Control Center|Dock|SystemUIServer|Notification Center|Wallpaper|Spotlight|WindowManager|loginwindow|AutoFill|自动填充|微信输入法|TextInputMenuAgent|universalAccessAuthWarn|CoreServicesUIAgent|ScreenCapture|screencaptureui)$/i

function execFileAsync(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, {
      timeout: opts.timeout ?? 6000,
      maxBuffer: opts.maxBuffer ?? 16 * 1024 * 1024,
      encoding: opts.encoding ?? 'utf8',
      windowsHide: true,
    }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        code: err && typeof err.code === 'number' ? err.code : (err ? 1 : 0),
        stdout,
        stderr: String(stderr || (err ? err.message : '')),
      })
    })
  })
}

const MAC_LIST_JXA = `
ObjC.import('CoreGraphics');
ObjC.import('AppKit');
ObjC.import('Foundation');

const screens = ObjC.unwrap($.NSScreen.screens);
const displays = [];
for (let i = 0; i < screens.length; i++) {
  const f = screens[i].frame;
  const name = screens[i].localizedName ? ObjC.unwrap(screens[i].localizedName) : ('显示器 ' + (i + 1));
  displays.push({
    kind: 'display',
    index: i + 1,
    name: String(name),
    width: Math.round(Number(f.size.width || 0)),
    height: Math.round(Number(f.size.height || 0)),
    isMain: i === 0
  });
}

const rawAll = $.CGWindowListCopyWindowInfo(
  $.kCGWindowListOptionAll | $.kCGWindowListExcludeDesktopElements,
  $.kCGNullWindowID
);
const list = ObjC.deepUnwrap(ObjC.castRefToObject(rawAll)) || [];
const windows = [];
for (const w of list) {
  const layer = Number(w.kCGWindowLayer || 0);
  if (layer !== 0) continue;
  const b = w.kCGWindowBounds || {};
  const x = Math.round(Number(b.X || 0));
  const y = Math.round(Number(b.Y || 0));
  const width = Math.round(Number(b.Width || 0));
  const height = Math.round(Number(b.Height || 0));
  if (width < 150 || height < 120) continue;
  const onScreen = Boolean(w.kCGWindowIsOnscreen);
  // Skip Cocoa/SDL phantom 500x500 offscreen placeholder windows
  if (!onScreen && x === 0 && width === 500 && height === 500) continue;
  const owner = String(w.kCGWindowOwnerName || '').trim();
  if (!owner) continue;
  windows.push({
    kind: 'window',
    id: Number(w.kCGWindowNumber),
    owner,
    title: String(w.kCGWindowName || '').trim(),
    width,
    height,
    onScreen,
    pid: Number(w.kCGWindowOwnerPID || 0)
  });
}
JSON.stringify({ displays, windows });
`

const WIN_LIST_PS = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Diagnostics;

public class OmfWinEnum {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

  public static List<Dictionary<string, object>> GetWindows() {
    var list = new List<Dictionary<string, object>>();
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      int len = GetWindowTextLength(hWnd);
      if (len <= 0) return true;
      var sb = new StringBuilder(len + 1);
      GetWindowText(hWnd, sb, sb.Capacity);
      string title = sb.ToString().Trim();
      if (string.IsNullOrEmpty(title)) return true;
      RECT r;
      if (!GetWindowRect(hWnd, out r)) return true;
      int w = r.Right - r.Left;
      int h = r.Bottom - r.Top;
      if (w < 150 || h < 120) return true;
      uint pid;
      GetWindowThreadProcessId(hWnd, out pid);
      string owner = "";
      try { owner = Process.GetProcessById((int)pid).ProcessName; } catch {}
      list.Add(new Dictionary<string, object> {
        { "kind", "window" },
        { "id", hWnd.ToInt64() },
        { "owner", owner },
        { "title", title },
        { "width", w },
        { "height", h },
        { "onScreen", true },
        { "pid", (int)pid }
      });
      return true;
    }, IntPtr.Zero);
    return list;
  }
}
"@
$screens = [System.Windows.Forms.Screen]::AllScreens
$displays = @()
for ($i = 0; $i -lt $screens.Length; $i++) {
  $s = $screens[$i]
  $displays += @{
    kind = "display"
    index = ($i + 1)
    name = if ($s.Primary) { "主屏幕 ($($s.Bounds.Width)x$($s.Bounds.Height))" } else { "外接屏幕 $($i + 1) ($($s.Bounds.Width)x$($s.Bounds.Height))" }
    width = $s.Bounds.Width
    height = $s.Bounds.Height
    isMain = [bool]$s.Primary
  }
}
$windows = [OmfWinEnum]::GetWindows()
@{ displays = $displays; windows = $windows } | ConvertTo-Json -Depth 4 -Compress
`

async function listAdbSources() {
  const adb = findAdbBinary()
  if (!adb) return []
  const r = await execFileAsync(adb, ['devices'], { timeout: 3000 })
  if (!r.ok) return []
  const serials = String(r.stdout || '')
    .split('\n')
    .slice(1)
    .map(l => l.trim())
    .filter(l => /\tdevice$/.test(l))
    .map(l => l.split('\t')[0].trim())
    .filter(Boolean)

  const out = []
  for (const serial of serials) {
    let model = serial
    try {
      const mr = await execFileAsync(adb, ['-s', serial, 'shell', 'getprop', 'ro.product.model'], { timeout: 2000 })
      const m = String(mr.stdout || '').trim()
      if (m) model = m
    } catch {}
    const isLan = serial.includes(':') || /_adb-tls-connect\./i.test(serial)
    out.push({
      kind: 'adb',
      transport: isLan ? 'lan' : 'usb',
      category: isLan ? 'lan-adb' : 'usb-adb',
      key: `adb:${serial}`,
      serial,
      model,
      label: isLan ? `${model} · 无线` : `${model} · 有线`,
      subLabel: isLan ? `局域网 ${serial.split(':')[0]}` : `USB 设备 ${serial}`,
      badge: isLan ? '无线' : 'USB',
      recommended: false,
      priority: 50,
    })
  }
  return out
}

function rankAndFormatSources({ windows = [], displays = [], adbDevices = [], customPinnedOwners = [] }) {
  const pinnedSet = new Set((customPinnedOwners || []).map(s => String(s || '').trim().toLowerCase()).filter(Boolean))
  const items = []

  for (const w of windows) {
    if (IS_MAC && IGNORED_MAC_OWNERS_RE.test(w.owner || '')) continue
    const combined = `${w.owner || ''} ${w.title || ''}`
    const ownerLow = String(w.owner || '').trim().toLowerCase()
    const isSelf = /DeepSeek Harness/i.test(w.owner || '')
    const isTerminal = TERMINAL_OWNER_RE.test(w.owner || '')
    const isUserPinned = pinnedSet.has(ownerLow)
    const isProjection = !isSelf && (isUserPinned || (!isTerminal && PROJECTION_APP_RE.test(combined)))
    let priority = 30
    if (isProjection) priority = 100 + (w.onScreen ? 10 : 0)
    else if (isSelf) priority = 5
    else if (w.onScreen) priority = 50
    else priority = 25

    const areaBonus = Math.min(8, Math.floor(((w.width || 0) * (w.height || 0)) / 300000))
    const label = w.title ? `${w.owner} — ${w.title}` : (w.owner || `窗口 #${w.id}`)
    items.push({
      kind: 'window',
      category: isProjection ? 'projection' : 'other',
      key: `window:${w.id}`,
      id: w.id,
      owner: w.owner,
      title: w.title || '',
      label,
      subLabel: `${w.width}×${w.height}${w.onScreen ? '' : ' · 后台/其他桌面'}`,
      width: w.width,
      height: w.height,
      onScreen: Boolean(w.onScreen),
      recommended: false,
      badge: isUserPinned ? '常用窗口' : (isProjection ? '投屏窗口' : (w.onScreen ? '运行中' : '后台')),
      priority: priority + areaBonus,
    })
  }

  for (const d of adbDevices) {
    items.push(d)
  }

  for (const disp of displays) {
    const isSecondary = !disp.isMain
    items.push({
      kind: 'display',
      category: isSecondary ? 'display-ext' : 'other',
      key: `display:${disp.index}`,
      index: disp.index,
      label: isSecondary ? `外接屏幕 ${disp.index} · ${disp.name}` : `主屏幕 · ${disp.name}`,
      subLabel: `${disp.width}×${disp.height}`,
      width: disp.width,
      height: disp.height,
      isMain: Boolean(disp.isMain),
      recommended: false,
      badge: isSecondary ? '外接屏' : '主屏幕',
      priority: isSecondary ? 60 : 12,
    })
  }

  items.sort((a, b) => (b.priority - a.priority) || a.label.localeCompare(b.label))
  return items
}

async function captureMacOnce(target, lossless = false) {
  const ext = lossless ? 'png' : 'jpg'
  const mediaType = lossless ? 'image/png' : 'image/jpeg'
  const tmpFile = join(tmpdir(), `omf-cap-${Date.now()}-${randomBytes(4).toString('hex')}.${ext}`)
  const args = target.kind === 'window'
    ? ['-l', String(target.id), '-x', '-o', '-t', ext, tmpFile]
    : ['-D', String(target.index || 1), '-x', '-t', ext, tmpFile]

  try {
    const r = await execFileAsync('/usr/sbin/screencapture', args, { timeout: 5000 })
    if (!r.ok || !existsSync(tmpFile)) {
      const errText = (r.stderr || r.stdout || '').trim()
      const likelyPerm = /could not create image|not permitted|permission/i.test(errText) || !existsSync(tmpFile)
      return {
        ok: false,
        permissionRequired: likelyPerm,
        error: likelyPerm
          ? 'macOS 尚未授予 DeepSeek Harness「录屏与系统录音」权限（或目标窗口已关闭）。'
          : (errText || '窗口捕获失败'),
      }
    }
    const buf = readFileSync(tmpFile)
    if (!buf.length) {
      return { ok: false, permissionRequired: true, error: '捕获到的画面为空，请检查 macOS 录屏权限。' }
    }
    return { ok: true, buffer: buf, mediaType }
  } finally {
    try { if (existsSync(tmpFile)) unlinkSync(tmpFile) } catch {}
  }
}

async function captureWinOnce(target, lossless = false) {
  const fmt = lossless ? 'Png' : 'Jpeg'
  const mediaType = lossless ? 'image/png' : 'image/jpeg'
  const psScript = target.kind === 'window'
    ? `
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Drawing;
using System.Runtime.InteropServices;
public class OmfWinCap {
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  public static Bitmap Capture(IntPtr hWnd) {
    RECT r;
    if (!GetWindowRect(hWnd, out r)) return null;
    int w = r.Right - r.Left; int h = r.Bottom - r.Top;
    if (w <= 0 || h <= 0) return null;
    var bmp = new Bitmap(w, h);
    using (var g = Graphics.FromImage(bmp)) {
      IntPtr hdc = g.GetHdc();
      bool ok = PrintWindow(hWnd, hdc, 2);
      g.ReleaseHdc(hdc);
      if (!ok) g.CopyFromScreen(r.Left, r.Top, 0, 0, new Size(w, h));
    }
    return bmp;
  }
}
"@
$bmp = [OmfWinCap]::Capture([IntPtr]::new(${Number(target.id)}))
if ($null -eq $bmp) { exit 2 }
$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::${fmt})
$bmp.Dispose()
[Convert]::ToBase64String($ms.ToArray())
`
    : `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$screens = [System.Windows.Forms.Screen]::AllScreens
$idx = [Math]::Max(0, [Math]::Min($screens.Length - 1, ${Math.max(0, (Number(target.index) || 1) - 1)}))
$b = $screens[$idx].Bounds
$bmp = New-Object System.Drawing.Bitmap($b.Width, $b.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$g.Dispose()
$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::${fmt})
$bmp.Dispose()
[Convert]::ToBase64String($ms.ToArray())
`

  const r = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
    timeout: 6000,
    maxBuffer: 25 * 1024 * 1024,
  })
  if (!r.ok || !String(r.stdout || '').trim()) {
    return { ok: false, error: '无法捕获所选 Windows 窗口（可能已最小化或关闭）' }
  }
  const buf = Buffer.from(String(r.stdout).trim(), 'base64')
  if (!buf.length) return { ok: false, error: '捕获画面为空' }
  return { ok: true, buffer: buf, mediaType }
}

async function captureAdbOnce(serial) {
  const adb = findAdbBinary()
  if (!adb) return { ok: false, error: '未找到 adb 工具' }
  const args = serial ? ['-s', String(serial), 'exec-out', 'screencap', '-p'] : ['exec-out', 'screencap', '-p']
  const r = await execFileAsync(adb, args, {
    encoding: 'buffer',
    timeout: 6000,
    maxBuffer: 25 * 1024 * 1024,
  })
  if (!r.ok || !Buffer.isBuffer(r.stdout) || r.stdout.length < 24) {
    return { ok: false, error: '无法从已连安卓设备读取画面，请确认数据线已连接且平板已亮屏解锁' }
  }
  // Verify PNG magic signature (89 50 4E 47)
  if (r.stdout[0] !== 0x89 || r.stdout[1] !== 0x50 || r.stdout[2] !== 0x4e || r.stdout[3] !== 0x47) {
    return { ok: false, error: '设备截屏数据异常，请确认设备已解锁并允许 USB 调试' }
  }
  return { ok: true, buffer: r.stdout, mediaType: 'image/png' }
}

export class NativeCaptureManager {
  constructor() {
    this.running = false
    this.activeTarget = null
    this.streamMode = 'image' // 'h264' | 'image'
    this.streamId = 0
    this.timer = null
    this.inFlight = false
    this.lastError = null
    this.permissionRequired = false
    this.savedPages = [] // [{ pageNumber, buffer, mediaType, savedAt }]
    this.questionId = null
    // Real-time Hardware H.264 ADB streaming state
    this.h264Proc = null
    this.h264Parser = null
    this.h264RetryTimer = null
    this.h264Clients = new Set()
    this.h264Config = null
    this.h264LastKey = null
    this.h264State = 'idle' // 'idle' | 'starting' | 'streaming' | 'asleep' | 'restarting' | 'fallback'
    this.h264StateMsg = ''
    this.h264StartedAt = 0
    this.h264CastManager = null
    this.h264OmitSize = false
    this.h264Quality = 'native' // 'native' | 'hd' | 'smooth'
  }

  async listSources(opts = {}) {
    let windows = []
    let displays = []
    const adbPromise = listAdbSources()

    if (IS_MAC) {
      const r = await execFileAsync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', MAC_LIST_JXA], { timeout: 5000 })
      if (r.ok && r.stdout) {
        try {
          const parsed = JSON.parse(String(r.stdout).trim())
          windows = Array.isArray(parsed.windows) ? parsed.windows : []
          displays = Array.isArray(parsed.displays) ? parsed.displays : []
        } catch {}
      }
    } else if (IS_WIN) {
      const r = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN_LIST_PS], { timeout: 6000 })
      if (r.ok && r.stdout) {
        try {
          const parsed = JSON.parse(String(r.stdout).trim())
          windows = Array.isArray(parsed.windows) ? parsed.windows : (parsed.windows ? [parsed.windows] : [])
          displays = Array.isArray(parsed.displays) ? parsed.displays : (parsed.displays ? [parsed.displays] : [])
        } catch {}
      }
    }

    const adbDevices = await adbPromise
    const sources = rankAndFormatSources({
      windows,
      displays,
      adbDevices,
      customPinnedOwners: Array.isArray(opts.customPinnedOwners) ? opts.customPinnedOwners : [],
    })
    return {
      ok: true,
      engineVersion: CAPTURE_ENGINE_VERSION,
      platform: process.platform,
      sources,
      binInfo: getBundledBinInfo(),
      status: this.getStatus(),
    }
  }

  async setupWirelessAdb(opts = {}) {
    const adb = findAdbBinary()
    if (!adb) {
      return { ok: false, error: '未检测到 adb 工具。可将 adb 放入插件 bin/ 目录或安装 Android Platform-Tools。' }
    }

    // Mode B: Direct Android 11+ wireless connect / pair by IP:Port (never needs USB cable!)
    const mode = String(opts.mode || '').trim().toLowerCase()
    const rawAddr = String(opts.address || '').trim()
    if (mode === 'connect' && !rawAddr) {
      return { ok: false, error: '请先输入平板的局域网 IP:端口（如 192.168.1.25:5555）。' }
    }
    if (rawAddr) {
      if (opts.pairAddress && opts.pairCode) {
        const pr = await execFileAsync(adb, ['pair', String(opts.pairAddress).trim(), String(opts.pairCode).trim()], { timeout: 8000 })
        if (!pr.ok || /failed|error/i.test(pr.stdout + pr.stderr)) {
          return { ok: false, error: '配对失败：' + (pr.stderr || pr.stdout || '请核对配对地址与 6 位配对码').trim() }
        }
      }
      const targetAddr = rawAddr.includes(':') ? rawAddr : `${rawAddr}:5555`
      const cr = await execFileAsync(adb, ['connect', targetAddr], { timeout: 6000 })
      const outText = String(cr.stdout || cr.stderr || '').trim()
      if (!cr.ok || /unable|failed|refused|cannot/i.test(outText)) {
        return { ok: false, error: '连接无线设备失败：' + (outText || '请确认电脑与平板在同一局域网且端口正确') }
      }
      const listed = await this.listSources()
      return { ok: true, wirelessSerial: targetAddr, message: `已通过局域网无线直连 ${targetAddr}！`, sources: listed.sources }
    }

    // Mode A: One-click promote plugged-in USB device to wireless LAN ADB (then user can unplug USB!)
    const adbList = await listAdbSources()
    const usbDev = opts.serial
      ? adbList.find(d => d.serial === opts.serial)
      : adbList.find(d => d.transport === 'usb')
    if (!usbDev) {
      return { ok: false, error: '未检测到通过数据线连接的安卓设备。请先插一次 USB 线点一键转无线，或在下方直接输入平板「无线调试」IP:端口。' }
    }

    const routeRes = await execFileAsync(adb, ['-s', usbDev.serial, 'shell', 'ip', 'route'], { timeout: 3500 })
    let ipMatch = String(routeRes.stdout || '').match(/src\s+(\d+\.\d+\.\d+\.\d+)/)
    if (!ipMatch) {
      const addrRes = await execFileAsync(adb, ['-s', usbDev.serial, 'shell', 'ip', '-f', 'inet', 'addr', 'show', 'wlan0'], { timeout: 3500 })
      ipMatch = String(addrRes.stdout || '').match(/inet\s+(\d+\.\d+\.\d+\.\d+)/)
    }
    const tabletIp = ipMatch && ipMatch[1]
    if (!tabletIp || tabletIp.startsWith('127.')) {
      return { ok: false, error: '未能读取平板的 Wi-Fi IP，请确认平板已连接与电脑相同的 Wi-Fi。' }
    }

    const port = Number(opts.port) || 5555
    const tp = await execFileAsync(adb, ['-s', usbDev.serial, 'tcpip', String(port)], { timeout: 5000 })
    if (!tp.ok) {
      return { ok: false, error: '开启平板无线端口失败：' + (tp.stderr || tp.stdout || '').trim() }
    }

    await new Promise(r => setTimeout(r, 900))
    const wirelessSerial = `${tabletIp}:${port}`
    const cn = await execFileAsync(adb, ['connect', wirelessSerial], { timeout: 6000 })
    const cnText = String(cn.stdout || cn.stderr || '').trim()
    if (!cn.ok || /unable|failed|refused|cannot/i.test(cnText)) {
      return { ok: false, error: `已开启平板 ${wirelessSerial}，但电脑未能直连（请确认同 Wi-Fi 且未开启 AP 隔离）：${cnText}` }
    }
    const listed = await this.listSources()
    return {
      ok: true,
      ip: tabletIp,
      wirelessSerial,
      message: `已开启局域网无线直连（${wirelessSerial}），现在可以拔掉数据线继续无线投屏！`,
      sources: listed.sources,
    }
  }

  async captureOnce(target, opts = {}) {
    if (!target || !target.kind) return { ok: false, error: '无效的捕获目标' }
    const lossless = Boolean(opts.lossless)
    if (target.kind === 'adb') return captureAdbOnce(target.serial)
    if (IS_MAC) return captureMacOnce(target, lossless)
    if (IS_WIN) return captureWinOnce(target, lossless)
    return { ok: false, error: '当前操作系统暂不支持原生窗口捕获，请使用扫码投屏或传图' }
  }

  getStatus() {
    return {
      engineVersion: CAPTURE_ENGINE_VERSION,
      running: this.running,
      activeTarget: this.activeTarget,
      streamMode: this.streamMode,
      streamId: this.streamId,
      h264Quality: this.h264Quality,
      h264State: this.h264State,
      h264StateMsg: this.h264StateMsg,
      savedPageCount: this.savedPages.length,
      lastError: this.lastError,
      permissionRequired: this.permissionRequired,
    }
  }

  _broadcastVideoPacket(buf, predicate = null) {
    if (!this.h264Clients.size) return
    for (const client of Array.from(this.h264Clients)) {
      if (predicate && !predicate(client)) continue
      try {
        if (client.res.destroyed || client.res.writableEnded) {
          this.h264Clients.delete(client)
          continue
        }
        // Prevent latency buildup if a slow consumer falls behind
        if (client.res.writableLength > 4 * 1024 * 1024) {
          client.sentKey = false
          continue
        }
        client.res.write(buf)
      } catch {
        this.h264Clients.delete(client)
      }
    }
  }

  _broadcastVideoStatus(state, message = '') {
    this.h264State = state
    this.h264StateMsg = message
    const pkt = encodePacket(0x04, JSON.stringify({ state, message }))
    this._broadcastVideoPacket(pkt)
  }

  attachVideoStream(res) {
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    try { res.socket?.setNoDelay(true) } catch {}
    const client = { res, sentKey: false }
    this.h264Clients.add(client)

    try {
      if (this.h264Config) {
        res.write(encodePacket(0x01, JSON.stringify(this.h264Config)))
      }
      if (this.h264LastKey) {
        res.write(encodePacket(0x02, this.h264LastKey.data, this.h264LastKey.tsMs))
        client.sentKey = true
      }
      if (this.h264State && this.h264State !== 'idle') {
        res.write(encodePacket(0x04, JSON.stringify({ state: this.h264State, message: this.h264StateMsg })))
      }
    } catch {
      this.h264Clients.delete(client)
      return
    }

    const hb = setInterval(() => {
      if (res.destroyed || res.writableEnded) {
        clearInterval(hb)
        this.h264Clients.delete(client)
        return
      }
      try { res.write(Buffer.from([0x00])) } catch { clearInterval(hb); this.h264Clients.delete(client) }
    }, 10000)
    res.on('close', () => {
      clearInterval(hb)
      this.h264Clients.delete(client)
    })
  }

  _stopH264ProcessOnly() {
    if (this.h264RetryTimer) {
      clearTimeout(this.h264RetryTimer)
      this.h264RetryTimer = null
    }
    if (this.h264Parser) {
      try { this.h264Parser.end() } catch {}
      this.h264Parser = null
    }
    if (this.h264Proc) {
      const p = this.h264Proc
      this.h264Proc = null
      try { p.kill('SIGTERM') } catch {}
      setTimeout(() => { try { p.kill('SIGKILL') } catch {} }, 400)
    }
  }

  _startImagePollLoop(castManager, intervalMs) {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    const tick = async () => {
      if (!this.running || !this.activeTarget || this.streamMode !== 'image') return
      if (this.inFlight) {
        this.timer = setTimeout(tick, intervalMs)
        return
      }
      this.inFlight = true
      try {
        const cap = await this.captureOnce(this.activeTarget, { lossless: false })
        if (!this.running || this.streamMode !== 'image') return
        if (cap.ok) {
          this.lastError = null
          this.permissionRequired = false
          castManager.pushFrame({
            buffer: cap.buffer,
            mediaType: cap.mediaType,
            source: this.activeTarget.kind === 'adb' ? 'adb-direct' : 'window-capture',
            questionId: this.questionId,
            live: true,
          })
        } else {
          this.lastError = cap.error || '捕获中断'
          this.permissionRequired = Boolean(cap.permissionRequired)
          if (cap.permissionRequired) {
            this.stopStream(false)
            return
          }
        }
      } catch (err) {
        this.lastError = err && err.message ? err.message : String(err)
      } finally {
        this.inFlight = false
        if (this.running && this.streamMode === 'image') this.timer = setTimeout(tick, intervalMs)
      }
    }
    this.timer = setTimeout(tick, intervalMs)
  }

  async _spawnAdbH264(myStreamId) {
    if (!this.running || this.streamId !== myStreamId || !this.activeTarget || this.activeTarget.kind !== 'adb') return
    const adb = findAdbBinary()
    if (!adb) {
      this._fallbackAdbToImage('未找到 adb 工具')
      return
    }
    const serial = String(this.activeTarget.serial || '')
    const isLan = this.activeTarget.transport === 'lan' || serial.includes(':')
    const quality = this.h264Quality || 'native'
    // Quality profiles benchmarked on live 1840x2944 Android tablet over LAN Wi-Fi:
    // - native (default): full tablet pixels (omit --size) @ 12Mbps LAN / 16Mbps USB (~200KB keyframe in ~470ms, razor-sharp Retina text!)
    // - hd: maxLong 2304 (e.g. 1440x2304) @ 8Mbps LAN / 10Mbps USB
    // - smooth: maxLong 1536 (e.g. 960x1536) @ 4Mbps LAN / 5Mbps USB
    const maxLong = quality === 'smooth' ? 1536 : (quality === 'hd' ? 2304 : 0)
    const probe = await probeAdbDisplay(adb, serial, maxLong || 4096)
    if (!this.running || this.streamId !== myStreamId) return

    const bitrate = quality === 'smooth'
      ? (isLan ? '4000000' : '5000000')
      : (quality === 'hd'
          ? (isLan ? '8000000' : '10000000')
          : (isLan ? '12000000' : '16000000'))
    const timeLimit = probe.sdk >= 31 ? '0' : '180'
    const args = ['-s', serial, 'exec-out', 'screenrecord', '--output-format=h264', '--bit-rate', bitrate, '--time-limit', timeLimit]
    if (quality !== 'native' && !this.h264OmitSize && probe.streamSize) {
      args.push('--size', `${probe.streamSize.width}x${probe.streamSize.height}`)
    }
    args.push('-')

    this._stopH264ProcessOnly()
    this.h264LastKey = null
    this.h264StartedAt = Date.now()
    let gotAnyFrame = false
    let errText = ''

    const parser = new AnnexBAccessUnitParser({
      onConfig: ({ codec, spsBase64, ppsBase64 }) => {
        if (!this.running || this.streamId !== myStreamId) return
        this.h264Config = {
          codec,
          spsBase64,
          ppsBase64,
          width: probe.streamSize ? probe.streamSize.width : probe.width,
          height: probe.streamSize ? probe.streamSize.height : probe.height,
          transport: isLan ? 'lan' : 'usb',
          streamId: myStreamId,
          engineVersion: CAPTURE_ENGINE_VERSION,
        }
        this._broadcastVideoPacket(encodePacket(0x01, JSON.stringify(this.h264Config)))
      },
      onAccessUnit: ({ isKey, data, codec }) => {
        if (!this.running || this.streamId !== myStreamId) return
        if (!gotAnyFrame) {
          gotAnyFrame = true
          this.lastError = null
          if (!this.h264Config) {
            this.h264Config = {
              codec: codec || 'avc1.42c028',
              width: probe.streamSize ? probe.streamSize.width : probe.width,
              height: probe.streamSize ? probe.streamSize.height : probe.height,
              transport: isLan ? 'lan' : 'usb',
              streamId: myStreamId,
            }
            this._broadcastVideoPacket(encodePacket(0x01, JSON.stringify(this.h264Config)))
          }
          this._broadcastVideoStatus('streaming', '')
        }
        const tsMs = Math.max(0, Date.now() - this.h264StartedAt)
        if (isKey) {
          this.h264LastKey = { data, tsMs }
          const pkt = encodePacket(0x02, data, tsMs)
          for (const client of Array.from(this.h264Clients)) {
            client.sentKey = true
          }
          this._broadcastVideoPacket(pkt)
        } else {
          const pkt = encodePacket(0x03, data, tsMs)
          this._broadcastVideoPacket(pkt, c => c.sentKey)
        }
      },
      onTextError: (txt) => {
        errText = txt
      },
    })
    this.h264Parser = parser

    const proc = spawn(adb, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    this.h264Proc = proc

    proc.stdout.on('data', (chunk) => {
      if (this.h264Proc !== proc) return
      parser.push(chunk)
    })
    proc.stderr.on('data', (chunk) => {
      errText += chunk.toString('utf8')
    })
    proc.on('close', () => {
      if (this.h264Proc !== proc) return
      this.h264Proc = null
      if (!this.running || this.streamId !== myStreamId || this.streamMode !== 'h264') return

      const lower = errText.toLowerCase()
      if (/invalid_layer_stack|display state/i.test(errText)) {
        this._broadcastVideoStatus('asleep', '平板当前已息屏，点亮屏幕后将自动恢复低延迟实时投屏')
        this.h264RetryTimer = setTimeout(() => this._spawnAdbH264(myStreamId), 1600)
        return
      }
      if (!gotAnyFrame && !this.h264OmitSize && /size|configure|encoder|illegal|invalid/i.test(lower)) {
        if (this.h264Quality === 'native') {
          this.h264Quality = 'hd'
        } else {
          this.h264OmitSize = true
        }
        this.h264RetryTimer = setTimeout(() => this._spawnAdbH264(myStreamId), 200)
        return
      }
      if (!gotAnyFrame && /unknown option|usage:|not found|unsupported/i.test(lower)) {
        this._fallbackAdbToImage('设备不支持 H.264 硬件流，已自动切换极速图片同步')
        return
      }
      // Normal exit (e.g. orientation change, 180s limit on Android <=11, or transient Wi-Fi drop): restart smoothly!
      this._broadcastVideoStatus('restarting', gotAnyFrame ? '检测到方向变化或重连，正在无缝恢复...' : '正在连接平板视频流...')
      this.h264RetryTimer = setTimeout(() => this._spawnAdbH264(myStreamId), gotAnyFrame ? 250 : 1200)
    })
    proc.on('error', (err) => {
      if (this.h264Proc !== proc) return
      this._fallbackAdbToImage('视频流启动异常：' + (err && err.message ? err.message : String(err)))
    })
  }

  _fallbackAdbToImage(reason) {
    this._stopH264ProcessOnly()
    this.streamMode = 'image'
    this._broadcastVideoStatus('fallback', reason || '')
    if (this.running && this.h264CastManager) {
      this._startImagePollLoop(this.h264CastManager, 140)
    }
  }

  async startStream(target, castManager, opts = {}) {
    this.stopStream(false)
    this.lastError = null
    this.permissionRequired = false
    this.questionId = opts.questionId || null
    this.streamId += 1
    const myStreamId = this.streamId

    // Fast path for Android ADB (both USB & LAN): Hardware H.264 live video stream (~80-150ms, 30-60fps)!
    if (target && target.kind === 'adb' && opts.preferImageOnly !== true) {
      const serial = String(target.serial || '')
      const isLan = target.transport === 'lan' || serial.includes(':')
      this.activeTarget = {
        kind: 'adb',
        transport: isLan ? 'lan' : 'usb',
        key: target.key || `adb:${serial}`,
        serial,
        label: target.label || '安卓平板',
      }
      this.running = true
      this.streamMode = 'h264'
      this.h264Quality = ['native', 'hd', 'smooth'].includes(opts.quality) ? opts.quality : (this.h264Quality || 'native')
      this.h264Config = null
      this.h264LastKey = null
      this.h264OmitSize = false
      this.h264CastManager = castManager
      this._broadcastVideoStatus('starting', '正在建立原画硬件 H.264 实时通道...')

      // Start H.264 stream immediately with zero competing screencap traffic on the ADB/Wi-Fi link!
      this._spawnAdbH264(myStreamId)

      return { ok: true, status: this.getStatus() }
    }

    // Window / Display capture path (fast JPEG polling at ~120ms gap)
    const first = await this.captureOnce(target, { lossless: false })
    if (!first.ok) {
      this.lastError = first.error || '窗口捕获失败'
      this.permissionRequired = Boolean(first.permissionRequired)
      return { ok: false, error: this.lastError, permissionRequired: this.permissionRequired, status: this.getStatus() }
    }

    this.activeTarget = {
      kind: target.kind,
      key: target.key || `${target.kind}:${target.id ?? target.index ?? target.serial ?? ''}`,
      id: target.id,
      index: target.index,
      serial: target.serial,
      label: target.label || '投屏窗口',
    }
    this.running = true
    this.streamMode = 'image'

    try {
      castManager.pushFrame({
        buffer: first.buffer,
        mediaType: first.mediaType,
        source: target.kind === 'adb' ? 'adb-direct' : 'window-capture',
        questionId: this.questionId,
        live: this.savedPages.length > 0,
      })
    } catch {}

    this._startImagePollLoop(castManager, target.kind === 'adb' ? 140 : 120)
    return { ok: true, status: this.getStatus() }
  }

  stopStream(clearPages = false) {
    this.running = false
    this.streamId += 1
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this._stopH264ProcessOnly()
    for (const client of Array.from(this.h264Clients)) {
      try { client.res.end() } catch {}
    }
    this.h264Clients.clear()
    this.h264Config = null
    this.h264LastKey = null
    this.h264State = 'idle'
    this.h264StateMsg = ''
    this.activeTarget = null
    this.streamMode = 'image'
    if (clearPages) this.savedPages = []
    return this.getStatus()
  }

  async saveSnapshotPage(castManager, questionId = null, opts = {}) {
    let cap = opts && opts.dataUrl ? parseInlineDataUrl(opts.dataUrl) : null
    if (!cap) {
      if (!this.activeTarget) return { ok: false, error: '当前暂无可保存的投屏画面' }
      cap = await this.captureOnce(this.activeTarget, { lossless: true })
    }
    if (!cap || !cap.ok) return { ok: false, error: (cap && cap.error) || '截取页面失败' }
    const pageNumber = this.savedPages.length + 1
    this.savedPages.push({
      pageNumber,
      buffer: cap.buffer,
      mediaType: cap.mediaType,
      savedAt: Date.now(),
    })
    castManager.pushFrame({
      buffer: cap.buffer,
      mediaType: cap.mediaType,
      source: this.activeTarget ? (this.activeTarget.kind === 'adb' ? 'adb-direct' : 'window-capture') : 'local-snapshot',
      questionId: questionId || this.questionId,
      live: false,
      pages: this.savedPages.map((p, i) => ({ pageNumber: i + 1, buffer: p.buffer, mediaType: p.mediaType })),
    })
    return { ok: true, savedPageCount: this.savedPages.length, status: this.getStatus() }
  }

  removeSavedPage(castManager, pageNum) {
    const idx = Number(pageNum) - 1
    if (!Number.isInteger(idx) || idx < 0 || idx >= this.savedPages.length) {
      return { ok: false, error: '页码无效', status: this.getStatus() }
    }
    this.savedPages.splice(idx, 1)
    this.savedPages.forEach((p, i) => { p.pageNumber = i + 1 })
    if (this.savedPages.length > 0) {
      const last = this.savedPages[this.savedPages.length - 1]
      castManager.pushFrame({
        buffer: last.buffer,
        mediaType: last.mediaType,
        source: this.activeTarget ? (this.activeTarget.kind === 'adb' ? 'adb-direct' : 'window-capture') : 'local-snapshot',
        questionId: this.questionId,
        live: false,
        pages: this.savedPages.map((p, i) => ({ pageNumber: i + 1, buffer: p.buffer, mediaType: p.mediaType })),
      })
    } else if (!this.running) {
      castManager.clearFrame()
    } else if (castManager.latestBuffer) {
      castManager.pushFrame({
        buffer: castManager.latestBuffer,
        mediaType: castManager.latestMediaType || 'image/png',
        source: this.activeTarget && this.activeTarget.kind === 'adb' ? 'adb-direct' : 'window-capture',
        questionId: this.questionId,
        live: false,
        pages: [{ pageNumber: 1, buffer: castManager.latestBuffer, mediaType: castManager.latestMediaType || 'image/png' }],
      })
    }
    return { ok: true, savedPageCount: this.savedPages.length, status: this.getStatus() }
  }

  clearSavedPages() {
    this.savedPages = []
    return this.getStatus()
  }

  async captureForAiGrade(castManager, questionId = null, opts = {}) {
    let cap = opts && opts.dataUrl ? parseInlineDataUrl(opts.dataUrl) : null
    if (!cap) {
      if (!this.activeTarget) return { ok: false, error: '当前未开启投屏' }
      cap = await this.captureOnce(this.activeTarget, { lossless: true })
    }
    if (!cap || !cap.ok) return { ok: false, error: (cap && cap.error) || '截取判题高清画面失败', permissionRequired: Boolean(cap && cap.permissionRequired) }

    const allPages = this.savedPages.map((p, i) => ({
      pageNumber: i + 1,
      buffer: p.buffer,
      mediaType: p.mediaType,
    }))
    // Avoid duplicating if the user just clicked "+ 存一页" moments ago with identical pixels
    const lastSaved = allPages[allPages.length - 1]
    const isDupOfLast = lastSaved && Buffer.compare(lastSaved.buffer, cap.buffer) === 0
    if (!isDupOfLast) {
      allPages.push({
        pageNumber: allPages.length + 1,
        buffer: cap.buffer,
        mediaType: cap.mediaType,
      })
    }

    castManager.pushFrame({
      buffer: cap.buffer,
      mediaType: cap.mediaType,
      source: this.activeTarget ? (this.activeTarget.kind === 'adb' ? 'adb-direct' : 'window-capture') : 'local-snapshot',
      questionId: questionId || this.questionId,
      live: false,
      pages: allPages,
    })
    return { ok: true, pageCount: allPages.length, status: this.getStatus() }
  }

  openPermissionSettings() {
    if (IS_MAC) {
      try {
        const child = spawn('/usr/bin/open', ['x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'], {
          detached: true,
          stdio: 'ignore',
        })
        child.unref()
        return { ok: true }
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) }
      }
    }
    return { ok: true }
  }

  dispose() {
    this.stopStream(true)
  }
}
