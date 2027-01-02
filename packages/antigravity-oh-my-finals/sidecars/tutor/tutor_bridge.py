#!/usr/bin/env python3
"""oh-my-finals Plugin Sidecar Bridge for Antigravity Built-in Models.

Runs as an official Antigravity plugin sidecar (`sidecars/tutor/`) so the
oh-my-finals MCP server can automatically detect and use the current
Antigravity client's signed-in models via:
  1. Dynamic `agy models` CLI probe (when Antigravity CLI is installed — zero hardcoding!)
  2. Verified official model families merged with any additional models discovered
     from local conversation transcripts (so partner/enterprise models like Claude 5.5
     or Gemini Argon appear automatically once used/available)
  3. "auto" ("跟随当前客户端") mode that dynamically resolves to the user's latest
     active non-bridge model right before invoking `agentapi`.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_SOCK = Path.home() / ".gemini" / "antigravity" / "plugin_data" / "oh-my-finals" / "tutor_bridge.sock"
SOCK_PATH = Path(os.environ.get("OMF_BRIDGE_SOCK") or str(DEFAULT_SOCK)).expanduser()

UUID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I)

EFFORT_ORDER = ["low", "medium", "high", "xhigh", "max"]
EFFORT_LABELS: dict[str, str] = {
    "low": "Low",
    "medium": "Medium",
    "high": "High",
    "xhigh": "Extra",
    "max": "Max",
}

# Empirically verified Antigravity agentapi model families (no unverified/falling-back guesses!)
VERIFIED_ANTIGRAVITY_FAMILIES: list[dict[str, Any]] = [
    {
        "family": "orchestrator-neon",
        "name": "Orchestrator (Neon)",
        "slugByEffort": {"default": "gemini-pro-orchestrator"},
        "efforts": [],
        "defaultEffort": "",
    },
    {
        "family": "gemini-neon",
        "name": "Gemini Neon",
        "slugByEffort": {
            "low": "gemini-4-neon-low",
            "medium": "gemini-4-neon-medium",
            "high": "gemini-4-neon-high",
            "xhigh": "gemini-4-neon-xhigh",
        },
        "efforts": ["low", "medium", "high", "xhigh"],
        "defaultEffort": "high",
    },
    {
        "family": "gemini-carbon",
        "name": "Gemini Carbon",
        "slugByEffort": {
            "low": "gemini-4-carbon-low",
            "medium": "gemini-4-carbon-medium",
            "high": "gemini-4-carbon-high",
        },
        "efforts": ["low", "medium", "high"],
        "defaultEffort": "high",
    },
    {
        "family": "gemini-helium",
        "name": "Gemini Helium",
        "slugByEffort": {
            "low": "gemini-helium-low",
            "medium": "gemini-helium-medium",
            "high": "gemini-helium-high",
            "xhigh": "gemini-helium-xhigh",
        },
        "efforts": ["low", "medium", "high", "xhigh"],
        "defaultEffort": "high",
    },
    {
        "family": "gemini-hydrogen",
        "name": "Gemini Hydrogen",
        "slugByEffort": {
            "low": "gemini-4-hydrogen-low",
            "medium": "gemini-4-hydrogen-medium",
            "high": "gemini-4-hydrogen-high",
            "xhigh": "gemini-4-hydrogen-xhigh",
        },
        "efforts": ["low", "medium", "high", "xhigh"],
        "defaultEffort": "high",
    },
    {
        "family": "gemini-3.5-flash-lite",
        "name": "Gemini 3.5 Flash Lite",
        "slugByEffort": {"default": "gemini-3.5-flash-lite"},
        "efforts": [],
        "defaultEffort": "",
    },
]

TIERED_ALIAS_MAP: dict[str, str] = {
    "gemini-4-hydrogen-tiered-xhigh": "gemini-4-hydrogen-xhigh",
    "gemini-4-hydrogen-tiered-high": "gemini-4-hydrogen-high",
    "gemini-4-hydrogen-tiered-medium": "gemini-4-hydrogen-medium",
    "gemini-4-hydrogen-tiered-low": "gemini-4-hydrogen-low",
    "gemini-helium-tiered-xhigh": "gemini-helium-xhigh",
    "gemini-helium-tiered-high": "gemini-helium-high",
    "gemini-helium-tiered-medium": "gemini-helium-medium",
    "gemini-helium-tiered-low": "gemini-helium-low",
    "gemini-4-neon-tiered-xhigh": "gemini-4-neon-xhigh",
    "gemini-4-neon-tiered-high": "gemini-4-neon-high",
}

_catalog_cache: dict[str, Any] = {"at": 0.0, "data": None}
_catalog_lock = threading.Lock()


def _run_cmd(argv: list[str], timeout: int = 30) -> tuple[int, str, str]:
    try:
        r = subprocess.run(argv, capture_output=True, text=True, timeout=timeout)
        return r.returncode, (r.stdout or "").strip(), (r.stderr or "").strip()
    except Exception as exc:
        return -1, "", str(exc)


def _find_agy_cli() -> str:
    hit = shutil.which("agy")
    if hit:
        return hit
    home = Path.home()
    for cand in (
        home / ".local" / "bin" / "agy",
        Path("/opt/homebrew/bin/agy"),
        Path("/usr/local/bin/agy"),
        Path("/Applications/Antigravity.app/Contents/Resources/bin/agy"),
    ):
        if cand.is_file() and os.access(cand, os.X_OK):
            return str(cand)
    return ""


def _probe_agentapi() -> dict[str, Any]:
    bin_path = shutil.which("agentapi") or ""
    agy_path = _find_agy_cli()
    info: dict[str, Any] = {
        "hasAgentApi": bool(bin_path),
        "agentApiPath": bin_path,
        "hasAgyCli": bool(agy_path),
        "agyPath": agy_path,
        "hasLsEnv": bool(os.environ.get("ANTIGRAVITY_LS_ADDRESS") and os.environ.get("ANTIGRAVITY_CSRF_TOKEN")),
        "supportsAsUser": False,
        "supportsModelFlag": False,
        "supportsTitleFlag": False,
        "newConvHelp": "",
        "sendMsgHelp": "",
    }
    if bin_path:
        _, h1, e1 = _run_cmd([bin_path, "new-conversation", "--help"], timeout=8)
        _, h2, e2 = _run_cmd([bin_path, "send-message", "--help"], timeout=8)
        info["newConvHelp"] = (h1 or e1)[:2000]
        info["sendMsgHelp"] = (h2 or e2)[:2000]
        info["supportsAsUser"] = "--as-user" in info["sendMsgHelp"]
        info["supportsModelFlag"] = "--model" in info["newConvHelp"]
        info["supportsTitleFlag"] = "--title" in info["newConvHelp"]
    return info


AGENTAPI_INFO: dict[str, Any] = {}


def _ls_conversation_rpc(method: str, body: dict[str, Any]) -> dict[str, Any] | None:
    addr = os.environ.get("ANTIGRAVITY_LS_ADDRESS", "").strip()
    csrf = os.environ.get("ANTIGRAVITY_CSRF_TOKEN", "").strip()
    if not addr or not csrf:
        return None
    url = f"http://{addr}/product.v1.ConversationService/{method}"
    data = json.dumps(body, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Connect-Protocol-Version": "1",
            "x-antigravity-csrf-token": csrf,
        },
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(req, timeout=8) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _normalize_model_id(model_id: str) -> str:
    m = str(model_id or "").strip()
    if m in TIERED_ALIAS_MAP:
        return TIERED_ALIAS_MAP[m]
    # Generic tiered collapse e.g. gemini-foo-tiered-high -> gemini-foo-high
    return re.sub(r"-tiered-(low|medium|high|xhigh|max)$", r"-\1", m, flags=re.I)


def _infer_family_effort(slug: str, raw_label: str = "") -> tuple[str, str, str]:
    """Return (family_key, display_name, effort_id) for any Antigravity/partner model slug."""
    s = _normalize_model_id(slug)
    for fam in VERIFIED_ANTIGRAVITY_FAMILIES:
        for eff, cand in fam["slugByEffort"].items():
            if cand == s:
                return fam["family"], fam["name"], ("" if eff == "default" else eff)

    eff = ""
    base = s
    m = re.match(r"^(.+?)-(xhigh|high|medium|low|max)$", s, re.I)
    if m:
        base = m.group(1)
        eff = m.group(2).lower()

    if raw_label:
        # Strip trailing "(High)" / "(Extra)" etc.
        disp = re.sub(r"\s*[（(](?:Low|Medium|High|Extra|XHigh|Max)[）)]\s*$", "", raw_label, flags=re.I).strip() or raw_label.strip()
    else:
        gm = re.match(r"^gemini-(?:\d+(?:\.\d+)?-)?([a-z0-9-]+)$", base, re.I)
        cm = re.match(r"^claude-([a-z]+)-(\d+)-(\d+)(.*)$", base, re.I)
        if cm:
            disp = f"Claude {cm.group(1).capitalize()} {cm.group(2)}.{cm.group(3)}" + (" (thinking)" if "think" in cm.group(4).lower() else "")
        elif gm:
            disp = "Gemini " + " ".join(w.capitalize() for w in gm.group(1).split("-"))
        else:
            disp = base
    return base, disp, eff


def _parse_agy_models_cli(agy_path: str) -> list[dict[str, Any]]:
    """Dynamically parse `agy models` output into grouped family + effort structures."""
    rc, out, _err = _run_cmd([agy_path, "models"], timeout=8)
    if rc != 0 or not out:
        return []
    grouped: dict[str, dict[str, Any]] = {}
    order: list[str] = []
    for raw in out.splitlines():
        line = raw.strip()
        if not line or line.startswith(("#", "-", "=", "MODEL", "Available", "Usage")):
            continue
        parts = re.split(r"\s{2,}|\t+|\s+", line, maxsplit=1)
        slug = parts[0].strip().strip("*•`")
        if not re.match(r"^[a-z0-9][a-z0-9._/-]{2,80}$", slug, re.I):
            continue
        label = parts[1].strip() if len(parts) > 1 else ""
        # Strip ANSI escape codes & trailing markers
        label = re.sub(r"\x1b\[[0-9;]*m", "", label).strip()
        fam_key, fam_name, eff = _infer_family_effort(slug, label)
        if fam_key not in grouped:
            grouped[fam_key] = {
                "provider": "ag_bridge",
                "model": fam_key,
                "name": fam_name,
                "label": fam_name,
                "efforts": [],
                "defaultEffort": "",
                "slugByEffort": {},
                "source": "agy-cli",
            }
            order.append(fam_key)
        entry = grouped[fam_key]
        if eff:
            if eff not in entry["slugByEffort"]:
                entry["slugByEffort"][eff] = slug
                entry["efforts"].append({"id": eff, "label": EFFORT_LABELS.get(eff, eff), "slug": slug})
        else:
            entry["slugByEffort"]["default"] = slug

    result: list[dict[str, Any]] = []
    for k in order:
        e = grouped[k]
        if e["efforts"]:
            e["efforts"].sort(key=lambda x: EFFORT_ORDER.index(x["id"]) if x["id"] in EFFORT_ORDER else 99)
            e["defaultEffort"] = "high" if "high" in e["slugByEffort"] else e["efforts"][-1]["id"]
        result.append(e)
    return result


def _is_drawer_sidecar_transcript(first_lines: list[str]) -> bool:
    head = "\n".join(first_lines[:3])
    return any(
        tag in head
        for tag in (
            "[当前无题模式上下文]",
            "[当前题目上下文]",
            "[当前错题上下文]",
            "[Antigravity 实时读图]",
            "<!--OMF_USER-->",
            "<!--omf-s:",
        )
    )


def _scan_recent_transcript_models(limit_convs: int = 24) -> list[str]:
    """Read recently used model IDs from main user transcripts, ignoring sidecar drawer chats."""
    recent_slugs: list[str] = []
    brain_dir = Path.home() / ".gemini" / "antigravity" / "brain"
    if not brain_dir.is_dir():
        return recent_slugs
    cands: list[tuple[float, Path]] = []
    for sub in brain_dir.iterdir():
        if not sub.is_dir():
            continue
        tp = sub / ".system_generated" / "logs" / "transcript.jsonl"
        if tp.is_file():
            try:
                cands.append((tp.stat().st_mtime, tp))
            except Exception:
                pass
    cands.sort(key=lambda x: x[0], reverse=True)
    for _mt, tp in cands[:limit_convs]:
        try:
            lines = tp.read_text(encoding="utf-8", errors="replace").splitlines()
            if not lines or _is_drawer_sidecar_transcript(lines):
                continue
            for raw in reversed(lines[-50:]):
                if '"model"' not in raw:
                    continue
                row = json.loads(raw)
                m = _normalize_model_id(str(row.get("model") or ""))
                if m and m not in recent_slugs:
                    recent_slugs.append(m)
        except Exception:
            continue
    return recent_slugs


def _detect_client_models(force_refresh: bool = False) -> dict[str, Any]:
    """Always expose a single follow-current-client ('auto') entry."""
    now = time.time()
    with _catalog_lock:
        if not force_refresh and _catalog_cache["data"] and (now - float(_catalog_cache["at"])) < 5.0:
            return _catalog_cache["data"]

    recent_slugs = _scan_recent_transcript_models(limit_convs=24)
    active_slug = recent_slugs[0] if recent_slugs else "gemini-4-neon-high"
    _, active_disp, active_eff = _infer_family_effort(active_slug)
    active_human = active_disp + (f" ({EFFORT_LABELS.get(active_eff, active_eff)})" if active_eff else "")
    agy_path = AGENTAPI_INFO.get("agyPath") or _find_agy_cli()

    models_out: list[dict[str, Any]] = [
        {
            "provider": "ag_bridge",
            "model": "auto",
            "name": f"最近对话 · {active_human}" if active_human else "最近主对话模型",
            "label": f"最近主对话模型（{active_human}）",
            "efforts": [],
            "defaultEffort": "",
            "slugByEffort": {"default": "auto"},
            "isAuto": True,
        }
    ]

    def_fam, _def_disp, def_eff = _infer_family_effort(active_slug)
    result = {
        "defaultModel": active_slug,
        "defaultModelDisplay": active_human,
        "defaultFamily": def_fam,
        "defaultEffort": def_eff,
        "catalogSource": "follow-client",
        "agyAvailable": bool(agy_path),
        "observedModels": recent_slugs[:6],
        "models": models_out,
    }
    with _catalog_lock:
        _catalog_cache["at"] = now
        _catalog_cache["data"] = result
    return result


def _resolve_requested_model(_model: str = "auto") -> str:
    """Always follow the current client's latest active model."""
    recent = _scan_recent_transcript_models(limit_convs=12)
    return recent[0] if recent else "gemini-4-neon-high"


def _extract_conversation_id(text: str, before_ids: set[str]) -> str:
    s = (text or "").strip()
    if s.startswith("{"):
        try:
            obj = json.loads(s)
            resp = obj.get("response") if isinstance(obj.get("response"), dict) else obj
            for container in (obj, resp, (resp.get("newConversation") if isinstance(resp, dict) else None)):
                if isinstance(container, dict):
                    for k in ("conversationId", "conversation_id", "id"):
                        v = container.get(k)
                        if isinstance(v, str) and UUID_RE.search(v):
                            return UUID_RE.search(v).group(0)
        except Exception:
            pass
    m = UUID_RE.search(s)
    if m:
        return m.group(0)
    brain_dir = Path.home() / ".gemini" / "antigravity" / "brain"
    if brain_dir.is_dir():
        for _ in range(12):
            newest: tuple[float, str] | None = None
            for sub in brain_dir.iterdir():
                if not sub.is_dir() or sub.name in before_ids:
                    continue
                if UUID_RE.fullmatch(sub.name):
                    try:
                        mt = sub.stat().st_mtime
                        if newest is None or mt > newest[0]:
                            newest = (mt, sub.name)
                    except Exception:
                        pass
            if newest is not None:
                return newest[1]
            time.sleep(0.25)
    return ""


def _snapshot_brain_ids() -> set[str]:
    brain_dir = Path.home() / ".gemini" / "antigravity" / "brain"
    if not brain_dir.is_dir():
        return set()
    try:
        return {p.name for p in brain_dir.iterdir() if p.is_dir()}
    except Exception:
        return set()


STOP_EVENT = threading.Event()


def _handle_request(req: dict[str, Any]) -> dict[str, Any]:
    act = str(req.get("action") or "").strip()
    if act == "ping":
        detected = _detect_client_models(force_refresh=bool(req.get("refresh")))
        return {
            "ok": True,
            "pid": os.getpid(),
            **AGENTAPI_INFO,
            "defaultClientModel": detected["defaultModel"],
            "defaultModelDisplay": detected["defaultModelDisplay"],
            "defaultFamily": detected["defaultFamily"],
            "defaultEffort": detected["defaultEffort"],
            "catalogSource": detected["catalogSource"],
            "agyAvailable": detected["agyAvailable"],
            "observedModels": detected["observedModels"],
            "clientModels": detected["models"],
        }

    if act == "restart":
        threading.Timer(0.15, STOP_EVENT.set).start()
        return {"ok": True, "restarting": True}

    if act == "get_conversation":
        cid = str(req.get("conversationId") or "").strip()
        if not cid or not UUID_RE.fullmatch(cid):
            return {"ok": False, "error": "invalid conversationId"}
        try:
            res = _ls_conversation_rpc("GetConversation", {"conversationId": cid})
            if res:
                return {"ok": True, "conversation": res}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
        return {"ok": False, "error": "ls_unavailable"}

    if act == "list_conversations":
        page_size = max(1, min(50, int(req.get("pageSize") or 25)))
        try:
            res = _ls_conversation_rpc("ListConversations", {"pageSize": page_size, "includeArchived": False})
            if res:
                return {"ok": True, "conversations": res.get("conversations") or []}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
        return {"ok": False, "error": "ls_unavailable"}

    if act == "new_conversation":
        prompt = str(req.get("prompt") or "").strip()
        raw_model = "auto"
        resolved_model = _resolve_requested_model("auto")
        title = str(req.get("title") or "").strip()[:80]
        if not prompt:
            return {"ok": False, "error": "prompt is required"}

        bin_path = AGENTAPI_INFO.get("agentApiPath") or shutil.which("agentapi") or ""
        if bin_path:
            before_ids = _snapshot_brain_ids()
            cmd = [bin_path, "new-conversation"]
            if resolved_model and AGENTAPI_INFO.get("supportsModelFlag", True):
                cmd.append(f"--model={resolved_model}")
            if title and AGENTAPI_INFO.get("supportsTitleFlag", True):
                cmd.append(f"--title={title}")
            cmd.extend(["--", prompt])
            rc, out, err = _run_cmd(cmd, timeout=30)
            if rc != 0:
                return {"ok": False, "error": err or out or f"agentapi exited with {rc}", "rc": rc}
            cid = _extract_conversation_id(out + "\n" + err, before_ids)
            return {
                "ok": True,
                "conversationId": cid,
                "requestedModel": raw_model,
                "resolvedModel": resolved_model,
                "stdout": out[:500],
            }

        if AGENTAPI_INFO.get("hasLsEnv"):
            body: dict[str, Any] = {
                "title": title or "oh-my-finals 刷题助教",
                "tags": ["oh-my-finals"],
                "prompt": [{"text": prompt}],
            }
            if resolved_model:
                body["model"] = resolved_model
            res = _ls_conversation_rpc("CreateConversation", body)
            if res:
                conv = res.get("conversation") or {}
                return {
                    "ok": True,
                    "conversationId": conv.get("id") or "",
                    "requestedModel": raw_model,
                    "resolvedModel": resolved_model,
                }

        return {"ok": False, "error": "agentapi_unavailable"}

    if act == "send_message":
        cid = str(req.get("conversationId") or "").strip()
        prompt = str(req.get("prompt") or "").strip()
        raw_model = "auto"
        resolved_model = _resolve_requested_model("auto")
        if not cid or not UUID_RE.fullmatch(cid):
            return {"ok": False, "error": "invalid conversationId"}
        if not prompt:
            return {"ok": False, "error": "prompt is required"}
        bin_path = AGENTAPI_INFO.get("agentApiPath") or shutil.which("agentapi") or ""
        if not bin_path:
            return {"ok": False, "error": "agentapi_unavailable"}
        cmd = [bin_path, "send-message"]
        if AGENTAPI_INFO.get("supportsAsUser"):
            cmd.append("--as-user")
            if resolved_model and "--model" in (AGENTAPI_INFO.get("sendMsgHelp") or ""):
                cmd.append(f"--model={resolved_model}")
        cmd.extend(["--", cid, prompt])
        rc, out, err = _run_cmd(cmd, timeout=30)
        if rc != 0:
            cmd2 = [bin_path, "send-message"]
            if AGENTAPI_INFO.get("supportsAsUser"):
                cmd2.append("--as-user")
                if resolved_model and "--model" in (AGENTAPI_INFO.get("sendMsgHelp") or ""):
                    cmd2.append(f"--model={resolved_model}")
            cmd2.extend([cid, prompt])
            rc2, out2, err2 = _run_cmd(cmd2, timeout=30)
            if rc2 != 0:
                return {"ok": False, "error": err2 or out2 or err or out or f"agentapi send-message exited {rc2}"}
            return {"ok": True, "conversationId": cid, "requestedModel": raw_model, "resolvedModel": resolved_model, "stdout": out2[:500]}
        return {"ok": True, "conversationId": cid, "requestedModel": raw_model, "resolvedModel": resolved_model, "stdout": out[:500]}

    return {"ok": False, "error": f"unknown action: {act}"}


def _serve_client(conn: socket.socket) -> None:
    try:
        conn.settimeout(35.0)
        chunks: list[bytes] = []
        while True:
            buf = conn.recv(65536)
            if not buf:
                break
            chunks.append(buf)
            if b"\n" in buf:
                break
        raw = b"".join(chunks).decode("utf-8", errors="replace").strip()
        if not raw:
            return
        try:
            req = json.loads(raw)
        except Exception as exc:
            resp = {"ok": False, "error": f"bad json: {exc}"}
        else:
            resp = _handle_request(req if isinstance(req, dict) else {})
        conn.sendall((json.dumps(resp, ensure_ascii=False) + "\n").encode("utf-8"))
    except Exception as exc:
        try:
            conn.sendall((json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False) + "\n").encode("utf-8"))
        except Exception:
            pass
    finally:
        try:
            conn.close()
        except Exception:
            pass


def main() -> None:
    global AGENTAPI_INFO
    AGENTAPI_INFO = _probe_agentapi()
    print(f"[omf-tutor-sidecar] startup pid={os.getpid()} sock={SOCK_PATH} agy={AGENTAPI_INFO.get('hasAgyCli')}", flush=True)

    SOCK_PATH.parent.mkdir(parents=True, exist_ok=True)
    if SOCK_PATH.exists():
        try:
            SOCK_PATH.unlink()
        except Exception:
            pass

    srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    srv.bind(str(SOCK_PATH))
    try:
        os.chmod(SOCK_PATH, 0o600)
    except Exception:
        pass
    srv.listen(16)
    srv.settimeout(0.5)
    print("[omf-tutor-sidecar] listening ready", flush=True)

    def _on_sig(_signum, _frame):
        STOP_EVENT.set()

    signal.signal(signal.SIGTERM, _on_sig)
    signal.signal(signal.SIGINT, _on_sig)

    while not STOP_EVENT.is_set():
        try:
            conn, _ = srv.accept()
        except socket.timeout:
            continue
        except OSError:
            break
        threading.Thread(target=_serve_client, args=(conn,), daemon=True).start()

    try:
        srv.close()
    except Exception:
        pass
    try:
        if SOCK_PATH.exists():
            SOCK_PATH.unlink()
    except Exception:
        pass


if __name__ == "__main__":
    main()
