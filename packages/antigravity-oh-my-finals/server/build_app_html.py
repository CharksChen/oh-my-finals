#!/usr/bin/env python3
"""Build self-contained Antigravity MCP App HTML documents for oh-my-finals:
- server/ui/workbench.html: 1:1 pixel-accurate port running the ORIGINAL DeepSeek Harness
  v2.2 client.js (React 18 + full STUDIO_CSS + all 6 offline SVG engines + Hover Sidebar +
  In-Drill Split Tablet Cast + 60fps Lightbox + Matrix C++17 Lab IDE + Redesigned Resizable
  AI Tutor Drawer) bridged cleanly to Antigravity MCP Apps & local Python MCP backend!
- server/ui/card.html: inline conversation ToolView cards.
"""

from __future__ import annotations

import base64
import os
import re
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent
PLUGIN_ROOT = SERVER_DIR.parent
VENDOR_DIR = SERVER_DIR / "vendor"
VENDOR_EXT_APPS = VENDOR_DIR / "ext-apps.mjs"
VENDOR_REACT = VENDOR_DIR / "react.production.min.js"
VENDOR_REACT_DOM = VENDOR_DIR / "react-dom.production.min.js"
KATEX_DIR = PLUGIN_ROOT / "skills" / "oh-my-finals" / "vendor" / "katex"
_DEFAULT_DSH_CLIENT_CANDS = [
    PLUGIN_ROOT.parent / "dsh-oh-my-finals" / "lib" / "client.js",
    Path.home() / ".gemini" / "antigravity" / "scratch" / "oh-my-finals" / "packages" / "dsh-oh-my-finals" / "lib" / "client.js",
]
DSH_CLIENT_JS = Path(
    os.environ.get("OMF_DSH_CLIENT_JS")
    or str(next((p for p in _DEFAULT_DSH_CLIENT_CANDS if p.is_file()), _DEFAULT_DSH_CLIENT_CANDS[0]))
)
OUT_WORKBENCH = SERVER_DIR / "ui" / "workbench.html"
OUT_CARD = SERVER_DIR / "ui" / "card.html"


def build_ext_apps_iife() -> str:
    src = VENDOR_EXT_APPS.read_text(encoding="utf-8")
    idx = src.rfind("export{")
    if idx < 0:
        raise RuntimeError("Could not locate trailing export{...} in ext-apps.mjs")
    body = src[:idx]
    export_block = src[idx:]
    m = re.match(r"export\{([^}]+)\};?\s*$", export_block)
    if not m:
        raise RuntimeError("Unexpected export block in ext-apps.mjs")
    pairs = []
    for item in m.group(1).split(","):
        item = item.strip()
        if not item:
            continue
        if " as " in item:
            local, exp = (p.strip() for p in item.split(" as ", 1))
            pairs.append(f"{exp}:{local}")
        else:
            pairs.append(f"{item}:{item}")
    wrapped = "(function(){" + body + "\nwindow.__MCP_EXT_APPS__={" + ",".join(pairs) + "};\n})();"
    return wrapped.replace("</script>", "<\\/script>")


def build_offline_katex() -> tuple[str, str]:
    css_path = KATEX_DIR / "katex.min.css"
    js_path = KATEX_DIR / "katex.min.js"
    fonts_dir = KATEX_DIR / "fonts"
    css = css_path.read_text(encoding="utf-8")

    def repl(match: re.Match[str]) -> str:
        block = match.group(0)
        fm = re.search(r"url\(fonts/([^)]+\.woff2)\)", block)
        if not fm:
            return block
        fp = fonts_dir / fm.group(1)
        if not fp.is_file():
            return block
        b64 = base64.b64encode(fp.read_bytes()).decode("ascii")
        return f'src:url("data:font/woff2;base64,{b64}") format("woff2")'

    orig_open, orig_close = css.count("{"), css.count("}")
    css = re.sub(r"src:url\(fonts/[^;}]+", repl, css)
    if css.count("{") != orig_open or css.count("}") != orig_close:
        raise RuntimeError(
            f"KaTeX CSS brace mismatch after font inlining: orig=({orig_open},{orig_close}) vs new=({css.count('{')},{css.count('}')})"
        )
    if ".katex{" not in css or ".katex-mathml{" not in css:
        raise RuntimeError("KaTeX CSS missing core .katex or .katex-mathml rules after font inlining")
    js = js_path.read_text(encoding="utf-8").replace("</script>", "<\\/script>")
    return css, js


def build_dsh_client_wrapped() -> str:
    src = DSH_CLIENT_JS.read_text(encoding="utf-8")
    # Inject shadowed (localStorage, fetch, EventSource) into the factory so opaque-origin
    # MCP App iframes never throw SecurityError or fail relative /api/oh-my-finals/* requests!
    marker = "factory: (require) => {"
    if marker not in src:
        raise RuntimeError(f"Expected factory signature not found in {DSH_CLIENT_JS}")
    src = src.replace(marker, "factory: (require, localStorage, fetch, EventSource) => {", 1)

    # Rebrand all user-visible DeepSeek Harness / DSH UI labels to Antigravity + native Antigravity composer layout!
    model_disp_expr = (
        "(((curModelObj && (curModelObj.name || curModelObj.model)) || 'Antigravity')"
        " + ((curModelObj && Array.isArray(curModelObj.efforts) && curModelObj.efforts.length && aiState.currentEffort)"
        " ? (' · ' + (((curModelObj.efforts.find(x => x.id === aiState.currentEffort) || {}).label) || aiState.currentEffort)) : ''))"
    )
    orig_composer_dock_js = """        // Unified Floating Composer Dock (Cursor / Claude style with embedded @context pill & DSH native model switcher)
        h('div', { className: 'omf-ai-dock' },
          h('div', { className: 'omf-composer' },
            h('div', { className: 'omf-composer-top', style: { justifyContent: 'space-between' } },
              h('button', {
                className: 'omf-ctx-pill' + (attachContext ? '' : ' off'),
                style: { flex: '1 1 auto', minWidth: 0 },
                onClick: () => setAttachContext(v => !v),
                title: attachContext ? ('点击取消附带上下文：' + contextSummary) : '点击重新附带当前页面上下文',
              },
                h('span', { style: { color: attachContext ? 'var(--omf-brand)' : 'var(--omf-dim)', fontWeight: 600 } }, attachContext ? '@' : '+'),
                h('span', { className: 'omf-ctx-pill-txt' }, attachContext ? contextSummary : '附带当前题上下文'),
                attachContext ? h(Icon, { name: 'close', size: 10 }) : null
              ),
              models.length > 0 && onSelectModel ? h('div', { className: 'omf-model-wrap', title: '切换 DeepSeek Harness 会话模型' },
                h(Icon, { name: 'cpu', size: 11 }),
                h('span', { className: 'omf-model-label' }, (curModelObj && (curModelObj.name || curModelObj.model)) || '默认模型'),
                h(Icon, { name: 'chevron-down', size: 10 }),
                h('select', {
                  className: 'omf-model-select',
                  'aria-label': '切换模型',
                  value: curModelKey || (curModelObj ? (curModelObj.provider + '::' + curModelObj.model) : ''),
                  onChange: (e) => {
                    const [provider, ...rest] = String(e.target.value || '').split('::');
                    const model = rest.join('::');
                    if (provider && model) onSelectModel({ provider, model });
                  },
                }, models.map(m => h('option', { key: m.provider + '::' + m.model, value: m.provider + '::' + m.model }, m.label || m.name || m.model)))
              ) : null
            ),

            h('textarea', {
              ref: taRef,
              className: 'omf-ai-ta', rows: 1,
              placeholder: freeTabletMode ? '直接对平板画面提问（批改 / 讲解 / 整理笔记），Enter 发送...' : '针对当前题提问，Enter 发送...',
              value: draft,
              onChange: (e) => setDraft(e.target.value),
              onKeyDown: (e) => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
              },
            }),

            h('div', { className: 'omf-composer-bot' },
              h('div', { className: 'omf-quick-links' },
                hasMessages && quickChips ? quickChips.map((chip, ci) =>
                  h('button', {
                    key: ci,
                    className: 'omf-qlink' + (chip.accent ? ' accent' : ''),
                    disabled: aiState.running,
                    onClick: chip.onClick,
                  }, chip.label)
                ) : h('span', { style: { fontSize: 10.5, color: 'var(--omf-dim)', paddingLeft: 2, letterSpacing: '0.01em' } }, 'Enter 发送 · Shift+Enter 换行')
              ),
              aiState.running
                ? h('button', { className: 'omf-send-circle stop', onClick: onCancel, title: '停止生成' }, h(Icon, { name: 'stop', size: 11 }))
                : h('button', { className: 'omf-send-circle', disabled: !draft.trim(), onClick: submit, title: '发送 (Enter)' }, h(Icon, { name: 'arrow-up', size: 14 }))
            )
          )
        )"""
    antigravity_composer_dock_js = """        // Native Antigravity Composer Dock: quick action strip above + spacious @context top row + Model & Thinking Effort cleanly on bottom row!
        hasMessages && quickChips && quickChips.length ? h('div', { className: 'omf-ai-quickstrip' },
          quickChips.map((chip, ci) =>
            h('button', {
              key: ci,
              className: 'omf-qchip' + (chip.accent ? ' accent' : ''),
              disabled: aiState.running,
              onClick: chip.onClick,
              title: chip.fullLabel || chip.label,
            }, chip.label)
          )
        ) : null,
        h('div', { className: 'omf-ai-dock' },
          h('div', { className: 'omf-composer' },
            h('div', { className: 'omf-composer-top', style: { justifyContent: 'space-between', gap: 6 } },
              h('button', {
                className: 'omf-ctx-pill' + (attachContext ? '' : ' off'),
                style: { flex: '0 1 auto', minWidth: 0 },
                onClick: () => setAttachContext(v => !v),
                title: attachContext ? ('点击取消附带上下文：' + contextSummary) : '点击重新附带当前页面上下文',
              },
                h('span', { style: { color: attachContext ? 'var(--omf-brand)' : 'var(--omf-dim)', fontWeight: 600 } }, attachContext ? '@' : '+'),
                h('span', { className: 'omf-ctx-pill-txt' }, attachContext ? contextSummary : '附带当前页面上下文'),
                attachContext ? h(Icon, { name: 'close', size: 10 }) : null
              ),
              (window.__OMF_SYNC_HOST_CTX__ && window.__OMF_SYNC_HOST_CTX__.supported)
                ? h('button', {
                    type: 'button',
                    className: 'omf-host-sync-btn',
                    title: '把当前页面上下文同步到 ' + window.__OMF_SYNC_HOST_CTX__.hostLabel + ' 主对话',
                    onClick: (ev) => {
                      const btn = ev.currentTarget;
                      window.__OMF_SYNC_HOST_CTX__.push(contextSummary || '').then((ok) => {
                        if (btn && ok) {
                          const prev = btn.textContent;
                          btn.textContent = '✓ 已同步';
                          setTimeout(() => { try { btn.textContent = prev; } catch (_e) {} }, 1400);
                        }
                      });
                    },
                  }, '↳ 同步宿主')
                : h('span', { style: { fontSize: 10.5, color: 'var(--omf-dim)', flexShrink: 0 } }, 'Enter 发送')
            ),

            h('textarea', {
              ref: taRef,
              className: 'omf-ai-ta', rows: 1,
              placeholder: freeTabletMode ? '直接提问，或对平板画面批改 / 精讲 / 考点速览 / 急救小抄…' : '针对当前题提问，或让我做考点速览 / 考前小抄…',
              value: draft,
              onChange: (e) => setDraft(e.target.value),
              onKeyDown: (e) => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
              },
            }),

            h('div', { className: 'omf-composer-bot' },
              curModelObj
                ? (curModelObj.provider === 'guide' && onSelectModel
                    ? h('button', {
                        type: 'button',
                        className: 'omf-model-wrap',
                        style: { maxWidth: 230, cursor: 'pointer' },
                        onClick: () => onSelectModel({ provider: 'guide', model: 'unconfigured' }),
                        title: '重新连接当前客户端模型',
                      },
                        h(Icon, { name: 'cpu', size: 11 }),
                        h('span', { className: 'omf-model-label' }, curModelObj.name || '重试连接客户端')
                      )
                    : h('div', {
                        className: 'omf-model-readonly',
                        title: curModelObj.tip || '默认仅跟随当前客户端模型',
                      },
                        h(Icon, { name: 'cpu', size: 11 }),
                        h('span', { className: 'omf-model-label' }, curModelObj.name || '跟随客户端')
                      ))
                : h('span', { style: { fontSize: 10.5, color: 'var(--omf-dim)' } }, 'Shift+Enter 换行'),
              aiState.running
                ? h('button', { className: 'omf-send-circle stop', onClick: onCancel, title: '停止生成' }, h(Icon, { name: 'stop', size: 11 }))
                : h('button', { className: 'omf-send-circle', disabled: !draft.trim(), onClick: submit, title: '发送 (Enter)' }, h(Icon, { name: 'arrow-up', size: 14 }))
            )
          )
        )"""

    ui_replacements = [
        (orig_composer_dock_js, antigravity_composer_dock_js),
        (
            """                      h('div', { className: 'omf-ai-author' },
                        h('span', { className: 'omf-ai-author-mark' }, h(Icon, { name: 'sparkles', size: 9 })),
                        h('span', null, 'DeepSeek')
                      ),
                      m.text ? h('button', {
                        type: 'button',
                        className: 'omf-btn omf-btn-sm omf-btn-ghost',
                        style: { height: 24, padding: '0 7px', fontSize: 10.5, color: isCopied ? 'var(--omf-green)' : 'var(--omf-dim)', gap: 4 },
                        onClick: () => copyAssistantText(m.text, mid),
                        title: isCopied ? '已复制' : '复制回答',
                      }, h(Icon, { name: isCopied ? 'check' : 'copy', size: 11 }), isCopied ? '已复制' : '复制') : null
                    ),""",
            f"""                      h('div', {{ className: 'omf-ai-author' }},
                        h('span', {{ className: 'omf-ai-author-mark' }}, h(Icon, {{ name: 'sparkles', size: 9 }})),
                        h('span', null, m.modelLabel || {model_disp_expr})
                      ),
                      m.text ? h('button', {{
                        type: 'button',
                        className: 'omf-btn omf-btn-sm omf-btn-ghost',
                        style: {{ height: 24, padding: '0 7px', fontSize: 10.5, color: isCopied ? 'var(--omf-green)' : 'var(--omf-dim)', gap: 4 }},
                        onClick: () => copyAssistantText(m.text, mid),
                        title: isCopied ? '已复制' : '复制回答',
                      }}, h(Icon, {{ name: isCopied ? 'check' : 'copy', size: 11 }}), isCopied ? '已复制' : '复制') : null
                    ),
                    m.fallbackNotice ? h('div', {{ className: 'omf-model-fallback' }}, '⚠ ' + m.fallbackNotice) : null,""",
        ),
        (
            """            h('div', { className: 'omf-ai-author' },
              h('span', { className: 'omf-ai-author-mark' }, h(Icon, { name: 'sparkles', size: 9 })),
              h('span', null, 'DeepSeek')
            ),""",
            f"""            h('div', {{ className: 'omf-ai-author' }},
              h('span', {{ className: 'omf-ai-author-mark' }}, h(Icon, {{ name: 'sparkles', size: 9 }})),
              h('span', null, aiState.actualModelLabel || {model_disp_expr})
            ),""",
        ),
        ("h('span', null, 'DeepSeek')", f"h('span', null, {model_disp_expr})"),
        ("(curModelObj ? (curModelObj.name || curModelObj.model) : '就绪')", f"(curModelObj ? {model_disp_expr} : '就绪')"),
        ("if (ok) showToast('已切换模型：' + sel.model);", "if (ok) showToast('已切换：' + (typeof ok === 'string' ? ok : sel.model));"),
        # ===== UX Redesign: Default to discipline-agnostic 无题 mode, 3-tab topbar (无题 / 刷题 / 错题), fuse 速览/考点/小抄 into AI =====
        ("const [tab, setTab] = useState('drill');", "const [tab, setTab] = useState('tablet');"),
        (
            "const activeQuestionKey = activeQ ? (courseSlug + '::' + activeQ.id) : null;",
            """// Structured Mistake Notebook state (master-detail, search, filter, group, Anki self-test mask, single-mistake AI context)
      const [mistakeSearch, setMistakeSearch] = useState('');
      const [mistakeStatusFilter, setMistakeStatusFilter] = useState('all'); // 'all' | 'red' | 'yellow' | 'green'
      const [mistakeTagFilter, setMistakeTagFilter] = useState('all');
      const [mistakeGroupBy, setMistakeGroupBy] = useState('status'); // 'status' | 'tag' | 'priority'
      const [selectedMistakeId, setSelectedMistakeId] = useState('');
      const [mistakeHideSol, setMistakeHideSol] = useState(false);
      const [mistakeShowRaw, setMistakeShowRaw] = useState(false);
      const [mistakeDelConfirm, setMistakeDelConfirm] = useState('');
      const [mistakeMutBusy, setMistakeMutBusy] = useState(false);

      const parsedMistakes = useMemo(() => {
        const md = (currentCourse && currentCourse.mistakes) || '';
        const items = [];
        const re = /(?:^|\\n)###\\s+\\[(M-\\d+)\\]\\s+(🔴|🟡|🟢)\\s*(待重做|待复测|已斩杀)\\s*\\|\\s*([^\\n]+)([\\s\\S]*?)(?=\\n###\\s+\\[M-\\d+\\]|$)/g;
        let m;
        while ((m = re.exec(md)) !== null) {
          const id = m[1];
          const emoji = m[2];
          const status = emoji === '🟢' ? 'green' : (emoji === '🟡' ? 'yellow' : 'red');
          const statusLabel = m[3];
          let rawTitle = String(m[4] || '').trim();
          let priority = '';
          const pm = rawTitle.match(/[（(](P[012])[）)]\\s*$/i);
          if (pm) {
            priority = pm[1].toUpperCase();
            rawTitle = rawTitle.slice(0, pm.index).trim();
          }
          let chapter = '';
          let title = rawTitle;
          const dotIdx = rawTitle.indexOf('·');
          if (dotIdx > 0) {
            chapter = rawTitle.slice(0, dotIdx).trim();
            title = rawTitle.slice(dotIdx + 1).trim() || rawTitle;
          }
          const body = String(m[5] || '').trim();
          const fieldVal = (label) => {
            const ls = body.split('\\n');
            const p1 = '- **' + label + '**：';
            const p2 = '- **' + label + '**:';
            for (let i = 0; i < ls.length; i++) {
              const ln = ls[i].trimStart();
              if (ln.startsWith(p1) || ln.startsWith(p2)) {
                let val = ln.startsWith(p1) ? ln.slice(p1.length) : ln.slice(p2.length);
                for (let j = i + 1; j < ls.length; j++) {
                  if (/^\\s*-\\s*\\*\\*[^*]+\\*\\*[：:]/.test(ls[j])) break;
                  val += '\\n' + ls[j];
                }
                return val.trim();
              }
            }
            return '';
          };
          const tag = fieldVal('错因标签').replace(/^`|`$/g, '').trim() || '未分类';
          const source = fieldVal('来源');
          const prompt = fieldVal('题干精简') || fieldVal('题干');
          const myError = fieldVal('我的错点') || fieldVal('错因分析');
          const solution = fieldVal('核心解法') || fieldVal('标准解法');
          const trapRule = fieldVal('一句话防坑法则') || fieldVal('防坑法则');
          items.push({
            id, status, statusLabel, priority: priority || 'P1', chapter, title, fullTitle: rawTitle,
            tag, source, prompt, myError, solution, trapRule,
            rawBlock: '### [' + id + '] ' + emoji + ' ' + statusLabel + ' | ' + m[4] + '\\n' + body,
          });
        }
        return items;
      }, [currentCourse && currentCourse.mistakes]);

      const mistakeTagStats = useMemo(() => {
        const map = {};
        parsedMistakes.forEach(it => { map[it.tag] = (map[it.tag] || 0) + 1; });
        return Object.keys(map).map(k => ({ tag: k, count: map[k] })).sort((a, b) => b.count - a.count);
      }, [parsedMistakes]);

      const filteredMistakes = useMemo(() => {
        const q = mistakeSearch.trim().toLowerCase();
        return parsedMistakes.filter(it => {
          if (mistakeStatusFilter !== 'all' && it.status !== mistakeStatusFilter) return false;
          if (mistakeTagFilter !== 'all' && it.tag !== mistakeTagFilter) return false;
          if (q) {
            const hay = (it.id + ' ' + it.fullTitle + ' ' + it.tag + ' ' + it.priority + ' ' + it.source + ' ' + it.prompt + ' ' + it.myError + ' ' + it.trapRule).toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });
      }, [parsedMistakes, mistakeSearch, mistakeStatusFilter, mistakeTagFilter]);

      const activeMistake = useMemo(() => {
        if (!filteredMistakes.length) return parsedMistakes[0] || null;
        return filteredMistakes.find(it => it.id === selectedMistakeId) || filteredMistakes[0];
      }, [filteredMistakes, parsedMistakes, selectedMistakeId]);

      useEffect(() => {
        setMistakeSearch('');
        setMistakeStatusFilter('all');
        setMistakeTagFilter('all');
        setSelectedMistakeId('');
        setMistakeHideSol(false);
        setMistakeDelConfirm('');
      }, [courseSlug]);

      const setMistakeStatus = useCallback(async (mid, nextStatus) => {
        if (!mid || mistakeMutBusy) return;
        setMistakeMutBusy(true);
        try {
          const r = await fetch(API_BASE + '/mistake-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ courseSlug, mistakeId: mid, status: nextStatus }),
          });
          const d = await r.json();
          if (!r.ok || !d.ok) throw new Error((d && d.error) || '更新状态失败');
          await refreshState(selectedQuizFile);
          const lbl = nextStatus === 'green' ? '已斩杀' : (nextStatus === 'yellow' ? '待复测' : '待重做');
          showToast('已将 ' + mid + ' 标记为「' + lbl + '」');
        } catch (e) {
          showToast('状态更新失败：' + (e && e.message ? e.message : String(e)));
        } finally {
          setMistakeMutBusy(false);
        }
      }, [courseSlug, mistakeMutBusy, refreshState, selectedQuizFile, showToast]);

      const removeMistake = useCallback(async (mid) => {
        if (!mid || mistakeMutBusy) return;
        setMistakeMutBusy(true);
        try {
          const r = await fetch(API_BASE + '/mistake-delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ courseSlug, mistakeId: mid }),
          });
          const d = await r.json();
          if (!r.ok || !d.ok) throw new Error((d && d.error) || '删除失败');
          setMistakeDelConfirm('');
          setSelectedMistakeId('');
          await refreshState(selectedQuizFile);
          showToast('已删除错题 ' + mid);
        } catch (e) {
          showToast('删除失败：' + (e && e.message ? e.message : String(e)));
        } finally {
          setMistakeMutBusy(false);
        }
      }, [courseSlug, mistakeMutBusy, refreshState, selectedQuizFile, showToast]);

      const activeQuestionKey = tab === 'drill'
        ? (activeQ ? (courseSlug + '::' + activeQ.id) : null)
        : (tab === 'mistakes' && activeMistake ? (courseSlug + '::mk::' + activeMistake.id) : null);""",
        ),
        (
            """        const lines = ['[当前刷题页面上下文]'];
        if (currentCourse) lines.push('当前课程：' + currentCourse.label + '（' + (currentCourse.examFormat || '卷面考试') + '）');
        lines.push('当前视图：' + ({ drill: '刷题', tablet: '无题模式', learn: '速览', syllabus: '考点图谱', mistakes: '错题本', cheatsheet: '急救小抄' }[tab] || tab));
        if (activeQ) {""",
            """        if (tab === 'mistakes') {
          const mLines = ['[当前错题复盘上下文（仅聚焦当前选中的这一道错题）]'];
          if (currentCourse) mLines.push('当前课程：' + currentCourse.label + '（courses/' + currentCourse.slug + ' · ' + (currentCourse.examFormat || '卷面考试') + '）');
          if (activeMistake) {
            mLines.push('当前查看错题：[' + activeMistake.id + '] ' + activeMistake.fullTitle + '（状态: ' + activeMistake.statusLabel + ' · 优先级: ' + activeMistake.priority + ' · 错因标签: ' + activeMistake.tag + '）');
            if (activeMistake.prompt) mLines.push('题干：\\n' + activeMistake.prompt);
            if (activeMistake.myError) mLines.push('我的错点：\\n' + activeMistake.myError);
            if (activeMistake.solution) mLines.push('参考核心解法：\\n' + activeMistake.solution);
            if (activeMistake.trapRule) mLines.push('防坑法则：' + activeMistake.trapRule);
            mLines.push('说明：默认请仅围绕上面这道当前选中的错题作答（重讲/出变式/拆得分点/补全推导），不要泛读整本错题本；仅当用户明确要求汇总全本错题或生成整科小抄时，再去读取整本 courses/' + courseSlug + '/mistakes.md。');
          } else {
            mLines.push('当前科目错题本暂无错题记录。');
          }
          return mLines.join('\\n');
        }
        const lines = ['[当前刷题页面上下文]'];
        if (currentCourse) lines.push('当前课程：' + currentCourse.label + '（' + (currentCourse.examFormat || '卷面考试') + '）');
        lines.push('当前视图：刷题');
        if (activeQ) {""",
        ),
        (
            "}, [currentCourse, tab, activeQ, activeA]);",
            "}, [currentCourse, courseSlug, tab, activeQ, activeA, activeMistake]);",
        ),
        (
            """        if (tab === 'tablet') {
          return (currentCourse ? currentCourse.short : courseSlug) + ' · 无题模式' + (hasTabletLiveOrFrame ? '（自动附图）' : '（待连接）');
        }""",
            """        if (tab === 'tablet') {
          return '无题模式' + (hasTabletLiveOrFrame ? '（不限学科 · 实时附图）' : '（不限学科）');
        }
        if (tab === 'mistakes') {
          return activeMistake ? (activeMistake.id + ' · ' + activeMistake.title) : ((currentCourse ? currentCourse.short : courseSlug) + ' · 错题本');
        }""",
        ),
        (
            "}, [activeQ, activeA, castStatus, currentCourse, courseSlug, tab, hasTabletLiveOrFrame]);",
            "}, [activeQ, activeA, activeMistake, castStatus, currentCourse, courseSlug, tab, hasTabletLiveOrFrame]);",
        ),
        (
            """        const payload = tab === 'tablet'
          ? {
              courseLabel: currentCourse ? currentCourse.label : courseSlug,
              questionId: 'FREE',
              topic: '无题模式（平板自带题目）',
              promptPreview: '',
            }""",
            """        const payload = tab === 'tablet'
          ? {
              courseLabel: '无题模式（不限学科）',
              questionId: 'FREE',
              topic: '无题模式（自动识别学科）',
              promptPreview: '',
            }""",
        ),
        (
            """        if (tab === 'tablet') {
          const lines = ['[当前无题模式上下文]'];
          if (currentCourse) {
            lines.push('当前归属课程：' + currentCourse.label + '（目录 courses/' + currentCourse.slug + '，examFormat: ' + (currentCourse.examFormat || '卷面考试') + '）');
          }
          lines.push('当前模式：无题模式（无预设电脑题干）');
          lines.push('说明：题目、手写过程、PDF 讲义或演算草稿全部位于用户附带的平板投屏画面中。请直接识别图片内容并按用户指令进行逐行批改、20 秒急救讲解、给思路提示、转 Markdown/LaTeX 笔记，或在用户要求收错题时直接调用 finals_record_mistake 工具写入上述课程错题本。');
          return lines.join('\\n');
        }""",
            """        if (tab === 'tablet') {
          const courseCatalog = (wsState && Array.isArray(wsState.courses) && wsState.courses.length)
            ? wsState.courses.map(c => c.slug + '(' + c.label + ')').join('、')
            : 'coa(计算机组成原理)、discrete-math(离散数学)、dsa(数据结构与算法)、prob-stat(概率论与数理统计)';
          return [
            '[无题模式上下文 · 跨学科自由答疑]',
            '模式：不预设固定学科，请先根据平板/截图画面或提问内容自动判定所属学科。',
            '已有科目目录：' + courseCatalog,
            '要求：',
            '1) 批改/精讲：直接定位首处错误或核心题眼，数理计算先用 Python 验算，公式统一用 $...$/$$...$$（勿用反引号包裹 LaTeX），零废话。',
            '2) 融合能力：统一承担「考点速览」「P0/P1/P2 考点图谱」「考前 10 分钟急救小抄」，按需调用 finals_get_status / finals_index_materials / finals_update_doc。',
            '3) 收错题：自动匹配对应学科 slug，提炼完整题干、首处错因、核心解法、错因标签(errorTag)与防坑口诀后调用 finals_record_mistake。',
          ].join('\\n');
        }""",
        ),
        (
            "if (intent.tab) setTab(intent.tab);",
            "if (intent.tab) setTab(['tablet', 'drill', 'mistakes'].includes(intent.tab) ? intent.tab : 'tablet');",
        ),
        (
            "title: customTitle || (isFreeMode ? ('平板读图：' + (currentCourse ? currentCourse.short : courseSlug)) : ('平板判题：' + (activeQ.topic || activeQ.id))),",
            "title: customTitle || (isFreeMode ? '无题模式读图' : ('平板判题：' + (activeQ.topic || activeQ.id))),",
        ),
        (
            """      // Contextual Quick Chips inside Right AI Drawer
      const drawerQuickChips = useMemo(() => {
        if (tab === 'tablet') {
          const cShort = currentCourse ? currentCourse.short : courseSlug;
          return [
            {
              label: '读图批改',
              fullLabel: '识别平板上的题目与手写过程并逐行批改',
              accent: true,
              onClick: () => runFreeTabletAiAction(
                '请识别我平板画面上的题目与手写解答，逐行批改：标出对错步骤、指出具体错因，并给出最简订正与防坑口诀。',
                '平板批改：' + cShort
              ),
            },
            {
              label: '讲透这题',
              fullLabel: '直接识别平板原题，用 20 秒急救法讲透',
              onClick: () => runFreeTabletAiAction(
                '请识别我平板画面上的题目，用 20 秒急救法从底层知识点讲透解题路径、关键公式与考场防坑口诀。',
                '平板精讲：' + cShort
              ),
            },
            {
              label: '只给思路',
              fullLabel: '先不剧透答案，只给第一步破题思路',
              onClick: () => runFreeTabletAiAction(
                '请识别我平板画面上的题目，不要直接给最终答案，只给我第一步切入思路和一个关键提示。',
                '平板思路：' + cShort
              ),
            },
            {
              label: '转 LaTeX 笔记',
              fullLabel: '把平板公式/板书整理为 Markdown + LaTeX 笔记',
              onClick: () => runFreeTabletAiAction(
                '请识别我平板画面上的公式、推导或笔记内容，整理为排版清晰、公式标准的 Markdown + LaTeX 复习笔记（保留关键结论与易错点）。',
                '平板转笔记：' + cShort
              ),
            },
            {
              label: '收进错题本',
              fullLabel: '识别错题并直接写入当前科目错题库',
              onClick: () => runFreeTabletAiAction(
                '请识别我平板画面上的这道错题（含题干要点、我的错误步骤与正确解法、防坑口诀），并直接调用 `finals_record_mistake` 工具写入课程 `' + courseSlug + '` 的错题本。',
                '平板收错题：' + cShort
              ),
            },
          ];
        }
        if (!activeQ) return [];
        const chips = [];
        if (activeQ.type !== 'code' && castStatus && castStatus.frame) {
          chips.push({ label: '判手写图', fullLabel: activeQ.type === 'step' ? '逐行批改我的平板手写推导' : '核对我的平板演算草稿', accent: true, onClick: () => gradeTabletWithAi(null) });
        }
        if (activeQ.type === 'code') {
          chips.push({ label: '审代码', fullLabel: '审查我的 C++17 代码与复杂度', accent: true, onClick: () => sendToInPageAi('请审查我当前的 C++17 代码，指出 bug、边界遗漏或时间/空间复杂度问题，并给出最简修复。') });
        }
        chips.push({ label: '精讲', fullLabel: '用 20 秒急救法讲透这道题', onClick: () => sendToInPageAi('请用 20 秒急救法从底层知识点讲透当前这道题，给出一句话破题口诀。') });
        chips.push({ label: '给思路', fullLabel: '只给第一步思路，先不要剧透答案', onClick: () => sendToInPageAi('不要直接给最终答案，请只给我第一步切入思路和一个关键提示。') });
        chips.push({ label: '出变式', fullLabel: '出一道同考点微调变式题考考我', onClick: () => sendToInPageAi('请针对当前题目考点，立刻出一道微调数字或条件的变式验证题（先别公布答案，等我回复）。') });
        return chips;
      }, [tab, currentCourse, courseSlug, activeQ, castStatus, gradeTabletWithAi, runFreeTabletAiAction, sendToInPageAi]);""",
            """      // Contextual Quick Chips inside Right AI Drawer (compact 2-col grid, more targeted options, sharp high-ROI prompts!)
      const drawerQuickChips = useMemo(() => {
        if (tab === 'tablet') {
          return [
            {
              label: '读图批改',
              fullLabel: '识别平板手写过程，定位首处错误并按步骤给分订正',
              accent: true,
              onClick: () => runFreeTabletAiAction(
                '直接识别平板画面上的题目与手写解答（自动判定学科）：① 预估步骤分并标出对/错行；② 精准定位首处错因；③ 给最简标准订正与 1 句防坑口诀；④ 结尾附 1 道 10 秒快问确认题。数理推导先用 Python 验算，公式统一用 $...$。',
                '无题读图批改'
              ),
            },
            {
              label: '讲透这题',
              fullLabel: '直击底层原理、破题第一步与最简标准解法',
              onClick: () => runFreeTabletAiAction(
                '识别画面上的原题（自动判定学科）：用极简结构输出 ① 3 行内底层核心结论；② 题眼与破题第一步；③ 精炼标准解法（数理题先 Python 验算）；④ 考场防坑口诀。零废话。',
                '无题精讲'
              ),
            },
            {
              label: '只给思路',
              fullLabel: '绝不剧透答案，仅点破切入点与第一步公式',
              onClick: () => runFreeTabletAiAction(
                '识别画面上的题目，绝对不要剧透最终答案或完整步骤：只告诉我 ① 本题考什么模型/定理；② 第一步该写什么式子；③ 一个最容易踩的坑。',
                '无题思路提示'
              ),
            },
            {
              label: '转笔记',
              fullLabel: '整理为高密度 Markdown + 标准 LaTeX 复习笔记',
              onClick: () => runFreeTabletAiAction(
                '识别画面中的推导/公式/讲义，提炼成可直接复用的 Markdown + LaTeX 复习笔记（保留核心定义、定理条件、公式推导主干与易混对比，公式全用 $...$/$$...$$）。',
                '无题转笔记'
              ),
            },
            {
              label: '考点速览',
              fullLabel: '输出对应考点/科目的 3 分钟高频考点速览与图谱',
              onClick: () => sendToInPageAi(
                '结合当前画面考点（若无画面则先调 finals_get_status 读取各科进度与倒计时），输出「3 分钟高频考点速览」：按 P0/P1 分层列出核心结论、必考题型套路与高频丢分点。',
                { title: 'AI 考点速览' }
              ),
            },
            {
              label: '考前小抄',
              fullLabel: '生成高密度一页纸考前急救小抄并同步落盘',
              onClick: () => sendToInPageAi(
                '针对当前画面所属考点或科目（结合 syllabus.md / mistakes.md），生成「考前 10 分钟急救小抄」：① 必背公式速查表；② 高频大题标准 SOP；③ 专属排雷清单。明确科目后调用 finals_update_doc 更新 cheatsheet。',
                { title: 'AI 考前小抄' }
              ),
            },
            {
              label: '出变式题',
              fullLabel: '基于当前题眼生成 1 道微调参数/条件的同考点变式题',
              onClick: () => sendToInPageAi(
                '围绕当前画面或刚讨论的核心考点，立刻出 1 道微调参数、分布或边界条件的同考点变式题考我（先用 Python 验算好答案但不要公布，等我回复后再判）。',
                { title: '无题出变式' }
              ),
            },
            {
              label: '收进错题',
              fullLabel: '自动识别学科并写入对应科目的错题本与排雷清单',
              onClick: () => runFreeTabletAiAction(
                '识别画面上的错题，自动判定所属学科 slug（coa / discrete-math / dsa / prob-stat 或对应自定义学科），整理完整题干（勿截断公式）、我的首处错点、简明标准解法、精准错因标签(errorTag)与 1 句防坑法则，立即调用 finals_record_mistake 写入该科错题本。',
                '无题自动收错题'
              ),
            },
          ];
        }
        if (tab === 'mistakes') {
          const cLabel = currentCourse ? currentCourse.label : courseSlug;
          if (!activeMistake) {
            return [
              {
                label: '考点速览',
                fullLabel: '梳理本课 P0/P1 高频考点图谱与核心公式',
                accent: true,
                onClick: () => sendToInPageAi('读取「' + cLabel + '」（courses/' + courseSlug + '）的考点图谱与课件索引，做 3 分钟高频考点速览，突出 P0 必考题型与公式。', { title: '考点速览：' + cLabel }),
              },
              {
                label: '出摸底题',
                fullLabel: '生成 5 道 P0 诊断题推送到刷题页测出薄弱点',
                onClick: () => sendToInPageAi('为「' + cLabel + '」（courses/' + courseSlug + '）生成 5 道聚焦 P0 高频考点的诊断题（数理题先 Python 验算），调用 finals_publish_quiz 推送到刷题台。', { title: 'P0 摸底：' + cLabel }),
              },
              {
                label: '考前小抄',
                fullLabel: '生成本课考前 10 分钟高密度急救小抄',
                onClick: () => sendToInPageAi('结合 courses/' + courseSlug + '/syllabus.md 为「' + cLabel + '」生成考前 10 分钟急救小抄（必背公式 + 大题 SOP + 易混对比），并调用 finals_update_doc 同步落盘。', { title: '考前小抄：' + cLabel }),
              },
              {
                label: '薄弱点排查',
                fullLabel: '用 3 道高频易错快问帮你摸排盲区',
                onClick: () => sendToInPageAi('针对「' + cLabel + '」最容易丢分的 3 个 P0 核心考点，逐题快问考我（先出第 1 题且别给答案），答错直接帮我收进错题本。', { title: '盲区排查：' + cLabel }),
              },
              {
                label: '大题 SOP',
                fullLabel: '总结本课高频计算/证明大题标准步骤与采分点',
                onClick: () => sendToInPageAi('总结「' + cLabel + '」期末必考大题的标准解题 SOP 与阅卷采分点模板（每类大题给 3-4 步固定套路 + 易扣分细节）。', { title: '大题模板：' + cLabel }),
              },
              {
                label: '手工录错题',
                fullLabel: '发题干或截图让我自动归档到本课错题本',
                onClick: () => sendToInPageAi('请帮我把接下来我发给你的「' + cLabel + '」错题按标准格式（含完整题干、错因标签、标准解法与防坑口诀）调用 finals_record_mistake 收录到本课错题本——请告诉我直接发题或贴图即可。', { title: '收录错题：' + cLabel }),
              },
            ];
          }
          const mkTag = activeMistake.id + ' ' + activeMistake.title;
          return [
            {
              label: '重讲这题',
              fullLabel: '只针对当前选中错题，拆解错因与最简标准解法',
              accent: true,
              onClick: () => sendToInPageAi(
                '只围绕当前选中的这道错题（' + mkTag + '）：① 直指我上次为什么会错（底层概念/公式漏洞）；② 给出最简清晰的完整标准解法（数理题先 Python 验算）；③ 补全被截断的公式推导细节。',
                { title: '重讲：' + mkTag }
              ),
            },
            {
              label: '变式复测',
              fullLabel: '针对当前这道错题出 1 道同考点变式题当场检验斩杀',
              onClick: () => sendToInPageAi(
                '只针对当前这道错题（' + mkTag + '）的薄弱环节，立刻出 1 道换数字/换边界条件的同考点变式验证题考我（先别给答案，等我作答后判对错，通过了提醒我点「已斩杀」）。',
                { title: '复测：' + mkTag }
              ),
            },
            {
              label: '挖根因防坑',
              fullLabel: '深挖易混概念并凝练考场 5 秒排雷口诀',
              onClick: () => sendToInPageAi(
                '针对当前错题（' + mkTag + '），对比我容易混淆的相邻概念/公式，提炼 2-3 条考场 5 秒必查防坑口诀。',
                { title: '防坑：' + mkTag }
              ),
            },
            {
              label: '拆得分点',
              fullLabel: '按期末阅卷采分点拆解卷面必写步骤',
              onClick: () => sendToInPageAi(
                '按高校期末阅卷采分标准，把当前错题（' + mkTag + '）拆成逐步得分点，标出哪几步绝对不能省、写漏必扣分。',
                { title: '得分点：' + mkTag }
              ),
            },
            {
              label: '关联考点',
              fullLabel: '串联本题所属章节的高频考法与延伸题型',
              onClick: () => sendToInPageAi(
                '以当前错题（' + mkTag + '）为锚点，用 2 分钟速览它所属章节的必考公式、常见变体考法与真题套路。',
                { title: '考点串联：' + mkTag }
              ),
            },
            {
              label: '全本小抄',
              fullLabel: '汇总本课全部错题生成专属考前急救小抄',
              onClick: () => sendToInPageAi(
                '请读取本课完整 courses/' + courseSlug + '/mistakes.md 与 syllabus.md，将所有高频错点浓缩为「' + cLabel + ' · 考前 10 分钟急救小抄」，并调用 finals_update_doc 更新 cheatsheet。',
                { title: '全本小抄：' + cLabel }
              ),
            },
          ];
        }
        if (!activeQ) return [];
        const cLabel = currentCourse ? currentCourse.label : courseSlug;
        const chips = [];
        if (activeQ.type !== 'code' && castStatus && castStatus.frame) {
          chips.push({ label: '判手写图', fullLabel: activeQ.type === 'step' ? '逐行批改我的平板手写推导' : '核对我的平板演算草稿', accent: true, onClick: () => gradeTabletWithAi(null) });
        } else if (activeQ.type === 'code') {
          chips.push({ label: '审代码', fullLabel: '审查我的 C++17 代码、边界与复杂度', accent: true, onClick: () => sendToInPageAi('审查我当前的 C++17 代码：直指 bug、边界遗漏或时间/空间复杂度瓶颈，并给最简精准修复。') });
        } else {
          chips.push({ label: '讲透这题', fullLabel: '底层核心原理 + 破题第一步 + 简明解法', accent: true, onClick: () => sendToInPageAi('用极简结构讲透当前这道题：① 核心原理（≤3行）；② 题眼破题第一步；③ 最简解法（数理题 Python 验算）；④ 防坑口诀。') });
        }
        if (chips[0].label !== '讲透这题') {
          chips.push({ label: '讲透这题', fullLabel: '底层核心原理 + 破题第一步 + 简明解法', onClick: () => sendToInPageAi('用极简结构讲透当前这道题：① 核心原理（≤3行）；② 题眼破题第一步；③ 最简解法（数理题 Python 验算）；④ 防坑口诀。') });
        }
        chips.push({ label: '只给思路', fullLabel: '绝不剧透答案，只点破第一步切入点', onClick: () => sendToInPageAi('不要剧透最终答案：只告诉我本题考什么核心模型、第一步该列什么式子/写什么状态，以及一个关键易错点。') });
        chips.push({ label: '出变式题', fullLabel: '同考点微调参数/条件当场变式验证', onClick: () => sendToInPageAi('针对当前题目考点，出 1 道微调数字或边界条件的变式确认题考我（先别给答案，等我回复）。') });
        chips.push({ label: '易错排雷', fullLabel: '列出本题考场高频丢分陷阱与边界条件', onClick: () => sendToInPageAi('列出当前这道题在期末考试中最常见的 3 个丢分陷阱、符号/边界坑，以及对应的 5 秒自检方法。') });
        chips.push({ label: '秒杀验算', fullLabel: '特值法 / 量纲法 / 极端情况快速验算技巧', onClick: () => sendToInPageAi('教我考场上针对本题的快速验算或秒杀技巧（如特值代入、极限/边界检查、量纲核对或快速排除法）。') });
        chips.push({ label: '考点速览', fullLabel: '2 分钟串联本题所属章节高频考点与公式', onClick: () => sendToInPageAi('围绕当前题目考点及「' + cLabel + '」高频考点图谱做 2 分钟速览，串联必考公式与常见考法。', { title: '考点速览：' + (activeQ.topic || cLabel) }) });
        chips.push({ label: '考前小抄', fullLabel: '提炼本章节必背公式 + 大题标准 SOP', onClick: () => sendToInPageAi('为「' + cLabel + '」当前章节提炼高密度考前小抄（核心公式 + 大题 SOP + 排雷），按需调用 finals_update_doc 更新 cheatsheet。', { title: '考前小抄：' + cLabel }) });
        return chips;
      }, [tab, currentCourse, courseSlug, activeQ, activeMistake, castStatus, gradeTabletWithAi, runFreeTabletAiAction, sendToInPageAi]);""",
        ),
        (
            """      function renderDocTab(kind) {
        const isM = kind === 'mistakes', cLabel = currentCourse ? currentCourse.label : courseSlug;
        const content = currentCourse ? (isM ? currentCourse.mistakes : currentCourse.cheatsheet) : '';
        return h('div', { className: 'omf-stage-scroll' },
          h('div', { className: 'omf-wide-inner' },
            h('div', { className: 'omf-card' },
              h('div', { className: 'omf-meta-bar' },
                h('strong', { style: { fontSize: 15 } }, cLabel + (isM ? ' · 错题本' : ' · 考前急救小抄')),
                isM
                  ? h('button', {
                      className: 'omf-btn omf-btn-sm omf-btn-cta',
                      onClick: () => sendToInPageAi('请读取 courses/' + courseSlug + '/mistakes.md 中所有未斩杀错题，生成同考点变式题 JSON 写入 courses/' + courseSlug + '/mocks/mistakes-retest.json。', { title: '错题重刷：' + cLabel }),
                    }, 'AI 出错题变式')
                  : h('button', {
                      className: 'omf-btn omf-btn-sm omf-btn-cta',
                      onClick: () => sendToInPageAi('请结合 courses/' + courseSlug + '/syllabus.md 和 mistakes.md 刷新高密度一页纸急救小抄至 courses/' + courseSlug + '/cheatsheet.md。', { title: '刷新小抄：' + cLabel }),
                    }, 'AI 刷新小抄')
              ),
              h(RichText, { text: content })
            )
          )
        );
      }""",
            """      function renderDocTab(kind) {
        const cLabel = currentCourse ? currentCourse.label : courseSlug;
        const rawMd = currentCourse ? (currentCourse.mistakes || '') : '';
        const cntRed = parsedMistakes.filter(x => x.status === 'red').length;
        const cntYel = parsedMistakes.filter(x => x.status === 'yellow').length;
        const cntGrn = parsedMistakes.filter(x => x.status === 'green').length;

        // Group filtered mistakes cleanly by status / error tag / priority
        const groupedSections = (() => {
          const buckets = new Map();
          const pushTo = (k, label, tone, it) => {
            if (!buckets.has(k)) buckets.set(k, { key: k, label, tone, items: [] });
            buckets.get(k).items.push(it);
          };
          if (mistakeGroupBy === 'status') {
            const order = [['red', '待重做', 'red'], ['yellow', '待复测', 'amber'], ['green', '已斩杀', 'green']];
            order.forEach(([sk, sl, tn]) => {
              filteredMistakes.filter(x => x.status === sk).forEach(it => pushTo(sk, sl, tn, it));
            });
          } else if (mistakeGroupBy === 'priority') {
            ['P0', 'P1', 'P2'].forEach((pk) => {
              const tn = pk === 'P0' ? 'red' : (pk === 'P1' ? 'amber' : 'muted');
              filteredMistakes.filter(x => (x.priority || 'P1') === pk).forEach(it => pushTo(pk, pk + ' 考点', tn, it));
            });
          } else {
            filteredMistakes.forEach(it => pushTo(it.tag || '未分类', it.tag || '未分类', 'brand', it));
          }
          return Array.from(buckets.values());
        })();

        const activeIdx = activeMistake ? filteredMistakes.findIndex(x => x.id === activeMistake.id) : -1;
        const stepMistake = (delta) => {
          if (!filteredMistakes.length) return;
          const next = (activeIdx < 0 ? 0 : activeIdx) + delta;
          if (next >= 0 && next < filteredMistakes.length) {
            setSelectedMistakeId(filteredMistakes[next].id);
            setMistakeHideSol(false);
            setMistakeDelConfirm('');
          }
        };

        if (mistakeShowRaw) {
          return h('div', { className: 'omf-mk-shell', style: { flexDirection: 'column' } },
            h('div', { className: 'omf-ide-bar' },
              h('strong', { style: { fontSize: 12.5 } }, cLabel + ' · mistakes.md 原文'),
              h('button', { className: 'omf-btn omf-btn-sm', onClick: () => setMistakeShowRaw(false) }, '返回结构化视图')
            ),
            h('div', { className: 'omf-stage-scroll' },
              h('div', { className: 'omf-wide-inner' }, h('div', { className: 'omf-card' }, h(RichText, { text: rawMd })))
            )
          );
        }

        if (!parsedMistakes.length) {
          const otherWithMistakes = (wsState && Array.isArray(wsState.courses) ? wsState.courses : []).filter(c => c.slug !== courseSlug && c.mistakeCounts && c.mistakeCounts.total > 0);
          return h('div', { className: 'omf-stage-scroll', style: { display: 'flex', alignItems: 'center', justifyContent: 'center' } },
            h('div', { className: 'omf-mk-empty' },
              h('div', { className: 'omf-mk-empty-ic' }, h(Icon, { name: 'check', size: 20 })),
              h('div', { style: { fontSize: 15, fontWeight: 600 } }, cLabel + ' · 暂无错题'),
              h('div', { style: { fontSize: 12.5, color: 'var(--omf-muted)', lineHeight: 1.6, maxWidth: 340 } },
                '在「无题」页投屏拍题点「收进错题」，或在「刷题」页答错时，错题会按状态、错因标签与考频自动归档到这里。'
              ),
              otherWithMistakes.length > 0 ? h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center', marginTop: 2 } },
                otherWithMistakes.map(oc =>
                  h('button', {
                    key: oc.slug,
                    className: 'omf-btn omf-btn-sm omf-btn-brand',
                    onClick: () => setCourseSlug(oc.slug),
                  }, '查看 ' + oc.short + ' 错题 (' + oc.mistakeCounts.total + ') →')
                )
              ) : null,
              h('div', { style: { display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap', justifyContent: 'center' } },
                h('button', { className: 'omf-btn omf-btn-sm omf-btn-cta', onClick: () => setTab('tablet') }, h(Icon, { name: 'tablet', size: 13 }), '去无题模式'),
                h('button', { className: 'omf-btn omf-btn-sm', onClick: () => setTab('drill') }, h(Icon, { name: 'play', size: 12 }), '去本课刷题'),
                h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: () => setMistakeShowRaw(true) }, '查看原文')
              )
            )
          );
        }

        const isMkRailPinned = prefs.sidebarMode === 'pinned';
        const toggleMkPinMode = () => {
          const nextPinned = !isMkRailPinned;
          omfPrefs.set({ sidebarMode: nextPinned ? 'pinned' : 'hover' });
          if (!nextPinned) setRailHoverOpen(false);
          showToast(nextPinned ? '已固定左侧错题栏' : '已切回鼠标悬停自动展开模式');
        };
        const mkStatusTabs = [
          { key: 'all', label: '全部', count: parsedMistakes.length, tone: '' },
          { key: 'red', label: '重做', count: cntRed, tone: 'red' },
          { key: 'yellow', label: '复测', count: cntYel, tone: 'amber' },
          { key: 'green', label: '斩杀', count: cntGrn, tone: 'green' },
        ];
        const vnumClsFor = (st) => st === 'green' ? 'correct' : (st === 'yellow' ? 'rescued' : 'wrong');

        const mkExpandedPanel = h('aside', {
          className: 'omf-rail' + (isMkRailPinned ? '' : (' omf-rail-flyout' + (railHoverOpen ? ' open' : ''))),
          'aria-label': '错题目录侧栏',
        },
          // Top 44px Header: Search input + Pin button (1:1 aligned with 刷题 rail!)
          h('div', { className: 'omf-rail-top' },
            h('div', { className: 'omf-mk-search-wrap', style: { flex: 1, minWidth: 0 } },
              h('input', {
                className: 'omf-mk-search',
                type: 'text',
                placeholder: '搜索编号 / 考点 / 错因…',
                value: mistakeSearch,
                onFocus: () => { railSelectLockRef.current = true; setRailHoverOpen(true); },
                onBlur: () => {
                  railSelectLockRef.current = false;
                  if (!isMkRailPinned && railHostRef.current && !railHostRef.current.matches(':hover')) {
                    scheduleCloseRailHover();
                  }
                },
                onChange: (e) => setMistakeSearch(e.target.value),
              }),
              mistakeSearch ? h('button', { className: 'omf-mk-search-clr', onClick: () => setMistakeSearch(''), title: '清空' }, '×') : null
            ),
            h('button', {
              className: 'omf-btn omf-btn-sm omf-btn-ghost omf-pin-btn' + (isMkRailPinned ? ' pinned' : ''),
              onClick: toggleMkPinMode,
              title: isMkRailPinned ? '取消固定（恢复鼠标移入自动展开、移出自动收起）' : '固定展开侧栏（默认悬停自动展开）',
              style: { width: 28, padding: 0, flexShrink: 0 },
            }, h(Icon, { name: 'pin', size: 14 }))
          ),

          // Linear / Arc Clean Underline Status Tabs (1:1 matching 刷题 omf-btabs!)
          h('div', { className: 'omf-btabs', role: 'tablist' },
            mkStatusTabs.map(t =>
              h('button', {
                key: t.key, role: 'tab', 'aria-selected': mistakeStatusFilter === t.key,
                className: 'omf-btab' + (mistakeStatusFilter === t.key ? ' active' : ''),
                onClick: () => setMistakeStatusFilter(t.key),
              },
                h('span', null, t.label),
                h('span', { className: 'omf-btab-cnt' }, t.count)
              )
            )
          ),

          // Tab Body (exact same omf-btab-body + omf-rail-subbar + omf-rail-list + omf-rail-foot!)
          h('div', { className: 'omf-btab-body' },
            h('div', { className: 'omf-rail-subbar' },
              h('div', { className: 'omf-filter-links' },
                [['status', '按状态'], ['tag', '按错因'], ['priority', '按考频']].map(([gk, gl]) =>
                  h('button', { key: gk, className: 'omf-flink' + (mistakeGroupBy === gk ? ' active' : ''), onClick: () => setMistakeGroupBy(gk) }, gl)
                )
              ),
              h('button', {
                className: 'omf-switch-btn' + (mistakeHideSol ? ' on' : ''),
                onClick: () => setMistakeHideSol(v => !v),
                title: '遮住核心解法与防坑口诀，用于独立重做自测',
              },
                h('span', null, '遮解'),
                h('span', { className: 'omf-switch-track' }, h('span', { className: 'omf-switch-thumb' }))
              )
            ),

            mistakeTagStats.length > 1 ? h('div', { className: 'omf-mk-tags-bar' },
              h('button', {
                className: 'omf-mk-tag-chip' + (mistakeTagFilter === 'all' ? ' active' : ''),
                onClick: () => setMistakeTagFilter('all'),
              }, '全部'),
              mistakeTagStats.map(ts =>
                h('button', {
                  key: ts.tag,
                  className: 'omf-mk-tag-chip' + (mistakeTagFilter === ts.tag ? ' active' : ''),
                  onClick: () => setMistakeTagFilter(mistakeTagFilter === ts.tag ? 'all' : ts.tag),
                }, ts.tag + ' ' + ts.count)
              )
            ) : null,

            h('div', { className: 'omf-rail-list' },
              !filteredMistakes.length
                ? h('div', { style: { padding: 24, textAlign: 'center', fontSize: 12, color: 'var(--omf-dim)' } }, '当前筛选下暂无错题')
                : groupedSections.map(sec =>
                    h('div', { key: sec.key, className: 'omf-mk-group' },
                      h('div', { className: 'omf-mk-group-hd' },
                        sec.tone && sec.tone !== 'brand' && sec.tone !== 'muted' ? h('span', { className: 'omf-mk-dot ' + sec.tone }) : null,
                        h('span', null, sec.label),
                        h('span', { className: 'omf-mk-group-cnt' }, String(sec.items.length))
                      ),
                      sec.items.map(it => {
                        const isSel = activeMistake && activeMistake.id === it.id;
                        const stCls = vnumClsFor(it.status);
                        return h('button', {
                          key: it.id,
                          className: 'omf-qrow' + (isSel ? ' active' : ''),
                          onClick: () => { setSelectedMistakeId(it.id); setMistakeHideSol(false); setMistakeDelConfirm(''); },
                        },
                          h('span', { className: 'omf-qstatus ' + stCls },
                            it.status === 'green' ? h(Icon, { name: 'check', size: 9 }) : (it.status === 'red' ? h(Icon, { name: 'close', size: 9 }) : null)
                          ),
                          h('div', { style: { flex: 1, minWidth: 0 } },
                            h('div', { className: 'omf-qrow-title' }, it.title),
                            h('div', { className: 'omf-qrow-meta' },
                              h('span', null, it.id),
                              it.priority ? h('span', { className: 'omf-mk-prio ' + it.priority.toLowerCase() }, it.priority) : null,
                              h('span', { style: { marginLeft: 'auto', maxWidth: 86, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, it.tag)
                            )
                          )
                        );
                      })
                    )
                  )
            ),

            h('div', { className: 'omf-rail-foot' },
              h('div', { className: 'omf-prog-track' },
                h('div', { className: 'omf-prog-fill', style: { width: (parsedMistakes.length ? (cntGrn / parsedMistakes.length) * 100 : 0) + '%' } })
              ),
              h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--omf-dim)', fontFamily: 'var(--omf-mono)' } },
                h('span', null, '已斩杀 ' + cntGrn + '/' + parsedMistakes.length),
                h('span', null, '待重做 ' + cntRed + ' · 复测 ' + cntYel)
              ),
              h('button', {
                className: 'omf-btn omf-btn-sm',
                onClick: () => sendToInPageAi('请读取本课 courses/' + courseSlug + '/mistakes.md 中所有未斩杀错题，生成一套同考点变式复测卷并调用 finals_publish_quiz 推送到刷题页。', { title: '错题变式卷：' + cLabel }),
              }, h(Icon, { name: 'sparkles', size: 12 }), 'AI 生成错题复测卷')
            )
          )
        );

        const mkRailEl = isMkRailPinned
          ? h('div', { ref: railHostRef, className: 'omf-rail-host pinned' }, mkExpandedPanel)
          : h('div', {
              ref: railHostRef,
              className: 'omf-rail-host auto' + (railHoverOpen ? ' open' : ''),
              onMouseEnter: openRailHover,
              onMouseLeave: scheduleCloseRailHover,
            },
              h('aside', { className: 'omf-rail-slim', 'aria-label': '折叠错题侧栏（悬停自动展开）' },
                h('button', {
                  className: 'omf-vtab' + (mistakeStatusFilter === 'all' ? ' active' : ''),
                  title: '全部错题（' + parsedMistakes.length + ' 道）',
                  onClick: () => setMistakeStatusFilter('all'),
                }, h(Icon, { name: 'grid', size: 15 })),
                [
                  ['red', '待重做（' + cntRed + ' 道）', 'red'],
                  ['yellow', '待复测（' + cntYel + ' 道）', 'amber'],
                  ['green', '已斩杀（' + cntGrn + ' 道）', 'green'],
                ].map(([sk, title, tone]) =>
                  h('button', {
                    key: sk,
                    className: 'omf-vtab' + (mistakeStatusFilter === sk ? ' active' : ''),
                    title,
                    onClick: () => setMistakeStatusFilter(mistakeStatusFilter === sk ? 'all' : sk),
                  }, h('span', { className: 'omf-mk-dot ' + tone, style: { width: 8, height: 8 } }))
                ),
                h('div', { className: 'omf-vsep' }),
                filteredMistakes.map((it, idx) => {
                  const isSel = activeMistake && activeMistake.id === it.id;
                  return h('button', {
                    key: it.id,
                    className: 'omf-vnum ' + vnumClsFor(it.status) + (isSel ? ' active' : ''),
                    title: it.id + ' · ' + it.title + '（' + it.statusLabel + '）',
                    onClick: () => { setSelectedMistakeId(it.id); setMistakeHideSol(false); setMistakeDelConfirm(''); },
                  }, String(idx + 1));
                }),
                h('div', { style: { marginTop: 'auto' } },
                  h('button', {
                    className: 'omf-vtab' + (mistakeHideSol ? ' active' : ''),
                    onClick: () => setMistakeHideSol(v => !v),
                    title: mistakeHideSol ? '显示核心解法' : '遮住解法重做自测',
                  }, h(Icon, { name: 'eye', size: 14 }))
                )
              ),
              mkExpandedPanel
            );

        return h('div', { className: 'omf-drill-shell' },
          mkRailEl,

          // Right Focused Single-Mistake Stage (42px aligned header + layered cards + Anki mask)
          h('div', { className: 'omf-mk-main' },
            h('div', { className: 'omf-ide-bar' },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 } },
                activeMistake ? h('span', { className: 'omf-mk-id-lg' }, activeMistake.id) : null,
                filteredMistakes.length > 0 ? h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: 2 } },
                  h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', disabled: activeIdx <= 0, onClick: () => stepMistake(-1), style: { width: 24, padding: 0 }, title: '上一道错题' }, h(Icon, { name: 'left', size: 12 })),
                  h('span', { style: { fontSize: 11.5, color: 'var(--omf-dim)', fontFamily: 'var(--omf-mono)', padding: '0 3px' } }, (activeIdx >= 0 ? activeIdx + 1 : 1) + '/' + filteredMistakes.length),
                  h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', disabled: activeIdx < 0 || activeIdx >= filteredMistakes.length - 1, onClick: () => stepMistake(1), style: { width: 24, padding: 0 }, title: '下一道错题' }, h(Icon, { name: 'right', size: 12 }))
                ) : null
              ),
              activeMistake ? h('div', { style: { display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 } },
                h('div', { className: 'omf-seg', title: '切换本题掌握状态（自动同步至 mistakes.md）' },
                  [
                    ['red', '待重做'],
                    ['yellow', '待复测'],
                    ['green', '已斩杀'],
                  ].map(([sk, sl]) =>
                    h('button', {
                      key: sk,
                      disabled: mistakeMutBusy,
                      className: 'omf-seg-btn' + (activeMistake.status === sk ? ' active' : ''),
                      style: { height: 22, padding: '0 7px', fontSize: 11 },
                      onClick: () => activeMistake.status !== sk && setMistakeStatus(activeMistake.id, sk),
                    }, h('span', { className: 'omf-mk-dot ' + (sk === 'green' ? 'green' : (sk === 'yellow' ? 'amber' : 'red')) }), sl)
                  )
                ),
                h('button', {
                  className: 'omf-btn omf-btn-sm ' + (mistakeHideSol ? 'omf-btn-brand' : 'omf-btn-ghost'),
                  onClick: () => setMistakeHideSol(v => !v),
                  title: '遮住核心解法与防坑口诀，用于独立重做自测',
                }, h(Icon, { name: 'eye', size: 12 }), mistakeHideSol ? '显示解法' : '遮住重做'),
                h('button', {
                  className: 'omf-btn omf-btn-sm omf-btn-ghost',
                  onClick: () => setMistakeShowRaw(true),
                  title: '查看完整 mistakes.md 原文',
                  style: { fontSize: 11 },
                }, '原文'),
                mistakeDelConfirm === activeMistake.id
                  ? h('button', {
                      className: 'omf-btn omf-btn-sm omf-btn-red',
                      disabled: mistakeMutBusy,
                      onClick: () => removeMistake(activeMistake.id),
                    }, '确认删除')
                  : h('button', {
                      className: 'omf-btn omf-btn-sm omf-btn-ghost',
                      style: { width: 24, padding: 0, color: 'var(--omf-dim)' },
                      title: '删除这道错题',
                      onClick: () => setMistakeDelConfirm(activeMistake.id),
                    }, h(Icon, { name: 'trash', size: 12 }))
              ) : null
            ),

            activeMistake ? h('div', { className: 'omf-mk-detail-scroll' },
              h('div', { className: 'omf-mk-detail-inner' },
                // Layered Header
                h('div', { className: 'omf-mk-hero' },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
                    activeMistake.chapter ? h('span', { className: 'omf-chip' }, activeMistake.chapter) : null,
                    h('span', { className: 'omf-chip ' + (activeMistake.priority === 'P0' ? 'p0' : '') }, activeMistake.priority),
                    h('span', { className: 'omf-chip' }, activeMistake.tag),
                    activeMistake.source ? h('span', { style: { fontSize: 11.5, color: 'var(--omf-dim)', marginLeft: 'auto' } }, activeMistake.source) : null
                  ),
                  h('h2', { className: 'omf-mk-title' }, activeMistake.title)
                ),

                // Layer 1: 题干
                activeMistake.prompt ? h('section', { className: 'omf-mk-sec' },
                  h('div', { className: 'omf-mk-sec-hd' }, '题目原干'),
                  h('div', { className: 'omf-mk-sec-body' }, h(RichText, { text: activeMistake.prompt }))
                ) : null,

                // Layer 2: 我的错点
                activeMistake.myError ? h('section', { className: 'omf-mk-sec err' },
                  h('div', { className: 'omf-mk-sec-hd' }, '我的失分点'),
                  h('div', { className: 'omf-mk-sec-body' }, h(RichText, { text: activeMistake.myError }))
                ) : null,

                // Layer 3: 核心解法 (supports Anki-style self-test mask!)
                activeMistake.solution ? h('section', { className: 'omf-mk-sec' },
                  h('div', { className: 'omf-mk-sec-hd' }, '核心解法'),
                  mistakeHideSol
                    ? h('button', { className: 'omf-mk-mask-btn', onClick: () => setMistakeHideSol(false) },
                        h(Icon, { name: 'eye', size: 14 }),
                        h('span', null, '解法已遮盖 · 独立推完后点击核对答案')
                      )
                    : h('div', { className: 'omf-mk-sec-body' }, h(RichText, { text: activeMistake.solution }))
                ) : null,

                // Layer 4: 防坑法则
                activeMistake.trapRule && !mistakeHideSol ? h('section', { className: 'omf-mk-sec trap' },
                  h('div', { className: 'omf-mk-sec-hd' }, '考场防坑法则'),
                  h('div', { className: 'omf-mk-sec-body' }, h(RichText, { text: activeMistake.trapRule }))
                ) : null,

                // Bottom single-mistake AI action footer
                h('div', { className: 'omf-mk-foot-actions' },
                  h('button', {
                    className: 'omf-btn omf-btn-sm omf-btn-cta',
                    onClick: () => sendToInPageAi('只针对当前这道错题（' + activeMistake.id + ' ' + activeMistake.title + '），帮我重新讲透错因与最简标准解法。', { title: '重讲：' + activeMistake.id }),
                  }, h(Icon, { name: 'sparkles', size: 12 }), 'AI 重讲本题'),
                  h('button', {
                    className: 'omf-btn omf-btn-sm',
                    onClick: () => sendToInPageAi('只针对当前这道错题（' + activeMistake.id + ' ' + activeMistake.title + '），出 1 道同考点变式验证题考我（先别公布答案，等我回复）。', { title: '复测：' + activeMistake.id }),
                  }, '同考点变式复测'),
                  activeMistake.status !== 'green' ? h('button', {
                    className: 'omf-btn omf-btn-sm',
                    style: { marginLeft: 'auto', color: 'var(--omf-green)' },
                    disabled: mistakeMutBusy,
                    onClick: () => setMistakeStatus(activeMistake.id, activeMistake.status === 'red' ? 'yellow' : 'green'),
                  }, h(Icon, { name: 'check', size: 12 }), activeMistake.status === 'red' ? '标为待复测' : '标为已斩杀') : null
                )
              )
            ) : null
          )
        );
      }""",
        ),
        (
            """        // Single 48px Minimalist Top Bar
        h('header', { className: 'omf-topbar' },
          h('div', { className: 'omf-top-left' },
            h('div', { className: 'omf-seg' },
              (wsState ? wsState.courses : []).map(c =>
                h('button', {
                  key: c.slug,
                  className: 'omf-seg-btn' + (c.slug === courseSlug ? ' active' : ''),
                  onClick: () => {
                    setCourseSlug(c.slug);
                    if (c.quizzes && c.quizzes.length) {
                      setSelectedQuizFile(c.quizzes[0].file);
                    } else {
                      if (wsState && wsState.starterQuiz && selectedQuizFile !== wsState.starterQuiz.file) {
                        setSelectedQuizFile(wsState.starterQuiz.file);
                      }
                      // Smart jump inside mixed starter pack to matching course question!
                      const matchIdx = questions.findIndex(q => q.courseSlug === c.slug);
                      if (matchIdx >= 0) { setTypeTab('all'); setQIndex(matchIdx); }
                    }
                  },
                }, c.short, c.mistakeCounts.red > 0 ? h('span', { className: 'omf-pill-num' }, c.mistakeCounts.red) : null)
              ),
              h('button', { className: 'omf-seg-btn', onClick: openAddCourseModal, title: '新增复习科目', style: { padding: '0 7px' } }, h(Icon, { name: 'plus', size: 13 }))
            )
          ),

          h('div', { className: 'omf-top-center' },
            h('div', { className: 'omf-seg' },
              [
                ['drill', '刷题'],
                ['tablet', '无题'],
                ['learn', '速览'],
                ['syllabus', '考点'],
                ['mistakes', '错题' + (currentCourse && currentCourse.mistakeCounts.total ? ' ' + currentCourse.mistakeCounts.total : '')],
                ['cheatsheet', '小抄'],
              ].map(([tk, tl]) =>
                h('button', {
                  key: tk,
                  className: 'omf-seg-btn' + (tab === tk ? ' active' : ''),
                  onClick: () => setTab(tk),
                  title: tk === 'tablet' ? '无题模式：无需预设题目，直接投屏平板上的 PDF/手写题让 AI 批改或互动' : undefined,
                }, tl, tk === 'tablet' && hasTabletLiveOrFrame ? h('span', { className: 'omf-tab-live-dot' }) : null)
              )
            )
          ),""",
            """        // Single 48px Minimalist Top Bar (无题为主页且隐藏学科栏；顶栏精简为「无题 · 刷题 · 错题」三栏)
        h('header', { className: 'omf-topbar' },
          h('div', { className: 'omf-top-left' },
            tab !== 'tablet' ? h('div', { className: 'omf-seg' },
              (wsState ? wsState.courses : []).map(c =>
                h('button', {
                  key: c.slug,
                  className: 'omf-seg-btn' + (c.slug === courseSlug ? ' active' : ''),
                  onClick: () => {
                    setCourseSlug(c.slug);
                    if (c.quizzes && c.quizzes.length) {
                      setSelectedQuizFile(c.quizzes[0].file);
                    } else {
                      if (wsState && wsState.starterQuiz && selectedQuizFile !== wsState.starterQuiz.file) {
                        setSelectedQuizFile(wsState.starterQuiz.file);
                      }
                      // Smart jump inside mixed starter pack to matching course question!
                      const matchIdx = questions.findIndex(q => q.courseSlug === c.slug);
                      if (matchIdx >= 0) { setTypeTab('all'); setQIndex(matchIdx); }
                    }
                  },
                }, c.short, c.mistakeCounts.red > 0 ? h('span', { className: 'omf-pill-num' }, c.mistakeCounts.red) : null)
              ),
              h('button', { className: 'omf-seg-btn', onClick: openAddCourseModal, title: '新增复习科目', style: { padding: '0 7px' } }, h(Icon, { name: 'plus', size: 13 }))
            ) : null
          ),

          h('div', { className: 'omf-top-center' },
            h('div', { className: 'omf-seg' },
              [
                ['tablet', '无题'],
                ['drill', '刷题'],
                ['mistakes', '错题' + (wsState && wsState.totalPendingMistakes ? ' ' + wsState.totalPendingMistakes : '')],
              ].map(([tk, tl]) =>
                h('button', {
                  key: tk,
                  className: 'omf-seg-btn' + (tab === tk ? ' active' : ''),
                  onClick: () => {
                    if (tk === 'mistakes' && currentCourse && (!currentCourse.mistakeCounts || currentCourse.mistakeCounts.total === 0) && wsState && Array.isArray(wsState.courses)) {
                      const firstWith = wsState.courses.find(c => c.mistakeCounts && c.mistakeCounts.total > 0);
                      if (firstWith) setCourseSlug(firstWith.slug);
                    }
                    setTab(tk);
                  },
                  title: tk === 'tablet'
                    ? '无题模式（主页）：不限学科，直接投屏或提问，AI 统一支持批改、精讲、考点速览与急救小抄'
                    : (tk === 'drill' ? '按学科结构化刷题与模拟测验' : '按学科管理错题本，一键出变式题或生成考前小抄'),
                }, tl, tk === 'tablet' && hasTabletLiveOrFrame ? h('span', { className: 'omf-tab-live-dot' }) : null)
              )
            )
          ),""",
        ),
        (
            """              : tab === 'drill' ? renderDrillTab()
              : tab === 'tablet' ? renderTabletTab()
              : tab === 'learn' ? renderLearnTab()
              : tab === 'syllabus' ? renderSyllabusTab()
              : tab === 'mistakes' ? renderDocTab('mistakes')
              : renderDocTab('cheatsheet')""",
            """              : tab === 'tablet' ? renderTabletTab()
              : tab === 'drill' ? renderDrillTab()
              : renderDocTab('mistakes')""",
        ),
        # Compact 2-column rich starter chips in AI Drawer empty state (with hover tooltips)
        (
            """                quickChips && quickChips.length ? h('div', { className: 'omf-ai-starters' },
                  quickChips.map((chip, ci) =>
                    h('button', {
                      key: ci, className: 'omf-ai-starter' + (chip.accent ? ' accent' : ''), disabled: aiState.running, onClick: chip.onClick,
                    },
                      h('span', { className: 'omf-ai-starter-dot' + (chip.accent ? ' accent' : '') }),
                      h('span', { className: 'omf-ai-starter-body' },
                        h('span', { className: 'omf-ai-starter-label' }, chip.label || chip.fullLabel),
                        chip.fullLabel && chip.fullLabel !== chip.label ? h('span', { className: 'omf-ai-starter-desc' }, chip.fullLabel) : null
                      ),
                      h('span', { className: 'omf-ai-starter-arrow' }, h(Icon, { name: 'right', size: 13 }))
                    )
                  )
                ) : null""",
            """                quickChips && quickChips.length ? h('div', { className: 'omf-ai-starters omf-ai-starters-grid' },
                  quickChips.map((chip, ci) =>
                    h('button', {
                      key: ci,
                      className: 'omf-ai-starter omf-ai-starter-compact' + (chip.accent ? ' accent' : ''),
                      disabled: aiState.running,
                      onClick: chip.onClick,
                      title: chip.fullLabel || chip.label,
                    },
                      h('span', { className: 'omf-ai-starter-dot' + (chip.accent ? ' accent' : '') }),
                      h('span', { className: 'omf-ai-starter-label' }, chip.label || chip.fullLabel)
                    )
                  )
                ) : null""",
        ),
        (
            "'已自动读取当前题干、作答草稿与判题结果，无需复制粘贴，直接问我就好。'",
            "'已自动绑定当前这一道题的上下文，直接点击下方快捷项或输入提问即可。'",
        ),
        (
            "'不限学科、自动附上当前平板投屏画面——可直接读图批改、讲透考点、一键生成考点速览与考前急救小抄，或自动归类收进错题本。'",
            "'不限学科、实时附图——点下方快捷项或直接提问即可。'",
        ),
        # Remove duplicate '平板投屏' button inside question card header (keep single unified '投屏' button in top-right bar!)
        (
            """                  activeQ.type !== 'code' ? h('button', {
                    className: 'omf-btn omf-btn-sm ' + (castSplitOpen ? 'omf-btn-brand' : ''),
                    onClick: () => setCastSplitOpen(o => !o),
                    title: '打开/收起平板投屏（支持 USB 直连、局域网无线直采、投影窗口捕获与扫码手写纸）',
                  }, h(Icon, { name: 'tablet', size: 13 }), castSplitOpen ? '收起投屏' : '平板投屏') : null,
""",
            "",
        ),
        (
            "点上方「平板投屏」即可接入并让 AI 读图判题",
            "点右上角「投屏」即可接入并让 AI 读图判题",
        ),
        # Remove Hint & Emergency Rescue Card UI from the 刷题 (drill) page (both theory & C++17 lab views)
        (
            """            // Progressive Hints
            activeA.hintsShown > 0 && Array.isArray(activeQ.hints) ? h('div', { style: { marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 } },
              activeQ.hints.slice(0, activeA.hintsShown).map((ht, hi) =>
                h('div', { key: hi, style: { padding: '8px 11px', borderRadius: 8, borderLeft: '3px solid var(--omf-amber)', background: 'var(--omf-bg)', fontSize: 13 } },
                  h(RichText, { text: '**提示 ' + (hi + 1) + '**：' + ht })
                )
              )
            ) : null,

            // Action Footer
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--omf-border)' } },
              h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
                Array.isArray(activeQ.hints) && activeA.hintsShown < activeQ.hints.length && (!isExamMode || submitted)
                  ? h('button', { className: 'omf-btn omf-btn-sm', onClick: () => updateA(activeQ.id, { hintsShown: activeA.hintsShown + 1 }, activeQ.starterCode) }, h(Icon, { name: 'lightbulb', size: 13 }), '提示 (' + activeA.hintsShown + '/' + activeQ.hints.length + ')') : null,
                !isExamMode && !activeRevealed
                  ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-red', onClick: () => updateA(activeQ.id, (cur) => evaluate(activeQ, { ...cur, gaveUp: true, rubricTouched: true, showEmergency: true }), activeQ.starterCode) }, '不会 · 看急救卡') : null,
                !isExamMode && !activeRevealed && (activeQ.type === 'multi' || (activeQ.type === 'single' && !instantGrade))
                  ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-cta', onClick: () => updateA(activeQ.id, (cur) => { const g = evaluate(activeQ, cur); if (g.status !== 'correct') g.showEmergency = true; return g; }) }, '提交') : null
              ),
              h('div', { style: { display: 'flex', gap: 6 } },
                h('button', { className: 'omf-btn omf-btn-sm', disabled: qIndex === 0, onClick: () => goDelta(-1) }, h(Icon, { name: 'left', size: 13 }), '上一题'),
                h('button', { className: 'omf-btn omf-btn-sm omf-btn-cta', disabled: qIndex >= questions.length - 1, onClick: () => goDelta(1) }, '下一题', h(Icon, { name: 'right', size: 13 }))
              )
            )
          ),

          activeRevealed ? (
            activeA.status === 'correct' && !activeA.showEmergency && !isExamMode
              ? h('div', { style: { padding: '10px 14px', borderRadius: 10, border: '1px solid rgba(78, 209, 126, 0.35)', background: 'var(--omf-green-soft)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
                  h(RichText, { text: '**通过。**' + (em.trapRule ? ' 防坑：' + em.trapRule : '') }),
                  h('div', { style: { display: 'flex', gap: 6 } },
                    h('button', { className: 'omf-btn omf-btn-sm', onClick: () => updateA(activeQ.id, { showEmergency: true }, activeQ.starterCode) }, '展开详解'),
                    qIndex < questions.length - 1 ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-cta', onClick: () => goDelta(1) }, '下一题') : null
                  )
                )
              : renderEmergencyBlock(activeQ, activeA)
          ) : null""",
            """            // Clean Action Footer (no hint / emergency card clutter)
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--omf-border)' } },
              h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
                !isExamMode && !activeRevealed && (activeQ.type === 'multi' || (activeQ.type === 'single' && !instantGrade))
                  ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-cta', onClick: () => updateA(activeQ.id, (cur) => evaluate(activeQ, cur)) }, '提交') : null
              ),
              h('div', { style: { display: 'flex', gap: 6 } },
                h('button', { className: 'omf-btn omf-btn-sm', disabled: qIndex === 0, onClick: () => goDelta(-1) }, h(Icon, { name: 'left', size: 13 }), '上一题'),
                h('button', { className: 'omf-btn omf-btn-sm omf-btn-cta', disabled: qIndex >= questions.length - 1, onClick: () => goDelta(1) }, '下一题', h(Icon, { name: 'right', size: 13 }))
              )
            )
          ),

          activeRevealed && activeA.status !== 'pending' ? h('div', {
            style: {
              padding: '10px 14px', borderRadius: 10,
              border: '1px solid ' + (activeA.status === 'correct' ? 'rgba(78, 209, 126, 0.35)' : 'rgba(242, 90, 90, 0.35)'),
              background: activeA.status === 'correct' ? 'var(--omf-green-soft)' : 'var(--omf-red-soft)',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap',
            },
          },
            h('span', { style: { fontSize: 13, fontWeight: 600, color: activeA.status === 'correct' ? 'var(--omf-green)' : 'var(--omf-red)' } },
              activeA.status === 'correct' ? '✓ 回答正确' : '✕ 回答有误 · 可在右侧 AI 助教继续讲解'
            ),
            h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
              activeA.status !== 'correct' ? (
                autoSavedIds[activeQ.id]
                  ? h('span', { className: 'omf-chip ac', style: { display: 'inline-flex', alignItems: 'center', gap: 4 } }, h(Icon, { name: 'check', size: 11 }), '已入错题库')
                  : h('button', { className: 'omf-btn omf-btn-sm', onClick: syncResultToFiles }, h(Icon, { name: 'save', size: 12 }), '记入错题本')
              ) : null,
              activeA.status !== 'correct' ? h('button', {
                className: 'omf-btn omf-btn-sm',
                onClick: () => sendToInPageAi('这道题我做错了，请结合我的作答简明讲透核心考点与正确解法。', { title: '错题精讲：' + (activeQ.topic || activeQ.id) }),
              }, h(Icon, { name: 'sparkles', size: 12 }), 'AI 精讲') : null,
              qIndex < questions.length - 1 ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-cta', onClick: () => goDelta(1) }, '下一题') : null
            )
          ) : null""",
        ),
        (
            """                  activeA.hintsShown > 0 && Array.isArray(activeQ.hints) ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
                    activeQ.hints.slice(0, activeA.hintsShown).map((ht, hi) =>
                      h('div', { key: hi, style: { padding: '8px 11px', borderRadius: 8, borderLeft: '3px solid var(--omf-amber)', background: 'var(--omf-surface)', fontSize: 13 } },
                        h(RichText, { text: '**提示 ' + (hi + 1) + '**：' + ht })
                      )
                    )
                  ) : null,

                  activeRevealed ? renderEmergencyBlock(activeQ, activeA) : null
                ),

                // Exact Matrix Left Footer (题目列表 | 上一题 · x/n · 下一题)
                h('div', { className: 'omf-mx-foot' },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
                    h('button', { className: 'omf-btn omf-btn-sm', onClick: () => setRailHoverOpen(o => !o) }, h(Icon, { name: 'list', size: 13 }), '题目列表'),
                    Array.isArray(activeQ.hints) && activeA.hintsShown < activeQ.hints.length
                      ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: () => updateA(activeQ.id, { hintsShown: activeA.hintsShown + 1 }, activeInitCode) }, h(Icon, { name: 'lightbulb', size: 13 }), '提示') : null,
                    !isExamMode && !activeRevealed
                      ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', style: { color: 'var(--omf-amber)' }, onClick: () => updateA(activeQ.id, (cur) => evaluate(activeQ, { ...cur, gaveUp: true, showEmergency: true }), activeInitCode) }, '急救卡') : null
                  ),""",
            """                ),

                // Exact Matrix Left Footer (题目列表 | 上一题 · x/n · 下一题)
                h('div', { className: 'omf-mx-foot' },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
                    h('button', { className: 'omf-btn omf-btn-sm', onClick: () => setRailHoverOpen(o => !o) }, h(Icon, { name: 'list', size: 13 }), '题目列表')
                  ),""",
        ),
        (
            "showToast((res && res.verdict) || '未通过，可查看右侧评测输出或左侧急救卡');",
            "showToast((res && res.verdict) || '未通过，可查看右侧评测输出或问 AI 助教');",
        ),
        # Polish 无题模式 idle header & hero banner (discipline-agnostic copy + 1-click screenshot upload button!)
        (
            ": (isLanRunning ? '扫码手写纸就绪' : '平板投屏'));",
            ": (isLanRunning ? '扫码手写纸就绪' : (freeMode ? '无题画布 · 等待投屏' : '平板投屏')));",
        ),
        (
            """          !isOverlay && freeMode ? h('div', { className: 'omf-free-cast-intro' },
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
              h('div', { style: { fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 7 } },
                h(Icon, { name: 'tablet', size: 15 }),
                h('span', null, '无题模式')
              ),
              h('div', { style: { fontSize: 12, color: 'var(--omf-muted)', lineHeight: 1.55 } },
                '无需在电脑端加载题干。把平板上的 PDF 习题、GoodNotes 笔记、作业纸或内置手写纸投过来后，右侧 AI 助教可直接读图批改、讲透思路、转 LaTeX 笔记或自动收入当前科目错题库。'
              )
            )
          ) : null,""",
            """          !isOverlay && freeMode ? h('div', { className: 'omf-free-cast-intro' },
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 0 } },
              h('div', { style: { fontSize: 13.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 7 } },
                h(Icon, { name: 'tablet', size: 14 }),
                h('span', null, '无题模式 · 不限学科')
              ),
              h('div', { style: { fontSize: 12, color: 'var(--omf-muted)', lineHeight: 1.55 } },
                '直接投屏平板习题、GoodNotes 笔记，或随时按 ' + pasteShortcut + ' 粘贴截图——右侧 AI 助教自动识别学科，一站式完成读图批改、20 秒精讲、考点速览、考前小抄与错题归档。'
              )
            ),
            h('button', {
              className: 'omf-btn omf-btn-sm',
              style: { flexShrink: 0, alignSelf: 'center' },
              onClick: () => fileInputRef.current && fileInputRef.current.click(),
              title: '选择本地图片，或直接按 ' + pasteShortcut + ' 粘贴剪贴板截图',
            }, h(Icon, { name: 'upload', size: 12 }), '传图 / 贴图')
          ) : null,""",
        ),
        ("'DeepSeek 需要你确认'", "'Antigravity 需要你确认'"),
        ("'切换 DeepSeek Harness 会话模型'", "'切换 Antigravity 会话模型'"),
        ("'切换历史刷题对话（与 DeepSeek Harness 持久化同步）'", "'切换历史刷题对话（与 Antigravity 持久化同步）'"),
        ("'在 DeepSeek 主对话中打开'", "'在 Antigravity 主对话中打开'"),
        ("'已打开系统设置，勾选 DeepSeek Harness 并重启即可捕获窗口'", "'已打开系统设置，勾选 Antigravity 并重启即可捕获窗口'"),
        ("重新打开 DeepSeek Harness", "重新打开 Antigravity"),
        (
            "'当前尚未配置 DeepSeek 模型密钥：请在左侧「设置 / 模型」完成登录或配置 API Key 后重试。'",
            "'当前尚未就绪 Antigravity 模型会话，请确认已登录或在右下角模型列表切换后重试。'",
        ),
        ("'当前环境未检测到 DSH 会话服务'", "'当前环境未检测到 Antigravity 会话服务'"),
        ("'DeepSeek Harness 会话服务未就绪'", "'Antigravity 会话服务未就绪'"),
        ("请确认 DeepSeek Harness 已登录或配置 API Key", "请确认 Antigravity 已登录"),
        ("'启动 DeepSeek Harness 时自动进入「刷题」'", "'启动 Antigravity 时自动进入「刷题」'"),
        # Enhance Markdown + KaTeX rendering in AI Drawer & docs:
        # 1) Support H4-H6 headings and --- horizontal rules
        ("const hm = ln.match(/^(#{1,3})\\s+(.+)$/);", "if (/^\\s*([-*_])\\1{2,}\\s*$/.test(ln)) { flush(); out.push('<hr style=\"border:none;border-top:1px solid var(--omf-border);margin:10px 0;\"/>'); continue; }\n          const hm = ln.match(/^(#{1,6})\\s+(.+)$/);"),
        # 2) Render accidental backtick-wrapped pure LaTeX (e.g. `E(X) = \frac{3}{2}\theta`) cleanly with KaTeX while preserving real code
        (
            "s = s.replace(/`([^`\\n]+)`/g, (_, code) => hold('<code class=\"omf-code\">' + esc(code) + '</code>'));",
            "s = s.replace(/`([^`\\n]+)`/g, (_, code) => { const isLatexCode = /\\\\(?:frac|dfrac|tfrac|hat|bar|tilde|vec|sqrt|sum|int|lim|prod|xrightarrow|rightarrow|to|implies|iff|le|leq|ge|geq|neq|approx|sim|equiv|cdot|times|pm|infty|theta|alpha|beta|gamma|delta|sigma|mu|lambda|varepsilon|epsilon|phi|psi|omega|pi|left|right|begin|text|mathrm|mathbf|mathbb|mathcal|overline|underline|partial|nabla|forall|exists|in|notin|subset|cup|cap)\\b/.test(code) && !/(?:^\\/|\\/Users\\/|::|->|&&|\\|\\||===|!==|\\b(?:int|void|return|const|let|var|def|import|curl|python3|git)\\b)/.test(code); return hold(isLatexCode ? renderMathHtml(code, false) : ('<code class=\"omf-code\">' + esc(code) + '</code>')); });",
        ),
    ]
    for old, new in ui_replacements:
        src = src.replace(old, new)

    # Prevent closing </script> tags inside string literals from terminating the HTML <script> block
    return src.replace("</script>", "<\\/script>").replace("</SCRIPT>", "<\\/SCRIPT>")


CARD_HTML_TEMPLATE = r"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>oh-my-finals 卡片</title>
<style>
:root {
  --bg: var(--color-background-primary, #151517);
  --surface: var(--color-background-secondary, #1e1e20);
  --elev: var(--color-background-tertiary, #262629);
  --fg: var(--color-text-primary, #f4f4f6);
  --muted: var(--color-text-secondary, #9ea3ad);
  --dim: var(--color-text-tertiary, #6e737d);
  --bd: var(--color-border-primary, rgba(255,255,255,0.09));
  --bd-strong: var(--color-border-secondary, rgba(255,255,255,0.16));
  --brand: #5686fe;
  --brand-soft: rgba(86,134,254,0.14);
  --green: #4ed17e;
  --green-soft: rgba(78,209,126,0.14);
  --amber: #f7ad31;
  --amber-soft: rgba(247,173,49,0.15);
  --red: #f25a5a;
  --red-soft: rgba(242,90,90,0.14);
  --font: var(--font-sans, -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", system-ui, sans-serif);
}
* { box-sizing: border-box; }
html, body {
  margin: 0; padding: 0; background: transparent; color: var(--fg);
  font-family: var(--font); font-size: 13px; line-height: 1.5; -webkit-font-smoothing: antialiased;
}
.card {
  border-radius: 12px; border: 1px solid var(--bd); background: var(--surface);
  padding: 12px 14px; display: flex; flex-direction: column; gap: 10px;
}
.top { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.title-row { display: flex; align-items: center; gap: 8px; min-width: 0; font-weight: 650; font-size: 13.5px; }
.bolt {
  width: 22px; height: 22px; border-radius: 7px; flex-shrink: 0;
  background: linear-gradient(135deg, #5686fe, #4f46e5); color: #fff;
  display: inline-flex; align-items: center; justify-content: center; font-size: 12px;
}
.badge {
  font-size: 11px; font-weight: 600; padding: 2px 7px; border-radius: 999px;
  background: var(--elev); color: var(--muted); border: 1px solid var(--bd); white-space: nowrap;
}
.badge.ok { background: var(--green-soft); color: var(--green); border-color: transparent; }
.badge.warn { background: var(--amber-soft); color: var(--amber); border-color: transparent; }
.badge.err { background: var(--red-soft); color: var(--red); border-color: transparent; }
.meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; color: var(--muted); }
.actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.btn {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 5px 11px; border-radius: 8px; font-size: 12px; font-weight: 600;
  border: 1px solid var(--bd-strong); background: var(--elev); color: var(--fg);
  cursor: pointer; transition: filter 0.12s, border-color 0.12s;
}
.btn:hover { border-color: var(--brand); filter: brightness(1.06); }
.btn.primary { background: var(--brand); border-color: var(--brand); color: #fff; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.cell {
  text-align: left; padding: 9px 10px; border-radius: 9px; border: 1px solid var(--bd);
  background: var(--bg); color: var(--fg); cursor: pointer;
  display: flex; flex-direction: column; gap: 4px; transition: border-color 0.12s;
}
.cell:hover { border-color: var(--brand); }
.cell-top { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
.cell-sub { font-size: 11px; color: var(--muted); }
.cd { font-size: 10.5px; color: var(--amber); font-weight: 600; }
.err-box { padding: 8px 10px; border-radius: 8px; background: var(--red-soft); color: var(--red); font-size: 12px; white-space: pre-wrap; }
.loading { color: var(--muted); font-size: 12.5px; padding: 4px 0; }
</style>
</head>
<body>
<div id="root"><div class="card"><div class="loading">⚡ 正在加载 oh-my-finals 卡片…</div></div></div>
<script>/*__EXT_APPS_IIFE__*/</script>
<script>
(function(){
  const { App, applyDocumentTheme, applyHostStyleVariables, applyHostFonts, McpUiOpenLinkResultSchema } = window.__MCP_EXT_APPS__;
  const app = new App({ name: 'oh-my-finals-card', version: '2.2.0' }, {});
  let caps = {};
  let lastData = null;

  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function applyCtx(ctx) {
    if (!ctx) return;
    if (ctx.theme) applyDocumentTheme(ctx.theme);
    if (ctx.styles && ctx.styles.variables) applyHostStyleVariables(ctx.styles.variables);
    if (ctx.styles && ctx.styles.css && ctx.styles.css.fonts) applyHostFonts(ctx.styles.css.fonts);
  }

  async function openFileInPane(absPath) {
    if (!absPath) return;
    const uri = 'file://' + encodeURI(absPath);
    try {
      await app.request({ method: 'com.google.antigravity/toggle-aux-pane', params: { tabType: 'fileView', uri } }, McpUiOpenLinkResultSchema);
    } catch (_e) {}
  }

  async function sendChat(text) {
    if (!caps || !caps.message) return;
    try { await app.sendMessage({ role: 'user', content: [{ type: 'text', text }] }); } catch (_e) {}
  }

  function render(data, isError) {
    lastData = data;
    const root = document.getElementById('root');
    if (!data || typeof data !== 'object') {
      root.innerHTML = '<div class="card"><div class="loading">等待工具返回结果…</div></div>';
      return;
    }
    const type = data.cardType || (data.courses ? 'status' : (data.quizFile ? 'publish_quiz' : (data.docKind ? 'update_doc' : 'record_mistake')));
    const canMsg = Boolean(caps && caps.message);

    if (isError || data.ok === false) {
      root.innerHTML = `<div class="card">
        <div class="top"><div class="title-row"><span class="bolt">⚡</span><span>oh-my-finals 操作未通过校验</span><span class="badge err">失败</span></div></div>
        <div class="err-box">${esc(data.error || '请检查参数或编译输出')}</div>
      </div>`;
      return;
    }

    if (type === 'publish_quiz') {
      root.innerHTML = `<div class="card">
        <div class="top">
          <div class="title-row"><span class="bolt">⚡</span><span>${esc(data.title || '新刷题集')}</span><span class="badge ok">已推送刷题台</span></div>
          <div class="actions">
            ${canMsg ? `<button class="btn primary" id="btn-open-quiz">立即开始刷题 →</button>` : ''}
            ${data.quizAbsPath ? `<button class="btn" id="btn-open-file">查看 JSON</button>` : ''}
          </div>
        </div>
        <div class="meta">
          <span>科目：<strong>${esc(data.courseShort || data.courseSlug || '')}</strong></span>
          <span>· 共 ${Number(data.questionCount || 0)} 题</span>
          ${data.totalPoints ? `<span>· ${Number(data.totalPoints)} 分</span>` : ''}
          <span>· 模式：${esc(data.mode || 'drill')}</span>
        </div>
      </div>`;
      const b1 = document.getElementById('btn-open-quiz');
      if (b1) b1.onclick = () => sendChat(`请调用 finals_open_workbench 在辅助面板打开刚才发布的题集（courseSlug="${data.courseSlug}", tab="drill", quizFile="${data.quizFile}"）。`);
      const b2 = document.getElementById('btn-open-file');
      if (b2) b2.onclick = () => openFileInPane(data.quizAbsPath);
      return;
    }

    if (type === 'record_mistake') {
      const topics = Array.isArray(data.topics) ? data.topics : [];
      root.innerHTML = `<div class="card">
        <div class="top">
          <div class="title-row"><span class="bolt">⚡</span><span>错题已同步 · ${esc(data.courseShort || data.courseLabel || data.courseSlug)}</span><span class="badge warn">新增 ${Number(data.addedCount || 0)}${data.updatedCount ? ' / 更新 ' + Number(data.updatedCount) : ''}</span></div>
          <div class="actions">
            ${data.mistakesAbsPath ? `<button class="btn" id="btn-open-m">打开错题本 →</button>` : ''}
            ${canMsg ? `<button class="btn primary" id="btn-drill-m">出变式复测</button>` : ''}
          </div>
        </div>
        ${topics.length ? `<div class="meta">${topics.map(t => `<span class="badge">${esc(t)}</span>`).join('')}</div>` : ''}
      </div>`;
      const bm = document.getElementById('btn-open-m');
      if (bm) bm.onclick = () => openFileInPane(data.mistakesAbsPath);
      const bd = document.getElementById('btn-drill-m');
      if (bd) bd.onclick = () => sendChat(`针对 ${data.courseSlug} 刚记入错题本的考点，给我出 3 道同考点变式题并调用 finals_publish_quiz 推送到刷题工作台。`);
      return;
    }

    if (type === 'update_doc') {
      const isSyl = data.docKind === 'syllabus';
      root.innerHTML = `<div class="card">
        <div class="top">
          <div class="title-row"><span class="bolt">⚡</span><span>${esc(data.courseLabel || data.courseSlug)} · ${isSyl ? '考点图谱' : '考前急救小抄'}</span><span class="badge ok">已热更新</span></div>
          <div class="actions">${data.absPath ? `<button class="btn primary" id="btn-open-doc">在侧栏查看文档 →</button>` : ''}</div>
        </div>
        <div class="meta"><span>路径：${esc(data.relPath || '')}</span><span>· ${Number(data.charCount || 0)} 字</span></div>
      </div>`;
      const b = document.getElementById('btn-open-doc');
      if (b) b.onclick = () => openFileInPane(data.absPath);
      return;
    }

    const courses = Array.isArray(data.courses) ? data.courses : [];
    const pending = Number(data.totalPendingMistakes || 0);
    root.innerHTML = `<div class="card">
      <div class="top">
        <div class="title-row"><span class="bolt">⚡</span><span>期末刷题进度总览</span><span class="badge ${pending > 0 ? 'warn' : 'ok'}">${pending > 0 ? ('待复测错题 ' + pending + ' 道') : '暂无待复测错题'}</span></div>
        <div class="actions">${canMsg ? `<button class="btn primary" id="btn-open-wb">打开刷题工作台 →</button>` : ''}</div>
      </div>
      <div class="meta">
        <span>C++17 评测：${data.cppAvailable ? '✅ 就绪' : '⚠️ 未检测到编译器'}</span>
        <span>· ADB 投屏：${data.adbAvailable ? '✅ 就绪' : '仅局域网/窗口'}</span>
      </div>
      <div class="grid">
        ${courses.map((c, idx) => {
          const p = (c.mistakeCounts && c.mistakeCounts.pending) || 0;
          const cd = c.daysUntilExam != null && c.daysUntilExam >= 0 ? ('距考 ' + c.daysUntilExam + ' 天') : '';
          return `<button class="cell" data-cidx="${idx}">
            <div class="cell-top"><strong>${esc(c.short || c.slug)}</strong>${cd ? `<span class="cd">${esc(cd)}</span>` : ''}</div>
            <div class="cell-sub">课件 ${Number(c.materialCount || 0)} · 题集 ${(c.quizzes || []).length} · 错题 ${p}</div>
          </button>`;
        }).join('')}
      </div>
    </div>`;
    const wb = document.getElementById('btn-open-wb');
    if (wb) wb.onclick = () => sendChat('请调用 finals_open_workbench 在辅助面板打开 oh-my-finals 刷题工作台。');
    root.querySelectorAll('.cell').forEach((el) => {
      el.onclick = () => {
        const c = courses[Number(el.getAttribute('data-cidx'))];
        if (!c) return;
        const p = (c.mistakeCounts && c.mistakeCounts.pending) || 0;
        if (canMsg) sendChat(`请调用 finals_open_workbench 打开 ${c.slug}（tab="${p > 0 ? 'mistakes' : 'drill'}"）。`);
        else if (c.filePaths && c.filePaths.cheatsheet) openFileInPane(c.filePaths.cheatsheet);
      };
    });
  }

  app.ontoolinput = () => {
    document.getElementById('root').innerHTML = '<div class="card"><div class="loading">⚡ 正在同步 oh-my-finals 工作区…</div></div>';
  };
  app.ontoolresult = (result) => {
    let payload = result && result.structuredContent;
    if (!payload && result && Array.isArray(result.content)) {
      const txt = result.content.find(b => b && b.type === 'text');
      if (txt) { try { payload = JSON.parse(txt.text); } catch (_e) {} }
    }
    render(payload, Boolean(result && result.isError));
  };
  app.onhostcontextchanged = applyCtx;
  app.connect().then(() => {
    caps = app.getHostCapabilities() || {};
    applyCtx(app.getHostContext());
    if (lastData) render(lastData, false);
  }).catch(() => {});
})();
</script>
</body>
</html>
"""


WORKBENCH_HTML_TEMPLATE = r"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>oh-my-finals v3.1 ⚡ 刷题工作台</title>
<style id="dsh-oh-my-finals-katex-css">/*__KATEX_CSS__*/</style>
<style id="omf-antigravity-host-bridge">
/* Exact DeepSeek Harness (--dsw-*) token mapping synced to Antigravity Light & Dark themes */
:root {
  --dsw-font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif);
  --dsw-alias-bg-base: var(--color-background-primary, #ffffff);
  --dsw-alias-bg-layer-1: var(--color-background-secondary, #f7f8fa);
  --dsw-alias-bg-layer-2: var(--color-background-tertiary, #eef0f4);
  --dsw-alias-bg-layer-3: var(--color-background-primary, #ffffff);
  --dsw-alias-bg-mask-1: rgba(0, 0, 0, 0.48);
  --dsw-alias-border-l1: var(--color-border-primary, rgba(0, 0, 0, 0.08));
  --dsw-alias-border-l2: var(--color-border-primary, rgba(0, 0, 0, 0.1));
  --dsw-alias-border-l3: var(--color-border-secondary, rgba(0, 0, 0, 0.16));
  --dsw-alias-interactive-bg-hover: rgba(0, 0, 0, 0.045);
  --dsw-alias-interactive-bg-active: rgba(0, 0, 0, 0.08);
  --dsw-alias-label-primary: var(--color-text-primary, #171719);
  --dsw-alias-label-secondary: var(--color-text-secondary, #5c6270);
  --dsw-alias-label-tertiary: var(--color-text-tertiary, #8a909e);
  --dsw-alias-brand-primary: #18181b;
  --dsw-static-deepseek-450: #5686fe;
  --dsw-alias-state-success-primary: #16a34a;
  --dsw-static-green-400: #4ed17e;
  --dsw-alias-state-error-primary: #dc2626;
  --dsw-static-red-400: #f25a5a;
  --dsw-alias-state-warn-primary: #d97706;
  --dsw-static-amber-400: #f7ad31;
  --dsw-static-neutral-bluish-00: #ffffff;
  --dsw-static-neutral-bluish-50: #f7f8fa;
  --dsw-static-neutral-bluish-100: #eef0f4;
  --dsw-mask-blur: blur(6px);
  --dsw-radius-lg: 12px;
  --dsh-frame-leading-clearance: 14px;
  --dsh-frame-trailing-clearance: 14px;
}
body[data-ds-dark-theme] {
  --dsw-alias-bg-base: var(--color-background-primary, #151517);
  --dsw-alias-bg-layer-1: var(--color-background-secondary, #1e1e20);
  --dsw-alias-bg-layer-2: var(--color-background-tertiary, #262629);
  --dsw-alias-bg-layer-3: #2f3034;
  --dsw-alias-bg-mask-1: rgba(0, 0, 0, 0.62);
  --dsw-alias-border-l1: var(--color-border-primary, rgba(255, 255, 255, 0.07));
  --dsw-alias-border-l2: var(--color-border-secondary, rgba(255, 255, 255, 0.13));
  --dsw-alias-border-l3: var(--color-border-secondary, rgba(255, 255, 255, 0.18));
  --dsw-alias-interactive-bg-hover: rgba(255, 255, 255, 0.055);
  --dsw-alias-interactive-bg-active: rgba(255, 255, 255, 0.1);
  --dsw-alias-label-primary: var(--color-text-primary, #f4f4f6);
  --dsw-alias-label-secondary: var(--color-text-secondary, #9ea3ad);
  --dsw-alias-label-tertiary: var(--color-text-tertiary, #6e737d);
  --dsw-alias-brand-primary: #f4f4f6;
  --dsw-alias-state-success-primary: #4ed17e;
  --dsw-alias-state-error-primary: #f25a5a;
  --dsw-alias-state-warn-primary: #f7ad31;
}
html, body, #omf-mount {
  margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: var(--dsw-font-family);
}
.omf-boot {
  display: flex; align-items: center; justify-content: center; gap: 8px;
  height: 100%; width: 100%; font-size: 13.5px; color: var(--dsw-alias-label-secondary);
}
/* Ensure long KaTeX display formulas in narrow AI drawer scroll smoothly without clipping */
.omf-msg-prose .omf-math-blk, .omf-msg-prose .katex-display {
  max-width: 100%; overflow-x: auto; overflow-y: hidden; padding: 4px 0;
}
.omf-msg-prose h4, .omf-msg-prose h5, .omf-msg-prose h6 {
  font-size: 13px; font-weight: 600; margin: 10px 0 4px; color: var(--dsw-alias-label-primary);
}
.omf-model-fallback {
  font-size: 11px; line-height: 1.45; padding: 4px 8px; border-radius: 7px;
  color: var(--dsw-alias-state-warn-primary);
  background: rgba(217, 119, 6, 0.11);
  border: 1px solid rgba(217, 119, 6, 0.28);
  align-self: flex-start; max-width: 100%;
}
.omf-host-sync-btn {
  border: 1px solid var(--omf-border); background: transparent;
  color: var(--omf-muted); font-size: 10.5px; line-height: 1;
  padding: 4px 7px; border-radius: 6px; cursor: pointer; flex-shrink: 0;
  transition: background 0.12s, color 0.12s, border-color 0.12s;
}
.omf-host-sync-btn:hover {
  background: var(--omf-surface-2); border-color: var(--omf-border-strong); color: var(--omf-text);
}
/* Antigravity Native Visual Polish: pixel-aligned 42px headers, refined monochrome Send/Mark, crisp scrollbars & quick strip */
.omf-root .omf-ai-head {
  height: 42px !important;
  padding: 0 10px 0 13px !important;
  background: var(--omf-bg) !important;
}
.omf-root .omf-ai-mark {
  width: 24px !important;
  height: 24px !important;
  border-radius: 7px !important;
  background: var(--omf-surface-2) !important;
  border: 1px solid var(--omf-border-strong) !important;
  color: var(--omf-text) !important;
  box-shadow: none !important;
}
.omf-root .omf-ai-mark.busy {
  border-color: var(--omf-brand) !important;
  color: var(--omf-brand) !important;
  box-shadow: 0 0 0 3px var(--omf-brand-soft) !important;
}
.omf-root .omf-send-circle {
  width: 28px !important;
  height: 28px !important;
  background: var(--omf-text) !important;
  color: var(--omf-bg) !important;
  box-shadow: none !important;
}
.omf-root .omf-send-circle:hover:not(:disabled) {
  opacity: 0.88;
  transform: translateY(-0.5px);
}
.omf-root .omf-send-circle:disabled {
  background: var(--omf-surface-2) !important;
  color: var(--omf-dim) !important;
  opacity: 0.7;
}
.omf-root .omf-send-circle.stop {
  background: rgba(242, 90, 90, 0.16) !important;
  color: var(--omf-red) !important;
  border: 1px solid rgba(242, 90, 90, 0.35) !important;
}
.omf-root .omf-composer {
  border-radius: 14px !important;
  padding: 9px 10px 8px !important;
  gap: 6px !important;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08) !important;
}
.omf-root .omf-composer:focus-within {
  border-color: var(--omf-border-strong) !important;
  box-shadow: 0 2px 14px rgba(0, 0, 0, 0.14) !important;
}
.omf-root .omf-model-wrap {
  height: 24px !important;
  border-radius: 7px !important;
  font-size: 11.5px !important;
  padding: 0 8px !important;
  background: transparent !important;
  border-color: var(--omf-border) !important;
}
.omf-root .omf-model-wrap:hover {
  background: var(--omf-surface-2) !important;
  border-color: var(--omf-border-strong) !important;
}
.omf-model-readonly {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 8px;
  flex: 0 1 auto;
  min-width: 0;
  max-width: 260px;
  border-radius: 7px;
  border: 1px solid var(--omf-border);
  background: transparent;
  color: var(--omf-muted);
  font-size: 11.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  user-select: none;
}
.omf-ai-quickstrip {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 2px 12px 6px;
  overflow-x: auto;
  scrollbar-width: none;
  flex-shrink: 0;
}
.omf-ai-quickstrip::-webkit-scrollbar { display: none; }
.omf-qchip {
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid var(--omf-border);
  background: var(--omf-surface);
  color: var(--omf-muted);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: background 0.12s, color 0.12s, border-color 0.12s;
}
.omf-qchip:hover:not(:disabled) {
  background: var(--omf-surface-2);
  border-color: var(--omf-border-strong);
  color: var(--omf-text);
}
.omf-qchip.accent {
  border-color: rgba(86, 134, 254, 0.35);
  background: rgba(86, 134, 254, 0.08);
  color: var(--omf-brand);
}
.omf-qchip:disabled { opacity: 0.45; cursor: not-allowed; }
.omf-root .omf-cast-card {
  transition: border-color 0.14s ease, background 0.14s ease, transform 0.14s ease !important;
}
.omf-root .omf-cast-card:hover {
  transform: translateY(-1px);
  border-color: var(--omf-border-strong) !important;
}
.omf-root .omf-seg-btn.active {
  font-weight: 600;
}
.omf-root ::-webkit-scrollbar { width: 6px; height: 6px; }
.omf-root ::-webkit-scrollbar-track { background: transparent; }
.omf-root ::-webkit-scrollbar-thumb { background: var(--omf-border-strong); border-radius: 999px; }
.omf-root ::-webkit-scrollbar-thumb:hover { background: var(--omf-dim); }
/* Compact 2-column AI Drawer empty-state starter grid + Monochrome empty icon */
.omf-root .omf-ai-empty { padding: 14px 2px !important; gap: 13px !important; }
.omf-root .omf-ai-empty-mark {
  width: 34px !important; height: 34px !important; border-radius: 10px !important;
  background: var(--omf-surface-2) !important; border: 1px solid var(--omf-border-strong) !important;
  color: var(--omf-text) !important; box-shadow: none !important;
}
.omf-root .omf-ai-empty-title { font-size: 14.5px !important; }
.omf-root .omf-ai-empty-desc { font-size: 12px !important; line-height: 1.5 !important; }
.omf-root .omf-ai-starters-grid {
  display: grid !important;
  grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
  gap: 6px !important;
}
.omf-root .omf-ai-starter-compact {
  padding: 8px 10px !important;
  border-radius: 9px !important;
  gap: 7px !important;
  min-height: 34px;
  align-items: center !important;
  justify-content: flex-start !important;
}
.omf-root .omf-ai-starter-compact .omf-ai-starter-label {
  font-size: 12px !important;
  font-weight: 500 !important;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* Refactored Master-Detail Mistake Notebook (错题本) */
.omf-mk-shell {
  display: flex; flex: 1; min-width: 0; min-height: 0; height: 100%; overflow: hidden;
}
.omf-mk-rail {
  width: 264px; min-width: 224px; max-width: 310px; flex-shrink: 0;
  border-right: 1px solid var(--omf-border); background: var(--omf-bg);
  display: flex; flex-direction: column; min-height: 0;
}
.omf-mk-rail-top {
  padding: 10px 10px 8px; border-bottom: 1px solid var(--omf-border);
  display: flex; flex-direction: column; gap: 7px; flex-shrink: 0;
}
.omf-mk-search-wrap { position: relative; display: flex; align-items: center; }
.omf-mk-search {
  width: 100%; box-sizing: border-box; height: 29px; padding: 0 24px 0 9px;
  border-radius: 8px; border: 1px solid var(--omf-border); background: var(--omf-surface);
  color: var(--omf-text); font-size: 12px; outline: none; font-family: inherit;
}
.omf-mk-search:focus { border-color: var(--omf-border-strong); background: var(--omf-surface-2); }
.omf-mk-search-clr {
  position: absolute; right: 5px; border: none; background: transparent; color: var(--omf-dim);
  cursor: pointer; font-size: 14px; line-height: 1; padding: 2px 4px;
}
.omf-mk-stat-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
.omf-mk-stat-pill {
  display: inline-flex; align-items: center; justify-content: space-between; gap: 4px;
  height: 25px; padding: 0 8px; border-radius: 7px; border: 1px solid var(--omf-border);
  background: var(--omf-surface); color: var(--omf-muted); font-size: 11px; cursor: pointer;
  transition: background 0.12s, border-color 0.12s, color 0.12s;
}
.omf-mk-stat-pill:hover { background: var(--omf-surface-2); color: var(--omf-text); }
.omf-mk-stat-pill.active { background: var(--omf-surface-2); border-color: var(--omf-border-strong); color: var(--omf-text); font-weight: 600; }
.omf-mk-cnt { font-family: var(--omf-mono); font-size: 10.5px; color: var(--omf-dim); margin-left: auto; }
.omf-mk-ctrl-row { display: flex; align-items: center; gap: 4px; }
.omf-mk-grp-btn {
  height: 22px; padding: 0 7px; border-radius: 6px; border: 1px solid transparent;
  background: transparent; color: var(--omf-muted); font-size: 11px; cursor: pointer;
}
.omf-mk-grp-btn:hover { background: var(--omf-hover); color: var(--omf-text); }
.omf-mk-grp-btn.active { background: var(--omf-surface-2); border-color: var(--omf-border); color: var(--omf-text); font-weight: 500; }
.omf-mk-tags-bar {
  display: flex; flex-wrap: wrap; gap: 4px; padding: 6px 10px;
  border-bottom: 1px solid var(--omf-border); max-height: 58px; overflow-y: auto; flex-shrink: 0;
}
.omf-mk-tags-row { display: flex; flex-wrap: wrap; gap: 4px; max-height: 52px; overflow-y: auto; }
.omf-mk-tag-chip {
  height: 21px; padding: 0 7px; border-radius: 999px; border: 1px solid var(--omf-border);
  background: transparent; color: var(--omf-dim); font-size: 10.5px; cursor: pointer;
}
.omf-mk-tag-chip:hover { color: var(--omf-text); border-color: var(--omf-border-strong); }
.omf-mk-tag-chip.active { background: var(--omf-surface-2); color: var(--omf-text); border-color: var(--omf-border-strong); font-weight: 500; }
.omf-mk-list { flex: 1; overflow-y: auto; padding: 6px 8px 14px; display: flex; flex-direction: column; gap: 10px; }
.omf-mk-group { display: flex; flex-direction: column; gap: 4px; }
.omf-mk-group-hd {
  display: flex; align-items: center; gap: 6px; padding: 3px 6px;
  font-size: 11px; font-weight: 600; color: var(--omf-dim); letter-spacing: 0.02em;
}
.omf-mk-group-cnt { margin-left: auto; font-family: var(--omf-mono); font-size: 10.5px; }
.omf-mk-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; display: inline-block; }
.omf-mk-dot.red { background: var(--omf-red); }
.omf-mk-dot.amber { background: var(--omf-amber); }
.omf-mk-dot.green { background: var(--omf-green); }
.omf-mk-item {
  width: 100%; text-align: left; padding: 8px 9px; border-radius: 9px;
  border: 1px solid transparent; background: transparent; color: var(--omf-text);
  cursor: pointer; display: flex; flex-direction: column; gap: 4px;
  transition: background 0.12s, border-color 0.12s;
}
.omf-mk-item:hover { background: var(--omf-surface); border-color: var(--omf-border); }
.omf-mk-item.active { background: var(--omf-surface-2); border-color: var(--omf-border-strong); }
.omf-mk-item-top { display: flex; align-items: center; gap: 5px; min-width: 0; }
.omf-mk-id { font-family: var(--omf-mono); font-size: 11px; font-weight: 600; color: var(--omf-muted); }
.omf-mk-id-lg { font-family: var(--omf-mono); font-size: 12.5px; font-weight: 650; color: var(--omf-text); padding: 2px 7px; border-radius: 6px; background: var(--omf-surface-2); border: 1px solid var(--omf-border); }
.omf-mk-prio { font-family: var(--omf-mono); font-size: 10px; padding: 0 4px; border-radius: 4px; font-weight: 600; }
.omf-mk-prio.p0 { background: rgba(242, 90, 90, 0.14); color: var(--omf-red); }
.omf-mk-prio.p1 { background: rgba(247, 173, 49, 0.14); color: var(--omf-amber); }
.omf-mk-prio.p2 { background: var(--omf-surface-2); color: var(--omf-dim); }
.omf-mk-item-tag {
  margin-left: auto; font-size: 10px; color: var(--omf-dim); max-width: 78px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.omf-mk-item-title {
  font-size: 12.5px; font-weight: 550; line-height: 1.35; color: var(--omf-text);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.omf-mk-item-sub {
  font-size: 11px; color: var(--omf-dim); line-height: 1.4;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.omf-mk-main { flex: 1; min-width: 0; display: flex; flex-direction: column; min-height: 0; background: var(--omf-bg); }
.omf-mk-detail-scroll { flex: 1; overflow-y: auto; padding: 18px 22px 36px; }
.omf-mk-detail-inner { max-width: 760px; margin: 0 auto; display: flex; flex-direction: column; gap: 12px; }
.omf-mk-hero { display: flex; flex-direction: column; gap: 7px; padding-bottom: 10px; border-bottom: 1px solid var(--omf-border); }
.omf-mk-title { margin: 0; font-size: 16.5px; font-weight: 650; line-height: 1.4; color: var(--omf-text); }
.omf-mk-sec {
  border-radius: 11px; border: 1px solid var(--omf-border); background: var(--omf-surface);
  padding: 11px 14px; display: flex; flex-direction: column; gap: 6px;
}
.omf-mk-sec.err { border-left: 3px solid var(--omf-red); background: rgba(242, 90, 90, 0.045); }
.omf-mk-sec.trap { border-left: 3px solid var(--omf-amber); background: rgba(247, 173, 49, 0.055); }
.omf-mk-sec-hd { font-size: 11.5px; font-weight: 650; color: var(--omf-muted); letter-spacing: 0.02em; }
.omf-mk-sec.err .omf-mk-sec-hd { color: var(--omf-red); }
.omf-mk-sec.trap .omf-mk-sec-hd { color: var(--omf-amber); }
.omf-mk-sec-body { font-size: 13.5px; line-height: 1.7; color: var(--omf-text); }
.omf-mk-mask-btn {
  width: 100%; padding: 18px 14px; border-radius: 9px; border: 1px dashed var(--omf-border-strong);
  background: var(--omf-bg); color: var(--omf-muted); cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; gap: 7px; font-size: 12.5px;
}
.omf-mk-mask-btn:hover { color: var(--omf-text); border-color: var(--omf-brand); }
.omf-mk-foot-actions {
  display: flex; align-items: center; gap: 7px; flex-wrap: wrap;
  padding-top: 8px; border-top: 1px solid var(--omf-border);
}
.omf-mk-empty {
  display: flex; flex-direction: column; align-items: center; text-align: center; gap: 9px;
  padding: 28px 24px; border-radius: 14px; border: 1px solid var(--omf-border); background: var(--omf-surface);
}
.omf-mk-empty-ic {
  width: 40px; height: 40px; border-radius: 11px; border: 1px solid var(--omf-border-strong);
  background: var(--omf-surface-2); color: var(--omf-green);
  display: flex; align-items: center; justify-content: center;
}
@media (max-width: 820px) {
  .omf-mk-shell { flex-direction: column; }
  .omf-mk-rail { width: 100%; max-width: none; max-height: 220px; border-right: none; border-bottom: 1px solid var(--omf-border); }
}
/* In-page Direct LLM Config Modal (matches DSH --dsw-* light/dark tokens) */
#omf-llm-modal-backdrop {
  position: fixed; inset: 0; z-index: 99999;
  display: none; align-items: center; justify-content: center;
  background: var(--dsw-alias-bg-mask-1);
  backdrop-filter: var(--dsw-mask-blur);
  padding: 16px;
}
#omf-llm-modal-backdrop.open { display: flex; }
.omf-llm-card {
  width: 100%; max-width: 468px; border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary);
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
  overflow: hidden; font-size: 13px;
}
.omf-llm-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 14px 16px 12px; border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.omf-llm-head h3 { margin: 0; font-size: 14.5px; font-weight: 600; display: flex; align-items: center; gap: 6px; }
.omf-llm-close {
  border: none; background: transparent; color: var(--dsw-alias-label-secondary);
  cursor: pointer; width: 26px; height: 26px; border-radius: 7px; font-size: 16px; line-height: 1;
}
.omf-llm-close:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.omf-llm-body { padding: 14px 16px; display: flex; flex-direction: column; gap: 11px; }
.omf-llm-tip {
  font-size: 12px; line-height: 1.5; padding: 9px 11px; border-radius: 9px;
  background: rgba(86, 134, 254, 0.09); border: 1px solid rgba(86, 134, 254, 0.24);
  color: var(--dsw-alias-label-secondary);
}
.omf-llm-tip strong { color: var(--dsw-alias-label-primary); }
.omf-llm-presets { display: flex; flex-wrap: wrap; gap: 6px; }
.omf-llm-pill {
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary); border-radius: 999px; padding: 4px 10px;
  font-size: 12px; cursor: pointer; transition: all 0.12s;
}
.omf-llm-pill:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-static-deepseek-450); }
.omf-llm-pill.active {
  background: var(--dsw-static-deepseek-450); border-color: var(--dsw-static-deepseek-450);
  color: #fff; font-weight: 500;
}
.omf-llm-field { display: flex; flex-direction: column; gap: 4px; }
.omf-llm-field label { font-size: 11.5px; color: var(--dsw-alias-label-secondary); font-weight: 500; }
.omf-llm-field input {
  width: 100%; box-sizing: border-box; padding: 8px 10px; border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary); font-size: 12.5px; outline: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.omf-llm-field input:focus { border-color: var(--dsw-static-deepseek-450); }
.omf-llm-chips { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 2px; }
.omf-llm-chip {
  font-size: 11px; padding: 2px 8px; border-radius: 6px; cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
}
.omf-llm-chip:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-static-deepseek-450); }
.omf-llm-status {
  font-size: 12px; padding: 7px 10px; border-radius: 8px; display: none; line-height: 1.45; word-break: break-word;
}
.omf-llm-status.ok { display: block; background: rgba(22, 163, 74, 0.12); color: var(--dsw-alias-state-success-primary); }
.omf-llm-status.err { display: block; background: rgba(220, 38, 38, 0.12); color: var(--dsw-alias-state-error-primary); }
.omf-llm-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 12px 16px; border-top: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
}
.omf-llm-foot-r { display: flex; align-items: center; gap: 8px; }
.omf-llm-btn {
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 6px 12px;
  font-size: 12.5px; cursor: pointer; font-weight: 500;
}
.omf-llm-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }
.omf-llm-btn.primary { background: var(--dsw-static-deepseek-450); border-color: var(--dsw-static-deepseek-450); color: #fff; }
.omf-llm-btn.primary:hover { filter: brightness(1.06); }
.omf-llm-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.omf-llm-link {
  border: none; background: transparent; color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px; cursor: pointer; padding: 4px;
}
.omf-llm-link:hover { color: var(--dsw-alias-state-error-primary); }
</style>
</head>
<body data-ds-dark-theme="true">
<div id="omf-mount"><div class="omf-boot">⚡ 正在加载 oh-my-finals v3.1 工作台…</div></div>
<div id="omf-llm-modal-backdrop" role="dialog" aria-modal="true" aria-label="配置直连 AI 模型">
  <div class="omf-llm-card">
    <div class="omf-llm-head">
      <h3>⚡ 配置侧栏直连 AI 助教</h3>
      <button type="button" class="omf-llm-close" id="omf-llm-close" title="关闭">×</button>
    </div>
    <div class="omf-llm-body">
      <div class="omf-llm-tip" id="omf-llm-tip"></div>
      <div class="omf-llm-presets" id="omf-llm-presets"></div>
      <div class="omf-llm-field">
        <label for="omf-llm-url">API Base URL（OpenAI 兼容接口）</label>
        <input id="omf-llm-url" type="text" placeholder="https://api.deepseek.com/v1" autocomplete="off" />
      </div>
      <div class="omf-llm-field">
        <label for="omf-llm-model">模型名称</label>
        <input id="omf-llm-model" type="text" placeholder="deepseek-chat" autocomplete="off" />
        <div class="omf-llm-chips" id="omf-llm-chips"></div>
      </div>
      <div class="omf-llm-field">
        <label for="omf-llm-key">API Key（本地加密保存在插件数据目录，权限 0600）</label>
        <input id="omf-llm-key" type="password" placeholder="sk-..." autocomplete="off" />
      </div>
      <div class="omf-llm-status" id="omf-llm-status"></div>
    </div>
    <div class="omf-llm-foot">
      <button type="button" class="omf-llm-link" id="omf-llm-clear" style="display:none">清除已存 Key</button>
      <div class="omf-llm-foot-r">
        <button type="button" class="omf-llm-btn" id="omf-llm-test">测试连通</button>
        <button type="button" class="omf-llm-btn primary" id="omf-llm-save">保存并启用</button>
      </div>
    </div>
  </div>
</div>
<script id="dsh-oh-my-finals-katex-js">/*__KATEX_JS__*/</script>
<script id="omf-react-js">/*__REACT_JS__*/</script>
<script id="omf-react-dom-js">/*__REACT_DOM_JS__*/</script>
<script id="omf-ext-apps-js">/*__EXT_APPS_IIFE__*/</script>
<script id="omf-loader-boot">
(function(){
  window.__OMF_FACTORY__ = null;
  window.__ModuleLoader__ = {
    load: function(def) {
      if (def && def.id === 'dsh-oh-my-finals' && typeof def.factory === 'function') {
        window.__OMF_FACTORY__ = def.factory;
      }
    }
  };
})();
</script>
<script id="omf-dsh-client-original">/*__DSH_CLIENT_JS__*/</script>
<script id="omf-antigravity-mount">
(function(){
  const { App, applyDocumentTheme, applyHostStyleVariables, applyHostFonts } = window.__MCP_EXT_APPS__;
  const mcpApp = new App({ name: 'oh-my-finals-workbench', version: '3.1.0' }, {});
  const USER_PROMPT_MARKER = '<!--OMF_USER-->';

  let hostCaps = {};
  let hostLabel = 'Antigravity';
  let lsApiAvailable = false;
  let pendingToolFocus = null;
  let activeStudioNav = null;

  function detectHostLabel(ver) {
    const raw = String((ver && (ver.name || ver.title)) || '').trim();
    if (!raw) return '宿主';
    if (/antigravity/i.test(raw)) return 'Antigravity';
    if (/claude/i.test(raw)) return 'Claude';
    if (/chatgpt|openai|codex/i.test(raw)) return 'ChatGPT';
    if (/vs\s*code|copilot/i.test(raw)) return 'VS Code';
    if (/cursor/i.test(raw)) return 'Cursor';
    if (/deepseek/i.test(raw)) return 'DeepSeek Harness';
    return raw;
  }

  function applyHostCtx(ctx) {
    if (!ctx) return;
    const theme = ctx.theme === 'light' ? 'light' : 'dark';
    applyDocumentTheme(theme);
    if (theme === 'dark') document.body.setAttribute('data-ds-dark-theme', 'true');
    else document.body.removeAttribute('data-ds-dark-theme');
    if (ctx.styles && ctx.styles.variables) applyHostStyleVariables(ctx.styles.variables);
    if (ctx.styles && ctx.styles.css && ctx.styles.css.fonts) applyHostFonts(ctx.styles.css.fonts);
  }

  async function callMcpTool(name, args) {
    const res = await mcpApp.callServerTool({ name, arguments: args || {} });
    if (res && res.structuredContent) return res.structuredContent;
    if (res && Array.isArray(res.content)) {
      const txt = res.content.find(c => c && c.type === 'text');
      if (txt) { try { return JSON.parse(txt.text); } catch (_e) { return { ok: !res.isError, text: txt.text }; } }
    }
    return { ok: !(res && res.isError) };
  }

  // 1. Persistent localStorage shim hydrated from server prefs.json (opaque-origin safe!)
  function createStorageShim(initialMap) {
    const store = Object.assign({}, initialMap || {});
    let saveTimer = null;
    const flush = () => {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        saveTimer = null;
        callMcpTool('app_save_prefs', { patch: { lsStore: Object.assign({}, store) } }).catch(() => {});
      }, 320);
    };
    return {
      getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? String(store[k]) : null; },
      setItem(k, v) { store[String(k)] = String(v); flush(); },
      removeItem(k) { delete store[String(k)]; flush(); },
      clear() { Object.keys(store).forEach(k => delete store[k]); flush(); },
      key(i) { return Object.keys(store)[i] ?? null; },
      get length() { return Object.keys(store).length; },
    };
  }

  // 2. Transparent fetch() shim routing /api/oh-my-finals/* -> app_http_proxy
  const nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  function b64ToUint8(b64) {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  async function shimmedFetch(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
    if (url.startsWith('/api/oh-my-finals')) {
      const method = ((init && init.method) || 'GET').toUpperCase();
      let body = {};
      if (init && init.body != null) {
        if (typeof init.body === 'string') {
          try { body = JSON.parse(init.body); } catch (_e) { body = {}; }
        } else if (typeof init.body === 'object') {
          body = init.body;
        }
      }
      const res = await callMcpTool('app_http_proxy', { method, path: url, body });
      const status = Number((res && res.status) || 200);
      const ct = String((res && res.contentType) || 'application/json; charset=utf-8');
      const ok = status >= 200 && status < 300;
      return {
        ok,
        status,
        headers: { get: (k) => (String(k || '').toLowerCase() === 'content-type' ? ct : null) },
        async json() {
          if (res && res.json !== undefined) return res.json;
          return {};
        },
        async text() {
          if (res && res.json !== undefined) return JSON.stringify(res.json);
          return '';
        },
        async blob() {
          if (res && res.base64) {
            return new Blob([b64ToUint8(res.base64)], { type: ct });
          }
          return new Blob([], { type: ct });
        },
      };
    }
    if (nativeFetch) return nativeFetch(input, init);
    throw new Error('Blocked external fetch: ' + url);
  }

  // 3. EventSource shim for /api/oh-my-finals/cast/stream and /api/oh-my-finals/events
  class ShimmedEventSource {
    constructor(url) {
      this.url = String(url || '');
      this._listeners = {};
      this._closed = false;
      this._lastFrameId = 0;
      this._lastGradeAt = 0;
      if (this.url.includes('/cast/stream')) {
        this._timer = setInterval(() => this._pollCast(), 1100);
        setTimeout(() => this._pollCast(), 120);
      } else if (this.url.includes('/events')) {
        // Workspace updates handled via direct refreshes; emit ready once
        setTimeout(() => this._emit('ready', { ok: true }), 50);
      }
    }
    addEventListener(type, fn) {
      (this._listeners[type] || (this._listeners[type] = [])).push(fn);
    }
    removeEventListener(type, fn) {
      if (!this._listeners[type]) return;
      this._listeners[type] = this._listeners[type].filter(x => x !== fn);
    }
    _emit(type, data) {
      if (this._closed) return;
      const ev = { type, data: JSON.stringify(data) };
      (this._listeners[type] || []).forEach(fn => { try { fn(ev); } catch (_e) {} });
    }
    async _pollCast() {
      if (this._closed) return;
      try {
        const r = await shimmedFetch('/api/oh-my-finals/cast/status', { cache: 'no-store' });
        if (!r.ok) return;
        const st = await r.json();
        this._emit('status', st);
        const fid = Number(st && st.frame && (st.frame.id || st.frame.frameId) || 0);
        if (fid > 0 && fid !== this._lastFrameId) {
          this._lastFrameId = fid;
          this._emit('frame', st.frame);
        }
        const gat = Number(st && st.gradeRequestedAt || 0);
        if (gat > 0 && gat !== this._lastGradeAt) {
          this._lastGradeAt = gat;
          this._emit('grade-request', { at: gat });
        }
      } catch (_e) {}
    }
    close() {
      this._closed = true;
      if (this._timer) { clearInterval(this._timer); this._timer = null; }
    }
  }

  // 4. MutationObserver converting <img src="/api/oh-my-finals/cast/frame..."> thumbnails to Blob URLs
  const imgBlobCache = new Map();
  function hydrateCastImg(img) {
    if (!img || img.tagName !== 'IMG') return;
    const raw = img.getAttribute('src') || '';
    if (!raw.startsWith('/api/oh-my-finals/cast/frame')) return;
    if (img.dataset.omfHydrated === raw) return;
    img.dataset.omfHydrated = raw;
    if (imgBlobCache.has(raw)) {
      img.src = imgBlobCache.get(raw);
      return;
    }
    shimmedFetch(raw).then(r => (r.ok && r.status !== 204) ? r.blob() : null).then(blob => {
      if (!blob || !blob.size) return;
      const u = URL.createObjectURL(blob);
      imgBlobCache.set(raw, u);
      if (imgBlobCache.size > 48) {
        const firstKey = imgBlobCache.keys().next().value;
        try { URL.revokeObjectURL(imgBlobCache.get(firstKey)); } catch (_e) {}
        imgBlobCache.delete(firstKey);
      }
      if (img.dataset.omfHydrated === raw) img.src = u;
    }).catch(() => {});
  }
  const imgObserver = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'attributes' && m.attributeName === 'src') hydrateCastImg(m.target);
      if (m.type === 'childList') {
        m.addedNodes.forEach(n => {
          if (n && n.nodeType === 1) {
            if (n.tagName === 'IMG') hydrateCastImg(n);
            else if (n.querySelectorAll) n.querySelectorAll('img[src^="/api/oh-my-finals/cast/frame"]').forEach(hydrateCastImg);
          }
        });
      }
    }
  });
  imgObserver.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });

  // 4b. Global Cmd+V / Ctrl+V image paste support anywhere in the workbench (never interferes with text paste!)
  window.addEventListener('paste', (ev) => {
    try {
      const items = ev.clipboardData && ev.clipboardData.items;
      if (!items || !items.length) return;
      let imgFile = null;
      for (let i = 0; i < items.length; i++) {
        if (items[i] && items[i].type && items[i].type.startsWith('image/')) {
          imgFile = items[i].getAsFile();
          break;
        }
      }
      if (!imgFile) return;
      // Avoid double-handling when .omf-ide-right itself already catches onPaste
      if (ev.target && ev.target.closest && ev.target.closest('.omf-ide-right')) return;
      ev.preventDefault();
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        if (!dataUrl.startsWith('data:image/')) return;
        shimmedFetch('/api/oh-my-finals/cast/frame', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl, source: 'clipboard-paste' }),
        }).catch(() => {});
      };
      reader.readAsDataURL(imgFile);
    } catch (_e) {}
  });

  // 5. Antigravity AI Session Controller matching exact DSH InPageAiDrawer bridge.aiSession contract!
  //    - Primary (Zero-Config Auto Client Model): uses our plugin's official Antigravity sidecar (`agentapi`) to
  //      automatically run on Antigravity's current signed-in client model (e.g. Gemini 4 Neon / Pro / Flash)
  //      in BOTH the left sidebar full-page view (`global`) AND the conversation side pane (`aux_pane`)!
  //    - Secondary: owning conversation (`mcpApp.sendMessage`) in `aux_pane`, plus optional custom OpenAI-compatible API.
  function createAntigravityAiSession(initialBridgeStatus) {
    const UUID_RE = /^[a-f0-9-]{8,64}$/i;
    const EFFORT_LABELS = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra', max: 'Max' };
    const FALLBACK_AG_FAMILIES = [
      { provider: 'ag_bridge', model: 'auto', name: '跟随客户端', label: '跟随当前客户端模型', efforts: [], defaultEffort: '', slugByEffort: { default: 'auto' }, isAuto: true },
      { provider: 'ag_bridge', model: 'orchestrator-neon', name: 'Orchestrator (Neon)', label: 'Orchestrator (Neon)', efforts: [], defaultEffort: '', slugByEffort: { default: 'gemini-pro-orchestrator' } },
      { provider: 'ag_bridge', model: 'gemini-neon', name: 'Gemini Neon', label: 'Gemini Neon', efforts: [{ id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }, { id: 'xhigh', label: 'Extra' }], defaultEffort: 'high', slugByEffort: { low: 'gemini-4-neon-low', medium: 'gemini-4-neon-medium', high: 'gemini-4-neon-high', xhigh: 'gemini-4-neon-xhigh' } },
      { provider: 'ag_bridge', model: 'gemini-carbon', name: 'Gemini Carbon', label: 'Gemini Carbon', efforts: [{ id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }], defaultEffort: 'high', slugByEffort: { low: 'gemini-4-carbon-low', medium: 'gemini-4-carbon-medium', high: 'gemini-4-carbon-high' } },
      { provider: 'ag_bridge', model: 'gemini-helium', name: 'Gemini Helium', label: 'Gemini Helium', efforts: [{ id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }, { id: 'xhigh', label: 'Extra' }], defaultEffort: 'high', slugByEffort: { low: 'gemini-helium-low', medium: 'gemini-helium-medium', high: 'gemini-helium-high', xhigh: 'gemini-helium-xhigh' } },
      { provider: 'ag_bridge', model: 'gemini-hydrogen', name: 'Gemini Hydrogen', label: 'Gemini Hydrogen', efforts: [{ id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }, { id: 'xhigh', label: 'Extra' }], defaultEffort: 'high', slugByEffort: { low: 'gemini-4-hydrogen-low', medium: 'gemini-4-hydrogen-medium', high: 'gemini-4-hydrogen-high', xhigh: 'gemini-4-hydrogen-xhigh' } },
      { provider: 'ag_bridge', model: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash Lite', label: 'Gemini 3.5 Flash Lite', efforts: [], defaultEffort: '', slugByEffort: { default: 'gemini-3.5-flash-lite' } },
    ];
    const bs = (initialBridgeStatus && initialBridgeStatus.ok) ? initialBridgeStatus : {};
    let bridgeAvailable = Boolean(bs.bridgeAvailable);
    let clientModels = (Array.isArray(bs.clientModels) && bs.clientModels.length) ? bs.clientModels : FALLBACK_AG_FAMILIES;
    let catalogSource = String(bs.catalogSource || (bridgeAvailable ? 'transcript+verified' : 'none'));
    let defaultModelDisplay = String(bs.defaultModelDisplay || '');
    let defaultClientModel = String(bs.defaultClientModel || '');
    let agyAvailable = Boolean(bs.agyAvailable);

    function normModelSlug(slug) {
      return String(slug || '').trim().replace(/-tiered-(low|medium|high|xhigh|max)$/i, '-$1');
    }

    function prettyModelLabel(slug) {
      const s = normModelSlug(slug);
      if (!s) return '';
      if (s === 'auto') return defaultModelDisplay ? ('跟随客户端 · ' + defaultModelDisplay) : '跟随客户端';
      for (const fam of clientModels) {
        if (fam.isAuto) continue;
        const sbe = fam.slugByEffort || {};
        if (fam.model === s) return fam.name || s;
        for (const k of Object.keys(sbe)) {
          if (normModelSlug(sbe[k]) === s) {
            const effLabel = (k === 'default' || !k) ? '' : (EFFORT_LABELS[k] || k);
            return (fam.name || fam.model) + (effLabel ? (' (' + effLabel + ')') : '');
          }
        }
      }
      const m = s.match(/^(.+?)-(xhigh|high|medium|low|max)$/i);
      const base = m ? m[1] : s;
      const eff = m ? m[2].toLowerCase() : '';
      let disp = base;
      const cm = base.match(/^claude-([a-z]+)-(\d+)-(\d+)(.*)$/i);
      const gm = base.match(/^gemini-(?:\d+(?:\.\d+)?-)?([a-z0-9-]+)$/i);
      if (cm) disp = 'Claude ' + cm[1].charAt(0).toUpperCase() + cm[1].slice(1) + ' ' + cm[2] + '.' + cm[3] + (/think/i.test(cm[4]) ? ' (thinking)' : '');
      else if (gm) disp = 'Gemini ' + gm[1].split('-').map(w => w ? (w.charAt(0).toUpperCase() + w.slice(1)) : w).join(' ');
      return disp + (eff ? (' (' + (EFFORT_LABELS[eff] || eff) + ')') : '');
    }

    function findFamilyForSlug(slug) {
      const s = normModelSlug(slug);
      if (!s || s === 'auto' || s === 'default') {
        const autoFam = clientModels.find(m => m.model === 'auto' || m.isAuto);
        if (autoFam) return { family: autoFam.model, effort: '' };
      }
      for (const fam of clientModels) {
        if (fam.model === s) return { family: fam.model, effort: fam.defaultEffort || '' };
        const sbe = fam.slugByEffort || {};
        for (const k of Object.keys(sbe)) {
          if (normModelSlug(sbe[k]) === s) return { family: fam.model, effort: k === 'default' ? '' : k };
        }
      }
      const autoFam = clientModels.find(m => m.model === 'auto' || m.isAuto);
      if (autoFam) return { family: autoFam.model, effort: '' };
      const first = clientModels[1] || clientModels[0];
      return { family: first.model, effort: first.defaultEffort || '' };
    }

    function resolveAgSelection(family, effort) {
      const fam = clientModels.find(m => m.model === family) || clientModels[0];
      if (!fam) return { family: 'auto', effort: '', slug: 'auto', display: defaultModelDisplay ? ('跟随客户端 · ' + defaultModelDisplay) : '跟随客户端' };
      if (fam.isAuto || fam.model === 'auto') {
        return {
          family: 'auto',
          effort: '',
          slug: 'auto',
          display: fam.name || (defaultModelDisplay ? ('跟随客户端 · ' + defaultModelDisplay) : '跟随客户端'),
        };
      }
      const effs = Array.isArray(fam.efforts) ? fam.efforts : [];
      const sbe = fam.slugByEffort || {};
      if (!effs.length) {
        const slug = sbe.default || fam.model;
        return { family: fam.model, effort: '', slug, display: fam.name || fam.model };
      }
      const chosenEff = effs.some(e => e.id === effort) ? effort : (fam.defaultEffort || effs[effs.length - 1].id);
      const effObj = effs.find(e => e.id === chosenEff) || effs[0];
      const slug = sbe[chosenEff] || (effObj && effObj.slug) || fam.model;
      return {
        family: fam.model,
        effort: chosenEff,
        slug,
        display: (fam.name || fam.model) + (effObj ? (' (' + effObj.label + ')') : ''),
      };
    }

    const initParsed = findFamilyForSlug(bs.selectedAgModel || 'auto');
    let selectedAgFamily = initParsed.family;
    let selectedAgEffort = initParsed.effort;
    let llmConfig = bs.llmConfig || { configured: false, provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', availableModels: ['deepseek-chat', 'deepseek-reasoner'], presets: {} };
    let selectedMode = bridgeAvailable
      ? 'ag_bridge'
      : ((hostCaps && hostCaps.message) ? 'antigravity' : 'direct');
    let selectedDirectModel = (llmConfig && llmConfig.model) || 'deepseek-chat';

    let sessionId = null;
    let activeDrawerSid = null;
    let activeAgConvId = null;
    let activeDirectRunId = null;
    let messages = [];
    let running = false;
    let streamingText = '';
    let streamingReasoning = '';
    let streamingTools = [];
    let streamingActualModel = '';
    let error = null;
    let recentSessions = [];
    let pollTimer = null;
    let bridgeRetryTimer = null;
    let modelSyncTimer = null;
    let bridgeRetryAttempts = 0;
    const sentImagesByText = new Map();
    const requestedSlugByConvId = new Map();
    let pendingSendPayload = null;
    const listeners = new Set();

    const notify = () => { listeners.forEach(fn => { try { fn(); } catch (_e) {} }); };
    const stopPoll = () => { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } };
    const stopBridgeRetry = () => { if (bridgeRetryTimer) { clearTimeout(bridgeRetryTimer); bridgeRetryTimer = null; } };
    const stopModelSync = () => { if (modelSyncTimer) { clearInterval(modelSyncTimer); modelSyncTimer = null; } };

    async function refreshBridgeStatus(forceSwitch, forceRefreshCatalog, silentIfUnchanged) {
      try {
        const prevKey = bridgeAvailable + '|' + defaultClientModel + '|' + defaultModelDisplay;
        const r = await callMcpTool('app_ai_tutor', { action: 'bridge_status', refresh: Boolean(forceRefreshCatalog) });
        if (r && r.ok) {
          if (r.llmConfig) llmConfig = r.llmConfig;
          if (r.catalogSource) catalogSource = String(r.catalogSource);
          if (r.defaultModelDisplay != null) defaultModelDisplay = String(r.defaultModelDisplay);
          if (r.defaultClientModel != null) defaultClientModel = String(r.defaultClientModel);
          if (r.agyAvailable != null) agyAvailable = Boolean(r.agyAvailable);
          if (r.bridgeAvailable) {
            const wasOff = !bridgeAvailable;
            bridgeAvailable = true;
            stopBridgeRetry();
            if (Array.isArray(r.clientModels) && r.clientModels.length) {
              clientModels = r.clientModels;
            }
            if (wasOff || forceSwitch) {
              const p = findFamilyForSlug(r.selectedAgModel || 'auto');
              selectedAgFamily = p.family;
              selectedAgEffort = p.effort;
              selectedMode = 'ag_bridge';
            } else {
              const p = findFamilyForSlug('auto');
              selectedAgFamily = p.family;
              selectedAgEffort = p.effort;
            }
            const nextKey = bridgeAvailable + '|' + defaultClientModel + '|' + defaultModelDisplay;
            if (!silentIfUnchanged || nextKey !== prevKey) notify();
            return true;
          }
        }
      } catch (_e) {}
      return false;
    }

    // Live-sync displayed client model whenever user switches models in Antigravity main chat
    const syncModelNow = () => {
      try {
        if (typeof document !== 'undefined' && document.hidden) return;
      } catch (_e) {}
      if (bridgeAvailable) refreshBridgeStatus(false, true, true);
    };
    modelSyncTimer = setInterval(syncModelNow, 3500);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('focus', syncModelNow);
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', syncModelNow);
    }

    function scheduleBridgeRetry() {
      if (bridgeAvailable) return;
      stopBridgeRetry();
      const delays = [800, 1800, 3500, 7000, 12000];
      const delay = delays[Math.min(bridgeRetryAttempts, delays.length - 1)];
      bridgeRetryAttempts++;
      bridgeRetryTimer = setTimeout(async () => {
        bridgeRetryTimer = null;
        const ok = await refreshBridgeStatus(true);
        if (!ok && bridgeRetryAttempts < 12) scheduleBridgeRetry();
      }, delay);
    }

    if (!bridgeAvailable) scheduleBridgeRetry();

    function canUseAntigravityNative() {
      return Boolean(hostCaps && hostCaps.message);
    }

    function buildModelState() {
      const models = [];
      // 1. In conversation side pane (aux_pane), ALWAYS prioritize native owning conversation:
      //    this genuinely follows the live model dropdown even BEFORE a message is sent!
      if (canUseAntigravityNative()) {
        const label = '跟随当前对话 · ' + hostLabel;
        models.push({
          provider: 'antigravity',
          model: 'native',
          name: label,
          label,
          tip: '实时直连 ' + hostLabel + ' 当前对话，切换主对话框模型立即生效',
        });
        return { models, currentModel: { provider: 'antigravity', model: 'native' }, currentEffort: '' };
      }

      // 2. In global full-page view (no owning conversation), Antigravity offers no API to read
      //    the UI model dropdown before a turn runs; honestly label this as the latest main chat model.
      if (bridgeAvailable) {
        const autoLabel = defaultModelDisplay ? ('最近对话 · ' + defaultModelDisplay) : '最近主对话模型';
        models.push({
          provider: 'ag_bridge',
          model: 'auto',
          name: autoLabel,
          label: autoLabel,
          efforts: [],
          defaultEffort: '',
          tip: '全局视图未绑定主对话，受宿主 API 限制仅能读取最近一次主对话使用的模型' + (defaultModelDisplay ? ('：' + defaultModelDisplay) : '') + '。如需实时同步下拉框，请在对话右侧打开「刷题」面板。',
        });
        return { models, currentModel: { provider: 'ag_bridge', model: 'auto' }, currentEffort: '' };
      }

      models.push({
        provider: 'guide',
        model: 'unconfigured',
        name: bridgeRetryAttempts < 3 ? '正在连接客户端…' : '↻ 重试连接客户端',
        label: bridgeRetryAttempts < 3 ? ('正在连接 ' + hostLabel + '…') : ('↻ 重新连接 ' + hostLabel),
      });
      return { models, currentModel: { provider: 'guide', model: 'unconfigured' }, currentEffort: '' };
    }

    // ---- Floating In-Page LLM Config Modal Controller ----
    const modalEl = document.getElementById('omf-llm-modal-backdrop');
    const tipEl = document.getElementById('omf-llm-tip');
    const presetsEl = document.getElementById('omf-llm-presets');
    const urlInput = document.getElementById('omf-llm-url');
    const modelInput = document.getElementById('omf-llm-model');
    const chipsEl = document.getElementById('omf-llm-chips');
    const keyInput = document.getElementById('omf-llm-key');
    const statusEl = document.getElementById('omf-llm-status');
    const clearBtn = document.getElementById('omf-llm-clear');
    const testBtn = document.getElementById('omf-llm-test');
    const saveBtn = document.getElementById('omf-llm-save');
    const closeBtn = document.getElementById('omf-llm-close');
    let modalProvider = (llmConfig && llmConfig.provider) || 'deepseek';

    const FALLBACK_PRESETS = {
      deepseek: { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', defaultModel: 'deepseek-chat', models: ['deepseek-chat', 'deepseek-reasoner'] },
      gemini: { label: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', defaultModel: 'gemini-2.5-flash', models: ['gemini-2.5-flash', 'gemini-2.5-pro'] },
      openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-4o-mini', models: ['gpt-4o-mini', 'gpt-4o'] },
      ollama: { label: 'Ollama 本地', baseUrl: 'http://127.0.0.1:11434/v1', defaultModel: 'qwen2.5:7b', models: ['qwen2.5:7b', 'deepseek-r1:8b'] },
      custom: { label: '自定义兼容', baseUrl: '', defaultModel: '', models: [] },
    };

    function getPresets() {
      return (llmConfig && llmConfig.presets && Object.keys(llmConfig.presets).length) ? llmConfig.presets : FALLBACK_PRESETS;
    }

    function setModalStatus(kind, text) {
      if (!statusEl) return;
      statusEl.className = 'omf-llm-status' + (kind ? (' ' + kind) : '');
      statusEl.textContent = text || '';
    }

    function renderModalPresets() {
      if (!presetsEl || !chipsEl) return;
      const presets = getPresets();
      presetsEl.innerHTML = '';
      Object.keys(presets).forEach((k) => {
        const p = presets[k];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'omf-llm-pill' + (modalProvider === k ? ' active' : '');
        btn.textContent = p.label || k;
        btn.onclick = () => {
          modalProvider = k;
          if (p.baseUrl) urlInput.value = p.baseUrl;
          if (p.defaultModel) modelInput.value = p.defaultModel;
          setModalStatus('', '');
          renderModalPresets();
        };
        presetsEl.appendChild(btn);
      });
      const curP = presets[modalProvider] || { models: [] };
      chipsEl.innerHTML = '';
      (curP.models || []).forEach((m) => {
        const c = document.createElement('button');
        c.type = 'button';
        c.className = 'omf-llm-chip';
        c.textContent = m;
        c.onclick = () => { modelInput.value = m; };
        chipsEl.appendChild(c);
      });
    }

    function openLlmModal(queuedPayload) {
      if (queuedPayload) pendingSendPayload = queuedPayload;
      if (!modalEl) return;
      modalProvider = (llmConfig && llmConfig.provider) || 'deepseek';
      if (tipEl) {
        tipEl.innerHTML = canUseAntigravityNative()
          ? ('💡 当前已在 <strong>' + hostLabel + '</strong> 宿主面板中，默认即可 <strong>免配置直接使用宿主当前模型</strong>；如需独立侧栏极速流式回复，也可配置任意 OpenAI 兼容接口。')
          : ('💡 当前为独立视图（未绑定主对话）。配置任意 OpenAI 兼容 API（DeepSeek / Gemini / OpenAI / 本地 Ollama 免 Key）即可直接流式对话；或在 <strong>' + hostLabel + '</strong> 对话右侧打开「刷题」即可免 Key 直连宿主模型。');
      }
      const presets = getPresets();
      const curP = presets[modalProvider] || FALLBACK_PRESETS.deepseek;
      urlInput.value = (llmConfig && llmConfig.baseUrl) || curP.baseUrl || '';
      modelInput.value = (llmConfig && llmConfig.model) || curP.defaultModel || '';
      keyInput.value = '';
      keyInput.placeholder = (llmConfig && llmConfig.hasApiKey)
        ? ('已保存：' + llmConfig.apiKeyMask + '（留空保持不变）')
        : (modalProvider === 'ollama' ? '本地 Ollama 可留空' : '请输入 API Key（如 sk-...）');
      if (clearBtn) clearBtn.style.display = (llmConfig && llmConfig.hasApiKey) ? 'inline-block' : 'none';
      setModalStatus('', '');
      renderModalPresets();
      modalEl.classList.add('open');
      setTimeout(() => { try { (llmConfig && llmConfig.hasApiKey ? modelInput : keyInput).focus(); } catch (_e) {} }, 40);
    }

    function closeLlmModal(cancelled) {
      if (!modalEl) return;
      modalEl.classList.remove('open');
      if (cancelled && pendingSendPayload && !canUseAntigravityNative() && !(llmConfig && llmConfig.configured)) {
        const queued = pendingSendPayload;
        pendingSendPayload = null;
        messages = [...messages, {
          id: 'a_' + Date.now(),
          role: 'assistant',
          text: '当前处于独立刷题视图，尚未检测到可用客户端桥接或直连 API。\n\n你有两种方式立刻开启右侧直接对话：\n1. 点击模型菜单中的 **⚙ 配置第三方 API**，填入 DeepSeek / Gemini / OpenAI 兼容 Key（或本地 Ollama 免 Key）；\n2. 在 **' + hostLabel + '** 对话中打开「刷题」辅助面板，即可 **免 API Key 直接使用宿主当前模型**。',
        }];
        notify();
      } else if (cancelled) {
        pendingSendPayload = null;
      }
    }

    if (closeBtn) closeBtn.onclick = () => closeLlmModal(true);
    if (modalEl) modalEl.onclick = (ev) => { if (ev.target === modalEl) closeLlmModal(true); };
    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && modalEl && modalEl.classList.contains('open')) closeLlmModal(true);
    });
    if (clearBtn) clearBtn.onclick = async () => {
      const res = await callMcpTool('app_ai_tutor', { action: 'save_llm_config', clearApiKey: true });
      if (res && res.ok) {
        llmConfig = res;
        keyInput.value = '';
        keyInput.placeholder = '请输入 API Key（如 sk-...）';
        clearBtn.style.display = 'none';
        setModalStatus('ok', '已清除本地保存的 API Key');
        notify();
      }
    };
    if (testBtn) testBtn.onclick = async () => {
      testBtn.disabled = true;
      setModalStatus('', '');
      try {
        const res = await callMcpTool('app_ai_tutor', {
          action: 'test_llm_config',
          provider: modalProvider,
          baseUrl: urlInput.value.trim(),
          model: modelInput.value.trim(),
          apiKey: keyInput.value.trim(),
        });
        if (res && res.ok) setModalStatus('ok', '✅ 连通成功（' + res.latencyMs + ' ms · 模型：' + (res.model || modelInput.value.trim()) + '）');
        else setModalStatus('err', '❌ 测试失败：' + ((res && res.error) || '未知错误'));
      } catch (e) {
        setModalStatus('err', '❌ 测试异常：' + (e && e.message ? e.message : String(e)));
      } finally {
        testBtn.disabled = false;
      }
    };
    if (saveBtn) saveBtn.onclick = async () => {
      saveBtn.disabled = true;
      try {
        const res = await callMcpTool('app_ai_tutor', {
          action: 'save_llm_config',
          provider: modalProvider,
          baseUrl: urlInput.value.trim(),
          model: modelInput.value.trim(),
          apiKey: keyInput.value.trim(),
          keepExistingKey: true,
        });
        if (!res || !res.ok) {
          setModalStatus('err', '❌ 保存失败：' + ((res && res.error) || '请检查参数'));
          return;
        }
        llmConfig = res;
        if (!res.configured) {
          setModalStatus('err', '请填写完整的 Base URL、模型名与 API Key（本地 Ollama 除外）');
          return;
        }
        selectedMode = 'direct';
        selectedDirectModel = res.model;
        closeLlmModal(false);
        notify();
        if (pendingSendPayload) {
          const toSend = pendingSendPayload;
          pendingSendPayload = null;
          controller.send(toSend);
        }
      } catch (e) {
        setModalStatus('err', '❌ 保存异常：' + (e && e.message ? e.message : String(e)));
      } finally {
        saveBtn.disabled = false;
      }
    };

    async function refreshRecentSessions() {
      try {
        if (!bridgeAvailable) await refreshBridgeStatus(true);
        const r = await callMcpTool('app_ai_tutor', { action: 'list_sessions', limit: 16 });
        if (r && r.ok) {
          if (r.llmConfig) {
            llmConfig = r.llmConfig;
            if (!selectedDirectModel && llmConfig.model) selectedDirectModel = llmConfig.model;
          }
          if (Array.isArray(r.sessions)) {
            recentSessions = r.sessions.map(s => ({
              sessionId: s.conversationId,
              title: (s.source === 'direct' ? '🚀 ' : '') + (s.title || s.conversationId.slice(0, 10)),
              updatedAt: Number(s.updatedAt) || 0,
            }));
          }
          notify();
        }
      } catch (_e) {}
    }

    function stripVisiblePrompt(raw) {
      const s = String(raw || '');
      const idx = s.indexOf(USER_PROMPT_MARKER);
      return idx >= 0 ? s.slice(idx + USER_PROMPT_MARKER.length).trim() : s.trim();
    }

    function mapServerMessages(rawMsgs, convId) {
      const reqSlug = convId ? (requestedSlugByConvId.get(String(convId)) || '') : '';
      const reqNorm = normModelSlug(reqSlug);
      return (Array.isArray(rawMsgs) ? rawMsgs : []).map((m, i) => {
        if (m.role === 'user') {
          const clean = stripVisiblePrompt(m.content != null ? m.content : m.text);
          const imgs = sentImagesByText.get(clean) || [];
          return { id: m.id || ('u_' + i), role: 'user', text: clean, imageDataUrls: imgs };
        }
        const tools = Array.isArray(m.tools)
          ? m.tools
          : (Array.isArray(m.toolCalls) ? m.toolCalls.map(t => (String(t).startsWith('调用工具:') ? t : ('调用工具: ' + t))) : []);
        const actualRaw = String(m.actualModel || '').trim();
        const actualNorm = normModelSlug(actualRaw);
        const modelLabel = actualNorm ? prettyModelLabel(actualNorm) : '';
        let fallbackNotice = '';
        if (reqNorm && reqNorm !== 'auto' && actualNorm && actualNorm !== reqNorm && i === (rawMsgs.length - 1)) {
          fallbackNotice = '请求 ' + prettyModelLabel(reqNorm) + ' 不可用，实际生效：' + modelLabel;
        }
        return {
          id: m.id || ('a_' + i),
          role: 'assistant',
          text: m.content != null ? m.content : (m.text || ''),
          reasoning: m.thinking != null ? m.thinking : (m.reasoning || ''),
          tools,
          actualModel: actualNorm,
          modelLabel,
          fallbackNotice,
        };
      });
    }

    async function loadTranscript(sid) {
      if (!sid) return false;
      try {
        const r = await callMcpTool('app_ai_tutor', { action: 'read_transcript', conversationId: sid });
        if (!r || !r.ok) return false;
        const mapped = mapServerMessages(r.messages, sid);
        if (mapped.length > 0 || !running) messages = mapped;
        running = Boolean(r.running);
        streamingActualModel = running ? normModelSlug(r.actualModel || '') : '';
        streamingText = running ? String(r.streamingText || '') : '';
        streamingReasoning = running ? String(r.streamingReasoning || '') : '';
        streamingTools = running && Array.isArray(r.streamingTools) ? r.streamingTools : [];
        if (!running) stopPoll();
        notify();
        return true;
      } catch (_e) {
        return false;
      }
    }

    function startAgFollowPoll({ drawerSid, needle, sinceMs, expectedUserTurns }) {
      stopPoll();
      let ticks = 0;
      const myDrawerSid = drawerSid;
      pollTimer = setInterval(async () => {
        ticks++;
        if (activeDrawerSid !== myDrawerSid || ticks > 220) {
          stopPoll();
          running = false;
          streamingTools = [];
          notify();
          return;
        }
        try {
          const r = await callMcpTool('app_ai_tutor', {
            action: 'find_and_read_transcript',
            drawerSid: myDrawerSid,
            needle,
            sinceMs,
            conversationId: activeAgConvId || '',
          });
          if (!r || !r.ok || !r.found) return;
          const mapped = mapServerMessages(r.messages, r.conversationId || activeAgConvId || '');
          const userCount = mapped.filter(m => m.role === 'user').length;
          if (userCount < expectedUserTurns) return; // Wait for the newly sent turn to flush to transcript.jsonl

          activeAgConvId = r.conversationId || activeAgConvId;
          if (activeAgConvId) sessionId = 'ag_s:' + activeAgConvId + ':' + myDrawerSid;
          messages = mapped;
          running = Boolean(r.running);
          streamingActualModel = running ? normModelSlug(r.actualModel || '') : '';
          streamingText = running ? String(r.streamingText || '') : '';
          streamingReasoning = running ? String(r.streamingReasoning || '') : '';
          streamingTools = running && Array.isArray(r.streamingTools) ? r.streamingTools : [];

          if (!running) {
            stopPoll();
            const lastMsg = mapped[mapped.length - 1];
            const toolsUsed = (lastMsg && Array.isArray(lastMsg.tools)) ? lastMsg.tools.join(' ') : '';
            if (activeStudioNav && /finals_(publish_quiz|record_mistake|update_doc)/.test(toolsUsed)) {
              activeStudioNav.dispatch({ refresh: true });
            }
            refreshRecentSessions();
          }
          notify();
        } catch (_e) {}
      }, 750);
    }

    function startBridgeTranscriptPoll(cid, expectedUserTurns) {
      stopPoll();
      let ticks = 0;
      const targetCid = cid;
      pollTimer = setInterval(async () => {
        ticks++;
        if (sessionId !== targetCid || ticks > 260) {
          stopPoll();
          running = false;
          streamingTools = [];
          notify();
          return;
        }
        try {
          const r = await callMcpTool('app_ai_tutor', { action: 'read_transcript', conversationId: targetCid });
          if (!r || !r.ok) return;
          const mapped = mapServerMessages(r.messages, targetCid);
          const userCount = mapped.filter(m => m.role === 'user').length;
          if (userCount < expectedUserTurns) return;

          messages = mapped;
          running = Boolean(r.running);
          streamingActualModel = running ? normModelSlug(r.actualModel || '') : '';
          streamingText = running ? String(r.streamingText || '') : '';
          streamingReasoning = running ? String(r.streamingReasoning || '') : '';
          streamingTools = running && Array.isArray(r.streamingTools) ? r.streamingTools : [];

          if (!running) {
            stopPoll();
            const lastMsg = mapped[mapped.length - 1];
            const toolsUsed = (lastMsg && Array.isArray(lastMsg.tools)) ? lastMsg.tools.join(' ') : '';
            if (activeStudioNav && /finals_(publish_quiz|record_mistake|update_doc)/.test(toolsUsed)) {
              activeStudioNav.dispatch({ refresh: true });
            }
            refreshRecentSessions();
          }
          notify();
        } catch (_e) {}
      }, 550);
    }

    function startDirectPoll(runId) {
      stopPoll();
      let ticks = 0;
      pollTimer = setInterval(async () => {
        ticks++;
        if (activeDirectRunId !== runId || ticks > 800) {
          stopPoll();
          running = false;
          notify();
          return;
        }
        try {
          const r = await callMcpTool('app_ai_tutor', { action: 'direct_chat_poll', runId });
          if (!r || !r.ok) {
            stopPoll();
            running = false;
            error = (r && r.error) || '流式会话已中断';
            notify();
            return;
          }
          streamingText = String(r.streamingText || '');
          streamingReasoning = String(r.streamingReasoning || '');
          streamingTools = Array.isArray(r.streamingTools) ? r.streamingTools : [];
          if (r.done || !r.running) {
            stopPoll();
            activeDirectRunId = null;
            running = false;
            streamingText = '';
            streamingReasoning = '';
            streamingTools = [];
            if (r.error) error = r.error;
            if (Array.isArray(r.messages)) messages = mapServerMessages(r.messages);
            if (r.mutatedWorkspace && activeStudioNav) activeStudioNav.dispatch({ refresh: true });
            refreshRecentSessions();
          }
          notify();
        } catch (_e) {}
      }, 220);
    }

    refreshRecentSessions();

    const controller = {
      getSnapshot() {
        const ms = buildModelState();
        return {
          messages,
          running,
          streamingText,
          streamingReasoning,
          streamingTools,
          actualModelLabel: streamingActualModel ? prettyModelLabel(streamingActualModel) : '',
          error,
          sessionId,
          models: ms.models,
          currentModel: ms.currentModel,
          currentEffort: ms.currentEffort || '',
          recentSessions,
          pendingApproval: null,
          pendingQuestion: null,
        };
      },
      subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
      async selectModel(sel) {
        if (!sel || !sel.provider) return false;
        if (sel.provider === 'config') {
          openLlmModal(null);
          notify();
          return false;
        }
        if (sel.provider === 'ag_refresh') {
          const ok = await refreshBridgeStatus(false, true);
          notify();
          if (ok) {
            const cnt = clientModels.filter(m => !m.isAuto).length;
            const srcName = catalogSource === 'agy-cli' ? 'agy CLI' : '实测+历史';
            return '已刷新 ' + cnt + ' 个模型（' + srcName + '）';
          }
          return false;
        }
        if (sel.provider === 'guide') {
          const ok = await refreshBridgeStatus(true);
          error = ok ? null : ('暂未检测到 ' + hostLabel + ' 客户端桥接，请稍后点击重试。');
          notify();
          return ok ? (defaultModelDisplay ? ('跟随客户端 · ' + defaultModelDisplay) : '跟随当前客户端') : false;
        }
        if (sel.provider === 'ag_bridge' && bridgeAvailable) {
          selectedMode = 'ag_bridge';
          const nextFam = sel.model || selectedAgFamily;
          const nextEff = sel.effort != null ? sel.effort : selectedAgEffort;
          const resolved = resolveAgSelection(nextFam, nextEff);
          selectedAgFamily = resolved.family;
          selectedAgEffort = resolved.effort;
          error = null;
          callMcpTool('app_ai_tutor', { action: 'set_ag_model', model: resolved.slug }).catch(() => {});
          notify();
          return resolved.display;
        }
        if (sel.provider === 'antigravity' && canUseAntigravityNative()) {
          selectedMode = 'antigravity';
          error = null;
          notify();
          return true;
        }
        if (sel.provider === 'direct') {
          if (!llmConfig || !llmConfig.configured) {
            openLlmModal(null);
            return false;
          }
          selectedMode = 'direct';
          selectedDirectModel = sel.model || llmConfig.model;
          error = null;
          callMcpTool('app_ai_tutor', { action: 'save_llm_config', model: selectedDirectModel, keepExistingKey: true })
            .then((r) => { if (r && r.ok) { llmConfig = r; notify(); } })
            .catch(() => {});
          notify();
          return true;
        }
        return false;
      },
      async restoreLastSession() { await refreshRecentSessions(); return false; },
      async openSession(sid) {
        if (!sid) return false;
        stopPoll();
        activeAgConvId = null;
        activeDirectRunId = null;
        sessionId = sid;
        error = null;
        streamingText = '';
        streamingReasoning = '';
        streamingTools = [];
        streamingActualModel = '';
        if (String(sid).startsWith('omf_direct_')) {
          activeDrawerSid = null;
          if (llmConfig && llmConfig.configured) selectedMode = 'direct';
        } else if (String(sid).startsWith('ag_s:')) {
          const parts = String(sid).split(':');
          activeAgConvId = parts[1] || activeAgConvId;
          activeDrawerSid = parts[2] || null;
          if (canUseAntigravityNative()) selectedMode = 'antigravity';
        } else {
          activeAgConvId = sid;
          activeDrawerSid = null;
          if (bridgeAvailable) selectedMode = 'ag_bridge';
        }
        const ok = await loadTranscript(sid);
        if (ok && running) {
          const uCnt = messages.filter(m => m.role === 'user').length;
          if (activeDrawerSid) {
            startAgFollowPoll({
              drawerSid: activeDrawerSid,
              needle: '',
              sinceMs: Date.now() - 60000,
              expectedUserTurns: uCnt,
            });
          } else if (UUID_RE.test(String(sid))) {
            startBridgeTranscriptPoll(String(sid), uCnt);
          }
        }
        return ok;
      },
      reset() {
        stopPoll();
        if (activeDirectRunId) {
          callMcpTool('app_ai_tutor', { action: 'direct_chat_cancel', runId: activeDirectRunId }).catch(() => {});
          activeDirectRunId = null;
        }
        sessionId = null;
        activeDrawerSid = null;
        messages = [];
        running = false;
        streamingText = '';
        streamingReasoning = '';
        streamingTools = [];
        streamingActualModel = '';
        error = null;
        notify();
      },
      cancel() {
        stopPoll();
        if (activeDirectRunId) {
          const rid = activeDirectRunId;
          activeDirectRunId = null;
          callMcpTool('app_ai_tutor', { action: 'direct_chat_cancel', runId: rid }).catch(() => {});
        }
        running = false;
        streamingText = '';
        streamingReasoning = '';
        streamingTools = [];
        streamingActualModel = '';
        notify();
      },
      async send(payload) {
        const { visiblePrompt, contextPrefix, imageParts, imageDataUrls, title } = payload || {};
        const promptText = String(visiblePrompt || '').trim();
        if (!promptText) return;
        error = null;
        const imgs = Array.isArray(imageDataUrls) ? imageDataUrls.slice(0, 4) : [];
        if (imgs.length) sentImagesByText.set(promptText, imgs);

        const useNative = canUseAntigravityNative();
        if (!useNative && !bridgeAvailable) {
          await refreshBridgeStatus(true);
        }
        const useBridge = !useNative && bridgeAvailable;

        // ===== Engine 0 (Global View Fallback): Latest Main Chat Model via Sidecar Bridge =====
        if (useBridge) {
          const existingCid = (sessionId && UUID_RE.test(String(sessionId))) ? String(sessionId) : '';
          const prevUserTurns = messages.filter(m => m.role === 'user').length;
          const hasImgs = (Array.isArray(imageParts) && imageParts.length > 0) || imgs.length > 0;
          const imgNote = hasImgs
            ? '\n[Antigravity 实时读图] 已同步最新平板/手写画面到本地工作台，请直接调用 oh-my-finals_workbench 的 finals_read_tablet_pages 工具读取图像并逐行批改或讲解（用户已常驻授权读图，无需询问是否允许读图）。'
            : '';
          const prefix = (contextPrefix ? (contextPrefix + imgNote) : imgNote.trim()).trim();
          const fullPrompt = ((prefix ? (prefix + '\n\n') : '') + USER_PROMPT_MARKER + '\n' + promptText).trim();
          const sentAt = Date.now();
          const chosenModel = 'auto';
          const modelDisplay = defaultModelDisplay ? ('最近主对话模型 · ' + defaultModelDisplay) : '最近主对话模型';

          messages = [...messages, { id: 'u_' + sentAt, role: 'user', text: promptText, imageDataUrls: imgs }];
          running = true;
          streamingText = '';
          streamingReasoning = '';
          streamingTools = ['已自动连接 ' + modelDisplay + '，正在思考…'];
          notify();

          try {
            const res = await callMcpTool('app_ai_tutor', {
              action: 'bridge_send',
              conversationId: existingCid,
              model: chosenModel,
              title: title || ('刷题助教 · ' + promptText.slice(0, 24)),
              prompt: fullPrompt,
            });
            if (!res || !res.ok || !res.conversationId) {
              // If bridge momentarily restarted, refresh status once and fall back cleanly
              running = false;
              streamingTools = [];
              error = '客户端模型桥接调用失败：' + ((res && res.error) || '请稍后重试');
              notify();
              return;
            }
            sessionId = res.conversationId;
            if (chosenModel && chosenModel !== 'auto') {
              requestedSlugByConvId.set(String(res.conversationId), normModelSlug(res.resolvedModel || chosenModel));
            } else {
              requestedSlugByConvId.delete(String(res.conversationId));
            }
            if (res.resolvedModel) streamingActualModel = normModelSlug(res.resolvedModel);
            notify();
            startBridgeTranscriptPoll(res.conversationId, prevUserTurns + 1);
            return;
          } catch (e) {
            running = false;
            streamingTools = [];
            error = '发送失败：' + (e && e.message ? e.message : String(e));
            notify();
            return;
          }
        }

        // ===== Engine 1: Antigravity Owning Conversation Chat (`aux_pane` sync mode) =====
        if (useNative) {
          if (!activeDrawerSid) {
            activeDrawerSid = 'omf_ag_' + Math.random().toString(16).slice(2, 10);
          }
          const prevUserTurns = messages.filter(m => m.role === 'user').length;
          const hasImgs = (Array.isArray(imageParts) && imageParts.length > 0) || imgs.length > 0;
          const imgNote = hasImgs
            ? '\n[Antigravity 实时读图] 已同步当前平板/手写画面，请直接调用 finals_read_tablet_pages 读取最新图像并逐行分析作答（已常驻授权，无需询问是否允许读图）。'
            : '';
          const sidTag = '<!--omf-s:' + activeDrawerSid + '-->';
          const prefix = (contextPrefix ? (contextPrefix + imgNote) : imgNote.trim()).trim();
          const fullPrompt = ((prefix ? (prefix + '\n') : '') + sidTag + '\n' + USER_PROMPT_MARKER + '\n' + promptText).trim();
          const sentAt = Date.now();

          messages = [...messages, { id: 'u_' + sentAt, role: 'user', text: promptText, imageDataUrls: imgs }];
          running = true;
          streamingText = '';
          streamingReasoning = '';
          streamingTools = ['已送达 ' + hostLabel + '，正在思考…'];
          notify();

          try {
            const resp = await mcpApp.sendMessage({ role: 'user', content: [{ type: 'text', text: fullPrompt }] });
            if (resp && resp.isError) {
              running = false;
              streamingTools = [];
              error = 'Antigravity 对话发送失败（可能当前视图未绑定对话），可点右上角模型菜单配置直连 API。';
              notify();
              return;
            }
            startAgFollowPoll({
              drawerSid: activeDrawerSid,
              needle: promptText.slice(0, 48),
              sinceMs: sentAt - 10000,
              expectedUserTurns: prevUserTurns + 1,
            });
            return;
          } catch (e) {
            running = false;
            streamingTools = [];
            error = '发送失败：' + (e && e.message ? e.message : String(e));
            notify();
            return;
          }
        }

        // No bridge and no native host conversation available
        error = '暂未连接到 ' + hostLabel + ' 客户端模型，请点击左下角重试连接，或在对话右侧打开「刷题」面板。';
        notify();
        return;
      },
      dispose() {
        stopPoll();
        stopBridgeRetry();
        stopModelSync();
        if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
          window.removeEventListener('focus', syncModelNow);
        }
        if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
          document.removeEventListener('visibilitychange', syncModelNow);
        }
        listeners.clear();
      },
    };
    return controller;
  }

  // 6. Boot MCP App -> hydrate storage -> mount ORIGINAL DeepSeek Harness FinalsStudioPage!
  mcpApp.ontoolinput = () => {};
  mcpApp.ontoolresult = (result) => {
    const sc = result && result.structuredContent;
    if (sc && sc.focus) {
      if (activeStudioNav) activeStudioNav.dispatch(sc.focus);
      else pendingToolFocus = sc.focus;
    }
  };
  mcpApp.onhostcontextchanged = applyHostCtx;

  async function boot() {
    let initialLsStore = {};
    let initialBridgeStatus = null;
    try {
      await mcpApp.connect();
      hostCaps = mcpApp.getHostCapabilities() || {};
      const hostVer = (typeof mcpApp.getHostVersion === 'function') ? mcpApp.getHostVersion() : null;
      hostLabel = detectHostLabel(hostVer);
      window.__OMF_SYNC_HOST_CTX__ = {
        supported: Boolean(hostCaps && hostCaps.updateModelContext && typeof mcpApp.updateModelContext === 'function'),
        hostLabel,
        push: async (summaryText) => {
          try {
            if (!hostCaps || !hostCaps.updateModelContext || typeof mcpApp.updateModelContext !== 'function') return false;
            const txt = String(summaryText || '').trim();
            if (!txt) return false;
            await mcpApp.updateModelContext({
              content: [{ type: 'text', text: '[oh-my-finals 当前上下文] ' + txt }],
            });
            return true;
          } catch (_e) {
            return false;
          }
        },
      };
      applyHostCtx(mcpApp.getHostContext());
      const [st, brSt] = await Promise.all([
        callMcpTool('app_get_state', {}).catch(() => null),
        callMcpTool('app_ai_tutor', { action: 'bridge_status' }).catch(() => null),
      ]);
      if (st) {
        lsApiAvailable = Boolean(st.lsApiAvailable);
        if (st.prefs && st.prefs.lsStore && typeof st.prefs.lsStore === 'object') {
          initialLsStore = st.prefs.lsStore;
        }
      }
      if (brSt && brSt.ok) initialBridgeStatus = brSt;
    } catch (_e) {}

    const storageShim = createStorageShim(initialLsStore);
    const factory = window.__OMF_FACTORY__;
    if (typeof factory !== 'function') {
      document.getElementById('omf-mount').innerHTML = '<div class="omf-boot">❌ 加载原版 DSH 客户端模块失败</div>';
      return;
    }

    const dshMod = factory(
      (id) => {
        if (id === 'react') return window.React;
        throw new Error('Unsupported module: ' + id);
      },
      storageShim,
      shimmedFetch,
      ShimmedEventSource
    );

    // Capture original FinalsStudioPage & its studioFace via mock Cordis ctx
    let CapturedPage = null;
    let capturedFace = null;
    const mockCtx = {
      on: () => {},
      get: () => null,
      inject: () => {},
      effect: () => {},
      layout: { selectPanel: () => {}, toggleSidebar: () => {} },
      slots: {
        inject: (slotName, fn) => {
          if (slotName === 'main') {
            try { fn(); } catch (_e) {}
          }
        },
        register: (meta, Comp) => {
          if (meta && meta.name === 'main') {
            CapturedPage = Comp;
            if (typeof meta.inject === 'function') capturedFace = meta.inject();
          }
          return () => {};
        },
      },
    };

    dshMod.apply(mockCtx);
    if (!CapturedPage || !capturedFace) {
      document.getElementById('omf-mount').innerHTML = '<div class="omf-boot">❌ 未能捕获 FinalsStudioPage</div>';
      return;
    }

    // Wire our Antigravity AI Session Controller & deep-link nav into the original FinalsStudioPage!
    capturedFace.aiSession = createAntigravityAiSession(initialBridgeStatus);
    capturedFace.openConversation = null;
    capturedFace.toggleSidebar = null;
    activeStudioNav = capturedFace.studioNav;

    const mountEl = document.getElementById('omf-mount');
    const root = window.ReactDOM.createRoot(mountEl);
    root.render(window.React.createElement(CapturedPage, capturedFace));

    // Apply any initial focus intent from finals_open_workbench (and auto-open AI drawer on wide screens!)
    setTimeout(() => {
      const intent = Object.assign({}, pendingToolFocus || {});
      if (window.innerWidth >= 920 && intent.openAi === undefined) {
        intent.openAi = true;
      }
      if (Object.keys(intent).length > 0 && activeStudioNav) {
        activeStudioNav.dispatch(intent);
      }
      pendingToolFocus = null;
    }, 60);
  }

  boot();
})();
</script>
</body>
</html>
"""


def main() -> None:
    ext_iife = build_ext_apps_iife()
    katex_css, katex_js = build_offline_katex()
    react_js = VENDOR_REACT.read_text(encoding="utf-8").replace("</script>", "<\\/script>")
    react_dom_js = VENDOR_REACT_DOM.read_text(encoding="utf-8").replace("</script>", "<\\/script>")
    dsh_client_js = build_dsh_client_wrapped()

    card_html = CARD_HTML_TEMPLATE.replace("/*__EXT_APPS_IIFE__*/", ext_iife)
    OUT_CARD.parent.mkdir(parents=True, exist_ok=True)
    OUT_CARD.write_text(card_html, encoding="utf-8")

    wb_html = (
        WORKBENCH_HTML_TEMPLATE
        .replace("/*__KATEX_CSS__*/", katex_css)
        .replace("/*__KATEX_JS__*/", katex_js)
        .replace("/*__REACT_JS__*/", react_js)
        .replace("/*__REACT_DOM_JS__*/", react_dom_js)
        .replace("/*__EXT_APPS_IIFE__*/", ext_iife)
        .replace("/*__DSH_CLIENT_JS__*/", dsh_client_js)
    )
    OUT_WORKBENCH.write_text(wb_html, encoding="utf-8")

    print(f"Built {OUT_CARD.name}: {len(card_html.encode('utf-8')) / 1024:.1f} KiB")
    print(f"Built {OUT_WORKBENCH.name}: {len(wb_html.encode('utf-8')) / 1024:.1f} KiB (1:1 DSH v2.2 client.js embedded!)")


if __name__ == "__main__":
    main()
