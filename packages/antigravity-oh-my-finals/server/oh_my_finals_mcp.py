#!/usr/bin/env python3
"""Antigravity Native MCP + MCP Apps Server for oh-my-finals (v2.2.0).

Zero external Python dependencies (Python 3.9+ stdlib only).
Implements MCP JSON-RPC 2.0 over stdio + SEP-1865 / Antigravity MCP Apps:
- Global sidebar + aux_pane full interactive workbench (`finals_open_workbench`)
- Inline conversation ToolView cards (`finals_get_status`, `finals_publish_quiz`,
  `finals_record_mistake`, `finals_update_doc`)
- Material indexing (`finals_index_materials`) & live tablet vision reading (`finals_read_tablet_pages`)
- App-only backend tools for C++17 Matrix judge, deduplicated mistake tracking,
  course CRUD, material upload, persistent preferences, and LAN/USB/ADB/macOS tablet cast.
"""

from __future__ import annotations

import base64
import datetime
import json
import os
import platform
import re
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

SERVER_DIR = Path(__file__).resolve().parent
PLUGIN_ROOT = SERVER_DIR.parent
sys.path.insert(0, str(SERVER_DIR))

from cast_bridge import CastBridge, find_adb_binary, parse_data_url  # noqa: E402

WORKBENCH_URI = "ui://oh-my-finals/workbench.html"
CARD_URI = "ui://oh-my-finals/card.html"
CAST_LATEST_URI = "omf://cast/latest"
MCP_APP_MIME = "text/html;profile=mcp-app"

DEFAULT_WORKSPACE = Path(
    os.environ.get("OH_MY_FINALS_DIR") or str(Path.home() / ".gemini" / "antigravity" / "scratch" / "oh-my-finals")
).resolve()
DATA_DIR = Path(
    os.environ.get("OH_MY_FINALS_DATA_DIR", str(Path.home() / ".gemini" / "config" / "plugins" / "oh-my-finals" / ".data"))
).resolve()
DATA_DIR.mkdir(parents=True, exist_ok=True)
PREFS_FILE = DATA_DIR / "prefs.json"
LLM_CONFIG_FILE = DATA_DIR / "llm_config.json"
DIRECT_SESSIONS_DIR = DATA_DIR / "direct_sessions"
DIRECT_SESSIONS_DIR.mkdir(parents=True, exist_ok=True)
TUTOR_BRIDGE_SOCK = DATA_DIR / "tutor_bridge.sock"
DEFAULT_TUTOR_BRIDGE_SOCK = Path.home() / ".gemini" / "antigravity" / "plugin_data" / "oh-my-finals" / "tutor_bridge.sock"

_direct_runs_lock = threading.RLock()
_direct_runs: dict[str, dict[str, Any]] = {}

WORKBENCH_HTML_PATH = Path(os.environ.get("OMF_WORKBENCH_HTML", str(SERVER_DIR / "ui" / "workbench.html")))
CARD_HTML_PATH = Path(os.environ.get("OMF_CARD_HTML", str(SERVER_DIR / "ui" / "card.html")))
TABLET_HTML_PATH = SERVER_DIR / "ui" / "tablet_companion.html"

BUILTIN_COURSE_ORDER = ["coa", "discrete-math", "dsa", "prob-stat"]
COURSE_META = {
    "coa": {"label": "计算机组成原理", "short": "计组", "examFormat": "卷面考试", "supportsCpp": False},
    "discrete-math": {"label": "离散数学", "short": "离散", "examFormat": "卷面考试", "supportsCpp": False},
    "dsa": {"label": "数据结构与算法", "short": "数构", "examFormat": "理论卷面 + 实验上机 (C++17)", "supportsCpp": True},
    "prob-stat": {"label": "概率论与数理统计", "short": "概统", "examFormat": "卷面考试", "supportsCpp": False},
}
IGNORE_NAMES = {".gitkeep", ".ds_store", "thumbs.db"}
ALLOWED_MATERIAL_EXTS = {
    ".pdf", ".pptx", ".ppt", ".docx", ".doc", ".md", ".txt", ".png", ".jpg", ".jpeg", ".webp", ".json", ".csv"
}

cast_bridge = CastBridge(DEFAULT_WORKSPACE, TABLET_HTML_PATH)


# =============================================================================
# Workspace, Preferences & Course Management Helpers
# =============================================================================


def get_workspace_root() -> Path:
    root = Path(os.environ.get("OH_MY_FINALS_DIR", str(DEFAULT_WORKSPACE))).resolve()
    return root


def load_prefs() -> dict[str, Any]:
    defaults = {
        "activeCourseSlug": "coa",
        "activeTab": "tablet",
        "activeQuizFile": "starter-4courses-demo.json",
        "instantGradeDefault": True,
        "autoReadLiveImage": True,
        "aiDrawerOpen": True,
        "aiDrawerWidth": 368,
        "castSplitOpen": False,
        "castLeftPct": 52,
        "questionSessionMap": {},
    }
    try:
        if PREFS_FILE.is_file():
            saved = json.loads(PREFS_FILE.read_text(encoding="utf-8"))
            if isinstance(saved, dict):
                defaults.update(saved)
    except Exception:
        pass
    return defaults


def save_prefs(patch: dict[str, Any]) -> dict[str, Any]:
    cur = load_prefs()
    if isinstance(patch, dict):
        cur.update(patch)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    PREFS_FILE.write_text(json.dumps(cur, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return cur


def safe_read_text(p: Path) -> str:
    try:
        return p.read_text(encoding="utf-8") if p.is_file() else ""
    except Exception:
        return ""


def find_cpp_compiler() -> str | None:
    for cand in ("/usr/bin/clang++", "/opt/homebrew/bin/clang++", "/usr/local/bin/clang++", "/usr/bin/g++", "/opt/homebrew/bin/g++"):
        if os.path.isfile(cand) and os.access(cand, os.X_OK):
            return cand
    return shutil.which("clang++") or shutil.which("g++")


def compute_days_until_exam(exam_date: str) -> int | None:
    s = str(exam_date or "").strip()
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", s):
        return None
    try:
        y, m, d = (int(x) for x in s.split("-"))
        target = datetime.date(y, m, d)
        today = datetime.date.today()
        return (target - today).days
    except Exception:
        return None


def read_course_meta(root: Path, slug: str) -> dict[str, Any]:
    builtin = COURSE_META.get(slug)
    fallback = builtin or {"label": slug, "short": slug[:6], "examFormat": "卷面考试", "supportsCpp": False}
    cfg_path = root / "courses" / slug / "course.json"
    saved: dict[str, Any] = {}
    if cfg_path.is_file():
        try:
            parsed = json.loads(cfg_path.read_text(encoding="utf-8"))
            if isinstance(parsed, dict):
                saved = parsed
        except Exception:
            pass
    supports_cpp = saved["supportsCpp"] if isinstance(saved.get("supportsCpp"), bool) else bool(fallback["supportsCpp"])
    exam_format = saved.get("examFormat") or ("理论卷面 + 实验上机 (C++17)" if supports_cpp else fallback["examFormat"])
    label = str(saved.get("label") or fallback["label"] or slug).strip()
    short = str(saved.get("short") or fallback["short"] or label[:4]).strip()
    raw_date = str(saved.get("examDate") or "").strip()
    exam_date = raw_date if re.match(r"^\d{4}-\d{2}-\d{2}$", raw_date) else ""
    return {
        "slug": slug,
        "label": label,
        "short": short,
        "examFormat": exam_format,
        "supportsCpp": supports_cpp,
        "examDate": exam_date,
        "daysUntilExam": compute_days_until_exam(exam_date),
        "isBuiltin": bool(builtin),
        "createdAt": int(saved.get("createdAt") or 0),
    }


def parse_mistake_counts(md: str) -> dict[str, int]:
    red = len(re.findall(r"^###\s+\[M-\d+\]\s+🔴", md, re.M))
    yellow = len(re.findall(r"^###\s+\[M-\d+\]\s+🟡", md, re.M))
    green = len(re.findall(r"^###\s+\[M-\d+\]\s+🟢", md, re.M))
    return {"red": red, "yellow": yellow, "green": green, "pending": red + yellow, "total": red + yellow + green}


def list_materials_flat(mat_dir: Path) -> list[dict[str, Any]]:
    if not mat_dir.is_dir():
        return []
    out: list[dict[str, Any]] = []
    for p in mat_dir.rglob("*"):
        if not p.is_file():
            continue
        if p.name.startswith("~$") or p.name.lower() in IGNORE_NAMES:
            continue
        rel = p.relative_to(mat_dir).as_posix()
        out.append({
            "name": p.name,
            "relPath": rel,
            "sizeKb": max(1, round(p.stat().st_size / 1024)),
            "ext": p.suffix.lower(),
        })
    out.sort(key=lambda x: x["relPath"])
    return out


def scan_quizzes(root: Path, course_slug: str) -> list[dict[str, Any]]:
    mocks_dir = root / "courses" / course_slug / "mocks"
    if not mocks_dir.is_dir():
        return []
    quizzes: list[dict[str, Any]] = []
    for p in sorted(mocks_dir.glob("*.json")):
        try:
            parsed = json.loads(p.read_text(encoding="utf-8"))
            qs = parsed.get("questions")
            if isinstance(qs, list) and qs:
                quizzes.append({
                    "id": parsed.get("id") or p.stem,
                    "title": parsed.get("title") or p.name,
                    "mode": parsed.get("mode") or "drill",
                    "questionCount": len(qs),
                    "totalPoints": sum(int(q.get("points") or 0) for q in qs if isinstance(q, dict)),
                    "file": f"courses/{course_slug}/mocks/{p.name}",
                    "mtimeMs": int(p.stat().st_mtime * 1000),
                })
        except Exception:
            continue
    quizzes.sort(key=lambda x: x["mtimeMs"], reverse=True)
    return quizzes


def load_workspace_state(root: Path, include_docs: bool = True) -> dict[str, Any]:
    courses_dir = root / "courses"
    courses: list[dict[str, Any]] = []
    if courses_dir.is_dir():
        for ent in courses_dir.iterdir():
            if not ent.is_dir() or ent.name.startswith("."):
                continue
            slug = ent.name
            meta = read_course_meta(root, slug)
            syllabus = safe_read_text(ent / "syllabus.md")
            mistakes = safe_read_text(ent / "mistakes.md")
            cheatsheet = safe_read_text(ent / "cheatsheet.md")
            materials = list_materials_flat(ent / "materials")
            quizzes = scan_quizzes(root, slug)
            mcounts = parse_mistake_counts(mistakes)
            item: dict[str, Any] = {
                **meta,
                "materials": materials,
                "quizzes": quizzes,
                "mistakeCounts": mcounts,
                "filePaths": {
                    "syllabus": str((ent / "syllabus.md").resolve()),
                    "mistakes": str((ent / "mistakes.md").resolve()),
                    "cheatsheet": str((ent / "cheatsheet.md").resolve()),
                },
            }
            if include_docs:
                item["syllabus"] = syllabus
                item["mistakes"] = mistakes
                item["cheatsheet"] = cheatsheet
            courses.append(item)

    def sort_key(c: dict[str, Any]) -> tuple[int, int, str]:
        s = c["slug"]
        if s in BUILTIN_COURSE_ORDER:
            return (0, BUILTIN_COURSE_ORDER.index(s), s)
        return (1, int(c.get("createdAt") or 0), s)

    courses.sort(key=sort_key)

    starter_quiz = None
    starter_path = root / "starter-4courses-demo.json"
    if starter_path.is_file():
        try:
            parsed = json.loads(starter_path.read_text(encoding="utf-8"))
            qs = parsed.get("questions") or []
            starter_quiz = {
                "id": parsed.get("id") or "starter-4courses-demo",
                "title": parsed.get("title") or "四科高频 P0 体验题集",
                "mode": parsed.get("mode") or "drill",
                "questionCount": len(qs),
                "totalPoints": sum(int(q.get("points") or 0) for q in qs if isinstance(q, dict)),
                "file": "starter-4courses-demo.json",
            }
        except Exception:
            pass

    cpp = find_cpp_compiler()
    adb = find_adb_binary(root)
    total_pending = sum(c["mistakeCounts"]["pending"] for c in courses)
    state: dict[str, Any] = {
        "workspaceRoot": str(root),
        "platform": platform.system().lower(),
        "courses": courses,
        "starterQuiz": starter_quiz,
        "totalPendingMistakes": total_pending,
        "cppAvailable": bool(cpp),
        "cppCompiler": cpp,
        "adbAvailable": bool(adb),
        "lsApiAvailable": bool(os.environ.get("ANTIGRAVITY_LS_ADDRESS") and os.environ.get("ANTIGRAVITY_CSRF_TOKEN")),
        "prefs": load_prefs(),
        "castStatus": cast_bridge.get_status(),
    }
    if include_docs:
        state["dashboard"] = safe_read_text(root / "dashboard.md")
    return state


# =============================================================================
# Native C++17 Matrix Lab Judge
# =============================================================================


def normalize_output(s: str) -> str:
    return "\n".join(line.rstrip() for line in str(s or "").replace("\r\n", "\n").split("\n")).strip()


def run_cpp_judge(root: Path, payload: dict[str, Any]) -> dict[str, Any]:
    compiler = find_cpp_compiler()
    if not compiler:
        return {
            "ok": False,
            "verdict": "CE",
            "stage": "compile",
            "compilerOutput": "未检测到本机 C++ 编译器（clang++ / g++）。macOS 可运行 `xcode-select --install` 安装。",
            "results": [],
        }

    cpp_shim_dir = root / "packages" / "dsh-oh-my-finals" / "lib" / "cpp-shim"
    work_dir = Path(tempfile.mkdtemp(prefix="omf-cpp-"))
    bin_path = work_dir / "main"
    compile_sources: list[str] = []
    total_len = 0

    try:
        files = payload.get("files")
        if isinstance(files, list) and files:
            for f in files:
                fname = str((f or {}).get("name") or "").strip()
                if not re.match(r"^[A-Za-z0-9_.-]+\.(cpp|cc|cxx|h|hpp)$", fname) or ".." in fname:
                    return {"ok": False, "stage": "validate", "error": f"非法文件名：{fname}"}
                content = str((f or {}).get("content") or "")
                total_len += len(content)
                if total_len > 500_000:
                    return {"ok": False, "stage": "validate", "error": "工程代码总长度超限"}
                full = work_dir / fname
                full.write_text(content, encoding="utf-8")
                if re.search(r"\.(cpp|cc|cxx)$", fname, re.I):
                    compile_sources.append(str(full))
            if not compile_sources:
                return {"ok": False, "stage": "validate", "error": "工程中缺少可编译的 .cpp 源文件"}
            editable_nonempty = "".join(
                str((f or {}).get("content") or "").strip() for f in files if not (f or {}).get("readonly")
            )
            if not editable_nonempty:
                return {"ok": False, "verdict": "CE", "stage": "compile", "compilerOutput": "作答文件为空，请先编写 C++ 代码。", "results": []}
        else:
            code = str(payload.get("code") or "")
            if not code.strip():
                return {"ok": False, "verdict": "CE", "stage": "compile", "compilerOutput": "代码不能为空", "results": []}
            if len(code) > 200_000:
                return {"ok": False, "stage": "validate", "error": "代码长度超限"}
            harness = payload.get("harness")
            if isinstance(harness, str) and "/*__USER_CODE__*/" in harness:
                source = harness.replace("/*__USER_CODE__*/", code)
            else:
                source = code
            src_path = work_dir / "main.cpp"
            src_path.write_text(source, encoding="utf-8")
            compile_sources.append(str(src_path))

        cmd = [compiler, "-std=c++17", "-O2", "-Wall", "-Wextra", "-Wno-unused-parameter", "-I", str(work_dir)]
        if cpp_shim_dir.is_dir() and "clang++" in compiler.lower():
            cmd += ["-I", str(cpp_shim_dir)]
        cmd += compile_sources + ["-o", str(bin_path)]

        def clean_wd(txt: str) -> str:
            return str(txt or "").replace(str(work_dir) + "/", "").replace(str(work_dir), "")

        t0 = time.monotonic()
        try:
            comp = subprocess.run(cmd, cwd=str(work_dir), capture_output=True, text=True, timeout=14)
        except subprocess.TimeoutExpired:
            return {"ok": False, "verdict": "CE", "stage": "compile", "compilerOutput": "编译超时（>14s）", "results": []}
        compile_ms = int((time.monotonic() - t0) * 1000)

        if comp.returncode != 0:
            return {
                "ok": False,
                "verdict": "CE",
                "stage": "compile",
                "compileMs": compile_ms,
                "compilerOutput": clean_wd(comp.stderr or comp.stdout or "Compile Error").strip(),
                "results": [],
            }

        warnings = clean_wd(comp.stderr).strip()
        custom_input = payload.get("customInput")
        if isinstance(custom_input, str):
            r0 = time.monotonic()
            try:
                run = subprocess.run([str(bin_path)], input=custom_input, cwd=str(work_dir), capture_output=True, text=True, timeout=2.5)
                ms = int((time.monotonic() - r0) * 1000)
                return {
                    "ok": run.returncode == 0,
                    "verdict": "RUN_OK" if run.returncode == 0 else "RE",
                    "stage": "custom",
                    "compileMs": compile_ms,
                    "compilerWarnings": warnings,
                    "customResult": {
                        "input": custom_input,
                        "stdout": run.stdout,
                        "stderr": run.stderr,
                        "elapsedMs": ms,
                        "timedOut": False,
                        "exitCode": run.returncode,
                    },
                }
            except subprocess.TimeoutExpired:
                return {
                    "ok": False,
                    "verdict": "TLE",
                    "stage": "custom",
                    "compileMs": compile_ms,
                    "compilerWarnings": warnings,
                    "customResult": {"input": custom_input, "stdout": "", "stderr": "Time Limit Exceeded", "elapsedMs": 2500, "timedOut": True, "exitCode": -1},
                }

        cases = payload.get("testCases")
        if not isinstance(cases, list) or not cases:
            cases = [{"name": "默认运行", "input": "", "expectedOutput": None}]

        results = []
        passed = 0
        max_run_ms = 0
        for idx, tc in enumerate(cases, 1):
            tc_in = str((tc or {}).get("input") or "")
            expected = (tc or {}).get("expectedOutput")
            has_expected = expected is not None
            r0 = time.monotonic()
            try:
                run = subprocess.run([str(bin_path)], input=tc_in, cwd=str(work_dir), capture_output=True, text=True, timeout=2.5)
                ms = int((time.monotonic() - r0) * 1000)
                max_run_ms = max(max_run_ms, ms)
                if run.returncode != 0:
                    st = "RE"
                elif has_expected and normalize_output(run.stdout) != normalize_output(str(expected)):
                    st = "WA"
                else:
                    st = "AC"
                out_str, err_str = run.stdout, run.stderr
            except subprocess.TimeoutExpired:
                ms = 2500
                max_run_ms = max(max_run_ms, ms)
                st = "TLE"
                out_str, err_str = "", "Time Limit Exceeded"
            if st == "AC":
                passed += 1
            results.append({
                "name": (tc or {}).get("name") or f"Case {idx}",
                "status": st,
                "passed": st == "AC",
                "input": tc_in,
                "expectedOutput": str(expected) if has_expected else None,
                "actualOutput": out_str,
                "stderr": err_str,
                "elapsedMs": ms,
            })

        all_passed = passed == len(results)
        first_fail = next((r for r in results if not r["passed"]), None)
        return {
            "ok": all_passed,
            "verdict": "AC" if all_passed else (first_fail["status"] if first_fail else "WA"),
            "stage": "judge",
            "passed": passed,
            "total": len(results),
            "compileMs": compile_ms,
            "maxRunMs": max_run_ms,
            "compilerWarnings": warnings,
            "results": results,
        }
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


# =============================================================================
# Mistakes, Quizzes, Documents & Course Mutations
# =============================================================================


def _safe_clip_math(text: str, limit: int) -> str:
    s = re.sub(r"\s+", " ", str(text or "")).strip()
    if len(s) <= limit:
        return s
    cut = s[:limit]
    # Avoid slicing mid-LaTeX: if inside an unclosed $$ or $, step back before its opener
    if cut.count("$$") % 2 == 1:
        pos = cut.rfind("$$")
        if pos > 0:
            cut = cut[:pos]
    single = re.sub(r"\$\$", "", cut)
    if single.count("$") % 2 == 1:
        pos = cut.rfind("$")
        if pos > 0:
            cut = cut[:pos]
    return cut.rstrip(" ,;，；\\") + "…"


def update_mistake_status(root: Path, course_slug: str, mistake_id: str, new_status: str) -> dict[str, Any]:
    clean_course = str(course_slug or "").strip().lower()
    mid = str(mistake_id or "").strip().upper()
    st = str(new_status or "").strip().lower()
    if not re.match(r"^[a-z0-9-]+$", clean_course):
        raise ValueError("无效的 courseSlug")
    if not re.match(r"^M-\d+$", mid):
        raise ValueError("无效的错题编号")
    badge_map = {"red": "🔴 待重做", "yellow": "🟡 待复测", "green": "🟢 已斩杀"}
    badge = badge_map.get(st)
    if not badge:
        raise ValueError("无效状态（仅支持 red / yellow / green）")
    m_path = root / "courses" / clean_course / "mistakes.md"
    if not m_path.is_file():
        raise FileNotFoundError("错题本文件不存在")
    md = m_path.read_text(encoding="utf-8")
    pat = re.compile(r"(^###\s+\[" + re.escape(mid) + r"\]\s+)(?:🔴\s*待重做|🟡\s*待复测|🟢\s*已斩杀)", re.M)
    new_md, n = pat.subn(lambda m: m.group(1) + badge, md, count=1)
    if n == 0:
        raise KeyError(f"未找到错题 {mid}")
    counts = parse_mistake_counts(new_md)
    new_md = re.sub(r"- 🔴 待重做：\d+", f"- 🔴 待重做：{counts['red']}", new_md)
    new_md = re.sub(r"- 🟡 待复测：\d+", f"- 🟡 待复测：{counts['yellow']}", new_md)
    new_md = re.sub(r"- 🟢 已斩杀：\d+", f"- 🟢 已斩杀：{counts['green']}", new_md)
    m_path.write_text(new_md, encoding="utf-8")
    return {"ok": True, "courseSlug": clean_course, "mistakeId": mid, "status": st, "mistakeCounts": counts, "mistakes": new_md}


def delete_mistake_entry(root: Path, course_slug: str, mistake_id: str) -> dict[str, Any]:
    clean_course = str(course_slug or "").strip().lower()
    mid = str(mistake_id or "").strip().upper()
    if not re.match(r"^[a-z0-9-]+$", clean_course) or not re.match(r"^M-\d+$", mid):
        raise ValueError("无效参数")
    m_path = root / "courses" / clean_course / "mistakes.md"
    if not m_path.is_file():
        raise FileNotFoundError("错题本文件不存在")
    md = m_path.read_text(encoding="utf-8")
    pat = re.compile(r"(?:^|\n)###\s+\[" + re.escape(mid) + r"\][\s\S]*?(?=\n###\s+\[M-\d+\]|\Z)")
    new_md, n = pat.subn("", md, count=1)
    if n == 0:
        raise KeyError(f"未找到错题 {mid}")
    new_md = re.sub(r"\n{3,}", "\n\n", new_md).rstrip() + "\n"
    counts = parse_mistake_counts(new_md)
    new_md = re.sub(r"- 🔴 待重做：\d+", f"- 🔴 待重做：{counts['red']}", new_md)
    new_md = re.sub(r"- 🟡 待复测：\d+", f"- 🟡 待复测：{counts['yellow']}", new_md)
    new_md = re.sub(r"- 🟢 已斩杀：\d+", f"- 🟢 已斩杀：{counts['green']}", new_md)
    m_path.write_text(new_md, encoding="utf-8")
    return {"ok": True, "courseSlug": clean_course, "mistakeId": mid, "mistakeCounts": counts, "mistakes": new_md}


def upsert_mistakes_single_course(root: Path, slug: str, items: list[dict[str, Any]], payload: dict[str, Any]) -> dict[str, Any]:
    if not re.match(r"^[a-z0-9-]+$", slug):
        raise ValueError("Invalid courseSlug")
    c_dir = root / "courses" / slug
    if not c_dir.is_dir():
        raise ValueError(f"Course directory not found: {slug}")
    meta = read_course_meta(root, slug)
    mistakes_path = c_dir / "mistakes.md"
    cheatsheet_path = c_dir / "cheatsheet.md"
    md = safe_read_text(mistakes_path) or (
        f"# {meta['label']} · 错题本\n\n## 错题统计\n\n- 🔴 待重做：0\n- 🟡 待复测：0\n- 🟢 已斩杀：0\n\n---\n\n## 错题明细\n"
    )
    existing_nums = [int(m) for m in re.findall(r"\[M-(\d+)\]", md)]
    next_num = (max(existing_nums) + 1) if existing_nums else 1
    today = datetime.date.today().isoformat()

    new_blocks: list[str] = []
    new_traps: list[str] = []
    added = 0
    updated = 0

    def badge_for(st: str | None) -> str:
        return "🟢 已斩杀" if st == "mastered" else ("🟡 待复测" if st == "rescued" else "🔴 待重做")

    for item in items:
        if not isinstance(item, dict):
            continue
        quiz_tag = str(item.get("quizId") or payload.get("quizId") or payload.get("quizTitle") or "quiz").replace("-->", "").strip()
        item_tag = str(item.get("id") or item.get("topic") or "").replace("-->", "").strip()
        fp = str(item.get("fingerprint") or f"{quiz_tag}::{item_tag}").replace("-->", "").strip()
        badge = badge_for(item.get("status"))
        missed_steps = item.get("missedSteps") or []
        tag = str(item.get("errorTag") or "").strip() or ("思路断层" if item.get("gaveUp") else ("步骤失分" if missed_steps else "概念/实现失误"))
        wrong_pt = (
            ("直接点了「不会」" if item.get("gaveUp") else str(item.get("userAnswer") or "答错"))
            + (("；失分步骤：" + "；".join(str(x) for x in missed_steps)) if missed_steps else "")
        )
        topic_clean = str(item.get("topic") or item.get("id") or "").strip()
        fp_marker = f"<!-- omf-key: {fp} -->"
        fp_re = re.compile(r"(### \[M-\d+\] )(?:🔴 待重做|🟡 待复测|🟢 已斩杀)([\s\S]*?" + re.escape(fp_marker) + r")")

        if fp and fp_re.search(md):
            def _repl(m: re.Match[str]) -> str:
                rest = re.sub(r"- \*\*我的错点\*\*：[^\n]*", f"- **我的错点**：{wrong_pt}", m.group(2))
                return f"{m.group(1)}{badge}{rest}"
            next_md = fp_re.sub(_repl, md, count=1)
            if next_md != md:
                md = next_md
                updated += 1
            if item.get("trapRule"):
                new_traps.append(f"- ❌ **{topic_clean or item.get('id')}** → ✅ {item['trapRule']}")
            continue

        id_str = str(next_num).zfill(3)
        next_num += 1
        prompt_short = _safe_clip_math(str(item.get("prompt") or ""), 600)
        sol_short = _safe_clip_math(str(item.get("solution") or item.get("answer") or ""), 1000)
        block = "\n".join([
            f"### [M-{id_str}] {badge} | {topic_clean or id_str}（{item.get('priority') or 'P0'}）",
            fp_marker,
            f"- **错因标签**：`{tag}`",
            f"- **来源**：{payload.get('quizTitle') or 'Antigravity 刷题'} / {today}",
            f"- **题干精简**：{prompt_short}",
            f"- **我的错点**：{wrong_pt}",
            f"- **核心解法**：{sol_short}",
            f"- **一句话防坑法则**：{item.get('trapRule') or '考前重点复盘本题母题思路。'}",
            "",
        ])
        new_blocks.append(block)
        added += 1
        if item.get("trapRule"):
            new_traps.append(f"- ❌ **{topic_clean or id_str}** → ✅ {item['trapRule']}")

    if new_blocks or updated > 0:
        md = re.sub(r"\*\(刷题答错[^)]*\)\*", "", md).rstrip()
        md = (md + "\n\n" + "\n".join(new_blocks)) if new_blocks else (md + "\n")
        counts = parse_mistake_counts(md)
        md = re.sub(r"- 🔴 待重做：\d+", f"- 🔴 待重做：{counts['red']}", md)
        md = re.sub(r"- 🟡 待复测：\d+", f"- 🟡 待复测：{counts['yellow']}", md)
        md = re.sub(r"- 🟢 已斩杀：\d+", f"- 🟢 已斩杀：{counts['green']}", md)
        mistakes_path.write_text(md, encoding="utf-8")

    if new_traps and cheatsheet_path.is_file():
        cs = safe_read_text(cheatsheet_path)
        to_add = [line for line in new_traps if line not in cs]
        if to_add:
            if "*(待积累)*" in cs:
                cs = cs.replace("*(待积累)*", "\n".join(to_add), 1)
            else:
                cs = cs.rstrip() + "\n" + "\n".join(to_add) + "\n"
            cheatsheet_path.write_text(cs, encoding="utf-8")

    return {"slug": slug, "label": meta["label"], "short": meta["short"], "addedCount": added, "updatedCount": updated}


def append_mistakes(root: Path, payload: dict[str, Any]) -> dict[str, Any]:
    default_slug = str(payload.get("courseSlug") or "").strip().lower()
    missed = payload.get("missed") if isinstance(payload.get("missed"), list) else []
    grouped: dict[str, list[dict[str, Any]]] = {}
    for item in missed:
        if not isinstance(item, dict):
            continue
        cand = str(item.get("courseSlug") or default_slug).strip().lower()
        resolved = cand if (re.match(r"^[a-z0-9-]+$", cand) and (root / "courses" / cand).is_dir()) else default_slug
        if not re.match(r"^[a-z0-9-]+$", resolved) or not (root / "courses" / resolved).is_dir():
            continue
        grouped.setdefault(resolved, []).append(item)

    total_added = 0
    total_updated = 0
    routed: list[dict[str, Any]] = []
    for c_slug, items in grouped.items():
        r = upsert_mistakes_single_course(root, c_slug, items, payload)
        total_added += r["addedCount"]
        total_updated += r["updatedCount"]
        routed.append(r)

    dashboard_path = root / "dashboard.md"
    if payload.get("recordDashboard", True) is not False and dashboard_path.is_file():
        today = datetime.date.today().isoformat()
        db = safe_read_text(dashboard_path)
        course_name = payload.get("course") or (read_course_meta(root, default_slug)["label"] if default_slug else "综合")
        entry = (
            f"- `{today}` **{course_name}** · {payload.get('quizTitle') or '刷题'}："
            f"得分 **{payload.get('earned', 0)}/{payload.get('total', 0)}**"
            f"（错题新增 {total_added} / 更新 {total_updated}，用时 {payload.get('elapsedText') or '—'}）"
        )
        placeholder = "*(暂无记录，完成首次刷题或模考后自动追加)*"
        if placeholder in db:
            db = db.replace(placeholder, entry, 1)
        else:
            db = db.rstrip() + "\n" + entry + "\n"
        dashboard_path.write_text(db, encoding="utf-8")

    return {"ok": True, "addedCount": total_added, "updatedCount": total_updated, "routedCourses": routed}


def publish_quiz_to_course(root: Path, args: dict[str, Any]) -> dict[str, Any]:
    clean_course = str(args.get("courseSlug") or "").strip().lower()
    raw_slug = str(args.get("slug") or "").strip().lower()
    clean_slug = re.sub(r"[^a-z0-9-_]+", "-", raw_slug).strip("-") or f"drill-{int(time.time())}"
    quiz = args.get("quiz")
    verify_cpp = args.get("verifyCpp", True) is not False

    if not re.match(r"^[a-z0-9-]+$", clean_course):
        raise ValueError("无效的 courseSlug（仅允许小写字母、数字和短横线）")
    if not isinstance(quiz, dict) or not isinstance(quiz.get("questions"), list) or not quiz["questions"]:
        raise ValueError("quiz.questions 必须为非空数组")

    meta = read_course_meta(root, clean_course)
    if not meta["supportsCpp"]:
        illegal = next((q for q in quiz["questions"] if isinstance(q, dict) and (q.get("type") == "code" or q.get("examTrack") == "lab")), None)
        if illegal:
            raise ValueError(
                f"课程「{meta['label']} ({clean_course})」为纯卷面考试，严禁包含上机代码题（违规题号：{illegal.get('id') or '未知'}）。"
            )

    normalized = {
        "id": quiz.get("id") or f"{clean_course}-{clean_slug}",
        "course": quiz.get("course") or meta["label"],
        "courseSlug": clean_course,
        "title": quiz.get("title") or f"{meta['short']} · {clean_slug}",
        "mode": quiz.get("mode") if quiz.get("mode") in ("drill", "quiz", "mock") else "drill",
        "timeLimitMinutes": int(quiz.get("timeLimitMinutes") or 25),
        "cheatsheet": quiz.get("cheatsheet") if isinstance(quiz.get("cheatsheet"), list) else [],
        "questions": quiz["questions"],
    }

    if verify_cpp and find_cpp_compiler():
        for q in normalized["questions"]:
            if not isinstance(q, dict) or q.get("type") != "code":
                continue
            ref_code = q.get("referenceCode")
            tcs = q.get("testCases")
            if not ref_code or not isinstance(tcs, list) or not tcs:
                continue
            q_files = q.get("files")
            if isinstance(q_files, list) and q_files:
                judge_payload = {
                    "files": [f if f.get("readonly") else {**f, "content": ref_code} for f in q_files],
                    "testCases": tcs,
                }
            else:
                judge_payload = {"code": ref_code, "harness": q.get("harness"), "testCases": tcs}
            jres = run_cpp_judge(root, judge_payload)
            if not jres.get("ok") or jres.get("verdict") != "AC":
                return {
                    "ok": False,
                    "error": f"C++17 题 {q.get('id') or ''} 的 referenceCode 未通过本机评测（{jres.get('verdict')}），请修复后再发布",
                    "questionId": q.get("id"),
                    "judgeResult": {
                        "verdict": jres.get("verdict"),
                        "compilerOutput": jres.get("compilerOutput"),
                        "failedCase": next((r for r in (jres.get("results") or []) if not r.get("passed")), None),
                    },
                }

    mocks_dir = root / "courses" / clean_course / "mocks"
    mocks_dir.mkdir(parents=True, exist_ok=True)
    out_name = clean_slug if clean_slug.endswith(".json") else f"{clean_slug}.json"
    out_path = mocks_dir / out_name
    out_path.write_text(json.dumps(normalized, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    rel_file = f"courses/{clean_course}/mocks/{out_name}"
    save_prefs({"activeCourseSlug": clean_course, "activeTab": "drill", "activeQuizFile": rel_file})
    return {
        "ok": True,
        "cardType": "publish_quiz",
        "courseSlug": clean_course,
        "courseLabel": meta["label"],
        "courseShort": meta["short"],
        "quizFile": rel_file,
        "quizAbsPath": str(out_path.resolve()),
        "title": normalized["title"],
        "mode": normalized["mode"],
        "questionCount": len(normalized["questions"]),
        "totalPoints": sum(int(q.get("points") or 0) for q in normalized["questions"] if isinstance(q, dict)),
    }


def update_course_doc(root: Path, args: dict[str, Any]) -> dict[str, Any]:
    clean_course = str(args.get("courseSlug") or "").strip().lower()
    if not re.match(r"^[a-z0-9-]+$", clean_course):
        raise ValueError("无效的课程目录名")
    kind = str(args.get("docKind") or "").strip().lower()
    fname = "cheatsheet.md" if kind == "cheatsheet" else ("syllabus.md" if kind == "syllabus" else "")
    if not fname:
        raise ValueError("docKind 必须为 cheatsheet 或 syllabus")
    body = str(args.get("content") or "").strip()
    if not body:
        raise ValueError("文档内容不能为空")
    c_dir = root / "courses" / clean_course
    c_dir.mkdir(parents=True, exist_ok=True)
    dest = c_dir / fname
    dest.write_text(body + "\n", encoding="utf-8")
    meta = read_course_meta(root, clean_course)
    return {
        "ok": True,
        "cardType": "update_doc",
        "courseSlug": clean_course,
        "courseLabel": meta["label"],
        "courseShort": meta["short"],
        "docKind": kind,
        "relPath": f"courses/{clean_course}/{fname}",
        "absPath": str(dest.resolve()),
        "charCount": len(body),
    }


def manage_course(root: Path, args: dict[str, Any]) -> dict[str, Any]:
    action = str(args.get("action") or "").strip().lower()
    slug = str(args.get("slug") or "").strip().lower()
    if not re.match(r"^[a-z0-9-]+$", slug):
        raise ValueError("课程目录名仅支持小写字母、数字和短横线（如 os、net）")
    c_dir = root / "courses" / slug

    if action == "add":
        if c_dir.exists():
            raise ValueError(f"课程 {slug} 已存在")
        label = str(args.get("label") or slug).strip()
        short = str(args.get("short") or label[:4]).strip()[:8] or slug[:4]
        supports_cpp = bool(args.get("supportsCpp"))
        exam_format = str(args.get("examFormat") or ("理论卷面 + 实验上机 (C++17)" if supports_cpp else "卷面考试")).strip()
        raw_date = str(args.get("examDate") or "").strip()
        exam_date = raw_date if re.match(r"^\d{4}-\d{2}-\d{2}$", raw_date) else ""
        (c_dir / "materials").mkdir(parents=True, exist_ok=True)
        (c_dir / "mocks").mkdir(parents=True, exist_ok=True)
        cfg = {
            "slug": slug, "label": label, "short": short, "examFormat": exam_format,
            "supportsCpp": supports_cpp, "examDate": exam_date, "createdAt": int(time.time() * 1000),
        }
        (c_dir / "course.json").write_text(json.dumps(cfg, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        (c_dir / "materials" / ".gitkeep").write_text("# 放入本课程课件/作业/真题\n", encoding="utf-8")
        (c_dir / "mocks" / ".gitkeep").write_text("# 本课程生成的刷题 JSON\n", encoding="utf-8")
        (c_dir / "syllabus.md").write_text(
            f"# {label} · 考点图谱\n\n- **考试形态**：{exam_format}\n- **考试日期**：{exam_date or '待填写'}\n\n> 上传课件到 `materials/` 后可一键索引并由 AI 生成 P0/P1/P2 考点图谱。\n",
            encoding="utf-8",
        )
        (c_dir / "mistakes.md").write_text(
            f"# {label} · 错题本\n\n## 错题统计\n\n- 🔴 待重做：0\n- 🟡 待复测：0\n- 🟢 已斩杀：0\n\n---\n\n## 错题明细\n\n*(刷题答错后自动写入)*\n",
            encoding="utf-8",
        )
        (c_dir / "cheatsheet.md").write_text(
            f"# {label} · 考前急救小抄\n\n## 1. 必背核心公式与速查表\n*(待生成)*\n\n## 2. 高频大题标准 SOP\n*(待生成)*\n\n## 3. 我的专属排雷清单（来自错题本）\n*(待积累)*\n\n## 4. 考前易混十连击\n*(待生成)*\n",
            encoding="utf-8",
        )
        return {"ok": True, **cfg}

    if action == "update":
        if not c_dir.is_dir():
            raise ValueError(f"课程 {slug} 不存在")
        prev = read_course_meta(root, slug)
        label = str(args.get("label") if args.get("label") is not None else prev["label"]).strip() or prev["label"]
        short = str(args.get("short") if args.get("short") is not None else prev["short"]).strip()[:8] or label[:4]
        supports_cpp = args["supportsCpp"] if isinstance(args.get("supportsCpp"), bool) else prev["supportsCpp"]
        exam_format = str(args.get("examFormat") or ("理论卷面 + 实验上机 (C++17)" if supports_cpp else "卷面考试")).strip()
        if "examDate" in args:
            rd = str(args.get("examDate") or "").strip()
            exam_date = rd if re.match(r"^\d{4}-\d{2}-\d{2}$", rd) else ""
        else:
            exam_date = prev["examDate"]
        cfg = {
            "slug": slug, "label": label, "short": short, "examFormat": exam_format,
            "supportsCpp": supports_cpp, "examDate": exam_date, "createdAt": prev["createdAt"] or int(time.time() * 1000),
        }
        (c_dir / "course.json").write_text(json.dumps(cfg, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        return {"ok": True, **cfg}

    if action == "delete":
        if slug in BUILTIN_COURSE_ORDER:
            raise ValueError("预置的四门核心课程不支持删除（可编辑名称、考试形态或倒计时）")
        courses_root = (root / "courses").resolve()
        target = c_dir.resolve()
        if not str(target).startswith(str(courses_root) + os.sep) or not target.is_dir():
            raise ValueError(f"课程 {slug} 不存在")
        shutil.rmtree(target)
        return {"ok": True, "slug": slug}

    raise ValueError(f"未知课程操作：{action}")


def save_uploaded_material(root: Path, args: dict[str, Any]) -> dict[str, Any]:
    clean_course = str(args.get("courseSlug") or "").strip().lower()
    if not re.match(r"^[a-z0-9-]+$", clean_course):
        raise ValueError("无效的课程目录名")
    raw_name = str(args.get("fileName") or "").replace("\\", "/").split("/")[-1]
    safe_name = re.sub(r'[<>:"|?*\x00-\x1f]', "_", raw_name).lstrip(".").strip()
    if not safe_name or len(safe_name) > 180:
        raise ValueError("非法文件名")
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_MATERIAL_EXTS:
        raise ValueError(f"暂不支持该格式（{ext or '无扩展名'}），支持 PDF/PPTX/DOCX/MD/TXT/图片")
    b64 = re.sub(r"\s+", "", re.sub(r"^data:[^;]+;base64,", "", str(args.get("base64") or "")))
    if not b64:
        raise ValueError("文件内容为空")
    buf = base64.b64decode(b64)
    if len(buf) > 30 * 1024 * 1024:
        raise ValueError("单个课件体积不能超过 30MB")
    mat_dir = root / "courses" / clean_course / "materials"
    mat_dir.mkdir(parents=True, exist_ok=True)
    dest = mat_dir / safe_name
    dest.write_bytes(buf)
    return {"ok": True, "courseSlug": clean_course, "fileName": safe_name, "relPath": f"courses/{clean_course}/materials/{safe_name}", "sizeBytes": len(buf)}


def run_index_materials(root: Path, course_slug: str) -> dict[str, Any]:
    clean = str(course_slug or "").strip().lower()
    if not re.match(r"^[a-z0-9-]+$", clean):
        raise ValueError("无效的 courseSlug")
    mat_dir = root / "courses" / clean / "materials"
    script_path = PLUGIN_ROOT / "skills" / "oh-my-finals" / "scripts" / "index_materials.py"
    if not script_path.is_file():
        script_path = root / ".agents" / "skills" / "oh-my-finals" / "scripts" / "index_materials.py"
    r = subprocess.run([sys.executable, str(script_path), str(mat_dir)], capture_output=True, text=True, timeout=30)
    if r.returncode != 0:
        raise RuntimeError(r.stderr or r.stdout or "index_materials failed")
    return {"ok": True, "courseSlug": clean, "index": r.stdout}


# =============================================================================
# Tool Definitions (Model + App-Only)
# =============================================================================

TOOLS: list[dict[str, Any]] = [
    {
        "name": "finals_open_workbench",
        "title": "刷题",
        "description": "Open or focus the interactive oh-my-finals study workbench (full-page sidebar or side pane). Defaults to discipline-agnostic 无题 mode ('tablet'); supports optional courseSlug, tab (tablet | drill | mistakes), and quizFile.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "courseSlug": {"type": "string", "description": "Optional target course slug (coa, discrete-math, dsa, prob-stat, or custom)."},
                "tab": {"type": "string", "enum": ["tablet", "drill", "mistakes"], "description": "Optional initial tab (defaults to 'tablet' 无题模式)."},
                "quizFile": {"type": "string", "description": "Optional relative quiz JSON path (e.g. starter-4courses-demo.json or courses/coa/mocks/ch3.json)."},
            },
        },
        "_meta": {
            "ui": {"resourceUri": WORKBENCH_URI},
            "com.google.antigravity/ui": {
                "entrypoints": [
                    {"type": "aux_pane", "title": "刷题", "hideFloatingComposer": True},
                    {"type": "global", "title": "刷题"},
                ]
            },
        },
    },
    {
        "name": "finals_get_status",
        "title": "读取期末复习进度",
        "description": "Read live oh-my-finals study status across all built-in and custom courses (exam countdowns, exam-track boundaries, materials, quizzes, pending mistakes, C++17 & ADB status). Renders an interactive summary card in chat.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "courseSlug": {"type": "string", "description": "Optional course slug filter."},
            },
        },
        "_meta": {"ui": {"resourceUri": CARD_URI}},
    },
    {
        "name": "finals_publish_quiz",
        "title": "发布题集到刷题工作台",
        "description": "Publish a structured oh-my-finals quiz JSON into courses/<courseSlug>/mocks/<slug>.json, validate paper-only vs C++17 lab boundaries, compile-verify C++17 referenceCode against testCases, and render a launch card in chat.",
        "inputSchema": {
            "type": "object",
            "required": ["courseSlug", "slug", "quiz"],
            "properties": {
                "courseSlug": {"type": "string", "description": "Target course slug (coa, discrete-math, dsa, prob-stat, or custom)."},
                "slug": {"type": "string", "description": "Short kebab-case filename slug without extension."},
                "verifyCpp": {"type": "boolean", "description": "Compile and verify C++17 referenceCode before publishing (default true)."},
                "quiz": {"type": "object", "description": "Structured quiz object with title, mode, cheatsheet, and questions."},
            },
        },
        "_meta": {"ui": {"resourceUri": CARD_URI}},
    },
    {
        "name": "finals_record_mistake",
        "title": "记入错题本与排雷清单",
        "description": "Record one or more wrong questions / 20s rescue cards into courses/<courseSlug>/mistakes.md (with smart omf-key deduplication) and append trap rules into cheatsheet.md.",
        "inputSchema": {
            "type": "object",
            "required": ["courseSlug", "missed"],
            "properties": {
                "courseSlug": {"type": "string"},
                "quizTitle": {"type": "string"},
                "earned": {"type": "number"},
                "total": {"type": "number"},
                "missed": {"type": "array", "items": {"type": "object"}},
            },
        },
        "_meta": {"ui": {"resourceUri": CARD_URI}},
    },
    {
        "name": "finals_update_doc",
        "title": "更新急救小抄 / 考点图谱",
        "description": "Write or refresh a course cheatsheet.md ('cheatsheet') or syllabus.md ('syllabus') with Markdown + LaTeX.",
        "inputSchema": {
            "type": "object",
            "required": ["courseSlug", "docKind", "content"],
            "properties": {
                "courseSlug": {"type": "string"},
                "docKind": {"type": "string", "enum": ["cheatsheet", "syllabus"]},
                "content": {"type": "string"},
            },
        },
        "_meta": {"ui": {"resourceUri": CARD_URI}},
    },
    {
        "name": "finals_index_materials",
        "title": "索引课程课件与真题",
        "description": "Run zero-dependency material indexer (macOS PDFKit + PPTX/DOCX/MD parser) on courses/<courseSlug>/materials/ and return a compact page/slide outline.",
        "inputSchema": {
            "type": "object",
            "required": ["courseSlug"],
            "properties": {"courseSlug": {"type": "string"}},
        },
    },
    {
        "name": "finals_read_tablet_pages",
        "title": "读取平板投屏与手写草稿画面",
        "description": "Read the latest tablet cast frame and/or saved multi-page scratchpad screenshots directly as PNG images for step-by-step grading, question explanation, or LaTeX note conversion (standing user authorization).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "freshAdbSerial": {"type": "string", "description": "Optional ADB serial to capture a fresh frame before reading."},
            },
        },
    },
    # ---------------- App-only backend tools (hidden from model) ----------------
    {
        "name": "app_get_state",
        "title": "App: Get Workbench State",
        "description": "Return full workspace state, docs, preferences, and cast status for the MCP App UI.",
        "inputSchema": {"type": "object", "properties": {}},
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "app_load_quiz",
        "title": "App: Load Quiz JSON",
        "description": "Load a quiz JSON file from the oh-my-finals workspace.",
        "inputSchema": {
            "type": "object",
            "required": ["file"],
            "properties": {"file": {"type": "string"}},
        },
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "app_save_prefs",
        "title": "App: Save Preferences",
        "description": "Persist UI preferences (activeCourseSlug, activeTab, activeQuizFile, autoReadLiveImage, questionSessionMap).",
        "inputSchema": {"type": "object", "properties": {"patch": {"type": "object"}}},
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "app_run_cpp",
        "title": "App: Compile & Judge C++17",
        "description": "Compile and judge single-file or multi-file Matrix C++17 code locally.",
        "inputSchema": {"type": "object", "properties": {
            "files": {"type": "array"},
            "code": {"type": "string"},
            "harness": {"type": "string"},
            "testCases": {"type": "array"},
            "customInput": {"type": "string"},
        }},
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "app_auto_mistake",
        "title": "App: Silent Deduplicated Mistake Upsert",
        "description": "Silently upsert a missed or rescued question into mistakes.md & cheatsheet.md.",
        "inputSchema": {"type": "object", "properties": {
            "courseSlug": {"type": "string"},
            "quizId": {"type": "string"},
            "quizTitle": {"type": "string"},
            "missed": {"type": "array"},
        }},
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "app_record_result",
        "title": "App: Record Quiz Result",
        "description": "Record completed quiz/mock score and missed questions to mistakes.md, cheatsheet.md, and dashboard.md.",
        "inputSchema": {"type": "object", "properties": {
            "courseSlug": {"type": "string"},
            "course": {"type": "string"},
            "quizId": {"type": "string"},
            "quizTitle": {"type": "string"},
            "earned": {"type": "number"},
            "total": {"type": "number"},
            "elapsedText": {"type": "string"},
            "missed": {"type": "array"},
        }},
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "app_manage_course",
        "title": "App: Manage Course",
        "description": "Add, update, or delete a course.",
        "inputSchema": {"type": "object", "required": ["action", "slug"], "properties": {
            "action": {"type": "string", "enum": ["add", "update", "delete"]},
            "slug": {"type": "string"},
            "label": {"type": "string"},
            "short": {"type": "string"},
            "supportsCpp": {"type": "boolean"},
            "examFormat": {"type": "string"},
            "examDate": {"type": "string"},
        }},
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "app_upload_material",
        "title": "App: Upload Material",
        "description": "Save an uploaded course material file to courses/<courseSlug>/materials/.",
        "inputSchema": {"type": "object", "required": ["courseSlug", "fileName", "base64"], "properties": {
            "courseSlug": {"type": "string"},
            "fileName": {"type": "string"},
            "base64": {"type": "string"},
        }},
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "app_index_materials",
        "title": "App: Index Course Materials",
        "description": "Run index_materials.py for a course.",
        "inputSchema": {"type": "object", "required": ["courseSlug"], "properties": {"courseSlug": {"type": "string"}}},
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "app_cast_action",
        "title": "App: Tablet Cast & Native Capture",
        "description": "Control LAN/USB tablet scratchpad server, ADB capture, macOS window capture, and multi-page snapshots.",
        "inputSchema": {"type": "object", "required": ["action"], "properties": {
            "action": {"type": "string"},
            "port": {"type": "integer"},
            "ip": {"type": "string"},
            "autoOpen": {"type": "boolean"},
            "serial": {"type": "string"},
            "subAction": {"type": "string"},
            "address": {"type": "string"},
            "pairAddress": {"type": "string"},
            "pairCode": {"type": "string"},
            "kind": {"type": "string"},
            "targetId": {"type": "integer"},
            "dataUrl": {"type": "string"},
            "source": {"type": "string"},
            "questionId": {"type": "string"},
            "pageNum": {"type": "integer"},
        }},
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "app_ai_tutor",
        "title": "App: AI Tutor Sessions, Transcripts & Direct Streaming Chat",
        "description": "Read/follow Antigravity conversation transcripts, manage optional direct LLM API config, and run streaming multi-turn study chat.",
        "inputSchema": {"type": "object", "required": ["action"], "properties": {
            "action": {"type": "string"},
            "conversationId": {"type": "string"},
            "drawerSid": {"type": "string"},
            "needle": {"type": "string"},
            "sinceMs": {"type": "number"},
            "startStep": {"type": "integer"},
            "title": {"type": "string"},
            "prompt": {"type": "string"},
            "visiblePrompt": {"type": "string"},
            "contextPrefix": {"type": "string"},
            "imageDataUrls": {"type": "array"},
            "sessionId": {"type": "string"},
            "runId": {"type": "string"},
            "provider": {"type": "string"},
            "baseUrl": {"type": "string"},
            "apiKey": {"type": "string"},
            "keepExistingKey": {"type": "boolean"},
            "clearApiKey": {"type": "boolean"},
            "model": {"type": "string"},
            "refresh": {"type": "boolean"},
            "limit": {"type": "integer"},
        }},
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "app_http_proxy",
        "title": "App: /api/oh-my-finals/* Local Proxy",
        "description": "Dispatches original DSH client.js /api/oh-my-finals/* HTTP calls directly inside MCP server.",
        "inputSchema": {"type": "object", "required": ["path"], "properties": {
            "method": {"type": "string"},
            "path": {"type": "string"},
            "body": {"type": "object"},
        }},
        "_meta": {"ui": {"visibility": ["app"]}},
    },
]

PROMPTS = [
    {
        "name": "finals_status",
        "description": "查看 oh-my-finals 全部科目的复习进度、考试倒计时与待复测错题汇总",
        "arguments": [],
    },
    {
        "name": "finals_drill",
        "description": "针对指定科目与考点生成 P0 高频题集并推送到刷题工作台",
        "arguments": [
            {"name": "course", "description": "科目 slug（coa / discrete-math / dsa / prob-stat）", "required": True},
            {"name": "topic", "description": "聚焦章节或考点（可选）", "required": False},
        ],
    },
    {
        "name": "finals_cheatsheet",
        "description": "刷新指定科目的考前 10 分钟急救小抄",
        "arguments": [
            {"name": "course", "description": "科目 slug（coa / discrete-math / dsa / prob-stat）", "required": True},
        ],
    },
]


# =============================================================================
# Tool Dispatch
# =============================================================================


def _call_tutor_bridge(req: dict[str, Any], timeout: float = 35.0) -> dict[str, Any] | None:
    for attempt in range(2):
        sock_path = TUTOR_BRIDGE_SOCK if TUTOR_BRIDGE_SOCK.exists() else DEFAULT_TUTOR_BRIDGE_SOCK
        if not sock_path.exists():
            if attempt == 0:
                time.sleep(0.35)
                continue
            return None
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            s.settimeout(timeout)
            s.connect(str(sock_path))
            s.sendall((json.dumps(req, ensure_ascii=False) + "\n").encode("utf-8"))
            chunks: list[bytes] = []
            while True:
                buf = s.recv(65536)
                if not buf:
                    break
                chunks.append(buf)
                if b"\n" in buf:
                    break
            raw = b"".join(chunks).decode("utf-8", errors="replace").strip()
            if not raw:
                return None
            parsed = json.loads(raw)
            return parsed if isinstance(parsed, dict) else None
        except Exception:
            if attempt == 0:
                time.sleep(0.35)
                continue
            return None
        finally:
            try:
                s.close()
            except Exception:
                pass
    return None


def _normalize_model_slug(model_id: str) -> str:
    m = str(model_id or "").strip()
    return re.sub(r"-tiered-(low|medium|high|xhigh|max)$", r"-\1", m, flags=re.I)


def _get_bridge_status(force_refresh: bool = False) -> dict[str, Any]:
    ping = _call_tutor_bridge({"action": "ping", "refresh": force_refresh}, timeout=4.0)
    if ping and ping.get("ok") and ping.get("hasAgentApi"):
        default_model = str(ping.get("defaultClientModel") or "gemini-4-neon-high").strip()
        default_display = str(ping.get("defaultModelDisplay") or default_model).strip()
        auto_entry = {
            "provider": "ag_bridge",
            "model": "auto",
            "name": f"最近对话 · {default_display}" if default_display else "最近主对话模型",
            "label": f"最近主对话模型（{default_display}）" if default_display else "最近主对话模型",
            "efforts": [],
            "defaultEffort": "",
            "slugByEffort": {"default": "auto"},
            "isAuto": True,
        }
        return {
            "ok": True,
            "bridgeAvailable": True,
            "defaultClientModel": default_model,
            "defaultModelDisplay": default_display,
            "defaultFamily": str(ping.get("defaultFamily") or ""),
            "defaultEffort": str(ping.get("defaultEffort") or ""),
            "catalogSource": "follow-client",
            "agyAvailable": bool(ping.get("agyAvailable")),
            "observedModels": ping.get("observedModels") or [],
            "selectedAgModel": "auto",
            "clientModels": [auto_entry],
            "llmConfig": _public_llm_config(),
        }
    return {
        "ok": True,
        "bridgeAvailable": False,
        "defaultClientModel": "gemini-4-neon-high",
        "defaultModelDisplay": "",
        "catalogSource": "none",
        "agyAvailable": False,
        "observedModels": [],
        "selectedAgModel": "auto",
        "clientModels": [],
        "llmConfig": _public_llm_config(),
    }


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


def _clean_user_request(text: str) -> str:
    s = str(text or "")
    m = re.search(r"<USER_REQUEST>\s*([\s\S]*?)\s*</USER_REQUEST>", s)
    if m:
        s = m.group(1)
    s = re.sub(r"<ADDITIONAL_METADATA>[\s\S]*?</ADDITIONAL_METADATA>", "", s)
    s = re.sub(r"<USER_SETTINGS_CHANGE>[\s\S]*?</USER_SETTINGS_CHANGE>", "", s)
    return s.strip()


def _load_full_row(f_path: Path, full_lines_ref: list[list[str] | None], idx: int) -> dict[str, Any] | None:
    if not f_path.is_file():
        return None
    if full_lines_ref[0] is None:
        full_lines_ref[0] = f_path.read_text(encoding="utf-8", errors="replace").splitlines()
    lines = full_lines_ref[0]
    if lines is not None and 0 <= idx < len(lines):
        try:
            obj = json.loads(lines[idx])
            if isinstance(obj, dict):
                return obj
        except Exception:
            pass
    return None


def _read_conversation_transcript(
    conv_id: str,
    start_step: int | None = None,
    drawer_sid: str | None = None,
) -> dict[str, Any]:
    raw_id = str(conv_id or "").strip()
    if raw_id.startswith("ag_s:"):
        parts = raw_id.split(":", 2)
        if len(parts) == 3:
            raw_id = parts[1]
            if not drawer_sid:
                drawer_sid = parts[2]
    cid = raw_id
    if not re.match(r"^[a-f0-9-]{8,64}$", cid, re.I):
        return {"ok": False, "error": "无效的 conversationId"}
    logs_dir = Path.home() / ".gemini" / "antigravity" / "brain" / cid / ".system_generated" / "logs"
    t_path = logs_dir / "transcript.jsonl"
    f_path = logs_dir / "transcript_full.jsonl"
    if not t_path.is_file():
        return {
            "ok": True,
            "conversationId": cid,
            "drawerSid": drawer_sid or "",
            "messages": [],
            "running": True,
            "streamingText": "",
            "streamingReasoning": "",
            "streamingTools": [],
        }

    try:
        file_mtime = t_path.stat().st_mtime
    except Exception:
        file_mtime = 0.0

    lines = t_path.read_text(encoding="utf-8", errors="replace").splitlines()
    full_lines_ref: list[list[str] | None] = [None]
    marker = f"<!--omf-s:{drawer_sid}-->" if drawer_sid else ""

    # Group transcript lines into logical turns anchored by USER_INPUT
    turns: list[dict[str, Any]] = []
    cur_turn: dict[str, Any] | None = None

    for idx, raw in enumerate(lines):
        if not raw.strip():
            continue
        try:
            row = json.loads(raw)
        except Exception:
            continue
        rtype = row.get("type")
        step_idx = row.get("step_index", idx)
        status = str(row.get("status") or "")

        if rtype == "USER_INPUT":
            content = str(row.get("content") or "")
            if "content" in (row.get("truncated_fields") or []):
                full_row = _load_full_row(f_path, full_lines_ref, idx)
                if full_row and full_row.get("content"):
                    content = str(full_row["content"])
            cleaned = _clean_user_request(content)
            matched = True
            if marker:
                matched = marker in content
            elif start_step is not None:
                matched = isinstance(step_idx, int) and step_idx >= start_step
            cur_turn = {
                "stepIndex": step_idx,
                "matched": matched,
                "user": {
                    "id": f"u_{step_idx}",
                    "role": "user",
                    "content": cleaned,
                    "createdAt": row.get("created_at") or "",
                },
                "contents": [],
                "thinkings": [],
                "tools": [],
                "lastRowType": "USER_INPUT",
                "lastStatus": status,
                "lastHasTools": False,
                "lastHasContent": False,
                "lastStep": step_idx,
                "actualModel": "",
            }
            if matched and cleaned:
                turns.append(cur_turn)
        elif cur_turn is not None and cur_turn["matched"]:
            cur_turn["lastRowType"] = str(rtype or "")
            cur_turn["lastStatus"] = status
            cur_turn["lastStep"] = step_idx
            if rtype == "PLANNER_RESPONSE":
                row_model = _normalize_model_slug(str(row.get("model") or ""))
                if row_model:
                    cur_turn["actualModel"] = row_model
                content = str(row.get("content") or "")
                thinking = str(row.get("thinking") or "")
                trunc = row.get("truncated_fields") or []
                if "content" in trunc or "thinking" in trunc:
                    full_row = _load_full_row(f_path, full_lines_ref, idx)
                    if full_row:
                        if full_row.get("content"):
                            content = str(full_row["content"])
                        if full_row.get("thinking"):
                            thinking = str(full_row["thinking"])
                tool_calls: list[str] = []
                for tc in (row.get("tool_calls") or []):
                    if isinstance(tc, dict) and tc.get("name"):
                        tool_calls.append(str(tc["name"]))
                if content.strip():
                    cur_turn["contents"].append(content.strip())
                if thinking.strip():
                    cur_turn["thinkings"].append(thinking.strip())
                if tool_calls:
                    cur_turn["tools"].extend(tool_calls)
                cur_turn["lastHasTools"] = len(tool_calls) > 0
                cur_turn["lastHasContent"] = bool(content.strip())
            else:
                cur_turn["lastHasTools"] = False
                cur_turn["lastHasContent"] = False

    messages: list[dict[str, Any]] = []
    running = False
    streaming_text = ""
    streaming_reasoning = ""
    streaming_tools: list[str] = []
    last_actual_model = ""

    ls_run_state = ""
    try:
        ls_conv = _ls_conversation_rpc("GetConversation", {"conversationId": cid})
        if not ls_conv:
            br = _call_tutor_bridge({"action": "get_conversation", "conversationId": cid}, timeout=2.5)
            if br and br.get("ok") and isinstance(br.get("conversation"), dict):
                ls_conv = br["conversation"]
        if isinstance(ls_conv, dict):
            ls_run_state = str(((ls_conv.get("state") or {}).get("runState")) or "")
    except Exception:
        pass

    is_stale = (time.time() - file_mtime) > 180.0
    for t_idx, turn in enumerate(turns):
        is_last = (t_idx == len(turns) - 1)
        messages.append(turn["user"])
        merged_content = "\n\n".join(turn["contents"]).strip()
        merged_thinking = "\n\n".join(turn["thinkings"]).strip()[:4000]
        merged_tools = turn["tools"][-16:]

        turn_running = False
        if is_last:
            if ls_run_state == "RUN_STATE_RUNNING":
                turn_running = True
            elif ls_run_state == "RUN_STATE_IDLE":
                turn_running = False
            elif not is_stale:
                ltype = turn["lastRowType"]
                lstatus = turn["lastStatus"]
                if ltype == "USER_INPUT" or ltype == "GENERIC":
                    turn_running = True
                elif ltype == "PLANNER_RESPONSE":
                    if lstatus not in ("DONE", "COMPLETED", "ERROR", "CANCELLED"):
                        turn_running = True
                    elif turn["lastHasTools"] or not turn["lastHasContent"]:
                        turn_running = True

        if is_last and turn["actualModel"]:
            last_actual_model = turn["actualModel"]

        if is_last and turn_running:
            running = True
            streaming_text = merged_content
            streaming_reasoning = merged_thinking
            streaming_tools = [f"调用工具: {t}" for t in merged_tools]
        elif merged_content or merged_thinking or merged_tools:
            messages.append({
                "id": f"a_{turn['lastStep']}",
                "role": "assistant",
                "content": merged_content,
                "thinking": merged_thinking,
                "toolCalls": merged_tools,
                "actualModel": turn["actualModel"] or "",
                "status": turn["lastStatus"],
                "createdAt": turn["user"].get("createdAt") or "",
            })

    if not turns and ls_run_state == "RUN_STATE_RUNNING":
        running = True

    return {
        "ok": True,
        "conversationId": cid,
        "drawerSid": drawer_sid or "",
        "actualModel": last_actual_model,
        "messages": messages[-40:],
        "running": running,
        "streamingText": streaming_text,
        "streamingReasoning": streaming_reasoning,
        "streamingTools": streaming_tools,
    }


def _find_and_read_transcript(
    needle: str = "",
    since_ms: float = 0,
    drawer_sid: str = "",
    start_step: int | None = None,
    conv_id: str = "",
) -> dict[str, Any]:
    marker = f"<!--omf-s:{drawer_sid}-->" if drawer_sid else ""
    needle_clean = str(needle or "").strip()
    if not marker and not needle_clean:
        if conv_id:
            res = _read_conversation_transcript(conv_id, start_step=start_step, drawer_sid=drawer_sid or None)
            res["found"] = bool(res.get("ok"))
            return res
        return {"ok": False, "found": False, "error": "缺少检索关键词"}

    brain_dir = Path.home() / ".gemini" / "antigravity" / "brain"
    cands: list[tuple[float, str, Path]] = []
    if conv_id and re.match(r"^[a-f0-9-]{8,64}$", conv_id, re.I):
        tp = brain_dir / conv_id / ".system_generated" / "logs" / "transcript.jsonl"
        if tp.is_file():
            try:
                cands.append((tp.stat().st_mtime + 1e9, conv_id, tp))
            except Exception:
                pass

    cutoff = (since_ms / 1000.0 - 30.0) if since_ms > 0 else 0.0
    if brain_dir.is_dir():
        seen = {c[1] for c in cands}
        for sub in brain_dir.iterdir():
            if not sub.is_dir() or sub.name in seen:
                continue
            tp = sub / ".system_generated" / "logs" / "transcript.jsonl"
            if tp.is_file():
                try:
                    mt = tp.stat().st_mtime
                    if cutoff <= 0 or mt >= cutoff:
                        cands.append((mt, sub.name, tp))
                except Exception:
                    pass
    cands.sort(key=lambda x: x[0], reverse=True)

    for _mt, cid, t_path in cands[:10]:
        try:
            lines = t_path.read_text(encoding="utf-8", errors="replace").splitlines()
        except Exception:
            continue
        f_path = t_path.parent / "transcript_full.jsonl"
        full_lines_ref: list[list[str] | None] = [None]
        low = max(0, len(lines) - 80)
        matched_step: int | None = None
        for idx in range(len(lines) - 1, low - 1, -1):
            raw = lines[idx]
            if '"USER_INPUT"' not in raw:
                continue
            try:
                row = json.loads(raw)
            except Exception:
                continue
            if row.get("type") != "USER_INPUT":
                continue
            content = str(row.get("content") or "")
            if "content" in (row.get("truncated_fields") or []):
                full_row = _load_full_row(f_path, full_lines_ref, idx)
                if full_row and full_row.get("content"):
                    content = str(full_row["content"])
            if (marker and marker in content) or (not marker and needle_clean and needle_clean in content):
                si = row.get("step_index", idx)
                matched_step = si if isinstance(si, int) else idx
                break
        if matched_step is not None:
            eff_start = start_step if start_step is not None else matched_step
            res = _read_conversation_transcript(
                cid,
                start_step=None if drawer_sid else eff_start,
                drawer_sid=drawer_sid or None,
            )
            res["found"] = True
            res["matchedStep"] = matched_step
            return res

    return {"ok": True, "found": False, "running": True}


# =============================================================================
# Direct Streaming LLM Engine (Zero Dependencies — DeepSeek / Gemini / OpenAI / Ollama)
# =============================================================================

LLM_PROVIDER_PRESETS: dict[str, dict[str, Any]] = {
    "deepseek": {
        "label": "DeepSeek",
        "baseUrl": "https://api.deepseek.com/v1",
        "defaultModel": "deepseek-chat",
        "models": ["deepseek-chat", "deepseek-reasoner"],
    },
    "gemini": {
        "label": "Google Gemini",
        "baseUrl": "https://generativelanguage.googleapis.com/v1beta/openai",
        "defaultModel": "gemini-2.5-flash",
        "models": ["gemini-2.5-flash", "gemini-2.5-pro"],
    },
    "openai": {
        "label": "OpenAI",
        "baseUrl": "https://api.openai.com/v1",
        "defaultModel": "gpt-4o-mini",
        "models": ["gpt-4o-mini", "gpt-4o"],
    },
    "ollama": {
        "label": "Ollama (本地免 Key)",
        "baseUrl": "http://127.0.0.1:11434/v1",
        "defaultModel": "qwen2.5:7b",
        "models": ["qwen2.5:7b", "deepseek-r1:8b"],
    },
    "custom": {
        "label": "自定义 OpenAI 兼容接口",
        "baseUrl": "",
        "defaultModel": "",
        "models": [],
    },
}


def _is_local_llm_url(url: str) -> bool:
    try:
        host = (urlparse(url).hostname or "").lower()
        return host in ("127.0.0.1", "localhost", "::1")
    except Exception:
        return False


def _mask_api_key(key: str) -> str:
    k = str(key or "").strip()
    if not k:
        return ""
    if len(k) <= 8:
        return "•" * len(k)
    return f"{k[:4]}••••{k[-4:]}"


def _load_llm_config_raw() -> dict[str, Any]:
    defaults = {
        "provider": "deepseek",
        "baseUrl": "https://api.deepseek.com/v1",
        "apiKey": "",
        "model": "deepseek-chat",
    }
    try:
        if LLM_CONFIG_FILE.is_file():
            saved = json.loads(LLM_CONFIG_FILE.read_text(encoding="utf-8"))
            if isinstance(saved, dict):
                defaults.update({k: str(v) for k, v in saved.items() if k in defaults and v is not None})
    except Exception:
        pass
    return defaults


def _public_llm_config(raw: dict[str, Any] | None = None) -> dict[str, Any]:
    cfg = raw if raw is not None else _load_llm_config_raw()
    provider = str(cfg.get("provider") or "deepseek").strip().lower()
    if provider not in LLM_PROVIDER_PRESETS:
        provider = "custom"
    base_url = str(cfg.get("baseUrl") or "").strip()
    api_key = str(cfg.get("apiKey") or "").strip()
    model = str(cfg.get("model") or "").strip()
    configured = bool(base_url and model and (api_key or _is_local_llm_url(base_url)))
    preset = LLM_PROVIDER_PRESETS.get(provider) or LLM_PROVIDER_PRESETS["custom"]
    preset_models = list(preset.get("models") or [])
    if model and model not in preset_models:
        preset_models.insert(0, model)
    return {
        "ok": True,
        "configured": configured,
        "provider": provider,
        "baseUrl": base_url,
        "model": model,
        "hasApiKey": bool(api_key),
        "apiKeyMask": _mask_api_key(api_key),
        "isLocal": _is_local_llm_url(base_url),
        "availableModels": preset_models,
        "presets": LLM_PROVIDER_PRESETS,
    }


def _save_llm_config(args: dict[str, Any]) -> dict[str, Any]:
    prev = _load_llm_config_raw()
    provider = str(args.get("provider") or prev.get("provider") or "deepseek").strip().lower()
    if provider not in LLM_PROVIDER_PRESETS:
        provider = "custom"
    preset = LLM_PROVIDER_PRESETS[provider]

    base_url = str(args.get("baseUrl") if args.get("baseUrl") is not None else prev.get("baseUrl") or preset["baseUrl"]).strip()
    model = str(args.get("model") if args.get("model") is not None else prev.get("model") or preset["defaultModel"]).strip()
    if bool(args.get("clearApiKey")):
        api_key = ""
    elif args.get("apiKey") is not None and str(args.get("apiKey")).strip():
        api_key = str(args.get("apiKey")).strip()
    elif args.get("keepExistingKey", True):
        api_key = str(prev.get("apiKey") or "").strip()
    else:
        api_key = ""

    if base_url and not re.match(r"^https?://", base_url, re.I):
        return {"ok": False, "error": "Base URL 必须以 http:// 或 https:// 开头"}

    new_cfg = {
        "provider": provider,
        "baseUrl": base_url,
        "apiKey": api_key,
        "model": model,
    }
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    LLM_CONFIG_FILE.write_text(json.dumps(new_cfg, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    try:
        os.chmod(LLM_CONFIG_FILE, 0o600)
    except Exception:
        pass
    return _public_llm_config(new_cfg)


def _build_chat_completions_url(base_url: str) -> str:
    b = str(base_url or "").strip().rstrip("/")
    if not b:
        raise ValueError("未配置 API Base URL")
    if b.endswith("/chat/completions"):
        return b
    if re.search(r"/v\d+(beta\d*)?(/openai)?$", b, re.I):
        return f"{b}/chat/completions"
    return f"{b}/v1/chat/completions"


def _open_llm_http(url: str, payload: dict[str, Any], api_key: str, timeout: int = 90):
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "Accept": "text/event-stream, application/json",
        "User-Agent": "oh-my-finals/2.2.0",
    }
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    req = urllib.request.Request(url, data=data, method="POST", headers=headers)
    if _is_local_llm_url(url):
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        return opener.open(req, timeout=timeout)
    return urllib.request.urlopen(req, timeout=timeout)


def _test_llm_config(args: dict[str, Any]) -> dict[str, Any]:
    saved = _load_llm_config_raw()
    base_url = str(args.get("baseUrl") or saved.get("baseUrl") or "").strip()
    model = str(args.get("model") or saved.get("model") or "").strip()
    api_key = str(args.get("apiKey") or "").strip() or str(saved.get("apiKey") or "").strip()
    if not base_url or not model:
        return {"ok": False, "error": "请填写 Base URL 和模型名称"}
    if not api_key and not _is_local_llm_url(base_url):
        return {"ok": False, "error": "请填写 API Key（本地 Ollama 除外）"}
    t0 = time.time()
    try:
        url = _build_chat_completions_url(base_url)
        payload = {
            "model": model,
            "messages": [{"role": "user", "content": "Reply with OK only."}],
            "max_tokens": 16,
            "stream": False,
        }
        with _open_llm_http(url, payload, api_key, timeout=20) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
        dt_ms = int((time.time() - t0) * 1000)
        parsed = json.loads(raw)
        choices = parsed.get("choices") or []
        reply = ""
        if choices and isinstance(choices[0], dict):
            msg = choices[0].get("message") or {}
            reply = str(msg.get("content") or msg.get("reasoning_content") or "").strip()[:60]
        return {"ok": True, "latencyMs": dt_ms, "model": parsed.get("model") or model, "reply": reply or "OK"}
    except urllib.error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", errors="replace")[:260]
        except Exception:
            pass
        return {"ok": False, "error": f"HTTP {exc.code}: {body or exc.reason}"}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


DIRECT_TOOL_NAMES = [
    "finals_get_status",
    "finals_publish_quiz",
    "finals_record_mistake",
    "finals_update_doc",
    "finals_index_materials",
]


def _get_direct_openai_tools() -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for t in TOOLS:
        if t["name"] in DIRECT_TOOL_NAMES:
            out.append({
                "type": "function",
                "function": {
                    "name": t["name"],
                    "description": t["description"],
                    "parameters": t["inputSchema"],
                },
            })
    return out


def _build_direct_system_prompt(root: Path) -> str:
    st = load_workspace_state(root, include_docs=False)
    course_lines = []
    for c in st.get("courses") or []:
        cd = f"距考 {c['daysUntilExam']} 天" if c.get("daysUntilExam") is not None else "考期未填"
        course_lines.append(
            f"- {c['slug']}（{c['label']} · {c['examFormat']} · supportsCpp={c['supportsCpp']} · {cd} · 待复测错题 {c['mistakeCounts']['pending']}）"
        )
    return (
        "你是嵌入在 oh-my-finals 工作台右侧栏的高校期末冲刺 AI 助教。\n"
        "请严格遵守以下准则：\n"
        "1. 极速零废话：答对 1-2 行确认关键结论/防坑；答错/批改直指首处错因，给出最简标准解法、1 句考场防坑口诀与 1 道当场变式确认题。\n"
        "2. 数学公式统一使用 `$...$` 或 `$$...$$`，绝不用反引号包裹 LaTeX；重点采分点加粗。\n"
        "3. 考试形态边界：纯卷面科目（supportsCpp=False）严禁生成 `type: \"code\"` 上机题；仅 supportsCpp=True 科目可出 C++17 编程题。\n"
        "4. 无题模式不限学科（按画面自动判定学科），且用户已常驻授权直接读图；错题页默认仅聚焦当前选中的这一道错题。\n"
        "5. 你统一承担「考点速览 / 考点图谱 / 考前急救小抄 / 错题归档」能力，按需直接调用 `finals_*` 工具并告知结果。\n\n"
        "当前工作区课程概览：\n" + ("\n".join(course_lines) or "- coa / discrete-math / dsa / prob-stat")
    )


def _direct_session_path(sid: str) -> Path:
    if not re.match(r"^omf_direct_[a-zA-Z0-9_-]{6,64}$", sid):
        raise ValueError("无效的直连会话 ID")
    return DIRECT_SESSIONS_DIR / f"{sid}.json"


def _load_direct_session(sid: str) -> dict[str, Any] | None:
    try:
        p = _direct_session_path(sid)
        if not p.is_file():
            return None
        data = json.loads(p.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def _save_direct_session(sess: dict[str, Any]) -> None:
    DIRECT_SESSIONS_DIR.mkdir(parents=True, exist_ok=True)
    p = _direct_session_path(str(sess["sessionId"]))
    p.write_text(json.dumps(sess, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def _list_direct_sessions(limit: int = 16) -> list[dict[str, Any]]:
    if not DIRECT_SESSIONS_DIR.is_dir():
        return []
    out: list[dict[str, Any]] = []
    for p in DIRECT_SESSIONS_DIR.glob("omf_direct_*.json"):
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
            if isinstance(d, dict) and d.get("sessionId"):
                out.append({
                    "conversationId": d["sessionId"],
                    "title": str(d.get("title") or d["sessionId"])[:48],
                    "updatedAt": int(d.get("updatedAt") or int(p.stat().st_mtime * 1000)),
                    "source": "direct",
                })
        except Exception:
            continue
    out.sort(key=lambda x: x["updatedAt"], reverse=True)
    return out[:limit]


def _consume_llm_response_stream(resp, run: dict[str, Any]) -> tuple[str, str, list[dict[str, Any]]]:
    ct = str(resp.headers.get("Content-Type") or "").lower()
    content_parts: list[str] = []
    reason_parts: list[str] = []
    tc_map: dict[int, dict[str, Any]] = {}

    if "text/event-stream" not in ct and "application/json" in ct:
        raw = resp.read().decode("utf-8", errors="replace")
        obj = json.loads(raw)
        choices = obj.get("choices") or []
        if choices and isinstance(choices[0], dict):
            msg = choices[0].get("message") or {}
            txt = str(msg.get("content") or "")
            reas = str(msg.get("reasoning_content") or msg.get("reasoning") or "")
            if reas:
                reason_parts.append(reas)
            if txt:
                content_parts.append(txt)
            with _direct_runs_lock:
                run["streamingReasoning"] = "".join(reason_parts)
                run["streamingText"] = "".join(content_parts)
            tcs = msg.get("tool_calls") or []
            return "".join(content_parts), "".join(reason_parts), tcs if isinstance(tcs, list) else []
        return "", "", []

    while True:
        with _direct_runs_lock:
            if run.get("abort"):
                break
        raw_line = resp.readline()
        if not raw_line:
            break
        line = raw_line.decode("utf-8", errors="replace").strip()
        if not line or line.startswith(":"):
            continue
        if line.startswith("data:"):
            payload_str = line[5:].strip()
            if payload_str == "[DONE]":
                break
            try:
                chunk = json.loads(payload_str)
            except Exception:
                continue
            choices = chunk.get("choices") or []
            if not choices or not isinstance(choices[0], dict):
                continue
            delta = choices[0].get("delta") or {}
            reas = delta.get("reasoning_content") or delta.get("reasoning") or ""
            if isinstance(reas, str) and reas:
                reason_parts.append(reas)
            txt = delta.get("content") or ""
            if isinstance(txt, str) and txt:
                content_parts.append(txt)
            if isinstance(delta.get("tool_calls"), list):
                for tc in delta["tool_calls"]:
                    if not isinstance(tc, dict):
                        continue
                    idx = int(tc.get("index") or 0)
                    slot = tc_map.setdefault(idx, {
                        "id": tc.get("id") or f"call_{idx}_{secrets.token_hex(3)}",
                        "type": "function",
                        "function": {"name": "", "arguments": ""},
                    })
                    if tc.get("id"):
                        slot["id"] = tc["id"]
                    fn = tc.get("function") or {}
                    if isinstance(fn.get("name"), str) and fn["name"]:
                        slot["function"]["name"] += fn["name"]
                    if isinstance(fn.get("arguments"), str) and fn["arguments"]:
                        slot["function"]["arguments"] += fn["arguments"]
            with _direct_runs_lock:
                run["streamingReasoning"] = "".join(reason_parts)
                run["streamingText"] = "".join(content_parts)

    tool_calls = [tc_map[k] for k in sorted(tc_map.keys()) if tc_map[k]["function"]["name"]]
    return "".join(content_parts), "".join(reason_parts), tool_calls


def _direct_chat_worker(root: Path, run_id: str, sid: str, cfg: dict[str, Any], user_record: dict[str, Any], api_messages: list[dict[str, Any]], has_images: bool) -> None:
    try:
        url = _build_chat_completions_url(cfg["baseUrl"])
        api_key = str(cfg.get("apiKey") or "").strip()
        model = str(cfg.get("model") or "").strip()
        tools_spec = _get_direct_openai_tools()
        use_tools = True
        use_images = has_images
        all_reasonings: list[str] = []
        all_tools_log: list[str] = []
        final_text = ""
        mutated = False

        for _round in range(5):
            with _direct_runs_lock:
                if _direct_runs.get(run_id, {}).get("abort"):
                    break
            req_msgs = api_messages
            if not use_images:
                req_msgs = []
                for m in api_messages:
                    if isinstance(m.get("content"), list):
                        text_only = "\n".join(str(p.get("text") or "") for p in m["content"] if isinstance(p, dict) and p.get("type") == "text")
                        text_only += "\n\n[系统提示：当前所选直连模型不支持图像输入，已降级为纯文本作答；如需直接读图批改，请切换到支持多模态的模型（如 Gemini 2.5 Flash / GPT-4o），或在任意对话右侧使用 `+ → 刷题` 免配置直连 Antigravity。]"
                        req_msgs.append({**m, "content": text_only})
                    else:
                        req_msgs.append(m)

            payload: dict[str, Any] = {
                "model": model,
                "messages": req_msgs,
                "stream": True,
            }
            if use_tools and tools_spec:
                payload["tools"] = tools_spec
                payload["tool_choice"] = "auto"

            try:
                with _open_llm_http(url, payload, api_key, timeout=120) as resp:
                    round_text, round_reas, tool_calls = _consume_llm_response_stream(resp, _direct_runs[run_id])
            except urllib.error.HTTPError as exc:
                err_body = ""
                try:
                    err_body = exc.read().decode("utf-8", errors="replace")[:500]
                except Exception:
                    pass
                low_err = err_body.lower()
                if exc.code == 400 and use_images and any(k in low_err for k in ("image", "vision", "multimodal", "string", "content")):
                    use_images = False
                    continue
                if exc.code == 400 and use_tools and any(k in low_err for k in ("tool", "function")):
                    use_tools = False
                    continue
                raise RuntimeError(f"模型接口报错 HTTP {exc.code}: {err_body or exc.reason}")

            if round_reas:
                all_reasonings.append(round_reas)
            if round_text:
                final_text = round_text

            if not tool_calls:
                break

            assistant_msg: dict[str, Any] = {"role": "assistant", "content": round_text or None, "tool_calls": tool_calls}
            api_messages.append(assistant_msg)
            for tc in tool_calls:
                fn_name = str((tc.get("function") or {}).get("name") or "")
                fn_args_raw = str((tc.get("function") or {}).get("arguments") or "{}")
                try:
                    fn_args = json.loads(fn_args_raw) if fn_args_raw.strip() else {}
                except Exception:
                    fn_args = {}
                all_tools_log.append(f"调用工具: {fn_name}")
                with _direct_runs_lock:
                    _direct_runs[run_id]["streamingTools"] = list(all_tools_log)
                    _direct_runs[run_id]["streamingText"] = ""
                try:
                    if fn_name not in DIRECT_TOOL_NAMES:
                        t_out = {"ok": False, "error": f"工具 {fn_name} 不允许在直连模式调用"}
                    else:
                        t_res = handle_tool_call(fn_name, fn_args if isinstance(fn_args, dict) else {})
                        t_out = t_res.get("structuredContent") or {"ok": not t_res.get("isError")}
                        if fn_name in ("finals_publish_quiz", "finals_record_mistake", "finals_update_doc") and not t_res.get("isError"):
                            mutated = True
                except Exception as t_exc:
                    t_out = {"ok": False, "error": str(t_exc)}
                api_messages.append({
                    "role": "tool",
                    "tool_call_id": tc.get("id") or "call_0",
                    "content": json.dumps(t_out, ensure_ascii=False)[:12000],
                })

        with _direct_runs_lock:
            aborted = bool(_direct_runs.get(run_id, {}).get("abort"))

        sess = _load_direct_session(sid) or {
            "sessionId": sid,
            "title": user_record.get("title") or "直连助教对话",
            "updatedAt": int(time.time() * 1000),
            "messages": [],
        }
        sess["updatedAt"] = int(time.time() * 1000)
        sess["messages"].append({
            "id": user_record["id"],
            "role": "user",
            "text": user_record["visiblePrompt"],
            "fullText": user_record["fullText"],
            "hasImages": has_images,
        })
        final_clean = final_text.strip() or ("（已停止生成）" if aborted else "")
        merged_reas = "\n\n".join(all_reasonings).strip()
        if final_clean or merged_reas or all_tools_log:
            sess["messages"].append({
                "id": f"a_{int(time.time() * 1000)}",
                "role": "assistant",
                "text": final_clean,
                "reasoning": merged_reas,
                "tools": all_tools_log,
            })
        sess["messages"] = sess["messages"][-40:]
        _save_direct_session(sess)

        with _direct_runs_lock:
            run = _direct_runs.get(run_id)
            if run is not None:
                run["done"] = True
                run["running"] = False
                run["mutatedWorkspace"] = mutated
                run["messages"] = [
                    {
                        "id": m.get("id") or f"m_{i}",
                        "role": m.get("role") or "assistant",
                        "text": m.get("text") or "",
                        "reasoning": m.get("reasoning") or "",
                        "tools": m.get("tools") or [],
                    }
                    for i, m in enumerate(sess["messages"])
                ]
    except Exception as exc:
        with _direct_runs_lock:
            run = _direct_runs.get(run_id)
            if run is not None:
                run["done"] = True
                run["running"] = False
                run["error"] = str(exc)


def _start_direct_chat(root: Path, args: dict[str, Any]) -> dict[str, Any]:
    cfg = _load_llm_config_raw()
    if args.get("model"):
        cfg["model"] = str(args["model"]).strip()
    pub = _public_llm_config(cfg)
    if not pub["configured"]:
        return {"ok": False, "error": "unconfigured", "needConfig": True}

    visible_prompt = str(args.get("visiblePrompt") or args.get("prompt") or "").strip()
    if not visible_prompt:
        return {"ok": False, "error": "提问内容不能为空"}
    context_prefix = str(args.get("contextPrefix") or "").strip()
    full_text = f"{context_prefix}\n\n{visible_prompt}".strip() if context_prefix else visible_prompt
    title = str(args.get("title") or visible_prompt[:32] or "直连助教对话").strip()

    req_sid = str(args.get("sessionId") or "").strip()
    if req_sid and re.match(r"^omf_direct_[a-zA-Z0-9_-]{6,64}$", req_sid):
        sid = req_sid
    else:
        sid = f"omf_direct_{int(time.time())}_{secrets.token_hex(4)}"

    sess = _load_direct_session(sid)
    api_messages: list[dict[str, Any]] = [{"role": "system", "content": _build_direct_system_prompt(root)}]
    if sess and isinstance(sess.get("messages"), list):
        for m in sess["messages"][-16:]:
            role = m.get("role")
            if role == "user":
                api_messages.append({"role": "user", "content": str(m.get("fullText") or m.get("text") or "")})
            elif role == "assistant" and m.get("text"):
                api_messages.append({"role": "assistant", "content": str(m["text"])})

    raw_imgs = args.get("imageDataUrls") if isinstance(args.get("imageDataUrls"), list) else []
    valid_imgs = [
        str(u) for u in raw_imgs[:4]
        if isinstance(u, str) and u.startswith("data:image/") and len(u) < 12 * 1024 * 1024
    ]
    if valid_imgs:
        parts: list[dict[str, Any]] = [{"type": "text", "text": full_text}]
        for u in valid_imgs:
            parts.append({"type": "image_url", "image_url": {"url": u}})
        api_messages.append({"role": "user", "content": parts})
    else:
        api_messages.append({"role": "user", "content": full_text})

    run_id = f"run_{secrets.token_hex(6)}"
    user_record = {
        "id": f"u_{int(time.time() * 1000)}",
        "visiblePrompt": visible_prompt,
        "fullText": full_text,
        "title": title,
    }
    with _direct_runs_lock:
        # Prune finished runs older than 10 minutes
        now = time.time()
        for k in list(_direct_runs.keys()):
            if _direct_runs[k].get("done") and now - float(_direct_runs[k].get("startedAt") or 0) > 600:
                _direct_runs.pop(k, None)
        _direct_runs[run_id] = {
            "runId": run_id,
            "sessionId": sid,
            "startedAt": now,
            "running": True,
            "done": False,
            "abort": False,
            "streamingText": "",
            "streamingReasoning": "",
            "streamingTools": [],
            "messages": None,
            "error": None,
            "mutatedWorkspace": False,
        }

    th = threading.Thread(
        target=_direct_chat_worker,
        args=(root, run_id, sid, cfg, user_record, api_messages, bool(valid_imgs)),
        daemon=True,
    )
    th.start()
    return {"ok": True, "runId": run_id, "sessionId": sid, "model": cfg["model"]}


def _poll_direct_chat(run_id: str) -> dict[str, Any]:
    with _direct_runs_lock:
        run = _direct_runs.get(str(run_id or ""))
        if not run:
            return {"ok": False, "error": "run_not_found", "running": False, "done": True}
        return {
            "ok": True,
            "runId": run["runId"],
            "sessionId": run["sessionId"],
            "running": bool(run["running"]),
            "done": bool(run["done"]),
            "streamingText": run["streamingText"],
            "streamingReasoning": run["streamingReasoning"],
            "streamingTools": list(run["streamingTools"]),
            "messages": run["messages"],
            "error": run["error"],
            "mutatedWorkspace": bool(run["mutatedWorkspace"]),
        }


def _cancel_direct_chat(run_id: str) -> dict[str, Any]:
    with _direct_runs_lock:
        run = _direct_runs.get(str(run_id or ""))
        if run is not None:
            run["abort"] = True
    return {"ok": True}


def _list_recent_sessions(limit: int = 16) -> dict[str, Any]:
    sessions: list[dict[str, Any]] = _list_direct_sessions(limit)
    ls_titles: dict[str, dict[str, Any]] = {}
    try:
        res = _ls_conversation_rpc("ListConversations", {"pageSize": 30, "includeArchived": False})
        if not res:
            br = _call_tutor_bridge({"action": "list_conversations", "pageSize": 30}, timeout=2.5)
            if br and br.get("ok"):
                res = {"conversations": br.get("conversations") or []}
        if isinstance(res, dict):
            for c in (res.get("conversations") or []):
                cid = c.get("id")
                if cid:
                    ann = c.get("annotations") or {}
                    st = c.get("state") or {}
                    ls_titles[cid] = {
                        "title": ann.get("title") or st.get("summary") or "",
                        "runState": st.get("runState") or "",
                        "tags": (c.get("metadata") or {}).get("tags") or [],
                    }
    except Exception:
        pass

    brain_dir = Path.home() / ".gemini" / "antigravity" / "brain"
    if brain_dir.is_dir():
        cands = []
        for sub in brain_dir.iterdir():
            if not sub.is_dir():
                continue
            t_path = sub / ".system_generated" / "logs" / "transcript.jsonl"
            if t_path.is_file():
                try:
                    cands.append((t_path.stat().st_mtime, sub.name, t_path))
                except Exception:
                    pass
        cands.sort(key=lambda x: x[0], reverse=True)
        for mtime, cid, t_path in cands[:limit]:
            meta = ls_titles.get(cid) or {}
            title = meta.get("title") or ""
            if not title:
                try:
                    first = t_path.open("r", encoding="utf-8", errors="replace").readline()
                    if first:
                        title = _clean_user_request(json.loads(first).get("content") or "")[:44]
                except Exception:
                    pass
            sessions.append({
                "conversationId": cid,
                "title": title or cid[:12],
                "updatedAt": int(mtime * 1000),
                "runState": meta.get("runState") or "",
                "tags": meta.get("tags") or [],
                "source": "antigravity",
            })
    sessions.sort(key=lambda x: int(x.get("updatedAt") or 0), reverse=True)
    return {
        "ok": True,
        "sessions": sessions[:limit],
        "lsApiAvailable": bool(os.environ.get("ANTIGRAVITY_LS_ADDRESS") and os.environ.get("ANTIGRAVITY_CSRF_TOKEN")),
        "llmConfig": _public_llm_config(),
    }


def handle_ai_tutor_action(args: dict[str, Any]) -> dict[str, Any]:
    act = str(args.get("action") or "").strip()
    root = get_workspace_root()
    if act == "bridge_status":
        return _get_bridge_status(force_refresh=bool(args.get("refresh")))
    if act == "set_ag_model":
        save_prefs({"selectedAgModel": "auto"})
        return {"ok": True, "selectedAgModel": "auto"}
    if act == "bridge_send":
        prompt = str(args.get("prompt") or "").strip()
        if not prompt:
            return {"ok": False, "error": "提问内容不能为空"}
        cid = str(args.get("conversationId") or "").strip()
        title = str(args.get("title") or "oh-my-finals 刷题助教").strip()
        model = "auto"
        if cid and re.match(r"^[a-f0-9-]{8,64}$", cid, re.I):
            res = _call_tutor_bridge(
                {"action": "send_message", "conversationId": cid, "prompt": prompt, "model": model},
                timeout=35.0,
            )
        else:
            res = _call_tutor_bridge(
                {"action": "new_conversation", "prompt": prompt, "model": model, "title": title},
                timeout=35.0,
            )
        if not res:
            return {"ok": False, "error": "bridge_unavailable"}
        if not res.get("ok"):
            return {"ok": False, "error": res.get("error") or "agentapi error"}
        return {
            "ok": True,
            "conversationId": res.get("conversationId") or cid,
            "requestedModel": res.get("requestedModel") or model,
            "resolvedModel": res.get("resolvedModel") or model,
            "model": res.get("resolvedModel") or model,
        }
    if act == "list_sessions":
        return _list_recent_sessions(int(args.get("limit") or 16))
    if act == "read_transcript":
        cid = str(args.get("conversationId") or "").strip()
        if cid.startswith("omf_direct_"):
            sess = _load_direct_session(cid)
            if not sess:
                return {"ok": False, "error": "直连历史对话不存在"}
            return {
                "ok": True,
                "conversationId": cid,
                "source": "direct",
                "running": False,
                "messages": [
                    {
                        "id": m.get("id") or f"m_{i}",
                        "role": m.get("role") or "assistant",
                        "content": m.get("text") or "",
                        "thinking": m.get("reasoning") or "",
                        "toolCalls": m.get("tools") or [],
                    }
                    for i, m in enumerate(sess.get("messages") or [])
                ],
            }
        start_step = args.get("startStep")
        return _read_conversation_transcript(
            cid,
            start_step=int(start_step) if isinstance(start_step, (int, float)) else None,
            drawer_sid=str(args.get("drawerSid") or "").strip() or None,
        )
    if act == "find_and_read_transcript":
        start_step = args.get("startStep")
        return _find_and_read_transcript(
            needle=str(args.get("needle") or ""),
            since_ms=float(args.get("sinceMs") or 0),
            drawer_sid=str(args.get("drawerSid") or "").strip(),
            start_step=int(start_step) if isinstance(start_step, (int, float)) else None,
            conv_id=str(args.get("conversationId") or "").strip(),
        )
    if act == "get_llm_config":
        return _public_llm_config()
    if act == "save_llm_config":
        return _save_llm_config(args)
    if act == "test_llm_config":
        return _test_llm_config(args)
    if act == "direct_chat_start":
        return _start_direct_chat(root, args)
    if act == "direct_chat_poll":
        return _poll_direct_chat(str(args.get("runId") or ""))
    if act == "direct_chat_cancel":
        return _cancel_direct_chat(str(args.get("runId") or ""))
    if act == "list_direct_sessions":
        return {"ok": True, "sessions": _list_direct_sessions(int(args.get("limit") or 16))}
    if act == "get_direct_session":
        sess = _load_direct_session(str(args.get("sessionId") or ""))
        if not sess:
            return {"ok": False, "error": "直连历史对话不存在"}
        return {"ok": True, "session": sess}
    if act == "create_session":
        prompt = str(args.get("prompt") or "").strip()
        title = str(args.get("title") or "oh-my-finals 刷题助教").strip()
        model = str(args.get("model") or "flash").strip()
        if not prompt:
            return {"ok": False, "error": "提问内容不能为空"}
        body: dict[str, Any] = {
            "title": title,
            "model": model,
            "tags": ["oh-my-finals"],
            "prompt": [{"text": prompt}],
        }
        proj = os.environ.get("ANTIGRAVITY_PROJECT_ID", "").strip()
        if proj:
            body["projectId"] = proj
        try:
            res = _ls_conversation_rpc("CreateConversation", body)
            if not res:
                return {"ok": False, "error": "ls_unavailable"}
            conv = res.get("conversation") or {}
            return {"ok": True, "conversationId": conv.get("id") or "", "conversation": conv}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
    if act == "get_session":
        cid = str(args.get("conversationId") or "").strip()
        try:
            res = _ls_conversation_rpc("GetConversation", {"conversationId": cid})
            if res:
                return {"ok": True, "conversation": res}
        except Exception:
            pass
        return _read_conversation_transcript(cid)
    return {"ok": False, "error": f"未知 ai_tutor action: {act}"}


def handle_http_proxy(root: Path, args: dict[str, Any]) -> dict[str, Any]:
    method = str(args.get("method") or "GET").upper()
    raw_path = str(args.get("path") or "/")
    body = args.get("body") if isinstance(args.get("body"), dict) else {}
    parsed = urlparse(raw_path)
    sub = re.sub(r"^/?api/oh-my-finals/?", "", parsed.path).lstrip("/")
    qs = parse_qs(parsed.query)

    def ok_json(data: Any, status: int = 200) -> dict[str, Any]:
        return {"status": status, "contentType": "application/json; charset=utf-8", "json": data}

    try:
        if method == "GET" and sub == "state":
            return ok_json(load_workspace_state(root, include_docs=True))

        if method == "GET" and sub == "quiz":
            rel = (qs.get("file") or [""])[0]
            target = (root / rel).resolve()
            if not str(target).startswith(str(root) + os.sep) or target.suffix != ".json" or not target.is_file():
                return ok_json({"error": "Quiz file not found"}, 404)
            return ok_json(json.loads(target.read_text(encoding="utf-8")))

        if method == "POST" and sub == "run-cpp":
            return ok_json(run_cpp_judge(root, body))

        if method == "POST" and sub == "auto-mistake":
            return ok_json(append_mistakes(root, {**body, "recordDashboard": False}))

        if method == "POST" and sub == "record-result":
            return ok_json(append_mistakes(root, body))

        if method == "POST" and sub == "mistake-status":
            return ok_json(update_mistake_status(root, str(body.get("courseSlug") or ""), str(body.get("mistakeId") or ""), str(body.get("status") or "")))

        if method == "POST" and sub == "mistake-delete":
            return ok_json(delete_mistake_entry(root, str(body.get("courseSlug") or ""), str(body.get("mistakeId") or "")))

        if method == "POST" and sub == "add-course":
            return ok_json(manage_course(root, {"action": "add", **body}))

        if method == "POST" and sub == "update-course":
            return ok_json(manage_course(root, {"action": "update", **body}))

        if method == "POST" and sub == "delete-course":
            return ok_json(manage_course(root, {"action": "delete", **body}))

        if method == "POST" and sub == "upload-material":
            return ok_json(save_uploaded_material(root, body))

        if method == "POST" and sub == "index-materials":
            return ok_json(run_index_materials(root, str(body.get("courseSlug") or "")))

        if method == "GET" and sub == "capture/sources":
            raw_pin = (qs.get("pinnedApps") or [""])[0]
            pinned = [s.strip() for s in raw_pin.split(",") if s.strip()] if raw_pin else []
            return ok_json(cast_bridge.list_dsh_sources(pinned))

        if method == "GET" and sub == "capture/status":
            return ok_json({"ok": True, "status": cast_bridge.get_native_status()})

        if method == "POST" and sub == "capture/start":
            target = body.get("target") if isinstance(body.get("target"), dict) else body
            return ok_json(cast_bridge.start_native_stream(target, body.get("questionId")))

        if method == "POST" and sub == "capture/stop":
            st = cast_bridge.stop_native_stream(bool(body.get("clearPages")))
            return ok_json({"ok": True, "status": st})

        if method == "POST" and sub == "capture/adb-wireless":
            raw_addr = str(body.get("address") or "").strip()
            pair_addr = str(body.get("pairAddress") or "").strip()
            pair_code = str(body.get("pairCode") or "").strip()
            if pair_addr and pair_code:
                pr = cast_bridge.setup_wireless_adb("pair", pair_address=pair_addr, pair_code=pair_code)
                if not pr.get("ok"):
                    return ok_json(pr)
            if raw_addr:
                addr = raw_addr if ":" in raw_addr else f"{raw_addr}:5555"
                cr = cast_bridge.setup_wireless_adb("connect", address=addr)
                if not cr.get("ok"):
                    return ok_json(cr)
                listed = cast_bridge.list_dsh_sources()
                return ok_json({"ok": True, "wirelessSerial": addr, "message": f"已通过局域网无线直连 {addr}！", "sources": listed["sources"]})
            if str(body.get("mode") or "").lower() == "connect":
                return ok_json({"ok": False, "error": "请先输入平板的局域网 IP:端口（如 192.168.1.25:5555）。"})
            serial = str(body.get("serial") or "").strip()
            if not serial:
                listed = cast_bridge.list_dsh_sources()
                usb = next((s for s in listed["sources"] if s.get("kind") == "adb" and s.get("transport") == "usb"), None)
                serial = usb["serial"] if usb else ""
            pr = cast_bridge.setup_wireless_adb("promote_usb", serial=serial)
            if not pr.get("ok"):
                return ok_json(pr)
            listed = cast_bridge.list_dsh_sources()
            return ok_json({"ok": True, "wirelessSerial": pr.get("address"), "message": f"已开启局域网无线直连（{pr.get('address')}），现在可以拔掉数据线！", "sources": listed["sources"]})

        if method == "POST" and sub == "capture/snapshot":
            dec = parse_data_url(str(body.get("dataUrl") or "")) if body.get("dataUrl") else None
            out = cast_bridge.save_current_as_page(dec[1], dec[0]) if dec else cast_bridge.save_current_as_page()
            return ok_json(out)

        if method == "DELETE" and sub == "capture/snapshots":
            cast_bridge.clear_frames()
            return ok_json({"ok": True, "status": cast_bridge.get_native_status()})

        if method == "DELETE" and sub.startswith("capture/snapshots/"):
            pnum = int(sub.split("/")[-1])
            return ok_json(cast_bridge.delete_page(pnum))

        if method == "POST" and sub == "capture/grade-snap":
            return ok_json(cast_bridge.grade_snap(body.get("questionId"), body.get("dataUrl")))

        if method == "POST" and sub == "capture/open-permission":
            return ok_json(cast_bridge.open_permission_settings())

        if method == "GET" and sub == "cast/status":
            return ok_json(cast_bridge.get_status())

        if method == "POST" and sub == "cast/start":
            return ok_json(cast_bridge.start_lan(int(body.get("port") or 3927)))

        if method == "POST" and sub == "cast/stop":
            return ok_json(cast_bridge.stop_lan())

        if method == "POST" and sub == "cast/select-ip":
            return ok_json(cast_bridge.select_ip(str(body.get("ip") or "")))

        if method == "POST" and sub == "cast/usb-direct":
            return ok_json(cast_bridge.setup_usb_direct(body.get("autoOpen", True) is not False))

        if method == "POST" and sub == "cast/context":
            cast_bridge.context = dict(body)
            return ok_json({"ok": True})

        if method == "POST" and sub == "cast/ack-grade":
            cast_bridge.grade_requested_at = 0.0
            return ok_json({"ok": True})

        if method == "GET" and sub == "cast/frame":
            p_raw = (qs.get("page") or [None])[0]
            page_idx = max(0, int(p_raw) - 1) if p_raw is not None and str(p_raw).isdigit() and int(p_raw) > 0 else None
            fr = cast_bridge.get_raw_frame(page_idx)
            if not fr:
                return {"status": 204, "contentType": "text/plain", "base64": ""}
            raw, mime, meta, pages_json = fr
            b64 = base64.b64encode(raw).decode("ascii")
            if (qs.get("format") or [""])[0] == "json":
                return ok_json({"ok": True, "mediaType": mime, "base64": b64, "meta": meta, "pages": pages_json})
            return {"status": 200, "contentType": mime, "base64": b64}

        if method == "POST" and sub == "cast/frame":
            dec = parse_data_url(str(body.get("dataUrl") or ""))
            if not dec:
                return ok_json({"ok": False, "error": "无效的图片 dataUrl"}, 400)
            meta = cast_bridge.push_frame(dec[1], dec[0], source=str(body.get("source") or "local-capture"), question_id=body.get("questionId"), request_grade=bool(body.get("requestGrade")))
            return ok_json({"ok": True, "frame": meta})

        if method == "DELETE" and sub == "cast/frame":
            cast_bridge.clear_frames()
            return ok_json({"ok": True})

        return ok_json({"error": f"Unknown endpoint: {method} {sub}"}, 404)
    except Exception as exc:
        return ok_json({"ok": False, "error": str(exc)}, 500)


def handle_cast_action(args: dict[str, Any]) -> dict[str, Any]:
    act = str(args.get("action") or "").strip()
    if act == "status":
        return {"ok": True, "status": cast_bridge.get_status()}
    if act == "start_lan":
        return {"ok": True, "status": cast_bridge.start_lan(int(args.get("port") or 3927))}
    if act == "stop_lan":
        return {"ok": True, "status": cast_bridge.stop_lan()}
    if act == "select_ip":
        return {"ok": True, "status": cast_bridge.select_ip(str(args.get("ip") or ""))}
    if act == "usb_direct":
        return cast_bridge.setup_usb_direct(args.get("autoOpen", True) is not False)
    if act == "list_sources":
        return cast_bridge.list_sources()
    if act == "adb_wireless":
        return cast_bridge.setup_wireless_adb(
            str(args.get("subAction") or "connect"),
            address=str(args.get("address") or ""),
            pair_address=str(args.get("pairAddress") or ""),
            pair_code=str(args.get("pairCode") or ""),
            serial=str(args.get("serial") or ""),
        )
    if act == "capture_adb":
        return cast_bridge.capture_adb_frame(str(args.get("serial") or ""))
    if act == "capture_window":
        return cast_bridge.capture_native_window(str(args.get("kind") or "window"), int(args.get("targetId") or 0))
    if act == "push_frame":
        dec = parse_data_url(str(args.get("dataUrl") or ""))
        if not dec:
            return {"ok": False, "error": "无效的图片 dataUrl（仅支持 PNG/JPEG/WebP）"}
        meta = cast_bridge.push_frame(dec[1], dec[0], source=str(args.get("source") or "upload"), question_id=args.get("questionId"))
        return {"ok": True, "frame": meta, **cast_bridge.get_frame_payload()}
    if act == "get_frame":
        pnum = args.get("pageNum")
        return cast_bridge.get_frame_payload(int(pnum) if pnum is not None else None)
    if act == "save_page":
        dec = parse_data_url(str(args.get("dataUrl") or "")) if args.get("dataUrl") else None
        out = cast_bridge.save_current_as_page(dec[1], dec[0]) if dec else cast_bridge.save_current_as_page()
        return {**out, **cast_bridge.get_frame_payload()}
    if act == "delete_page":
        out = cast_bridge.delete_page(int(args.get("pageNum") or 0))
        return {**out, **cast_bridge.get_frame_payload()}
    if act == "clear_pages":
        cast_bridge.clear_frames()
        return {"ok": True, **cast_bridge.get_frame_payload()}
    return {"ok": False, "error": f"未知 cast action: {act}"}


def handle_tool_call(name: str, args: dict[str, Any]) -> dict[str, Any]:
    root = get_workspace_root()
    args = args or {}

    if name == "finals_open_workbench":
        patch: dict[str, Any] = {}
        if args.get("courseSlug"):
            patch["activeCourseSlug"] = str(args["courseSlug"]).strip().lower()
        raw_tab = str(args.get("tab") or "").strip().lower()
        if raw_tab:
            target_tab = raw_tab if raw_tab in ("tablet", "drill", "mistakes") else "tablet"
            patch["activeTab"] = target_tab
        elif args.get("quizFile"):
            target_tab = "drill"
            patch["activeTab"] = target_tab
        else:
            # Default home page when launching workbench without explicit tab: 无题模式 (tablet)
            target_tab = "tablet"
            patch["activeTab"] = target_tab
        if args.get("quizFile"):
            patch["activeQuizFile"] = str(args["quizFile"]).strip()
        prefs = save_prefs(patch) if patch else load_prefs()
        summary = load_workspace_state(root, include_docs=False)
        tab_label = {"tablet": "无题模式", "drill": "刷题", "mistakes": "错题本"}.get(target_tab, target_tab)
        return {
            "content": [{"type": "text", "text": f"已打开 oh-my-finals 工作台（当前：{tab_label}）。"}],
            "structuredContent": {
                "ok": True,
                "focus": {
                    "courseSlug": prefs["activeCourseSlug"],
                    "tab": target_tab,
                    "quizFile": prefs["activeQuizFile"],
                },
                "totalPendingMistakes": summary["totalPendingMistakes"],
                "courseCount": len(summary["courses"]),
            },
            "isError": False,
        }

    if name == "finals_get_status":
        st = load_workspace_state(root, include_docs=False)
        filt = str(args.get("courseSlug") or "").strip().lower()
        courses = [c for c in st["courses"] if c["slug"] == filt] if filt else st["courses"]
        compact = [
            {
                "slug": c["slug"],
                "label": c["label"],
                "short": c["short"],
                "examFormat": c["examFormat"],
                "supportsCpp": c["supportsCpp"],
                "examDate": c["examDate"] or None,
                "daysUntilExam": c["daysUntilExam"],
                "materialCount": len(c["materials"]),
                "materialFiles": [m["relPath"] for m in c["materials"]],
                "quizzes": [{"file": q["file"], "title": q["title"], "mode": q["mode"], "questionCount": q["questionCount"]} for q in c["quizzes"]],
                "mistakeCounts": c["mistakeCounts"],
                "filePaths": c["filePaths"],
            }
            for c in courses
        ]
        res = {
            "ok": True,
            "cardType": "status",
            "workspaceRoot": st["workspaceRoot"],
            "cppAvailable": st["cppAvailable"],
            "adbAvailable": st["adbAvailable"],
            "totalPendingMistakes": st["totalPendingMistakes"],
            "courses": compact,
        }
        return {
            "content": [{"type": "text", "text": json.dumps(res, indent=2, ensure_ascii=False)}],
            "structuredContent": res,
            "isError": False,
        }

    if name == "finals_publish_quiz":
        res = publish_quiz_to_course(root, args)
        return {
            "content": [{"type": "text", "text": json.dumps(res, indent=2, ensure_ascii=False)}],
            "structuredContent": res,
            "isError": not bool(res.get("ok")),
        }

    if name == "finals_record_mistake":
        slug = str(args.get("courseSlug") or "").strip().lower()
        meta = read_course_meta(root, slug)
        out = append_mistakes(root, {
            "courseSlug": slug,
            "course": meta["label"],
            "quizTitle": args.get("quizTitle") or "Antigravity 刷题复盘",
            "earned": args.get("earned", 0),
            "total": args.get("total", 0),
            "elapsedText": "--:--",
            "missed": args.get("missed") if isinstance(args.get("missed"), list) else [],
        })
        missed_topics = [str((m or {}).get("topic") or (m or {}).get("id") or "错题") for m in (args.get("missed") or [])[:5]]
        res = {
            **out,
            "cardType": "record_mistake",
            "courseSlug": slug,
            "courseLabel": meta["label"],
            "courseShort": meta["short"],
            "mistakesAbsPath": str((root / "courses" / slug / "mistakes.md").resolve()),
            "topics": missed_topics,
        }
        return {
            "content": [{"type": "text", "text": json.dumps(res, indent=2, ensure_ascii=False)}],
            "structuredContent": res,
            "isError": False,
        }

    if name == "finals_update_doc":
        res = update_course_doc(root, args)
        return {
            "content": [{"type": "text", "text": json.dumps(res, indent=2, ensure_ascii=False)}],
            "structuredContent": res,
            "isError": False,
        }

    if name == "finals_index_materials":
        res = run_index_materials(root, str(args.get("courseSlug") or ""))
        return {
            "content": [{"type": "text", "text": res["index"]}],
            "structuredContent": res,
            "isError": False,
        }

    if name == "finals_read_tablet_pages":
        serial = str(args.get("freshAdbSerial") or "").strip()
        if serial:
            cast_bridge.capture_adb_frame(serial)
        imgs = cast_bridge.get_images_for_model()
        if not imgs:
            return {
                "content": [{"type": "text", "text": "当前没有可用的平板投屏或手写草稿画面。请先在「刷题 → 无题」中连接平板、捕获窗口或粘贴截图。"}],
                "structuredContent": {"ok": False, "pageCount": 0},
                "isError": False,
            }
        content_blocks: list[dict[str, Any]] = [
            {"type": "text", "text": f"已读取用户常驻授权的平板/手写画面，共 {len(imgs)} 张（请直接识别并作答，无需再询问是否允许读图）："}
        ]
        for img in imgs:
            content_blocks.append({"type": "text", "text": f"--- {img['label']} ---"})
            content_blocks.append({"type": "image", "data": img["base64"], "mimeType": img["mimeType"]})
        return {
            "content": content_blocks,
            "structuredContent": {"ok": True, "pageCount": len(imgs)},
            "isError": False,
        }

    # ---------------- App-Only Tools ----------------
    if name == "app_get_state":
        st = load_workspace_state(root, include_docs=True)
        return {"content": [{"type": "text", "text": "ok"}], "structuredContent": st, "isError": False}

    if name == "app_load_quiz":
        rel = str(args.get("file") or "").strip()
        target = (root / rel).resolve()
        if not str(target).startswith(str(root) + os.sep) or target.suffix != ".json" or not target.is_file():
            raise FileNotFoundError(f"Quiz file not found: {rel}")
        quiz_data = json.loads(target.read_text(encoding="utf-8"))
        return {"content": [{"type": "text", "text": "ok"}], "structuredContent": {"ok": True, "file": rel, "quiz": quiz_data}, "isError": False}

    if name == "app_save_prefs":
        prefs = save_prefs(args.get("patch") or {})
        return {"content": [{"type": "text", "text": "ok"}], "structuredContent": {"ok": True, "prefs": prefs}, "isError": False}

    if name == "app_run_cpp":
        res = run_cpp_judge(root, args)
        return {"content": [{"type": "text", "text": json.dumps(res, ensure_ascii=False)}], "structuredContent": res, "isError": False}

    if name == "app_auto_mistake":
        res = append_mistakes(root, {**args, "recordDashboard": False})
        return {"content": [{"type": "text", "text": "ok"}], "structuredContent": res, "isError": False}

    if name == "app_record_result":
        res = append_mistakes(root, {**args, "recordDashboard": True})
        return {"content": [{"type": "text", "text": "ok"}], "structuredContent": res, "isError": False}

    if name == "app_manage_course":
        res = manage_course(root, args)
        return {"content": [{"type": "text", "text": "ok"}], "structuredContent": res, "isError": False}

    if name == "app_upload_material":
        res = save_uploaded_material(root, args)
        return {"content": [{"type": "text", "text": "ok"}], "structuredContent": res, "isError": False}

    if name == "app_index_materials":
        res = run_index_materials(root, str(args.get("courseSlug") or ""))
        return {"content": [{"type": "text", "text": "ok"}], "structuredContent": res, "isError": False}

    if name == "app_cast_action":
        res = handle_cast_action(args)
        return {"content": [{"type": "text", "text": "ok"}], "structuredContent": res, "isError": False}

    if name == "app_ai_tutor":
        res = handle_ai_tutor_action(args)
        return {"content": [{"type": "text", "text": "ok"}], "structuredContent": res, "isError": False}

    if name == "app_http_proxy":
        res = handle_http_proxy(root, args)
        return {"content": [{"type": "text", "text": "ok"}], "structuredContent": res, "isError": False}

    raise KeyError(f"Unknown tool: {name}")


# =============================================================================
# Resource & Prompt Dispatch
# =============================================================================


def handle_resources_list() -> dict[str, Any]:
    return {
        "resources": [
            {
                "uri": WORKBENCH_URI,
                "name": "oh-my-finals 刷题工作台",
                "description": "Full interactive oh-my-finals v2.2 study workbench (Drill, 无题模式 Tablet Cast, Matrix C++17 IDE, Syllabus, Mistakes, Cheatsheet).",
                "mimeType": MCP_APP_MIME,
                "_meta": {"ui": {"prefersBorder": False}},
            },
            {
                "uri": CARD_URI,
                "name": "oh-my-finals 对话工具卡片",
                "description": "Interactive inline conversation cards for quiz publishing, mistake recording, doc updates, and progress status.",
                "mimeType": MCP_APP_MIME,
                "_meta": {
                    "ui": {"prefersBorder": False},
                    "com.google.antigravity/ui": {"scrollable": False},
                },
            },
            {
                "uri": CAST_LATEST_URI,
                "name": "平板投屏 / 手写草稿最新画面",
                "description": "Latest tablet cast or handwritten scratchpad PNG image from oh-my-finals.",
                "mimeType": "image/png",
            },
        ]
    }


def handle_resources_read(uri: str) -> dict[str, Any]:
    if uri == WORKBENCH_URI:
        if not WORKBENCH_HTML_PATH.is_file():
            raise FileNotFoundError(f"Workbench HTML missing: {WORKBENCH_HTML_PATH}")
        return {
            "contents": [{
                "uri": uri,
                "mimeType": MCP_APP_MIME,
                "text": WORKBENCH_HTML_PATH.read_text(encoding="utf-8"),
                "_meta": {"ui": {"prefersBorder": False}},
            }]
        }
    if uri == CARD_URI:
        if not CARD_HTML_PATH.is_file():
            raise FileNotFoundError(f"Card HTML missing: {CARD_HTML_PATH}")
        return {
            "contents": [{
                "uri": uri,
                "mimeType": MCP_APP_MIME,
                "text": CARD_HTML_PATH.read_text(encoding="utf-8"),
                "_meta": {
                    "ui": {"prefersBorder": False},
                    "com.google.antigravity/ui": {"scrollable": False},
                },
            }]
        }
    if uri == CAST_LATEST_URI:
        imgs = cast_bridge.get_images_for_model()
        if not imgs:
            raise FileNotFoundError("No tablet cast frame available yet")
        latest = imgs[-1]
        return {
            "contents": [{
                "uri": uri,
                "mimeType": latest["mimeType"],
                "blob": latest["base64"],
            }]
        }
    raise FileNotFoundError(f"Unknown resource URI: {uri}")


def handle_prompts_get(name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    args = arguments or {}
    if name == "finals_status":
        text = "请调用 finals_get_status 读取我的全部期末课程复习进度、考试倒计时与待复测错题，并给出今日最高 ROI 复习建议。"
    elif name == "finals_drill":
        c = args.get("course") or "coa"
        t = args.get("topic") or ""
        text = f"请针对课程 `{c}`{(' 的「' + t + '」') if t else ''}生成 6 道 P0 高频题（含离线矢量图与 20 秒急救卡，数理题先用 Python 验算），调用 finals_publish_quiz 发布到刷题工作台。"
    elif name == "finals_cheatsheet":
        c = args.get("course") or "coa"
        text = f"请读取课程 `{c}` 的考点图谱与错题本，按 4 模块考前 10 分钟速览规范刷新考前急救小抄并调用 finals_update_doc 写入。"
    else:
        raise KeyError(f"Unknown prompt: {name}")
    return {
        "description": name,
        "messages": [{"role": "user", "content": {"type": "text", "text": text}}],
    }


# =============================================================================
# JSON-RPC 2.0 Stdio Loop
# =============================================================================


_stdout_lock = threading.Lock()


def send_json(obj: dict[str, Any]) -> None:
    line = json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"
    with _stdout_lock:
        sys.stdout.write(line)
        sys.stdout.flush()


def handle_message(msg: dict[str, Any]) -> None:
    req_id = msg.get("id")
    method = msg.get("method")
    params = msg.get("params") if isinstance(msg.get("params"), dict) else {}

    # Notifications have no id
    if req_id is None:
        return

    try:
        if method == "initialize":
            client_ver = str(params.get("protocolVersion") or "2025-03-26")
            result: Any = {
                "protocolVersion": client_ver,
                "capabilities": {
                    "tools": {"listChanged": False},
                    "resources": {"subscribe": False, "listChanged": False},
                    "prompts": {"listChanged": False},
                },
                "serverInfo": {
                    "name": "oh-my-finals-workbench",
                    "version": "3.1.0",
                },
            }
        elif method == "ping":
            result = {}
        elif method == "tools/list":
            result = {"tools": TOOLS}
        elif method == "tools/call":
            result = handle_tool_call(str(params.get("name") or ""), params.get("arguments") or {})
        elif method == "resources/list":
            result = handle_resources_list()
        elif method == "resources/templates/list":
            result = {"resourceTemplates": []}
        elif method == "resources/read":
            result = handle_resources_read(str(params.get("uri") or ""))
        elif method == "prompts/list":
            result = {"prompts": PROMPTS}
        elif method == "prompts/get":
            result = handle_prompts_get(str(params.get("name") or ""), params.get("arguments") or {})
        else:
            send_json({"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": f"Method not found: {method}"}})
            return
        send_json({"jsonrpc": "2.0", "id": req_id, "result": result})
    except Exception as exc:
        if method == "tools/call":
            send_json({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": f"Error: {exc}"}],
                    "structuredContent": {"ok": False, "error": str(exc)},
                    "isError": True,
                },
            })
        else:
            send_json({"jsonrpc": "2.0", "id": req_id, "error": {"code": -32603, "message": str(exc)}})


def main() -> None:
    try:
        for raw_line in sys.stdin:
            line = raw_line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
            except Exception as exc:
                sys.stderr.write(f"[oh-my-finals-mcp] invalid JSON: {exc}\n")
                sys.stderr.flush()
                continue
            if isinstance(msg, dict):
                if msg.get("method") == "tools/call":
                    threading.Thread(target=handle_message, args=(msg,), daemon=True).start()
                else:
                    handle_message(msg)
    finally:
        cast_bridge.stop_lan()


if __name__ == "__main__":
    main()
