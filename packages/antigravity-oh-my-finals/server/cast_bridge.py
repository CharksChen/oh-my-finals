#!/usr/bin/env python3
"""Zero-dependency LAN/USB Tablet Cast, QR, ADB, and macOS Native Capture bridge for oh-my-finals."""

from __future__ import annotations

import base64
import gzip
import json
import os
import platform
import re
import secrets
import shutil
import socket
import subprocess
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

# =============================================================================
# 1. Zero-dependency ISO/IEC 18004 QR Code SVG generator (Byte mode, EC L, V1-8)
# =============================================================================

_GF_EXP = [0] * 512
_GF_LOG = [0] * 256
_x = 1
for _i in range(255):
    _GF_EXP[_i] = _x
    _GF_LOG[_x] = _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _i in range(255, 512):
    _GF_EXP[_i] = _GF_EXP[_i - 255]

_VER_TABLE = [
    None,
    {"v": 1, "total": 26, "ec": 7, "blocks": 1, "cap": 17, "align": []},
    {"v": 2, "total": 44, "ec": 10, "blocks": 1, "cap": 32, "align": [6, 18]},
    {"v": 3, "total": 70, "ec": 15, "blocks": 1, "cap": 53, "align": [6, 22]},
    {"v": 4, "total": 100, "ec": 20, "blocks": 1, "cap": 78, "align": [6, 26]},
    {"v": 5, "total": 134, "ec": 26, "blocks": 1, "cap": 106, "align": [6, 30]},
    {"v": 6, "total": 172, "ec": 18, "blocks": 2, "cap": 134, "align": [6, 34]},
    {"v": 7, "total": 196, "ec": 20, "blocks": 2, "cap": 154, "align": [6, 22, 38]},
    {"v": 8, "total": 242, "ec": 24, "blocks": 2, "cap": 192, "align": [6, 24, 42]},
]
_VERSION_BITS = {7: 0x07C94, 8: 0x085BC}
_FORMAT_BITS_L = [0x77C4, 0x72F3, 0x7DAA, 0x789D, 0x662F, 0x6318, 0x6C41, 0x6976]
_MASK_FNS = [
    lambda r, c: (r + c) % 2 == 0,
    lambda r, c: r % 2 == 0,
    lambda r, c: c % 3 == 0,
    lambda r, c: (r + c) % 3 == 0,
    lambda r, c: ((r // 2) + (c // 3)) % 2 == 0,
    lambda r, c: ((r * c) % 2) + ((r * c) % 3) == 0,
    lambda r, c: (((r * c) % 2) + ((r * c) % 3)) % 2 == 0,
    lambda r, c: (((r + c) % 2) + ((r * c) % 3)) % 2 == 0,
]


def _gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return _GF_EXP[_GF_LOG[a] + _GF_LOG[b]]


def _rs_remainder(data: list[int], ec_count: int) -> list[int]:
    poly = [1]
    for i in range(ec_count):
        nxt = [0] * (len(poly) + 1)
        factor = _GF_EXP[i]
        for j, val in enumerate(poly):
            nxt[j] ^= val
            nxt[j + 1] ^= _gf_mul(val, factor)
        poly = nxt
    res = [0] * ec_count
    for byte in data:
        factor = byte ^ res[0]
        for j in range(ec_count - 1):
            res[j] = res[j + 1] ^ _gf_mul(poly[j + 1], factor)
        res[ec_count - 1] = _gf_mul(poly[ec_count], factor)
    return res


def make_qr_svg(text: str, pixel_size: int = 180, fg: str = "#111113", bg: str = "#ffffff", quiet: int = 3) -> str:
    raw = str(text or "").encode("utf-8")
    spec = next((s for s in _VER_TABLE[1:] if len(raw) <= s["cap"]), None)
    if not spec:
        return ""
    data_cw = spec["total"] - spec["ec"] * spec["blocks"]
    bits: list[int] = []

    def push_bits(val: int, length: int) -> None:
        for i in range(length - 1, -1, -1):
            bits.append((val >> i) & 1)

    push_bits(0b0100, 4)
    push_bits(len(raw), 8)
    for b in raw:
        push_bits(b, 8)
    push_bits(0, min(4, data_cw * 8 - len(bits)))
    while len(bits) % 8 != 0:
        bits.append(0)

    cw = []
    for i in range(0, len(bits), 8):
        v = 0
        for j in range(8):
            v = (v << 1) | bits[i + j]
        cw.append(v)
    pad = [0xEC, 0x11]
    pi = 0
    while len(cw) < data_cw:
        cw.append(pad[pi & 1])
        pi += 1

    blk_len = data_cw // spec["blocks"]
    data_blocks, ec_blocks = [], []
    for b in range(spec["blocks"]):
        sl = cw[b * blk_len : (b + 1) * blk_len]
        data_blocks.append(sl)
        ec_blocks.append(_rs_remainder(sl, spec["ec"]))

    codewords: list[int] = []
    for i in range(blk_len):
        for b in range(spec["blocks"]):
            codewords.append(data_blocks[b][i])
    for i in range(spec["ec"]):
        for b in range(spec["blocks"]):
            codewords.append(ec_blocks[b][i])

    n = spec["v"] * 4 + 17
    mat = [[0] * n for _ in range(n)]
    fn = [[False] * n for _ in range(n)]

    def set_fn(r: int, c: int, dark: bool) -> None:
        if 0 <= r < n and 0 <= c < n:
            mat[r][c] = 1 if dark else -1
            fn[r][c] = True

    for r0, c0 in ((0, 0), (0, n - 7), (n - 7, 0)):
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = r0 + dr, c0 + dc
                if 0 <= r < n and 0 <= c < n:
                    in_outer = 0 <= dr <= 6 and 0 <= dc <= 6
                    dark = in_outer and (
                        dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4)
                    )
                    set_fn(r, c, dark)

    for i in range(8, n - 8):
        set_fn(6, i, i % 2 == 0)
        set_fn(i, 6, i % 2 == 0)

    for r0 in spec["align"]:
        for c0 in spec["align"]:
            if fn[r0][c0]:
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    set_fn(r0 + dr, c0 + dc, max(abs(dr), abs(dc)) != 1)

    for i in range(9):
        if not fn[8][i]:
            set_fn(8, i, False)
        if not fn[i][8]:
            set_fn(i, 8, False)
    for i in range(n - 8, n):
        set_fn(8, i, False)
        set_fn(i, 8, False)
    set_fn(4 * spec["v"] + 9, 8, True)

    if spec["v"] in _VERSION_BITS:
        vb = _VERSION_BITS[spec["v"]]
        for i in range(18):
            bit = bool((vb >> i) & 1)
            a, b = i // 3, n - 11 + (i % 3)
            set_fn(a, b, bit)
            set_fn(b, a, bit)

    bit_idx = 0
    total_bits = len(codewords) * 8
    col = n - 1
    while col >= 1:
        if col == 6:
            col = 5
        upward = (((n - 1 - col) >> 1) % 2) == 0
        for i in range(n):
            r = (n - 1 - i) if upward else i
            for dx in range(2):
                c = col - dx
                if fn[r][c]:
                    continue
                dark = False
                if bit_idx < total_bits:
                    dark = bool((codewords[bit_idx >> 3] >> (7 - (bit_idx & 7))) & 1)
                    bit_idx += 1
                mat[r][c] = 1 if dark else -1
        col -= 2

    def write_fmt(m: list[list[int]], mask_id: int) -> None:
        fb = _FORMAT_BITS_L[mask_id]
        b_at = lambda idx: 1 if ((fb >> idx) & 1) else -1
        for i in range(6):
            m[8][i] = b_at(14 - i)
        m[8][7] = b_at(8)
        m[8][8] = b_at(7)
        m[7][8] = b_at(6)
        for i in range(6):
            m[5 - i][8] = b_at(5 - i)
        for i in range(7):
            m[n - 1 - i][8] = b_at(14 - i)
        for i in range(8):
            m[8][n - 8 + i] = b_at(7 - i)

    def penalty(m: list[list[int]]) -> int:
        sc = 0
        for r in range(n):
            run = 1
            for c in range(1, n):
                if m[r][c] == m[r][c - 1]:
                    run += 1
                    sc += 3 if run == 5 else (1 if run > 5 else 0)
                else:
                    run = 1
        for c in range(n):
            run = 1
            for r in range(1, n):
                if m[r][c] == m[r - 1][c]:
                    run += 1
                    sc += 3 if run == 5 else (1 if run > 5 else 0)
                else:
                    run = 1
        for r in range(n - 1):
            for c in range(n - 1):
                v = m[r][c]
                if v == m[r][c + 1] == m[r + 1][c] == m[r + 1][c + 1]:
                    sc += 3
        dark = sum(1 for r in range(n) for c in range(n) if m[r][c] == 1)
        pct = (dark * 100.0) / (n * n)
        sc += int(abs(pct - 50) // 5) * 10
        return sc

    best_mat = None
    best_sc = 10**9
    for mid, mfn in enumerate(_MASK_FNS):
        cp = [row[:] for row in mat]
        for r in range(n):
            for c in range(n):
                if not fn[r][c] and mfn(r, c):
                    cp[r][c] = -cp[r][c]
        write_fmt(cp, mid)
        sc = penalty(cp)
        if sc < best_sc:
            best_sc = sc
            best_mat = cp

    assert best_mat is not None
    full = n + quiet * 2
    paths: list[str] = []
    for r in range(n):
        run_start = -1
        for c in range(n + 1):
            dark = c < n and best_mat[r][c] == 1
            if dark and run_start < 0:
                run_start = c
            elif not dark and run_start >= 0:
                paths.append(f"M{run_start + quiet},{r + quiet}h{c - run_start}v1h-{c - run_start}z")
                run_start = -1
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {full} {full}" '
        f'width="{pixel_size}" height="{pixel_size}" shape-rendering="crispEdges">'
        f'<rect width="{full}" height="{full}" rx="2" fill="{bg}"/>'
        f'<path d="{"".join(paths)}" fill="{fg}"/></svg>'
    )


# =============================================================================
# 2. Network, ADB, and macOS Native Capture Helpers
# =============================================================================

PROJECTION_APP_RE = re.compile(
    r"airplay|quicktime|letsview|apowermirror|vysor|mirror|cast|sidecar|spacedesk|superdisplay|duet|"
    r"xiaomi|miui|huawei|honor|lenovo|smart\s*connect|samsung\s*flow|goodnotes|notability|onenote|"
    r"freeform|notes|xournal|excalidraw|concepts|marginnote|liquidtext|scrcpy|"
    r"幕享|乐播|傲软|投屏|镜像|多屏|随航|笔记|白板|平板",
    re.I,
)
IGNORED_MAC_OWNERS_RE = re.compile(
    r"^(Window Server|Control Center|Dock|SystemUIServer|Notification Center|Wallpaper|Spotlight|"
    r"WindowManager|loginwindow|AutoFill|自动填充|微信输入法|TextInputMenuAgent|CoreServicesUIAgent|"
    r"ScreenCapture|screencaptureui)$",
    re.I,
)

MAC_LIST_JXA = r"""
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
  const width = Math.round(Number(b.Width || 0));
  const height = Math.round(Number(b.Height || 0));
  if (width < 150 || height < 120) continue;
  const onScreen = Boolean(w.kCGWindowIsOnscreen);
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
"""


def detect_lan_ips() -> list[dict[str, Any]]:
    ranked: list[dict[str, Any]] = []
    seen: set[str] = set()
    if platform.system() == "Darwin":
        try:
            out = subprocess.check_output(["/sbin/ifconfig"], text=True, timeout=3, stderr=subprocess.DEVNULL)
            cur_iface = ""
            for line in out.splitlines():
                m_if = re.match(r"^([a-zA-Z0-9_]+):", line)
                if m_if:
                    cur_iface = m_if.group(1)
                    continue
                m_ip = re.search(r"\binet\s+(\d+\.\d+\.\d+\.\d+)\b", line)
                if m_ip and cur_iface:
                    ip = m_ip.group(1)
                    if ip.startswith("127.") or ip.startswith("169.254.") or ip in seen:
                        continue
                    seen.add(ip)
                    low = cur_iface.lower()
                    score, kind = 0, "LAN"
                    if re.search(r"rndis|usb|bridge|ncm|ethernet", low) or ip.startswith(("192.168.42.", "172.20.10.")):
                        kind, score = "USB/共享", score + 22
                    elif re.match(r"^en[01]$", low):
                        kind, score = "Wi-Fi", score + 32
                    elif low.startswith("en"):
                        kind, score = "网卡", score + 15
                    if ip.startswith("192.168."):
                        score += 25
                    elif ip.startswith("10."):
                        score += 20
                    elif re.match(r"^172\.(1[6-9]|2\d|3[0-1])\.", ip):
                        score += 15
                    if re.search(r"utun|tun|tap|veth|docker|vmware|vbox", low):
                        kind, score = "虚拟网卡", score - 40
                    ranked.append({"iface": cur_iface, "ip": ip, "kind": kind, "score": score})
        except Exception:
            pass
    if not ranked:
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
            s.close()
            if ip and not ip.startswith("127."):
                ranked.append({"iface": "default", "ip": ip, "kind": "Wi-Fi", "score": 30})
        except Exception:
            pass
    ranked.sort(key=lambda x: x["score"], reverse=True)
    return [{"iface": x["iface"], "ip": x["ip"], "kind": x["kind"]} for x in ranked]


def find_adb_binary(workspace_root: Path) -> str | None:
    arch = "arm64" if platform.machine().lower() in ("arm64", "aarch64") else "x64"
    plat = "darwin" if platform.system() == "Darwin" else platform.system().lower()
    bundled_dir = workspace_root / "packages" / "dsh-oh-my-finals" / "bin" / f"{plat}-{arch}"
    bundled_adb = bundled_dir / "adb"
    bundled_gz = bundled_dir / "adb.gz"
    if not bundled_adb.exists() and bundled_gz.exists():
        try:
            raw = gzip.decompress(bundled_gz.read_bytes())
            tmp = bundled_dir / f"adb.tmp-{os.getpid()}"
            tmp.write_bytes(raw)
            os.chmod(tmp, 0o755)
            tmp.replace(bundled_adb)
        except Exception:
            pass
    home = Path.home()
    candidates = [
        str(bundled_adb),
        str(home / ".local" / "bin" / "adb"),
        "/opt/homebrew/bin/adb",
        "/usr/local/bin/adb",
        str(home / "Library" / "Android" / "sdk" / "platform-tools" / "adb"),
        shutil.which("adb") or "",
    ]
    for c in candidates:
        if c and os.path.isfile(c) and os.access(c, os.X_OK):
            return c
    return None


def parse_data_url(data_url: str) -> tuple[str, bytes] | None:
    m = re.match(r"^data:(image/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$", str(data_url or "").strip())
    if not m:
        return None
    mt = "image/jpeg" if m.group(1) == "image/jpg" else m.group(1)
    try:
        raw = base64.b64decode(re.sub(r"\s+", "", m.group(2)))
    except Exception:
        return None
    return (mt, raw) if raw else None


class CastBridge:
    """Manages LAN/USB tablet companion server, ADB capture, macOS window capture, and multi-page snapshots."""

    def __init__(self, workspace_root: Path, tablet_html_path: Path):
        self.workspace_root = workspace_root
        self.tablet_html_path = tablet_html_path
        self._lock = threading.RLock()
        self._server: ThreadingHTTPServer | None = None
        self._thread: threading.Thread | None = None
        self.port: int | None = None
        self.ip: str = "127.0.0.1"
        self.all_ips: list[dict[str, str]] = []
        self.token: str = ""
        self.usb_device: str | None = None

        self.frame_id: int = 0
        self.latest_bytes: bytes | None = None
        self.latest_mime: str = "image/png"
        self.latest_meta: dict[str, Any] | None = None
        self.pages: list[dict[str, Any]] = []  # [{"pageNumber": 1, "bytes": ..., "mime": ...}]
        self.grade_requested_at: float = 0.0
        self.context: dict[str, Any] = {}
        # Live native capture loop state (ADB / macOS window / display)
        self.cap_running: bool = False
        self.cap_target: dict[str, Any] | None = None
        self.cap_stream_id: int = 0
        self.cap_last_error: str | None = None
        self.cap_perm_required: bool = False
        self.cap_question_id: str | None = None
        self._cap_stop_ev = threading.Event()
        self._cap_thread: threading.Thread | None = None
        self._load_disk_cache()

    def _cast_dir(self) -> Path:
        d = self.workspace_root / ".omf-cast"
        d.mkdir(parents=True, exist_ok=True)
        return d

    def _load_disk_cache(self) -> None:
        cdir = self.workspace_root / ".omf-cast"
        if not cdir.exists():
            return
        latest = cdir / "latest.png"
        if latest.is_file():
            try:
                raw = latest.read_bytes()
                if raw:
                    self.latest_bytes = raw
                    self.latest_mime = "image/png"
                    self.frame_id = 1
                    self.latest_meta = {
                        "id": 1,
                        "frameId": 1,
                        "source": "disk-cache",
                        "updatedAt": int(latest.stat().st_mtime * 1000),
                        "sizeKb": max(1, len(raw) // 1024),
                        "pageCount": 1,
                    }
            except Exception:
                pass
        loaded_pages = []
        for p in sorted(cdir.glob("page-*.png")):
            m = re.match(r"page-(\d+)\.png$", p.name)
            if m:
                try:
                    raw = p.read_bytes()
                    if raw:
                        loaded_pages.append({"pageNumber": int(m.group(1)), "bytes": raw, "mime": "image/png"})
                except Exception:
                    pass
        if loaded_pages:
            loaded_pages.sort(key=lambda x: x["pageNumber"])
            self.pages = loaded_pages
            if self.latest_meta:
                self.latest_meta["pageCount"] = len(loaded_pages)

    def _persist_disk(self) -> None:
        try:
            cdir = self._cast_dir()
            if self.latest_bytes:
                (cdir / "latest.png").write_bytes(self.latest_bytes)
            for old in cdir.glob("page-*.png"):
                try:
                    old.unlink()
                except Exception:
                    pass
            for idx, pg in enumerate(self.pages, 1):
                (cdir / f"page-{idx}.png").write_bytes(pg["bytes"])
        except Exception:
            pass

    def push_frame(
        self,
        raw: bytes,
        mime: str = "image/png",
        source: str = "local",
        question_id: str | None = None,
        live: bool = False,
        request_grade: bool = False,
        pages: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        with self._lock:
            self.frame_id += 1
            self.latest_bytes = raw
            self.latest_mime = mime
            if pages:
                self.pages = pages[:12]
            if request_grade:
                self.grade_requested_at = time.time()
            self.latest_meta = {
                "id": self.frame_id,
                "frameId": self.frame_id,
                "source": source,
                "questionId": question_id,
                "updatedAt": int(time.time() * 1000),
                "sizeKb": max(1, len(raw) // 1024),
                "pageCount": max(len(self.pages), 1),
                "savedPageCount": len(self.pages),
                "live": live,
            }
            if not live:
                self._persist_disk()
            return dict(self.latest_meta)

    def save_current_as_page(self, raw: bytes | None = None, mime: str = "image/png") -> dict[str, Any]:
        with self._lock:
            data = raw if raw is not None else self.latest_bytes
            mt = mime if raw is not None else self.latest_mime
            if not data:
                return {"ok": False, "error": "当前没有可保存的画面，请先投屏、截帧或粘贴图片。"}
            if len(self.pages) >= 12:
                return {"ok": False, "error": "最多保存 12 页草稿，请先删除旧页。"}
            self.pages.append({"pageNumber": len(self.pages) + 1, "bytes": data, "mime": mt})
            self.latest_bytes = data
            self.latest_mime = mt
            self.frame_id += 1
            self.latest_meta = {
                "id": self.frame_id,
                "frameId": self.frame_id,
                "source": "saved-page",
                "updatedAt": int(time.time() * 1000),
                "sizeKb": max(1, len(data) // 1024),
                "pageCount": len(self.pages),
                "savedPageCount": len(self.pages),
            }
            self._persist_disk()
            return {"ok": True, "pageCount": len(self.pages), "savedPageCount": len(self.pages), "frame": dict(self.latest_meta), "status": self.get_native_status()}

    def delete_page(self, page_num: int) -> dict[str, Any]:
        with self._lock:
            idx = page_num - 1
            if idx < 0 or idx >= len(self.pages):
                return {"ok": False, "error": f"第 {page_num} 页不存在"}
            self.pages.pop(idx)
            for i, pg in enumerate(self.pages, 1):
                pg["pageNumber"] = i
            if self.pages:
                self.latest_bytes = self.pages[-1]["bytes"]
                self.latest_mime = self.pages[-1]["mime"]
            if self.latest_meta:
                self.latest_meta["pageCount"] = max(len(self.pages), 1 if self.latest_bytes else 0)
                self.latest_meta["savedPageCount"] = len(self.pages)
            self._persist_disk()
            return {"ok": True, "pageCount": len(self.pages), "savedPageCount": len(self.pages), "status": self.get_native_status()}

    def clear_frames(self) -> dict[str, Any]:
        with self._lock:
            self.latest_bytes = None
            self.latest_meta = None
            self.pages = []
            cdir = self.workspace_root / ".omf-cast"
            if cdir.exists():
                for f in cdir.glob("*.png"):
                    try:
                        f.unlink()
                    except Exception:
                        pass
            return {"ok": True}

    def get_frame_payload(self, page_num: int | None = None) -> dict[str, Any]:
        with self._lock:
            if page_num is not None and 1 <= page_num <= len(self.pages):
                pg = self.pages[page_num - 1]
                raw, mime = pg["bytes"], pg["mime"]
            else:
                raw, mime = self.latest_bytes, self.latest_mime
            thumbs = []
            for idx, pg in enumerate(self.pages, 1):
                thumbs.append({
                    "pageNumber": idx,
                    "mediaType": pg["mime"],
                    "dataUrl": f"data:{pg['mime']};base64,{base64.b64encode(pg['bytes']).decode('ascii')}",
                })
            if not raw:
                return {"ok": True, "hasFrame": False, "pages": thumbs, "frame": self.latest_meta}
            b64 = base64.b64encode(raw).decode("ascii")
            return {
                "ok": True,
                "hasFrame": True,
                "mediaType": mime,
                "dataUrl": f"data:{mime};base64,{b64}",
                "frame": self.latest_meta,
                "pages": thumbs,
            }

    def get_images_for_model(self) -> list[dict[str, Any]]:
        with self._lock:
            out: list[dict[str, Any]] = []
            if self.pages:
                for idx, pg in enumerate(self.pages, 1):
                    out.append({
                        "label": f"第 {idx} 页",
                        "mimeType": pg["mime"],
                        "base64": base64.b64encode(pg["bytes"]).decode("ascii"),
                    })
                # If latest frame differs from last saved page, include it too
                if self.latest_bytes and self.latest_bytes != self.pages[-1]["bytes"]:
                    out.append({
                        "label": "当前实时画面",
                        "mimeType": self.latest_mime,
                        "base64": base64.b64encode(self.latest_bytes).decode("ascii"),
                    })
            elif self.latest_bytes:
                out.append({
                    "label": "当前实时画面",
                    "mimeType": self.latest_mime,
                    "base64": base64.b64encode(self.latest_bytes).decode("ascii"),
                })
            return out

    def get_status(self) -> dict[str, Any]:
        with self._lock:
            running = self._server is not None and self.port is not None
            url = f"http://{self.ip}:{self.port}/?t={self.token}" if running else ""
            usb_url = f"http://127.0.0.1:{self.port}/?t={self.token}" if running else ""
            if url:
                if getattr(self, "_qr_cache_url", None) != url:
                    self._qr_cache_url = url
                    self._qr_cache_svg = make_qr_svg(url, 176)
                qr_svg = getattr(self, "_qr_cache_svg", "")
            else:
                qr_svg = ""
            adb = find_adb_binary(self.workspace_root)
            return {
                "running": running,
                "port": self.port,
                "ip": self.ip,
                "allIps": self.all_ips,
                "url": url,
                "usbUrl": usb_url,
                "qrSvg": qr_svg,
                "adbAvailable": bool(adb),
                "adbPath": adb,
                "usbConnectedDevice": self.usb_device,
                "context": self.context,
                "frame": self.latest_meta,
                "savedPageCount": len(self.pages),
                "gradeRequestedAt": self.grade_requested_at,
                "nativeCapture": self.get_native_status(),
            }

    def get_native_status(self) -> dict[str, Any]:
        with self._lock:
            return {
                "engineVersion": 6,
                "running": self.cap_running,
                "activeTarget": self.cap_target,
                "streamMode": "image",
                "streamId": self.cap_stream_id,
                "h264Quality": "native",
                "h264State": "idle",
                "h264StateMsg": "",
                "savedPageCount": len(self.pages),
                "lastError": self.cap_last_error,
                "permissionRequired": self.cap_perm_required,
            }

    def get_raw_frame(self, page_idx: int | None = None) -> tuple[bytes, str, dict[str, Any] | None, list[dict[str, Any]]] | None:
        with self._lock:
            if page_idx is not None and 0 <= page_idx < len(self.pages):
                pg = self.pages[page_idx]
                raw, mime = pg["bytes"], pg["mime"]
            else:
                raw, mime = self.latest_bytes, self.latest_mime
            if not raw:
                return None
            pages_json = [
                {
                    "pageNumber": idx,
                    "mediaType": pg["mime"],
                    "base64": base64.b64encode(pg["bytes"]).decode("ascii"),
                }
                for idx, pg in enumerate(self.pages, 1)
            ]
            return raw, mime, self.latest_meta, pages_json

    def list_dsh_sources(self, pinned_owners: list[str] | None = None) -> dict[str, Any]:
        base = self.list_sources()
        pinned_set = {str(s or "").strip().lower() for s in (pinned_owners or []) if str(s or "").strip()}
        items: list[dict[str, Any]] = []
        term_re = re.compile(r"^(终端|Terminal|iTerm2?|Warp|WezTerm|Alacritty|kitty|WindowsTerminal|cmd|powershell|pwsh)$", re.I)

        for w in (base.get("recommendedWindows") or []) + (base.get("otherWindows") or []):
            owner = str(w.get("owner") or "")
            title = str(w.get("title") or "")
            olow = owner.strip().lower()
            is_self = bool(re.search(r"Antigravity|DeepSeek Harness", owner, re.I))
            is_term = bool(term_re.match(owner))
            is_pin = olow in pinned_set
            is_proj = (not is_self) and (is_pin or ((not is_term) and bool(PROJECTION_APP_RE.search(f"{owner} {title}"))))
            prio = (100 + (10 if w.get("onScreen") else 0)) if is_proj else (5 if is_self else (50 if w.get("onScreen") else 25))
            area_bonus = min(8, (int(w.get("width") or 0) * int(w.get("height") or 0)) // 300000)
            items.append({
                "kind": "window",
                "category": "projection" if is_proj else "other",
                "key": f"window:{w['id']}",
                "id": w["id"],
                "owner": owner,
                "title": title,
                "label": f"{owner} — {title}" if title else (owner or f"窗口 #{w['id']}"),
                "subLabel": f"{w.get('width', 0)}×{w.get('height', 0)}{'' if w.get('onScreen') else ' · 后台/其他桌面'}",
                "width": w.get("width", 0),
                "height": w.get("height", 0),
                "onScreen": bool(w.get("onScreen")),
                "recommended": False,
                "badge": "常用窗口" if is_pin else ("投屏窗口" if is_proj else ("运行中" if w.get("onScreen") else "后台")),
                "priority": prio + area_bonus,
            })

        for d in base.get("adbDevices") or []:
            serial = d["serial"]
            is_lan = bool(d.get("isWireless")) or ":" in serial
            model = str(d.get("name") or serial).split(" (")[0]
            items.append({
                "kind": "adb",
                "transport": "lan" if is_lan else "usb",
                "category": "lan-adb" if is_lan else "usb-adb",
                "key": f"adb:{serial}",
                "serial": serial,
                "model": model,
                "label": f"{model} · {'无线' if is_lan else '有线'}",
                "subLabel": f"局域网 {serial.split(':')[0]}" if is_lan else f"USB 设备 {serial}",
                "badge": "无线" if is_lan else "USB",
                "recommended": False,
                "priority": 50,
            })

        for disp in base.get("displays") or []:
            is_sec = not bool(disp.get("isMain"))
            items.append({
                "kind": "display",
                "category": "display-ext" if is_sec else "other",
                "key": f"display:{disp['index']}",
                "index": disp["index"],
                "label": f"外接屏幕 {disp['index']} · {disp['name']}" if is_sec else f"主屏幕 · {disp['name']}",
                "subLabel": f"{disp.get('width', 0)}×{disp.get('height', 0)}",
                "width": disp.get("width", 0),
                "height": disp.get("height", 0),
                "isMain": bool(disp.get("isMain")),
                "recommended": False,
                "badge": "外接屏" if is_sec else "主屏幕",
                "priority": 60 if is_sec else 12,
            })

        items.sort(key=lambda x: (-x["priority"], x["label"]))
        adb_path = find_adb_binary(self.workspace_root)
        return {
            "ok": True,
            "engineVersion": 6,
            "platform": "darwin" if platform.system() == "Darwin" else platform.system().lower(),
            "sources": items,
            "binInfo": {"adbPath": adb_path, "adbBundled": bool(adb_path)},
            "status": self.get_native_status(),
        }

    def _capture_target_once(self, target: dict[str, Any]) -> dict[str, Any]:
        kind = str((target or {}).get("kind") or "")
        if kind == "adb":
            return self.capture_adb_frame(str(target.get("serial") or ""))
        if kind == "window":
            return self.capture_native_window("window", int(target.get("id") or 0))
        if kind == "display":
            return self.capture_native_window("display", int(target.get("index") or 1))
        return {"ok": False, "error": f"不支持的捕获目标：{kind}"}

    def start_native_stream(self, target: dict[str, Any], question_id: str | None = None) -> dict[str, Any]:
        self.stop_native_stream(clear_pages=False)
        first = self._capture_target_once(target)
        if not first.get("ok"):
            with self._lock:
                self.cap_last_error = first.get("error")
                self.cap_perm_required = "录屏" in str(first.get("error") or "")
            return {"ok": False, "error": first.get("error"), "permissionRequired": self.cap_perm_required, "status": self.get_native_status()}
        with self._lock:
            self.cap_running = True
            self.cap_target = dict(target)
            self.cap_stream_id += 1
            self.cap_last_error = None
            self.cap_perm_required = False
            self.cap_question_id = question_id
            self._cap_stop_ev = threading.Event()
            stop_ev = self._cap_stop_ev

        def _loop() -> None:
            while not stop_ev.wait(1.15):
                try:
                    t = self.cap_target
                    if not self.cap_running or not t:
                        break
                    r = self._capture_target_once(t)
                    if not r.get("ok"):
                        with self._lock:
                            self.cap_last_error = r.get("error")
                except Exception:
                    pass

        self._cap_thread = threading.Thread(target=_loop, daemon=True, name="omf-native-cap")
        self._cap_thread.start()
        return {"ok": True, "status": self.get_native_status()}

    def stop_native_stream(self, clear_pages: bool = False) -> dict[str, Any]:
        with self._lock:
            self.cap_running = False
            self.cap_target = None
            self._cap_stop_ev.set()
        if clear_pages:
            self.clear_frames()
        return self.get_native_status()

    def grade_snap(self, question_id: str | None = None, data_url: str | None = None) -> dict[str, Any]:
        if data_url:
            dec = parse_data_url(data_url)
            if dec:
                self.push_frame(dec[1], dec[0], source="grade-snap", question_id=question_id)
                return {"ok": True, "status": self.get_native_status()}
        if self.cap_running and self.cap_target:
            r = self._capture_target_once(self.cap_target)
            if r.get("ok"):
                return {"ok": True, "status": self.get_native_status()}
            return {"ok": False, "error": r.get("error"), "status": self.get_native_status()}
        if self.latest_bytes:
            return {"ok": True, "status": self.get_native_status()}
        return {"ok": False, "error": "当前暂无可用画面", "status": self.get_native_status()}

    def open_permission_settings(self) -> dict[str, Any]:
        if platform.system() == "Darwin":
            try:
                subprocess.Popen(["open", "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture"])
            except Exception:
                pass
        return {"ok": True}

    def start_lan(self, preferred_port: int = 3927) -> dict[str, Any]:
        with self._lock:
            self.all_ips = detect_lan_ips()
            if self._server and self.port:
                if self.all_ips and not any(x["ip"] == self.ip for x in self.all_ips):
                    self.ip = self.all_ips[0]["ip"]
                return self.get_status()
            self.ip = self.all_ips[0]["ip"] if self.all_ips else "127.0.0.1"
            self.token = secrets.token_hex(6)
            bridge = self
            template_html = (
                self.tablet_html_path.read_text(encoding="utf-8")
                if self.tablet_html_path.is_file()
                else "<!doctype html><html><body><h3>Tablet template missing</h3></body></html>"
            )

            class Handler(BaseHTTPRequestHandler):
                def log_message(self, fmt: str, *args: Any) -> None:
                    return

                def _check_token(self, parsed: Any) -> bool:
                    qs = parse_qs(parsed.query)
                    t = (qs.get("t") or [""])[0] or self.headers.get("X-Cast-Token", "")
                    return t == bridge.token

                def do_GET(self) -> None:
                    parsed = urlparse(self.path)
                    if not self._check_token(parsed):
                        self.send_response(403)
                        self.end_headers()
                        self.wfile.write(b"Invalid cast session token")
                        return
                    if parsed.path in ("/", "/index.html"):
                        html = template_html.replace("__OMF_CAST_TOKEN__", json.dumps(bridge.token)).encode("utf-8")
                        self.send_response(200)
                        self.send_header("Content-Type", "text/html; charset=utf-8")
                        self.send_header("Cache-Control", "no-store")
                        self.send_header("Content-Length", str(len(html)))
                        self.end_headers()
                        self.wfile.write(html)
                        return
                    if parsed.path == "/status":
                        body = json.dumps({"ok": True, "frameId": bridge.frame_id}).encode("utf-8")
                        self.send_response(200)
                        self.send_header("Content-Type", "application/json; charset=utf-8")
                        self.send_header("Cache-Control", "no-store")
                        self.send_header("Content-Length", str(len(body)))
                        self.end_headers()
                        self.wfile.write(body)
                        return
                    self.send_response(404)
                    self.end_headers()

                def do_POST(self) -> None:
                    parsed = urlparse(self.path)
                    if not self._check_token(parsed):
                        self.send_response(403)
                        self.end_headers()
                        self.wfile.write(b"Invalid cast session token")
                        return
                    if parsed.path != "/frame":
                        self.send_response(404)
                        self.end_headers()
                        return
                    try:
                        length = int(self.headers.get("Content-Length") or 0)
                        if length <= 0 or length > 36 * 1024 * 1024:
                            raise ValueError("Invalid frame size")
                        raw = self.rfile.read(length)
                        ct = (self.headers.get("Content-Type") or "").lower()
                        qs = parse_qs(parsed.query)
                        source = (qs.get("src") or ["tablet-http"])[0]
                        live = (qs.get("live") or ["0"])[0] == "1"
                        req_grade = (qs.get("grade") or ["0"])[0] == "1"
                        img_mime, img_bytes = "", b""
                        parsed_pages = None
                        if "application/json" in ct:
                            payload = json.loads(raw.decode("utf-8"))
                            dec = parse_data_url(payload.get("dataUrl") or "")
                            if dec:
                                img_mime, img_bytes = dec
                            if payload.get("source"):
                                source = str(payload["source"])
                            if payload.get("live"):
                                live = True
                            if payload.get("requestGrade"):
                                req_grade = True
                            if isinstance(payload.get("pages"), list) and payload["pages"]:
                                parsed_pages = []
                                for idx, pg in enumerate(payload["pages"], 1):
                                    pdec = parse_data_url((pg or {}).get("dataUrl") or "")
                                    if pdec:
                                        parsed_pages.append({
                                            "pageNumber": int(pg.get("pageNumber") or idx),
                                            "mime": pdec[0],
                                            "bytes": pdec[1],
                                        })
                        elif ct.startswith("image/"):
                            mt = ct.split(";")[0].strip()
                            img_mime = "image/jpeg" if mt == "image/jpg" else mt
                            img_bytes = raw
                        else:
                            if raw[:2] == b"\x89P":
                                img_mime, img_bytes = "image/png", raw
                            elif raw[:2] == b"\xff\xd8":
                                img_mime, img_bytes = "image/jpeg", raw
                            elif raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
                                img_mime, img_bytes = "image/webp", raw
                        if not img_bytes:
                            raise ValueError("Unsupported image format")
                        meta = bridge.push_frame(
                            img_bytes, img_mime, source=source, live=live, request_grade=req_grade, pages=parsed_pages
                        )
                        body = json.dumps({"ok": True, "frame": meta}).encode("utf-8")
                        self.send_response(200)
                        self.send_header("Content-Type", "application/json; charset=utf-8")
                        self.send_header("Content-Length", str(len(body)))
                        self.end_headers()
                        self.wfile.write(body)
                    except Exception as exc:
                        body = json.dumps({"ok": False, "error": str(exc)}).encode("utf-8")
                        self.send_response(400)
                        self.send_header("Content-Type", "application/json; charset=utf-8")
                        self.send_header("Content-Length", str(len(body)))
                        self.end_headers()
                        self.wfile.write(body)

            ThreadingHTTPServer.allow_reuse_address = True
            try:
                srv = ThreadingHTTPServer(("0.0.0.0", preferred_port), Handler)
            except OSError:
                srv = ThreadingHTTPServer(("0.0.0.0", 0), Handler)
            self._server = srv
            self.port = srv.server_address[1]
            self._thread = threading.Thread(target=srv.serve_forever, daemon=True, name="omf-cast-http")
            self._thread.start()
            return self.get_status()

    def stop_lan(self) -> dict[str, Any]:
        with self._lock:
            if self._server:
                try:
                    self._server.shutdown()
                    self._server.server_close()
                except Exception:
                    pass
                self._server = None
                self.port = None
                self.usb_device = None
            return self.get_status()

    def select_ip(self, ip: str) -> dict[str, Any]:
        with self._lock:
            if any(x["ip"] == ip for x in self.all_ips):
                self.ip = ip
            return self.get_status()

    def setup_usb_direct(self, auto_open: bool = True) -> dict[str, Any]:
        self.start_lan()
        adb = find_adb_binary(self.workspace_root)
        if not adb:
            return {"ok": False, "error": "本机未检测到 adb，请安装 android-platform-tools 或使用局域网扫码手写纸。", "status": self.get_status()}
        r = subprocess.run([adb, "devices"], capture_output=True, text=True, timeout=5)
        lines = [l.strip() for l in r.stdout.splitlines()[1:] if l.strip()]
        auth = next((l for l in lines if re.search(r"\tdevice$", l)), None)
        unauth = next((l for l in lines if re.search(r"\tunauthorized$", l)), None)
        if not auth:
            self.usb_device = None
            msg = (
                "检测到 USB 安卓设备但未授权，请在平板弹窗点「允许 USB 调试」后重试。"
                if unauth
                else "未检测到开启 USB 调试的安卓设备。请连上数据线并开启开发者选项中的 USB 调试。"
            )
            return {"ok": False, "error": msg, "status": self.get_status()}
        serial = auth.split("\t")[0]
        rev = subprocess.run([adb, "-s", serial, "reverse", f"tcp:{self.port}", f"tcp:{self.port}"], capture_output=True, text=True, timeout=5)
        if rev.returncode != 0:
            return {"ok": False, "error": f"建立 USB 隧道失败：{rev.stderr or rev.stdout}", "status": self.get_status()}
        self.usb_device = serial
        usb_url = f"http://127.0.0.1:{self.port}/?t={self.token}"
        opened = False
        if auto_open:
            op = subprocess.run(
                [adb, "-s", serial, "shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", usb_url],
                capture_output=True, text=True, timeout=5,
            )
            opened = op.returncode == 0
        return {"ok": True, "serial": serial, "usbUrl": usb_url, "opened": opened, "status": self.get_status()}

    def list_sources(self) -> dict[str, Any]:
        adb_devices: list[dict[str, Any]] = []
        adb = find_adb_binary(self.workspace_root)
        if adb:
            try:
                r = subprocess.run([adb, "devices"], capture_output=True, text=True, timeout=3)
                for line in r.stdout.splitlines()[1:]:
                    line = line.strip()
                    if re.search(r"\tdevice$", line):
                        serial = line.split("\t")[0].strip()
                        model = serial
                        try:
                            mr = subprocess.run([adb, "-s", serial, "shell", "getprop", "ro.product.model"], capture_output=True, text=True, timeout=2)
                            if mr.returncode == 0 and mr.stdout.strip():
                                model = mr.stdout.strip()
                        except Exception:
                            pass
                        adb_devices.append({
                            "kind": "adb",
                            "serial": serial,
                            "name": f"{model} ({serial})",
                            "isWireless": ":" in serial,
                        })
            except Exception:
                pass

        displays: list[dict[str, Any]] = []
        recommended: list[dict[str, Any]] = []
        other_windows: list[dict[str, Any]] = []
        if platform.system() == "Darwin":
            try:
                r = subprocess.run(["osascript", "-l", "JavaScript", "-e", MAC_LIST_JXA], capture_output=True, text=True, timeout=4)
                if r.returncode == 0 and r.stdout.strip():
                    data = json.loads(r.stdout.strip())
                    displays = data.get("displays") or []
                    for w in data.get("windows") or []:
                        owner = w.get("owner") or ""
                        if IGNORED_MAC_OWNERS_RE.match(owner):
                            continue
                        hay = f"{owner} {w.get('title') or ''}"
                        if PROJECTION_APP_RE.search(hay):
                            recommended.append(w)
                        else:
                            other_windows.append(w)
            except Exception:
                pass

        return {
            "ok": True,
            "adbAvailable": bool(adb),
            "adbDevices": adb_devices,
            "displays": displays,
            "recommendedWindows": recommended[:16],
            "otherWindows": other_windows[:30],
        }

    def setup_wireless_adb(self, action: str, address: str = "", pair_address: str = "", pair_code: str = "", serial: str = "") -> dict[str, Any]:
        adb = find_adb_binary(self.workspace_root)
        if not adb:
            return {"ok": False, "error": "本机未找到 adb"}
        if action == "pair":
            if not pair_address or not pair_code:
                return {"ok": False, "error": "请输入配对地址（IP:端口）与 6 位配对码"}
            r = subprocess.run([adb, "pair", pair_address.strip(), pair_code.strip()], capture_output=True, text=True, timeout=10)
            ok = r.returncode == 0 and "successfully paired" in (r.stdout + r.stderr).lower()
            return {"ok": ok, "output": (r.stdout + r.stderr).strip(), "error": None if ok else (r.stderr or r.stdout).strip()}
        if action == "connect":
            if not address:
                return {"ok": False, "error": "请输入平板无线调试地址（如 192.168.1.25:5555）"}
            r = subprocess.run([adb, "connect", address.strip()], capture_output=True, text=True, timeout=8)
            out = (r.stdout + r.stderr).strip()
            ok = r.returncode == 0 and ("connected to" in out.lower() or "already connected" in out.lower())
            return {"ok": ok, "output": out, "error": None if ok else out}
        if action == "promote_usb":
            if not serial:
                return {"ok": False, "error": "请先选择已连接的 USB 安卓设备"}
            subprocess.run([adb, "-s", serial, "tcpip", "5555"], capture_output=True, text=True, timeout=6)
            ip_r = subprocess.run([adb, "-s", serial, "shell", "ip", "-f", "inet", "addr", "show", "wlan0"], capture_output=True, text=True, timeout=4)
            m = re.search(r"inet\s+(\d+\.\d+\.\d+\.\d+)", ip_r.stdout or "")
            if not m:
                return {"ok": False, "error": "已切换 tcpip:5555，但未能自动读取平板 Wi-Fi IP，请手动输入 IP:5555 连接"}
            target = f"{m.group(1)}:5555"
            time.sleep(0.8)
            cr = subprocess.run([adb, "connect", target], capture_output=True, text=True, timeout=8)
            out = (cr.stdout + cr.stderr).strip()
            ok = "connected" in out.lower()
            return {"ok": ok, "address": target, "output": out, "error": None if ok else out}
        return {"ok": False, "error": f"未知操作：{action}"}

    def capture_adb_frame(self, serial: str) -> dict[str, Any]:
        adb = find_adb_binary(self.workspace_root)
        if not adb:
            return {"ok": False, "error": "未找到 adb"}
        if not serial:
            return {"ok": False, "error": "缺少设备 serial"}
        try:
            r = subprocess.run([adb, "-s", serial, "exec-out", "screencap", "-p"], capture_output=True, timeout=6)
            if r.returncode != 0 or len(r.stdout) < 100 or r.stdout[:4] != b"\x89PNG":
                return {"ok": False, "error": f"ADB 截屏失败：{r.stderr.decode('utf-8', 'ignore').strip() or '无有效 PNG 数据'}"}
            meta = self.push_frame(r.stdout, "image/png", source=f"adb:{serial}")
            return {
                "ok": True,
                "frame": meta,
                "mediaType": "image/png",
                "dataUrl": f"data:image/png;base64,{base64.b64encode(r.stdout).decode('ascii')}",
            }
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def capture_native_window(self, kind: str, target_id: int) -> dict[str, Any]:
        if platform.system() != "Darwin":
            return {"ok": False, "error": "当前仅支持 macOS 原生窗口/屏幕捕获"}
        tmp = Path(tempfile.gettempdir()) / f"omf-cap-{os.getpid()}-{secrets.token_hex(4)}.png"
        try:
            cmd = ["/usr/sbin/screencapture", "-x", "-o"]
            if kind == "display":
                cmd += ["-D", str(int(target_id)), str(tmp)]
            else:
                cmd += ["-l", str(int(target_id)), str(tmp)]
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=6)
            if r.returncode != 0 or not tmp.is_file() or tmp.stat().st_size < 100:
                return {"ok": False, "error": "捕获窗口失败：请在「系统设置 → 隐私与安全性 → 录屏与系统录音」允许 Antigravity 后重试。"}
            raw = tmp.read_bytes()
            meta = self.push_frame(raw, "image/png", source=f"mac-{kind}:{target_id}")
            return {
                "ok": True,
                "frame": meta,
                "mediaType": "image/png",
                "dataUrl": f"data:image/png;base64,{base64.b64encode(raw).decode('ascii')}",
            }
        finally:
            try:
                tmp.unlink(missing_ok=True)
            except Exception:
                pass
