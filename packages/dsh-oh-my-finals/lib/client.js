window.__ModuleLoader__.load({
  id: 'dsh-oh-my-finals',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

    const React = require('react');
    const { useState, useEffect, useMemo, useRef, useCallback } = React;
    const h = React.createElement;

    const PANEL_ID = 'oh-my-finals';
    const STYLE_TAG_ID = 'dsh-oh-my-finals-styles-v8';
    const KATEX_CSS_ID = 'dsh-oh-my-finals-katex-css';
    const KATEX_JS_ID = 'dsh-oh-my-finals-katex-js';
    const API_BASE = '/api/oh-my-finals';
    const USER_PROMPT_MARKER = '<!--OMF_USER-->';
    const PREFS_STORAGE_KEY = 'dsh_omf_prefs_v1';

    // Shared reactive preferences store (synced across 刷题 panel + DSH Native Settings tab!)
    const omfPrefs = (() => {
      const defaults = { sidebarMode: 'hover', instantGradeDefault: true };
      let state = { ...defaults };
      try {
        const raw = JSON.parse(localStorage.getItem(PREFS_STORAGE_KEY) || 'null');
        if (raw && typeof raw === 'object') state = { ...defaults, ...raw };
      } catch {}
      const listeners = new Set();
      return {
        get() { return state; },
        set(patch) {
          state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
          try { localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(state)); } catch {}
          listeners.forEach(fn => { try { fn(state); } catch {} });
        },
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
      };
    })();

    const SANDBOX_TEMPLATE = `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<int> a = {5, 2, 9, 1, 5, 6};
    sort(a.begin(), a.end());
    for (int x : a) cout << x << " ";
    cout << "\\n";
    return 0;
}
`;

    // ===== Minimal Monochrome SVG Icon Helper (Native DSH / Linear Aesthetic) =====
    function Icon({ name, size }) {
      const s = size || 14;
      const p = {
        width: s, height: s, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { flexShrink: 0, display: 'inline-block' },
      };
      switch (name) {
        case 'sidebar-glyph':
          return h('svg', p, h('rect', { x: 3, y: 3, width: 18, height: 18, rx: 4 }), h('path', { d: 'M8 12l2.5 2.5L16 9' }));
        case 'refresh':
          return h('svg', p, h('path', { d: 'M21 12a9 9 0 1 1-2.64-6.36' }), h('polyline', { points: '21 3 21 9 15 9' }));
        case 'code':
          return h('svg', p, h('polyline', { points: '16 18 22 12 16 6' }), h('polyline', { points: '8 6 2 12 8 18' }));
        case 'play':
          return h('svg', p, h('polygon', { points: '6 4 20 12 6 20 6 4' }));
        case 'check':
          return h('svg', p, h('polyline', { points: '20 6 9 17 4 12' }));
        case 'sparkles':
          return h('svg', p, h('path', { d: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z' }));
        case 'chat':
          return h('svg', p, h('path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }));
        case 'panel':
          return h('svg', p, h('rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }), h('line', { x1: 9, y1: 3, x2: 9, y2: 21 }));
        case 'focus':
          return h('svg', p, h('polyline', { points: '15 3 21 3 21 9' }), h('polyline', { points: '9 21 3 21 3 15' }), h('line', { x1: 21, y1: 3, x2: 14, y2: 10 }), h('line', { x1: 3, y1: 21, x2: 10, y2: 14 }));
        case 'reset':
          return h('svg', p, h('path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8' }), h('polyline', { points: '3 3 3 8 8 8' }));
        case 'save':
          return h('svg', p, h('path', { d: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z' }), h('polyline', { points: '17 21 17 13 7 13 7 21' }), h('polyline', { points: '7 3 7 8 15 8' }));
        case 'eye':
          return h('svg', p, h('path', { d: 'M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z' }), h('circle', { cx: 12, cy: 12, r: 3 }));
        case 'plus':
          return h('svg', p, h('line', { x1: 12, y1: 5, x2: 12, y2: 19 }), h('line', { x1: 5, y1: 12, x2: 19, y2: 12 }));
        case 'left':
          return h('svg', p, h('polyline', { points: '15 18 9 12 15 6' }));
        case 'right':
          return h('svg', p, h('polyline', { points: '9 18 15 12 9 6' }));
        case 'close':
          return h('svg', p, h('line', { x1: 18, y1: 6, x2: 6, y2: 18 }), h('line', { x1: 6, y1: 6, x2: 18, y2: 18 }));
        case 'send':
          return h('svg', p, h('line', { x1: 22, y1: 2, x2: 11, y2: 13 }), h('polygon', { points: '22 2 15 22 11 13 2 9 22 2' }));
        case 'stop':
          return h('svg', p, h('rect', { x: 6, y: 6, width: 12, height: 12, rx: 2, fill: 'currentColor' }));
        case 'lightbulb':
          return h('svg', p, h('path', { d: 'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z' }));
        case 'tablet':
          return h('svg', p, h('rect', { x: 4, y: 2, width: 16, height: 20, rx: 2 }), h('line', { x1: 12, y1: 18, x2: 12.01, y2: 18 }));
        case 'cast':
          return h('svg', p, h('path', { d: 'M2 16.1A5 5 0 0 1 5.9 20M2 12.05A9 9 0 0 1 9.95 20M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6' }), h('line', { x1: 2, y1: 20, x2: 2.01, y2: 20 }));
        case 'qr':
          return h('svg', p, h('rect', { x: 3, y: 3, width: 7, height: 7, rx: 1 }), h('rect', { x: 14, y: 3, width: 7, height: 7, rx: 1 }), h('rect', { x: 3, y: 14, width: 7, height: 7, rx: 1 }), h('path', { d: 'M14 14h3v3h-3zM18 18h3v3h-3zM18 14h3M14 19v2' }));
        case 'monitor':
          return h('svg', p, h('rect', { x: 2, y: 3, width: 20, height: 14, rx: 2 }), h('line', { x1: 8, y1: 21, x2: 16, y2: 21 }), h('line', { x1: 12, y1: 17, x2: 12, y2: 21 }));
        case 'image':
          return h('svg', p, h('rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }), h('circle', { cx: 8.5, cy: 8.5, r: 1.5 }), h('polyline', { points: '21 15 16 10 5 21' }));
        case 'external':
          return h('svg', p, h('path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }), h('polyline', { points: '15 3 21 3 21 9' }), h('line', { x1: 10, y1: 14, x2: 21, y2: 3 }));
        case 'trash':
          return h('svg', p, h('polyline', { points: '3 6 5 6 21 6' }), h('path', { d: 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6' }));
        case 'copy':
          return h('svg', p, h('rect', { x: 9, y: 9, width: 13, height: 13, rx: 2 }), h('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }));
        case 'usb':
          return h('svg', p, h('circle', { cx: 10, cy: 7, r: 1.5 }), h('circle', { cx: 4, cy: 20, r: 1.5 }), h('path', { d: 'M4.7 19.3L19 5' }), h('path', { d: 'M21 3l-3 1 2 2 1-3z' }), h('path', { d: 'M9.26 7.68L5 12l2 5' }), h('path', { d: 'M10 14l5 2 3.5-3.5' }), h('path', { d: 'M18 12l1-1 1 1-1 1-1-1z' }));
        case 'arrow-up':
          return h('svg', p, h('line', { x1: 12, y1: 19, x2: 12, y2: 5 }), h('polyline', { points: '5 12 12 5 19 12' }));
        case 'lock':
          return h('svg', p, h('rect', { x: 5, y: 11, width: 14, height: 10, rx: 2 }), h('path', { d: 'M8 11V7a4 4 0 0 1 8 0v4' }));
        case 'terminal':
          return h('svg', p, h('rect', { x: 2, y: 4, width: 20, height: 16, rx: 2 }), h('polyline', { points: '6 9 10 12 6 15' }), h('line', { x1: 12, y1: 15, x2: 17, y2: 15 }));
        case 'list':
          return h('svg', p, h('line', { x1: 8, y1: 6, x2: 21, y2: 6 }), h('line', { x1: 8, y1: 12, x2: 21, y2: 12 }), h('line', { x1: 8, y1: 18, x2: 21, y2: 18 }), h('line', { x1: 3, y1: 6, x2: 3.01, y2: 6 }), h('line', { x1: 3, y1: 12, x2: 3.01, y2: 12 }), h('line', { x1: 3, y1: 18, x2: 3.01, y2: 18 }));
        case 'clock':
          return h('svg', p, h('circle', { cx: 12, cy: 12, r: 9 }), h('polyline', { points: '12 7 12 12 15 14' }));
        case 'box':
          return h('svg', p, h('path', { d: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z' }), h('polyline', { points: '3.27 6.96 12 12.01 20.73 6.96' }), h('line', { x1: 12, y1: 22.08, x2: 12, y2: 12 }));
        case 'grid':
          return h('svg', p, h('rect', { x: 3, y: 3, width: 7, height: 7, rx: 1.5 }), h('rect', { x: 14, y: 3, width: 7, height: 7, rx: 1.5 }), h('rect', { x: 3, y: 14, width: 7, height: 7, rx: 1.5 }), h('rect', { x: 14, y: 14, width: 7, height: 7, rx: 1.5 }));
        case 'choice':
          return h('svg', p, h('circle', { cx: 12, cy: 12, r: 9 }), h('polyline', { points: '9 12 11 14 15 10' }));
        case 'fill':
          return h('svg', p, h('path', { d: 'M12 20h9' }), h('path', { d: 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z' }));
        case 'step':
          return h('svg', p, h('path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }), h('polyline', { points: '14 2 14 8 20 8' }), h('line', { x1: 8, y1: 13, x2: 16, y2: 13 }), h('line', { x1: 8, y1: 17, x2: 13, y2: 17 }));
        case 'panel-close':
          return h('svg', p, h('rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }), h('line', { x1: 9, y1: 3, x2: 9, y2: 21 }), h('polyline', { points: '15 9 12 12 15 15' }));
        case 'panel-open':
          return h('svg', p, h('rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }), h('line', { x1: 9, y1: 3, x2: 9, y2: 21 }), h('polyline', { points: '13 9 16 12 13 15' }));
        case 'chevron-down':
          return h('svg', p, h('polyline', { points: '6 9 12 15 18 9' }));
        case 'pin':
          return h('svg', p, h('path', { d: 'M12 17v5' }), h('path', { d: 'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z' }));
        case 'upload':
          return h('svg', p, h('path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }), h('polyline', { points: '17 8 12 3 7 8' }), h('line', { x1: 12, y1: 3, x2: 12, y2: 15 }));
        case 'shield':
          return h('svg', p, h('path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' }));
        case 'cpu':
          return h('svg', p, h('rect', { x: 4, y: 4, width: 16, height: 16, rx: 2 }), h('rect', { x: 9, y: 9, width: 6, height: 6 }), h('line', { x1: 9, y1: 1, x2: 9, y2: 4 }), h('line', { x1: 15, y1: 1, x2: 15, y2: 4 }), h('line', { x1: 9, y1: 20, x2: 9, y2: 23 }), h('line', { x1: 15, y1: 20, x2: 15, y2: 23 }), h('line', { x1: 20, y1: 9, x2: 23, y2: 9 }), h('line', { x1: 20, y1: 14, x2: 23, y2: 14 }), h('line', { x1: 1, y1: 9, x2: 4, y2: 9 }), h('line', { x1: 1, y1: 14, x2: 4, y2: 14 }));
        case 'edit':
          return h('svg', p, h('path', { d: 'M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7' }), h('path', { d: 'M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z' }));
        default:
          return null;
      }
    }

    // ===== Native DeepSeek Harness CSS (v3: Browser Tabs + In-Page AI Drawer + Tablet Cast) =====
    const STUDIO_CSS = `
.omf-root {
  --omf-bg: var(--dsw-alias-bg-base, #151517);
  --omf-surface: var(--dsw-alias-bg-layer-1, #1e1e20);
  --omf-surface-2: var(--dsw-alias-bg-layer-2, #262629);
  --omf-surface-3: var(--dsw-alias-bg-layer-3, #2f3034);
  --omf-hover: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.055));
  --omf-active: var(--dsw-alias-interactive-bg-active, rgba(255, 255, 255, 0.1));
  --omf-border: var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.07));
  --omf-border-strong: var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.13));
  --omf-text: var(--dsw-alias-label-primary, #f4f4f6);
  --omf-muted: var(--dsw-alias-label-secondary, #9ea3ad);
  --omf-dim: var(--dsw-alias-label-tertiary, #6e737d);
  --omf-brand: var(--dsw-static-deepseek-450, #5686fe);
  --omf-brand-soft: rgba(86, 134, 254, 0.13);
  --omf-cta-bg: var(--dsw-alias-brand-primary, #f4f4f6);
  --omf-cta-fg: var(--dsw-alias-bg-base, #151517);
  --omf-green: var(--dsw-alias-state-success-primary, var(--dsw-static-green-400, #4ed17e));
  --omf-green-soft: rgba(78, 209, 126, 0.11);
  --omf-red: var(--dsw-alias-state-error-primary, var(--dsw-static-red-400, #f25a5a));
  --omf-red-soft: rgba(242, 90, 90, 0.11);
  --omf-amber: var(--dsw-alias-state-warn-primary, var(--dsw-static-amber-400, #f7ad31));
  --omf-amber-soft: rgba(247, 173, 49, 0.11);
  --omf-cyan: #5bc0de;
  --omf-cyan-soft: rgba(91, 192, 222, 0.11);
  --omf-mx-teal: #2cb5a0;
  --omf-mx-teal-bg: #1f8f7e;
  --omf-mx-teal-hover: #24a490;
  --omf-mono: ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace;

  display: flex;
  flex-direction: column;
  position: relative;
  height: 100%;
  width: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--omf-bg);
  color: var(--omf-text);
  font-family: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", system-ui, sans-serif);
  font-size: 14px;
  line-height: 1.65;
  -webkit-font-smoothing: antialiased;
}
.omf-root * { box-sizing: border-box; }
body:not([data-ds-dark-theme]) .omf-root {
  --omf-surface: var(--dsw-static-neutral-bluish-50, #f7f8fa);
  --omf-surface-2: var(--dsw-static-neutral-bluish-100, #eef0f4);
  --omf-surface-3: var(--dsw-static-neutral-bluish-00, #ffffff);
  --omf-border: var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.08));
  --omf-border-strong: var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.14));
}
.omf-root .katex { font-size: 1.04em; color: var(--omf-text); }
.omf-root .katex-display { margin: 0.45em 0; overflow-x: auto; padding: 3px 0; }

/* Single Clean 48px Top Header (Native Electron Window Drag Region!) */
.omf-topbar {
  height: 48px;
  min-height: 48px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 14px;
  padding-left: max(14px, var(--dsh-frame-leading-clearance, 14px));
  padding-right: max(14px, var(--dsh-frame-trailing-clearance, 14px));
  background: var(--omf-bg);
  border-bottom: 1px solid var(--omf-border);
  flex-shrink: 0;
  -webkit-app-region: drag;
  user-select: none;
}
.omf-topbar button, .omf-topbar .omf-seg, .omf-topbar select, .omf-topbar input {
  -webkit-app-region: no-drag;
}
.omf-top-left, .omf-top-center, .omf-top-right {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}
.omf-seg {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 8px;
  background: var(--omf-surface);
  border: 1px solid var(--omf-border);
  gap: 2px;
}
.omf-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: var(--omf-muted);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s, color 0.12s;
}
.omf-seg-btn:hover { color: var(--omf-text); background: var(--omf-hover); }
.omf-seg-btn.active {
  background: var(--omf-surface-3);
  color: var(--omf-text);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.16);
}
.omf-pill-num {
  font-family: var(--omf-mono);
  font-size: 10.5px;
  color: var(--omf-red);
  padding: 0 4px;
  border-radius: 99px;
  background: var(--omf-red-soft);
}

/* Clean Buttons */
.omf-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid var(--omf-border-strong);
  background: var(--omf-surface);
  color: var(--omf-text);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: background 0.12s, border-color 0.12s, opacity 0.12s;
}
.omf-btn:hover:not(:disabled) { background: var(--omf-surface-2); }
.omf-btn:disabled { opacity: 0.42; cursor: not-allowed; }
.omf-btn-ghost { border-color: transparent; background: transparent; color: var(--omf-muted); }
.omf-btn-ghost:hover:not(:disabled) { background: var(--omf-hover); color: var(--omf-text); }
.omf-btn-sm { height: 26px; padding: 0 8px; font-size: 12px; border-radius: 6px; }
.omf-btn-cta { background: var(--omf-cta-bg); border-color: var(--omf-cta-bg); color: var(--omf-cta-fg); font-weight: 600; }
.omf-btn-cta:hover:not(:disabled) { opacity: 0.9; background: var(--omf-cta-bg); }
.omf-btn-brand { background: var(--omf-brand); border-color: var(--omf-brand); color: #ffffff; font-weight: 600; }
.omf-btn-brand:hover:not(:disabled) { filter: brightness(1.08); background: var(--omf-brand); }
.omf-btn-green { background: var(--omf-green-soft); border-color: rgba(78, 209, 126, 0.35); color: var(--omf-green); }
.omf-btn-red { background: var(--omf-red-soft); border-color: rgba(242, 90, 90, 0.35); color: var(--omf-red); }
.omf-btn-amber { background: var(--omf-amber-soft); border-color: rgba(247, 173, 49, 0.35); color: var(--omf-amber); }

.omf-select, .omf-input, .omf-textarea {
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--omf-border-strong);
  background: var(--omf-bg);
  color: var(--omf-text);
  font-size: 13px;
  outline: none;
}
.omf-select:focus, .omf-input:focus, .omf-textarea:focus { border-color: var(--omf-brand); }
.omf-input { font-family: var(--omf-mono); }
.omf-textarea { width: 100%; min-height: 82px; resize: vertical; font-family: inherit; }

/* Main Workspace Frame (Center Study + Right In-Page AI Drawer) */
.omf-body { flex: 1; min-height: 0; display: flex; overflow: hidden; position: relative; }
.omf-workspace-main { flex: 1; min-width: 0; min-height: 0; display: flex; overflow: hidden; position: relative; }
.omf-drill-shell { flex: 1; min-width: 0; min-height: 0; display: flex; overflow: hidden; position: relative; }

/* ===== Modern Linear / Arc-Style Hover-to-Expand Question Sidebar ===== */
.omf-rail-host {
  position: relative;
  display: flex;
  flex-shrink: 0;
  min-height: 0;
  z-index: 32;
}
.omf-rail-host.auto {
  width: 46px;
  min-width: 46px;
}
.omf-rail-host.pinned {
  width: 266px;
  min-width: 266px;
}
.omf-rail {
  width: 266px;
  min-width: 266px;
  background: var(--omf-bg);
  border-right: 1px solid var(--omf-border);
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}
.omf-rail-flyout {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  z-index: 34;
  border-right: 1px solid var(--omf-border-strong);
  opacity: 0;
  transform: translateX(-14px);
  pointer-events: none;
  visibility: hidden;
  transition: transform 180ms var(--ds-ease-in-out, cubic-bezier(0.2, 0.8, 0.2, 1)), opacity 145ms ease, visibility 0s linear 180ms;
}
.omf-rail-flyout.open {
  opacity: 1;
  transform: translateX(0);
  pointer-events: auto;
  visibility: visible;
  box-shadow: 14px 0 36px rgba(0, 0, 0, 0.36);
  transition: transform 180ms var(--ds-ease-in-out, cubic-bezier(0.2, 0.8, 0.2, 1)), opacity 140ms ease, visibility 0s linear 0s;
}
body:not([data-ds-dark-theme]) .omf-rail-flyout.open {
  box-shadow: 12px 0 32px rgba(15, 23, 42, 0.14);
}
.omf-pin-btn.pinned {
  color: var(--omf-brand);
  background: var(--omf-brand-soft);
}
.omf-rail-top {
  height: 44px;
  padding: 0 10px 0 12px;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.omf-quiz-select-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
  height: 30px;
  border-radius: 7px;
  border: 1px solid transparent;
  display: flex;
  align-items: center;
  padding: 0 8px;
  gap: 6px;
  transition: background 0.12s, border-color 0.12s;
}
.omf-quiz-select-wrap:hover, .omf-quiz-select-wrap:focus-within {
  background: var(--omf-surface);
  border-color: var(--omf-border);
}
.omf-quiz-select-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--omf-text);
  font-size: 12.5px;
  font-weight: 600;
  pointer-events: none;
}
.omf-quiz-select-chev {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  pointer-events: none;
  color: var(--omf-dim);
}
.omf-quiz-select {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
  border: none;
  margin: 0;
}

/* Linear / Vercel Clean Underline Type Tabs */
.omf-btabs {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 0 10px;
  border-bottom: 1px solid var(--omf-border);
  overflow-x: auto;
  scrollbar-width: none;
  flex-shrink: 0;
}
.omf-btabs::-webkit-scrollbar { display: none; }
.omf-btab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 33px;
  padding: 0 7px;
  border: none;
  background: transparent;
  color: var(--omf-dim);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: color 0.12s;
}
.omf-btab:hover { color: var(--omf-text); }
.omf-btab.active { color: var(--omf-text); font-weight: 600; }
.omf-btab.active::after {
  content: '';
  position: absolute;
  left: 5px;
  right: 5px;
  bottom: 0;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--omf-brand);
}
.omf-btab-cnt {
  font-family: var(--omf-mono);
  font-size: 10px;
  color: var(--omf-dim);
  opacity: 0.8;
}
.omf-btab.active .omf-btab-cnt { color: var(--omf-brand); opacity: 1; }

.omf-btab-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--omf-bg);
}
.omf-rail-subbar {
  position: relative;
  padding: 6px 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-bottom: 1px solid var(--omf-border);
  flex-shrink: 0;
}
.omf-filter-links {
  display: flex;
  align-items: center;
  gap: 3px;
}
.omf-flink {
  border: none;
  background: transparent;
  padding: 3px 7px;
  border-radius: 6px;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--omf-dim);
  cursor: pointer;
  transition: background 0.12s, color 0.12s;
}
.omf-flink:hover { color: var(--omf-muted); background: var(--omf-hover); }
.omf-flink.active { color: var(--omf-text); background: var(--omf-surface-2); font-weight: 600; }

/* Sleek Linear-Style Pill Switch (replaces ugly native checkbox!) */
.omf-switch-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: none;
  background: transparent;
  color: var(--omf-dim);
  font-size: 11px;
  cursor: pointer;
  padding: 2px 0;
}
.omf-switch-btn.on { color: var(--omf-muted); }
.omf-switch-track {
  width: 24px;
  height: 13px;
  border-radius: 99px;
  background: var(--omf-surface-2);
  border: 1px solid var(--omf-border-strong);
  position: relative;
  transition: background 0.15s, border-color 0.15s;
}
.omf-switch-btn.on .omf-switch-track {
  background: var(--omf-brand);
  border-color: var(--omf-brand);
}
.omf-switch-thumb {
  position: absolute;
  top: 1px;
  left: 1px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--omf-muted);
  transition: transform 0.15s, background 0.15s;
}
.omf-switch-btn.on .omf-switch-thumb {
  transform: translateX(11px);
  background: #ffffff;
}
.omf-prog-track {
  width: 100%;
  height: 3px;
  border-radius: 99px;
  background: var(--omf-surface-2);
  overflow: hidden;
}
.omf-prog-fill { height: 100%; border-radius: 99px; background: var(--omf-brand); opacity: 0.85; transition: width 0.25s ease; }

.omf-rail-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.omf-qrow {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 10px 9px 12px;
  border-radius: 9px;
  border: none;
  background: transparent;
  color: var(--omf-muted);
  text-align: left;
  cursor: pointer;
  width: 100%;
  transition: background 0.12s, color 0.12s;
}
.omf-qrow:hover { background: var(--omf-hover); color: var(--omf-text); }
.omf-qrow.active {
  background: var(--omf-surface);
  color: var(--omf-text);
}
.omf-qrow.active::before {
  content: '';
  position: absolute;
  left: 3px;
  top: 8px;
  bottom: 8px;
  width: 2.5px;
  border-radius: 2px;
  background: var(--omf-brand);
}
.omf-qstatus {
  width: 15px;
  height: 15px;
  margin-top: 2px;
  border-radius: 50%;
  border: 1.5px solid var(--omf-border-strong);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: transparent;
  transition: border-color 0.12s, background 0.12s;
}
.omf-qstatus.correct { border-color: var(--omf-green); background: var(--omf-green-soft); color: var(--omf-green); }
.omf-qstatus.wrong { border-color: var(--omf-red); background: var(--omf-red-soft); color: var(--omf-red); }
.omf-qstatus.rescued { border-color: var(--omf-amber); background: var(--omf-amber-soft); color: var(--omf-amber); }
.omf-qstatus.pending { border-color: var(--omf-brand); background: var(--omf-brand-soft); color: var(--omf-brand); }
.omf-qstatus.answered { border-color: var(--omf-cyan); background: var(--omf-cyan-soft); color: var(--omf-cyan); }
.omf-qrow-title {
  font-size: 12.5px;
  font-weight: 500;
  color: inherit;
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.omf-qrow.active .omf-qrow-title { font-weight: 600; color: var(--omf-text); }
.omf-qrow-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 3px;
  font-family: var(--omf-mono);
  font-size: 10.5px;
  color: var(--omf-dim);
}
.omf-rail-foot {
  padding: 10px 12px;
  border-top: 1px solid var(--omf-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: var(--omf-bg);
}

/* Slim Collapsed Icon Rail (46px — Clean Arc / VS Code Aesthetic, Zero Cramped Letters!) */
.omf-rail-slim {
  width: 46px;
  min-width: 46px;
  background: var(--omf-bg);
  border-right: 1px solid var(--omf-border);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 8px 0;
  gap: 4px;
  flex-shrink: 0;
  overflow-y: auto;
}
.omf-vtab {
  position: relative;
  width: 34px;
  height: 32px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--omf-dim);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.12s, color 0.12s;
}
.omf-vtab:hover { background: var(--omf-hover); color: var(--omf-text); }
.omf-vtab.active {
  background: var(--omf-surface);
  color: var(--omf-text);
}
.omf-vtab.active::before {
  content: '';
  position: absolute;
  left: -6px;
  top: 7px;
  bottom: 7px;
  width: 2.5px;
  border-radius: 0 3px 3px 0;
  background: var(--omf-brand);
}
.omf-vsep { width: 20px; height: 1px; background: var(--omf-border); margin: 4px 0; }
.omf-vnum {
  width: 28px;
  height: 26px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-family: var(--omf-mono);
  font-size: 11px;
  font-weight: 500;
  color: var(--omf-dim);
  transition: background 0.12s, color 0.12s, border-color 0.12s;
}
.omf-vnum:hover { background: var(--omf-hover); color: var(--omf-text); }
.omf-vnum.correct { color: var(--omf-green); background: var(--omf-green-soft); }
.omf-vnum.wrong { color: var(--omf-red); background: var(--omf-red-soft); }
.omf-vnum.rescued { color: var(--omf-amber); background: var(--omf-amber-soft); }
.omf-vnum.active {
  color: var(--omf-text);
  background: var(--omf-surface-2);
  border-color: var(--omf-border-strong);
  font-weight: 600;
}
.omf-vnum.correct.active { color: var(--omf-green); border-color: rgba(78, 209, 126, 0.45); }
.omf-vnum.wrong.active { color: var(--omf-red); border-color: rgba(242, 90, 90, 0.45); }

/* Main Content Areas */
.omf-stage-scroll { flex: 1; min-width: 0; overflow-y: auto; padding: 20px 24px 52px; }
.omf-stage-inner { max-width: 780px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
.omf-wide-inner { max-width: 960px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }

/* ===== Authentic Matrix Lab Exam Layout (Multi-File / Empty main.cpp + Split Playground) ===== */
.omf-mx-shell {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  overflow: hidden;
  background: var(--omf-bg);
}
.omf-mx-left {
  display: flex;
  flex-direction: column;
  min-width: 280px;
  min-height: 0;
  overflow: hidden;
  background: var(--omf-bg);
}
.omf-mx-vsplit {
  width: 7px;
  flex-shrink: 0;
  cursor: col-resize;
  background: var(--omf-bg);
  border-left: 1px solid var(--omf-border);
  border-right: 1px solid var(--omf-border);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.12s;
}
.omf-mx-vsplit:hover { background: var(--omf-surface-2); }
.omf-mx-vsplit::after {
  content: '';
  width: 2px;
  height: 22px;
  border-radius: 2px;
  background: var(--omf-dim);
  opacity: 0.55;
}
.omf-mx-right {
  flex: 1;
  min-width: 340px;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--omf-surface);
}
.omf-mx-bar {
  height: 38px;
  min-height: 38px;
  padding: 0 12px;
  border-bottom: 1px solid var(--omf-border);
  background: var(--omf-bg);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
}
.omf-mx-tabs {
  display: flex;
  align-items: stretch;
  height: 100%;
  gap: 2px;
  overflow-x: auto;
  scrollbar-width: none;
  min-width: 0;
}
.omf-mx-tabs::-webkit-scrollbar { display: none; }
.omf-mx-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 11px;
  height: 100%;
  border: none;
  background: transparent;
  color: var(--omf-muted);
  font-family: var(--omf-mono);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: color 0.12s;
}
.omf-mx-tab:hover { color: var(--omf-text); }
.omf-mx-tab.active { color: var(--omf-mx-teal); font-weight: 600; }
.omf-mx-tab.active::after {
  content: '';
  position: absolute;
  left: 6px;
  right: 6px;
  bottom: 0;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--omf-mx-teal);
}
.omf-mx-tab-desc {
  font-family: inherit;
  font-size: 13px;
}
.omf-mx-doc {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 22px 36px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.omf-mx-title {
  font-size: 18px;
  font-weight: 600;
  color: var(--omf-text);
  letter-spacing: -0.01em;
  line-height: 1.35;
}
.omf-mx-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--omf-muted);
  padding-bottom: 10px;
  border-bottom: 1px solid var(--omf-border);
}
.omf-mx-meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.omf-mx-editor-wrap {
  flex: 1;
  min-height: 180px;
  display: flex;
  overflow: hidden;
  background: var(--omf-surface);
  position: relative;
}
.omf-mx-gutter {
  width: 44px;
  padding: 12px 10px 12px 4px;
  text-align: right;
  font-family: var(--omf-mono);
  font-size: 13px;
  line-height: 1.62;
  color: var(--omf-dim);
  background: var(--omf-surface);
  user-select: none;
  overflow: hidden;
  flex-shrink: 0;
}
.omf-mx-code-ta {
  flex: 1;
  width: 100%;
  height: 100%;
  border: none;
  outline: none;
  resize: none;
  padding: 12px 14px 12px 6px;
  background: var(--omf-surface);
  color: var(--omf-text);
  font-family: var(--omf-mono);
  font-size: 13px;
  line-height: 1.62;
  tab-size: 4;
  white-space: pre;
  overflow: auto;
}
.omf-mx-code-ta[readonly] {
  color: var(--omf-muted);
  background: var(--omf-bg);
}
.omf-mx-ro-badge {
  position: absolute;
  top: 8px;
  right: 12px;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 6px;
  background: var(--omf-surface-2);
  border: 1px solid var(--omf-border-strong);
  color: var(--omf-muted);
  font-size: 11px;
  pointer-events: none;
}

/* Matrix Split 2-Column Playground (Left: stdin input | Right: output / judge terminal) */
.omf-mx-pg {
  height: 206px;
  min-height: 145px;
  border-top: 1px solid var(--omf-border-strong);
  background: #101113;
  display: grid;
  grid-template-columns: 1fr 1fr;
  flex-shrink: 0;
  overflow: hidden;
}
body:not([data-ds-dark-theme]) .omf-mx-pg {
  background: var(--omf-surface);
}
.omf-mx-pg-in {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  border-right: 1px solid var(--omf-border-strong);
}
.omf-mx-pg-ta {
  flex: 1;
  width: 100%;
  height: 100%;
  border: none;
  outline: none;
  resize: none;
  padding: 10px 12px;
  background: transparent;
  color: var(--omf-text);
  font-family: var(--omf-mono);
  font-size: 12.5px;
  line-height: 1.55;
}
.omf-mx-pg-ta::placeholder { color: var(--omf-dim); }
.omf-mx-pg-sample-btn {
  position: absolute;
  top: 6px;
  right: 8px;
  height: 21px;
  padding: 0 7px;
  border-radius: 5px;
  border: 1px solid var(--omf-border);
  background: var(--omf-surface);
  color: var(--omf-muted);
  font-size: 11px;
  cursor: pointer;
}
.omf-mx-pg-sample-btn:hover { color: var(--omf-text); background: var(--omf-surface-2); }
.omf-mx-pg-out {
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  padding: 10px 13px;
  font-family: var(--omf-mono);
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--omf-muted);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* Matrix Bottom Footer Bars */
.omf-mx-foot {
  height: 44px;
  min-height: 44px;
  padding: 0 12px;
  border-top: 1px solid var(--omf-border);
  background: var(--omf-bg);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
}
.omf-btn-mx-submit {
  background: var(--omf-mx-teal-bg);
  border-color: var(--omf-mx-teal-bg);
  color: #ffffff;
  font-weight: 600;
}
.omf-btn-mx-submit:hover:not(:disabled) {
  background: var(--omf-mx-teal-hover);
  border-color: var(--omf-mx-teal-hover);
}

/* Split Workbench (Tablet Cast & General Split) */
.omf-ide-split {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(300px, 46%) minmax(340px, 54%);
  overflow: hidden;
}
@media (max-width: 900px) {
  .omf-ide-split { grid-template-columns: 1fr; overflow-y: auto; }
}
.omf-ide-left {
  overflow-y: auto;
  padding: 16px 18px 46px;
  border-right: 1px solid var(--omf-border);
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.omf-ide-right {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  background: var(--omf-surface);
}
.omf-ide-bar {
  height: 42px;
  padding: 0 12px;
  border-bottom: 1px solid var(--omf-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
  overflow-x: auto;
}
.omf-editor-wrap {
  flex: 1;
  min-height: 200px;
  display: flex;
  overflow: hidden;
  background: var(--omf-bg);
  position: relative;
}
.omf-gutter {
  width: 42px;
  padding: 12px 8px 12px 4px;
  text-align: right;
  font-family: var(--omf-mono);
  font-size: 13px;
  line-height: 1.6;
  color: var(--omf-dim);
  background: var(--omf-bg);
  border-right: 1px solid var(--omf-border);
  user-select: none;
  overflow: hidden;
  flex-shrink: 0;
}
.omf-code-ta {
  flex: 1;
  width: 100%;
  height: 100%;
  border: none;
  outline: none;
  resize: none;
  padding: 12px 14px;
  background: var(--omf-bg);
  color: var(--omf-text);
  font-family: var(--omf-mono);
  font-size: 13px;
  line-height: 1.6;
  tab-size: 4;
  white-space: pre;
  overflow: auto;
}
.omf-console {
  height: 220px;
  min-height: 155px;
  border-top: 1px solid var(--omf-border);
  background: var(--omf-surface);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}
.omf-console-head {
  height: 36px;
  padding: 0 12px;
  border-bottom: 1px solid var(--omf-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
}
.omf-console-body {
  flex: 1;
  overflow-y: auto;
  padding: 10px 14px;
  font-family: var(--omf-mono);
  font-size: 12.5px;
}

/* Tablet Cast Stage */
.omf-cast-subbar {
  padding: 6px 12px;
  border-bottom: 1px solid var(--omf-border);
  background: var(--omf-bg);
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  flex-shrink: 0;
}
.omf-cast-stage {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: var(--omf-bg);
}
.omf-cast-qr-card {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px;
  border-radius: 10px;
  background: var(--omf-surface);
  border: 1px solid var(--omf-border);
}
.omf-qr-box {
  background: #ffffff;
  padding: 6px;
  border-radius: 8px;
  flex-shrink: 0;
  line-height: 0;
}
.omf-cast-frame-box {
  flex: 1;
  min-height: 240px;
  border-radius: 10px;
  border: 1px solid var(--omf-border);
  background: var(--omf-surface);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  position: relative;
  padding: 10px;
}
.omf-cast-media {
  max-width: 100%;
  max-height: 100%;
  border-radius: 6px;
  object-fit: contain;
  display: block;
}

/* ===== Redesigned In-Page Right AI Tutor Sidebar (Native DeepSeek / Cursor / Claude Aesthetic) ===== */
.omf-ai-drawer {
  width: 368px;
  min-width: 330px;
  max-width: 42vw;
  background: var(--omf-bg);
  border-left: 1px solid var(--omf-border);
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex-shrink: 0;
  overflow: hidden;
}
.omf-ai-head {
  height: 44px;
  padding: 0 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
}
.omf-ai-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--omf-green);
  flex-shrink: 0;
}
.omf-ai-status-dot.busy {
  background: var(--omf-brand);
  box-shadow: 0 0 8px var(--omf-brand);
}
.omf-ai-msgs {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px 16px 16px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

/* Editorial Empty State */
.omf-ai-empty {
  margin: auto 0;
  padding: 12px 2px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.omf-ai-empty-mark {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: var(--omf-surface);
  border: 1px solid var(--omf-border);
  color: var(--omf-brand);
  display: flex;
  align-items: center;
  justify-content: center;
}
.omf-ai-starters {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
}
.omf-ai-starter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 9px 12px;
  border-radius: 10px;
  border: 1px solid var(--omf-border);
  background: var(--omf-surface);
  color: var(--omf-text);
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
  transition: background 0.12s, border-color 0.12s, transform 0.12s;
}
.omf-ai-starter:hover:not(:disabled) {
  background: var(--omf-surface-2);
  border-color: var(--omf-border-strong);
}
.omf-ai-starter-arrow { color: var(--omf-dim); transition: transform 0.12s, color 0.12s; flex-shrink: 0; }
.omf-ai-starter:hover .omf-ai-starter-arrow { color: var(--omf-text); transform: translateX(2px); }

/* Clean Conversation Messages (Borderless Assistant + Soft User Pill) */
.omf-msg {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 100%;
}
.omf-msg.user { align-items: flex-end; }
.omf-msg-user-pill {
  padding: 9px 13px;
  border-radius: 15px 15px 4px 15px;
  background: var(--omf-surface-2);
  color: var(--omf-text);
  font-size: 13px;
  line-height: 1.62;
  max-width: 90%;
  word-break: break-word;
}
.omf-msg-attach {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.omf-msg-thumb {
  max-width: 230px;
  max-height: 145px;
  border-radius: 8px;
  border: 1px solid var(--omf-border);
  object-fit: cover;
  display: block;
}
.omf-msg-attach-cap {
  font-size: 11px;
  color: var(--omf-dim);
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.omf-msg.assistant {
  align-items: flex-start;
  padding-right: 4px;
}
.omf-ai-author {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--omf-dim);
}
.omf-msg-prose {
  width: 100%;
  font-size: 13.5px;
  line-height: 1.72;
  color: var(--omf-text);
  word-break: break-word;
}
.omf-think {
  font-size: 12px;
  color: var(--omf-dim);
  border-left: 1.5px solid var(--omf-border-strong);
  padding: 2px 0 2px 10px;
  margin-bottom: 6px;
}
.omf-think summary { cursor: pointer; font-weight: 500; color: var(--omf-muted); list-style: none; }
.omf-think summary::-webkit-details-marker { display: none; }
.omf-tool-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: var(--omf-mono);
  font-size: 11px;
  color: var(--omf-muted);
  background: var(--omf-surface);
  border: 1px solid var(--omf-border);
  border-radius: 6px;
  padding: 2px 7px;
  margin: 0 4px 6px 0;
}
.omf-ai-notice {
  padding: 9px 12px;
  border-radius: 10px;
  background: var(--omf-surface);
  border: 1px solid var(--omf-border);
  border-left: 2.5px solid var(--omf-amber);
  color: var(--omf-muted);
  font-size: 12px;
  line-height: 1.55;
}

/* Unified Cursor / Claude-Style Floating Composer Dock */
.omf-ai-dock {
  padding: 4px 12px 12px;
  background: var(--omf-bg);
  flex-shrink: 0;
}
.omf-composer {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 9px 10px 8px;
  border-radius: 14px;
  background: var(--omf-surface);
  border: 1px solid var(--omf-border-strong);
  transition: border-color 0.14s, box-shadow 0.14s;
}
.omf-composer:focus-within {
  border-color: rgba(86, 134, 254, 0.55);
  box-shadow: 0 0 0 3px rgba(86, 134, 254, 0.08);
}
.omf-composer-top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.omf-ctx-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  height: 22px;
  padding: 0 7px;
  border-radius: 6px;
  border: 1px solid var(--omf-border);
  background: var(--omf-surface-2);
  color: var(--omf-muted);
  font-size: 11.5px;
  cursor: pointer;
  overflow: hidden;
  transition: color 0.12s, background 0.12s;
}
.omf-ctx-pill:hover { color: var(--omf-text); background: var(--omf-surface-3); }
.omf-ctx-pill.off { background: transparent; border-style: dashed; color: var(--omf-dim); }
.omf-ctx-pill-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.omf-ai-ta {
  width: 100%;
  border: none;
  outline: none;
  background: transparent;
  color: var(--omf-text);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.55;
  resize: none;
  min-height: 36px;
  max-height: 120px;
  padding: 2px 2px;
}
.omf-ai-ta::placeholder { color: var(--omf-dim); }
.omf-composer-bot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.omf-quick-links {
  display: flex;
  align-items: center;
  gap: 2px;
  overflow-x: auto;
  scrollbar-width: none;
  min-width: 0;
}
.omf-quick-links::-webkit-scrollbar { display: none; }
.omf-qlink {
  height: 24px;
  padding: 0 7px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: var(--omf-muted);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: background 0.12s, color 0.12s;
}
.omf-qlink:hover:not(:disabled) { background: var(--omf-hover); color: var(--omf-text); }
.omf-qlink.accent { color: var(--omf-brand); }
.omf-qlink:disabled { opacity: 0.4; cursor: not-allowed; }
.omf-send-circle {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: none;
  background: var(--omf-cta-bg);
  color: var(--omf-cta-fg);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: opacity 0.12s, transform 0.12s;
}
.omf-send-circle:hover:not(:disabled) { opacity: 0.88; }
.omf-send-circle:disabled { opacity: 0.25; cursor: not-allowed; }
.omf-send-circle.stop { background: var(--omf-red-soft); color: var(--omf-red); border: 1px solid rgba(242, 90, 90, 0.35); }

/* Matte Cards & Tags */
.omf-card {
  background: var(--omf-surface);
  border: 1px solid var(--omf-border);
  border-radius: 12px;
  padding: 18px 20px;
}
.omf-meta-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.omf-prob-head {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 14px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--omf-border);
}
.omf-prob-title-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
.omf-prob-sub-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.omf-meta-tags { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.omf-chip {
  font-family: var(--omf-mono);
  font-size: 11px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 6px;
  background: var(--omf-surface-2);
  color: var(--omf-muted);
  border: 1px solid var(--omf-border);
  white-space: nowrap;
  flex-shrink: 0;
}
.omf-chip.p0 { color: var(--omf-amber); background: var(--omf-amber-soft); border-color: transparent; }
.omf-chip.code { color: var(--omf-brand); background: var(--omf-brand-soft); border-color: transparent; }
.omf-chip.ac { color: var(--omf-green); background: var(--omf-green-soft); border-color: transparent; }
.omf-chip.err { color: var(--omf-red); background: var(--omf-red-soft); border-color: transparent; }

/* Options */
.omf-opts { display: flex; flex-direction: column; gap: 8px; margin-top: 14px; }
.omf-opt {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  width: 100%;
  text-align: left;
  padding: 11px 14px;
  border-radius: 10px;
  border: 1px solid var(--omf-border);
  background: var(--omf-bg);
  color: var(--omf-text);
  font-size: 14px;
  cursor: pointer;
  transition: border-color 0.12s, background 0.12s;
}
.omf-opt:hover:not(:disabled) { border-color: var(--omf-border-strong); background: var(--omf-surface-2); }
.omf-opt.selected { border-color: var(--omf-brand); background: var(--omf-brand-soft); }
.omf-opt.correct { border-color: var(--omf-green); background: var(--omf-green-soft); }
.omf-opt.wrong { border-color: var(--omf-red); background: var(--omf-red-soft); }
.omf-opt-key {
  font-family: var(--omf-mono);
  font-weight: 700;
  font-size: 12px;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  border: 1px solid var(--omf-border-strong);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--omf-muted);
  background: var(--omf-surface);
}
.omf-opt.correct .omf-opt-key { border-color: var(--omf-green); color: var(--omf-green); }
.omf-opt.wrong .omf-opt-key { border-color: var(--omf-red); color: var(--omf-red); }

/* Diagrams & Rich Text */
.omf-diag-box {
  margin: 14px 0;
  border-radius: 10px;
  border: 1px solid var(--omf-border);
  background: var(--omf-bg);
  padding: 12px 14px;
  overflow-x: auto;
}
.omf-diag-cap { font-size: 12px; font-weight: 500; color: var(--omf-muted); margin-bottom: 8px; }
.omf-diag-svg { display: flex; justify-content: center; }
.omf-diag-svg svg { max-width: 100%; height: auto; display: block; }
.omf-rt pre {
  background: var(--omf-bg);
  border: 1px solid var(--omf-border);
  border-radius: 8px;
  padding: 10px 12px;
  overflow-x: auto;
  font-family: var(--omf-mono);
  font-size: 12.5px;
  margin: 8px 0;
}
.omf-rt code.omf-code {
  font-family: var(--omf-mono);
  font-size: 0.9em;
  padding: 1px 5px;
  border-radius: 5px;
  background: var(--omf-surface-2);
  border: 1px solid var(--omf-border);
}
.omf-rt blockquote.omf-quote {
  margin: 10px 0;
  padding: 8px 12px;
  border-left: 2.5px solid var(--omf-border-strong);
  border-radius: 0 8px 8px 0;
  background: var(--omf-bg);
  color: var(--omf-muted);
  font-size: 13px;
  line-height: 1.6;
}
.omf-rt table { border-collapse: collapse; width: 100%; margin: 8px 0; font-size: 13px; }
.omf-rt th, .omf-rt td { border: 1px solid var(--omf-border); padding: 6px 10px; text-align: left; }
.omf-rt th { background: var(--omf-bg); font-weight: 600; color: var(--omf-muted); }
.omf-rt h1, .omf-rt h2, .omf-rt h3 { margin: 12px 0 6px; font-weight: 600; }
.omf-rt h1 { font-size: 16px; }
.omf-rt h2 { font-size: 14px; color: var(--omf-text); border-bottom: 1px solid var(--omf-border); padding-bottom: 4px; }
.omf-rt h3 { font-size: 13px; color: var(--omf-muted); }
.omf-math-fb { font-family: var(--omf-mono); color: var(--omf-brand); }
.omf-math-blk { overflow-x: auto; padding: 5px 0; text-align: center; }

/* Emergency & Rubric */
.omf-em {
  border-radius: 12px;
  border: 1px solid var(--omf-border-strong);
  border-left: 3px solid var(--omf-red);
  background: var(--omf-surface);
  padding: 16px 18px;
}
.omf-em.ok { border-left-color: var(--omf-green); }
.omf-em.rescued { border-left-color: var(--omf-amber); }
.omf-em.pending { border-left-color: var(--omf-brand); }
.omf-em-sec {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--omf-bg);
  border: 1px solid var(--omf-border);
}
.omf-em-sec.trap { border-color: rgba(247, 173, 49, 0.28); }
.omf-em-lbl { font-size: 11.5px; font-weight: 600; color: var(--omf-muted); margin-bottom: 4px; letter-spacing: 0.2px; }
.omf-em-sec.trap .omf-em-lbl { color: var(--omf-amber); }
.omf-twin {
  margin-top: 10px;
  padding: 11px 13px;
  border-radius: 8px;
  border: 1px dashed var(--omf-border-strong);
  background: var(--omf-bg);
}
.omf-rubric {
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--omf-border);
  background: var(--omf-bg);
}
.omf-rubric-row { display: flex; align-items: flex-start; gap: 9px; padding: 6px; border-radius: 6px; cursor: pointer; }
.omf-rubric-row:hover { background: var(--omf-hover); }
.omf-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px; }
.omf-spoiler { filter: blur(6px); cursor: pointer; transition: filter 0.15s; user-select: none; }
.omf-spoiler:hover, .omf-spoiler.open { filter: none; user-select: auto; }

.omf-toast {
  position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%);
  background: var(--omf-cta-bg); color: var(--omf-cta-fg);
  padding: 7px 15px; border-radius: 999px; font-size: 12.5px; font-weight: 600;
  z-index: 9999; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35); pointer-events: none;
}

/* In-Page AI Native Model Selector Pill & Tool Approval Card */
.omf-model-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  max-width: 145px;
  padding: 0 7px;
  border-radius: 6px;
  border: 1px solid var(--omf-border);
  background: var(--omf-surface-2);
  color: var(--omf-muted);
  font-size: 11px;
  flex-shrink: 0;
  transition: color 0.12s, background 0.12s;
}
.omf-model-wrap:hover { color: var(--omf-text); background: var(--omf-surface-3); }
.omf-model-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; pointer-events: none; }
.omf-model-select {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
  border: none;
  margin: 0;
}
.omf-approval-card {
  margin: 0 12px 8px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--omf-surface);
  border: 1px solid rgba(247, 173, 49, 0.4);
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex-shrink: 0;
}
.omf-approval-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--omf-amber);
}
.omf-approval-reason {
  font-size: 12px;
  color: var(--omf-muted);
  line-height: 1.5;
  word-break: break-word;
}
.omf-approval-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

/* Drag-and-Drop Courseware Import Overlay */
.omf-drop-overlay {
  position: absolute;
  inset: 10px;
  z-index: 80;
  border-radius: 14px;
  background: rgba(21, 21, 23, 0.84);
  backdrop-filter: var(--dsw-mask-blur, blur(10px));
  border: 2px dashed var(--omf-brand);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--omf-text);
  pointer-events: none;
}
body:not([data-ds-dark-theme]) .omf-drop-overlay {
  background: rgba(247, 248, 250, 0.9);
}

/* Native DSH Sidebar Entry Live Badge */
.omf-sb-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 17px;
  padding: 0 5px;
  border-radius: 99px;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-size: 10.5px;
  font-weight: 600;
  background: rgba(242, 90, 90, 0.14);
  color: var(--dsw-alias-state-error-primary, #f25a5a);
}
.omf-sb-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-state-error-primary, #f25a5a);
  display: inline-block;
}

/* Native DSH Settings Section (settings.section — self-contained theme tokens inside Settings Portal!) */
.omf-set-sec {
  --omf-bg: var(--dsw-alias-bg-base, #151517);
  --omf-surface: var(--dsw-alias-bg-layer-1, #1e1e20);
  --omf-surface-2: var(--dsw-alias-bg-layer-2, #262629);
  --omf-border: var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.08));
  --omf-border-strong: var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.14));
  --omf-text: var(--dsw-alias-label-primary, #f4f4f6);
  --omf-muted: var(--dsw-alias-label-secondary, #9ea3ad);
  --omf-dim: var(--dsw-alias-label-tertiary, #6e737d);
  --omf-brand: var(--dsw-static-deepseek-450, #5686fe);
  --omf-cta-bg: var(--dsw-alias-brand-primary, #f4f4f6);
  --omf-cta-fg: var(--dsw-alias-bg-base, #151517);
  max-width: 680px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  color: var(--omf-text);
  font-size: 13.5px;
  line-height: 1.6;
}
body:not([data-ds-dark-theme]) .omf-set-sec {
  --omf-surface: var(--dsw-static-neutral-bluish-50, #f7f8fa);
  --omf-surface-2: var(--dsw-static-neutral-bluish-100, #eef0f4);
  --omf-border: var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.08));
  --omf-border-strong: var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.14));
}
.omf-set-card {
  border-radius: 12px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.08));
  background: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.03));
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.omf-set-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}
.omf-set-title { font-weight: 600; font-size: 13.5px; }
.omf-set-desc { font-size: 12px; color: var(--dsw-alias-label-secondary, #9ea3ad); margin-top: 2px; }
.omf-set-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.omf-set-pill {
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.08));
  background: var(--dsw-alias-bg-base, rgba(0, 0, 0, 0.12));
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
}

/* Native DSH-Style Course Create / Edit Modal */
.omf-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 950;
  background: var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.56));
  backdrop-filter: var(--dsw-mask-blur, blur(6px));
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}
.omf-modal {
  width: 100%;
  max-width: 460px;
  border-radius: 16px;
  background: var(--omf-surface);
  border: 1px solid var(--omf-border-strong);
  box-shadow: 0 22px 60px rgba(0, 0, 0, 0.48);
  color: var(--omf-text);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.omf-modal-head {
  padding: 14px 18px;
  border-bottom: 1px solid var(--omf-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.omf-modal-body {
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 13px;
}
.omf-modal-foot {
  padding: 12px 18px;
  border-top: 1px solid var(--omf-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  background: var(--omf-bg);
}
.omf-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.omf-field label {
  font-size: 12px;
  font-weight: 600;
  color: var(--omf-muted);
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.omf-field-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.omf-track-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.omf-track-card {
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--omf-border-strong);
  background: var(--omf-bg);
  color: var(--omf-muted);
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
  transition: border-color 0.12s, background 0.12s, color 0.12s;
}
.omf-track-card:hover { background: var(--omf-surface-2); color: var(--omf-text); }
.omf-track-card.active {
  border-color: var(--omf-brand);
  background: var(--omf-brand-soft);
  color: var(--omf-text);
}
`;

    // ===== Assets Loader =====
    let katexReadyPromise = null;
    function ensureAssets() {
      if (typeof document === 'undefined') return Promise.resolve();
      ['dsh-oh-my-finals-styles', 'dsh-oh-my-finals-styles-v2', 'dsh-oh-my-finals-styles-v3', 'dsh-oh-my-finals-styles-v4', 'dsh-oh-my-finals-styles-v5', 'dsh-oh-my-finals-styles-v6', 'dsh-oh-my-finals-styles-v7'].forEach(id => {
        const old = document.getElementById(id);
        if (old) old.remove();
      });
      if (!document.getElementById(STYLE_TAG_ID)) {
        const st = document.createElement('style');
        st.id = STYLE_TAG_ID;
        st.textContent = STUDIO_CSS;
        document.head.appendChild(st);
      }
      if (!document.getElementById(KATEX_CSS_ID)) {
        const lk = document.createElement('link');
        lk.id = KATEX_CSS_ID;
        lk.rel = 'stylesheet';
        lk.href = API_BASE + '/katex.css';
        document.head.appendChild(lk);
      }
      if (window.katex && typeof window.katex.renderToString === 'function') return Promise.resolve();
      if (!katexReadyPromise) {
        katexReadyPromise = new Promise((done) => {
          const existing = document.getElementById(KATEX_JS_ID);
          if (existing) {
            existing.addEventListener('load', () => done(), { once: true });
            existing.addEventListener('error', () => done(), { once: true });
            return;
          }
          const sc = document.createElement('script');
          sc.id = KATEX_JS_ID;
          sc.src = API_BASE + '/katex.js';
          sc.onload = () => done();
          sc.onerror = () => done();
          document.head.appendChild(sc);
        });
      }
      return katexReadyPromise;
    }

    // ===== Markdown + KaTeX + 6 Offline SVG Engines =====
    let svgUid = 0;
    function esc(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
    function colVar(name) {
      const m = {
        accent: 'var(--omf-brand)', brand: 'var(--omf-brand)', green: 'var(--omf-green)',
        red: 'var(--omf-red)', amber: 'var(--omf-amber)', cyan: 'var(--omf-cyan)',
        muted: 'var(--omf-muted)', dim: 'var(--omf-dim)', text: 'var(--omf-text)',
      };
      return m[name] || name || 'var(--omf-brand)';
    }
    function softVar(name) {
      const m = {
        accent: 'var(--omf-brand-soft)', brand: 'var(--omf-brand-soft)', green: 'var(--omf-green-soft)',
        red: 'var(--omf-red-soft)', amber: 'var(--omf-amber-soft)', cyan: 'var(--omf-cyan-soft)',
      };
      return m[name] || 'var(--omf-surface)';
    }

    function renderMathHtml(tex, displayMode) {
      if (typeof window !== 'undefined' && window.katex && typeof window.katex.renderToString === 'function') {
        try {
          return window.katex.renderToString(tex.trim(), { displayMode: !!displayMode, throwOnError: false, strict: false });
        } catch (_e) {}
      }
      const safe = esc(tex.trim());
      return displayMode
        ? '<div class="omf-math-blk"><span class="omf-math-fb">$$' + safe + '$$</span></div>'
        : '<span class="omf-math-fb">$' + safe + '$</span>';
    }

    function renderInlineHtml(text) {
      const tokens = [];
      const hold = (html) => { const idx = tokens.length; tokens.push(html); return '\uE000' + idx + '\uE001'; };
      let s = String(text == null ? '' : text);
      s = s.replace(/`([^`\n]+)`/g, (_, code) => hold('<code class="omf-code">' + esc(code) + '</code>'));
      s = s.replace(/\\\$/g, () => hold('$'));
      s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => hold('<div class="omf-math-blk">' + renderMathHtml(tex, true) + '</div>'));
      s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_, tex) => hold('<div class="omf-math-blk">' + renderMathHtml(tex, true) + '</div>'));
      s = s.replace(/\\\(([\s\S]+?)\\\)/g, (_, tex) => hold(renderMathHtml(tex, false)));
      s = s.replace(/\$([^\n$]+?)\$/g, (_, tex) => hold(renderMathHtml(tex, false)));
      s = esc(s);
      s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
      s = s.replace(/\n/g, '<br/>');
      s = s.replace(/\uE000(\d+)\uE001/g, (_, idx) => tokens[Number(idx)]);
      return s;
    }

    function renderMarkdownHtml(raw) {
      if (!raw) return '';
      const parts = String(raw).split(/(```[\s\S]*?```)/g);
      return parts.map((part) => {
        if (part.startsWith('```') && part.endsWith('```')) {
          const nl = part.indexOf('\n');
          const lang = nl > 3 ? part.slice(3, nl).trim().toLowerCase() : '';
          const inner = nl > 3 ? part.slice(nl + 1, -3) : part.slice(3, -3);
          if (lang === 'svg') return '<div class="omf-diag-box"><div class="omf-diag-svg">' + inner + '</div></div>';
          return '<pre><code>' + esc(inner) + '</code></pre>';
        }
        const lines = part.split('\n');
        const out = [];
        let buf = [];
        const flush = () => { if (buf.length) { out.push(renderInlineHtml(buf.join('\n'))); buf = []; } };
        for (let i = 0; i < lines.length; i++) {
          const ln = lines[i];
          const hm = ln.match(/^(#{1,3})\s+(.+)$/);
          if (hm) { flush(); out.push('<h' + hm[1].length + '>' + renderInlineHtml(hm[2]) + '</h' + hm[1].length + '>'); continue; }
          if (/^\s*>\s?/.test(ln)) {
            flush();
            const qLines = [];
            while (i < lines.length && /^\s*>\s?/.test(lines[i])) { qLines.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
            i--;
            out.push('<blockquote class="omf-quote">' + renderInlineHtml(qLines.join('\n')) + '</blockquote>');
            continue;
          }
          if (ln.trim().startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().includes('---')) {
            flush();
            const tLines = [];
            while (i < lines.length && lines[i].trim().startsWith('|')) { tLines.push(lines[i]); i++; }
            i--;
            const parseRow = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
            if (tLines.length >= 2 && /^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(tLines[1].trim())) {
              const hs = parseRow(tLines[0]);
              let tbl = '<table><thead><tr>' + hs.map(c => '<th>' + renderInlineHtml(c) + '</th>').join('') + '</tr></thead><tbody>';
              for (let r = 2; r < tLines.length; r++) tbl += '<tr>' + parseRow(tLines[r]).map(c => '<td>' + renderInlineHtml(c) + '</td>').join('') + '</tr>';
              out.push(tbl + '</tbody></table>');
            } else out.push(renderInlineHtml(tLines.join('\n')));
            continue;
          }
          buf.push(ln);
        }
        flush();
        return out.join('');
      }).join('');
    }

    function renderBitfieldSvg(d) {
      const fields = Array.isArray(d.fields) ? d.fields : [];
      if (!fields.length) return '';
      const W = 640, padX = 18, barY = 30, barH = 50, barW = W - padX * 2;
      const weights = fields.map(f => Math.max(Number(f.bits) || 4, 4.5));
      const sumW = weights.reduce((a, b) => a + b, 0);
      let curX = padX;
      const parts = [];
      fields.forEach((f, i) => {
        const w = (weights[i] / sumW) * barW;
        const c = f.color || ['accent', 'amber', 'green', 'cyan'][i % 4];
        const stroke = colVar(c), fill = softVar(c), cx = curX + w / 2;
        parts.push('<rect x="' + curX.toFixed(1) + '" y="' + barY + '" width="' + (w - 3).toFixed(1) + '" height="' + barH + '" rx="8" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.5" />');
        if (f.range) parts.push('<text x="' + cx.toFixed(1) + '" y="' + (barY - 8) + '" text-anchor="middle" fill="var(--omf-dim)" font-size="11" font-family="var(--omf-mono)">' + esc(f.range) + '</text>');
        parts.push('<text x="' + cx.toFixed(1) + '" y="' + (barY + 21) + '" text-anchor="middle" fill="' + stroke + '" font-size="12.5" font-weight="700">' + esc(f.name || '') + '</text>');
        const bitLabel = f.bitLabel != null ? String(f.bitLabel) : ((f.bits != null ? f.bits + ' bit' : '?'));
        parts.push('<text x="' + cx.toFixed(1) + '" y="' + (barY + 39) + '" text-anchor="middle" fill="var(--omf-text)" font-size="11.5" font-family="var(--omf-mono)" font-weight="600">' + esc(bitLabel) + '</text>');
        if (f.note) parts.push('<text x="' + cx.toFixed(1) + '" y="' + (barY + barH + 16) + '" text-anchor="middle" fill="var(--omf-muted)" font-size="11">' + esc(f.note) + '</text>');
        curX += w;
      });
      let H = barY + barH + 26;
      if (d.cacheGrid) {
        const cg = d.cacheGrid, ways = Math.min(Number(cg.ways) || 4, 8);
        const gridTop = H + 22, leftW = 68, cellW = Math.floor((barW - leftW) / ways), rowH = 26;
        const setsShown = ['Set 0', 'Set 1', 'Set i', '...', 'Set ' + ((cg.sets || 256) - 1)];
        parts.push('<text x="' + padX + '" y="' + (gridTop - 8) + '" fill="var(--omf-muted)" font-size="11.5" font-weight="600">Cache 结构 · ' + esc(cg.ways || ways) + ' 路 × ' + esc(cg.sets || '?') + ' 组（每块 ' + esc(cg.blockBytes || '?') + ' B）</text>');
        for (let w = 0; w < ways; w++) parts.push('<text x="' + (padX + leftW + w * cellW + cellW / 2) + '" y="' + (gridTop + 10) + '" text-anchor="middle" fill="var(--omf-dim)" font-size="10.5" font-family="var(--omf-mono)">Way ' + w + '</text>');
        setsShown.forEach((lbl, rIdx) => {
          const ry = gridTop + 16 + rIdx * rowH, hi = rIdx === 2;
          parts.push('<text x="' + (padX + leftW - 7) + '" y="' + (ry + 17) + '" text-anchor="end" fill="' + (hi ? 'var(--omf-amber)' : 'var(--omf-dim)') + '" font-size="11" font-family="var(--omf-mono)" font-weight="' + (hi ? '700' : '500') + '">' + esc(lbl) + '</text>');
          for (let w = 0; w < ways; w++) {
            const rx = padX + leftW + w * cellW;
            if (lbl === '...') parts.push('<text x="' + (rx + cellW / 2) + '" y="' + (ry + 16) + '" text-anchor="middle" fill="var(--omf-dim)" font-size="12">⋮</text>');
            else parts.push('<rect x="' + (rx + 2) + '" y="' + (ry + 2) + '" width="' + (cellW - 4) + '" height="' + (rowH - 4) + '" rx="5" fill="' + (hi ? 'var(--omf-amber-soft)' : 'var(--omf-surface)') + '" stroke="' + (hi ? 'var(--omf-amber)' : 'var(--omf-border-strong)') + '" /><text x="' + (rx + cellW / 2) + '" y="' + (ry + 17) + '" text-anchor="middle" fill="' + (hi ? 'var(--omf-text)' : 'var(--omf-muted)') + '" font-size="10" font-family="var(--omf-mono)">V | Tag | Data</text>');
          }
        });
        H = gridTop + 16 + setsShown.length * rowH + 10;
      }
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" xmlns="http://www.w3.org/2000/svg">' + parts.join('') + '</svg>';
    }

    function renderPipelineSvg(d) {
      const rows = Array.isArray(d.rows) ? d.rows : [];
      if (!rows.length) return '';
      const maxC = Number(d.cycles) || Math.max(...rows.map(r => (Number(r.start) || 1) + (r.stages || []).length - 1));
      const instW = 144, cellW = 50, rowH = 32, topPad = 28;
      const W = instW + maxC * cellW + 18, H = topPad + rows.length * rowH + 12;
      const sc = { IF: 'accent', ID: 'cyan', EX: 'amber', MEM: 'green', WB: 'accent', STALL: 'red', '--': 'red' };
      const parts = [];
      for (let c = 1; c <= maxC; c++) parts.push('<text x="' + (instW + (c - 0.5) * cellW) + '" y="18" text-anchor="middle" fill="var(--omf-dim)" font-size="11" font-family="var(--omf-mono)">C' + c + '</text>');
      rows.forEach((r, rIdx) => {
        const y = topPad + rIdx * rowH;
        parts.push('<text x="' + (instW - 8) + '" y="' + (y + 20) + '" text-anchor="end" fill="var(--omf-text)" font-size="11.5" font-family="var(--omf-mono)">' + esc(r.inst || '') + '</text>');
        (r.stages || []).forEach((st, sIdx) => {
          const x = instW + ((Number(r.start) || 1) + sIdx - 1) * cellW + 3, col = sc[String(st).toUpperCase()] || 'muted';
          parts.push('<rect x="' + x + '" y="' + (y + 3) + '" width="' + (cellW - 6) + '" height="' + (rowH - 6) + '" rx="5" fill="' + softVar(col) + '" stroke="' + colVar(col) + '" stroke-width="1.3" /><text x="' + (x + (cellW - 6) / 2) + '" y="' + (y + 20) + '" text-anchor="middle" fill="' + colVar(col) + '" font-size="11" font-family="var(--omf-mono)" font-weight="700">' + esc(st) + '</text>');
        });
      });
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" xmlns="http://www.w3.org/2000/svg">' + parts.join('') + '</svg>';
    }

    function renderArrayMatchSvg(d) {
      const items = Array.isArray(d.items) ? d.items : [];
      if (!items.length) return '';
      const rows = Array.isArray(d.rows) ? d.rows : [], brackets = Array.isArray(d.brackets) ? d.brackets : [];
      const idxStart = d.indexStart != null ? Number(d.indexStart) : 0;
      const leftW = 84, cellW = Math.min(68, Math.max(44, Math.floor(480 / items.length))), cellH = 36;
      const topY = brackets.length ? 52 : 24, W = Math.max(460, leftW + items.length * cellW + 24);
      const rowsY = topY + cellH + 12, H = rowsY + rows.length * 32 + (d.focusNote ? 26 : 10);
      const parts = [];
      parts.push('<text x="' + (leftW - 8) + '" y="' + (topY - 7) + '" text-anchor="end" fill="var(--omf-dim)" font-size="11" font-family="var(--omf-mono)">j</text>');
      items.forEach((val, i) => {
        const x = leftW + i * cellW, foc = d.focusIndex === i;
        parts.push('<text x="' + (x + cellW / 2) + '" y="' + (topY - 7) + '" text-anchor="middle" fill="' + (foc ? 'var(--omf-amber)' : 'var(--omf-dim)') + '" font-size="11" font-family="var(--omf-mono)">' + (idxStart + i) + '</text>');
        parts.push('<rect x="' + (x + 2) + '" y="' + topY + '" width="' + (cellW - 4) + '" height="' + cellH + '" rx="6" fill="' + (foc ? 'var(--omf-amber-soft)' : 'var(--omf-surface)') + '" stroke="' + (foc ? 'var(--omf-amber)' : 'var(--omf-border-strong)') + '" stroke-width="' + (foc ? '1.8' : '1.2') + '" /><text x="' + (x + cellW / 2) + '" y="' + (topY + 23) + '" text-anchor="middle" fill="' + (foc ? 'var(--omf-amber)' : 'var(--omf-text)') + '" font-size="14.5" font-family="var(--omf-mono)" font-weight="700">' + esc(val) + '</text>');
      });
      parts.push('<text x="' + (leftW - 8) + '" y="' + (topY + 22) + '" text-anchor="end" fill="var(--omf-muted)" font-size="11.5">' + esc(d.label || 'T[j]') + '</text>');
      brackets.forEach((b, bi) => {
        const x1 = leftW + b.from * cellW + 6, x2 = leftW + (b.to + 1) * cellW - 6;
        const col = colVar(b.color || (bi % 2 === 0 ? 'green' : 'cyan')), by = topY - 18;
        parts.push('<path d="M ' + x1 + ' ' + (by + 5) + ' L ' + x1 + ' ' + by + ' L ' + x2 + ' ' + by + ' L ' + x2 + ' ' + (by + 5) + '" fill="none" stroke="' + col + '" stroke-width="1.8" />');
        if (b.label) parts.push('<text x="' + ((x1 + x2) / 2) + '" y="' + (by - 5) + '" text-anchor="middle" fill="' + col + '" font-size="10.5" font-weight="600">' + esc(b.label) + '</text>');
      });
      rows.forEach((r, ri) => {
        const ry = rowsY + ri * 32, hiSet = new Set(Array.isArray(r.highlight) ? r.highlight : []);
        parts.push('<text x="' + (leftW - 8) + '" y="' + (ry + 19) + '" text-anchor="end" fill="var(--omf-brand)" font-size="11.5" font-family="var(--omf-mono)" font-weight="600">' + esc(r.label || '') + '</text>');
        (r.values || []).forEach((v, i) => {
          const x = leftW + i * cellW, hi = hiSet.has(i);
          parts.push('<rect x="' + (x + 2) + '" y="' + ry + '" width="' + (cellW - 4) + '" height="27" rx="5" fill="' + (hi ? 'var(--omf-green-soft)' : 'var(--omf-surface)') + '" stroke="' + (hi ? 'var(--omf-green)' : 'var(--omf-border)') + '" /><text x="' + (x + cellW / 2) + '" y="' + (ry + 18) + '" text-anchor="middle" fill="' + (hi ? 'var(--omf-green)' : 'var(--omf-text)') + '" font-size="12.5" font-family="var(--omf-mono)" font-weight="600">' + esc(v) + '</text>');
        });
      });
      if (d.focusNote) parts.push('<text x="' + (W / 2) + '" y="' + (H - 6) + '" text-anchor="middle" fill="var(--omf-muted)" font-size="11">' + esc(d.focusNote) + '</text>');
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" xmlns="http://www.w3.org/2000/svg">' + parts.join('') + '</svg>';
    }

    function renderGraphSvg(d) {
      const nodes = Array.isArray(d.nodes) ? d.nodes : [], edges = Array.isArray(d.edges) ? d.edges : [], regions = Array.isArray(d.regions) ? d.regions : [];
      if (!nodes.length) return '';
      const W = Number(d.width) || 540, H = Number(d.height) || 240, R = Number(d.nodeRadius) || 18;
      const nmap = {}; nodes.forEach(n => { nmap[n.id] = n; });
      const parts = [], aid = 'ga_' + (++svgUid), aidHi = 'gah_' + (++svgUid), aidAmb = 'gaa_' + (++svgUid);
      parts.push('<defs>' +
        '<marker id="' + aid + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1 L10 5 L0 9 z" fill="var(--omf-muted)" /></marker>' +
        '<marker id="' + aidHi + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1 L10 5 L0 9 z" fill="var(--omf-green)" /></marker>' +
        '<marker id="' + aidAmb + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1 L10 5 L0 9 z" fill="var(--omf-amber)" /></marker>' +
      '</defs>');
      regions.forEach(reg => {
        const col = colVar(reg.color || 'cyan'), bg = softVar(reg.color || 'cyan'), lbl = String(reg.label || ''), rw = Math.max(32, lbl.length * 11 + 14);
        parts.push('<rect x="' + (reg.x - rw / 2) + '" y="' + (reg.y - 11) + '" width="' + rw + '" height="22" rx="11" fill="' + bg + '" stroke="' + col + '" stroke-width="1" stroke-dasharray="3 2" /><text x="' + reg.x + '" y="' + (reg.y + 4) + '" text-anchor="middle" fill="' + col + '" font-size="11" font-weight="700">' + esc(lbl) + '</text>');
      });
      edges.forEach(e => {
        const u = nmap[e.from], v = nmap[e.to]; if (!u || !v) return;
        const hi = !!e.highlight, col = e.color ? colVar(e.color) : (hi ? 'var(--omf-green)' : 'var(--omf-border-strong)');
        const mkId = e.color === 'amber' ? aidAmb : (hi || e.color === 'green' ? aidHi : aid);
        const mk = (e.directed || d.directed) ? (' marker-end="url(#' + mkId + ')"') : '';
        if (e.from === e.to) {
          const sx1 = u.x - R * 0.55, sy1 = u.y - R * 0.85, sx2 = u.x + R * 0.55, lh = R * 2.0;
          parts.push('<path d="M ' + sx1.toFixed(1) + ' ' + sy1.toFixed(1) + ' C ' + (u.x - R * 1.5).toFixed(1) + ' ' + (u.y - R - lh).toFixed(1) + ', ' + (u.x + R * 1.5).toFixed(1) + ' ' + (u.y - R - lh).toFixed(1) + ', ' + sx2.toFixed(1) + ' ' + sy1.toFixed(1) + '" fill="none" stroke="' + col + '" stroke-width="1.8"' + mk + ' />');
          return;
        }
        const dx = v.x - u.x, dy = v.y - u.y, dist = Math.hypot(dx, dy) || 1, ux = dx / dist, uy = dy / dist;
        const x1 = u.x + ux * R, y1 = u.y + uy * R, x2 = v.x - ux * (R + (e.directed || d.directed ? 3 : 0)), y2 = v.y - uy * (R + (e.directed || d.directed ? 3 : 0));
        parts.push('<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="' + col + '" stroke-width="' + (hi ? '2.2' : '1.7') + '"' + (e.dashed ? ' stroke-dasharray="5 3"' : '') + mk + ' />');
        if (e.label) {
          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - 12;
          parts.push('<text x="' + mx.toFixed(1) + '" y="' + my.toFixed(1) + '" text-anchor="middle" fill="' + col + '" font-size="11" font-weight="600">' + esc(e.label) + '</text>');
        }
      });
      nodes.forEach(n => {
        const col = n.color ? colVar(n.color) : (n.highlight ? 'var(--omf-amber)' : 'var(--omf-brand)');
        const bg = n.color ? softVar(n.color) : (n.highlight ? 'var(--omf-amber-soft)' : 'var(--omf-surface)');
        parts.push('<circle cx="' + n.x + '" cy="' + n.y + '" r="' + R + '" fill="' + bg + '" stroke="' + col + '" stroke-width="1.8" /><text x="' + n.x + '" y="' + (n.y + 4) + '" text-anchor="middle" fill="var(--omf-text)" font-size="12.5" font-family="var(--omf-mono)" font-weight="700">' + esc(n.label != null ? n.label : n.id) + '</text>');
        if (n.sub) parts.push('<text x="' + n.x + '" y="' + (n.y - R - 6) + '" text-anchor="middle" fill="' + col + '" font-size="10.5" font-family="var(--omf-mono)" font-weight="600">' + esc(n.sub) + '</text>');
      });
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" xmlns="http://www.w3.org/2000/svg">' + parts.join('') + '</svg>';
    }

    function renderTreeSvg(d) {
      if (!d.root) return '';
      const R = Number(d.nodeRadius) || 18, lvlH = Number(d.levelHeight) || 64;
      const depthOf = (n) => n ? 1 + Math.max(depthOf(n.left), depthOf(n.right)) : 0;
      const depth = Math.min(depthOf(d.root), 6);
      const W = Number(d.width) || Math.max(440, Math.min(680, Math.pow(2, depth - 1) * 74));
      const H = Number(d.height) || (depth * lvlH + 34);
      const nodes = [], edges = [];
      let nid = 0;
      const place = (node, lvl, xMin, xMax, pid) => {
        if (!node) return;
        const id = 't' + (++nid), x = (xMin + xMax) / 2, y = 34 + lvl * lvlH;
        nodes.push({ id, x: Math.round(x), y: Math.round(y), label: node.label != null ? String(node.label) : '', sub: node.sub || '', highlight: !!node.highlight, color: node.color || null });
        if (pid) edges.push({ from: pid, to: id, label: node.edgeLabel || '', highlight: !!node.edgeHighlight });
        place(node.left, lvl + 1, xMin, x, id);
        place(node.right, lvl + 1, x, xMax, id);
      };
      place(d.root, 0, 22, W - 22, null);
      return renderGraphSvg({ width: W, height: H, nodeRadius: R, directed: !!d.directed, nodes, edges });
    }

    function renderPlotSvg(d) {
      const W = Number(d.width) || 540, H = Number(d.height) || 240;
      const padL = 48, padR = 22, padT = 24, padB = 34, pW = W - padL - padR, pH = H - padT - padB;
      const [xMin, xMax] = (d.xRange || [0, 5]).map(Number), [yMin, yMax] = (d.yRange || [0, 2]).map(Number);
      const sx = (x) => padL + ((x - xMin) / (xMax - xMin || 1)) * pW;
      const sy = (y) => padT + pH - ((y - yMin) / (yMax - yMin || 1)) * pH;
      const parts = [], aid = 'pa_' + (++svgUid), cid = 'pc_' + (++svgUid);
      parts.push('<defs><marker id="' + aid + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1 L10 5 L0 9 z" fill="var(--omf-muted)" /></marker><clipPath id="' + cid + '"><rect x="' + padL + '" y="' + padT + '" width="' + pW + '" height="' + pH + '" /></clipPath></defs>');
      for (let i = 0; i <= 4; i++) {
        const xv = xMin + (i / 4) * (xMax - xMin), px = sx(xv);
        parts.push('<line x1="' + px.toFixed(1) + '" y1="' + padT + '" x2="' + px.toFixed(1) + '" y2="' + (padT + pH) + '" stroke="var(--omf-border)" stroke-dasharray="3 3" /><text x="' + px.toFixed(1) + '" y="' + (padT + pH + 15) + '" text-anchor="middle" fill="var(--omf-dim)" font-size="10.5" font-family="var(--omf-mono)">' + Number(xv.toFixed(2)) + '</text>');
        const yv = yMin + (i / 4) * (yMax - yMin), py = sy(yv);
        parts.push('<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (padL + pW) + '" y2="' + py.toFixed(1) + '" stroke="var(--omf-border)" stroke-dasharray="3 3" /><text x="' + (padL - 7) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" fill="var(--omf-dim)" font-size="10.5" font-family="var(--omf-mono)">' + Number(yv.toFixed(2)) + '</text>');
      }
      const xAy = (yMin <= 0 && yMax >= 0) ? sy(0) : (padT + pH), yAx = (xMin <= 0 && xMax >= 0) ? sx(0) : padL;
      parts.push('<line x1="' + padL + '" y1="' + xAy.toFixed(1) + '" x2="' + (padL + pW + 8) + '" y2="' + xAy.toFixed(1) + '" stroke="var(--omf-muted)" stroke-width="1.4" marker-end="url(#' + aid + ')" />');
      parts.push('<line x1="' + yAx.toFixed(1) + '" y1="' + (padT + pH) + '" x2="' + yAx.toFixed(1) + '" y2="' + (padT - 8) + '" stroke="var(--omf-muted)" stroke-width="1.4" marker-end="url(#' + aid + ')" />');
      if (d.xLabel) parts.push('<text x="' + (padL + pW + 4) + '" y="' + (xAy - 7).toFixed(1) + '" text-anchor="end" fill="var(--omf-muted)" font-size="11.5" font-weight="600">' + esc(d.xLabel) + '</text>');
      if (d.yLabel) parts.push('<text x="' + (yAx + 9).toFixed(1) + '" y="' + (padT - 2) + '" fill="var(--omf-muted)" font-size="11.5" font-weight="600">' + esc(d.yLabel) + '</text>');
      const clipped = [];
      (d.shaded || []).forEach(sh => {
        const pts = (sh.points || []).map(p => sx(p[0]).toFixed(1) + ',' + sy(p[1]).toFixed(1)).join(' ');
        if (pts) clipped.push('<polygon points="' + pts + '" fill="' + softVar(sh.color || 'green') + '" stroke="' + colVar(sh.color || 'green') + '" stroke-dasharray="3 2" />');
      });
      const curves = Array.isArray(d.curves) ? d.curves : [];
      curves.forEach((c, idx) => {
        const col = colVar(c.color || ['accent', 'green', 'amber', 'cyan'][idx % 4]);
        const pts = (c.points || []).map(p => sx(p[0]).toFixed(1) + ',' + sy(p[1]).toFixed(1)).join(' ');
        if (pts) clipped.push('<polyline points="' + pts + '" fill="none" stroke="' + col + '" stroke-width="2.2" stroke-linejoin="round"' + (c.dashed ? ' stroke-dasharray="6 4"' : '') + ' />');
      });
      parts.push('<g clip-path="url(#' + cid + ')">' + clipped.join('') + '</g>');
      (d.markers || []).forEach(m => {
        const px = sx(m.x), py = sy(m.y), col = colVar(m.color || 'green');
        if (m.dropX) parts.push('<line x1="' + px.toFixed(1) + '" y1="' + py.toFixed(1) + '" x2="' + px.toFixed(1) + '" y2="' + (padT + pH) + '" stroke="' + col + '" stroke-width="1.4" stroke-dasharray="4 3" />');
        parts.push('<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="4.5" fill="' + col + '" stroke="var(--omf-bg)" stroke-width="2" />');
        if (m.label) {
          const anchor = px > padL + pW * 0.62 ? 'end' : 'start';
          parts.push('<text x="' + (anchor === 'end' ? px - 9 : px + 9).toFixed(1) + '" y="' + Math.max(padT + 14, py - 8).toFixed(1) + '" text-anchor="' + anchor + '" fill="' + col + '" font-size="11.5" font-weight="700">' + esc(m.label) + '</text>');
        }
      });
      const leg = curves.filter(c => c.label);
      if (leg.length) {
        const maxCh = Math.max(...leg.map(c => String(c.label).length));
        const bw = Math.min(pW - 20, Math.max(88, maxCh * 7.6 + 34)), bh = leg.length * 17 + 8;
        const bx = padL + pW - bw - 6, by = padT + 4;
        parts.push('<rect x="' + bx.toFixed(1) + '" y="' + by + '" width="' + bw.toFixed(1) + '" height="' + bh + '" rx="6" fill="var(--omf-surface)" fill-opacity="0.9" stroke="var(--omf-border)" />');
        leg.forEach((c, idx) => {
          const col = colVar(c.color || ['accent', 'green', 'amber', 'cyan'][idx % 4]), ly = by + 13 + idx * 17;
          parts.push('<line x1="' + (bx + 8).toFixed(1) + '" y1="' + (ly - 4) + '" x2="' + (bx + 22).toFixed(1) + '" y2="' + (ly - 4) + '" stroke="' + col + '" stroke-width="2.2" /><text x="' + (bx + 28).toFixed(1) + '" y="' + ly + '" fill="var(--omf-muted)" font-size="11" font-family="var(--omf-mono)">' + esc(c.label) + '</text>');
        });
      }
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" xmlns="http://www.w3.org/2000/svg">' + parts.join('') + '</svg>';
    }

    function diagramToSvg(d) {
      if (!d) return '';
      if (typeof d === 'string') return d;
      if (d.kind === 'bitfield') return renderBitfieldSvg(d);
      if (d.kind === 'pipeline') return renderPipelineSvg(d);
      if (d.kind === 'array-match') return renderArrayMatchSvg(d);
      if (d.kind === 'tree') return renderTreeSvg(d);
      if (d.kind === 'graph') return renderGraphSvg(d);
      if (d.kind === 'plot') return renderPlotSvg(d);
      if (d.kind === 'svg' && d.svg) return d.svg;
      return '';
    }

    function RichText({ text, className }) {
      return h('div', {
        className: 'omf-rt' + (className ? ' ' + className : ''),
        dangerouslySetInnerHTML: { __html: renderMarkdownHtml(text || '') },
      });
    }

    function DiagramList({ item }) {
      if (!item) return null;
      const list = [];
      if (item.diagram) list.push(item.diagram);
      if (Array.isArray(item.diagrams)) item.diagrams.forEach(d => list.push(d));
      if (!list.length) return null;
      return h('div', null, list.map((d, i) => {
        const svg = diagramToSvg(d);
        if (!svg) return null;
        return h('div', { key: i, className: 'omf-diag-box' },
          d.caption ? h('div', { className: 'omf-diag-cap omf-rt', dangerouslySetInnerHTML: { __html: renderInlineHtml(d.caption) } }) : null,
          h('div', { className: 'omf-diag-svg', dangerouslySetInnerHTML: { __html: svg } })
        );
      }));
    }

    function normalizeFill(s) {
      return String(s || '').trim().toLowerCase()
        .replace(/，/g, ',').replace(/；/g, ';').replace(/（/g, '(').replace(/）/g, ')').replace(/\s+/g, '');
    }

    function formatTime(sec) {
      const s = Math.max(0, Math.floor(sec));
      return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    }

    function questionTypeGroup(q) {
      if (!q) return 'choice';
      if (q.type === 'single' || q.type === 'multi') return 'choice';
      if (q.type === 'fill') return 'fill';
      if (q.type === 'step') return 'step';
      if (q.type === 'code') return 'code';
      return 'choice';
    }

    function isDsaQuestion(q, courseSlug, quizCourseSlug, courses) {
      const targetSlug = (q && q.courseSlug) || (quizCourseSlug && quizCourseSlug !== 'mixed' ? quizCourseSlug : courseSlug);
      if (Array.isArray(courses)) {
        const found = courses.find(c => c.slug === targetSlug);
        if (found) return Boolean(found.supportsCpp);
      }
      return targetSlug === 'dsa';
    }

    function examTrackLabel(q, courseSlug, quizCourseSlug, courses) {
      if (!q) return null;
      if (q.type === 'code' || q.examTrack === 'lab') return { text: '上机实验 · C++17', cls: 'code' };
      if (isDsaQuestion(q, courseSlug, quizCourseSlug, courses)) return { text: '理论卷面', cls: '' };
      return { text: '卷面考试', cls: '' };
    }

    const COURSE_PRESETS = [
      { match: /操作|os/i, short: '操作', slug: 'os', supportsCpp: false },
      { match: /网络|计网|network/i, short: '计网', slug: 'net', supportsCpp: false },
      { match: /编译|compiler/i, short: '编译', slug: 'compiler', supportsCpp: false },
      { match: /数据库|database|sql/i, short: '数据库', slug: 'db', supportsCpp: false },
      { match: /软工|软件工程/i, short: '软工', slug: 'se', supportsCpp: false },
      { match: /机器学习|ml/i, short: '机学', slug: 'ml', supportsCpp: false },
      { match: /人工智能|ai/i, short: 'AI', slug: 'ai', supportsCpp: false },
      { match: /算法设计|算法/i, short: '算法', slug: 'algo', supportsCpp: true },
      { match: /线性代数|线代/i, short: '线代', slug: 'linalg', supportsCpp: false },
      { match: /高数|高等数学|微积分/i, short: '高数', slug: 'calc', supportsCpp: false },
      { match: /数字逻辑|数电/i, short: '数逻', slug: 'digital', supportsCpp: false },
      { match: /c\+\+|程序设计|编程/i, short: '程设', slug: 'cpp-prog', supportsCpp: true },
      { match: /体系结构|arch/i, short: '体结', slug: 'arch', supportsCpp: false },
      { match: /信息安全|密码/i, short: '信安', slug: 'sec', supportsCpp: false },
    ];

    function suggestCourseFields(name) {
      const s = String(name || '').trim();
      if (!s) return { short: '', slug: '' };
      for (const p of COURSE_PRESETS) {
        if (p.match.test(s)) return { short: p.short, slug: p.slug, supportsCpp: p.supportsCpp };
      }
      const asciiSlug = s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 18);
      if (asciiSlug) return { short: s.slice(0, 4), slug: asciiSlug };
      let hash = 0;
      for (let i = 0; i < s.length; i++) hash = ((hash * 31) + s.charCodeAt(i)) >>> 0;
      return { short: s.slice(0, 4), slug: 'course-' + (hash % 10000).toString(36) };
    }

    function CourseModal({ mode, initialCourse, onClose, onSaved, onDeleted }) {
      const isEdit = mode === 'edit' && initialCourse;
      const [label, setLabel] = useState(() => isEdit ? (initialCourse.label || '') : '');
      const [short, setShort] = useState(() => isEdit ? (initialCourse.short || '') : '');
      const [slug, setSlug] = useState(() => isEdit ? (initialCourse.slug || '') : '');
      const [supportsCpp, setSupportsCpp] = useState(() => isEdit ? Boolean(initialCourse.supportsCpp) : false);
      const [examDate, setExamDate] = useState(() => isEdit ? (initialCourse.examDate || '') : '');
      const [shortTouched, setShortTouched] = useState(isEdit);
      const [slugTouched, setSlugTouched] = useState(isEdit);
      const [busy, setBusy] = useState(false);
      const [err, setErr] = useState('');
      const [confirmDelete, setConfirmDelete] = useState(false);

      const handleLabelChange = (val) => {
        setLabel(val);
        setErr('');
        if (!isEdit) {
          const sug = suggestCourseFields(val);
          if (!shortTouched) setShort(sug.short || '');
          if (!slugTouched) setSlug(sug.slug || '');
          if (typeof sug.supportsCpp === 'boolean' && !shortTouched && !slugTouched) setSupportsCpp(sug.supportsCpp);
        }
      };

      const submit = async () => {
        const cleanLabel = label.trim();
        const cleanShort = (short.trim() || cleanLabel.slice(0, 4)).slice(0, 8);
        const cleanSlug = slug.trim().toLowerCase();
        if (!cleanLabel) { setErr('请输入课程名称（如：操作系统）'); return; }
        if (!/^[a-z0-9-]+$/.test(cleanSlug)) { setErr('目录标识仅支持小写字母、数字和短横线（如 os、net）'); return; }
        setBusy(true);
        setErr('');
        try {
          const endpoint = isEdit ? '/update-course' : '/add-course';
          const r = await fetch(API_BASE + endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              slug: cleanSlug,
              label: cleanLabel,
              short: cleanShort,
              supportsCpp,
              examFormat: supportsCpp ? '理论卷面 + 实验上机 (C++17)' : '卷面考试',
              examDate: examDate.trim(),
            }),
          });
          const data = await r.json();
          if (!r.ok || !data.ok) throw new Error(data.error || '保存失败');
          if (onSaved) onSaved(data, isEdit);
        } catch (e) {
          setErr((e && e.message) || String(e));
        } finally {
          setBusy(false);
        }
      };

      const handleDelete = async () => {
        if (!isEdit || initialCourse.isBuiltin) return;
        if (!confirmDelete) { setConfirmDelete(true); return; }
        setBusy(true);
        setErr('');
        try {
          const r = await fetch(API_BASE + '/delete-course', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ slug: initialCourse.slug }),
          });
          const data = await r.json();
          if (!r.ok || !data.ok) throw new Error(data.error || '删除失败');
          if (onDeleted) onDeleted(initialCourse.slug);
        } catch (e) {
          setErr((e && e.message) || String(e));
        } finally {
          setBusy(false);
        }
      };

      return h('div', {
        className: 'omf-modal-backdrop',
        onClick: (e) => { if (e.target === e.currentTarget && !busy) onClose(); },
        onKeyDown: (e) => { if (e.key === 'Escape' && !busy) onClose(); },
      },
        h('div', { className: 'omf-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': isEdit ? '编辑科目' : '新增科目' },
          h('div', { className: 'omf-modal-head' },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
              h('strong', { style: { fontSize: 14.5 } }, isEdit ? ('编辑科目 · ' + initialCourse.short) : '新增复习科目'),
              short.trim() ? h('span', { className: 'omf-chip' }, short.trim()) : null
            ),
            h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: onClose, disabled: busy, style: { width: 26, padding: 0 } }, h(Icon, { name: 'close', size: 14 }))
          ),

          h('div', { className: 'omf-modal-body' },
            h('div', { className: 'omf-field' },
              h('label', null, '课程全称', h('span', { style: { fontWeight: 400, color: 'var(--omf-dim)' } }, '将持久保存至 course.json')),
              h('input', {
                className: 'omf-input',
                style: { fontFamily: 'inherit' },
                autoFocus: true,
                placeholder: '例如：操作系统、计算机网络、编译原理',
                value: label,
                onChange: (e) => handleLabelChange(e.target.value),
                onKeyDown: (e) => { if (e.key === 'Enter') submit(); },
              })
            ),

            h('div', { className: 'omf-field-row' },
              h('div', { className: 'omf-field' },
                h('label', null, '顶栏简称（2–4 字）'),
                h('input', {
                  className: 'omf-input',
                  style: { fontFamily: 'inherit' },
                  maxLength: 8,
                  placeholder: '如：操作 / 计网',
                  value: short,
                  onChange: (e) => { setShortTouched(true); setShort(e.target.value); },
                })
              ),
              h('div', { className: 'omf-field' },
                h('label', null, '目录标识 (英文 slug)'),
                h('input', {
                  className: 'omf-input',
                  disabled: isEdit,
                  placeholder: '如：os / net / db',
                  value: slug,
                  onChange: (e) => { setSlugTouched(true); setSlug(e.target.value.toLowerCase()); },
                })
              )
            ),

            h('div', { className: 'omf-field' },
              h('label', null, '考试形态（决定 AI 出题范围与界面环境）'),
              h('div', { className: 'omf-track-grid' },
                h('button', {
                  type: 'button',
                  className: 'omf-track-card' + (!supportsCpp ? ' active' : ''),
                  onClick: () => setSupportsCpp(false),
                },
                  h('strong', { style: { fontSize: 12.5 } }, '纯卷面考试'),
                  h('span', { style: { fontSize: 11.5, color: 'var(--omf-dim)' } }, '选择 / 填空 / 手写大题 + 平板投屏，严禁出上机代码题')
                ),
                h('button', {
                  type: 'button',
                  className: 'omf-track-card' + (supportsCpp ? ' active' : ''),
                  onClick: () => setSupportsCpp(true),
                },
                  h('strong', { style: { fontSize: 12.5 } }, '卷面 + C++17 上机'),
                  h('span', { style: { fontSize: 11.5, color: 'var(--omf-dim)' } }, '解锁 Matrix 多文件/单文件 C++17 编译评测环境')
                )
              )
            ),

            h('div', { className: 'omf-field' },
              h('label', null, '考试日期（可选）', h('span', { style: { fontWeight: 400, color: 'var(--omf-dim)' } }, '用于展示倒计时')),
              h('input', {
                className: 'omf-input',
                type: 'date',
                value: examDate,
                onChange: (e) => setExamDate(e.target.value),
              })
            ),

            err ? h('div', { className: 'omf-ai-notice', style: { borderLeftColor: 'var(--omf-red)', color: 'var(--omf-red)' } }, err) : null
          ),

          h('div', { className: 'omf-modal-foot' },
            isEdit && !initialCourse.isBuiltin
              ? h('button', {
                  className: 'omf-btn omf-btn-sm omf-btn-red',
                  disabled: busy,
                  onClick: handleDelete,
                }, h(Icon, { name: 'trash', size: 12 }), confirmDelete ? '再次点击确认删除' : '删除科目')
              : h('span', { style: { fontSize: 11.5, color: 'var(--omf-dim)' } }, isEdit ? '保存后立即生效' : '将自动建好资料/错题/小抄目录'),
            h('div', { style: { display: 'flex', gap: 8 } },
              h('button', { className: 'omf-btn omf-btn-sm', disabled: busy, onClick: onClose }, '取消'),
              h('button', { className: 'omf-btn omf-btn-sm omf-btn-cta', disabled: busy, onClick: submit }, busy ? '保存中...' : (isEdit ? '保存修改' : '创建科目'))
            )
          )
        )
      );
    }

    function getInitialEditableCode(q) {
      if (!q) return '';
      if (Array.isArray(q.files) && q.files.length) {
        const ed = q.files.find(f => !f.readonly) || q.files[0];
        return ed && typeof ed.content === 'string' ? ed.content : '';
      }
      return q.starterCode != null ? String(q.starterCode) : '';
    }

    function getEditableFileName(q) {
      if (q && Array.isArray(q.files) && q.files.length) {
        const ed = q.files.find(f => !f.readonly) || q.files[0];
        return (ed && ed.name) || 'main.cpp';
      }
      return 'main.cpp';
    }

    // ===== Authentic Matrix Multi-File / Single-File C++17 Exam Workbench =====
    function MatrixCodeWorkbench({ files, editableCode, onChange, onReset, onAskAi, harness, testCases, sampleInput, onVerdict, running, setRunning, judgeRes, setJudgeRes }) {
      const normalizedFiles = useMemo(() => {
        if (Array.isArray(files) && files.length) {
          return files.map(f => f.readonly ? f : { ...f, content: editableCode != null ? editableCode : (f.content || '') });
        }
        return [{ name: 'main.cpp', content: editableCode || '', readonly: false }];
      }, [files, editableCode]);

      const editableFile = useMemo(() => normalizedFiles.find(f => !f.readonly) || normalizedFiles[0], [normalizedFiles]);
      const [activeFileName, setActiveFileName] = useState(() => editableFile ? editableFile.name : 'main.cpp');
      const [pgOpen, setPgOpen] = useState(true);
      const [stdinVal, setStdinVal] = useState(() => sampleInput || (testCases && testCases[0] ? String(testCases[0].input || '') : ''));
      const [activeCaseIdx, setActiveCaseIdx] = useState(0);
      const gutterRef = useRef(null);
      const taRef = useRef(null);

      // Reset selected tab & sample input when switching questions
      const fileSig = normalizedFiles.map(f => f.name).join('|');
      useEffect(() => {
        setActiveFileName(editableFile ? editableFile.name : 'main.cpp');
        setStdinVal(sampleInput != null ? sampleInput : (testCases && testCases[0] ? String(testCases[0].input || '') : ''));
      }, [fileSig, sampleInput]);

      const activeFile = normalizedFiles.find(f => f.name === activeFileName) || editableFile || normalizedFiles[0];
      const isReadOnly = Boolean(activeFile && activeFile.readonly);
      const shownCode = activeFile ? String(activeFile.content || '') : '';

      const lineCount = Math.max(16, shownCode.split('\n').length + 3);
      const lineNumbers = useMemo(() => {
        let out = '';
        for (let i = 1; i <= lineCount; i++) out += i + '\n';
        return out;
      }, [lineCount]);

      const runJudge = useCallback(async (isCustomTest) => {
        if (running) return;
        setRunning(true);
        setPgOpen(true);
        try {
          const payload = (Array.isArray(files) && files.length)
            ? { files: normalizedFiles.map(f => ({ name: f.name, content: f.content, readonly: !!f.readonly })) }
            : { code: editableCode || '', harness: harness || undefined };
          if (isCustomTest) payload.customInput = stdinVal;
          else payload.testCases = testCases || [];
          const resp = await fetch(API_BASE + '/run-cpp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          const data = await resp.json();
          setJudgeRes(data);
          setActiveCaseIdx(0);
          if (!isCustomTest && onVerdict) onVerdict(data);
        } catch (err) {
          setJudgeRes({ ok: false, verdict: 'ERR', stage: 'error', compilerOutput: String(err.message || err) });
        } finally {
          setRunning(false);
        }
      }, [running, files, normalizedFiles, editableCode, harness, stdinVal, testCases, onVerdict, setRunning, setJudgeRes]);

      const handleKeyDown = (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          runJudge(true);
          return;
        }
        if (isReadOnly) return;
        if (e.key === 'Tab') {
          e.preventDefault();
          const el = e.target;
          const start = el.selectionStart, end = el.selectionEnd;
          const curVal = editableCode || '';
          const nextVal = curVal.slice(0, start) + '    ' + curVal.slice(end);
          onChange(nextVal);
          requestAnimationFrame(() => {
            if (taRef.current) taRef.current.selectionStart = taRef.current.selectionEnd = start + 4;
          });
        }
      };

      const verdictLabel = (v) => ({
        AC: 'Accepted', WA: 'Wrong Answer', CE: 'Compile Error', TLE: 'Time Limit Exceeded', RE: 'Runtime Error', RUN_OK: '运行完成',
      }[v] || v || '');

      const hasTestCases = Array.isArray(testCases) && testCases.length > 0;
      const defaultSample = sampleInput || (testCases && testCases[0] ? String(testCases[0].input || '') : '');

      return h('div', { className: 'omf-mx-right' },
        // 1. Matrix Multi-File / Single-File Top Tab Bar (with lock icons for read-only files!)
        h('div', { className: 'omf-mx-bar' },
          h('div', { className: 'omf-mx-tabs', role: 'tablist' },
            normalizedFiles.map(f =>
              h('button', {
                key: f.name, role: 'tab', 'aria-selected': activeFile && activeFile.name === f.name,
                className: 'omf-mx-tab' + (activeFile && activeFile.name === f.name ? ' active' : ''),
                onClick: () => setActiveFileName(f.name),
                title: f.readonly ? (f.name + '（评测内置只读文件，不可修改）') : (f.name + '（作答文件，可编辑）'),
              },
                h('span', null, f.name),
                f.readonly ? h('span', { style: { color: 'var(--omf-dim)', display: 'inline-flex' } }, h(Icon, { name: 'lock', size: 12 })) : null
              )
            )
          ),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 } },
            onReset ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: () => { setActiveFileName(editableFile.name); onReset(); }, title: '重置作答文件' }, h(Icon, { name: 'reset', size: 13 })) : null,
            onAskAi ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: () => onAskAi(editableCode, judgeRes), title: '让右侧 AI 助教审查代码' }, h(Icon, { name: 'sparkles', size: 13 }), 'AI 审查') : null
          )
        ),

        // 2. Main Code Editor Area
        h('div', { className: 'omf-mx-editor-wrap' },
          isReadOnly ? h('div', { className: 'omf-mx-ro-badge' }, h(Icon, { name: 'lock', size: 11 }), '只读文件 · 不可修改') : null,
          h('pre', { ref: gutterRef, className: 'omf-mx-gutter', style: { margin: 0 } }, lineNumbers),
          h('textarea', {
            ref: taRef,
            className: 'omf-mx-code-ta',
            readOnly: isReadOnly,
            spellCheck: false, autoCapitalize: 'off', autoComplete: 'off', autoCorrect: 'off',
            placeholder: isReadOnly ? '' : ('// 在 ' + (activeFile ? activeFile.name : 'main.cpp') + ' 中编写 C++17 代码...'),
            value: shownCode,
            onChange: (e) => { if (!isReadOnly) onChange(e.target.value); },
            onKeyDown: handleKeyDown,
            onScroll: (e) => { if (gutterRef.current) gutterRef.current.scrollTop = e.target.scrollTop; },
          })
        ),

        // 3. Matrix 2-Column Split Playground (Left: stdin | Right: output / judge)
        pgOpen ? h('div', { className: 'omf-mx-pg' },
          h('div', { className: 'omf-mx-pg-in' },
            defaultSample ? h('button', {
              className: 'omf-mx-pg-sample-btn',
              onClick: () => setStdinVal(defaultSample),
              title: '一键填入本题样例输入',
            }, '填入样例') : null,
            h('textarea', {
              className: 'omf-mx-pg-ta',
              spellCheck: false,
              placeholder: '在此输入测试数据 (stdin)，点击右下角「测试运行」...',
              value: stdinVal,
              onChange: (e) => setStdinVal(e.target.value),
            })
          ),

          h('div', { className: 'omf-mx-pg-out' },
            running
              ? h('div', { style: { color: 'var(--omf-mx-teal)' } }, '正在编译并运行 (C++17)...')
              : !judgeRes
                ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 3, color: 'var(--omf-dim)' } },
                    h('div', { style: { color: 'var(--omf-text)', fontWeight: 500 } }, 'oh-my-finals Playground · C++17'),
                    h('div', null, '等待测试运行')
                  )
                : judgeRes.stage === 'compile' || judgeRes.stage === 'error'
                  ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 5 } },
                      h('div', { style: { color: 'var(--omf-red)', fontWeight: 600 } }, 'Compile Error'),
                      h('pre', { style: { margin: 0, color: 'var(--omf-red)', whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 12 } }, judgeRes.compilerOutput || judgeRes.error || '编译失败')
                    )
                  : judgeRes.stage === 'custom' && judgeRes.customResult
                    ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
                        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                          h('span', { className: 'omf-chip ' + (judgeRes.ok ? 'ac' : 'err') }, verdictLabel(judgeRes.verdict)),
                          h('span', { style: { fontSize: 11, color: 'var(--omf-dim)' } }, '编译 ' + judgeRes.compileMs + 'ms · 运行 ' + judgeRes.customResult.elapsedMs + 'ms')
                        ),
                        h('pre', { style: { margin: 0, color: 'var(--omf-text)', whiteSpace: 'pre-wrap', fontFamily: 'inherit' } }, judgeRes.customResult.stdout || '(无标准输出)'),
                        judgeRes.customResult.stderr ? h('pre', { style: { margin: 0, color: 'var(--omf-red)', whiteSpace: 'pre-wrap', fontFamily: 'inherit' } }, judgeRes.customResult.stderr) : null
                      )
                    : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 7 } },
                        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                          h('span', { className: 'omf-chip ' + (judgeRes.ok ? 'ac' : 'err') },
                            verdictLabel(judgeRes.verdict) + (judgeRes.total ? (' (' + judgeRes.passed + '/' + judgeRes.total + ')') : '')
                          ),
                          judgeRes.compileMs != null ? h('span', { style: { fontSize: 11, color: 'var(--omf-dim)' } },
                            '编译 ' + judgeRes.compileMs + 'ms' + (judgeRes.maxRunMs != null ? (' · 运行 ' + judgeRes.maxRunMs + 'ms') : '')
                          ) : null
                        ),
                        h('div', { style: { display: 'flex', gap: 5, flexWrap: 'wrap' } },
                          (judgeRes.results || []).map((r, ri) =>
                            h('button', {
                              key: ri,
                              className: 'omf-btn omf-btn-sm ' + (r.passed ? 'omf-btn-green' : 'omf-btn-red'),
                              style: { height: 22, padding: '0 7px', fontSize: 11, outline: ri === activeCaseIdx ? '1px solid var(--omf-text)' : 'none' },
                              onClick: () => setActiveCaseIdx(ri),
                            }, r.name + ' · ' + r.status + ' (' + r.elapsedMs + 'ms)')
                          )
                        ),
                        (() => {
                          const r = (judgeRes.results || [])[activeCaseIdx];
                          if (!r) return null;
                          return h('div', { style: { padding: '6px 9px', borderRadius: 6, background: 'var(--omf-bg)', border: '1px solid var(--omf-border)', display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12 } },
                            h('div', { style: { color: 'var(--omf-dim)' } }, '输入: ', h('span', { style: { color: 'var(--omf-text)' } }, r.input.replace(/\n/g, ' ↵ '))),
                            r.expectedOutput != null ? h('div', { style: { color: 'var(--omf-dim)' } }, '期望: ', h('span', { style: { color: 'var(--omf-green)' } }, r.expectedOutput.replace(/\n/g, ' ↵ '))) : null,
                            h('div', { style: { color: 'var(--omf-dim)' } }, '输出: ', h('span', { style: { color: r.passed ? 'var(--omf-green)' : 'var(--omf-red)' } }, (r.actualOutput || '(空)').trim().replace(/\n/g, ' ↵ '))),
                            r.stderr ? h('div', { style: { color: 'var(--omf-red)' } }, 'stderr: ' + r.stderr) : null
                          );
                        })()
                      )
          )
        ) : null,

        // 4. Matrix Bottom Action Footer (Left: Playground toggle | Right: 测试运行 + 提交)
        h('div', { className: 'omf-mx-foot' },
          h('button', {
            className: 'omf-btn omf-btn-sm ' + (pgOpen ? '' : 'omf-btn-ghost'),
            style: pgOpen ? { background: 'var(--omf-surface-2)', borderColor: 'var(--omf-border-strong)' } : undefined,
            onClick: () => setPgOpen(o => !o),
            title: '展开/收起底部 Playground 双栏测试区',
          }, h(Icon, { name: 'terminal', size: 13 }), 'Playground'),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
            h('button', {
              className: 'omf-btn omf-btn-sm',
              disabled: running,
              onClick: () => runJudge(true),
              title: '使用左侧 Playground 输入编译运行（Cmd/Ctrl + Enter）',
            }, running ? '运行中...' : '测试运行'),
            hasTestCases ? h('button', {
              className: 'omf-btn omf-btn-sm omf-btn-mx-submit',
              disabled: running,
              onClick: () => runJudge(false),
              title: '编译全部文件并评测所有测试点',
            }, h(Icon, { name: 'send', size: 12 }), running ? '评测中...' : '提交') : null
          )
        )
      );
    }

    // ===== Cross-Platform LAN & USB Tablet Cast Workbench (For Big Step Questions) =====
    function TabletCastWorkbench({ castStatus, platform, onStartLan, onStopLan, onUsbDirect, onSelectIp, onLaunchScrcpy, onClearFrame, onPushLocalDataUrl, onGradeWithAi, onClose, showToast, grading }) {
      const [showQr, setShowQr] = useState(true);
      const [streamActive, setStreamActive] = useState(false);
      const [usbBusy, setUsbBusy] = useState(false);
      const [usbHint, setUsbHint] = useState('');
      const [displayedSrc, setDisplayedSrc] = useState('');
      const [viewPage, setViewPage] = useState(0); // 0 = live latest, >=1 = specific page number
      const videoRef = useRef(null);
      const streamRef = useRef(null);
      const fileInputRef = useRef(null);
      const pasteShortcut = platform === 'win32' ? 'Ctrl+V' : '⌘V';

      // Flicker-free double-buffered image preload for 6 FPS real-time mid-stroke streaming + multi-page browse!
      const latestFrameId = castStatus && castStatus.frame ? castStatus.frame.id : 0;
      const totalPages = (castStatus && castStatus.frame && castStatus.frame.pageCount) || 1;
      useEffect(() => { setViewPage(0); }, [latestFrameId]);
      useEffect(() => {
        if (!latestFrameId) { setDisplayedSrc(''); return; }
        let cancelled = false;
        const nextUrl = API_BASE + '/cast/frame?v=' + latestFrameId + (viewPage > 0 ? ('&page=' + viewPage) : '');
        const pre = new Image();
        pre.onload = () => { if (!cancelled) setDisplayedSrc(nextUrl); };
        pre.src = nextUrl;
        return () => { cancelled = true; };
      }, [latestFrameId, viewPage]);

      // Clean up display capture on unmount
      useEffect(() => () => {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach(t => { try { t.stop(); } catch {} });
          streamRef.current = null;
        }
      }, []);

      // Auto-hide QR card once a live tablet frame arrives (user can toggle back anytime)
      useEffect(() => {
        if (castStatus && castStatus.frame && castStatus.frame.id > 0) setShowQr(false);
      }, [castStatus && castStatus.frame && castStatus.frame.id]);

      const startWindowCapture = async () => {
        try {
          if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
            showToast('当前环境不支持窗口捕获，请使用「局域网扫码」或「传图」');
            return;
          }
          const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false });
          if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
          streamRef.current = stream;
          setStreamActive(true);
          setShowQr(false);
          stream.getVideoTracks()[0]?.addEventListener('ended', () => {
            streamRef.current = null;
            setStreamActive(false);
          });
          requestAnimationFrame(() => {
            if (videoRef.current) {
              videoRef.current.srcObject = stream;
              videoRef.current.play().catch(() => {});
            }
          });
          showToast('已捕获投屏窗口，写完直接点「AI 判题指导」即可读图批改');
        } catch (err) {
          if (err && err.name !== 'NotAllowedError') showToast('窗口捕获未开启：' + (err.message || err));
        }
      };

      const stopWindowCapture = () => {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach(t => t.stop());
          streamRef.current = null;
        }
        setStreamActive(false);
      };

      const captureVideoToDataUrl = () => {
        const v = videoRef.current;
        if (!v || !v.videoWidth || !v.videoHeight) return null;
        const maxW = 1600;
        const scale = Math.min(1, maxW / v.videoWidth);
        const cw = Math.round(v.videoWidth * scale);
        const ch = Math.round(v.videoHeight * scale);
        const c = document.createElement('canvas');
        c.width = cw;
        c.height = ch;
        c.getContext('2d').drawImage(v, 0, 0, cw, ch);
        return c.toDataURL('image/png');
      };

      const handleGradeClick = async () => {
        if (streamActive) {
          const dataUrl = captureVideoToDataUrl();
          if (!dataUrl) { showToast('等待投屏画面就绪...'); return; }
          await onPushLocalDataUrl(dataUrl, 'window-capture');
          await onGradeWithAi(dataUrl);
          return;
        }
        if (castStatus && castStatus.frame) {
          await onGradeWithAi(null);
          return;
        }
        showToast('请先通过平板扫码投屏、捕获投屏窗口或粘贴/上传手写图');
      };

      const handleFileUpload = (file) => {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async () => {
          if (typeof reader.result === 'string') {
            await onPushLocalDataUrl(reader.result, 'local-upload');
            setShowQr(false);
          }
        };
        reader.readAsDataURL(file);
      };

      const handlePaste = (e) => {
        const items = e.clipboardData && e.clipboardData.items;
        if (!items) return;
        for (const it of items) {
          if (it.type && it.type.startsWith('image/')) {
            e.preventDefault();
            handleFileUpload(it.getAsFile());
            return;
          }
        }
      };

      const frameMeta = castStatus && castStatus.frame;
      const isLanRunning = !!(castStatus && castStatus.running);
      const hasContent = streamActive || !!frameMeta;

      return h('div', { className: 'omf-ide-right', onPaste: handlePaste, tabIndex: 0, style: { outline: 'none' } },
        // Top Toolbar (primary CTA + close always visible at any width!)
        h('div', { className: 'omf-ide-bar' },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexShrink: 0 } },
            h(Icon, { name: 'tablet', size: 14 }),
            h('span', { style: { fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap' } }, '平板投屏'),
            h('span', { className: 'omf-chip ' + (hasContent ? 'ac' : (isLanRunning ? 'code' : '')) },
              streamActive ? '窗口捕获中' : (frameMeta ? (frameMeta.live ? ('实时同步 #' + frameMeta.id) : (totalPages > 1 ? ('已同步 · 共 ' + totalPages + ' 页') : ('已同步 #' + frameMeta.id))) : (isLanRunning ? '待扫码' : '未开启'))
            )
          ),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 } },
            h('button', {
              className: 'omf-btn omf-btn-sm omf-btn-cta',
              disabled: grading || !hasContent,
              onClick: handleGradeClick,
              title: '自动抓取当前平板手写画面并交由右侧 AI 逐行判题指导',
            }, h(Icon, { name: 'sparkles', size: 13 }), grading ? '判题中...' : 'AI 判题'),
            onClose ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: onClose, title: '关闭投屏面板', style: { padding: '0 5px' } }, h(Icon, { name: 'close', size: 13 })) : null
          )
        ),

        // Source Controls Strip (Cross-platform macOS & Windows: USB Direct + LAN QR + Window Capture + Upload)
        h('div', { className: 'omf-cast-subbar' },
          h('button', {
            className: 'omf-btn omf-btn-sm ' + (castStatus && castStatus.usbConnectedDevice ? 'omf-btn-green' : ''),
            disabled: usbBusy,
            onClick: async () => {
              setUsbBusy(true);
              setUsbHint('');
              try {
                const res = await onUsbDirect();
                if (res && !res.ok && res.error) setUsbHint(res.error);
              } finally { setUsbBusy(false); }
            },
            title: '安卓数据线直连（通过 adb reverse 免 Wi-Fi，自动在平板打开手写草稿纸；支持 macOS 与 Windows）',
          }, h(Icon, { name: 'usb', size: 12 }), usbBusy ? '连接中...' : (castStatus && castStatus.usbConnectedDevice ? 'USB 已连' : 'USB 直连')),
          h('button', {
            className: 'omf-btn omf-btn-sm ' + (isLanRunning && showQr ? 'omf-btn-brand' : ''),
            onClick: async () => {
              if (!isLanRunning) { await onStartLan(); setShowQr(true); }
              else setShowQr(q => !q);
            },
            title: '开启/显示局域网或 USB 网络共享扫码二维码',
          }, h(Icon, { name: 'qr', size: 12 }), isLanRunning ? (showQr ? '收起码' : '扫码') : '扫码投屏'),
          h('button', {
            className: 'omf-btn omf-btn-sm ' + (streamActive ? 'omf-btn-red' : ''),
            onClick: streamActive ? stopWindowCapture : startWindowCapture,
            title: '捕获电脑上的平板镜像窗口（scrcpy / 随航 / AirPlay / 投屏软件）',
          }, h(Icon, { name: 'monitor', size: 12 }), streamActive ? '停止捕获' : '捕获窗口'),
          castStatus && castStatus.scrcpyAvailable && !streamActive ? h('button', {
            className: 'omf-btn omf-btn-sm omf-btn-ghost',
            onClick: onLaunchScrcpy,
            title: '一键启动本机 scrcpy 全屏镜像安卓平板',
          }, '启 scrcpy') : null,
          h('button', {
            className: 'omf-btn omf-btn-sm',
            onClick: () => fileInputRef.current && fileInputRef.current.click(),
            title: '选择本地图片，或直接 ' + pasteShortcut + ' 粘贴截屏',
          }, h(Icon, { name: 'image', size: 12 }), '传图'),
          h('input', {
            ref: fileInputRef, type: 'file', accept: 'image/*', style: { display: 'none' },
            onChange: (e) => { handleFileUpload(e.target.files && e.target.files[0]); e.target.value = ''; },
          })
        ),

        // Body Stage
        h('div', { className: 'omf-cast-stage' },
          usbHint ? h('div', { className: 'omf-ai-notice', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 } },
            h('span', null, usbHint),
            h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: () => setUsbHint(''), style: { padding: '0 4px', height: 20 } }, h(Icon, { name: 'close', size: 11 }))
          ) : null,

          // LAN / USB-Tethering QR Card (with multi-adapter IP selector!)
          isLanRunning && showQr && castStatus.url ? h('div', { className: 'omf-cast-qr-card' },
            castStatus.qrSvg ? h('div', { className: 'omf-qr-box', dangerouslySetInnerHTML: { __html: castStatus.qrSvg } }) : null,
            h('div', { style: { flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column', gap: 6 } },
              h('div', { style: { fontWeight: 600, fontSize: 13 } }, '平板扫码打开手写纸（零 App · Wi-Fi / USB 共享）'),
              h('div', { style: { fontSize: 12, color: 'var(--omf-muted)' } }, '支持横线/方格/点阵纸（擦除不伤网格）、长按自动变橡皮、笔细滑条与防误触；也支持点上方「USB 直连」免 Wi-Fi 直通。'),
              (castStatus.allIps && castStatus.allIps.length > 1) ? h('div', { style: { display: 'flex', gap: 4, flexWrap: 'wrap' } },
                castStatus.allIps.map(item =>
                  h('button', {
                    key: item.ip,
                    className: 'omf-btn omf-btn-sm ' + (item.ip === castStatus.ip ? 'omf-btn-brand' : ''),
                    style: { height: 22, fontSize: 11, padding: '0 7px' },
                    onClick: () => onSelectIp && onSelectIp(item.ip),
                  }, (item.kind || 'LAN') + ' ' + item.ip)
                )
              ) : null,
              h('div', { style: { fontFamily: 'var(--omf-mono)', fontSize: 11, color: 'var(--omf-brand)', wordBreak: 'break-all', padding: '5px 8px', borderRadius: 6, background: 'var(--omf-bg)', border: '1px solid var(--omf-border)' } }, castStatus.url),
              h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
                h('button', {
                  className: 'omf-btn omf-btn-sm',
                  onClick: async () => { try { await navigator.clipboard.writeText(castStatus.url); showToast('投屏地址已复制'); } catch {} },
                }, h(Icon, { name: 'copy', size: 12 }), '复制地址'),
                h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: onStopLan }, '停止服务')
              )
            )
          ) : null,

          // Live Video Stream OR Flicker-Free Real-Time Synced Frame OR Empty Guide
          h('div', { className: 'omf-cast-frame-box' },
            streamActive
              ? h('video', { ref: videoRef, className: 'omf-cast-media', autoPlay: true, playsInline: true, muted: true })
              : frameMeta
                ? h('img', {
                    className: 'omf-cast-media',
                    src: displayedSrc || (API_BASE + '/cast/frame?v=' + frameMeta.id),
                    alt: '平板手写解答画面',
                  })
                : h('div', { style: { textAlign: 'center', maxWidth: 340, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: 18 } },
                    h(Icon, { name: 'cast', size: 26 }),
                    h('div', { style: { fontWeight: 600, fontSize: 13.5 } }, '把平板手写解答投到这里，AI 自动读图判题'),
                    h('div', { style: { fontSize: 12, color: 'var(--omf-muted)' } }, '支持 macOS 与 Windows：点「USB 直连」数据线直通安卓、点「扫码投屏」同 Wi-Fi / USB 共享直连、点「捕获窗口」镜像笔记 App，或直接 ' + pasteShortcut + ' 粘贴截屏。'),
                    !isLanRunning ? h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' } },
                      h('button', { className: 'omf-btn omf-btn-cta', onClick: async () => { await onStartLan(); setShowQr(true); } }, h(Icon, { name: 'qr', size: 13 }), '开启扫码投屏'),
                      h('button', { className: 'omf-btn', onClick: async () => { setUsbBusy(true); try { const r = await onUsbDirect(); if (r && !r.ok && r.error) setUsbHint(r.error); } finally { setUsbBusy(false); } } }, h(Icon, { name: 'usb', size: 13 }), 'USB 直连平板')
                    ) : null
                  )
          ),

          // Footer meta bar + multi-page preview switcher when > 1 page synced!
          frameMeta && !streamActive ? h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--omf-dim)', padding: '0 2px' } },
            h('span', null,
              '来源：' + ({ 'tablet-canvas': '平板手写纸', 'tablet-upload': '平板截屏/拍照', 'window-capture': '投屏窗口截帧', 'local-upload': '本地图片' }[frameMeta.source] || frameMeta.source) +
              (totalPages > 1 ? (' · 共 ' + totalPages + ' 页（判题全发）') : (' · ' + frameMeta.sizeKb + ' KB'))
            ),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 4 } },
              totalPages > 1 ? Array.from({ length: totalPages }, (_, pi) => {
                const pNum = pi + 1;
                const active = viewPage === pNum || (viewPage === 0 && pNum === totalPages);
                return h('button', {
                  key: pNum,
                  className: 'omf-btn omf-btn-sm ' + (active ? 'omf-btn-brand' : ''),
                  style: { height: 22, padding: '0 7px', fontSize: 11 },
                  onClick: () => setViewPage(pNum),
                }, 'P' + pNum);
              }) : null,
              h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: onClearFrame }, h(Icon, { name: 'trash', size: 12 }), '清空')
            )
          ) : null
        )
      );
    }

    // ===== Redesigned In-Page Right AI Tutor Sidebar (Clean Native DeepSeek / Cursor Style + Native Model Switcher & Approval Card) =====
    function InPageAiDrawer({ aiState, attachContext, setAttachContext, contextSummary, quickChips, onSend, onCancel, onReset, onClose, onOpenMain, onSelectModel, onApproveTool }) {
      const [draft, setDraft] = useState('');
      const listRef = useRef(null);
      const hasMessages = aiState.messages.length > 0 || Boolean(aiState.streamingText || aiState.streamingReasoning || aiState.running);
      const models = Array.isArray(aiState.models) ? aiState.models : [];
      const curModel = aiState.currentModel || null;
      const curModelKey = curModel ? (curModel.provider + '::' + curModel.model) : '';
      const curModelObj = models.find(m => (m.provider + '::' + m.model) === curModelKey) || models[0] || null;
      const pendingApproval = aiState.pendingApproval || null;

      useEffect(() => {
        if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
      }, [aiState.messages.length, aiState.streamingText, aiState.streamingReasoning]);

      const submit = () => {
        const text = draft.trim();
        if (!text || aiState.running) return;
        setDraft('');
        onSend(text);
      };

      const friendlyError = (raw) => {
        const s = String(raw || '');
        if (/no API key|DEEPSEEK_API_KEY|credentials/i.test(s)) {
          return '当前尚未配置 DeepSeek 模型密钥：请在左侧「设置 / 模型」完成登录或配置 API Key 后重试。';
        }
        return s;
      };

      return h('aside', { className: 'omf-ai-drawer', 'aria-label': 'AI 助教右栏' },
        // Minimalist 44px Header
        h('div', { className: 'omf-ai-head' },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 } },
            h('span', { className: 'omf-ai-status-dot' + (aiState.running ? ' busy' : '') }),
            h('span', { style: { fontSize: 13, fontWeight: 600, letterSpacing: '-0.01em' } }, 'AI 助教'),
            aiState.running ? h('span', { style: { fontSize: 11.5, color: 'var(--omf-dim)' } }, '正在作答...') : null
          ),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 2 } },
            h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: onReset, title: '新建对话', style: { width: 26, padding: 0 } }, h(Icon, { name: 'plus', size: 13 })),
            onOpenMain ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: onOpenMain, title: '在 DeepSeek 主对话中打开', style: { width: 26, padding: 0 } }, h(Icon, { name: 'external', size: 13 })) : null,
            h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: onClose, title: '收起侧栏', style: { width: 26, padding: 0 } }, h(Icon, { name: 'close', size: 13 }))
          )
        ),

        // Editorial Borderless Conversation Feed
        h('div', { ref: listRef, className: 'omf-ai-msgs' },
          !hasMessages
            ? h('div', { className: 'omf-ai-empty' },
                h('div', { className: 'omf-ai-empty-mark' }, h(Icon, { name: 'sparkles', size: 17 })),
                h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
                  h('div', { style: { fontSize: 15, fontWeight: 600, color: 'var(--omf-text)', letterSpacing: '-0.01em' } }, '针对当前题，直接发问'),
                  h('div', { style: { fontSize: 12.5, color: 'var(--omf-dim)', lineHeight: 1.55 } }, '已实时读取当前题干、代码判题或平板手写图，无需切换页面。')
                ),
                quickChips && quickChips.length ? h('div', { className: 'omf-ai-starters' },
                  quickChips.map((chip, ci) =>
                    h('button', {
                      key: ci, className: 'omf-ai-starter', disabled: aiState.running, onClick: chip.onClick,
                    },
                      h('span', { style: { display: 'flex', alignItems: 'center', gap: 7 } },
                        chip.accent ? h('span', { style: { width: 6, height: 6, borderRadius: '50%', background: 'var(--omf-brand)', flexShrink: 0 } }) : null,
                        h('span', null, chip.fullLabel || chip.label)
                      ),
                      h('span', { className: 'omf-ai-starter-arrow' }, h(Icon, { name: 'right', size: 13 }))
                    )
                  )
                ) : null
              )
            : null,

          aiState.messages.map((m, i) =>
            m.role === 'user'
              ? h('div', { key: m.id || i, className: 'omf-msg user' },
                  h('div', { className: 'omf-msg-user-pill' },
                    m.text ? h('div', { style: { whiteSpace: 'pre-wrap' } }, m.text) : null,
                    (() => {
                      const urls = Array.isArray(m.imageDataUrls) && m.imageDataUrls.length ? m.imageDataUrls : (m.imageDataUrl ? [m.imageDataUrl] : []);
                      if (!urls.length) return null;
                      return h('div', { className: 'omf-msg-attach' },
                        h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
                          urls.map((u, ui) =>
                            h('div', { key: ui, style: { position: 'relative' } },
                              h('img', { className: 'omf-msg-thumb', style: urls.length > 1 ? { maxWidth: 112, maxHeight: 82 } : undefined, src: u, alt: '手写第 ' + (ui + 1) + ' 页' }),
                              urls.length > 1 ? h('span', { style: { position: 'absolute', bottom: 4, right: 4, fontSize: 10, padding: '1px 5px', borderRadius: 4, background: 'rgba(18,18,22,0.82)', color: '#fff', fontFamily: 'var(--omf-mono)' } }, 'P' + (ui + 1)) : null
                            )
                          )
                        ),
                        h('span', { className: 'omf-msg-attach-cap' }, h(Icon, { name: 'tablet', size: 11 }), urls.length > 1 ? ('已附全部 ' + urls.length + ' 页平板手写图') : '已附平板手写图')
                      );
                    })()
                  )
                )
              : h('div', { key: m.id || i, className: 'omf-msg assistant' },
                  h('div', { className: 'omf-ai-author' },
                    h('span', { style: { color: 'var(--omf-brand)', display: 'inline-flex' } }, h(Icon, { name: 'sparkles', size: 12 })),
                    h('span', null, 'DeepSeek')
                  ),
                  m.reasoning ? h('details', { className: 'omf-think' },
                    h('summary', null, '已深度思考 ›'),
                    h('div', { style: { whiteSpace: 'pre-wrap', marginTop: 4 } }, m.reasoning)
                  ) : null,
                  m.tools && m.tools.length ? h('div', null,
                    m.tools.map((tn, ti) => h('span', { key: ti, className: 'omf-tool-pill' }, tn))
                  ) : null,
                  m.text ? h('div', { className: 'omf-msg-prose' }, h(RichText, { text: m.text })) : null
                )
          ),

          // Live Streaming Assistant Prose
          (aiState.running || aiState.streamingText || aiState.streamingReasoning) ? h('div', { className: 'omf-msg assistant' },
            h('div', { className: 'omf-ai-author' },
              h('span', { style: { color: 'var(--omf-brand)', display: 'inline-flex' } }, h(Icon, { name: 'sparkles', size: 12 })),
              h('span', null, 'DeepSeek')
            ),
            aiState.streamingReasoning ? h('details', { className: 'omf-think', open: !aiState.streamingText },
              h('summary', null, '正在思考...'),
              h('div', { style: { whiteSpace: 'pre-wrap', marginTop: 4 } }, aiState.streamingReasoning)
            ) : null,
            aiState.streamingTools && aiState.streamingTools.length ? h('div', null,
              aiState.streamingTools.map((tn, ti) => h('span', { key: ti, className: 'omf-tool-pill' }, tn))
            ) : null,
            h('div', { className: 'omf-msg-prose' },
              aiState.streamingText
                ? h(RichText, { text: aiState.streamingText })
                : h('span', { style: { color: 'var(--omf-dim)', fontSize: 12.5 } }, '正在分析当前题目...')
            )
          ) : null,

          aiState.error ? h('div', { className: 'omf-ai-notice' }, friendlyError(aiState.error)) : null
        ),

        // Native DSH Tool Approval Bar (renders inline when AI calls a tool requiring confirmation!)
        pendingApproval ? h('div', { className: 'omf-approval-card' },
          h('div', { className: 'omf-approval-head' },
            h(Icon, { name: 'shield', size: 14 }),
            h('span', null, '工具审批：' + (pendingApproval.toolName || '操作请求'))
          ),
          (pendingApproval.displayReason || pendingApproval.reason) ? h('div', { className: 'omf-approval-reason' }, pendingApproval.displayReason || pendingApproval.reason) : null,
          h('div', { className: 'omf-approval-actions' },
            h('button', { className: 'omf-btn omf-btn-sm omf-btn-red', onClick: () => onApproveTool && onApproveTool('rejected') }, '拒绝'),
            h('button', { className: 'omf-btn omf-btn-sm omf-btn-cta', onClick: () => onApproveTool && onApproveTool('allowed-once') }, '允许本次')
          )
        ) : null,

        // Unified Floating Composer Dock (Cursor / Claude style with embedded @context pill & DSH native model switcher)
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
              className: 'omf-ai-ta', rows: 2,
              placeholder: '针对当前题提问，Enter 发送...',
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
                ) : h('span', { style: { fontSize: 11, color: 'var(--omf-dim)', paddingLeft: 2 } }, 'Shift+Enter 换行')
              ),
              aiState.running
                ? h('button', { className: 'omf-send-circle stop', onClick: onCancel, title: '停止生成' }, h(Icon, { name: 'stop', size: 11 }))
                : h('button', { className: 'omf-send-circle', disabled: !draft.trim(), onClick: submit, title: '发送 (Enter)' }, h(Icon, { name: 'arrow-up', size: 14 }))
            )
          )
        )
      );
    }

    // ===== Sidebar Icon ("刷题") =====
    function FinalsPanelIcon(props) {
      return h(Icon, { name: 'sidebar-glyph', size: (props && props.size) || 16 });
    }

    // ===== Main Study Workspace =====
    function FinalsStudioPage(props) {
      const bridge = props || {};
      const [katexTick, setKatexTick] = useState(0);
      const [wsState, setWsState] = useState(null);
      const [loading, setLoading] = useState(true);
      const [courseSlug, setCourseSlug] = useState('coa');
      const [tab, setTab] = useState('drill');

      // Reactive shared preferences (auto-hover sidebar + instant-grade default)
      const [prefs, setPrefs] = useState(() => omfPrefs.get());
      useEffect(() => omfPrefs.subscribe(setPrefs), []);

      // Hover-to-expand collapsible left rail state (collapsed by default, opens on mouse hover!)
      const [railHoverOpen, setRailHoverOpen] = useState(false);
      const railEnterTimer = useRef(null);
      const railLeaveTimer = useRef(null);
      const railSelectLockRef = useRef(false);
      const railHostRef = useRef(null);
      const [typeTab, setTypeTab] = useState('all'); // 'all' | 'choice' | 'fill' | 'step' | 'code'
      const [filter, setFilter] = useState('all'); // 'all' | 'todo' | 'wrong'

      // Drag-and-drop courseware upload overlay & Native Add/Edit Course modal
      const [dropActive, setDropActive] = useState(false);
      const dragDepthRef = useRef(0);
      const [courseModal, setCourseModal] = useState(null); // null | { mode: 'create' } | { mode: 'edit', course }
      const autoSavedSigRef = useRef({});
      const [autoSavedIds, setAutoSavedIds] = useState({});

      useEffect(() => () => {
        if (railEnterTimer.current) clearTimeout(railEnterTimer.current);
        if (railLeaveTimer.current) clearTimeout(railLeaveTimer.current);
      }, []);

      const openRailHover = useCallback(() => {
        if (railLeaveTimer.current) { clearTimeout(railLeaveTimer.current); railLeaveTimer.current = null; }
        if (railHoverOpen) return;
        if (railEnterTimer.current) clearTimeout(railEnterTimer.current);
        railEnterTimer.current = setTimeout(() => {
          railEnterTimer.current = null;
          setRailHoverOpen(true);
        }, 60);
      }, [railHoverOpen]);

      const scheduleCloseRailHover = useCallback(() => {
        if (railEnterTimer.current) { clearTimeout(railEnterTimer.current); railEnterTimer.current = null; }
        if (railSelectLockRef.current) return;
        if (railLeaveTimer.current) clearTimeout(railLeaveTimer.current);
        railLeaveTimer.current = setTimeout(() => {
          railLeaveTimer.current = null;
          if (!railSelectLockRef.current) setRailHoverOpen(false);
        }, 240);
      }, []);

      // DSA-only C++ sandbox toggle & Big-question Tablet Cast split toggle
      const [sandboxOpen, setSandboxOpen] = useState(false);
      const [mxLeftPct, setMxLeftPct] = useState(46);
      const mxShellRef = useRef(null);
      const [sandboxCode, setSandboxCode] = useState(SANDBOX_TEMPLATE);
      const [sandboxRunning, setSandboxRunning] = useState(false);
      const [sandboxRes, setSandboxRes] = useState(null);
      const [castSplitOpen, setCastSplitOpen] = useState(false);
      const [castStatus, setCastStatus] = useState(null);
      const [castGrading, setCastGrading] = useState(false);
      const lastHandledGradeAt = useRef(0);

      // In-Page Right AI Drawer state
      const [aiOpen, setAiOpen] = useState(false);
      const [attachContext, setAttachContext] = useState(true);
      const [aiState, setAiState] = useState({ messages: [], running: false, streamingText: '', streamingReasoning: '', streamingTools: [], error: null, sessionId: null, models: [], currentModel: null, pendingApproval: null });

      // Quiz state
      const [selectedQuizFile, setSelectedQuizFile] = useState('');
      const [quizData, setQuizData] = useState(null);
      const [qIndex, setQIndex] = useState(0);
      const [instantGrade, setInstantGrade] = useState(() => omfPrefs.get().instantGradeDefault !== false);
      const [answers, setAnswers] = useState({});
      const [elapsed, setElapsed] = useState(0);
      const [submitted, setSubmitted] = useState(false);
      const [spoilerMode, setSpoilerMode] = useState(false);
      const [chapterHint, setChapterHint] = useState('');
      const [indexOutput, setIndexOutput] = useState('');
      const [toastMsg, setToastMsg] = useState('');
      const [syncing, setSyncing] = useState(false);
      const [cppRunning, setCppRunning] = useState(false);
      const toastTimer = useRef(null);

      const showToast = useCallback((msg) => {
        setToastMsg(msg);
        if (toastTimer.current) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setToastMsg(''), 2600);
      }, []);

      useEffect(() => { ensureAssets().then(() => setKatexTick(t => t + 1)); }, []);

      // Subscribe to live in-page DSH AI Session controller
      useEffect(() => {
        if (!bridge.aiSession || typeof bridge.aiSession.subscribe !== 'function') return;
        const sync = () => setAiState(bridge.aiSession.getSnapshot());
        sync();
        return bridge.aiSession.subscribe(sync);
      }, [bridge.aiSession]);

      // Listen for native DSH shortcut to toggle AI Tutor Drawer (Mod+Shift+L)
      useEffect(() => {
        if (!bridge.onToggleAiDrawer) return;
        return bridge.onToggleAiDrawer(() => setAiOpen(o => !o));
      }, [bridge.onToggleAiDrawer]);

      // Sync default instant-grade preference when changed from DSH Settings
      useEffect(() => {
        setInstantGrade(prefs.instantGradeDefault !== false);
      }, [prefs.instantGradeDefault]);

      const refreshState = useCallback(async (preferredFile) => {
        try {
          const r = await fetch(API_BASE + '/state', { cache: 'no-store' });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const data = await r.json();
          setWsState(data);
          setLoading(false);
          if (preferredFile) {
            setSelectedQuizFile(preferredFile);
          } else {
            setSelectedQuizFile((prev) => {
              if (prev) return prev;
              const cur = (data.courses || []).find(c => c.slug === courseSlug) || (data.courses || [])[0];
              if (cur && cur.quizzes && cur.quizzes.length) return cur.quizzes[0].file;
              if (data.starterQuiz) return data.starterQuiz.file;
              return '';
            });
          }
        } catch (err) {
          setLoading(false);
          showToast('读取工作区失败：' + (err.message || err));
        }
      }, [courseSlug, showToast]);

      useEffect(() => { refreshState(); }, []);

      // Real-time SSE auto-refresh when AI publishes a quiz via finals_publish_quiz or records mistakes!
      useEffect(() => {
        if (typeof EventSource === 'undefined') return;
        const es = new EventSource(API_BASE + '/events');
        es.addEventListener('workspace-updated', (e) => {
          try {
            const ev = JSON.parse(e.data || '{}');
            if (bridge.liveStore && bridge.liveStore.refresh) bridge.liveStore.refresh();
            if (ev.kind === 'quiz-published' && ev.quizFile) {
              if (ev.courseSlug) setCourseSlug(ev.courseSlug);
              refreshState(ev.quizFile);
              setTab('drill');
              showToast('AI 已推送新题集：' + (ev.title || ev.quizFile) + (ev.questionCount ? ('（共 ' + ev.questionCount + ' 题）') : ''));
            } else {
              refreshState(selectedQuizFile);
              if (ev.kind === 'mistakes-updated' && !ev.auto) showToast('错题本已实时更新');
            }
          } catch {}
        });
        return () => { try { es.close(); } catch {} };
      }, [refreshState, selectedQuizFile, showToast, bridge.liveStore]);

      useEffect(() => {
        if (!selectedQuizFile) { setQuizData(null); return; }
        let alive = true;
        fetch(API_BASE + '/quiz?file=' + encodeURIComponent(selectedQuizFile), { cache: 'no-store' })
          .then(r => r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)))
          .then(data => {
            if (!alive) return;
            setQuizData(data);
            setQIndex(0);
            setTypeTab('all');
            setSubmitted(false);
            setElapsed(0);
            const savedKey = 'dsh_omf_v5::' + (data.id || selectedQuizFile);
            try {
              const saved = JSON.parse(localStorage.getItem(savedKey) || 'null');
              if (saved && saved.answers) {
                // Pre-seed auto-save signatures so loading previously saved progress does not re-toast old mistakes!
                const seed = {};
                const seedBadges = {};
                Object.entries(saved.answers).forEach(([qid, a]) => {
                  if (a && (a.checked || a.gaveUp) && (a.status === 'wrong' || a.status === 'rescued')) {
                    seed[qid] = a.status + '|' + (a.twinStatus || '') + '|' + (a.gaveUp ? 1 : 0) + '|' + (a.earnedPoints || 0);
                    seedBadges[qid] = a.status;
                  }
                });
                autoSavedSigRef.current = seed;
                setAutoSavedIds(seedBadges);
                setAnswers(saved.answers);
                setSubmitted(!!saved.submitted);
                setElapsed(Number(saved.elapsed) || 0);
              } else {
                autoSavedSigRef.current = {};
                setAutoSavedIds({});
                setAnswers({});
              }
            } catch {
              autoSavedSigRef.current = {};
              setAutoSavedIds({});
              setAnswers({});
            }
          })
          .catch(err => { if (alive) showToast('加载题集失败：' + err.message); });
        return () => { alive = false; };
      }, [selectedQuizFile, showToast]);

      useEffect(() => {
        if (!quizData) return;
        const savedKey = 'dsh_omf_v5::' + (quizData.id || selectedQuizFile);
        try { localStorage.setItem(savedKey, JSON.stringify({ answers, submitted, elapsed })); } catch {}
      }, [answers, submitted, elapsed, quizData, selectedQuizFile]);

      useEffect(() => {
        if (tab !== 'drill' || !quizData || submitted) return;
        const iv = setInterval(() => setElapsed(s => s + 1), 1000);
        return () => clearInterval(iv);
      }, [tab, quizData, submitted]);

      const currentCourse = useMemo(() => {
        if (!wsState || !wsState.courses) return null;
        return wsState.courses.find(c => c.slug === courseSlug) || wsState.courses[0] || null;
      }, [wsState, courseSlug]);

      const availableQuizzes = useMemo(() => {
        const list = [];
        if (currentCourse && Array.isArray(currentCourse.quizzes)) currentCourse.quizzes.forEach(q => list.push(q));
        if (wsState && wsState.starterQuiz) list.push(wsState.starterQuiz);
        return list;
      }, [currentCourse, wsState]);

      const isExamMode = quizData && (quizData.mode === 'quiz' || quizData.mode === 'mock');
      const questions = (quizData && Array.isArray(quizData.questions)) ? quizData.questions : [];
      const totalPts = useMemo(() => questions.reduce((s, q) => s + (Number(q.points) || 0), 0), [questions]);

      const getA = useCallback((qid, starterCode) => answers[qid] || {
        value: starterCode != null ? starterCode : null,
        checked: false, status: null, earnedPoints: 0, hintsShown: 0,
        gaveUp: false, rubricChecked: {}, rubricTouched: false, showEmergency: false,
        twinRevealed: false, twinStatus: null, judgeRes: null,
      }, [answers]);

      const updateA = useCallback((qid, updater, starterCode) => {
        setAnswers(prev => {
          const cur = prev[qid] || {
            value: starterCode != null ? starterCode : null,
            checked: false, status: null, earnedPoints: 0, hintsShown: 0,
            gaveUp: false, rubricChecked: {}, rubricTouched: false, showEmergency: false,
            twinRevealed: false, twinStatus: null, judgeRes: null,
          };
          const next = typeof updater === 'function' ? updater({ ...cur }) : { ...cur, ...updater };
          return { ...prev, [qid]: next };
        });
      }, []);

      const evaluate = useCallback((q, a) => {
        const pts = Number(q.points) || 0;
        const next = { ...a };
        if (next.gaveUp) {
          next.checked = true;
          next.status = next.twinStatus === 'ok' ? 'rescued' : 'wrong';
          next.earnedPoints = 0;
          return next;
        }
        if (q.type === 'single') {
          next.checked = true;
          const ok = next.value === q.answer;
          next.status = ok ? 'correct' : (next.twinStatus === 'ok' ? 'rescued' : 'wrong');
          next.earnedPoints = ok ? pts : 0;
        } else if (q.type === 'multi') {
          next.checked = true;
          const u = Array.isArray(next.value) ? [...next.value].sort() : [];
          const r = Array.isArray(q.answer) ? [...q.answer].sort() : [];
          const ok = u.length === r.length && u.every((v, i) => v === r[i]);
          next.status = ok ? 'correct' : (next.twinStatus === 'ok' ? 'rescued' : 'wrong');
          next.earnedPoints = ok ? pts : 0;
        } else if (q.type === 'fill') {
          next.checked = true;
          const cands = [q.answer].concat(Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : []).filter(Boolean);
          const nu = normalizeFill(next.value);
          const ok = nu.length > 0 && cands.some(c => normalizeFill(c) === nu);
          next.status = ok ? 'correct' : (next.twinStatus === 'ok' ? 'rescued' : 'wrong');
          next.earnedPoints = ok ? pts : 0;
        } else if (q.type === 'step') {
          next.checked = true;
          const rub = Array.isArray(q.rubric) ? q.rubric : [];
          let earned = 0;
          rub.forEach((r, idx) => { if (next.rubricChecked && next.rubricChecked[idx]) earned += Number(r.points) || 0; });
          next.earnedPoints = Math.min(earned, pts || earned);
          if (!next.rubricTouched && !submitted) next.status = 'pending';
          else next.status = (pts > 0 && next.earnedPoints / pts >= 0.8) ? 'correct' : (next.twinStatus === 'ok' ? 'rescued' : 'wrong');
        }
        return next;
      }, [submitted]);

      // Browser-style Question Type Tabs metadata
      const typeTabs = useMemo(() => {
        const counts = { all: questions.length, choice: 0, fill: 0, step: 0, code: 0 };
        questions.forEach(q => { counts[questionTypeGroup(q)] = (counts[questionTypeGroup(q)] || 0) + 1; });
        const defs = [
          { key: 'all', label: '全部', short: '全', count: counts.all },
          { key: 'choice', label: '选择', short: '选', count: counts.choice },
          { key: 'fill', label: '填空', short: '填', count: counts.fill },
          { key: 'step', label: '大题', short: '大', count: counts.step },
          { key: 'code', label: '上机', short: '码', count: counts.code },
        ];
        return defs.filter(d => d.key === 'all' || d.count > 0);
      }, [questions]);

      const filteredIndices = useMemo(() => {
        const res = [];
        questions.forEach((q, idx) => {
          if (typeTab !== 'all' && questionTypeGroup(q) !== typeTab) return;
          const a = getA(q.id, q.starterCode);
          if (filter === 'todo' && (a.checked || a.status === 'answered')) return;
          if (filter === 'wrong' && a.status !== 'wrong' && a.status !== 'rescued') return;
          res.push(idx);
        });
        return res;
      }, [questions, typeTab, filter, getA]);

      const selectTypeTab = useCallback((nextType) => {
        setTypeTab(nextType);
        const curQ = questions[qIndex];
        if (nextType !== 'all' && curQ && questionTypeGroup(curQ) !== nextType) {
          const firstIdx = questions.findIndex(q => questionTypeGroup(q) === nextType);
          if (firstIdx >= 0) setQIndex(firstIdx);
        }
      }, [questions, qIndex]);

      const goDelta = useCallback((d) => {
        const pos = filteredIndices.indexOf(qIndex);
        if (pos >= 0) {
          const np = pos + d;
          if (np >= 0 && np < filteredIndices.length) setQIndex(filteredIndices[np]);
        } else {
          const cand = qIndex + d;
          if (cand >= 0 && cand < questions.length) setQIndex(cand);
        }
      }, [filteredIndices, qIndex, questions.length]);

      const activeQ = questions[qIndex] || null;
      const activeInitCode = activeQ ? getInitialEditableCode(activeQ) : null;
      const activeA = activeQ ? getA(activeQ.id, activeInitCode) : null;
      const activeRevealed = activeQ ? (!isExamMode ? activeA.checked : submitted) : false;

      // Dynamic C++17 scoping based on each course's course.json supportsCpp setting!
      const activeQuestionIsDsa = isDsaQuestion(activeQ, courseSlug, quizData && quizData.courseSlug, wsState && wsState.courses);
      useEffect(() => {
        if (!activeQuestionIsDsa && sandboxOpen) setSandboxOpen(false);
      }, [activeQuestionIsDsa, sandboxOpen]);

      // Close tablet cast split when moving away from a step big question
      useEffect(() => {
        if (!activeQ || activeQ.type !== 'step') setCastSplitOpen(false);
      }, [activeQ && activeQ.id, activeQ && activeQ.type]);

      const activeIsCppSplit = !!(activeQ && (activeQ.type === 'code' || (sandboxOpen && activeQuestionIsDsa)));
      const activeIsCastSplit = !!(activeQ && activeQ.type === 'step' && castSplitOpen);
      const activeHasSplit = activeIsCppSplit || activeIsCastSplit;
      const isRailPinned = prefs.sidebarMode === 'pinned' && !activeHasSplit;

      // Sync active big question context to LAN Tablet Cast companion page
      useEffect(() => {
        if (!activeQ) return;
        if (!castSplitOpen && !(castStatus && castStatus.running)) return;
        fetch(API_BASE + '/cast/context', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            courseLabel: currentCourse ? currentCourse.label : courseSlug,
            questionId: activeQ.id,
            topic: activeQ.topic || '',
            promptPreview: String(activeQ.prompt || '').replace(/\s+/g, ' ').slice(0, 120),
          }),
        }).catch(() => {});
      }, [activeQ && activeQ.id, castSplitOpen, castStatus && castStatus.running, currentCourse, courseSlug]);

      // Build Structured Current Page Context for In-Page AI Drawer
      const buildPageContext = useCallback(() => {
        const lines = ['[当前刷题页面上下文]'];
        if (currentCourse) lines.push('当前课程：' + currentCourse.label + '（' + (currentCourse.examFormat || '卷面考试') + '）');
        lines.push('当前视图：' + ({ drill: '刷题', learn: '速览', syllabus: '考点图谱', mistakes: '错题本', cheatsheet: '急救小抄' }[tab] || tab));
        if (activeQ) {
          lines.push('当前题目：' + activeQ.id + ' · ' + (activeQ.topic || '') + '（题型: ' + activeQ.type + '，分值: ' + (activeQ.points || 0) + '分）');
          lines.push('题干：\n' + String(activeQ.prompt || ''));
          if (Array.isArray(activeQ.options) && activeQ.options.length) {
            const ls = 'ABCDEFGH';
            lines.push('选项：\n' + activeQ.options.map((o, i) => (ls[i] || i) + '. ' + o).join('\n'));
          }
          if (activeQ.type === 'step' && Array.isArray(activeQ.rubric)) {
            lines.push('评分细则（Rubric）：\n' + activeQ.rubric.map((r, i) => (i + 1) + '. ' + r.step + '（' + r.points + '分）').join('\n'));
          }
          if (activeQ.type === 'code' && activeA) {
            const edName = getEditableFileName(activeQ);
            lines.push('学生当前可编辑作答文件 `' + edName + '`：\n```cpp\n' + String(activeA.value != null ? activeA.value : getInitialEditableCode(activeQ)) + '\n```');
            if (Array.isArray(activeQ.files)) {
              activeQ.files.filter(f => f.readonly).forEach(rf => {
                lines.push('只读评测文件 `' + rf.name + '`：\n```cpp\n' + String(rf.content || '') + '\n```');
              });
            }
            if (activeA.judgeRes) {
              lines.push('最近本机 C++17 判题结果：' + JSON.stringify({
                verdict: activeA.judgeRes.verdict,
                passed: activeA.judgeRes.passed,
                total: activeA.judgeRes.total,
                compilerOutput: activeA.judgeRes.compilerOutput,
                failedCase: (activeA.judgeRes.results || []).find(r => !r.passed),
              }));
            }
          } else if (activeA && activeA.value != null && String(activeA.value).trim()) {
            lines.push('学生当前作答/草稿：' + String(activeA.value));
          }
        }
        return lines.join('\n');
      }, [currentCourse, tab, activeQ, activeA]);

      const contextSummary = useMemo(() => {
        if (!activeQ) return (currentCourse ? currentCourse.short : courseSlug) + ' · ' + tab;
        const extra = activeQ.type === 'code'
          ? (activeA && activeA.judgeRes ? '（含代码与判题）' : '（含代码）')
          : (activeQ.type === 'step' && castStatus && castStatus.frame ? '（含平板手写图）' : '');
        return activeQ.id + ' ' + (activeQ.topic || '') + extra;
      }, [activeQ, activeA, castStatus, currentCourse, courseSlug, tab]);

      // Send message directly to In-Page AI Drawer (NEVER leaves the study panel!)
      const sendToInPageAi = useCallback(async (visiblePrompt, opts = {}) => {
        setAiOpen(true);
        const useCtx = opts.forceContext != null ? opts.forceContext : attachContext;
        const baseCtx = useCtx ? buildPageContext() : '';
        const extraCtx = opts.extraContext ? ('\n' + opts.extraContext) : '';
        const ctxPrefix = (baseCtx + extraCtx).trim();
        const wsRoot = wsState ? wsState.workspaceRoot : '';
        if (!bridge.aiSession || typeof bridge.aiSession.send !== 'function') {
          showToast('当前环境未检测到 DSH 会话服务');
          return;
        }
        await bridge.aiSession.send({
          visiblePrompt,
          contextPrefix: ctxPrefix,
          imageParts: opts.imageParts || (opts.imagePart ? [opts.imagePart] : []),
          imageDataUrls: opts.imageDataUrls || (opts.imageDataUrl ? [opts.imageDataUrl] : []),
          title: opts.title || ('刷题助教 · ' + (currentCourse ? currentCourse.short : courseSlug)),
          workspaceRoot: wsRoot,
        });
      }, [attachContext, buildPageContext, wsState, bridge.aiSession, currentCourse, courseSlug, showToast]);

      // Tablet Cast Controls
      const fetchCastStatus = useCallback(async () => {
        try {
          const r = await fetch(API_BASE + '/cast/status', { cache: 'no-store' });
          if (r.ok) {
            const st = await r.json();
            setCastStatus(st);
            return st;
          }
        } catch {}
        return null;
      }, []);

      const startLanCast = useCallback(async () => {
        try {
          const r = await fetch(API_BASE + '/cast/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
          const st = await r.json();
          setCastStatus(st);
          showToast('局域网投屏已开启：' + (st.ip || '') + ':' + (st.port || ''));
          return st;
        } catch (err) {
          showToast('启动投屏失败：' + err.message);
          return null;
        }
      }, [showToast]);

      const stopLanCast = useCallback(async () => {
        try {
          const r = await fetch(API_BASE + '/cast/stop', { method: 'POST' });
          setCastStatus(await r.json());
          showToast('已停止投屏服务');
        } catch {}
      }, [showToast]);

      const setupUsbDirect = useCallback(async () => {
        try {
          const r = await fetch(API_BASE + '/cast/usb-direct', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ autoOpen: true }),
          });
          const res = await r.json();
          if (res.status) setCastStatus(res.status);
          if (res.ok) showToast('USB 直连成功！' + (res.opened ? '已在平板自动打开手写纸' : '请在平板打开 ' + res.usbUrl));
          return res;
        } catch (err) {
          return { ok: false, error: err.message || String(err) };
        }
      }, [showToast]);

      const selectCastIp = useCallback(async (ip) => {
        try {
          const r = await fetch(API_BASE + '/cast/select-ip', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ip }),
          });
          if (r.ok) setCastStatus(await r.json());
        } catch {}
      }, []);

      const launchScrcpy = useCallback(async () => {
        try {
          const r = await fetch(API_BASE + '/cast/scrcpy', { method: 'POST' });
          const res = await r.json();
          showToast(res.ok ? res.message : (res.error || '启动 scrcpy 失败'));
        } catch (err) { showToast('启动 scrcpy 失败：' + err.message); }
      }, [showToast]);

      const clearCastFrame = useCallback(async () => {
        await fetch(API_BASE + '/cast/frame', { method: 'DELETE' }).catch(() => {});
        await fetchCastStatus();
      }, [fetchCastStatus]);

      const pushLocalCastDataUrl = useCallback(async (dataUrl, source) => {
        const r = await fetch(API_BASE + '/cast/frame', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl, source: source || 'local', questionId: activeQ ? activeQ.id : null }),
        });
        if (!r.ok) throw new Error('上传画面失败');
        await fetchCastStatus();
      }, [activeQ, fetchCastStatus]);

      const gradeTabletWithAi = useCallback(async (overrideDataUrl) => {
        if (!activeQ) return;
        setCastGrading(true);
        try {
          const imageParts = [];
          const imageDataUrls = [];
          const savedPaths = [];
          if (overrideDataUrl) {
            const m = String(overrideDataUrl).match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
            if (m) {
              imageParts.push({ mediaType: m[1], data: m[2], name: activeQ.id.toLowerCase() + '-page-1.png' });
              imageDataUrls.push(overrideDataUrl);
            }
          } else {
            const fr = await fetch(API_BASE + '/cast/frame?format=json', { cache: 'no-store' });
            if (!fr.ok || fr.status === 204) {
              showToast('还没有收到平板画面');
              return;
            }
            const fd = await fr.json();
            const rawPages = Array.isArray(fd.pages) && fd.pages.length
              ? fd.pages
              : (fd && fd.base64 ? [{ pageNumber: 1, mediaType: fd.mediaType || 'image/png', base64: fd.base64, savedPath: fd.meta && fd.meta.savedPath }] : []);
            rawPages.forEach((pg, idx) => {
              if (!pg || !pg.base64) return;
              const mt = pg.mediaType || 'image/png';
              const pNum = pg.pageNumber || (idx + 1);
              imageParts.push({ mediaType: mt, data: pg.base64, name: activeQ.id.toLowerCase() + '-page-' + pNum + '.png' });
              imageDataUrls.push('data:' + mt + ';base64,' + pg.base64);
              if (pg.savedPath) savedPaths.push('第' + pNum + '页: ' + pg.savedPath);
            });
          }
          if (!imageParts.length) { showToast('未能提取平板图片'); return; }
          const pageHint = imageParts.length > 1 ? ('（共 ' + imageParts.length + ' 页，已按顺序全部附上）') : '';
          const visiblePrompt = '请逐行批改我平板上手写的这道大题（' + activeQ.id + ' ' + (activeQ.topic || '') + '）' + pageHint + '，对照评分细则给出每步得分、错因与订正提示。';
          await sendToInPageAi(visiblePrompt, {
            forceContext: true,
            extraContext: savedPaths.length ? ('[平板手写图全部页面本地备份]\n' + savedPaths.join('\n')) : '',
            imageParts,
            imageDataUrls,
            title: '平板判题：' + (activeQ.topic || activeQ.id),
          });
        } finally {
          setCastGrading(false);
        }
      }, [activeQ, sendToInPageAi, showToast]);

      // Real-time Server-Sent Events (SSE) push stream from Host CastManager (0ms delay while writing!)
      useEffect(() => {
        if (!castSplitOpen && !(castStatus && castStatus.running)) return;
        const handleGradeIfPending = (gradeAt) => {
          if (gradeAt && gradeAt > lastHandledGradeAt.current) {
            lastHandledGradeAt.current = gradeAt;
            fetch(API_BASE + '/cast/ack-grade', { method: 'POST' }).catch(() => {});
            showToast('收到平板判题请求，正在交给 AI 批改...');
            gradeTabletWithAi(null);
          }
        };

        let es = null;
        if (typeof EventSource !== 'undefined') {
          es = new EventSource(API_BASE + '/cast/stream');
          es.addEventListener('status', (e) => {
            try {
              const st = JSON.parse(e.data);
              setCastStatus(st);
              handleGradeIfPending(st && st.gradeRequestedAt);
            } catch {}
          });
          es.addEventListener('frame', (e) => {
            try {
              const payload = JSON.parse(e.data);
              setCastStatus(prev => prev ? { ...prev, frame: payload.frame, gradeRequestedAt: payload.gradeRequestedAt } : prev);
              handleGradeIfPending(payload && payload.gradeRequestedAt);
            } catch {}
          });
        }

        // Light fallback sync on focus/visibility in case SSE reconnects after sleep
        const pollOnce = async () => {
          const st = await fetchCastStatus();
          if (st) handleGradeIfPending(st.gradeRequestedAt);
        };
        pollOnce();
        const onVis = () => { if (!document.hidden) pollOnce(); };
        window.addEventListener('focus', pollOnce);
        document.addEventListener('visibilitychange', onVis);
        return () => {
          if (es) { try { es.close(); } catch {} }
          window.removeEventListener('focus', pollOnce);
          document.removeEventListener('visibilitychange', onVis);
        };
      }, [castSplitOpen, castStatus && castStatus.running, fetchCastStatus, gradeTabletWithAi, showToast]);

      // Keyboard navigation
      useEffect(() => {
        if (tab !== 'drill' || !questions.length) return;
        const onKey = (e) => {
          const tag = (e.target && e.target.tagName) || '';
          if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
            if (e.key === 'Escape') e.target.blur();
            return;
          }
          const q = questions[qIndex];
          if (!q) return;
          const a = getA(q.id, q.starterCode);
          const revealed = !isExamMode ? a.checked : submitted;
          const k = e.key.toLowerCase();
          if (k === 'l') { e.preventDefault(); setTab('learn'); return; }
          if (e.key === 'ArrowLeft') { e.preventDefault(); goDelta(-1); return; }
          if (e.key === 'ArrowRight' || (e.key === 'Enter' && q.type !== 'code')) { e.preventDefault(); goDelta(1); return; }
          if (k === 'h' && Array.isArray(q.hints) && a.hintsShown < q.hints.length) {
            e.preventDefault();
            updateA(q.id, { hintsShown: a.hintsShown + 1 }, q.starterCode);
            return;
          }
          if (k === 'x' && !isExamMode && !revealed) {
            e.preventDefault();
            updateA(q.id, (cur) => evaluate(q, { ...cur, gaveUp: true, rubricTouched: true, showEmergency: true }), q.starterCode);
            return;
          }
          if (!revealed && q.type === 'single') {
            const map = { '1': 0, '2': 1, '3': 2, '4': 3, '5': 4, '6': 5, a: 0, b: 1, c: 2, d: 3, e: 4, f: 5 };
            if (k in map && map[k] < (q.options || []).length) {
              e.preventDefault();
              const idx = map[k];
              updateA(q.id, (cur) => {
                const next = { ...cur, value: idx };
                if (isExamMode) return { ...next, status: 'answered' };
                if (instantGrade) {
                  const g = evaluate(q, next);
                  if (g.status !== 'correct') g.showEmergency = true;
                  return g;
                }
                return next;
              });
            }
          }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [tab, questions, qIndex, getA, isExamMode, submitted, instantGrade, goDelta, updateA, evaluate]);

      // Resolve exact target course for any question (supports mixed multi-course packs!)
      const resolveQuestionCourseSlug = useCallback((q) => {
        const list = (wsState && Array.isArray(wsState.courses)) ? wsState.courses : [];
        if (q && q.courseSlug && list.some(c => c.slug === q.courseSlug)) return q.courseSlug;
        if (quizData && quizData.courseSlug && quizData.courseSlug !== 'mixed' && list.some(c => c.slug === quizData.courseSlug)) return quizData.courseSlug;
        return courseSlug;
      }, [wsState, quizData, courseSlug]);

      const buildMissedPayloadItem = useCallback((q, a) => {
        const letters = 'ABCDEFGH';
        const missedSteps = [];
        if (q.type === 'step' && Array.isArray(q.rubric)) {
          q.rubric.forEach((r, idx) => {
            if (!a.rubricChecked || !a.rubricChecked[idx]) missedSteps.push(r.step + '(-' + r.points + '分)');
          });
        }
        const quizKey = (quizData && quizData.id) || selectedQuizFile || 'quiz';
        return {
          id: q.id,
          quizId: quizKey,
          fingerprint: quizKey + '::' + q.id,
          courseSlug: resolveQuestionCourseSlug(q),
          topic: q.topic,
          priority: q.priority || 'P0',
          status: a.status,
          gaveUp: Boolean(a.gaveUp),
          prompt: q.prompt,
          answer: q.answer,
          solution: q.emergency && q.emergency.solution,
          trapRule: q.emergency && q.emergency.trapRule,
          userAnswer: q.type === 'single' && a.value != null
            ? ('选 ' + (letters[a.value] || a.value))
            : (q.type === 'code' ? ('C++ 判题: ' + ((a.judgeRes && a.judgeRes.verdict) || '未通过')) : String(a.value || '')),
          missedSteps,
        };
      }, [quizData, selectedQuizFile, resolveQuestionCourseSlug]);

      // Automatic Mistake Saving + Smart Dedup + Twin Status Upgrade (zero manual click required!)
      useEffect(() => {
        if (!quizData || !questions.length || !wsState) return;
        const toSave = [];
        questions.forEach((q) => {
          const a = answers[q.id];
          if (!a || !(a.checked || a.gaveUp) || (a.status !== 'wrong' && a.status !== 'rescued')) return;
          const sig = a.status + '|' + (a.twinStatus || '') + '|' + (a.gaveUp ? 1 : 0) + '|' + (a.earnedPoints || 0);
          if (autoSavedSigRef.current[q.id] === sig) return;
          autoSavedSigRef.current[q.id] = sig;
          toSave.push({ q, a, item: buildMissedPayloadItem(q, a) });
        });
        if (!toSave.length) return;
        let alive = true;
        fetch(API_BASE + '/auto-mistake', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            courseSlug: toSave[0].item.courseSlug,
            quizId: quizData.id || selectedQuizFile,
            quizTitle: quizData.title,
            missed: toSave.map(x => x.item),
          }),
        })
          .then(r => r.ok ? r.json() : null)
          .then(out => {
            if (!alive || !out || !out.ok) return;
            setAutoSavedIds(prev => {
              const next = { ...prev };
              toSave.forEach(x => { next[x.q.id] = x.a.status; });
              return next;
            });
            if (bridge.liveStore && bridge.liveStore.refresh) bridge.liveStore.refresh();
            if (out.addedCount > 0) {
              const names = (out.routedCourses || []).map(c => c.short).filter(Boolean).join(' / ');
              showToast('已自动记入' + (names ? ('「' + names + '」') : '') + '错题库');
            } else if (out.updatedCount > 0) {
              const anyRescued = toSave.some(x => x.a.status === 'rescued');
              if (anyRescued) showToast('错题状态已自动升级为「🟡 待复测」');
            }
          })
          .catch(() => {});
        return () => { alive = false; };
      }, [answers, quizData, questions, wsState, selectedQuizFile, buildMissedPayloadItem, bridge.liveStore, showToast]);

      const syncResultToFiles = async () => {
        if (!quizData) return;
        setSyncing(true);
        try {
          let earned = 0;
          const missed = [];
          questions.forEach((q) => {
            const a = getA(q.id, q.starterCode);
            if (a.checked) earned += Number(a.earnedPoints) || 0;
            if ((a.checked || a.gaveUp) && a.status !== 'correct' && a.status !== 'pending') {
              missed.push(buildMissedPayloadItem(q, a));
            }
          });
          const resp = await fetch(API_BASE + '/record-result', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              courseSlug: (quizData.courseSlug && quizData.courseSlug !== 'mixed' && wsState?.courses?.some(c => c.slug === quizData.courseSlug)) ? quizData.courseSlug : courseSlug,
              course: currentCourse ? currentCourse.label : courseSlug,
              quizId: quizData.id || selectedQuizFile,
              quizTitle: quizData.title, earned, total: totalPts, elapsedText: formatTime(elapsed), missed,
            }),
          });
          const out = await resp.json();
          if (!resp.ok) throw new Error(out.error || 'Sync failed');
          const msg = out.addedCount > 0 || out.updatedCount > 0
            ? ('已同步进度与错题（新增 ' + out.addedCount + ' / 更新 ' + (out.updatedCount || 0) + '，已去重）')
            : '已同步本次刷题成绩（所有错题均已自动入库）';
          showToast(msg);
          refreshState(selectedQuizFile);
        } catch (err) {
          showToast('同步失败：' + err.message);
        } finally { setSyncing(false); }
      };

      const runMaterialIndex = async () => {
        if (!currentCourse) return;
        setIndexOutput('正在索引本地课件...');
        try {
          const r = await fetch(API_BASE + '/index-materials', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ courseSlug: currentCourse.slug }),
          });
          const d = await r.json();
          if (!r.ok) throw new Error(d.error || '索引失败');
          setIndexOutput(d.index || '无内容');
          showToast('课件索引完成');
        } catch (err) { setIndexOutput('索引异常：' + err.message); }
      };

      const openAddCourseModal = () => setCourseModal({ mode: 'create' });
      const openEditCourseModal = (c) => { if (c) setCourseModal({ mode: 'edit', course: c }); };

      let doneCnt = 0, wrongCnt = 0, earnedPts = 0;
      questions.forEach(q => {
        const a = getA(q.id, q.starterCode);
        if ((a.checked && a.status !== 'pending') || a.status === 'answered') doneCnt++;
        if (a.status === 'wrong' || a.status === 'rescued') wrongCnt++;
        if (a.checked) earnedPts += Number(a.earnedPoints) || 0;
      });

      // Contextual Quick Chips inside Right AI Drawer
      const drawerQuickChips = useMemo(() => {
        if (!activeQ) return [];
        const chips = [];
        if (activeQ.type === 'step' && castStatus && castStatus.frame) {
          chips.push({ label: '判手写图', fullLabel: '逐行批改我的平板手写推导', accent: true, onClick: () => gradeTabletWithAi(null) });
        }
        if (activeQ.type === 'code') {
          chips.push({ label: '审代码', fullLabel: '审查我的 C++17 代码与复杂度', accent: true, onClick: () => sendToInPageAi('请审查我当前的 C++17 代码，指出 bug、边界遗漏或时间/空间复杂度问题，并给出最简修复。') });
        }
        chips.push({ label: '精讲', fullLabel: '用 20 秒急救法讲透这道题', onClick: () => sendToInPageAi('请用 20 秒急救法从底层知识点讲透当前这道题，给出一句话破题口诀。') });
        chips.push({ label: '给思路', fullLabel: '只给第一步思路，先不要剧透答案', onClick: () => sendToInPageAi('不要直接给最终答案，请只给我第一步切入思路和一个关键提示。') });
        chips.push({ label: '出变式', fullLabel: '出一道同考点微调变式题考考我', onClick: () => sendToInPageAi('请针对当前题目考点，立刻出一道微调数字或条件的变式验证题（先别公布答案，等我回复）。') });
        return chips;
      }, [activeQ, castStatus, gradeTabletWithAi, sendToInPageAi]);

      function renderEmergencyBlock(q, a) {
        const em = q.emergency || {};
        return h('div', { className: 'omf-em ' + (a.status === 'correct' ? 'ok' : (a.status === 'rescued' ? 'rescued' : (a.status === 'pending' ? 'pending' : ''))) },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 600, fontSize: 14, gap: 6, flexWrap: 'wrap' } },
            h('span', null, a.status === 'pending' ? '步骤分图解（请在上方勾选或点「全对」）' : (a.status === 'correct' ? '深度解析与图解' : (a.status === 'rescued' ? '已通过变式自测（待跨轮复测）' : '20 秒知识点急救'))),
            h('div', { style: { display: 'flex', gap: 6 } },
              q.type === 'code' && q.referenceCode ? h('button', {
                className: 'omf-btn omf-btn-sm',
                onClick: () => { updateA(q.id, { value: q.referenceCode }, getInitialEditableCode(q)); showToast('已填入参考 C++ 题解至 ' + getEditableFileName(q) + '，可直接提交运行'); },
              }, '填入参考代码') : null,
              autoSavedIds[q.id]
                ? h('span', { className: 'omf-chip ' + (autoSavedIds[q.id] === 'rescued' ? 'p0' : 'ac'), style: { display: 'inline-flex', alignItems: 'center', gap: 4 } },
                    h(Icon, { name: 'check', size: 11 }),
                    autoSavedIds[q.id] === 'rescued' ? '已自动更新待复测' : '已自动入错题库'
                  )
                : h('button', { className: 'omf-btn omf-btn-sm', onClick: syncResultToFiles }, h(Icon, { name: 'save', size: 12 }), '记入错题本')
            )
          ),
          h(DiagramList, { item: em }),
          em.concept ? h('div', { className: 'omf-em-sec' }, h('div', { className: 'omf-em-lbl' }, '核心知识点'), h(RichText, { text: em.concept })) : null,
          em.firstStep ? h('div', { className: 'omf-em-sec' }, h('div', { className: 'omf-em-lbl' }, '破题第一步'), h(RichText, { text: em.firstStep })) : null,
          em.solution ? h('div', { className: 'omf-em-sec' }, h('div', { className: 'omf-em-lbl' }, '标准解法'), h(RichText, { text: em.solution })) : null,
          em.trapRule ? h('div', { className: 'omf-em-sec trap' }, h('div', { className: 'omf-em-lbl' }, '考场防坑'), h(RichText, { text: em.trapRule })) : null,
          em.twin && em.twin.prompt ? h('div', { className: 'omf-twin' },
            h('div', { className: 'omf-em-lbl' }, '当场变式自测'),
            h(RichText, { text: em.twin.prompt }),
            h('div', { style: { display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' } },
              h('button', { className: 'omf-btn omf-btn-sm', onClick: () => updateA(q.id, { twinRevealed: !a.twinRevealed }, q.starterCode) }, a.twinRevealed ? '隐藏答案' : '核对变式答案'),
              a.twinRevealed ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-green', onClick: () => updateA(q.id, { twinStatus: 'ok', status: a.status === 'correct' ? 'correct' : 'rescued' }, q.starterCode) }, '做对了') : null,
              a.twinRevealed ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-red', onClick: () => updateA(q.id, { twinStatus: 'fail', status: 'wrong' }, q.starterCode) }, '仍需巩固') : null
            ),
            a.twinRevealed ? h('div', { style: { marginTop: 8, padding: '8px 10px', borderRadius: 6, background: 'var(--omf-surface)', border: '1px solid var(--omf-border)' } }, h(RichText, { text: '**答案**：' + (em.twin.answer || '') })) : null
          ) : null
        );
      }

      // ===== Redesigned Linear / Arc-Style Hover-to-Expand Question Sidebar =====
      function renderBrowserTabRail() {
        const tabIconMap = { all: 'grid', choice: 'choice', fill: 'fill', step: 'step', code: 'code' };
        const typeBadgeLabel = { single: '单选', multi: '多选', fill: '填空', step: '大题', code: '上机' };
        const activeQuizObj = availableQuizzes.find(qz => qz.file === selectedQuizFile) || availableQuizzes[0];
        const activeQuizLabel = (activeQuizObj && activeQuizObj.title) || (quizData && quizData.title) || '选择题集';

        const togglePinMode = () => {
          const nextPinned = !isRailPinned;
          omfPrefs.set({ sidebarMode: nextPinned ? 'pinned' : 'hover' });
          if (!nextPinned) setRailHoverOpen(false);
          showToast(nextPinned ? '已固定左侧题目栏' : '已切回鼠标悬停自动展开模式');
        };

        const expandedPanel = h('aside', {
          className: 'omf-rail' + (isRailPinned ? '' : (' omf-rail-flyout' + (railHoverOpen ? ' open' : ''))),
          'aria-label': '题目与题型侧栏',
        },
          h('div', { className: 'omf-rail-top' },
            h('div', { className: 'omf-quiz-select-wrap', title: activeQuizLabel },
              h('span', { className: 'omf-quiz-select-label' }, activeQuizLabel),
              h('span', { className: 'omf-quiz-select-chev' }, h(Icon, { name: 'chevron-down', size: 13 })),
              h('select', {
                className: 'omf-quiz-select', value: selectedQuizFile,
                'aria-label': '选择题集',
                onMouseDown: () => { railSelectLockRef.current = true; setRailHoverOpen(true); },
                onFocus: () => { railSelectLockRef.current = true; setRailHoverOpen(true); },
                onBlur: () => {
                  railSelectLockRef.current = false;
                  if (!isRailPinned && railHostRef.current && !railHostRef.current.matches(':hover')) {
                    scheduleCloseRailHover();
                  }
                },
                onChange: (e) => {
                  setSelectedQuizFile(e.target.value);
                  railSelectLockRef.current = false;
                },
              }, availableQuizzes.map(qz => h('option', { key: qz.file, value: qz.file }, qz.title)))
            ),
            !activeHasSplit ? h('button', {
              className: 'omf-btn omf-btn-sm omf-btn-ghost omf-pin-btn' + (isRailPinned ? ' pinned' : ''),
              onClick: togglePinMode,
              title: isRailPinned ? '取消固定（恢复鼠标移入自动展开、移出自动收起）' : '固定展开侧栏（默认悬停自动展开）',
              style: { width: 28, padding: 0 },
            }, h(Icon, { name: 'pin', size: 14 })) : null
          ),

          // Linear / Arc Clean Underline Question-Type Tabs
          h('div', { className: 'omf-btabs', role: 'tablist' },
            typeTabs.map(t =>
              h('button', {
                key: t.key, role: 'tab', 'aria-selected': typeTab === t.key,
                className: 'omf-btab' + (typeTab === t.key ? ' active' : ''),
                onClick: () => selectTypeTab(t.key),
              },
                h('span', null, t.label),
                h('span', { className: 'omf-btab-cnt' }, t.count)
              )
            )
          ),

          // Tab Body
          h('div', { className: 'omf-btab-body' },
            h('div', { className: 'omf-rail-subbar' },
              h('div', { className: 'omf-filter-links' },
                [['all', '全部'], ['todo', '未做'], ['wrong', '错题']].map(([fk, fl]) =>
                  h('button', { key: fk, className: 'omf-flink' + (filter === fk ? ' active' : ''), onClick: () => setFilter(fk) }, fl)
                )
              ),
              !isExamMode ? h('button', {
                className: 'omf-switch-btn' + (instantGrade ? ' on' : ''),
                onClick: () => setInstantGrade(v => !v),
                title: '选择选项后立刻判题',
              },
                h('span', null, '即判'),
                h('span', { className: 'omf-switch-track' }, h('span', { className: 'omf-switch-thumb' }))
              ) : null
            ),

            h('div', { className: 'omf-rail-list' },
              filteredIndices.length === 0
                ? h('div', { style: { padding: 24, textAlign: 'center', fontSize: 12, color: 'var(--omf-dim)' } }, '当前筛选下暂无题目')
                : filteredIndices.map(idx => {
                    const q = questions[idx], a = getA(q.id, getInitialEditableCode(q));
                    return h('button', {
                      key: q.id, className: 'omf-qrow' + (idx === qIndex ? ' active' : ''),
                      onClick: () => setQIndex(idx),
                    },
                      h('span', { className: 'omf-qstatus' + (a.status ? ' ' + a.status : '') },
                        a.status === 'correct' ? h(Icon, { name: 'check', size: 9 }) : (a.status === 'wrong' ? h(Icon, { name: 'close', size: 9 }) : null)
                      ),
                      h('div', { style: { flex: 1, minWidth: 0 } },
                        h('div', { className: 'omf-qrow-title' }, q.topic || q.id),
                        h('div', { className: 'omf-qrow-meta' },
                          h('span', null, q.id),
                          typeTab === 'all' ? h('span', null, '· ' + (typeBadgeLabel[q.type] || q.type)) : null,
                          h('span', { style: { marginLeft: 'auto' } }, (q.points || 0) + '分')
                        )
                      )
                    );
                  })
            ),

            h('div', { className: 'omf-rail-foot' },
              h('div', { className: 'omf-prog-track' }, h('div', { className: 'omf-prog-fill', style: { width: (questions.length ? (doneCnt / questions.length) * 100 : 0) + '%' } })),
              h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--omf-dim)', fontFamily: 'var(--omf-mono)' } },
                h('span', null, formatTime(elapsed)),
                h('span', null, earnedPts + '/' + totalPts + '分 · 错 ' + wrongCnt)
              ),
              isExamMode && !submitted
                ? h('button', {
                    className: 'omf-btn omf-btn-sm omf-btn-cta',
                    onClick: () => {
                      setSubmitted(true);
                      setAnswers(prev => {
                        const copy = { ...prev };
                        questions.forEach(q => { copy[q.id] = { ...evaluate(q, copy[q.id] || getA(q.id, getInitialEditableCode(q))), showEmergency: true }; });
                        return copy;
                      });
                      showToast('交卷完成，请核对步骤分并同步错题本');
                    },
                  }, '交卷批改')
                : h('button', { className: 'omf-btn omf-btn-sm', disabled: syncing, onClick: syncResultToFiles }, h(Icon, { name: 'save', size: 12 }), syncing ? '同步中...' : '同步错题与进度')
            )
          )
        );

        if (isRailPinned) {
          return h('div', { ref: railHostRef, className: 'omf-rail-host pinned' }, expandedPanel);
        }

        // Default Auto-Hover Mode: stays cleanly collapsed to 46px SVG rail, glides out on hover with zero layout shift!
        return h('div', {
          ref: railHostRef,
          className: 'omf-rail-host auto' + (railHoverOpen ? ' open' : ''),
          onMouseEnter: openRailHover,
          onMouseLeave: scheduleCloseRailHover,
        },
          h('aside', { className: 'omf-rail-slim', 'aria-label': '折叠题型侧栏（悬停自动展开）' },
            typeTabs.map(t =>
              h('button', {
                key: t.key,
                className: 'omf-vtab' + (typeTab === t.key ? ' active' : ''),
                title: t.label + '（' + t.count + ' 题）',
                onClick: () => selectTypeTab(t.key),
              }, h(Icon, { name: tabIconMap[t.key] || 'grid', size: 15 }))
            ),
            h('div', { className: 'omf-vsep' }),
            filteredIndices.map(idx => {
              const q = questions[idx], a = getA(q.id, getInitialEditableCode(q));
              return h('button', {
                key: q.id,
                className: 'omf-vnum' + (a.status ? ' ' + a.status : '') + (idx === qIndex ? ' active' : ''),
                title: q.id + ' · ' + (q.topic || ''),
                onClick: () => setQIndex(idx),
              }, String(idx + 1));
            }),
            h('div', { style: { marginTop: 'auto' } },
              h('button', { className: 'omf-vtab', onClick: syncResultToFiles, disabled: syncing, title: '同步错题与进度' }, h(Icon, { name: 'save', size: 14 }))
            )
          ),
          expandedPanel
        );
      }

      // ===== Render Drill Tab =====
      function renderDrillTab() {
        if (!quizData || !activeQ) {
          const isDsaCourse = courseSlug === 'dsa';
          return h('div', { className: 'omf-stage-scroll' },
            h('div', { className: 'omf-stage-inner' },
              h('div', { className: 'omf-card' },
                h('h2', { style: { marginTop: 0 } }, '暂无题集'),
                h('p', { style: { color: 'var(--omf-muted)' } }, '在右侧 AI 助教中一键生成本课程带图解与急救卡的刷题集：'),
                h('button', {
                  className: 'omf-btn omf-btn-cta',
                  onClick: () => sendToInPageAi(
                    '请为课程「' + (currentCourse ? currentCourse.label : courseSlug) + '」（目录 courses/' + courseSlug + '）生成 6 道由简到难、聚焦 P0 高频考点、带矢量图与 20 秒急救卡的' + (isDsaCourse ? '刷题 JSON（可按理论卷面或上机 C++17 区分）' : '纯卷面刷题 JSON（选择/填空/计算证明大题，严禁出代码上机题）') + '，写入 courses/' + courseSlug + '/mocks/quick-drill.json。',
                    { title: '生成刷题：' + (currentCourse ? currentCourse.short : courseSlug) }
                  ),
                }, h(Icon, { name: 'sparkles', size: 14 }), 'AI 生成高频刷题集')
              )
            )
          );
        }

        const letters = 'ABCDEFGH';
        const em = activeQ.emergency || {};
        const trackBadge = examTrackLabel(activeQ, courseSlug, quizData && quizData.courseSlug, wsState && wsState.courses);

        const problemBody = h('div', { style: { display: 'flex', flexDirection: 'column', gap: 14 } },
          h('div', { className: 'omf-card' },
            h('div', { className: 'omf-prob-head' },
              h('div', { className: 'omf-prob-title-row' },
                h('strong', { style: { fontFamily: 'var(--omf-mono)', fontSize: 14.5, color: 'var(--omf-brand)', flexShrink: 0 } }, activeQ.id),
                h('span', { style: { fontWeight: 600, fontSize: 15, lineHeight: 1.35, minWidth: 0 } }, activeQ.topic || '')
              ),
              h('div', { className: 'omf-prob-sub-row' },
                h('div', { className: 'omf-meta-tags' },
                  trackBadge ? h('span', { className: 'omf-chip ' + trackBadge.cls }, trackBadge.text) : null,
                  activeQ.priority ? h('span', { className: 'omf-chip ' + (activeQ.priority === 'P0' ? 'p0' : '') }, activeQ.priority) : null,
                  activeQ.difficulty ? h('span', { className: 'omf-chip' }, activeQ.difficulty) : null,
                  h('span', { className: 'omf-chip' }, (activeQ.points || 0) + '分')
                ),
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 5 } },
                  activeQ.type === 'step' ? h('button', {
                    className: 'omf-btn omf-btn-sm ' + (castSplitOpen ? 'omf-btn-brand' : ''),
                    onClick: () => setCastSplitOpen(o => !o),
                    title: '局域网连接平板手写/投屏，点击判题由 AI 自动读图批改',
                  }, h(Icon, { name: 'tablet', size: 13 }), castSplitOpen ? '收起投屏' : '平板投屏') : null,
                  h('button', {
                    className: 'omf-btn omf-btn-sm omf-btn-ghost',
                    onClick: () => sendToInPageAi('请用 20 秒急救法从底层知识点给我讲透当前这道题，并给出破题第一步与防坑口诀。', { title: '精讲：' + (activeQ.topic || activeQ.id) }),
                  }, h(Icon, { name: 'sparkles', size: 13 }), 'AI 精讲')
                )
              )
            ),

            h(RichText, { text: activeQ.prompt }),
            h(DiagramList, { item: activeQ }),

            // Single / Multi
            (activeQ.type === 'single' || activeQ.type === 'multi') ? h('div', { className: 'omf-opts' },
              (activeQ.options || []).map((opt, idx) => {
                const sel = activeQ.type === 'single' ? activeA.value === idx : (Array.isArray(activeA.value) && activeA.value.includes(idx));
                let cls = 'omf-opt';
                if (activeRevealed) {
                  const right = activeQ.type === 'single' ? activeQ.answer === idx : (Array.isArray(activeQ.answer) && activeQ.answer.includes(idx));
                  if (right) cls += ' correct'; else if (sel) cls += ' wrong';
                } else if (sel) cls += ' selected';
                return h('button', {
                  key: idx, className: cls, disabled: activeRevealed,
                  onClick: () => {
                    updateA(activeQ.id, (cur) => {
                      if (activeQ.type === 'single') {
                        const next = { ...cur, value: idx };
                        if (isExamMode) return { ...next, status: 'answered' };
                        if (instantGrade) {
                          const g = evaluate(activeQ, next);
                          if (g.status !== 'correct') g.showEmergency = true;
                          return g;
                        }
                        return next;
                      } else {
                        const arr = Array.isArray(cur.value) ? [...cur.value] : [];
                        const p = arr.indexOf(idx);
                        if (p >= 0) arr.splice(p, 1); else arr.push(idx);
                        return { ...cur, value: arr, status: isExamMode && arr.length ? 'answered' : cur.status };
                      }
                    });
                  },
                }, h('span', { className: 'omf-opt-key' }, letters[idx] || (idx + 1)), h(RichText, { text: opt }));
              })
            ) : null,

            // Fill
            activeQ.type === 'fill' ? h('div', { style: { marginTop: 14 } },
              h('div', { style: { display: 'flex', gap: 8 } },
                h('input', {
                  className: 'omf-input', style: { flex: 1 }, disabled: activeRevealed,
                  placeholder: '输入答案后按 Enter 判题...',
                  value: activeA.value || '',
                  onChange: (e) => updateA(activeQ.id, { value: e.target.value, status: isExamMode && e.target.value.trim() ? 'answered' : activeA.status }),
                  onKeyDown: (e) => {
                    if (e.key === 'Enter' && !isExamMode && !activeRevealed) {
                      e.preventDefault();
                      updateA(activeQ.id, (cur) => { const g = evaluate(activeQ, cur); if (g.status !== 'correct') g.showEmergency = true; return g; });
                    }
                  },
                }),
                !isExamMode && !activeRevealed ? h('button', {
                  className: 'omf-btn omf-btn-cta',
                  onClick: () => updateA(activeQ.id, (cur) => { const g = evaluate(activeQ, cur); if (g.status !== 'correct') g.showEmergency = true; return g; }),
                }, '确认') : null
              ),
              activeRevealed ? h('div', { style: { marginTop: 10, padding: '9px 12px', borderRadius: 8, background: 'var(--omf-bg)', border: '1px solid var(--omf-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                h(RichText, { text: '**参考答案**：' + (activeQ.answer || '') }),
                h('div', { style: { display: 'flex', gap: 6 } },
                  h('button', { className: 'omf-btn omf-btn-sm omf-btn-green', onClick: () => updateA(activeQ.id, { status: 'correct', earnedPoints: Number(activeQ.points) || 0, gaveUp: false }) }, '算我做对'),
                  h('button', { className: 'omf-btn omf-btn-sm omf-btn-red', onClick: () => updateA(activeQ.id, { status: 'wrong', earnedPoints: 0, showEmergency: true }) }, '确实做错')
                )
              ) : null
            ) : null,

            // Step big question (with LAN Tablet Cast CTA!)
            activeQ.type === 'step' ? h('div', { style: { marginTop: 14 } },
              h('textarea', {
                className: 'omf-textarea',
                placeholder: '可在纸/平板上手写推导（点右上角「平板投屏」直接投屏并让 AI 读图判题），或在此简要记录草稿结论...',
                value: activeA.value || '',
                onChange: (e) => updateA(activeQ.id, { value: e.target.value }),
              }),
              !activeRevealed && !isExamMode ? h('div', { style: { marginTop: 9, display: 'flex', gap: 8, flexWrap: 'wrap' } },
                h('button', { className: 'omf-btn omf-btn-cta', onClick: () => updateA(activeQ.id, (cur) => evaluate(activeQ, { ...cur, checked: true, showEmergency: true })) }, '核对步骤分'),
                !castSplitOpen ? h('button', { className: 'omf-btn', onClick: () => setCastSplitOpen(true) }, h(Icon, { name: 'tablet', size: 13 }), '平板投屏 · AI 读图判题') : null
              ) : null,
              activeRevealed ? h('div', { className: 'omf-rubric' },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 } },
                  h('strong', { style: { fontSize: 13 } }, '步骤分自评'),
                  h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
                    h('button', {
                      className: 'omf-btn omf-btn-sm omf-btn-green',
                      onClick: () => updateA(activeQ.id, (cur) => {
                        const rc = {}; (activeQ.rubric || []).forEach((_, i) => { rc[i] = true; });
                        return evaluate(activeQ, { ...cur, rubricChecked: rc, rubricTouched: true, gaveUp: false });
                      }),
                    }, '全对 (+' + (activeQ.points || 0) + '分)'),
                    h('button', { className: 'omf-btn omf-btn-sm', onClick: () => updateA(activeQ.id, (cur) => evaluate(activeQ, { ...cur, rubricChecked: {}, rubricTouched: true })) }, '清空'),
                    h('span', { style: { fontFamily: 'var(--omf-mono)', fontWeight: 700, color: 'var(--omf-green)' } }, (activeA.earnedPoints || 0) + '/' + (activeQ.points || 0))
                  )
                ),
                activeQ.answer ? h('div', { style: { marginBottom: 8, padding: '7px 10px', borderRadius: 7, background: 'var(--omf-surface)', border: '1px solid var(--omf-border)' } }, h(RichText, { text: '**结论**：' + activeQ.answer })) : null,
                (activeQ.rubric || []).map((r, rIdx) =>
                  h('label', { key: rIdx, className: 'omf-rubric-row' },
                    h('input', {
                      type: 'checkbox', checked: !!(activeA.rubricChecked && activeA.rubricChecked[rIdx]),
                      onChange: (e) => updateA(activeQ.id, (cur) => evaluate(activeQ, { ...cur, rubricChecked: { ...(cur.rubricChecked || {}), [rIdx]: e.target.checked }, rubricTouched: true, gaveUp: false })),
                    }),
                    h('div', { style: { flex: 1 } }, h(RichText, { text: r.step })),
                    h('span', { style: { fontFamily: 'var(--omf-mono)', fontSize: 12, color: 'var(--omf-green)' } }, '+' + r.points)
                  )
                )
              ) : null
            ) : null,

            // Progressive Hints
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
          ) : null
        );

        // Authentic Matrix Lab Exam Layout for DSA Coding Problems (Pure Description Left + Multi-File/Empty main.cpp + Split Playground Right!)
        if (activeQ.type === 'code') {
          const startDragResize = (e) => {
            e.preventDefault();
            const shell = mxShellRef.current;
            if (!shell) return;
            const rect = shell.getBoundingClientRect();
            const onMove = (me) => {
              const pct = ((me.clientX - rect.left) / rect.width) * 100;
              setMxLeftPct(Math.max(28, Math.min(68, pct)));
            };
            const onUp = () => {
              window.removeEventListener('mousemove', onMove);
              window.removeEventListener('mouseup', onUp);
            };
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
          };

          const curCodeVal = typeof activeA.value === 'string' ? activeA.value : activeInitCode;
          return h('div', { className: 'omf-drill-shell' },
            renderBrowserTabRail(),
            h('div', { ref: mxShellRef, className: 'omf-mx-shell' },
              // Left Pane: ONLY Problem Description Module (clean Matrix layout, NO extra tabs!)
              h('div', { className: 'omf-mx-left', style: { width: mxLeftPct + '%', flexShrink: 0 } },
                h('div', { className: 'omf-mx-bar' },
                  h('div', { className: 'omf-mx-tabs' },
                    h('span', { className: 'omf-mx-tab omf-mx-tab-desc active' }, '描述')
                  ),
                  h('button', {
                    className: 'omf-btn omf-btn-sm omf-btn-ghost',
                    onClick: () => sendToInPageAi('请用 20 秒急救法讲透当前上机编程题的核心思路与边界陷阱（先不直接贴完整代码，给我关键实现步骤）。', { title: '精讲：' + (activeQ.topic || activeQ.id) }),
                  }, h(Icon, { name: 'sparkles', size: 13 }), 'AI 精讲')
                ),

                h('div', { className: 'omf-mx-doc' },
                  h('div', { className: 'omf-mx-title' }, activeQ.id + ' · ' + (activeQ.topic || '')),
                  h('div', { className: 'omf-mx-meta' },
                    h('span', { className: 'omf-mx-meta-item' }, h(Icon, { name: 'check', size: 12 }), '实时评测'),
                    h('span', { className: 'omf-mx-meta-item' }, h(Icon, { name: 'clock', size: 12 }), (activeQ.timeLimitMs || 1000) + ' ms'),
                    h('span', { className: 'omf-mx-meta-item' }, h(Icon, { name: 'box', size: 12 }), (activeQ.memoryLimitMb || 32) + ' MB'),
                    h('span', { className: 'omf-chip code' }, activeQ.examStyle === 'single-file' ? '单文件 main.cpp' : '多文件补全'),
                    h('span', { className: 'omf-chip' }, (activeQ.points || 0) + '分')
                  ),

                  h(RichText, { text: activeQ.prompt }),
                  h(DiagramList, { item: activeQ }),

                  activeA.hintsShown > 0 && Array.isArray(activeQ.hints) ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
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
                  ),
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
                    h('button', { className: 'omf-btn omf-btn-sm', disabled: qIndex === 0, onClick: () => goDelta(-1) }, h(Icon, { name: 'left', size: 13 }), '上一题'),
                    h('span', { style: { fontFamily: 'var(--omf-mono)', fontSize: 12, color: 'var(--omf-muted)', padding: '0 4px' } }, (qIndex + 1) + ' / ' + questions.length),
                    h('button', { className: 'omf-btn omf-btn-sm', disabled: qIndex >= questions.length - 1, onClick: () => goDelta(1) }, '下一题', h(Icon, { name: 'right', size: 13 }))
                  )
                )
              ),

              // Draggable Vertical Splitter Grip
              h('div', { className: 'omf-mx-vsplit', onMouseDown: startDragResize, title: '拖拽调整题目与代码区比例' }),

              // Right Pane: Matrix Multi-File / Single-File IDE + Split Playground
              h(MatrixCodeWorkbench, {
                files: activeQ.files,
                editableCode: curCodeVal,
                onChange: (val) => updateA(activeQ.id, { value: val }, activeInitCode),
                onReset: () => updateA(activeQ.id, { value: activeInitCode, judgeRes: null }, activeInitCode),
                harness: activeQ.harness,
                testCases: activeQ.testCases,
                sampleInput: activeQ.sampleInput,
                running: cppRunning,
                setRunning: setCppRunning,
                judgeRes: activeA.judgeRes,
                setJudgeRes: (jr) => updateA(activeQ.id, { judgeRes: jr }, activeInitCode),
                onVerdict: (res) => {
                  if (res && res.ok) {
                    updateA(activeQ.id, { checked: true, status: 'correct', earnedPoints: Number(activeQ.points) || 0, gaveUp: false, judgeRes: res }, activeInitCode);
                    showToast('Accepted · 全部测试点通过 (+' + (activeQ.points || 0) + '分)');
                  } else {
                    updateA(activeQ.id, { checked: true, status: 'wrong', earnedPoints: 0, showEmergency: true, judgeRes: res }, activeInitCode);
                    showToast((res && res.verdict) || '未通过，可查看右侧评测输出或左侧急救卡');
                  }
                },
                onAskAi: () => sendToInPageAi('请审查我右侧写的 C++17 代码，指出 bug、头文件或复杂度问题并给出最简修复。', { title: '代码审查：' + activeQ.topic }),
              })
            )
          );
        }

        return h('div', { className: 'omf-drill-shell' },
          renderBrowserTabRail(),
          activeIsCppSplit
            ? h('div', { className: 'omf-ide-split' },
                h('div', { className: 'omf-ide-left' }, problemBody),
                h(MatrixCodeWorkbench, {
                  files: [{ name: 'main.cpp', content: sandboxCode, readonly: false }],
                  editableCode: sandboxCode, onChange: setSandboxCode,
                  onReset: () => { setSandboxCode(SANDBOX_TEMPLATE); setSandboxRes(null); },
                  running: sandboxRunning, setRunning: setSandboxRunning,
                  judgeRes: sandboxRes, setJudgeRes: setSandboxRes,
                })
              )
            : activeIsCastSplit
              ? h('div', { className: 'omf-ide-split' },
                  h('div', { className: 'omf-ide-left' }, problemBody),
                  h(TabletCastWorkbench, {
                    castStatus,
                    platform: wsState && wsState.platform,
                    onStartLan: startLanCast,
                    onStopLan: stopLanCast,
                    onUsbDirect: setupUsbDirect,
                    onSelectIp: selectCastIp,
                    onLaunchScrcpy: launchScrcpy,
                    onClearFrame: clearCastFrame,
                    onPushLocalDataUrl: pushLocalCastDataUrl,
                    onGradeWithAi: gradeTabletWithAi,
                    onClose: () => setCastSplitOpen(false),
                    showToast, grading: castGrading,
                  })
                )
              : h('div', { className: 'omf-stage-scroll' }, h('div', { className: 'omf-stage-inner' }, problemBody))
        );
      }

      // ===== Learn Tab =====
      function renderLearnTab() {
        const csList = (quizData && Array.isArray(quizData.cheatsheet)) ? quizData.cheatsheet : [];
        return h('div', { className: 'omf-stage-scroll' },
          h('div', { className: 'omf-wide-inner' },
            h('div', { className: 'omf-card', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
              h('div', null,
                h('div', { style: { fontWeight: 600, fontSize: 15 } }, '5 分钟高频考点速览'),
                h('div', { style: { fontSize: 12.5, color: 'var(--omf-muted)' } }, '先快速扫一遍核心公式、矢量图解和防坑提醒，再切回「刷题」检验。')
              ),
              h('div', { style: { display: 'flex', gap: 6 } },
                h('button', { className: 'omf-btn omf-btn-sm ' + (spoilerMode ? 'omf-btn-amber' : ''), onClick: () => setSpoilerMode(s => !s) }, h(Icon, { name: 'eye', size: 13 }), spoilerMode ? '显示全部' : '遮罩自测'),
                h('button', { className: 'omf-btn omf-btn-sm omf-btn-cta', onClick: () => setTab('drill') }, '回到刷题')
              )
            ),
            csList.map((c, ci) =>
              h('div', { key: 'cs_' + ci, className: 'omf-card' },
                h('div', { style: { fontWeight: 600, marginBottom: 8 } }, c.title || '速查卡'),
                h('div', { className: spoilerMode ? 'omf-spoiler' : '', onClick: e => e.currentTarget.classList.toggle('open') }, h(RichText, { text: c.body || '' })),
                h(DiagramList, { item: c })
              )
            ),
            questions.map((q, idx) => {
              const em = q.emergency || {};
              return h('div', { key: q.id, className: 'omf-card' },
                h('div', { className: 'omf-meta-bar', style: { marginBottom: 8 } },
                  h('div', { className: 'omf-meta-tags' },
                    h('strong', { style: { fontFamily: 'var(--omf-mono)' } }, q.id),
                    h('span', { style: { fontWeight: 600 } }, q.topic || ''),
                    q.priority ? h('span', { className: 'omf-chip ' + (q.priority === 'P0' ? 'p0' : '') }, q.priority) : null
                  ),
                  h('button', { className: 'omf-btn omf-btn-sm', onClick: () => { setQIndex(idx); setTab('drill'); } }, '去刷这题')
                ),
                h(DiagramList, { item: (em.diagram || em.diagrams) ? em : q }),
                em.concept ? h('div', { className: 'omf-em-sec' }, h('div', { className: 'omf-em-lbl' }, '核心知识点'), h('div', { className: spoilerMode ? 'omf-spoiler' : '', onClick: e => e.currentTarget.classList.toggle('open') }, h(RichText, { text: em.concept }))) : null,
                em.trapRule ? h('div', { className: 'omf-em-sec trap' }, h('div', { className: 'omf-em-lbl' }, '考场防坑'), h('div', { className: spoilerMode ? 'omf-spoiler' : '', onClick: e => e.currentTarget.classList.toggle('open') }, h(RichText, { text: em.trapRule }))) : null
              );
            })
          )
        );
      }

      // ===== Syllabus & AI Launchpad Tab (Exam-Track Aware!) =====
      function renderSyllabusTab() {
        const cLabel = currentCourse ? currentCourse.label : courseSlug;
        const examFmt = (currentCourse && currentCourse.examFormat) || '卷面考试';
        const isDsaCourse = currentCourse ? !!currentCourse.supportsCpp : (courseSlug === 'dsa');
        const ch = chapterHint.trim() || '高频 P0 重点章节';

        return h('div', { className: 'omf-stage-scroll' },
          h('div', { className: 'omf-wide-inner' },
            h('div', { className: 'omf-card' },
              h('div', { className: 'omf-meta-bar' },
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                  h('strong', { style: { fontSize: 14.5 } }, cLabel + ' · AI 出题与导入'),
                  h('span', { className: 'omf-chip ' + (isDsaCourse ? 'code' : '') }, examFmt),
                  currentCourse && currentCourse.daysUntilExam != null
                    ? h('span', { className: 'omf-chip ' + (currentCourse.daysUntilExam <= 7 ? 'err' : 'p0') },
                        currentCourse.daysUntilExam > 0 ? ('距考 ' + currentCourse.daysUntilExam + ' 天') : (currentCourse.daysUntilExam === 0 ? '今日考试' : '已考完')
                      )
                    : null,
                  currentCourse ? h('button', {
                    className: 'omf-btn omf-btn-sm omf-btn-ghost',
                    onClick: () => openEditCourseModal(currentCourse),
                    title: '修改科目名称、简称、考试形态或倒计时',
                  }, h(Icon, { name: 'edit', size: 12 }), '编辑科目') : null
                ),
                h('input', {
                  className: 'omf-input', style: { width: 240 },
                  placeholder: '指定章节，如：第3章 Cache / 二叉树',
                  value: chapterHint, onChange: e => setChapterHint(e.target.value),
                })
              ),
              h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
                h('button', {
                  className: 'omf-btn omf-btn-cta',
                  onClick: () => sendToInPageAi(
                    '请读取 courses/' + courseSlug + '/materials/ 与 syllabus.md，为「' + cLabel + ' · ' + ch + '」生成 6 道由简到难（L1→L3）的' + (isDsaCourse ? '理论卷面刷题' : '纯卷面刷题') + '（仅含 single/multi/fill/step，严禁生成上机代码题，配矢量图与 20 秒急救卡），并直接调用 `finals_publish_quiz` 工具发布到本课程（会自动实时推送到我的刷题页面）。',
                    { title: '卷面刷题：' + cLabel }
                  ),
                }, h(Icon, { name: 'sparkles', size: 13 }), isDsaCourse ? '生成理论卷面刷题' : '生成 6 道卷面刷题'),
                isDsaCourse ? h('button', {
                  className: 'omf-btn omf-btn-brand',
                  onClick: () => sendToInPageAi(
                    '请为「' + cLabel + ' · ' + ch + '」生成 3 道由简到难的 C++17 上机编程题（type: "code", courseSlug: "' + courseSlug + '", examTrack: "lab"，采用 Matrix 单文件 main.cpp 或多文件只读驱动格式，配测试点、SVG 图解与 20 秒急救卡），并直接调用 `finals_publish_quiz` 工具（verifyCpp: true 自动编译验题并实时推送）。',
                    { title: cLabel + ' 上机 C++17' }
                  ),
                }, h(Icon, { name: 'code', size: 13 }), '生成实验上机 C++17 编程题') : null,
                h('button', {
                  className: 'omf-btn',
                  onClick: () => sendToInPageAi(
                    '请按高校真实期末卷比例为「' + cLabel + '」出一套 100 分制跨章节全真卷面模拟卷（mode: "mock", timeLimitMinutes: 90，不含上机代码题，所有计算题用 Python 验算），直接调用 `finals_publish_quiz` 工具实时推送。',
                    { title: '卷面模考：' + cLabel }
                  ),
                }, '生成 100 分卷面模考'),
                h('button', {
                  className: 'omf-btn',
                  onClick: () => sendToInPageAi(
                    '请扫描 courses/' + courseSlug + '/materials/（可先运行 python3 .agents/skills/oh-my-finals/scripts/index_materials.py courses/' + courseSlug + '/materials），按真题 > 课件 > 教材权重更新 courses/' + courseSlug + '/syllabus.md 并刷新 dashboard.md。',
                    { title: '导入课件：' + cLabel }
                  ),
                }, 'AI 导入课件建图')
              )
            ),
            h('div', { className: 'omf-grid-2' },
              h('div', { className: 'omf-card' },
                h('div', { className: 'omf-meta-bar' },
                  h('strong', null, '课程资料 · materials/'),
                  h('button', { className: 'omf-btn omf-btn-sm', onClick: runMaterialIndex }, '索引本地课件')
                ),
                currentCourse && currentCourse.materials.length > 0
                  ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 5 } },
                      currentCourse.materials.map(f =>
                        h('div', { key: f.relPath, style: { display: 'flex', justifyContent: 'space-between', padding: '6px 9px', borderRadius: 6, background: 'var(--omf-bg)', fontSize: 12.5 } },
                          h('span', { style: { fontFamily: 'var(--omf-mono)' } }, f.relPath),
                          h('span', { style: { color: 'var(--omf-dim)' } }, f.sizeKb + ' KB')
                        )
                      )
                    )
                  : h('div', { style: { color: 'var(--omf-muted)', fontSize: 13 } }, '目录为空。把 PDF / PPTX / DOCX / 真题拖入 ', h('code', { className: 'omf-code' }, 'courses/' + courseSlug + '/materials'), ' 后点刷新。'),
                indexOutput ? h('pre', { style: { marginTop: 10, maxHeight: 220, overflowY: 'auto', fontSize: 12, background: 'var(--omf-bg)', padding: 10, borderRadius: 8, border: '1px solid var(--omf-border)' } }, indexOutput) : null
              ),
              h('div', { className: 'omf-card' },
                h('div', { className: 'omf-meta-bar' },
                  h('strong', null, '考点图谱 · syllabus.md'),
                  h('span', { className: 'omf-chip' }, (currentCourse ? currentCourse.quizzes.length : 0) + ' 套题集')
                ),
                h(RichText, { text: currentCourse ? currentCourse.syllabus : '' })
              )
            )
          )
        );
      }

      function renderDocTab(kind) {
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
      }

      // Drag-and-Drop Courseware Upload Handlers
      const handleMaterialDrop = useCallback(async (fileList) => {
        const files = Array.from(fileList || []);
        if (!files.length) return;
        let okCount = 0;
        let lastErr = '';
        for (const f of files) {
          try {
            const b64 = await new Promise((res, rej) => {
              const r = new FileReader();
              r.onload = () => res(String(r.result || ''));
              r.onerror = () => rej(new Error('读取文件失败'));
              r.readAsDataURL(f);
            });
            const resp = await fetch(API_BASE + '/upload-material', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ courseSlug, fileName: f.name, base64: b64 }),
            });
            const data = await resp.json();
            if (!resp.ok || !data.ok) throw new Error(data.error || '导入失败');
            okCount++;
          } catch (err) {
            lastErr = err && err.message ? err.message : String(err);
          }
        }
        if (okCount > 0) {
          await refreshState(selectedQuizFile);
          showToast('已导入 ' + okCount + ' 份课件到「' + (currentCourse ? currentCourse.short : courseSlug) + '」materials/，可直接在「考点」或 AI 助教中出题');
        } else if (lastErr) {
          showToast('课件导入失败：' + lastErr);
        }
      }, [courseSlug, currentCourse, refreshState, selectedQuizFile, showToast]);

      const onRootDragEnter = (e) => {
        if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setDropActive(true);
      };
      const onRootDragOver = (e) => {
        if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
        e.preventDefault();
      };
      const onRootDragLeave = (e) => {
        if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDropActive(false);
      };
      const onRootDrop = (e) => {
        if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
        e.preventDefault();
        dragDepthRef.current = 0;
        setDropActive(false);
        handleMaterialDrop(e.dataTransfer.files);
      };

      return h('div', {
        className: 'omf-root',
        'data-katex-tick': katexTick,
        onDragEnter: onRootDragEnter,
        onDragOver: onRootDragOver,
        onDragLeave: onRootDragLeave,
        onDrop: onRootDrop,
      },
        // Single 48px Minimalist Top Bar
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
                ['learn', '速览'],
                ['syllabus', '考点'],
                ['mistakes', '错题' + (currentCourse && currentCourse.mistakeCounts.total ? ' ' + currentCourse.mistakeCounts.total : '')],
                ['cheatsheet', '小抄'],
              ].map(([tk, tl]) =>
                h('button', { key: tk, className: 'omf-seg-btn' + (tab === tk ? ' active' : ''), onClick: () => setTab(tk) }, tl)
              )
            )
          ),

          h('div', { className: 'omf-top-right' },
            // C++17 sandbox toggle STRICTLY exclusive to DSA!
            tab === 'drill' && activeQ && activeQ.type !== 'code' && activeQuestionIsDsa
              ? h('button', {
                  className: 'omf-btn omf-btn-sm ' + (sandboxOpen ? 'omf-btn-brand' : 'omf-btn-ghost'),
                  onClick: () => setSandboxOpen(s => !s),
                  title: '数构专属：开关右侧 C++17 代码演草沙盒',
                }, h(Icon, { name: 'code', size: 13 }), 'C++')
              : null,
            h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: () => refreshState(selectedQuizFile), title: '刷新题库与文件' }, h(Icon, { name: 'refresh', size: 13 })),
            bridge.toggleSidebar ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: bridge.toggleSidebar, title: '折叠左侧栏进入全屏专注' }, h(Icon, { name: 'focus', size: 13 })) : null,
            h('button', {
              className: 'omf-btn omf-btn-sm ' + (aiOpen ? 'omf-btn-brand' : ''),
              onClick: () => setAiOpen(o => !o),
              title: '展开/收起页内 AI 助教右栏（自动读取当前页面内容）',
            }, h(Icon, { name: 'chat', size: 13 }), 'AI 助教')
          )
        ),

        // Main Workspace + Dedicated In-Page Right AI Drawer
        h('div', { className: 'omf-body' },
          h('div', { className: 'omf-workspace-main' },
            loading && !wsState
              ? h('div', { style: { margin: 'auto', color: 'var(--omf-dim)', fontSize: 13 } }, '加载复习工作区...')
              : tab === 'drill' ? renderDrillTab()
              : tab === 'learn' ? renderLearnTab()
              : tab === 'syllabus' ? renderSyllabusTab()
              : tab === 'mistakes' ? renderDocTab('mistakes')
              : renderDocTab('cheatsheet')
          ),

          aiOpen ? h(InPageAiDrawer, {
            aiState,
            attachContext, setAttachContext,
            contextSummary,
            quickChips: drawerQuickChips,
            onSend: (text) => sendToInPageAi(text),
            onCancel: () => bridge.aiSession && bridge.aiSession.cancel && bridge.aiSession.cancel(),
            onReset: () => { if (bridge.aiSession && bridge.aiSession.reset) bridge.aiSession.reset(); showToast('已开启新的页内助教对话'); },
            onClose: () => setAiOpen(false),
            onOpenMain: bridge.openConversation ? () => bridge.openConversation(aiState.sessionId) : null,
            onSelectModel: (sel) => {
              if (bridge.aiSession && bridge.aiSession.selectModel) {
                bridge.aiSession.selectModel(sel).then(ok => {
                  if (ok) showToast('已切换模型：' + sel.model);
                });
              }
            },
            onApproveTool: (outcome) => {
              if (bridge.aiSession && bridge.aiSession.answerApproval) {
                bridge.aiSession.answerApproval(outcome);
              }
            },
          }) : null
        ),

        dropActive ? h('div', { className: 'omf-drop-overlay' },
          h(Icon, { name: 'upload', size: 32 }),
          h('div', { style: { fontSize: 16, fontWeight: 600 } }, '松手导入课件到「' + (currentCourse ? currentCourse.label : courseSlug) + '」'),
          h('div', { style: { fontSize: 12.5, color: 'var(--omf-muted)' } }, '支持 PDF / PPTX / DOCX / Markdown / 图片，自动保存到 courses/' + courseSlug + '/materials/')
        ) : null,

        courseModal ? h(CourseModal, {
          mode: courseModal.mode,
          initialCourse: courseModal.course || null,
          onClose: () => setCourseModal(null),
          onSaved: async (saved, isEdit) => {
            setCourseModal(null);
            if (!isEdit && saved && saved.slug) setCourseSlug(saved.slug);
            await refreshState();
            if (bridge.liveStore && bridge.liveStore.refresh) bridge.liveStore.refresh();
            showToast(isEdit ? ('已更新科目：' + saved.label) : ('已新增科目：' + saved.label));
          },
          onDeleted: async (deletedSlug) => {
            setCourseModal(null);
            if (courseSlug === deletedSlug) setCourseSlug('coa');
            await refreshState();
            if (bridge.liveStore && bridge.liveStore.refresh) bridge.liveStore.refresh();
            showToast('已删除自定义科目');
          },
        }) : null,

        toastMsg ? h('div', { className: 'omf-toast' }, toastMsg) : null
      );
    }

    // ===== In-Page DSH Session Bridge (Retains Live Session + Streaming Events + Native Model & Approval Hooks) =====
    function createAiSessionController(ctx) {
      let ref = null;
      let binding = null;
      let unsubs = [];
      let globalUnsubs = [];
      let modelDirUnsub = null;
      let modelDirectory = null;
      let localEchoes = []; // fallback/optimistic echoes & image previews
      let lastLocalError = null;
      let preferredModel = null;
      const listeners = new Set();

      const notify = () => { listeners.forEach(fn => { try { fn(); } catch {} }); };

      // Observe global DSH catalog & pending tool approvals
      const attachGlobalObservers = () => {
        globalUnsubs.forEach(fn => { try { fn(); } catch {} });
        globalUnsubs = [];
        try {
          const md = ctx.get('modelDirectories');
          if (md && md.catalog && md.catalog.store && typeof md.catalog.store.subscribe === 'function') {
            globalUnsubs.push(md.catalog.store.subscribe(notify));
            if (typeof md.catalog.load === 'function') md.catalog.load().catch(() => {});
          }
        } catch {}
        try {
          const uiSession = ctx.get('uiSession');
          if (uiSession && uiSession.pendingInteractions && typeof uiSession.pendingInteractions.subscribe === 'function') {
            globalUnsubs.push(uiSession.pendingInteractions.subscribe(notify));
          }
        } catch {}
      };
      attachGlobalObservers();

      function flattenCatalogModels(groups) {
        const out = [];
        if (!Array.isArray(groups)) return out;
        for (const g of groups) {
          if (!g || !Array.isArray(g.models)) continue;
          const provName = g.name || g.id || '';
          for (const m of g.models) {
            if (!m || !m.id) continue;
            out.push({
              provider: g.id || m.provider || '',
              model: m.id,
              name: m.name || m.id,
              label: (m.name || m.id) + (provName ? (' · ' + provName) : ''),
            });
          }
        }
        return out;
      }

      function readModelState() {
        try {
          const md = ctx.get('modelDirectories');
          if (modelDirectory && modelDirectory.store) {
            const snap = modelDirectory.store.getSnapshot();
            if (snap) {
              return {
                models: flattenCatalogModels(snap.groups),
                currentModel: snap.current || preferredModel || null,
              };
            }
          }
          if (md && md.catalog && md.catalog.store) {
            const cSnap = md.catalog.store.getSnapshot();
            const val = cSnap && cSnap.value;
            if (val) {
              const groups = val.groups || val.providers || [];
              return {
                models: flattenCatalogModels(groups),
                currentModel: preferredModel || val.default || null,
              };
            }
          }
        } catch {}
        return { models: [], currentModel: preferredModel || null };
      }

      function readPendingApproval(sessionId) {
        if (!sessionId) return null;
        try {
          const uiSession = ctx.get('uiSession');
          const snap = uiSession && uiSession.pendingInteractions && uiSession.pendingInteractions.getSnapshot();
          if (!snap) return null;
          const item = typeof snap.get === 'function' ? snap.get(sessionId) : snap[sessionId];
          if (item && item.kind === 'approval' && item.answerable) return item;
        } catch {}
        return null;
      }

      function attachSessionModelDirectory(sessionId) {
        if (modelDirUnsub) { try { modelDirUnsub(); } catch {} modelDirUnsub = null; }
        modelDirectory = null;
        try {
          const md = ctx.get('modelDirectories');
          if (md && typeof md.directoryFor === 'function') {
            modelDirectory = md.directoryFor(sessionId);
            if (modelDirectory && modelDirectory.store) {
              modelDirUnsub = modelDirectory.store.subscribe(notify);
              if (typeof modelDirectory.load === 'function') modelDirectory.load().catch(() => {});
            }
          }
        } catch { modelDirectory = null; }
      }

      function stripContext(rawText) {
        let s = String(rawText || '');
        // Strip DSH internal <system-reminder>...</system-reminder> synthetic injection blocks
        s = s.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/gi, '').trim();
        const idx = s.indexOf(USER_PROMPT_MARKER);
        return idx >= 0 ? s.slice(idx + USER_PROMPT_MARKER.length).trim() : s.trim();
      }

      function isSyntheticUserMessage(msg) {
        if (!msg) return true;
        if (msg.source && typeof msg.source === 'object') {
          const k = String(msg.source.kind || msg.source.type || '').toLowerCase();
          if (k && k !== 'user' && k !== 'human' && k !== 'prompt' && k !== 'direct') return true;
        } else if (typeof msg.source === 'string') {
          const s = msg.source.toLowerCase();
          if (s && s !== 'user' && s !== 'human' && s !== 'prompt' && s !== 'direct') return true;
        }
        return false;
      }

      function extractUserMessageText(msg) {
        if (!msg) return '';
        if (typeof msg.content === 'string') return stripContext(msg.content);
        if (Array.isArray(msg.content)) {
          return stripContext(msg.content.filter(b => b && b.type === 'text').map(b => b.text || '').join('\n'));
        }
        return '';
      }

      function computeSnapshot() {
        const messages = [];
        let streamingText = '';
        let streamingReasoning = '';
        const streamingTools = [];
        let running = false;
        let error = lastLocalError;
        let sessionId = binding ? binding.sessionId : null;

        if (binding) {
          const sSnap = binding.session.getSnapshot();
          running = !!(sSnap && sSnap.running);
          if (sSnap && sSnap.lastAgentError) error = sSnap.lastAgentError;
          else if (sSnap && sSnap.promptError && sSnap.promptError.error) error = sSnap.promptError.error.message || '发送失败';

          const evWin = binding.eventSource.getSnapshot();
          const entries = (evWin && Array.isArray(evWin.entries)) ? evWin.entries : [];
          let userIdx = 0;

          for (const entry of entries) {
            if (!entry || !entry.event) continue;
            const ev = entry.event;
            if (entry.type === 'event') {
              if (ev.type === 'user/message') {
                const msg = ev.data;
                if (isSyntheticUserMessage(msg)) continue;
                const text = extractUserMessageText(msg);
                if (!text) continue; // skip pure <system-reminder> synthetic messages
                const echo = localEchoes[userIdx];
                userIdx++;
                messages.push({ id: 'u_' + ev.seq, role: 'user', text, imageDataUrls: echo ? echo.imageDataUrls : [] });
              } else if (ev.type === 'assistant/message') {
                const aMsg = ev.data && ev.data.message;
                const blocks = (aMsg && Array.isArray(aMsg.content)) ? aMsg.content : [];
                let text = '', reasoning = '';
                const tools = [];
                for (const b of blocks) {
                  if (!b) continue;
                  if (b.type === 'text' && b.text) text += (text ? '\n' : '') + b.text;
                  else if (b.type === 'reasoning' && b.text) reasoning += b.text;
                  else if (b.type === 'tool-call' && b.name) tools.push('调用工具: ' + b.name);
                }
                if (text || reasoning || tools.length) {
                  messages.push({ id: 'a_' + ev.seq, role: 'assistant', text, reasoning, tools });
                }
              }
            } else if (entry.type === 'transient' && ev.type === 'assistant/live-chunk') {
              const ch = ev.data && ev.data.chunk;
              if (!ch) continue;
              if (ch.type === 'text-delta' && ch.text) streamingText += ch.text;
              else if (ch.type === 'reasoning-delta' && ch.text) streamingReasoning += ch.text;
              else if (ch.type === 'tool-call-delta' && ch.name && !streamingTools.includes('调用工具: ' + ch.name)) {
                streamingTools.push('调用工具: ' + ch.name);
              }
            }
          }

          // Append optimistic echoes that haven't arrived in durable user/message yet
          for (let k = userIdx; k < localEchoes.length; k++) {
            const ec = localEchoes[k];
            messages.push({ id: 'echo_' + k, role: 'user', text: ec.text, imageDataUrls: ec.imageDataUrls || [] });
          }
        } else {
          localEchoes.forEach((ec, k) => {
            messages.push({ id: 'echo_' + k, role: 'user', text: ec.text, imageDataUrls: ec.imageDataUrls || [] });
          });
        }

        const modelState = readModelState();
        const pendingApproval = readPendingApproval(sessionId);
        return {
          messages, running, streamingText, streamingReasoning, streamingTools, error, sessionId,
          models: modelState.models,
          currentModel: modelState.currentModel,
          pendingApproval: pendingApproval ? {
            key: pendingApproval.key,
            toolName: pendingApproval.toolName,
            reason: pendingApproval.reason,
            displayReason: pendingApproval.displayReason,
          } : null,
        };
      }

      async function ensureSession(workspaceRoot) {
        if (binding) return binding;
        const sessions = ctx.get('sessions');
        const workspaces = ctx.get('workspaces');
        if (!sessions || typeof sessions.create !== 'function') {
          throw new Error('DeepSeek Harness 会话服务未就绪');
        }
        let workspaceId;
        if (workspaces && workspaces.list && typeof workspaces.list.getSnapshot === 'function') {
          const snap = workspaces.list.getSnapshot();
          const items = snap && Array.isArray(snap.items) ? snap.items : [];
          const match = items.find(w => w.cwd === workspaceRoot || w.path === workspaceRoot || w.root === workspaceRoot);
          if (match) workspaceId = match.workspaceId;
          else if (typeof workspaces.create === 'function' && workspaceRoot) {
            try {
              const created = await workspaces.create({ path: workspaceRoot, cwd: workspaceRoot, title: 'oh-my-finals' });
              if (created && created.workspaceId) workspaceId = created.workspaceId;
            } catch {}
          }
          if (!workspaceId && snap.recentWorkspaceId) workspaceId = snap.recentWorkspaceId;
        }

        const created = await sessions.create(workspaceId ? { workspaceId } : (workspaceRoot ? { cwd: workspaceRoot } : {}));
        const sessionId = typeof created === 'string' ? created : (created && (created.sessionId || created.id));
        if (!sessionId) throw new Error('未能创建会话');

        ref = sessions.retain(sessionId, { source: 'oh-my-finals', connection: true });
        binding = await ref.ready;
        attachSessionModelDirectory(sessionId);
        if (preferredModel && modelDirectory && typeof modelDirectory.select === 'function') {
          modelDirectory.select(preferredModel).catch(() => {});
        }
        unsubs.forEach(fn => { try { fn(); } catch {} });
        unsubs = [
          binding.session.subscribe(notify),
          binding.eventSource.subscribe(notify),
        ];
        notify();
        return binding;
      }

      function reset() {
        unsubs.forEach(fn => { try { fn(); } catch {} });
        unsubs = [];
        if (modelDirUnsub) { try { modelDirUnsub(); } catch {} modelDirUnsub = null; }
        modelDirectory = null;
        if (ref) { try { ref.release(); } catch {} ref = null; }
        binding = null;
        localEchoes = [];
        lastLocalError = null;
        notify();
      }

      async function selectModel(sel) {
        if (!sel || !sel.provider || !sel.model) return false;
        preferredModel = { provider: sel.provider, model: sel.model };
        notify();
        try {
          if (modelDirectory && typeof modelDirectory.select === 'function') {
            const r = await modelDirectory.select(preferredModel);
            notify();
            return !r || r.ok !== false;
          }
          return true;
        } catch {
          return false;
        }
      }

      async function answerApproval(outcome) {
        const sid = binding ? binding.sessionId : null;
        const pending = readPendingApproval(sid);
        if (pending && typeof pending.answer === 'function') {
          try { await pending.answer(outcome === 'rejected' ? 'rejected' : 'allowed-once'); } catch {}
          notify();
        }
      }

      function dispose() {
        reset();
        globalUnsubs.forEach(fn => { try { fn(); } catch {} });
        globalUnsubs = [];
      }

      async function send({ visiblePrompt, contextPrefix, imageParts, imageDataUrls, imagePart, imageDataUrl, title, workspaceRoot }) {
        lastLocalError = null;
        const urls = Array.isArray(imageDataUrls) && imageDataUrls.length ? imageDataUrls : (imageDataUrl ? [imageDataUrl] : []);
        const imgs = Array.isArray(imageParts) && imageParts.length ? imageParts : (imagePart ? [imagePart] : []);
        localEchoes.push({ text: visiblePrompt, imageDataUrls: urls });
        notify();
        try {
          const b = await ensureSession(workspaceRoot);
          if (title && typeof b.session.rename === 'function' && localEchoes.length === 1) {
            b.session.rename(title).catch(() => {});
          }
          const fullText = contextPrefix
            ? (contextPrefix + '\n\n' + USER_PROMPT_MARKER + '\n' + visiblePrompt)
            : visiblePrompt;
          const parts = [{ type: 'text', text: fullText }];
          imgs.forEach((ip, idx) => {
            if (ip && ip.data) {
              parts.push({
                type: 'image',
                mediaType: ip.mediaType || 'image/png',
                data: ip.data,
                name: ip.name || ('tablet-page-' + (idx + 1) + '.png'),
              });
            }
          });
          const res = await b.session.prompt(parts, 'queue');
          if (res && res.ok === false) {
            lastLocalError = (res.error && res.error.message) || '模型请求未受理（请确认 DeepSeek Harness 已登录或配置 API Key）';
          }
        } catch (err) {
          lastLocalError = (err && err.message) || String(err);
        }
        notify();
      }

      async function cancel() {
        if (binding && binding.session && typeof binding.session.cancel === 'function') {
          try { await binding.session.cancel(); } catch {}
        }
      }

      return {
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        getSnapshot: computeSnapshot,
        send,
        cancel,
        reset,
        selectModel,
        answerApproval,
        dispose,
      };
    }

    // ===== Shared Lightweight Live Workspace Store (Powers DSH Sidebar Badge + Native Settings Tab) =====
    function createWorkspaceLiveStore() {
      let snapshot = null;
      const listeners = new Set();
      let es = null;
      const notify = () => listeners.forEach(fn => { try { fn(snapshot); } catch {} });

      const refresh = async () => {
        try {
          const r = await fetch(API_BASE + '/state', { cache: 'no-store' });
          if (r.ok) {
            snapshot = await r.json();
            notify();
          }
        } catch {}
      };

      const start = () => {
        refresh();
        if (typeof EventSource !== 'undefined' && !es) {
          try {
            es = new EventSource(API_BASE + '/events');
            es.addEventListener('workspace-updated', () => { refresh(); });
          } catch {}
        }
      };

      const dispose = () => {
        if (es) { try { es.close(); } catch {} es = null; }
        listeners.clear();
      };

      return {
        get() { return snapshot; },
        refresh,
        start,
        dispose,
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
      };
    }

    // ===== Native DSH Sidebar Entry Trailing Live Badge (sidebar.panellist.trailing) =====
    function FinalsSidebarBadge(props) {
      const liveStore = props && props.liveStore;
      const wide = props && props.wide;
      const [ws, setWs] = useState(() => liveStore ? liveStore.get() : null);
      useEffect(() => {
        ensureAssets();
        if (!liveStore) return;
        setWs(liveStore.get());
        return liveStore.subscribe(setWs);
      }, [liveStore]);
      const pending = (ws && Number(ws.totalPendingMistakes)) || 0;
      if (pending <= 0) return null;
      return wide
        ? h('span', { className: 'omf-sb-badge', title: '待复测错题 ' + pending + ' 道' }, String(pending))
        : h('span', { className: 'omf-sb-dot', title: '待复测错题 ' + pending + ' 道' });
    }

    // ===== Native DeepSeek Harness Settings Section (settings.section) =====
    function FinalsSettingsSection(props) {
      const liveStore = props && props.liveStore;
      const onOpenStudio = props && props.onOpenStudio;
      const closeSettings = props && props.close;
      const [prefs, setPrefs] = useState(() => omfPrefs.get());
      const [ws, setWs] = useState(() => liveStore ? liveStore.get() : null);
      const [copied, setCopied] = useState(false);

      useEffect(() => {
        ensureAssets();
        const u1 = omfPrefs.subscribe(setPrefs);
        let u2 = () => {};
        if (liveStore) {
          liveStore.refresh();
          setWs(liveStore.get());
          u2 = liveStore.subscribe(setWs);
        }
        return () => { u1(); u2(); };
      }, [liveStore]);

      const isHoverMode = prefs.sidebarMode !== 'pinned';
      const isInstant = prefs.instantGradeDefault !== false;
      const courses = (ws && Array.isArray(ws.courses)) ? ws.courses : [];
      const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || '');

      return h('div', { className: 'omf-set-sec' },
        h('div', { className: 'omf-set-card' },
          h('div', { className: 'omf-set-row' },
            h('div', null,
              h('div', { className: 'omf-set-title' }, '左侧题目栏鼠标悬停自动展开'),
              h('div', { className: 'omf-set-desc' }, '开启后默认保持 46px 图标收缩态，鼠标移入自动滑出浮层、移出自动收起（不挤压题干与代码区）')
            ),
            h('button', {
              className: 'omf-switch-btn' + (isHoverMode ? ' on' : ''),
              onClick: () => omfPrefs.set({ sidebarMode: isHoverMode ? 'pinned' : 'hover' }),
            }, h('span', { className: 'omf-switch-track' }, h('span', { className: 'omf-switch-thumb' })))
          ),
          h('div', { className: 'omf-set-row' },
            h('div', null,
              h('div', { className: 'omf-set-title' }, '刷题默认开启即时判题（即判）'),
              h('div', { className: 'omf-set-desc' }, '单选点击选项后立刻判分，答错直接弹出 20 秒知识点急救卡')
            ),
            h('button', {
              className: 'omf-switch-btn' + (isInstant ? ' on' : ''),
              onClick: () => omfPrefs.set({ instantGradeDefault: !isInstant }),
            }, h('span', { className: 'omf-switch-track' }, h('span', { className: 'omf-switch-thumb' })))
          )
        ),

        h('div', { className: 'omf-set-card' },
          h('div', { className: 'omf-set-row' },
            h('div', null,
              h('div', { className: 'omf-set-title' }, '复习工作区与本机环境'),
              h('div', { className: 'omf-set-desc', style: { fontFamily: 'ui-monospace, Menlo, monospace' } }, (ws && ws.workspaceRoot) || '读取中...')
            ),
            ws && ws.workspaceRoot ? h('button', {
              className: 'omf-btn omf-btn-sm',
              onClick: async () => {
                try { await navigator.clipboard.writeText(ws.workspaceRoot); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch {}
              },
            }, copied ? '已复制' : '复制路径') : null
          ),
          h('div', { className: 'omf-set-grid' },
            h('div', { className: 'omf-set-pill' },
              h('span', { style: { color: 'var(--dsw-alias-label-secondary, #9ea3ad)' } }, 'C++17 上机判题'),
              h('strong', { style: { color: ws && ws.cppAvailable ? '#4ed17e' : '#f7ad31' } }, ws && ws.cppAvailable ? '已就绪' : '未检测到编译器')
            ),
            h('div', { className: 'omf-set-pill' },
              h('span', { style: { color: 'var(--dsw-alias-label-secondary, #9ea3ad)' } }, '离线数学公式'),
              h('strong', { style: { color: ws && ws.katexOfflineReady ? '#4ed17e' : '#f7ad31' } }, ws && ws.katexOfflineReady ? 'KaTeX 离线就绪' : '按需加载')
            ),
            h('div', { className: 'omf-set-pill' },
              h('span', { style: { color: 'var(--dsw-alias-label-secondary, #9ea3ad)' } }, 'USB 直连平板 (adb)'),
              h('strong', { style: { color: ws && ws.adbAvailable ? '#4ed17e' : '#9ea3ad' } }, ws && ws.adbAvailable ? '可用' : '未安装（可用扫码）')
            ),
            h('div', { className: 'omf-set-pill' },
              h('span', { style: { color: 'var(--dsw-alias-label-secondary, #9ea3ad)' } }, '原生斜杠与快捷键'),
              h('strong', null, '/finals · ' + (isMac ? '⌘⇧F' : 'Ctrl+Shift+F'))
            )
          ),
          courses.length > 0 ? h('div', { className: 'omf-set-grid' },
            courses.map(c => h('div', { key: c.slug, className: 'omf-set-pill' },
              h('strong', null, c.short + ' · ' + c.label + (c.daysUntilExam != null && c.daysUntilExam >= 0 ? ('（距考 ' + c.daysUntilExam + ' 天）') : '')),
              h('span', { style: { color: 'var(--dsw-alias-label-secondary, #9ea3ad)' } }, c.examFormat),
              h('span', { style: { fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 11 } }, '题集 ' + c.quizzes.length + ' · 课件 ' + c.materials.length + ' · 错 ' + ((c.mistakeCounts && c.mistakeCounts.pending) || 0))
            ))
          ) : null
        ),

        h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8 } },
          h('button', {
            className: 'omf-btn omf-btn-cta',
            onClick: () => {
              if (typeof closeSettings === 'function') closeSettings();
              if (typeof onOpenStudio === 'function') onOpenStudio();
            },
          }, '进入刷题工作台')
        )
      );
    }

    // ===== Cordis Plugin Entry =====
    exports.name = 'dsh-oh-my-finals';
    exports.inject = ['slots', 'layout'];

    exports.apply = function apply(ctx) {
      let autoSelectedOnce = false;
      const aiSession = createAiSessionController(ctx);
      const liveStore = createWorkspaceLiveStore();
      liveStore.start();
      const aiDrawerToggleListeners = new Set();

      ctx.on('dispose', () => {
        aiSession.dispose();
        liveStore.dispose();
        aiDrawerToggleListeners.clear();
      });

      const openMainConversation = (sessionId) => {
        try {
          if (sessionId) {
            const nav = ctx.get('workspaceNavigation');
            if (nav && typeof nav.openSession === 'function') nav.openSession(sessionId);
          }
        } catch {}
        try { ctx.layout.selectPanel(null); } catch {}
      };

      const studioFace = {
        openConversation: openMainConversation,
        toggleSidebar: () => { try { ctx.layout.toggleSidebar(); } catch (_e) {} },
        aiSession,
        liveStore,
        onToggleAiDrawer: (fn) => {
          aiDrawerToggleListeners.add(fn);
          return () => aiDrawerToggleListeners.delete(fn);
        },
      };

      ctx.slots.inject('main', () => {
        const dispose = ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          inject: () => studioFace,
        }, FinalsStudioPage);

        if (!autoSelectedOnce) {
          autoSelectedOnce = true;
          setTimeout(() => { try { ctx.layout.selectPanel(PANEL_ID); } catch (_e) {} }, 120);
        }
        return dispose;
      });

      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: -100,
        label: () => '刷题',
      }, FinalsPanelIcon));

      // Native DSH Sidebar Trailing Live Badge (shows pending mistakes count on 刷题 icon!)
      ctx.slots.inject('sidebar.panellist.trailing', () => ctx.slots.register({
        name: 'sidebar.panellist.trailing',
        id: PANEL_ID,
        inject: () => ({ liveStore }),
      }, FinalsSidebarBadge));

      // Native DSH Settings Modal Section ("刷题" tab inside DeepSeek Harness Settings!)
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: PANEL_ID,
        order: 45,
        label: () => '刷题',
        inject: () => ({
          liveStore,
          onOpenStudio: () => { try { ctx.layout.selectPanel(PANEL_ID); } catch {} },
        }),
      }, FinalsSettingsSection));

      ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
        name: 'settings.section.icon',
        id: PANEL_ID,
      }, FinalsPanelIcon));

      // Native DeepSeek Harness Global Keyboard Shortcuts (editable in Settings -> 快捷键!)
      ctx.inject(['shortcuts'], (scCtx) => {
        if (!scCtx.shortcuts || typeof scCtx.shortcuts.register !== 'function') return;
        try {
          scCtx.effect(() => scCtx.shortcuts.register({
            id: 'oh-my-finals.toggle',
            label: () => '打开/切换「刷题」工作台',
            aliases: ['finals', 'drill', 'study', '刷题'],
            defaults: {
              'desktop:macos': { code: 'KeyF', modifiers: ['primary', 'shift'] },
              'desktop:windows': { code: 'KeyF', modifiers: ['primary', 'shift'] },
              'desktop:linux': { code: 'KeyF', modifiers: ['primary', 'shift'] },
              'web:macos': { code: 'KeyF', modifiers: ['primary', 'alt'] },
              'web:windows': { code: 'KeyF', modifiers: ['primary', 'alt'] },
            },
            regions: ['page', 'editable'],
            resolve: ({ modal }) => modal !== null ? { status: 'pass' } : {
              status: 'handled',
              run: () => {
                try {
                  const active = ctx.layout.panelInfo && ctx.layout.panelInfo.getSnapshot
                    ? ctx.layout.panelInfo.getSnapshot().activePanelId
                    : null;
                  ctx.layout.selectPanel(active === PANEL_ID ? null : PANEL_ID);
                } catch {
                  try { ctx.layout.selectPanel(PANEL_ID); } catch {}
                }
              },
            },
          }), 'oh-my-finals: shortcut toggle panel');

          scCtx.effect(() => scCtx.shortcuts.register({
            id: 'oh-my-finals.ai-drawer',
            label: () => '展开/收起刷题页内 AI 助教',
            aliases: ['finals ai', 'tutor', 'AI 助教'],
            defaults: {
              'desktop:macos': { code: 'KeyL', modifiers: ['primary', 'shift'] },
              'desktop:windows': { code: 'KeyL', modifiers: ['primary', 'shift'] },
              'desktop:linux': { code: 'KeyL', modifiers: ['primary', 'shift'] },
              'web:macos': { code: 'KeyL', modifiers: ['primary', 'alt'] },
              'web:windows': { code: 'KeyL', modifiers: ['primary', 'alt'] },
            },
            regions: ['page', 'editable'],
            resolve: ({ modal }) => {
              if (modal !== null) return { status: 'pass' };
              const active = ctx.layout.panelInfo && ctx.layout.panelInfo.getSnapshot
                ? ctx.layout.panelInfo.getSnapshot().activePanelId
                : null;
              if (active !== PANEL_ID) return { status: 'pass' };
              return {
                status: 'handled',
                run: () => { aiDrawerToggleListeners.forEach(fn => { try { fn(); } catch {} }); },
              };
            },
          }), 'oh-my-finals: shortcut toggle ai drawer');
        } catch (err) {
          console.warn('[oh-my-finals] shortcut registration skipped:', err);
        }
      });
    };

    return module.exports;
  },
});
