#!/usr/bin/env python3
"""oh-my-finals Plugin Sidecar Bridge for Antigravity Built-in Models.

Runs as an official Antigravity plugin sidecar (`sidecars/tutor/`) so the
oh-my-finals MCP server can automatically detect and use the current
Antigravity client's signed-in models via the sanctioned `agentapi` CLI and
`ConversationService` — with zero manual API keys required, in both the
full-page left sidebar (`global` view) and conversation side pane (`aux_pane`).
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


def _run_cmd(argv: list[str], timeout: int = 30) -> tuple[int, str, str]:
    try:
        r = subprocess.run(argv, capture_output=True, text=True, timeout=timeout)
        return r.returncode, (r.stdout or "").strip(), (r.stderr or "").strip()
    except Exception as exc:
        return -1, "", str(exc)


def _probe_agentapi() -> dict[str, Any]:
    bin_path = shutil.which("agentapi") or ""
    info: dict[str, Any] = {
        "hasAgentApi": bool(bin_path),
        "agentApiPath": bin_path,
        "hasLsEnv": bool(os.environ.get("ANTIGRAVITY_LS_ADDRESS") and os.environ.get("ANTIGRAVITY_CSRF_TOKEN")),
        "help": "",
        "newConvHelp": "",
        "sendMsgHelp": "",
        "supportsAsUser": False,
        "supportsModelFlag": False,
        "supportsTitleFlag": False,
    }
    if bin_path:
        _, h0, e0 = _run_cmd([bin_path, "--help"], timeout=8)
        _, h1, e1 = _run_cmd([bin_path, "new-conversation", "--help"], timeout=8)
        _, h2, e2 = _run_cmd([bin_path, "send-message", "--help"], timeout=8)
        info["help"] = (h0 or e0)[:2000]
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


EFFORT_LABELS: dict[str, str] = {
    "low": "Low",
    "medium": "Medium",
    "high": "High",
    "xhigh": "Extra",
}

# Exact Antigravity main-chat model families & empirically verified agentapi slug templates
ANTIGRAVITY_MODEL_FAMILIES: list[dict[str, Any]] = [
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
]

TIERED_ALIAS_MAP: dict[str, str] = {
    "gemini-4-hydrogen-tiered-xhigh": "gemini-4-hydrogen-xhigh",
    "gemini-4-hydrogen-tiered-high": "gemini-4-hydrogen-high",
    "gemini-4-hydrogen-tiered-medium": "gemini-4-hydrogen-medium",
    "gemini-4-hydrogen-tiered-low": "gemini-4-hydrogen-low",
}


def _normalize_model_id(model_id: str) -> str:
    m = str(model_id or "").strip()
    return TIERED_ALIAS_MAP.get(m, m)


def _split_model_slug(slug: str) -> tuple[str, str]:
    """Map an agentapi slug (e.g. gemini-4-neon-xhigh) to (family, effort)."""
    s = _normalize_model_id(slug)
    for fam in ANTIGRAVITY_MODEL_FAMILIES:
        for eff, candidate in fam["slugByEffort"].items():
            if candidate == s:
                return fam["family"], ("" if eff == "default" else eff)
    return s, ""


def _detect_client_models() -> dict[str, Any]:
    """Build grouped Antigravity main-chat model families (with separate thinking effort options) and detect active model."""
    recent_slugs: list[str] = []
    brain_dir = Path.home() / ".gemini" / "antigravity" / "brain"
    if brain_dir.is_dir():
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
        for _mt, tp in cands[:12]:
            try:
                lines = tp.read_text(encoding="utf-8", errors="replace").splitlines()
                for raw in reversed(lines[-40:]):
                    if '"model"' not in raw:
                        continue
                    row = json.loads(raw)
                    m = _normalize_model_id(str(row.get("model") or ""))
                    if m and m not in recent_slugs:
                        recent_slugs.append(m)
            except Exception:
                continue

    default_slug = recent_slugs[0] if recent_slugs else "gemini-4-neon-high"
    known_slugs: set[str] = set()
    models_out: list[dict[str, Any]] = []
    for fam in ANTIGRAVITY_MODEL_FAMILIES:
        known_slugs.update(fam["slugByEffort"].values())
        eff_opts = [{"id": e, "label": EFFORT_LABELS.get(e, e), "slug": fam["slugByEffort"][e]} for e in fam["efforts"]]
        models_out.append({
            "provider": "ag_bridge",
            "model": fam["family"],
            "name": fam["name"],
            "label": fam["name"],
            "efforts": eff_opts,
            "defaultEffort": fam["defaultEffort"],
            "slugByEffort": fam["slugByEffort"],
        })

    # Include any extra enterprise/partner models observed in transcripts (e.g. Claude)
    for slug in recent_slugs:
        if slug not in known_slugs:
            models_out.append({
                "provider": "ag_bridge",
                "model": slug,
                "name": slug,
                "label": slug,
                "efforts": [],
                "defaultEffort": "",
                "slugByEffort": {"default": slug},
            })

    def_fam, def_eff = _split_model_slug(default_slug)
    return {
        "defaultModel": default_slug,
        "defaultFamily": def_fam,
        "defaultEffort": def_eff,
        "models": models_out,
    }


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
        detected = _detect_client_models()
        return {
            "ok": True,
            "pid": os.getpid(),
            **AGENTAPI_INFO,
            "defaultClientModel": detected["defaultModel"],
            "defaultFamily": detected["defaultFamily"],
            "defaultEffort": detected["defaultEffort"],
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
        model = str(req.get("model") or "").strip()
        title = str(req.get("title") or "").strip()[:80]
        if not prompt:
            return {"ok": False, "error": "prompt is required"}

        bin_path = AGENTAPI_INFO.get("agentApiPath") or shutil.which("agentapi") or ""
        if bin_path:
            before_ids = _snapshot_brain_ids()
            cmd = [bin_path, "new-conversation"]
            if model and model not in ("default", "auto") and AGENTAPI_INFO.get("supportsModelFlag", True):
                cmd.append(f"--model={model}")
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
                "stdout": out[:500],
            }

        if AGENTAPI_INFO.get("hasLsEnv"):
            body: dict[str, Any] = {
                "title": title or "oh-my-finals 刷题助教",
                "tags": ["oh-my-finals"],
                "prompt": [{"text": prompt}],
            }
            if model and model not in ("default", "auto"):
                body["model"] = model
            res = _ls_conversation_rpc("CreateConversation", body)
            if res:
                conv = res.get("conversation") or {}
                return {"ok": True, "conversationId": conv.get("id") or ""}

        return {"ok": False, "error": "agentapi_unavailable"}

    if act == "send_message":
        cid = str(req.get("conversationId") or "").strip()
        prompt = str(req.get("prompt") or "").strip()
        model = str(req.get("model") or "").strip()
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
            if model and model not in ("default", "auto") and "--model" in (AGENTAPI_INFO.get("sendMsgHelp") or ""):
                cmd.append(f"--model={model}")
        cmd.extend(["--", cid, prompt])
        rc, out, err = _run_cmd(cmd, timeout=30)
        if rc != 0:
            cmd2 = [bin_path, "send-message"]
            if AGENTAPI_INFO.get("supportsAsUser"):
                cmd2.append("--as-user")
                if model and model not in ("default", "auto") and "--model" in (AGENTAPI_INFO.get("sendMsgHelp") or ""):
                    cmd2.append(f"--model={model}")
            cmd2.extend([cid, prompt])
            rc2, out2, err2 = _run_cmd(cmd2, timeout=30)
            if rc2 != 0:
                return {"ok": False, "error": err2 or out2 or err or out or f"agentapi send-message exited {rc2}"}
            return {"ok": True, "conversationId": cid, "stdout": out2[:500]}
        return {"ok": True, "conversationId": cid, "stdout": out[:500]}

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
    print(f"[omf-tutor-sidecar] startup pid={os.getpid()} sock={SOCK_PATH}", flush=True)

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
