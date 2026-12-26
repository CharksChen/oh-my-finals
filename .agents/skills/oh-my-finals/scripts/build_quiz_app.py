#!/usr/bin/env python3
"""Compile a structured oh-my-finals quiz JSON file into a 100% offline single-file HTML quiz app.

Automatically inlines vendored KaTeX (JS + CSS + base64 .woff2 fonts) so LaTeX formulas
render instantaneously offline on file:// without any CDN dependency.
"""

import base64
import json
import re
import sys
from pathlib import Path

DATA_PLACEHOLDER = "/*__QUIZ_DATA_JSON__*/null"
KATEX_CSS_PLACEHOLDER = "/*__KATEX_CSS__*/"
KATEX_JS_PLACEHOLDER = "/*__KATEX_JS__*/"

VALID_MODES = {"drill", "quiz", "mock"}
VALID_TYPES = {"single", "multi", "fill", "step", "code"}
VALID_DIAGRAM_KINDS = {"bitfield", "pipeline", "array-match", "tree", "graph", "plot", "svg"}


def build_offline_katex(vendor_dir: Path) -> tuple[str, str]:
    css_path = vendor_dir / "katex.min.css"
    js_path = vendor_dir / "katex.min.js"
    fonts_dir = vendor_dir / "fonts"
    if not css_path.exists() or not js_path.exists():
        raise FileNotFoundError(f"Offline KaTeX assets missing in {vendor_dir}")

    css = css_path.read_text(encoding="utf-8")

    def replace_src(match: re.Match) -> str:
        block = match.group(0)
        m = re.search(r"url\(fonts/([^)]+\.woff2)\)", block)
        if not m:
            return block
        font_file = fonts_dir / m.group(1)
        if not font_file.exists():
            return block
        b64 = base64.b64encode(font_file.read_bytes()).decode("ascii")
        return f'src:url("data:font/woff2;base64,{b64}") format("woff2")'

    css = re.sub(r"src:url\(fonts/[^;]+", replace_src, css)
    js = js_path.read_text(encoding="utf-8").replace("</script>", "<\\/script>")
    return css, js


def validate_diagram(d: object, prefix: str, errors: list[str]) -> None:
    if isinstance(d, str):
        return
    if not isinstance(d, dict):
        errors.append(f"{prefix} must be an object or SVG string.")
        return
    kind = d.get("kind")
    if kind not in VALID_DIAGRAM_KINDS:
        errors.append(f"{prefix} invalid diagram kind '{kind}', expected one of {sorted(VALID_DIAGRAM_KINDS)}")


def validate_diagrams_on(obj: dict, prefix: str, errors: list[str]) -> int:
    count = 0
    if obj.get("diagram") is not None:
        validate_diagram(obj["diagram"], f"{prefix}.diagram", errors)
        count += 1
    if isinstance(obj.get("diagrams"), list):
        for di, dg in enumerate(obj["diagrams"]):
            validate_diagram(dg, f"{prefix}.diagrams[{di}]", errors)
            count += 1
    return count


def validate_quiz(data: dict) -> tuple[list[str], list[str], int]:
    errors: list[str] = []
    warnings: list[str] = []
    diag_count = 0

    if not isinstance(data, dict):
        return ["Root JSON must be an object."], warnings, 0

    for field in ("id", "title", "questions"):
        if field not in data:
            errors.append(f"Missing required top-level field: '{field}'")

    mode = data.get("mode", "drill")
    if mode not in VALID_MODES:
        errors.append(f"Invalid mode '{mode}', expected one of {sorted(VALID_MODES)}")

    if isinstance(data.get("cheatsheet"), list):
        for ci, c in enumerate(data["cheatsheet"]):
            if isinstance(c, dict):
                diag_count += validate_diagrams_on(c, f"cheatsheet[{ci}]", errors)

    questions = data.get("questions")
    if not isinstance(questions, list) or len(questions) == 0:
        errors.append("'questions' must be a non-empty list.")
        return errors, warnings, diag_count

    seen_ids = set()
    for idx, q in enumerate(questions):
        prefix = f"questions[{idx}]"
        if not isinstance(q, dict):
            errors.append(f"{prefix} must be an object.")
            continue
        qid = q.get("id")
        if not qid:
            errors.append(f"{prefix} missing 'id'.")
        elif qid in seen_ids:
            errors.append(f"Duplicate question id: '{qid}'")
        else:
            seen_ids.add(qid)

        qtype = q.get("type")
        if qtype not in VALID_TYPES:
            errors.append(f"{prefix} ({qid}) invalid type '{qtype}', expected one of {sorted(VALID_TYPES)}")
            continue

        if not q.get("prompt"):
            errors.append(f"{prefix} ({qid}) missing 'prompt'.")

        diag_count += validate_diagrams_on(q, f"{prefix} ({qid})", errors)
        em = q.get("emergency")
        if isinstance(em, dict):
            diag_count += validate_diagrams_on(em, f"{prefix} ({qid}).emergency", errors)
            twin = em.get("twin")
            if isinstance(twin, dict):
                diag_count += validate_diagrams_on(twin, f"{prefix} ({qid}).emergency.twin", errors)

        if qtype in ("single", "multi"):
            opts = q.get("options")
            if not isinstance(opts, list) or len(opts) < 2:
                errors.append(f"{prefix} ({qid}) requires 'options' list with >= 2 items.")
            else:
                ans = q.get("answer")
                if qtype == "single":
                    if not isinstance(ans, int) or not (0 <= ans < len(opts)):
                        errors.append(f"{prefix} ({qid}) 'answer' must be 0-based index in 0..{len(opts)-1}.")
                else:
                    if not isinstance(ans, list) or not ans or any(
                        not isinstance(i, int) or not (0 <= i < len(opts)) for i in ans
                    ):
                        errors.append(f"{prefix} ({qid}) 'answer' must be non-empty list of valid option indices.")
        elif qtype == "fill":
            if "answer" not in q or q["answer"] is None:
                errors.append(f"{prefix} ({qid}) fill question missing 'answer'.")
        elif qtype == "step":
            rubric = q.get("rubric")
            if not isinstance(rubric, list) or len(rubric) == 0:
                errors.append(f"{prefix} ({qid}) step question requires non-empty 'rubric' list.")
            else:
                rsum = 0
                for ridx, r in enumerate(rubric):
                    if not isinstance(r, dict) or not r.get("step") or "points" not in r:
                        errors.append(f"{prefix} ({qid}) rubric[{ridx}] must have 'step' and 'points'.")
                    else:
                        rsum += int(r.get("points") or 0)
                qpts = int(q.get("points") or 0)
                if qpts > 0 and rsum != qpts:
                    warnings.append(f"{prefix} ({qid}) rubric sum ({rsum}) != question points ({qpts})")

    return errors, warnings, diag_count


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: build_quiz_app.py <input.json> <output.html>", file=sys.stderr)
        return 2

    input_path = Path(sys.argv[1]).expanduser().resolve()
    output_path = Path(sys.argv[2]).expanduser().resolve()
    skill_root = Path(__file__).resolve().parent.parent
    template_path = skill_root / "templates" / "quiz_app.html"
    vendor_katex = skill_root / "vendor" / "katex"

    if not input_path.exists():
        print(f"ERROR: Input JSON not found: {input_path}", file=sys.stderr)
        return 1
    if not template_path.exists():
        print(f"ERROR: Template HTML not found: {template_path}", file=sys.stderr)
        return 1

    try:
        data = json.loads(input_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        print(f"ERROR: Invalid JSON in {input_path}: {exc}", file=sys.stderr)
        return 1

    errors, warnings, diag_count = validate_quiz(data)
    if errors:
        print("ERROR: Quiz JSON validation failed:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    for w in warnings:
        print(f"WARN: {w}", file=sys.stderr)

    template = template_path.read_text(encoding="utf-8")
    for ph in (DATA_PLACEHOLDER, KATEX_CSS_PLACEHOLDER, KATEX_JS_PLACEHOLDER):
        if ph not in template:
            print(f"ERROR: Placeholder '{ph}' not found in template.", file=sys.stderr)
            return 1

    katex_css, katex_js = build_offline_katex(vendor_katex)
    safe_json = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")

    html = (
        template
        .replace(KATEX_CSS_PLACEHOLDER, katex_css, 1)
        .replace(KATEX_JS_PLACEHOLDER, katex_js, 1)
        .replace(DATA_PLACEHOLDER, safe_json, 1)
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(html, encoding="utf-8")

    total_pts = sum(int(q.get("points", 0) or 0) for q in data["questions"])
    size_kb = output_path.stat().st_size / 1024
    print(f"OK: Generated {output_path} ({size_kb:.0f} KB, 100% offline KaTeX)")
    print(f"    Mode={data.get('mode', 'drill')} | Questions={len(data['questions'])} | Diagrams={diag_count} | TotalPoints={total_pts}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
