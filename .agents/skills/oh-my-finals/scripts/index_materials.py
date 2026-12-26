#!/usr/bin/env python3
"""Lightweight zero-dependency course material indexer for oh-my-finals.

Scans a course materials directory and outputs a compact page/slide outline so the agent
can build syllabus.md quickly without blowing up context.
- PPTX / DOCX: Python stdlib zipfile + XML (zero dependencies)
- PDF: macOS native PDFKit via osascript (JXA) for bookmarks + page text, with pypdf /
  PyMuPDF / pdftotext support on Linux/Windows
- DOC / RTF: macOS native textutil when available
- MD / TXT / TEX / CSV: direct heading/line indexing
"""

import json
import re
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

IGNORE_NAMES = {".gitkeep", ".ds_store", "thumbs.db"}
PRIORITY_PATTERNS = [
    (
        "T1 真题/重点/作业",
        re.compile(r"(真题|试卷|考题|模考|往年|重点|提纲|大纲|作业|(?:^|[\W_])(exam|final|midterm|hw\d*|homework|past|syllabus|review)(?=$|[\W_]))", re.I),
    ),
    (
        "T2 课件/讲义",
        re.compile(r"(课件|讲义|第\s*\d+\s*章|(?:^|[\W_])(ppt|ch\d+|chap\d*|chapter\d*|lec\d*|lecture\d*|slides?)(?=$|[\W_]))", re.I),
    ),
]

MACOS_PDFKIT_JXA = r"""
ObjC.import("Foundation");
ObjC.import("PDFKit");
function run(argv) {
  var path = argv[0];
  var maxPages = parseInt(argv[1] || "60", 10);
  var url = $.NSURL.fileURLWithPath(path);
  var doc = $.PDFDocument.alloc.initWithURL(url);
  if (!doc || doc.isNil()) {
    return JSON.stringify({ error: "Cannot open PDF" });
  }
  var total = Number(doc.pageCount);
  var outline = [];
  function walkOutline(node, depth) {
    if (!node || node.isNil() || outline.length >= 60) return;
    var cnt = Number(node.numberOfChildren);
    for (var i = 0; i < cnt && outline.length < 60; i++) {
      var child = node.childAtIndex(i);
      var lbl = child.label ? ObjC.unwrap(child.label) : "";
      var dest = child.destination;
      var pageNum = null;
      if (dest && !dest.isNil() && dest.page && !dest.page.isNil()) {
        pageNum = Number(doc.indexForPage(dest.page)) + 1;
      }
      if (lbl) outline.push({ depth: depth, label: String(lbl), page: pageNum });
      if (depth < 2) walkOutline(child, depth + 1);
    }
  }
  var root = doc.outlineRoot;
  if (root && !root.isNil()) walkOutline(root, 0);

  var pages = [];
  var limit = Math.min(total, maxPages);
  for (var p = 0; p < limit; p++) {
    var pg = doc.pageAtIndex(p);
    var txt = pg && pg.string ? ObjC.unwrap(pg.string) : "";
    if (txt) {
      var clean = String(txt).replace(/\s+/g, " ").trim();
      if (clean.length > 130) clean = clean.slice(0, 130) + "...";
      if (clean) pages.push({ page: p + 1, text: clean });
    }
  }
  return JSON.stringify({ total: total, outline: outline, pages: pages });
}
"""


def classify_tier(name: str) -> str:
    for label, pat in PRIORITY_PATTERNS:
        if pat.search(name):
            return label
    return "T3 教材/参考"


def clean_snippet(text: str, limit: int = 120) -> str:
    s = re.sub(r"\s+", " ", text).strip()
    return s[:limit] + ("..." if len(s) > limit else "")


def index_pptx(path: Path) -> list[str]:
    lines: list[str] = []
    with zipfile.ZipFile(path) as zf:
        slide_files = sorted(
            (n for n in zf.namelist() if re.match(r"ppt/slides/slide\d+\.xml$", n)),
            key=lambda n: int(re.search(r"slide(\d+)\.xml$", n).group(1)),
        )
        lines.append(f"- 页数：{len(slide_files)} 页（PPTX）")
        for sf in slide_files:
            num = int(re.search(r"slide(\d+)\.xml$", sf).group(1))
            root = ET.fromstring(zf.read(sf))
            texts = [el.text.strip() for el in root.iter() if el.tag.endswith("}t") and el.text and el.text.strip()]
            if texts:
                lines.append(f"  - P{num}: {clean_snippet(' | '.join(texts[:6]), 130)}")
    return lines


def index_docx(path: Path) -> list[str]:
    lines: list[str] = []
    with zipfile.ZipFile(path) as zf:
        if "word/document.xml" not in zf.namelist():
            return ["- 无法解析 word/document.xml"]
        root = ET.fromstring(zf.read("word/document.xml"))
        paras: list[str] = []
        for p in root.iter():
            if p.tag.endswith("}p"):
                txt = "".join(el.text for el in p.iter() if el.tag.endswith("}t") and el.text).strip()
                if txt:
                    paras.append(txt)
        lines.append(f"- 段落数：{len(paras)} 段（DOCX）")
        for idx, p in enumerate(paras[:40], 1):
            lines.append(f"  - §{idx}: {clean_snippet(p, 120)}")
        if len(paras) > 40:
            lines.append(f"  - ...(其余 {len(paras) - 40} 段省略，按需精读)")
    return lines


def index_doc_textutil(path: Path) -> list[str]:
    if not shutil.which("textutil"):
        return [f"- `{path.suffix}` 文件（建议转为 PDF/DOCX 或直接用 read_file 读取）"]
    try:
        proc = subprocess.run(
            ["textutil", "-convert", "txt", "-stdout", str(path)],
            capture_output=True,
            text=True,
            timeout=15,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            paras = [ln.strip() for ln in proc.stdout.splitlines() if ln.strip()]
            lines = [f"- 段落数：{len(paras)} 段（via macOS textutil）"]
            for idx, p in enumerate(paras[:35], 1):
                lines.append(f"  - §{idx}: {clean_snippet(p, 120)}")
            return lines
    except Exception:
        pass
    return [f"- 无法通过 textutil 解析 `{path.name}`"]


def index_pdf_macos_pdfkit(path: Path) -> list[str] | None:
    if sys.platform != "darwin" or not shutil.which("osascript"):
        return None
    try:
        proc = subprocess.run(
            ["osascript", "-l", "JavaScript", "-e", MACOS_PDFKIT_JXA, str(path), "60"],
            capture_output=True,
            text=True,
            timeout=25,
        )
        if proc.returncode != 0 or not proc.stdout.strip():
            return None
        info = json.loads(proc.stdout.strip())
        if info.get("error"):
            return None
        total = int(info.get("total", 0))
        outline = info.get("outline") or []
        pages = info.get("pages") or []
        lines = [f"- 页数：{total} 页（PDF via macOS PDFKit）"]
        if outline:
            lines.append("  - **PDF 书签目录**：")
            for item in outline[:40]:
                indent = "    " + ("  " * int(item.get("depth", 0)))
                pg = f" (P{item['page']})" if item.get("page") else ""
                lines.append(f"{indent}- {clean_snippet(item['label'], 100)}{pg}")
        if pages:
            lines.append("  - **逐页摘要**：")
            for pg in pages[:40]:
                lines.append(f"    - P{pg['page']}: {pg['text']}")
            if total > 40:
                lines.append(f"    - ...(共 {total} 页，其余页面请用 read_file + DocumentOptions 分页精读)")
        elif total > 0:
            lines.append("  - *(扫描版/图片型 PDF，无内置文字层，请用 read_file + DocumentOptions 以 page_image 方式分页读取)*")
        return lines
    except Exception:
        return None


def index_pdf(path: Path) -> list[str]:
    mac_res = index_pdf_macos_pdfkit(path)
    if mac_res is not None:
        return mac_res

    try:
        import pypdf  # type: ignore

        reader = pypdf.PdfReader(str(path))
        total = len(reader.pages)
        lines = [f"- 页数：{total} 页（PDF via pypdf）"]
        for i in range(min(total, 60)):
            first = clean_snippet(reader.pages[i].extract_text() or "", 120)
            if first:
                lines.append(f"  - P{i+1}: {first}")
        if total > 60:
            lines.append(f"  - ...(其余 {total - 60} 页请用 read_file 分页精读)")
        return lines
    except Exception:
        pass

    try:
        import fitz  # type: ignore

        doc = fitz.open(str(path))
        total = len(doc)
        lines = [f"- 页数：{total} 页（PDF via PyMuPDF）"]
        for i in range(min(total, 60)):
            first = clean_snippet(doc[i].get_text("text"), 120)
            if first:
                lines.append(f"  - P{i+1}: {first}")
        if total > 60:
            lines.append(f"  - ...(其余 {total - 60} 页请用 read_file 分页精读)")
        return lines
    except Exception:
        pass

    if shutil.which("pdftotext"):
        try:
            proc = subprocess.run(
                ["pdftotext", "-f", "1", "-l", "30", str(path), "-"],
                capture_output=True,
                text=True,
                timeout=15,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                pages = proc.stdout.split("\x0c")
                lines = [f"- PDF（pdftotext 前 {len(pages)} 页采样）"]
                for i, pg in enumerate(pages, 1):
                    sn = clean_snippet(pg, 120)
                    if sn:
                        lines.append(f"  - P{i}: {sn}")
                return lines
        except Exception:
            pass

    return ["- PDF（请直接使用 read_file + DocumentOptions 分页读取）"]


def index_text(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8", errors="ignore")
    all_lines = text.splitlines()
    headings = [ln.strip() for ln in all_lines if re.match(r"^#{1,4}\s+", ln.strip())]
    out = [f"- 行数：{len(all_lines)} 行（文本/Markdown）"]
    if headings:
        for h in headings[:30]:
            out.append(f"  - {clean_snippet(h, 120)}")
    else:
        for idx, ln in enumerate([l for l in all_lines if l.strip()][:15], 1):
            out.append(f"  - L{idx}: {clean_snippet(ln, 120)}")
    return out


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: index_materials.py <materials_dir>", file=sys.stderr)
        return 2

    target = Path(sys.argv[1]).expanduser().resolve()
    if not target.exists():
        print(f"ERROR: Directory not found: {target}", file=sys.stderr)
        return 1

    files = sorted(
        p for p in target.rglob("*")
        if p.is_file() and p.name.lower() not in IGNORE_NAMES and not p.name.startswith("~$")
    )

    print(f"# 资料索引：{target}")
    if not files:
        print("\n*(目录为空：请将课件 PDF/PPTX/DOCX、作业或往年真题放入此目录)*")
        return 0

    print(f"\n共发现 **{len(files)}** 个文件：\n")
    for p in files:
        rel = p.relative_to(target)
        size_kb = p.stat().st_size / 1024
        tier = classify_tier(str(rel))
        print(f"## [{tier}] `{rel}` ({size_kb:.1f} KB)")
        ext = p.suffix.lower()
        try:
            if ext == ".pptx":
                out = index_pptx(p)
            elif ext == ".docx":
                out = index_docx(p)
            elif ext in (".doc", ".rtf"):
                out = index_doc_textutil(p)
            elif ext == ".pdf":
                out = index_pdf(p)
            elif ext in (".md", ".txt", ".tex", ".csv"):
                out = index_text(p)
            elif ext in (".png", ".jpg", ".jpeg", ".webp", ".heic"):
                out = ["- 图片文件（请使用 read_file 直接多模态识图）"]
            else:
                out = [f"- 其他格式 `{ext}`（按需读取）"]
            for line in out:
                print(line)
        except Exception as exc:
            print(f"- 解析异常：{exc}")
        print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
