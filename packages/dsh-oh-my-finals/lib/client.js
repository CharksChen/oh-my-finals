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
    const STYLE_TAG_ID = 'dsh-oh-my-finals-styles-v16';
    const KATEX_CSS_ID = 'dsh-oh-my-finals-katex-css';
    const KATEX_JS_ID = 'dsh-oh-my-finals-katex-js';
    const API_BASE = '/api/oh-my-finals';
    const USER_PROMPT_MARKER = '<!--OMF_USER-->';
    const PREFS_STORAGE_KEY = 'dsh_omf_prefs_v1';
    const SESSION_STORAGE_KEY = 'dsh_omf_sessions_v1';
    const QUESTION_SESSION_STORAGE_KEY = 'dsh_omf_question_sessions_v1';
    const AI_DRAWER_MIN_WIDTH = 300;
    const AI_DRAWER_DEFAULT_WIDTH = 368;
    const AI_DRAWER_MAX_WIDTH = 900;
    const AI_DRAWER_MAIN_MIN_WIDTH = 320;

    // Shared reactive preferences store (synced across 刷题 panel, Main Chat actions & DSH Native Settings tab!)
    const omfPrefs = (() => {
      const defaults = { sidebarMode: 'hover', instantGradeDefault: true, autoOpenOnLaunch: true, activeCourseSlug: 'coa', aiDrawerWidth: AI_DRAWER_DEFAULT_WIDTH, autoReadLiveImage: true };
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
        case 'help':
          return h('svg', p, h('circle', { cx: 12, cy: 12, r: 10 }), h('path', { d: 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3' }), h('line', { x1: 12, y1: 17, x2: 12.01, y2: 17 }));
        case 'wifi':
          return h('svg', p, h('path', { d: 'M5 12.55a11 11 0 0 1 14.08 0' }), h('path', { d: 'M1.42 9a16 16 0 0 1 21.16 0' }), h('path', { d: 'M8.53 16.11a6 6 0 0 1 6.95 0' }), h('line', { x1: 12, y1: 20, x2: 12.01, y2: 20 }));
        case 'rotate':
          return h('svg', p, h('path', { d: 'M21 12a9 9 0 1 1-3-6.7L21 8' }), h('polyline', { points: '21 3 21 8 16 8' }));
        case 'pause':
          return h('svg', p, h('rect', { x: 6, y: 4, width: 4, height: 16, rx: 1 }), h('rect', { x: 14, y: 4, width: 4, height: 16, rx: 1 }));
        case 'minus':
          return h('svg', p, h('line', { x1: 5, y1: 12, x2: 19, y2: 12 }));
        case 'power':
          return h('svg', p, h('path', { d: 'M18.36 6.64a9 9 0 1 1-12.73 0' }), h('line', { x1: 12, y1: 2, x2: 12, y2: 12 }));
        case 'switch':
          return h('svg', p, h('polyline', { points: '17 1 21 5 17 9' }), h('path', { d: 'M3 11V9a4 4 0 0 1 4-4h14' }), h('polyline', { points: '7 23 3 19 7 15' }), h('path', { d: 'M21 13v2a4 4 0 0 1-4 4H3' }));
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
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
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
.omf-top-left { justify-content: flex-start; overflow-x: auto; scrollbar-width: none; }
.omf-top-left::-webkit-scrollbar { display: none; }
.omf-top-center { justify-content: center; }
.omf-top-right { justify-content: flex-end; }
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
  position: relative;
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

/* Tablet Cast Stage (v11: Calm Single-Header + Equal-Priority Hub + Floating Controls + Filmstrip + Lightbox) */
.omf-cast-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--omf-dim);
  flex-shrink: 0;
}
.omf-cast-dot.live {
  background: var(--omf-green);
  box-shadow: 0 0 8px rgba(78, 209, 126, 0.55);
}
.omf-cast-dot.paused {
  background: var(--omf-amber);
}
.omf-cast-stage {
  flex: 1;
  min-height: 0;
  position: relative;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--omf-bg);
}
.omf-cast-hub-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.omf-free-cast-shell {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--omf-bg);
}
.omf-free-cast-shell .omf-cast-hub-scroll {
  max-width: 680px;
  width: 100%;
  margin: 0 auto;
  padding: 26px 20px 24px;
}
.omf-free-cast-intro {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--omf-surface);
  border: 1px solid var(--omf-border);
}
.omf-tab-live-dot {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--omf-green);
  pointer-events: none;
  box-shadow: 0 0 6px rgba(78, 209, 126, 0.55);
}
.omf-cast-sheet {
  position: absolute;
  inset: 0;
  z-index: 25;
  background: rgba(21, 21, 23, 0.94);
  backdrop-filter: blur(10px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
body:not([data-ds-dark-theme]) .omf-cast-sheet {
  background: rgba(247, 248, 250, 0.95);
}
.omf-cast-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
}
.omf-cast-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
  padding: 13px 13px 12px;
  border-radius: 12px;
  border: 1px solid var(--omf-border);
  background: var(--omf-surface);
  color: var(--omf-text);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.14s, background 0.14s, transform 0.12s;
}
.omf-cast-card:hover {
  border-color: var(--omf-border-strong);
  background: var(--omf-surface-2);
  transform: translateY(-1px);
}
.omf-cast-card-top {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.omf-cast-card-ic {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--omf-bg);
  border: 1px solid var(--omf-border);
  color: var(--omf-text);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.omf-cast-reconnect {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 12px;
  border-radius: 10px;
  border: 1px solid var(--omf-border-strong);
  background: var(--omf-surface);
}
.omf-cast-viewport {
  flex: 1;
  min-height: 180px;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  padding: 10px 10px 54px;
  background: var(--omf-bg);
  user-select: none;
}
.omf-cast-viewport.fit-width {
  overflow-y: auto;
  overflow-x: hidden;
  align-items: flex-start;
  justify-content: center;
  padding: 10px 10px 64px;
}
.omf-cast-viewport.can-pan { cursor: grab; }
.omf-cast-viewport.panning { cursor: grabbing; }
.omf-cast-viewport.drag-over::after {
  content: '松手即可直接载入图片用于 AI 判题';
  position: absolute;
  inset: 10px;
  z-index: 30;
  border-radius: 12px;
  border: 2px dashed var(--omf-brand);
  background: rgba(21, 21, 23, 0.84);
  color: #f4f4f6;
  font-size: 13px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.omf-cast-media {
  width: auto;
  height: auto;
  max-width: 100%;
  max-height: 100%;
  border-radius: 8px;
  object-fit: contain;
  display: block;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.28);
  transition: transform 0.08s ease-out;
  transform-origin: center center;
}
.omf-cast-viewport.fit-width .omf-cast-media {
  width: 100%;
  height: auto;
  max-height: none;
}
.omf-cast-floatbar {
  position: absolute;
  left: 50%;
  bottom: 10px;
  transform: translateX(-50%);
  z-index: 15;
  max-width: calc(100% - 16px);
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 4px 6px;
  border-radius: 11px;
  background: rgba(24, 24, 28, 0.82);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.36);
  color: #f4f4f6;
  overflow-x: auto;
  scrollbar-width: none;
  opacity: 0.92;
  transition: opacity 0.15s;
}
.omf-cast-floatbar::-webkit-scrollbar { display: none; }
.omf-cast-floatbar:hover { opacity: 1; }
body:not([data-ds-dark-theme]) .omf-cast-floatbar {
  background: rgba(255, 255, 255, 0.92);
  border-color: rgba(0, 0, 0, 0.12);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12);
  color: #18181b;
}
.omf-cf-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 7px;
  border-radius: 7px;
  border: none;
  background: transparent;
  color: inherit;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: background 0.12s, color 0.12s;
}
.omf-cf-btn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.12); }
body:not([data-ds-dark-theme]) .omf-cf-btn:hover:not(:disabled) { background: rgba(0, 0, 0, 0.06); }
.omf-cf-btn.active { background: var(--omf-brand-soft); color: var(--omf-brand); }
.omf-cf-btn.danger:hover:not(:disabled) { background: var(--omf-red-soft); color: var(--omf-red); }
.omf-cf-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.omf-cf-sep {
  width: 1px;
  height: 15px;
  background: rgba(255, 255, 255, 0.14);
  margin: 0 2px;
  flex-shrink: 0;
}
body:not([data-ds-dark-theme]) .omf-cf-sep { background: rgba(0, 0, 0, 0.12); }
.omf-cast-strip {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 7px 10px;
  border-top: 1px solid var(--omf-border);
  background: var(--omf-surface);
  overflow-x: auto;
}
.omf-strip-thumb {
  position: relative;
  width: 56px;
  height: 44px;
  border-radius: 7px;
  border: 1.5px solid var(--omf-border);
  background: var(--omf-bg);
  overflow: hidden;
  cursor: pointer;
  flex-shrink: 0;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--omf-muted);
  font-size: 11px;
  font-weight: 600;
  transition: border-color 0.12s, transform 0.12s;
}
.omf-strip-thumb:hover { border-color: var(--omf-border-strong); transform: translateY(-1px); }
.omf-strip-thumb.active { border-color: var(--omf-brand); box-shadow: 0 0 0 2px var(--omf-brand-soft); color: var(--omf-brand); }
.omf-strip-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.omf-strip-lbl {
  position: absolute;
  left: 3px;
  bottom: 2px;
  padding: 0 4px;
  border-radius: 4px;
  background: rgba(18, 18, 22, 0.8);
  color: #f4f4f6;
  font-size: 9.5px;
  font-family: var(--omf-mono);
  line-height: 14px;
}
.omf-strip-del {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  border: none;
  background: rgba(18, 18, 22, 0.82);
  color: #f4f4f6;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.12s, background 0.12s;
}
.omf-strip-thumb:hover .omf-strip-del { opacity: 1; }
.omf-strip-del:hover { background: var(--omf-red); }
.omf-cast-lightbox {
  position: fixed;
  inset: 0;
  z-index: 980;
  background: rgba(10, 10, 14, 0.86);
  backdrop-filter: blur(10px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
  gap: 12px;
}
.omf-cast-lightbox-media {
  max-width: 92vw;
  max-height: 84vh;
  width: auto;
  height: auto;
  object-fit: contain;
  border-radius: 10px;
  box-shadow: 0 18px 60px rgba(0, 0, 0, 0.65);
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
.omf-cast-split {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  overflow: hidden;
  background: var(--omf-bg);
}
.omf-cast-tabs {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 8px;
  background: var(--omf-bg);
  border: 1px solid var(--omf-border);
  gap: 2px;
}
.omf-cast-tab {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 9px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: var(--omf-muted);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s, color 0.12s;
}
.omf-cast-tab:hover { color: var(--omf-text); background: var(--omf-hover); }
.omf-cast-tab.active {
  background: var(--omf-surface-3);
  color: var(--omf-text);
  font-weight: 600;
}
.omf-cap-section-lbl {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--omf-muted);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 2px 2px 0;
}
.omf-cap-other-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 6px 8px;
  border-radius: 7px;
  border: 1px dashed var(--omf-border-strong);
  background: transparent;
  color: var(--omf-muted);
  font-size: 11.5px;
  cursor: pointer;
  transition: background 0.12s, color 0.12s;
}
.omf-cap-other-toggle:hover { background: var(--omf-hover); color: var(--omf-text); }

/* ===== Redesigned In-Page Right AI Tutor Sidebar (Native DeepSeek / Cursor / Claude Aesthetic) ===== */
.omf-ai-drawer {
  position: relative;
  width: var(--omf-ai-width, 368px);
  min-width: 300px;
  max-width: min(900px, calc(100% - 320px));
  background: var(--omf-bg);
  border-left: 1px solid var(--omf-border);
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex-shrink: 0;
  overflow: hidden;
}
.omf-ai-resizer {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 11px;
  z-index: 25;
  cursor: col-resize;
  touch-action: none;
  outline: none;
  display: flex;
  align-items: center;
  justify-content: center;
}
.omf-ai-resizer-grip {
  width: 3px;
  height: 44px;
  border-radius: 999px;
  background: var(--omf-border-strong);
  opacity: 0.5;
  transition: opacity 0.15s ease, background 0.15s ease, height 0.15s ease;
}
.omf-ai-resizer:hover .omf-ai-resizer-grip,
.omf-ai-resizer:focus-visible .omf-ai-resizer-grip,
.omf-ai-resizer.dragging .omf-ai-resizer-grip {
  opacity: 1;
  height: 64px;
  background: var(--omf-brand);
}
.omf-ai-resizer:focus-visible .omf-ai-resizer-grip {
  box-shadow: 0 0 0 3px var(--omf-hover);
}
body.omf-ai-resizing,
body.omf-ai-resizing * {
  cursor: col-resize !important;
  user-select: none !important;
  -webkit-user-select: none !important;
}
.omf-ai-head {
  height: 54px;
  padding: 0 10px 0 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
  border-bottom: 1px solid var(--omf-border);
  background: linear-gradient(180deg, var(--omf-surface) 0%, var(--omf-bg) 100%);
}
.omf-ai-head-id { display: flex; align-items: center; gap: 9px; min-width: 0; }
.omf-ai-mark {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #ffffff;
  background: linear-gradient(150deg, var(--omf-brand) 0%, #7c5cff 100%);
  box-shadow: 0 3px 10px rgba(86, 134, 254, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.26);
  flex-shrink: 0;
}
.omf-ai-mark.busy { animation: omf-ai-breathe 1.9s ease-in-out infinite; }
@keyframes omf-ai-breathe {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.07); box-shadow: 0 5px 18px rgba(86, 134, 254, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.3); }
}
.omf-ai-head-txt { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.omf-ai-title { font-size: 13px; font-weight: 650; letter-spacing: -0.01em; color: var(--omf-text); line-height: 1.25; }
.omf-ai-sub { display: flex; align-items: center; gap: 5px; font-size: 10.5px; color: var(--omf-dim); line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.omf-ai-status-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--omf-green);
  flex-shrink: 0;
}
.omf-ai-status-dot.busy {
  background: var(--omf-brand);
  box-shadow: 0 0 0 3px var(--omf-brand-soft);
  animation: omf-ai-pulse 1.4s ease-in-out infinite;
}
@keyframes omf-ai-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.32; } }
.omf-ai-actions {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  padding: 2px;
  border-radius: 9px;
  background: var(--omf-bg);
  border: 1px solid var(--omf-border);
  flex-shrink: 0;
}
.omf-ai-icon-btn {
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--omf-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.13s ease, color 0.13s ease;
}
.omf-ai-icon-btn:hover:not(:disabled) { background: var(--omf-hover); color: var(--omf-text); }
.omf-ai-icon-btn.active { background: var(--omf-brand-soft); color: var(--omf-brand); }
.omf-ai-icon-btn:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--omf-brand-soft); }
.omf-ai-msgs {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 16px 16px 10px;
  display: flex;
  flex-direction: column;
  gap: 22px;
  scrollbar-width: thin;
}
.omf-ai-msgs::-webkit-scrollbar { width: 8px; }
.omf-ai-msgs::-webkit-scrollbar-thumb {
  background: var(--omf-border-strong);
  border-radius: 99px;
  border: 2px solid transparent;
  background-clip: padding-box;
}
.omf-ai-msgs::-webkit-scrollbar-thumb:hover { background: var(--omf-dim); background-clip: padding-box; }

/* Editorial Empty State */
.omf-ai-empty {
  margin: auto 0;
  padding: 18px 2px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  animation: omf-ai-fade 0.26s ease;
}
@keyframes omf-ai-fade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.omf-ai-empty-mark {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: linear-gradient(150deg, var(--omf-brand) 0%, #7c5cff 100%);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 6px 20px rgba(86, 134, 254, 0.26), inset 0 1px 0 rgba(255, 255, 255, 0.26);
}
.omf-ai-empty-title { font-size: 15.5px; font-weight: 650; letter-spacing: -0.015em; color: var(--omf-text); line-height: 1.35; }
.omf-ai-empty-desc { font-size: 12.5px; color: var(--omf-muted); line-height: 1.62; }
.omf-ai-starters {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-top: 2px;
}
.omf-ai-starter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 11px 13px;
  border-radius: 11px;
  border: 1px solid var(--omf-border);
  background: var(--omf-surface);
  color: var(--omf-text);
  font-size: 12.5px;
  line-height: 1.45;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease;
}
.omf-ai-starter:hover:not(:disabled) {
  background: var(--omf-surface-2);
  border-color: var(--omf-border-strong);
  transform: translateY(-1px);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.14);
}
.omf-ai-starter:active:not(:disabled) { transform: none; box-shadow: none; }
.omf-ai-starter:disabled { opacity: 0.45; cursor: not-allowed; }
.omf-ai-starter-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--omf-dim); opacity: 0.75; flex-shrink: 0; }
.omf-ai-starter-dot.accent { background: var(--omf-brand); opacity: 1; box-shadow: 0 0 0 3px var(--omf-brand-soft); }
.omf-ai-starter-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
.omf-ai-starter-label { font-size: 12.5px; font-weight: 600; line-height: 1.4; color: var(--omf-text); }
.omf-ai-starter-desc { font-size: 11px; font-weight: 400; line-height: 1.45; color: var(--omf-dim); }
.omf-ai-starter-arrow { color: var(--omf-dim); transition: transform 0.15s ease, color 0.15s ease; flex-shrink: 0; }
.omf-ai-starter:hover .omf-ai-starter-arrow { color: var(--omf-brand); transform: translateX(3px); }

/* Refined Conversation Messages (Quiet AI Aesthetic) */
.omf-msg {
  display: flex;
  flex-direction: column;
  gap: 7px;
  max-width: 100%;
  animation: omf-ai-fade 0.22s ease;
}
.omf-msg.user { align-items: flex-end; }
.omf-msg-user-pill {
  padding: 9px 13px;
  border-radius: 15px 15px 5px 15px;
  background: linear-gradient(180deg, var(--omf-surface-2), var(--omf-surface));
  border: 1px solid var(--omf-border);
  color: var(--omf-text);
  font-size: 13px;
  line-height: 1.66;
  max-width: 92%;
  word-break: break-word;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.07);
}
.omf-msg-attach {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.omf-msg-thumb {
  max-width: 230px;
  max-height: 145px;
  border-radius: 10px;
  border: 1px solid var(--omf-border-strong);
  object-fit: cover;
  display: block;
}
.omf-msg-attach-cap {
  font-size: 10.5px;
  color: var(--omf-dim);
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.omf-msg.assistant {
  align-items: flex-start;
  padding-right: 2px;
}
.omf-ai-author {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--omf-muted);
}
.omf-ai-author-mark {
  width: 15px;
  height: 15px;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #ffffff;
  background: linear-gradient(150deg, var(--omf-brand), #7c5cff);
  flex-shrink: 0;
}
.omf-msg-prose {
  width: 100%;
  font-size: 13.5px;
  line-height: 1.76;
  color: var(--omf-text);
  word-break: break-word;
}
.omf-think {
  font-size: 12px;
  color: var(--omf-muted);
  background: var(--omf-surface);
  border: 1px solid var(--omf-border);
  border-radius: 9px;
  padding: 7px 11px;
  margin-bottom: 2px;
}
.omf-think summary { cursor: pointer; font-weight: 550; color: var(--omf-muted); list-style: none; display: flex; align-items: center; gap: 5px; }
.omf-think summary::-webkit-details-marker { display: none; }
.omf-think[open] summary { color: var(--omf-text); margin-bottom: 5px; }
.omf-tool-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: var(--omf-mono);
  font-size: 10.5px;
  color: var(--omf-brand);
  background: var(--omf-brand-soft);
  border: 1px solid rgba(86, 134, 254, 0.24);
  border-radius: 999px;
  padding: 2px 8px;
  margin: 0 5px 6px 0;
}
.omf-ai-notice {
  display: flex;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--omf-amber-soft);
  border: 1px solid rgba(247, 173, 49, 0.32);
  color: var(--omf-text);
  font-size: 12px;
  line-height: 1.6;
}

/* Refined Floating Composer Dock */
.omf-ai-dock {
  padding: 6px 12px 12px;
  background: linear-gradient(180deg, transparent 0%, var(--omf-bg) 34%);
  flex-shrink: 0;
}
.omf-composer {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 10px 11px 9px;
  border-radius: 15px;
  background: var(--omf-surface);
  border: 1px solid var(--omf-border-strong);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
  transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
}
.omf-composer:focus-within {
  border-color: rgba(86, 134, 254, 0.5);
  box-shadow: 0 0 0 3px var(--omf-brand-soft), 0 4px 16px rgba(0, 0, 0, 0.14);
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
  height: 23px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid var(--omf-border);
  background: var(--omf-surface-2);
  color: var(--omf-muted);
  font-size: 11px;
  cursor: pointer;
  overflow: hidden;
  transition: color 0.13s ease, background 0.13s ease, border-color 0.13s ease;
}
.omf-ctx-pill:hover { color: var(--omf-text); background: var(--omf-surface-3); border-color: var(--omf-border-strong); }
.omf-ctx-pill.off { background: transparent; border-style: dashed; color: var(--omf-dim); }
.omf-ctx-pill-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.omf-ai-ta {
  width: 100%;
  border: none;
  outline: none;
  background: transparent;
  color: var(--omf-text);
  font-family: inherit;
  font-size: 13.5px;
  line-height: 1.62;
  resize: none;
  min-height: 42px;
  max-height: 148px;
  padding: 1px 3px;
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
  height: 25px;
  padding: 0 8px;
  border-radius: 7px;
  border: none;
  background: transparent;
  color: var(--omf-muted);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: background 0.13s ease, color 0.13s ease;
}
.omf-qlink:hover:not(:disabled) { background: var(--omf-hover); color: var(--omf-text); }
.omf-qlink.accent { color: var(--omf-brand); }
.omf-qlink:disabled { opacity: 0.4; cursor: not-allowed; }
.omf-send-circle {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: none;
  background: linear-gradient(160deg, var(--omf-brand) 0%, #7c5cff 100%);
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  box-shadow: 0 2px 8px rgba(86, 134, 254, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.22);
  transition: opacity 0.13s ease, transform 0.13s ease, box-shadow 0.13s ease;
}
.omf-send-circle:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 4px 12px rgba(86, 134, 254, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.22); }
.omf-send-circle:active:not(:disabled) { transform: none; }
.omf-send-circle:disabled { opacity: 0.28; cursor: not-allowed; box-shadow: none; }
.omf-send-circle.stop { background: var(--omf-red-soft); color: var(--omf-red); border: 1px solid rgba(242, 90, 90, 0.35); box-shadow: none; }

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
  margin: 0 14px 10px;
  padding: 13px 14px;
  border-radius: 15px;
  background: var(--omf-surface);
  border: 1px solid rgba(247, 173, 49, 0.28);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.04);
  display: flex;
  flex-direction: column;
  gap: 9px;
  flex-shrink: 0;
  animation: omf-ai-fade 0.2s ease;
}
.omf-approval-head {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 600;
  color: var(--omf-amber);
}
.omf-approval-ico { width: 22px; height: 22px; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center; background: var(--omf-amber-soft); }
.omf-approval-reason {
  font-size: 12px;
  color: var(--omf-muted);
  line-height: 1.62;
  word-break: break-word;
}
.omf-approval-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 7px;
}
.omf-ai-drawer .omf-btn { border-radius: 9px; }
.omf-ai-drawer .omf-btn-cta { background: var(--omf-brand); border-color: var(--omf-brand); color: #ffffff; box-shadow: 0 2px 8px rgba(86, 134, 254, 0.24); }
.omf-ai-drawer .omf-btn-cta:hover:not(:disabled) { background: var(--omf-brand); opacity: 1; filter: brightness(1.06); }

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

/* Native DSH Main Chat Integration Styles (Tool Cards, Selection Actions, Hero Pill, Doc Toolbar — 100% --dsw-* native tokens) */
.omf-dsh-card {
  margin: 6px 0;
  padding: 12px 14px;
  border-radius: var(--dsw-radius-lg, 12px);
  border: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.09));
  background: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.03));
  color: var(--dsw-alias-label-primary, #f4f4f6);
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
  line-height: 1.5;
}
body:not([data-ds-dark-theme]) .omf-dsh-card {
  background: var(--dsw-static-neutral-bluish-50, #f7f8fa);
  border-color: var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.08));
}
.omf-dsh-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.omf-dsh-card-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-weight: 600;
  font-size: 13.5px;
  min-width: 0;
}
.omf-dsh-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
  background: rgba(86, 134, 254, 0.14);
  color: var(--dsw-static-deepseek-450, #5686fe);
  white-space: nowrap;
}
.omf-dsh-badge.ok { background: rgba(78, 209, 126, 0.14); color: var(--dsw-alias-state-success-primary, #4ed17e); }
.omf-dsh-badge.warn { background: rgba(247, 173, 49, 0.14); color: var(--dsw-alias-state-warn-primary, #f7ad31); }
.omf-dsh-badge.err { background: rgba(242, 90, 90, 0.14); color: var(--dsw-alias-state-error-primary, #f25a5a); }
.omf-dsh-card-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, #9ea3ad);
}
.omf-dsh-cta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 11px;
  border-radius: 8px;
  border: none;
  background: var(--dsw-alias-brand-primary, #f4f4f6);
  color: var(--dsw-alias-bg-base, #151517);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: opacity 0.12s, transform 0.12s;
}
.omf-dsh-cta:hover { opacity: 0.88; }
.omf-dsh-cta.subtle {
  background: var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.08));
  color: var(--dsw-alias-label-primary, #f4f4f6);
  border: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.1));
}
body:not([data-ds-dark-theme]) .omf-dsh-cta.subtle {
  background: #ffffff;
  color: #18181b;
  border-color: rgba(0, 0, 0, 0.12);
}
.omf-dsh-status-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 6px;
}
.omf-dsh-status-cell {
  padding: 7px 9px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-base, rgba(0, 0, 0, 0.14));
  border: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.06));
  display: flex;
  flex-direction: column;
  gap: 2px;
  cursor: pointer;
  text-align: left;
  color: inherit;
  transition: border-color 0.12s;
}
.omf-dsh-status-cell:hover { border-color: var(--dsw-static-deepseek-450, #5686fe); }
.omf-dsh-sel-group {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding-left: 4px;
  margin-left: 2px;
  border-left: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.12));
}
.omf-dsh-sel-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary, #f4f4f6);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s;
}
.omf-dsh-sel-btn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.1)); }
.omf-dsh-hero-wrap {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.omf-dsh-hero-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 9px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.09));
  background: transparent;
  color: var(--dsw-alias-label-secondary, #9ea3ad);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s, color 0.12s, border-color 0.12s;
}
.omf-dsh-hero-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.06));
  color: var(--dsw-alias-label-primary, #f4f4f6);
  border-color: var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.16));
}
.omf-dsh-doc-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.1));
  background: transparent;
  color: var(--dsw-alias-label-secondary, #9ea3ad);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s, color 0.12s;
}
.omf-dsh-doc-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.08));
  color: var(--dsw-alias-label-primary, #f4f4f6);
}
.omf-dsh-doc-btn:disabled { opacity: 0.5; cursor: default; }

/* In-Page AI Drawer: Refined History Switcher & Native AskUserQuestion Card */
.omf-hist-wrap { position: relative; }
.omf-hist-pop {
  position: absolute;
  top: calc(100% + 9px);
  right: -2px;
  width: 272px;
  max-height: 310px;
  overflow-y: auto;
  z-index: 60;
  padding: 8px;
  border-radius: 14px;
  background: var(--omf-surface);
  border: 1px solid var(--omf-border-strong);
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.04);
  display: flex;
  flex-direction: column;
  gap: 3px;
  animation: omf-ai-fade 0.16s ease;
}
.omf-hist-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 2px 4px 7px 8px; }
.omf-hist-title { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600; color: var(--omf-muted); letter-spacing: 0.02em; }
.omf-hist-count { font-size: 10px; font-weight: 600; color: var(--omf-dim); background: var(--omf-bg); border: 1px solid var(--omf-border); border-radius: 999px; padding: 0 6px; line-height: 16px; }
.omf-hist-new { display: inline-flex; align-items: center; gap: 3px; height: 24px; padding: 0 8px; border-radius: 7px; border: 1px solid var(--omf-border); background: var(--omf-bg); color: var(--omf-muted); font-size: 11px; font-weight: 500; cursor: pointer; transition: background 0.13s ease, color 0.13s ease, border-color 0.13s ease; }
.omf-hist-new:hover { background: var(--omf-surface-2); color: var(--omf-text); border-color: var(--omf-border-strong); }
.omf-hist-row {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 8px 8px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--omf-muted);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: background 0.13s ease, border-color 0.13s ease;
}
.omf-hist-row:hover { background: var(--omf-hover); color: var(--omf-text); }
.omf-hist-row.active { background: var(--omf-brand-soft); border-color: rgba(86, 134, 254, 0.18); color: var(--omf-text); }
.omf-hist-ico { width: 26px; height: 26px; border-radius: 8px; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; background: var(--omf-bg); border: 1px solid var(--omf-border); color: var(--omf-dim); }
.omf-hist-row.active .omf-hist-ico { color: var(--omf-brand); background: rgba(86, 134, 254, 0.12); border-color: rgba(86, 134, 254, 0.2); }
.omf-hist-txt { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 1px; }
.omf-hist-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; color: var(--omf-text); }
.omf-hist-row.active .omf-hist-name { font-weight: 600; }
.omf-hist-meta { font-size: 10px; color: var(--omf-dim); line-height: 1.35; }
.omf-hist-check { width: 18px; height: 18px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: var(--omf-brand); background: rgba(86, 134, 254, 0.14); flex-shrink: 0; }
.omf-uq-card {
  margin: 0 14px 10px;
  padding: 13px 14px;
  border-radius: 15px;
  background: var(--omf-surface);
  border: 1px solid rgba(86, 134, 254, 0.28);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.04);
  display: flex;
  flex-direction: column;
  gap: 11px;
  flex-shrink: 0;
  max-height: 280px;
  overflow-y: auto;
  animation: omf-ai-fade 0.2s ease;
}
.omf-uq-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.omf-uq-title { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; font-weight: 600; color: var(--omf-text); }
.omf-uq-title-ico { width: 22px; height: 22px; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center; color: var(--omf-brand); background: var(--omf-brand-soft); }
.omf-uq-skip { height: 24px; padding: 0 9px; border-radius: 7px; border: 1px solid transparent; background: transparent; color: var(--omf-muted); font-size: 11px; cursor: pointer; transition: background 0.13s ease, color 0.13s ease, border-color 0.13s ease; }
.omf-uq-skip:hover { color: var(--omf-text); background: var(--omf-hover); border-color: var(--omf-border); }
.omf-uq-item { display: flex; flex-direction: column; gap: 6px; }
.omf-uq-question { font-size: 12.5px; font-weight: 600; line-height: 1.5; color: var(--omf-text); }
.omf-uq-options { display: flex; flex-direction: column; gap: 6px; }
.omf-uq-opt {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  text-align: left;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid var(--omf-border);
  background: var(--omf-bg);
  color: var(--omf-text);
  font-size: 12px;
  cursor: pointer;
  transition: border-color 0.13s ease, background 0.13s ease;
}
.omf-uq-opt:hover { border-color: var(--omf-border-strong); background: var(--omf-surface-2); }
.omf-uq-opt.selected { border-color: var(--omf-brand); background: var(--omf-brand-soft); box-shadow: 0 0 0 1px rgba(86, 134, 254, 0.14); }
.omf-uq-opt-label { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-weight: 600; }
.omf-uq-opt-desc { font-size: 11px; color: var(--omf-dim); line-height: 1.5; }
.omf-uq-input { height: 32px; font-size: 11.5px; font-family: inherit; border-radius: 9px; background: var(--omf-bg); }
.omf-uq-foot { display: flex; justify-content: flex-end; gap: 6px; }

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

/* Native Window / Screen / Device Capture Picker (Priority #1 inside TabletCastWorkbench!) */
.omf-cap-picker {
  width: 100%;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: 10px;
  background: var(--omf-surface);
  border: 1px solid var(--omf-border-strong);
  overflow: hidden;
}
.omf-cap-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
}
.omf-cap-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow-y: auto;
  min-height: 0;
  padding-right: 2px;
}
.omf-cap-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 11px;
  border-radius: 9px;
  border: 1px solid var(--omf-border);
  background: var(--omf-bg);
  color: var(--omf-text);
  text-align: left;
  cursor: pointer;
  transition: background 0.12s, border-color 0.12s;
}
.omf-cap-item:hover:not(:disabled) {
  background: var(--omf-surface-2);
  border-color: var(--omf-border-strong);
}
.omf-cap-item.rec {
  border-color: rgba(86, 134, 254, 0.35);
  background: rgba(86, 134, 254, 0.06);
}
.omf-cap-item.rec:hover:not(:disabled) {
  border-color: var(--omf-brand);
  background: var(--omf-brand-soft);
}
.omf-cap-item.active {
  border-color: var(--omf-green);
  background: var(--omf-green-soft);
}
.omf-cap-icon {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--omf-surface);
  border: 1px solid var(--omf-border);
  color: var(--omf-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.omf-cap-item.rec .omf-cap-icon {
  color: var(--omf-brand);
  border-color: rgba(86, 134, 254, 0.3);
}
.omf-cap-item.active .omf-cap-icon {
  color: var(--omf-green);
  border-color: rgba(78, 209, 126, 0.35);
}
`;

    // ===== Assets Loader =====
    let katexReadyPromise = null;
    function ensureAssets() {
      if (typeof document === 'undefined') return Promise.resolve();
      ['dsh-oh-my-finals-styles', 'dsh-oh-my-finals-styles-v2', 'dsh-oh-my-finals-styles-v3', 'dsh-oh-my-finals-styles-v4', 'dsh-oh-my-finals-styles-v5', 'dsh-oh-my-finals-styles-v6', 'dsh-oh-my-finals-styles-v7', 'dsh-oh-my-finals-styles-v8', 'dsh-oh-my-finals-styles-v9', 'dsh-oh-my-finals-styles-v10'].forEach(id => {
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

    function formatSessionAge(updatedAt) {
      const ts = Number(updatedAt) || 0;
      if (!ts) return '';
      const diff = Math.max(0, Date.now() - ts);
      const mins = Math.floor(diff / 60000);
      if (mins < 1) return '刚刚';
      if (mins < 60) return mins + ' 分钟前';
      const hours = Math.floor(mins / 60);
      if (hours < 24) return hours + ' 小时前';
      const days = Math.floor(hours / 24);
      if (days < 30) return days + ' 天前';
      return '';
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

    // ===== Equal-Priority Calm Tablet Cast Workbench (USB / LAN / Window / Upload + Interactive Viewer + Filmstrip) =====
    const PINNED_CAST_APPS_KEY = 'dsh_omf_pinned_cast_apps_v1';
    const LAST_CAST_TARGET_KEY = 'dsh_omf_last_cast_target_v1';
    const EXPECTED_CAPTURE_ENGINE = 6;

    function loadPinnedCastApps() {
      try {
        const arr = JSON.parse(localStorage.getItem(PINNED_CAST_APPS_KEY) || '[]');
        return Array.isArray(arr) ? arr.filter(Boolean) : [];
      } catch { return []; }
    }

    function loadLastCastTarget() {
      try {
        const obj = JSON.parse(localStorage.getItem(LAST_CAST_TARGET_KEY) || 'null');
        return obj && obj.key ? obj : null;
      } catch { return null; }
    }

    function saveLastCastTarget(src) {
      if (!src || !src.key) return;
      try {
        localStorage.setItem(LAST_CAST_TARGET_KEY, JSON.stringify({
          key: src.key,
          kind: src.kind,
          transport: src.transport || null,
          serial: src.serial || null,
          owner: src.owner || null,
          label: src.label || '上次设备',
        }));
      } catch {}
    }

    function b64ToBytes(b64) {
      if (!b64) return null;
      try {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
      } catch { return null; }
    }

    function buildAvcC(sps, pps) {
      if (!sps || sps.length < 4 || !pps || !pps.length) return null;
      const out = new Uint8Array(11 + sps.length + pps.length);
      let o = 0;
      out[o++] = 0x01;
      out[o++] = sps[1];
      out[o++] = sps[2];
      out[o++] = sps[3];
      out[o++] = 0xff;
      out[o++] = 0xe1;
      out[o++] = (sps.length >> 8) & 0xff;
      out[o++] = sps.length & 0xff;
      out.set(sps, o); o += sps.length;
      out[o++] = 0x01;
      out[o++] = (pps.length >> 8) & 0xff;
      out[o++] = pps.length & 0xff;
      out.set(pps, o);
      return out;
    }

    function annexBToAvcc(bytes, stripParamSets) {
      const scs = [];
      for (let i = 0; i < bytes.length - 2; i++) {
        if (bytes[i] === 0 && bytes[i + 1] === 0) {
          if (bytes[i + 2] === 1) { scs.push([i, 3]); i += 2; }
          else if (i + 3 < bytes.length && bytes[i + 2] === 0 && bytes[i + 3] === 1) { scs.push([i, 4]); i += 3; }
        }
      }
      if (!scs.length) return null;
      const nals = [];
      let total = 0;
      for (let i = 0; i < scs.length; i++) {
        const start = scs[i][0] + scs[i][1];
        const end = i + 1 < scs.length ? scs[i + 1][0] : bytes.length;
        if (end <= start) continue;
        const nt = bytes[start] & 0x1f;
        if (stripParamSets && (nt === 7 || nt === 8)) continue;
        const slice = bytes.subarray(start, end);
        nals.push(slice);
        total += 4 + slice.length;
      }
      if (!total) return null;
      const out = new Uint8Array(total);
      const dv = new DataView(out.buffer);
      let off = 0;
      for (const n of nals) {
        dv.setUint32(off, n.length, false);
        off += 4;
        out.set(n, off);
        off += n.length;
      }
      return out;
    }

    function TabletCastWorkbench({ castStatus, questionId, questionType, platform, freeMode, liveCaptureRef, castLeftPct, onSetCastLeftPct, onStartLan, onStopLan, onUsbDirect, onSelectIp, onClearFrame, onPushLocalDataUrl, onGradeWithAi, onClose, showToast, grading }) {
      // Equal-priority chooser: null shows symmetric 2x2 hub; user picks freely!
      const [selectedWay, setSelectedWay] = useState(null); // null | 'usb' | 'lan' | 'window' | 'upload'
      const [switcherOpen, setSwitcherOpen] = useState(false);
      const [showHelp, setShowHelp] = useState(false);
      const [showQr, setShowQr] = useState(false);
      const [showLanIpBox, setShowLanIpBox] = useState(false);
      const [showOtherWindows, setShowOtherWindows] = useState(false);
      const [winQuery, setWinQuery] = useState('');
      const [pinnedApps, setPinnedApps] = useState(() => loadPinnedCastApps());
      const [lastTarget, setLastTarget] = useState(() => loadLastCastTarget());
      const [sources, setSources] = useState([]);
      const [binInfo, setBinInfo] = useState(null);
      const [backendStale, setBackendStale] = useState(false);
      const [sourcesLoading, setSourcesLoading] = useState(false);
      const [capBusy, setCapBusy] = useState(false);
      const [snapBusy, setSnapBusy] = useState(false);
      const [wirelessBusy, setWirelessBusy] = useState(false);
      const [wirelessAddr, setWirelessAddr] = useState('');
      const [showPairFields, setShowPairFields] = useState(false);
      const [pairAddr, setPairAddr] = useState('');
      const [pairCode, setPairCode] = useState('');
      const [h264Quality, setH264Quality] = useState('native'); // 'native' | 'hd' | 'smooth'
      const [naturalDim, setNaturalDim] = useState(null); // { w, h }
      const [nativeCap, setNativeCap] = useState(() => (castStatus && castStatus.nativeCapture) || { running: false, activeTarget: null, streamMode: 'image', streamId: 0, savedPageCount: 0, permissionRequired: false, lastError: null });
      const [h264HasFrame, setH264HasFrame] = useState(false);
      const [h264Status, setH264Status] = useState(null); // { state, message }
      const [h264Stats, setH264Stats] = useState({ fps: 0, mode: '硬件' });
      const [h264Fallback, setH264Fallback] = useState(false);
      const [h264ReconnectSeq, setH264ReconnectSeq] = useState(0);
      const [capNotice, setCapNotice] = useState(null); // { message, permissionRequired }
      const [usbBusy, setUsbBusy] = useState(false);
      const [usbHint, setUsbHint] = useState('');
      const [displayedSrc, setDisplayedSrc] = useState('');
      const [viewPage, setViewPage] = useState(0); // 0 = live latest, >=1 = specific page number

      // Interactive Viewer Controls: zoom, pan, fitMode, rotation, freeze, lightbox, drag-drop
      const [fitMode, setFitMode] = useState('contain'); // 'contain' | 'width'
      const [zoom, setZoom] = useState(1);
      const [pan, setPan] = useState({ x: 0, y: 0 });
      const [panning, setPanning] = useState(false);
      const [rotation, setRotation] = useState(0); // 0 | 90 | 180 | 270
      const [paused, setPaused] = useState(false);
      const [lightboxOpen, setLightboxOpen] = useState(false);
      const [dragOver, setDragOver] = useState(false);

      const fileInputRef = useRef(null);
      const videoCanvasRef = useRef(null);
      const lightboxCanvasRef = useRef(null);
      const panStartRef = useRef(null);
      const pausedRef = useRef(false);
      const imgBusyRef = useRef(false);
      const imgPendingUrlRef = useRef('');
      const blobUrlRef = useRef('');
      const pasteShortcut = platform === 'win32' ? 'Ctrl+V' : '⌘V';

      useEffect(() => { pausedRef.current = paused; }, [paused]);

      // Esc closes lightbox or overlay switcher cleanly
      useEffect(() => {
        if (!lightboxOpen && !switcherOpen && !showHelp) return;
        const onKey = (e) => {
          if (e.key === 'Escape') {
            if (lightboxOpen) setLightboxOpen(false);
            else if (showHelp) setShowHelp(false);
            else if (switcherOpen) setSwitcherOpen(false);
          }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [lightboxOpen, switcherOpen, showHelp]);

      const rememberPinnedApp = (owner) => {
        const clean = String(owner || '').trim();
        if (!clean) return;
        setPinnedApps(prev => {
          if (prev.some(x => x.toLowerCase() === clean.toLowerCase())) return prev;
          const next = [clean, ...prev].slice(0, 8);
          try { localStorage.setItem(PINNED_CAST_APPS_KEY, JSON.stringify(next)); } catch {}
          return next;
        });
      };

      useEffect(() => {
        if (castStatus && castStatus.nativeCapture) {
          setNativeCap(castStatus.nativeCapture);
        }
      }, [castStatus && castStatus.nativeCapture]);

      const loadSources = useCallback(async (overridePinned, silent = false) => {
        if (!silent) setSourcesLoading(true);
        try {
          const apps = overridePinned || pinnedApps;
          const qs = apps && apps.length ? ('?pinnedApps=' + encodeURIComponent(apps.join(','))) : '';
          const r = await fetch(API_BASE + '/capture/sources' + qs, { cache: 'no-store' });
          const d = await r.json();
          if (r.ok && d && Array.isArray(d.sources)) {
            setSources(d.sources);
            setBackendStale(!d.engineVersion || Number(d.engineVersion) < EXPECTED_CAPTURE_ENGINE);
            if (d.binInfo) setBinInfo(d.binInfo);
            if (d.status) setNativeCap(d.status);
          }
        } catch {}
        finally { if (!silent) setSourcesLoading(false); }
      }, [pinnedApps]);

      // Initial scan on open (re-attaches seamlessly if a stream is already active in background!)
      useEffect(() => {
        loadSources(null, false);
      }, [loadSources]);

      const frameMeta = castStatus && castStatus.frame;
      const isLanRunning = !!(castStatus && castStatus.running);
      const isNativeRunning = Boolean(nativeCap && nativeCap.running);
      const hasContent = isNativeRunning || !!frameMeta;
      const savedSnapCnt = (nativeCap && nativeCap.savedPageCount) || 0;

      // Plug-and-play auto-discovery every 2.6s ONLY while choosing/switching sources (zero overhead during live view!)
      useEffect(() => {
        if (hasContent && !switcherOpen) return;
        const iv = setInterval(() => { loadSources(null, true); }, 2600);
        return () => clearInterval(iv);
      }, [hasContent, switcherOpen, loadSources]);

      // NOTE: Intentionally do NOT call /capture/stop on unmount so collapsing/switching tabs keeps your tablet live!
      useEffect(() => () => {
        if (blobUrlRef.current) { try { URL.revokeObjectURL(blobUrlRef.current); } catch {} blobUrlRef.current = ''; }
      }, []);

      // Hardware WebCodecs H.264 Live Video Player (AVCC + auto software recovery + auto reconnect + pause freeze)
      const isH264StreamMode = Boolean(
        nativeCap && nativeCap.running && nativeCap.streamMode === 'h264' && !h264Fallback && typeof VideoDecoder !== 'undefined'
      );
      const h264StreamId = (nativeCap && nativeCap.streamId) || 0;

      useEffect(() => {
        if (!isH264StreamMode || !h264StreamId) {
          setH264HasFrame(false);
          setH264Status(null);
          setH264Stats({ fps: 0, mode: '硬件' });
          return;
        }
        let aborted = false;
        let retryTimer = null;
        const ctrl = new AbortController();
        let decoder = null;
        let configured = false;
        let useAvcc = false;
        let waitingForKey = true;
        let accelMode = 'prefer-hardware';
        let lastCfg = { codec: 'avc1.640028', sps: null, pps: null };
        let lastKeyRaw = null;
        let framesIn = 0;
        let framesOut = 0;
        let fpsFrames = 0;
        let lastDimKey = '';
        let stallTimer = null;

        const fpsTimer = setInterval(() => {
          if (!aborted) {
            setH264Stats({ fps: fpsFrames, mode: accelMode === 'prefer-software' ? '软解' : '硬件' });
            fpsFrames = 0;
          }
        }, 1000);

        const resetDecoder = () => {
          if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
          if (decoder) { try { decoder.close(); } catch {} decoder = null; }
          configured = false;
          waitingForKey = true;
        };

        const submitChunk = (rawAnnexB, isKey, tsMs) => {
          if (!decoder || !configured || decoder.state !== 'configured') return;
          if (isKey) {
            lastKeyRaw = { data: rawAnnexB, tsMs };
            waitingForKey = false;
          }
          if (waitingForKey) return;
          const payload = useAvcc ? annexBToAvcc(rawAnnexB, true) : rawAnnexB;
          if (!payload || !payload.byteLength) return;
          try {
            framesIn += 1;
            decoder.decode(new EncodedVideoChunk({
              type: isKey ? 'key' : 'delta',
              timestamp: tsMs * 1000,
              data: payload,
            }));
            if (framesOut === 0 && accelMode === 'prefer-hardware' && !stallTimer) {
              stallTimer = setTimeout(() => {
                stallTimer = null;
                if (!aborted && framesIn > 0 && framesOut === 0 && accelMode === 'prefer-hardware') {
                  accelMode = 'prefer-software';
                  ensureDecoder(lastCfg, true);
                }
              }, 550);
            }
          } catch {
            if (accelMode === 'prefer-hardware') {
              accelMode = 'prefer-software';
              ensureDecoder(lastCfg, true);
            } else {
              resetDecoder();
            }
          }
        };

        const ensureDecoder = async (cfgObj, replayKey = false) => {
          if (cfgObj) {
            lastCfg = {
              codec: cfgObj.codec || lastCfg.codec || 'avc1.640028',
              sps: cfgObj.sps || lastCfg.sps,
              pps: cfgObj.pps || lastCfg.pps,
            };
          }
          const avcC = buildAvcC(lastCfg.sps, lastCfg.pps);
          const candidates = [lastCfg.codec, 'avc1.640028', 'avc1.4d4028', 'avc1.42c028'].filter(Boolean);
          let chosenConfig = null;
          let chosenAvcc = false;

          for (const c of candidates) {
            if (avcC) {
              const tryAvcc = { codec: c, description: avcC, hardwareAcceleration: accelMode, optimizeForLatency: true };
              try {
                const sup = await VideoDecoder.isConfigSupported(tryAvcc);
                if (sup && sup.supported) { chosenConfig = tryAvcc; chosenAvcc = true; break; }
              } catch {}
            }
            const tryAnnex = { codec: c, avc: { format: 'annexb' }, hardwareAcceleration: accelMode, optimizeForLatency: true };
            try {
              const sup = await VideoDecoder.isConfigSupported(tryAnnex);
              if (sup && sup.supported) { chosenConfig = tryAnnex; chosenAvcc = false; break; }
            } catch {}
          }
          if (!chosenConfig) {
            chosenConfig = avcC
              ? { codec: lastCfg.codec || 'avc1.640028', description: avcC, hardwareAcceleration: 'prefer-software', optimizeForLatency: true }
              : { codec: lastCfg.codec || 'avc1.42c028', avc: { format: 'annexb' }, hardwareAcceleration: 'prefer-software', optimizeForLatency: true };
            chosenAvcc = Boolean(avcC);
            accelMode = 'prefer-software';
          }

          resetDecoder();
          useAvcc = chosenAvcc;
          decoder = new VideoDecoder({
            output: (vf) => {
              try {
                framesOut += 1;
                fpsFrames += 1;
                if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
                if (pausedRef.current) return;
                const canvas = videoCanvasRef.current;
                if (canvas) {
                  const w = vf.displayWidth || vf.codedWidth || 0;
                  const h = vf.displayHeight || vf.codedHeight || 0;
                  if (w && h) {
                    if (canvas.width !== w || canvas.height !== h) {
                      canvas.width = w;
                      canvas.height = h;
                    }
                    const ctx = canvas.getContext('2d');
                    if (ctx) ctx.drawImage(vf, 0, 0, w, h);
                    const dk = w + 'x' + h;
                    if (dk !== lastDimKey) {
                      lastDimKey = dk;
                      setNaturalDim({ w, h });
                    }
                    setH264HasFrame(true);
                  }
                }
              } finally {
                try { vf.close(); } catch {}
              }
            },
            error: () => {
              if (!aborted && accelMode === 'prefer-hardware') {
                accelMode = 'prefer-software';
                ensureDecoder(lastCfg, true);
              } else {
                resetDecoder();
              }
            },
          });
          decoder.configure(chosenConfig);
          configured = true;
          waitingForKey = true;
          if (replayKey && lastKeyRaw) {
            submitChunk(lastKeyRaw.data, true, lastKeyRaw.tsMs);
          }
        };

        (async () => {
          try {
            const resp = await fetch(API_BASE + '/capture/adb-video?sid=' + h264StreamId + '&r=' + h264ReconnectSeq, {
              signal: ctrl.signal,
              cache: 'no-store',
            });
            if (!resp.ok || !resp.body) return;
            const reader = resp.body.getReader();
            let acc = new Uint8Array(0);
            const td = new TextDecoder();

            while (!aborted) {
              const { done, value } = await reader.read();
              if (done || aborted) break;
              if (!value || !value.byteLength) continue;
              const merged = new Uint8Array(acc.byteLength + value.byteLength);
              merged.set(acc, 0);
              merged.set(value, acc.byteLength);
              acc = merged;

              let off = 0;
              while (off < acc.byteLength) {
                const pktType = acc[off];
                if (pktType === 0) { off += 1; continue; }
                const hdrLen = (pktType === 2 || pktType === 3) ? 9 : 5;
                if (acc.byteLength - off < hdrLen) break;
                const dv = new DataView(acc.buffer, acc.byteOffset + off, hdrLen);
                const payloadLen = dv.getUint32(1, false);
                if (acc.byteLength - off < hdrLen + payloadLen) break;

                if (pktType === 1) {
                  try {
                    const cfg = JSON.parse(td.decode(acc.subarray(off + 5, off + 5 + payloadLen)));
                    await ensureDecoder({
                      codec: cfg && cfg.codec,
                      sps: b64ToBytes(cfg && cfg.spsBase64),
                      pps: b64ToBytes(cfg && cfg.ppsBase64),
                    }, false);
                  } catch {}
                } else if (pktType === 4) {
                  try {
                    const st = JSON.parse(td.decode(acc.subarray(off + 5, off + 5 + payloadLen)));
                    if (st && st.state === 'fallback') {
                      setH264Fallback(true);
                      ctrl.abort();
                      return;
                    }
                    setH264Status(st);
                  } catch {}
                } else if (pktType === 2 || pktType === 3) {
                  const tsMs = dv.getUint32(5, false);
                  const isKey = pktType === 2;
                  const chunkData = acc.slice(off + 9, off + 9 + payloadLen);
                  if (!configured && isKey) {
                    await ensureDecoder(lastCfg, false);
                  }
                  submitChunk(chunkData, isKey, tsMs);
                }
                off += hdrLen + payloadLen;
              }
              if (off > 0) acc = acc.slice(off);
            }
            // Auto-reconnect on unexpected drop while stream is still live
            if (!aborted) {
              retryTimer = setTimeout(() => { if (!aborted) setH264ReconnectSeq(n => n + 1); }, 650);
            }
          } catch {
            if (!aborted) {
              retryTimer = setTimeout(() => { if (!aborted) setH264ReconnectSeq(n => n + 1); }, 900);
            }
          }
        })();

        return () => {
          aborted = true;
          clearInterval(fpsTimer);
          if (retryTimer) clearTimeout(retryTimer);
          try { ctrl.abort(); } catch {}
          resetDecoder();
        };
      }, [isH264StreamMode, h264StreamId, h264ReconnectSeq]);

      // Mirror live H.264 canvas smoothly into fullscreen Lightbox canvas while open!
      useEffect(() => {
        if (!lightboxOpen || !isH264StreamMode || !h264HasFrame || viewPage > 0) return;
        let raf = 0;
        const copyLoop = () => {
          const srcC = videoCanvasRef.current;
          const dstC = lightboxCanvasRef.current;
          if (srcC && dstC && srcC.width && srcC.height) {
            if (dstC.width !== srcC.width || dstC.height !== srcC.height) {
              dstC.width = srcC.width;
              dstC.height = srcC.height;
            }
            const ctx = dstC.getContext('2d');
            if (ctx) ctx.drawImage(srcC, 0, 0);
          }
          raf = requestAnimationFrame(copyLoop);
        };
        raf = requestAnimationFrame(copyLoop);
        return () => cancelAnimationFrame(raf);
      }, [lightboxOpen, isH264StreamMode, h264HasFrame, viewPage]);

      // Non-preemptive single-flight Blob image pump (Window Capture / Scratchpad / Saved Pages)
      const latestFrameId = castStatus && castStatus.frame ? castStatus.frame.id : 0;
      const totalPages = Math.max(savedSnapCnt, (castStatus && castStatus.frame && castStatus.frame.pageCount) || 1);
      useEffect(() => { if (!savedSnapCnt) setViewPage(0); }, [latestFrameId, savedSnapCnt]);

      const pumpImageUrl = useCallback(async (url) => {
        if (!url) return;
        if (imgBusyRef.current) {
          imgPendingUrlRef.current = url;
          return;
        }
        imgBusyRef.current = true;
        let targetUrl = url;
        try {
          while (targetUrl) {
            imgPendingUrlRef.current = '';
            try {
              const r = await fetch(targetUrl, { cache: 'default' });
              if (r.ok && r.status !== 204) {
                const blob = await r.blob();
                const objUrl = URL.createObjectURL(blob);
                const pre = new Image();
                await new Promise((res) => { pre.onload = res; pre.onerror = res; pre.src = objUrl; });
                const oldUrl = blobUrlRef.current;
                blobUrlRef.current = objUrl;
                setDisplayedSrc(objUrl);
                if (pre.naturalWidth && pre.naturalHeight) {
                  setNaturalDim({ w: pre.naturalWidth, h: pre.naturalHeight });
                }
                if (oldUrl && oldUrl !== objUrl) {
                  setTimeout(() => { try { URL.revokeObjectURL(oldUrl); } catch {} }, 1500);
                }
              }
            } catch {}
            targetUrl = imgPendingUrlRef.current;
          }
        } finally {
          imgBusyRef.current = false;
        }
      }, []);

      useEffect(() => {
        if (!latestFrameId) {
          imgPendingUrlRef.current = '';
          setDisplayedSrc('');
          if (!isH264StreamMode) setNaturalDim(null);
          return;
        }
        if (paused && viewPage === 0) return;
        if (isH264StreamMode && h264HasFrame && viewPage === 0) return;
        const nextUrl = API_BASE + '/cast/frame?v=' + latestFrameId + (viewPage > 0 ? ('&page=' + viewPage) : '');
        pumpImageUrl(nextUrl);
      }, [latestFrameId, viewPage, isH264StreamMode, h264HasFrame, paused, pumpImageUrl]);

      const prevFrameIdRef = useRef(0);
      useEffect(() => {
        if (latestFrameId > 0 && prevFrameIdRef.current === 0) {
          setShowQr(false);
          setSwitcherOpen(false);
        }
        prevFrameIdRef.current = latestFrameId;
      }, [latestFrameId]);

      const resetViewTransform = () => {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      };

      const startNativeCapture = async (src, overrideQuality) => {
        if (!src || capBusy) return;
        const chosenQ = overrideQuality || h264Quality || 'native';
        if (overrideQuality) setH264Quality(overrideQuality);
        setCapBusy(true);
        setCapNotice(null);
        setUsbHint('');
        setH264Fallback(false);
        setH264HasFrame(false);
        setH264Status(null);
        setPaused(false);
        setViewPage(0);
        if (!overrideQuality) {
          setRotation(0);
          resetViewTransform();
        }
        if (src.kind === 'window' && src.category === 'other' && src.owner) {
          rememberPinnedApp(src.owner);
        }
        try {
          const r = await fetch(API_BASE + '/capture/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              target: src,
              questionId: questionId || null,
              preferImageOnly: typeof VideoDecoder === 'undefined',
              quality: chosenQ,
            }),
          });
          const d = await r.json();
          if (d && d.status) setNativeCap(d.status);
          if (!r.ok || !d.ok) {
            setCapNotice({
              message: (d && d.error) || '连接失败，请重试或换一种方式',
              permissionRequired: Boolean(d && d.permissionRequired),
            });
            return;
          }
          saveLastCastTarget(src);
          setLastTarget(loadLastCastTarget());
          setSwitcherOpen(false);
          setShowQr(false);
          if (!overrideQuality) showToast('已连接：' + (src.label || '平板画面'));
        } catch (err) {
          setCapNotice({ message: '启动连接失败：' + (err.message || err), permissionRequired: false });
        } finally {
          setCapBusy(false);
        }
      };

      const disconnectAll = async () => {
        try {
          if (isNativeRunning) {
            const r = await fetch(API_BASE + '/capture/stop', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ clearPages: false }),
            });
            const d = await r.json();
            if (d && d.status) setNativeCap(d.status);
          }
          if (isLanRunning && onStopLan) await onStopLan();
          await onClearFrame();
          setH264HasFrame(false);
          setH264Status(null);
          setPaused(false);
          setViewPage(0);
          setSwitcherOpen(false);
          setSelectedWay(null);
          resetViewTransform();
          showToast('已断开投屏连接');
        } catch {}
      };

      const triggerWirelessAdb = async (payload) => {
        if (wirelessBusy) return;
        setWirelessBusy(true);
        setCapNotice(null);
        try {
          const r = await fetch(API_BASE + '/capture/adb-wireless', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload || {}),
          });
          const d = await r.json();
          if (!r.ok || !d.ok) {
            setCapNotice({ message: (d && d.error) || '无线连接失败', permissionRequired: false });
            return;
          }
          if (Array.isArray(d.sources)) setSources(d.sources);
          else await loadSources(null, true);
          setSelectedWay('lan');
          setWirelessAddr('');
          setPairAddr('');
          setPairCode('');
          setShowLanIpBox(false);
          showToast(d.message || '无线连接成功');
          const newlyAdded = (d.sources || []).find(s => s.kind === 'adb' && s.serial === d.wirelessSerial);
          if (newlyAdded) startNativeCapture(newlyAdded);
        } catch (err) {
          setCapNotice({ message: '无线连接异常：' + (err.message || err), permissionRequired: false });
        } finally {
          setWirelessBusy(false);
        }
      };

      // Grab instant crisp PNG from live native/HD H.264 canvas (~35ms instead of 2.5s screencap!)
      const getFastLiveCanvasDataUrl = () => {
        if (!isH264StreamMode || !h264HasFrame || !videoCanvasRef.current) return null;
        const q = (nativeCap && nativeCap.h264Quality) || h264Quality;
        if (q === 'smooth') return null; // smooth mode is lower res -> prefer native lossless screencap
        try {
          if (videoCanvasRef.current.width >= 600) {
            return videoCanvasRef.current.toDataURL('image/png');
          }
        } catch {}
        return null;
      };

      // Expose fresh snapshot preparation to parent (used by Free Tablet mode AI chat & quick chips!)
      const prepareLiveSnapshotForAi = async () => {
        if (nativeCap && nativeCap.running) {
          const fastDataUrl = getFastLiveCanvasDataUrl();
          try {
            const r = await fetch(API_BASE + '/capture/grade-snap', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ questionId: questionId || (freeMode ? 'FREE' : null), dataUrl: fastDataUrl }),
            });
            const d = await r.json();
            if (d && d.status) setNativeCap(d.status);
            if (!r.ok || !d.ok) {
              if (h264HasFrame && videoCanvasRef.current) {
                return { ready: true, overrideDataUrl: videoCanvasRef.current.toDataURL('image/png') };
              }
              return { ready: false, error: (d && d.error) || '获取画面失败' };
            }
            return { ready: true, overrideDataUrl: null };
          } catch (err) {
            if (h264HasFrame && videoCanvasRef.current) {
              return { ready: true, overrideDataUrl: videoCanvasRef.current.toDataURL('image/png') };
            }
            return { ready: false, error: '获取画面失败：' + (err.message || err) };
          }
        }
        if (castStatus && castStatus.frame) {
          return { ready: true, overrideDataUrl: null };
        }
        return { ready: false, error: null };
      };

      if (liveCaptureRef) {
        liveCaptureRef.current = {
          hasContent,
          prepareSnapshot: prepareLiveSnapshotForAi,
        };
      }
      useEffect(() => () => {
        if (liveCaptureRef) liveCaptureRef.current = null;
      }, [liveCaptureRef]);

      const saveCurrentPageSnapshot = async () => {
        if (snapBusy) return;
        setSnapBusy(true);
        try {
          const fastDataUrl = getFastLiveCanvasDataUrl();
          const r = await fetch(API_BASE + '/capture/snapshot', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ questionId: questionId || null, dataUrl: fastDataUrl }),
          });
          const d = await r.json();
          if (d && d.status) setNativeCap(d.status);
          if (!r.ok || !d.ok) throw new Error((d && d.error) || '保存失败');
          showToast('已保存第 ' + d.savedPageCount + ' 页');
        } catch (err) {
          showToast('存页失败：' + (err.message || err));
        } finally {
          setSnapBusy(false);
        }
      };

      const deleteSavedPage = async (pageNum, e) => {
        if (e) e.stopPropagation();
        try {
          const r = await fetch(API_BASE + '/capture/snapshots/' + pageNum, { method: 'DELETE' });
          const d = await r.json();
          if (d && d.status) setNativeCap(d.status);
          if (viewPage === pageNum || viewPage > (d.savedPageCount || 0)) setViewPage(0);
          showToast('已移除第 ' + pageNum + ' 页');
        } catch {}
      };

      const openMacPermission = async () => {
        await fetch(API_BASE + '/capture/open-permission', { method: 'POST' }).catch(() => {});
        showToast('已打开系统设置，勾选 DeepSeek Harness 并重启即可捕获窗口');
      };

      const handleGradeClick = async () => {
        const snap = await prepareLiveSnapshotForAi();
        if (!snap.ready) {
          showToast(snap.error || '请先选择一种投屏方式或粘贴图片');
          return;
        }
        await onGradeWithAi(snap.overrideDataUrl || null);
      };

      const handleFileUpload = (file) => {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async () => {
          if (typeof reader.result === 'string') {
            await onPushLocalDataUrl(reader.result, 'local-upload');
            setShowQr(false);
            setSwitcherOpen(false);
            setPaused(false);
            resetViewTransform();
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

      const handleDrop = (e) => {
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f && f.type && f.type.startsWith('image/')) {
          e.preventDefault();
          e.stopPropagation();
          setDragOver(false);
          handleFileUpload(f);
        } else {
          setDragOver(false);
        }
      };

      // Interactive Zoom & Pan Handlers
      const adjustZoom = (next) => {
        const clamped = Math.round(Math.max(1, Math.min(3.2, next)) * 100) / 100;
        setZoom(clamped);
        if (clamped <= 1.01) setPan({ x: 0, y: 0 });
        else setFitMode('contain');
      };

      const onViewportWheel = (e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.2 : -0.2;
          adjustZoom(zoom + delta);
        }
      };

      const onViewportMouseDown = (e) => {
        if (zoom <= 1.01 || e.button !== 0) return;
        if (e.target && e.target.closest && e.target.closest('.omf-cast-floatbar')) return;
        e.preventDefault();
        setPanning(true);
        panStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
        const onMove = (me) => {
          if (!panStartRef.current) return;
          setPan({ x: me.clientX - panStartRef.current.x, y: me.clientY - panStartRef.current.y });
        };
        const onUp = () => {
          setPanning(false);
          panStartRef.current = null;
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      };

      // Partition sources neutrally with ZERO forced priority
      const usbDevices = sources.filter(s => s.kind === 'adb' && s.transport === 'usb');
      const lanAdbDevices = sources.filter(s => s.kind === 'adb' && s.transport === 'lan');
      const castWindows = sources.filter(s => s.category === 'projection' || s.category === 'display-ext');
      const otherWindowsAll = sources.filter(s => s.category === 'other');
      const filteredOtherWindows = winQuery.trim()
        ? otherWindowsAll.filter(s => (s.label + ' ' + (s.owner || '')).toLowerCase().includes(winQuery.trim().toLowerCase()))
        : otherWindowsAll;
      const lastTargetMatched = lastTarget ? sources.find(s => s.key === lastTarget.key) : null;
      const isCastWide = typeof castLeftPct === 'number' && castLeftPct <= 40;

      const activeSourceTitle = isNativeRunning
        ? ((nativeCap.activeTarget && nativeCap.activeTarget.label) || '已连接平板')
        : (frameMeta
            ? ({ 'tablet-canvas': '平板手写纸', 'tablet-upload': '平板拍照/截屏', 'local-upload': '本地图片', 'window-capture': '电脑窗口', 'adb-direct': '平板镜像' }[frameMeta.source] || '已同步画面')
            : (isLanRunning ? '扫码手写纸就绪' : '平板投屏'));

      const renderSourceRow = (src) => {
        const isActive = isNativeRunning && nativeCap.activeTarget && nativeCap.activeTarget.key === src.key;
        const iconNm = src.kind === 'adb' ? (src.transport === 'lan' ? 'wifi' : 'usb') : 'monitor';
        return h('button', {
          key: src.key,
          className: 'omf-cap-item' + (isActive ? ' active' : ''),
          disabled: capBusy,
          onClick: () => startNativeCapture(src),
        },
          h('span', { className: 'omf-cap-icon' }, h(Icon, { name: iconNm, size: 15 })),
          h('div', { style: { flex: 1, minWidth: 0 } },
            h('div', { style: { fontSize: 12.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, src.label),
            h('div', { style: { fontSize: 11, color: 'var(--omf-dim)', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, src.subLabel || '')
          ),
          h('span', { className: 'omf-chip ' + (isActive ? 'ac' : '') }, isActive ? '连接中' : (src.badge || '选择'))
        );
      };

      // Shared Equal-Priority Connection Selector Content (used both in idle state and overlay switcher sheet!)
      const renderWayChooser = (isOverlay) => {
        const ways = [
          { key: 'usb', icon: 'usb', title: 'USB 数据线', desc: '插线连平板，镜像屏幕或开手写纸', count: usbDevices.length ? (usbDevices.length + ' 台就绪') : '' },
          { key: 'lan', icon: 'wifi', title: '局域网无线', desc: '同 Wi-Fi 无线镜像或扫码手写纸', count: lanAdbDevices.length ? (lanAdbDevices.length + ' 台就绪') : (isLanRunning ? '扫码已开' : '') },
          { key: 'window', icon: 'monitor', title: '电脑窗口', desc: '捕获随航、AirPlay、投屏软件或外接屏', count: castWindows.length ? (castWindows.length + ' 个窗口') : '' },
          { key: 'upload', icon: 'image', title: '传图 / 粘贴', desc: '拖入图片、选文件或按 ' + pasteShortcut + ' 贴图', count: '' },
        ];

        return h('div', { className: 'omf-cast-hub-scroll' },
          !isOverlay && freeMode ? h('div', { className: 'omf-free-cast-intro' },
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
              h('div', { style: { fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 7 } },
                h(Icon, { name: 'tablet', size: 15 }),
                h('span', null, '无题模式')
              ),
              h('div', { style: { fontSize: 12, color: 'var(--omf-muted)', lineHeight: 1.55 } },
                '无需在电脑端加载题干。把平板上的 PDF 习题、GoodNotes 笔记、作业纸或内置手写纸投过来后，右侧 AI 助教可直接读图批改、讲透思路、转 LaTeX 笔记或自动收入当前科目错题库。'
              )
            )
          ) : null,
          isOverlay ? h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
            h('strong', { style: { fontSize: 13 } }, '切换投屏方式'),
            h('div', { style: { display: 'flex', gap: 4 } },
              hasContent ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-red', onClick: disconnectAll }, h(Icon, { name: 'power', size: 12 }), '断开当前') : null,
              h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: () => setSwitcherOpen(false), style: { width: 26, padding: 0 } }, h(Icon, { name: 'close', size: 13 }))
            )
          ) : null,

          backendStale ? h('div', { className: 'omf-ai-notice', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 } },
            h('span', null, platform === 'win32'
              ? '检测到后台插件尚未更新，请彻底退出并重新打开 DeepSeek Harness 以启用新版投屏。'
              : '检测到后台插件尚未更新（仅刷新页面不会重载后台），请按 ⌘Q 完全退出并重新打开 DeepSeek Harness。'
            ),
            h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: () => setBackendStale(false), style: { padding: '0 4px', height: 20 } }, h(Icon, { name: 'close', size: 11 }))
          ) : null,

          capNotice ? h('div', { className: 'omf-ai-notice', style: { display: 'flex', flexDirection: 'column', gap: 8 } },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 } },
              h('span', null, capNotice.message),
              h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: () => setCapNotice(null), style: { padding: '0 4px', height: 20 } }, h(Icon, { name: 'close', size: 11 }))
            ),
            capNotice.permissionRequired && platform === 'darwin' ? h('div', { style: { display: 'flex', gap: 6 } },
              h('button', { className: 'omf-btn omf-btn-sm', onClick: openMacPermission }, '打开 macOS 录屏权限设置')
            ) : null
          ) : null,

          usbHint ? h('div', { className: 'omf-ai-notice', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 } },
            h('span', null, usbHint),
            h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: () => setUsbHint(''), style: { padding: '0 4px', height: 20 } }, h(Icon, { name: 'close', size: 11 }))
          ) : null,

          // Optional 1-click reconnect bar ONLY for user's own previous selection (never forced!)
          !hasContent && lastTargetMatched ? h('div', { className: 'omf-cast-reconnect' },
            h('div', { style: { minWidth: 0 } },
              h('div', { style: { fontSize: 11, color: 'var(--omf-dim)' } }, '上次使用'),
              h('div', { style: { fontSize: 12.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, lastTargetMatched.label)
            ),
            h('button', {
              className: 'omf-btn omf-btn-sm omf-btn-cta',
              disabled: capBusy,
              onClick: () => startNativeCapture(lastTargetMatched),
            }, '一键重连')
          ) : null,

          // View A: Symmetric 2x2 Equal-Priority Grid (when no specific way is expanded)
          !selectedWay ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
              h('span', { style: { fontSize: 12, color: 'var(--omf-muted)' } }, '选择任意一种连接方式'),
              h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', disabled: sourcesLoading, onClick: () => loadSources(null, false), style: { fontSize: 11.5 } },
                h(Icon, { name: 'refresh', size: 12 }), sourcesLoading ? '检测中' : '重新检测'
              )
            ),
            h('div', { className: 'omf-cast-grid' },
              ways.map(w =>
                h('button', {
                  key: w.key,
                  className: 'omf-cast-card',
                  onClick: () => {
                    setSelectedWay(w.key);
                    if (w.key === 'lan' && !lanAdbDevices.length && isLanRunning) setShowQr(true);
                  },
                },
                  h('div', { className: 'omf-cast-card-top' },
                    h('span', { className: 'omf-cast-card-ic' }, h(Icon, { name: w.icon, size: 15 })),
                    w.count ? h('span', { className: 'omf-chip ac', style: { fontSize: 10.5 } }, w.count) : null
                  ),
                  h('div', { style: { fontSize: 13, fontWeight: 600 } }, w.title),
                  h('div', { style: { fontSize: 11.5, color: 'var(--omf-dim)', lineHeight: 1.45 } }, w.desc)
                )
              )
            )
          ) : null,

          // View B: Focused Detail Panel for User's Chosen Way (with symmetric 4-way switcher bar)
          selectedWay ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' } },
              h('div', { className: 'omf-cast-tabs', role: 'tablist' },
                ways.map(w =>
                  h('button', {
                    key: w.key,
                    role: 'tab',
                    'aria-selected': selectedWay === w.key,
                    className: 'omf-cast-tab' + (selectedWay === w.key ? ' active' : ''),
                    onClick: () => setSelectedWay(w.key),
                  }, h(Icon, { name: w.icon, size: 12 }), h('span', null, w.title.replace('数据线', '').replace('无线', '').replace('电脑', '').trim()))
                )
              ),
              h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: () => setSelectedWay(null), style: { fontSize: 11.5 } }, '全部方式')
            ),

            // ---- Way 1: USB ----
            selectedWay === 'usb' ? h('div', { className: 'omf-cap-picker' },
              h('div', { className: 'omf-cap-head' },
                h('strong', { style: { fontSize: 12.5 } }, 'USB 数据线连接'),
                h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', disabled: sourcesLoading, onClick: () => loadSources(null, false) }, h(Icon, { name: 'refresh', size: 12 }), '刷新')
              ),
              usbDevices.length > 0
                ? h('div', { className: 'omf-cap-list' },
                    usbDevices.map(dev => h('div', { key: dev.key, style: { display: 'flex', flexDirection: 'column', gap: 6 } },
                      renderSourceRow(dev),
                      h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
                        h('button', {
                          className: 'omf-btn omf-btn-sm',
                          disabled: usbBusy,
                          onClick: async () => {
                            setUsbBusy(true); setUsbHint('');
                            try { const res = await onUsbDirect(); if (res && !res.ok && res.error) setUsbHint(res.error); }
                            finally { setUsbBusy(false); }
                          },
                        }, '打开 USB 内置手写纸'),
                        h('button', {
                          className: 'omf-btn omf-btn-sm omf-btn-ghost',
                          disabled: wirelessBusy,
                          onClick: () => triggerWirelessAdb({ serial: dev.serial }),
                        }, h(Icon, { name: 'wifi', size: 12 }), wirelessBusy ? '切换中...' : '转为无线连接（可拔线）')
                      )
                    ))
                  )
                : h('div', { style: { padding: '14px 8px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 } },
                    h('div', { style: { fontSize: 12.5, fontWeight: 500 } }, '等待数据线连接（自动检测中...）'),
                    h('div', { style: { fontSize: 11.5, color: 'var(--omf-dim)', lineHeight: 1.55 } }, '插上数据线并在平板开启「USB 调试」后会自动出现在这里。')
                  ),
              binInfo && !binInfo.adbPath ? h('div', { style: { fontSize: 11.5, color: 'var(--omf-amber)', paddingTop: 4 } }, '未检测到 adb 工具，可将对应平台 adb 放入插件 bin/ 目录。') : null
            ) : null,

            // ---- Way 2: LAN Wireless ----
            selectedWay === 'lan' ? h('div', { className: 'omf-cap-picker' },
              h('div', { className: 'omf-cap-head' },
                h('strong', { style: { fontSize: 12.5 } }, '局域网无线连接'),
                h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', disabled: sourcesLoading, onClick: () => loadSources(null, false) }, h(Icon, { name: 'refresh', size: 12 }), '刷新')
              ),

              // 2A. Direct Wireless Tablet Mirroring
              h('div', { className: 'omf-cap-section-lbl' },
                h('span', null, '无线镜像平板屏幕'),
                h('div', { style: { display: 'flex', gap: 4 } },
                  usbDevices.length > 0 ? h('button', {
                    className: 'omf-btn omf-btn-sm omf-btn-ghost',
                    style: { height: 22, padding: '0 6px', fontSize: 11 },
                    disabled: wirelessBusy,
                    onClick: () => triggerWirelessAdb({ serial: usbDevices[0].serial }),
                  }, wirelessBusy ? '切换中...' : '从已插 USB 转无线') : null,
                  h('button', {
                    className: 'omf-btn omf-btn-sm omf-btn-ghost',
                    style: { height: 22, padding: '0 6px', fontSize: 11 },
                    onClick: () => setShowLanIpBox(v => !v),
                  }, showLanIpBox ? '收起手动连接' : '手动填地址')
                )
              ),
              lanAdbDevices.length > 0
                ? h('div', { className: 'omf-cap-list' }, lanAdbDevices.map(renderSourceRow))
                : h('div', { style: { fontSize: 11.5, color: 'var(--omf-dim)', padding: '2px 2px 4px' } }, '暂未发现已配对无线设备，可点右上角「手动填地址」或插一次 USB 一键转无线。'),

              (showLanIpBox || !lanAdbDevices.length) ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, marginTop: 2 } },
                h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
                  h('input', {
                    className: 'omf-input',
                    style: { flex: 1, height: 30, fontSize: 12 },
                    placeholder: '平板局域网地址，如 192.168.1.25:5555',
                    value: wirelessAddr,
                    onChange: (e) => setWirelessAddr(e.target.value),
                    onKeyDown: (e) => { if (e.key === 'Enter' && wirelessAddr.trim()) triggerWirelessAdb({ mode: 'connect', address: wirelessAddr, pairAddress: pairAddr, pairCode }); },
                  }),
                  h('button', {
                    className: 'omf-btn omf-btn-sm omf-btn-brand',
                    disabled: wirelessBusy || !wirelessAddr.trim(),
                    onClick: () => triggerWirelessAdb({ mode: 'connect', address: wirelessAddr, pairAddress: pairAddr, pairCode }),
                  }, wirelessBusy ? '连接中' : '连接')
                ),
                h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: 'var(--omf-dim)' } },
                  h('span', null, '安卓 11+ 在「无线调试」中查看地址'),
                  h('button', {
                    className: 'omf-btn omf-btn-sm omf-btn-ghost',
                    style: { height: 20, padding: '0 5px', fontSize: 11 },
                    onClick: () => setShowPairFields(v => !v),
                  }, showPairFields ? '收起配对码' : '首次配对')
                ),
                showPairFields ? h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 116px', gap: 6 } },
                  h('input', { className: 'omf-input', style: { height: 28, fontSize: 11.5 }, placeholder: '配对 IP:端口', value: pairAddr, onChange: e => setPairAddr(e.target.value) }),
                  h('input', { className: 'omf-input', style: { height: 28, fontSize: 11.5 }, placeholder: '6 位配对码', value: pairCode, onChange: e => setPairCode(e.target.value) })
                ) : null
              ) : null,

              // 2B. Universal Browser Scratchpad (QR Code)
              h('div', { style: { borderTop: '1px solid var(--omf-border)', paddingTop: 10, marginTop: 4, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
                h('div', null,
                  h('div', { style: { fontSize: 12, fontWeight: 600 } }, '扫码使用内置手写纸（iPad / 安卓通用）'),
                  h('div', { style: { fontSize: 11, color: 'var(--omf-dim)' } }, '免装 App，浏览器打开即写，实时同步多页草稿')
                ),
                h('button', {
                  className: 'omf-btn omf-btn-sm ' + (isLanRunning && showQr ? 'omf-btn-brand' : ''),
                  onClick: async () => {
                    if (!isLanRunning) { await onStartLan(); setShowQr(true); }
                    else setShowQr(q => !q);
                  },
                }, h(Icon, { name: 'qr', size: 12 }), isLanRunning ? (showQr ? '收起码' : '显示码') : '打开二维码')
              ),

              isLanRunning && showQr && castStatus.url ? h('div', { className: 'omf-cast-qr-card', style: { marginTop: 4 } },
                castStatus.qrSvg ? h('div', { className: 'omf-qr-box', dangerouslySetInnerHTML: { __html: castStatus.qrSvg } }) : null,
                h('div', { style: { flex: 1, minWidth: 150, display: 'flex', flexDirection: 'column', gap: 6 } },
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
                      onClick: async () => { try { await navigator.clipboard.writeText(castStatus.url); showToast('地址已复制'); } catch {} },
                    }, h(Icon, { name: 'copy', size: 12 }), '复制地址'),
                    h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: onStopLan }, '关闭服务')
                  )
                )
              ) : null
            ) : null,

            // ---- Way 3: Desktop Window / Screen Capture ----
            selectedWay === 'window' ? h('div', { className: 'omf-cap-picker' },
              h('div', { className: 'omf-cap-head' },
                h('strong', { style: { fontSize: 12.5 } }, '捕获电脑投影窗口 / 外接屏'),
                h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', disabled: sourcesLoading, onClick: () => loadSources(null, false) }, h(Icon, { name: 'refresh', size: 12 }), '刷新')
              ),
              castWindows.length > 0
                ? h('div', { className: 'omf-cap-list' }, castWindows.map(renderSourceRow))
                : h('div', { style: { padding: '12px 8px', textAlign: 'center', fontSize: 12, color: 'var(--omf-dim)', lineHeight: 1.55 } },
                    '暂未检测到投屏窗口或外接屏幕（打开 AirPlay / 随航 / 幕享 / 笔记 App 后会自动出现）。'
                  ),
              otherWindowsAll.length > 0 ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, marginTop: 2 } },
                h('button', { className: 'omf-cap-other-toggle', onClick: () => setShowOtherWindows(v => !v) },
                  h('span', null, (showOtherWindows ? '收起' : '展开') + '其他运行中窗口（' + otherWindowsAll.length + ' 个，选中一次后自动置顶）'),
                  h(Icon, { name: 'chevron-down', size: 12 })
                ),
                showOtherWindows ? h('input', {
                  className: 'omf-input',
                  style: { height: 28, fontSize: 12, fontFamily: 'inherit' },
                  placeholder: '搜索软件名或窗口标题...',
                  value: winQuery,
                  onChange: (e) => setWinQuery(e.target.value),
                }) : null,
                showOtherWindows ? h('div', { className: 'omf-cap-list', style: { maxHeight: 190 } },
                  filteredOtherWindows.length > 0
                    ? filteredOtherWindows.map(renderSourceRow)
                    : h('div', { style: { padding: 10, textAlign: 'center', fontSize: 11.5, color: 'var(--omf-dim)' } }, '无匹配窗口')
                ) : null
              ) : null
            ) : null,

            // ---- Way 4: Upload / Paste Image ----
            selectedWay === 'upload' ? h('div', {
              className: 'omf-cap-picker',
              style: { alignItems: 'center', justifyContent: 'center', padding: '24px 16px', gap: 10, textAlign: 'center', borderStyle: 'dashed' },
            },
              h('span', { className: 'omf-cast-card-ic', style: { width: 40, height: 40, borderRadius: 12 } }, h(Icon, { name: 'upload', size: 18 })),
              h('div', { style: { fontSize: 13, fontWeight: 600 } }, '拖入图片、选文件，或直接 ' + pasteShortcut + ' 粘贴'),
              h('div', { style: { fontSize: 11.5, color: 'var(--omf-dim)' } }, '适合手机拍照、截屏或已有手写题图直接交给 AI 批改'),
              h('button', {
                className: 'omf-btn omf-btn-sm omf-btn-cta',
                onClick: () => fileInputRef.current && fileInputRef.current.click(),
              }, h(Icon, { name: 'image', size: 13 }), '选择本地图片')
            ) : null
          ) : null
        );
      };

      const activeRotationSwap = rotation === 90 || rotation === 270;
      const mediaTransform = (pan.x || pan.y || zoom !== 1 || rotation)
        ? ('translate(' + pan.x + 'px, ' + pan.y + 'px) scale(' + zoom + ') rotate(' + rotation + 'deg)')
        : undefined;
      const showLiveCanvas = isH264StreamMode && h264HasFrame && viewPage === 0;
      const pageBadgeCount = Math.max(savedSnapCnt, (frameMeta && frameMeta.pageCount) || 0);
      const showFilmstrip = hasContent && (savedSnapCnt > 0 || totalPages > 1);
      const statusTooltip = isH264StreamMode && h264HasFrame
        ? ('H.264 ' + h264Stats.mode + '解码' + (h264Stats.fps > 0 ? (' · ' + h264Stats.fps + ' fps') : ''))
        : activeSourceTitle;

      return h('div', {
        className: 'omf-ide-right',
        onPaste: handlePaste,
        onDragEnter: (e) => {
          if (e.dataTransfer && Array.from(e.dataTransfer.items || []).some(it => it.type && it.type.startsWith('image/'))) {
            e.preventDefault();
            e.stopPropagation();
            setDragOver(true);
          }
        },
        onDragOver: (e) => {
          e.preventDefault();
          if (e.dataTransfer && Array.from(e.dataTransfer.items || []).some(it => it.type && it.type.startsWith('image/'))) {
            e.stopPropagation();
          }
          setDragOver(true);
        },
        onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false); },
        onDrop: handleDrop,
        tabIndex: 0,
        style: { outline: 'none' },
      },
        h('input', {
          ref: fileInputRef, type: 'file', accept: 'image/*', style: { display: 'none' },
          onChange: (e) => { handleFileUpload(e.target.files && e.target.files[0]); e.target.value = ''; },
        }),

        // ===== Single Clean 42px Header (Zero stacked subbars!) =====
        h('div', { className: 'omf-ide-bar' },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 } },
            h('span', { className: 'omf-cast-dot' + (paused ? ' paused' : (hasContent ? ' live' : '')) }),
            h('span', {
              style: { fontSize: 12.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
              title: statusTooltip,
            }, activeSourceTitle),
            naturalDim && hasContent ? h('span', {
              style: { fontSize: 11, color: 'var(--omf-dim)', fontFamily: 'var(--omf-mono)', flexShrink: 0 },
              title: statusTooltip,
            }, naturalDim.w + '×' + naturalDim.h) : null
          ),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 } },
            !freeMode && onSetCastLeftPct ? h('button', {
              className: 'omf-btn omf-btn-sm omf-btn-ghost',
              onClick: () => onSetCastLeftPct(isCastWide ? 50 : 34),
              title: isCastWide ? '恢复均分（也可拖拽中轴自由调宽）' : '加宽投屏区（也可拖拽中轴自由调宽）',
              style: { fontSize: 11.5, padding: '0 6px' },
            }, isCastWide ? '均分' : '加宽') : null,
            hasContent ? h('button', {
              className: 'omf-btn omf-btn-sm ' + (switcherOpen ? 'omf-btn-brand' : 'omf-btn-ghost'),
              onClick: () => { setSwitcherOpen(v => !v); setShowHelp(false); },
              title: '切换连接方式或断开',
            }, h(Icon, { name: 'switch', size: 12 }), '切换') : h('button', {
              className: 'omf-btn omf-btn-sm omf-btn-ghost',
              onClick: () => setShowHelp(v => !v),
              title: '使用说明',
              style: { width: 26, padding: 0 },
            }, h(Icon, { name: 'help', size: 13 })),
            hasContent ? h('button', {
              className: 'omf-btn omf-btn-sm omf-btn-cta',
              disabled: grading,
              onClick: handleGradeClick,
              title: freeMode ? '直接读取平板画面上的题目与手写内容并交给 AI 批改（含所有已存页面）' : (questionType === 'step' ? '把当前画面与已存页面交给 AI 按步骤分批改' : '把演算草稿交给 AI 核对思路'),
            }, h(Icon, { name: 'sparkles', size: 13 }), grading ? (freeMode ? '识别中...' : '判题中...') : (freeMode ? (pageBadgeCount > 1 ? ('AI 读图批改 (' + pageBadgeCount + '页)') : 'AI 读图批改') : (pageBadgeCount > 1 ? ('AI 判题 (' + pageBadgeCount + '页)') : 'AI 判题'))) : null,
            !freeMode && onClose ? h('button', {
              className: 'omf-btn omf-btn-sm omf-btn-ghost',
              onClick: onClose,
              title: '暂时收起面板（保持后台连接不断开，再次打开秒恢复）',
              style: { width: 26, padding: 0 },
            }, h(Icon, { name: 'close', size: 13 })) : null
          )
        ),

        // ===== Main Stage =====
        h('div', { className: 'omf-cast-stage' },
          // Idle: Clean Equal-Priority 4-Way Hub
          !hasContent ? renderWayChooser(false) : null,

          // Live: Full-Bleed Interactive Viewport (~90% vertical area!)
          hasContent ? h('div', {
            className: 'omf-cast-viewport' + (fitMode === 'width' ? ' fit-width' : '') + (zoom > 1.01 ? (panning ? ' panning' : ' can-pan') : '') + (dragOver ? ' drag-over' : ''),
            onWheel: onViewportWheel,
            onMouseDown: onViewportMouseDown,
            onDoubleClick: () => adjustZoom(zoom > 1.05 ? 1 : 1.75),
          },
            isH264StreamMode ? h('canvas', {
              ref: videoCanvasRef,
              className: 'omf-cast-media',
              style: {
                display: showLiveCanvas ? 'block' : 'none',
                aspectRatio: naturalDim ? (naturalDim.w + ' / ' + naturalDim.h) : undefined,
                transform: mediaTransform,
                maxWidth: activeRotationSwap ? '75%' : undefined,
                maxHeight: activeRotationSwap ? '75%' : undefined,
              },
            }) : null,
            !showLiveCanvas ? (
              frameMeta
                ? h('img', {
                    className: 'omf-cast-media',
                    src: displayedSrc || (API_BASE + '/cast/frame?v=' + frameMeta.id + (viewPage > 0 ? ('&page=' + viewPage) : '')),
                    alt: '平板投屏画面',
                    draggable: false,
                    style: {
                      transform: mediaTransform,
                      maxWidth: activeRotationSwap ? '75%' : undefined,
                      maxHeight: activeRotationSwap ? '75%' : undefined,
                    },
                  })
                : h('div', { style: { color: 'var(--omf-dim)', fontSize: 12.5, textAlign: 'center', padding: 14 } },
                    (h264Status && h264Status.message) || '正在接收平板画面...'
                  )
            ) : null,

            // Subtle top status pill ONLY when paused or tablet asleep
            (paused || (isH264StreamMode && h264Status && h264Status.state === 'asleep')) ? h('div', {
              style: {
                position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 14,
                padding: '4px 11px', borderRadius: 99, background: 'rgba(20, 20, 24, 0.84)',
                border: '1px solid rgba(255,255,255,0.14)', color: paused ? '#f7ad31' : '#f4f4f6',
                fontSize: 11.5, whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 6,
              },
            },
              paused ? '画面已定格 · 点击「继续」恢复实时' : (h264Status.message || '平板已息屏 · 点亮后自动恢复')
            ) : null,

            // Sleek Floating Glass Control Pill
            h('div', { className: 'omf-cast-floatbar', onMouseDown: e => e.stopPropagation() },
              isNativeRunning ? h('button', {
                className: 'omf-cf-btn',
                disabled: snapBusy,
                onClick: saveCurrentPageSnapshot,
                title: '保存当前页为多页草稿之一（AI 判题时将一并发送）',
              }, h(Icon, { name: 'plus', size: 12 }), savedSnapCnt > 0 ? ('存页(' + savedSnapCnt + ')') : '存页') : null,
              isNativeRunning ? h('button', {
                className: 'omf-cf-btn' + (paused ? ' active' : ''),
                onClick: () => setPaused(v => !v),
                title: paused ? '恢复实时画面' : '定格当前画面方便对照看题',
              }, h(Icon, { name: paused ? 'play' : 'pause', size: 12 }), paused ? '继续' : '定格') : null,
              isNativeRunning ? h('span', { className: 'omf-cf-sep' }) : null,

              h('button', {
                className: 'omf-cf-btn',
                onClick: () => setRotation(r => (r + 90) % 360),
                title: '顺时针旋转 90°',
              }, h(Icon, { name: 'rotate', size: 12 })),
              h('button', {
                className: 'omf-cf-btn',
                disabled: zoom <= 1,
                onClick: () => adjustZoom(zoom - 0.3),
                title: '缩小',
              }, h(Icon, { name: 'minus', size: 12 })),
              h('button', {
                className: 'omf-cf-btn' + (fitMode === 'width' || zoom > 1.01 ? ' active' : ''),
                onClick: () => {
                  if (zoom > 1.01) { resetViewTransform(); }
                  else { setFitMode(m => m === 'contain' ? 'width' : 'contain'); }
                },
                title: zoom > 1.01 ? '点击复位 100% 适应窗口' : (fitMode === 'contain' ? '切换为适宽上下滚动' : '切换为完整适应窗口'),
                style: { fontFamily: 'var(--omf-mono)', minWidth: 38, justifyContent: 'center' },
              }, zoom > 1.01 ? (Math.round(zoom * 100) + '%') : (fitMode === 'width' ? '适宽' : '适应')),
              h('button', {
                className: 'omf-cf-btn',
                disabled: zoom >= 3.2,
                onClick: () => adjustZoom(zoom + 0.35),
                title: '放大（也可双击画面或 ⌘+滚轮）',
              }, h(Icon, { name: 'plus', size: 12 })),
              h('button', {
                className: 'omf-cf-btn',
                onClick: () => setLightboxOpen(true),
                title: '全屏大图查看',
              }, h(Icon, { name: 'focus', size: 12 })),

              isH264StreamMode && nativeCap && nativeCap.activeTarget ? h('span', { className: 'omf-cf-sep' }) : null,
              isH264StreamMode && nativeCap && nativeCap.activeTarget ? [['native', '原画'], ['hd', '高清'], ['smooth', '流畅']].map(([qk, ql]) =>
                h('button', {
                  key: qk,
                  className: 'omf-cf-btn' + (((nativeCap.h264Quality || h264Quality) === qk) ? ' active' : ''),
                  style: { padding: '0 5px', fontSize: 11 },
                  disabled: capBusy,
                  onClick: () => startNativeCapture(nativeCap.activeTarget, qk),
                }, ql)
              ) : null,

              h('span', { className: 'omf-cf-sep' }),
              h('button', {
                className: 'omf-cf-btn danger',
                onClick: disconnectAll,
                title: '断开投屏并清空',
              }, h(Icon, { name: 'power', size: 12 }))
            )
          ) : null,

          // Visual Multi-Page Thumbnail Filmstrip (with 1-click preview & per-page delete!)
          showFilmstrip ? h('div', { className: 'omf-cast-strip' },
            isNativeRunning ? h('button', {
              className: 'omf-strip-thumb' + (viewPage === 0 ? ' active' : ''),
              onClick: () => setViewPage(0),
              title: '返回实时画面',
            }, '实时') : null,
            Array.from({ length: totalPages }, (_, pi) => {
              const pNum = pi + 1;
              const isAct = viewPage === pNum || (!isNativeRunning && viewPage === 0 && pNum === totalPages);
              return h('div', {
                key: pNum,
                className: 'omf-strip-thumb' + (isAct ? ' active' : ''),
                onClick: () => setViewPage(pNum),
                title: '查看第 ' + pNum + ' 页',
              },
                latestFrameId ? h('img', { src: API_BASE + '/cast/frame?v=' + latestFrameId + '&page=' + pNum, alt: 'P' + pNum }) : null,
                h('span', { className: 'omf-strip-lbl' }, 'P' + pNum),
                savedSnapCnt > 0 ? h('button', {
                  className: 'omf-strip-del',
                  onClick: (e) => deleteSavedPage(pNum, e),
                  title: '删除第 ' + pNum + ' 页',
                }, h(Icon, { name: 'close', size: 9 })) : null
              );
            }),
            isNativeRunning ? h('button', {
              className: 'omf-strip-thumb',
              disabled: snapBusy,
              onClick: saveCurrentPageSnapshot,
              title: '将当前画面存为下一页',
            }, h(Icon, { name: 'plus', size: 14 })) : null
          ) : null,

          // Clean Overlay Source Switcher Sheet (never squishes the live video!)
          hasContent && switcherOpen ? h('div', { className: 'omf-cast-sheet' }, renderWayChooser(true)) : null,

          // Brief Equal-Priority Help Overlay
          showHelp ? h('div', { className: 'omf-cast-sheet' },
            h('div', { className: 'omf-cast-hub-scroll' },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                h('strong', { style: { fontSize: 13.5 } }, '投屏使用提示'),
                h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: () => setShowHelp(false), style: { width: 26, padding: 0 } }, h(Icon, { name: 'close', size: 13 }))
              ),
              h('div', { style: { fontSize: 12, color: 'var(--omf-muted)', lineHeight: 1.65, display: 'flex', flexDirection: 'column', gap: 8 } },
                h('div', null, '• 四种方式完全同等地位，按你的设备自由选择：插线用「USB 数据线」，Wi-Fi 用「局域网无线」，iPad 随航/幕享/外接屏用「电脑窗口」，拍照截屏用「传图/粘贴」。'),
                h('div', null, '• 点右上角 × 只会暂时收起面板，不会断开投屏；需要彻底断开点画面底部的电源按钮或「切换 → 断开当前」。'),
                h('div', null, '• 画面支持双击放大、⌘/Ctrl+滚轮缩放、拖动平移、90° 旋转、定格暂停与全屏放大；多页推导可点「存页」，在底部缩略图条随时预览或删页。'),
                binInfo ? h('div', { style: { fontSize: 11.5, color: 'var(--omf-dim)' } }, '本地组件状态：adb ' + (binInfo.adbPath ? (binInfo.adbBundled ? '内置已就绪' : '本机已就绪') : '未检测到')) : null
              )
            )
          ) : null
        ),

        // ===== Full-Window Lightbox Modal (Live 60fps Canvas OR High-Res Image) =====
        lightboxOpen ? h('div', {
          className: 'omf-cast-lightbox',
          onClick: () => setLightboxOpen(false),
        },
          h('div', {
            style: { position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' },
            onClick: e => e.stopPropagation(),
          },
            showLiveCanvas
              ? h('canvas', {
                  ref: lightboxCanvasRef,
                  className: 'omf-cast-lightbox-media',
                  style: { transform: rotation ? ('rotate(' + rotation + 'deg)') : undefined },
                })
              : (frameMeta ? h('img', {
                  className: 'omf-cast-lightbox-media',
                  src: displayedSrc || (API_BASE + '/cast/frame?v=' + frameMeta.id + (viewPage > 0 ? ('&page=' + viewPage) : '')),
                  alt: '全屏大图预览',
                  style: { transform: rotation ? ('rotate(' + rotation + 'deg)') : undefined },
                }) : null)
          ),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 }, onClick: e => e.stopPropagation() },
            h('button', { className: 'omf-btn omf-btn-sm', onClick: () => setRotation(r => (r + 90) % 360) }, h(Icon, { name: 'rotate', size: 12 }), '旋转 90°'),
            isNativeRunning ? h('button', { className: 'omf-btn omf-btn-sm', onClick: () => setPaused(v => !v) }, h(Icon, { name: paused ? 'play' : 'pause', size: 12 }), paused ? '继续' : '定格') : null,
            h('button', { className: 'omf-btn omf-btn-sm omf-btn-cta', disabled: grading, onClick: () => { setLightboxOpen(false); handleGradeClick(); } }, h(Icon, { name: 'sparkles', size: 12 }), freeMode ? 'AI 读图批改' : 'AI 判题'),
            h('button', { className: 'omf-btn omf-btn-sm', onClick: () => setLightboxOpen(false) }, '关闭 (Esc)')
          )
        ) : null
      );
    }

    // ===== Redesigned In-Page Right AI Tutor Sidebar (Clean Native DeepSeek / Cursor Style + Persistent History + AskUserQuestion + Approval) =====
    function InPageAiDrawer({ aiState, freeTabletMode, attachContext, setAttachContext, contextSummary, quickChips, onSend, onCancel, onReset, onSwitchSession, onClose, onOpenMain, onSelectModel, onApproveTool, onAnswerQuestion, onDismissQuestion, autoReadLive, onToggleAutoRead }) {
      const [draft, setDraft] = useState('');
      const [histOpen, setHistOpen] = useState(false);
      const [uqSelections, setUqSelections] = useState({});
      const [uqCustom, setUqCustom] = useState({});
      const listRef = useRef(null);
      const histRef = useRef(null);
      const taRef = useRef(null);
      const copyTimerRef = useRef(null);
      const [copiedId, setCopiedId] = useState('');
      const hasMessages = aiState.messages.length > 0 || Boolean(aiState.streamingText || aiState.streamingReasoning || aiState.running);
      const models = Array.isArray(aiState.models) ? aiState.models : [];
      const curModel = aiState.currentModel || null;
      const curModelKey = curModel ? (curModel.provider + '::' + curModel.model) : '';
      const curModelObj = models.find(m => (m.provider + '::' + m.model) === curModelKey) || models[0] || null;
      const pendingApproval = aiState.pendingApproval || null;
      const pendingQuestion = aiState.pendingQuestion || null;
      const recentSessions = Array.isArray(aiState.recentSessions) ? aiState.recentSessions : [];

      // ===== Resizable AI Tutor Drawer (drag left edge, keyboard arrows, persisted in omfPrefs) =====
      const drawerRef = useRef(null);
      const resizeCleanupRef = useRef(null);
      const [drawerWidth, setDrawerWidth] = useState(() => {
        const raw = Number(omfPrefs.get().aiDrawerWidth);
        const n = Number.isFinite(raw) && raw > 0 ? raw : AI_DRAWER_DEFAULT_WIDTH;
        return Math.min(AI_DRAWER_MAX_WIDTH, Math.max(AI_DRAWER_MIN_WIDTH, Math.round(n)));
      });
      const [resizingDrawer, setResizingDrawer] = useState(false);

      const getMaxDrawerWidth = () => {
        const host = drawerRef.current && drawerRef.current.parentElement;
        const hostW = host ? host.getBoundingClientRect().width : (typeof window !== 'undefined' ? window.innerWidth : (AI_DRAWER_MAX_WIDTH + AI_DRAWER_MAIN_MIN_WIDTH));
        return Math.max(AI_DRAWER_MIN_WIDTH, Math.min(AI_DRAWER_MAX_WIDTH, Math.floor(hostW - AI_DRAWER_MAIN_MIN_WIDTH)));
      };
      const commitDrawerWidth = (value) => {
        const maxW = getMaxDrawerWidth();
        const next = Math.round(Math.min(maxW, Math.max(AI_DRAWER_MIN_WIDTH, value)));
        setDrawerWidth(next);
        omfPrefs.set({ aiDrawerWidth: next });
      };
      const startDrawerResize = (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const el = drawerRef.current;
        if (!el) return;
        e.preventDefault();
        if (resizeCleanupRef.current) resizeCleanupRef.current();
        const pointerId = e.pointerId;
        const startX = e.clientX;
        const maxW = getMaxDrawerWidth();
        const startWidth = Math.min(maxW, Math.max(AI_DRAWER_MIN_WIDTH, el.getBoundingClientRect().width));
        let latest = Math.round(startWidth);
        const handle = e.currentTarget;
        try { if (handle && typeof handle.setPointerCapture === 'function' && pointerId !== undefined) handle.setPointerCapture(pointerId); } catch {}
        setResizingDrawer(true);
        el.style.setProperty('--omf-ai-width', latest + 'px');
        document.body.classList.add('omf-ai-resizing');
        const onMove = (ev) => {
          if (pointerId !== undefined && ev.pointerId !== undefined && ev.pointerId !== pointerId) return;
          if (ev.cancelable) ev.preventDefault();
          const delta = startX - ev.clientX; // dragging the left edge leftwards widens the drawer
          latest = Math.round(Math.min(maxW, Math.max(AI_DRAWER_MIN_WIDTH, startWidth + delta)));
          el.style.setProperty('--omf-ai-width', latest + 'px');
        };
        const cleanup = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          window.removeEventListener('blur', onUp);
          document.body.classList.remove('omf-ai-resizing');
          try { if (handle && typeof handle.releasePointerCapture === 'function' && pointerId !== undefined && handle.hasPointerCapture && handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId); } catch {}
          resizeCleanupRef.current = null;
        };
        const onUp = (ev) => {
          if (ev && ev.pointerId !== undefined && pointerId !== undefined && ev.pointerId !== pointerId) return;
          cleanup();
          setResizingDrawer(false);
          setDrawerWidth(latest);
          omfPrefs.set({ aiDrawerWidth: latest });
        };
        resizeCleanupRef.current = cleanup;
        window.addEventListener('pointermove', onMove, { passive: false });
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
        window.addEventListener('blur', onUp);
      };
      const nudgeDrawerWidth = (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          const step = e.shiftKey ? 48 : 16;
          const current = drawerRef.current ? drawerRef.current.getBoundingClientRect().width : drawerWidth;
          commitDrawerWidth(current + (e.key === 'ArrowLeft' ? step : -step));
        } else if (e.key === 'Home') {
          e.preventDefault();
          commitDrawerWidth(AI_DRAWER_MIN_WIDTH);
        } else if (e.key === 'End') {
          e.preventDefault();
          commitDrawerWidth(getMaxDrawerWidth());
        } else if (e.key === 'Enter') {
          e.preventDefault();
          commitDrawerWidth(AI_DRAWER_DEFAULT_WIDTH);
        }
      };
      useEffect(() => {
        return () => {
          if (resizeCleanupRef.current) resizeCleanupRef.current();
          if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        };
      }, []);

      // History popover: click outside or Escape to dismiss
      useEffect(() => {
        if (!histOpen) return;
        const onDocDown = (ev) => {
          if (histRef.current && !histRef.current.contains(ev.target)) setHistOpen(false);
        };
        const onKey = (ev) => { if (ev.key === 'Escape') setHistOpen(false); };
        document.addEventListener('pointerdown', onDocDown, true);
        document.addEventListener('keydown', onKey);
        return () => {
          document.removeEventListener('pointerdown', onDocDown, true);
          document.removeEventListener('keydown', onKey);
        };
      }, [histOpen]);

      // Composer auto-grow
      useEffect(() => {
        const el = taRef.current;
        if (!el) return;
        el.style.height = 'auto';
        const next = Math.min(el.scrollHeight, 148);
        el.style.height = Math.max(42, next) + 'px';
        el.style.overflowY = el.scrollHeight > 148 ? 'auto' : 'hidden';
      }, [draft]);

      useEffect(() => {
        setUqSelections({});
        setUqCustom({});
      }, [pendingQuestion && pendingQuestion.key]);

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

      const submitUserQuestion = () => {
        if (!pendingQuestion || !onAnswerQuestion) return;
        const answers = (pendingQuestion.questions || []).map(q => {
          const picked = Array.isArray(uqSelections[q.id]) ? uqSelections[q.id] : [];
          const custom = String(uqCustom[q.id] || '').trim();
          return {
            id: q.id,
            selected: (!custom || q.multiSelect) ? picked : [],
            ...(custom ? { custom } : {}),
          };
        });
        onAnswerQuestion(answers);
      };

      const copyAssistantText = (text, id) => {
        const value = String(text || '');
        if (!value) return;
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(value).then(() => {
              setCopiedId(id);
              if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
              copyTimerRef.current = setTimeout(() => {
                setCopiedId((cur) => (cur === id ? '' : cur));
              }, 1600);
            }).catch(() => {});
          }
        } catch {}
      };

      return h('aside', {
        ref: drawerRef,
        className: 'omf-ai-drawer' + (resizingDrawer ? ' resizing' : ''),
        'aria-label': 'AI 助教右栏',
        style: { '--omf-ai-width': drawerWidth + 'px' },
      },
        h('div', {
          className: 'omf-ai-resizer' + (resizingDrawer ? ' dragging' : ''),
          role: 'separator',
          'aria-orientation': 'vertical',
          'aria-label': '调整 AI 助教栏宽度',
          'aria-valuemin': AI_DRAWER_MIN_WIDTH,
          'aria-valuemax': AI_DRAWER_MAX_WIDTH,
          'aria-valuenow': Math.round(drawerWidth),
          'aria-valuetext': Math.round(drawerWidth) + ' 像素',
          tabIndex: 0,
          title: '拖动调整宽度；双击恢复默认；方向键微调（Shift 加速）',
          onPointerDown: startDrawerResize,
          onDoubleClick: () => commitDrawerWidth(AI_DRAWER_DEFAULT_WIDTH),
          onKeyDown: nudgeDrawerWidth,
        }, h('span', { className: 'omf-ai-resizer-grip' })),
        // Refined Header: gradient brand mark, live status & grouped icon actions
        h('div', { className: 'omf-ai-head' },
          h('div', { className: 'omf-ai-head-id' },
            h('span', { className: 'omf-ai-mark' + (aiState.running ? ' busy' : '') }, h(Icon, { name: 'sparkles', size: 14 })),
            h('div', { className: 'omf-ai-head-txt' },
              h('span', { className: 'omf-ai-title' }, 'AI 助教'),
              h('span', { className: 'omf-ai-sub' },
                h('span', { className: 'omf-ai-status-dot' + (aiState.running ? ' busy' : '') }),
                h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, aiState.running ? '正在作答…' : ((autoReadLive ? '实时读图 · ' : '') + (curModelObj ? (curModelObj.name || curModelObj.model) : '就绪')))
              )
            )
          ),
          h('div', { className: 'omf-ai-actions' },
            h('button', {
              className: 'omf-ai-icon-btn' + (autoReadLive ? ' active' : ''),
              onClick: onToggleAutoRead,
              title: autoReadLive ? '实时读图已开启：每次提问自动附带当前平板/投屏最新画面，无需逐次允许（点击关闭）' : '实时读图已关闭（点击开启：自动附带当前画面，无需逐次允许）',
              'aria-label': '实时读图',
              'aria-pressed': autoReadLive ? 'true' : 'false',
            }, h(Icon, { name: 'eye', size: 13 })),
            recentSessions.length > 0 && onSwitchSession ? h('div', { className: 'omf-hist-wrap', ref: histRef },
              h('button', {
                className: 'omf-ai-icon-btn' + (histOpen ? ' active' : ''),
                onClick: () => setHistOpen(v => !v),
                title: '切换历史刷题对话（与 DeepSeek Harness 持久化同步）',
                'aria-label': '历史刷题对话',
                'aria-expanded': histOpen ? 'true' : 'false',
                'aria-haspopup': 'menu',
              }, h(Icon, { name: 'clock', size: 13 })),
              histOpen ? h('div', { className: 'omf-hist-pop', role: 'menu' },
                h('div', { className: 'omf-hist-head' },
                  h('span', { className: 'omf-hist-title' }, '最近对话', h('span', { className: 'omf-hist-count' }, String(recentSessions.length))),
                  h('button', { className: 'omf-hist-new', onClick: () => { setHistOpen(false); onReset(); } }, h(Icon, { name: 'plus', size: 11 }), '新对话')
                ),
                recentSessions.map(s => {
                  const active = s.sessionId === aiState.sessionId;
                  const age = formatSessionAge(s.updatedAt);
                  const meta = active ? (age ? '当前对话 · ' + age : '当前对话') : age;
                  return h('button', {
                    key: s.sessionId,
                    className: 'omf-hist-row' + (active ? ' active' : ''),
                    onClick: () => { setHistOpen(false); onSwitchSession(s.sessionId); },
                    title: s.title,
                    role: 'menuitem',
                  },
                    h('span', { className: 'omf-hist-ico' }, h(Icon, { name: 'chat', size: 12 })),
                    h('span', { className: 'omf-hist-txt' },
                      h('span', { className: 'omf-hist-name' }, s.title),
                      meta ? h('span', { className: 'omf-hist-meta' }, meta) : null
                    ),
                    active ? h('span', { className: 'omf-hist-check' }, h(Icon, { name: 'check', size: 10 })) : null
                  );
                })
              ) : null
            ) : null,
            h('button', { className: 'omf-ai-icon-btn', onClick: () => { setHistOpen(false); onReset(); }, title: '新建对话', 'aria-label': '新建对话' }, h(Icon, { name: 'plus', size: 13 })),
            onOpenMain ? h('button', { className: 'omf-ai-icon-btn', onClick: onOpenMain, title: '在 DeepSeek 主对话中打开', 'aria-label': '在 DeepSeek 主对话中打开' }, h(Icon, { name: 'external', size: 13 })) : null,
            h('button', { className: 'omf-ai-icon-btn', onClick: onClose, title: '收起侧栏', 'aria-label': '收起侧栏' }, h(Icon, { name: 'close', size: 13 }))
          )
        ),

        // Editorial Borderless Conversation Feed
        h('div', { ref: listRef, className: 'omf-ai-msgs' },
          !hasMessages
            ? h('div', { className: 'omf-ai-empty' },
                h('div', { className: 'omf-ai-empty-mark' }, h(Icon, { name: 'sparkles', size: 19 })),
                h('div', { style: { display: 'flex', flexDirection: 'column', gap: 5 } },
                  h('div', { className: 'omf-ai-empty-title' }, freeTabletMode ? '从平板画面开始发问' : '这道题，想从哪里开始？'),
                  h('div', { className: 'omf-ai-empty-desc' }, freeTabletMode ? '发送消息会自动附上当前平板投屏与已存多页推导，可直接批改、讲题、整理笔记或收进错题库。' : '已自动读取当前题干、作答草稿与判题结果，无需复制粘贴，直接问我就好。')
                ),
                quickChips && quickChips.length ? h('div', { className: 'omf-ai-starters' },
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
              : (() => {
                  const mid = m.id || ('a_' + i);
                  const isCopied = copiedId === mid;
                  return h('div', { key: mid, className: 'omf-msg assistant' },
                    h('div', { style: { width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
                      h('div', { className: 'omf-ai-author' },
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
                    ),
                    m.reasoning ? h('details', { className: 'omf-think' },
                      h('summary', null, '已深度思考'),
                      h('div', { style: { whiteSpace: 'pre-wrap', marginTop: 4, lineHeight: 1.65 } }, m.reasoning)
                    ) : null,
                    m.tools && m.tools.length ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 4 } },
                      m.tools.map((tn, ti) => h('span', { key: ti, className: 'omf-tool-pill' },
                        h('span', { style: { width: 5, height: 5, borderRadius: '50%', background: 'var(--omf-brand)', flexShrink: 0 } }),
                        tn
                      ))
                    ) : null,
                    m.text ? h('div', { className: 'omf-msg-prose' }, h(RichText, { text: m.text })) : null
                  );
                })()
          ),

          // Live Streaming Assistant Prose
          (aiState.running || aiState.streamingText || aiState.streamingReasoning) ? h('div', { className: 'omf-msg assistant' },
            h('div', { className: 'omf-ai-author' },
              h('span', { className: 'omf-ai-author-mark' }, h(Icon, { name: 'sparkles', size: 9 })),
              h('span', null, 'DeepSeek')
            ),
            aiState.streamingReasoning ? h('details', { className: 'omf-think', open: !aiState.streamingText },
              h('summary', null, '正在思考'),
              h('div', { style: { whiteSpace: 'pre-wrap', marginTop: 4, lineHeight: 1.65 } }, aiState.streamingReasoning)
            ) : null,
            aiState.streamingTools && aiState.streamingTools.length ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 4 } },
              aiState.streamingTools.map((tn, ti) => h('span', { key: ti, className: 'omf-tool-pill' },
                h('span', { style: { width: 5, height: 5, borderRadius: '50%', background: 'var(--omf-brand)', flexShrink: 0 } }),
                tn
              ))
            ) : null,
            h('div', { className: 'omf-msg-prose' },
              aiState.streamingText
                ? h(RichText, { text: aiState.streamingText })
                : h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--omf-dim)', fontSize: 12.5 } },
                    h('span', { style: { display: 'inline-flex', gap: 3, alignItems: 'center' } },
                      h('span', { style: { width: 4, height: 4, borderRadius: '50%', background: 'var(--omf-brand)', opacity: 0.5, display: 'inline-block' } }),
                      h('span', { style: { width: 4, height: 4, borderRadius: '50%', background: 'var(--omf-brand)', opacity: 0.2, display: 'inline-block' } }),
                      h('span', { style: { width: 4, height: 4, borderRadius: '50%', background: 'var(--omf-brand)', opacity: 0.5, display: 'inline-block' } })
                    ),
                    '正在分析当前题目…'
                  )
            )
          ) : null,

          aiState.error ? h('div', { className: 'omf-ai-notice', role: 'alert' },
            h('span', { style: { color: 'var(--omf-amber)', display: 'inline-flex', marginTop: 2, flexShrink: 0 } }, h(Icon, { name: 'help', size: 13 })),
            h('div', null,
              h('div', { style: { fontWeight: 600, fontSize: 11.5, color: 'var(--omf-amber)', marginBottom: 2 } }, '请求未完成'),
              h('div', { style: { whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, friendlyError(aiState.error))
            )
          ) : null
        ),

        // Native DSH Tool Approval Bar (renders inline when AI calls a tool requiring confirmation!)
        pendingApproval ? h('div', { className: 'omf-approval-card' },
          h('div', { className: 'omf-approval-head' },
            h('span', { className: 'omf-approval-ico' }, h(Icon, { name: 'shield', size: 12 })),
            h('span', null, '工具审批：' + (pendingApproval.toolName || '操作请求'))
          ),
          (pendingApproval.displayReason || pendingApproval.reason) ? h('div', { className: 'omf-approval-reason' }, pendingApproval.displayReason || pendingApproval.reason) : null,
          h('div', { className: 'omf-approval-actions' },
            h('button', { className: 'omf-btn omf-btn-sm omf-btn-red', onClick: () => onApproveTool && onApproveTool('rejected') }, '拒绝'),
            h('button', { className: 'omf-btn omf-btn-sm omf-btn-cta', onClick: () => onApproveTool && onApproveTool('allowed-once') }, '允许本次')
          )
        ) : null,

        // Native DSH AskUserQuestion Interactive Card (so DeepSeek can ask structured choices right inside AI Drawer!)
        pendingQuestion && Array.isArray(pendingQuestion.questions) && pendingQuestion.questions.length ? h('div', { className: 'omf-uq-card' },
          h('div', { className: 'omf-uq-head' },
            h('span', { className: 'omf-uq-title' },
              h('span', { className: 'omf-uq-title-ico' }, h(Icon, { name: 'sparkles', size: 12 })),
              'DeepSeek 需要你确认'
            ),
            h('button', { className: 'omf-uq-skip', onClick: () => onDismissQuestion && onDismissQuestion() }, '跳过')
          ),
          pendingQuestion.questions.map(q => {
            const picked = Array.isArray(uqSelections[q.id]) ? uqSelections[q.id] : [];
            return h('div', { key: q.id, className: 'omf-uq-item' },
              h('div', { className: 'omf-uq-question' }, q.question || q.header || ''),
              h('div', { className: 'omf-uq-options' },
                (q.options || []).map((opt, oi) => {
                  const isSel = picked.includes(opt.label);
                  return h('button', {
                    key: oi,
                    className: 'omf-uq-opt' + (isSel ? ' selected' : ''),
                    onClick: () => {
                      setUqSelections(prev => {
                        const cur = Array.isArray(prev[q.id]) ? [...prev[q.id]] : [];
                        if (q.multiSelect) {
                          const p = cur.indexOf(opt.label);
                          if (p >= 0) cur.splice(p, 1); else cur.push(opt.label);
                          return { ...prev, [q.id]: cur };
                        }
                        return { ...prev, [q.id]: isSel ? [] : [opt.label] };
                      });
                    },
                  },
                    h('span', { className: 'omf-uq-opt-label' }, h('span', null, opt.label), isSel ? h(Icon, { name: 'check', size: 11 }) : null),
                    opt.description ? h('span', { className: 'omf-uq-opt-desc' }, opt.description) : null
                  );
                })
              ),
              h('input', {
                className: 'omf-input omf-uq-input',
                placeholder: '或输入其他补充说明...',
                value: uqCustom[q.id] || '',
                onChange: (e) => setUqCustom(prev => ({ ...prev, [q.id]: e.target.value })),
              })
            );
          }),
          h('div', { className: 'omf-uq-foot' },
            h('button', { className: 'omf-btn omf-btn-sm omf-btn-cta', onClick: submitUserQuestion }, '确认回复')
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
      const [courseSlug, setCourseSlug] = useState(() => omfPrefs.get().activeCourseSlug || 'coa');
      const [tab, setTab] = useState('drill');

      // Keep global activeCourseSlug in sync so DSH Main Chat highlight actions & File Context Menus target your active course!
      useEffect(() => {
        if (courseSlug && omfPrefs.get().activeCourseSlug !== courseSlug) {
          omfPrefs.set({ activeCourseSlug: courseSlug });
        }
      }, [courseSlug]);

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

      // Universal Non-Code Tablet Cast split toggle (with draggable proportion!) & Matrix Lab split proportion
      const [mxLeftPct, setMxLeftPct] = useState(46);
      const mxShellRef = useRef(null);
      const [castLeftPct, setCastLeftPct] = useState(() => {
        try {
          const v = Number(localStorage.getItem('dsh_omf_cast_left_pct_v1'));
          return Number.isFinite(v) && v >= 24 && v <= 74 ? v : 48;
        } catch { return 48; }
      });
      const castSplitRef = useRef(null);
      const updateCastLeftPct = useCallback((pct) => {
        const clamped = Math.round(Math.max(24, Math.min(74, Number(pct) || 48)));
        setCastLeftPct(clamped);
        try { localStorage.setItem('dsh_omf_cast_left_pct_v1', String(clamped)); } catch {}
      }, []);
      const [castSplitOpen, setCastSplitOpen] = useState(false);
      const [castStatus, setCastStatus] = useState(null);
      const [castGrading, setCastGrading] = useState(false);
      const lastHandledGradeAt = useRef(0);
      const liveCastCaptureRef = useRef(null);

      // In-Page Right AI Drawer state (tracks auto-open when entering/leaving 无题模式)
      const [aiOpen, setAiOpen] = useState(false);
      const aiOpenRef = useRef(false);
      aiOpenRef.current = aiOpen;
      const aiAutoOpenedRef = useRef(false);
      const prevTabRef = useRef('drill');
      const [attachContext, setAttachContext] = useState(true);
      const [aiState, setAiState] = useState({ messages: [], running: false, streamingText: '', streamingReasoning: '', streamingTools: [], error: null, sessionId: null, models: [], currentModel: null, pendingApproval: null });

      // Auto-open AI Tutor when entering 无题模式, and auto-close when leaving it (unless user already opened AI manually)
      useEffect(() => {
        const prev = prevTabRef.current;
        prevTabRef.current = tab;
        if (prev !== 'tablet' && tab === 'tablet') {
          if (!aiOpenRef.current) {
            aiAutoOpenedRef.current = true;
            setAiOpen(true);
          } else {
            aiAutoOpenedRef.current = false;
          }
        } else if (prev === 'tablet' && tab !== 'tablet') {
          if (aiAutoOpenedRef.current) {
            aiAutoOpenedRef.current = false;
            setAiOpen(false);
          }
        }
      }, [tab]);

      // One-question-one-conversation registry: remembers each question's dedicated DSH study session.
      const questionSessionMapRef = useRef(null);
      if (questionSessionMapRef.current === null) {
        let savedMap = {};
        try {
          const raw = JSON.parse(localStorage.getItem(QUESTION_SESSION_STORAGE_KEY) || '{}');
          if (raw && typeof raw === 'object' && !Array.isArray(raw)) savedMap = raw;
        } catch {}
        questionSessionMapRef.current = savedMap;
      }
      const activeBoundQuestionKeyRef = useRef(null);
      const lastQuestionKeyRef = useRef(null);
      const questionSwitchSeqRef = useRef(0);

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
        return bridge.onToggleAiDrawer(() => {
          aiAutoOpenedRef.current = false;
          setAiOpen(o => !o);
        });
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
            } else if (ev.kind === 'doc-updated') {
              refreshState(selectedQuizFile);
              showToast('AI 已实时刷新' + (ev.docKind === 'syllabus' ? '考点图谱' : '考前急救小抄'));
            } else if (ev.kind === 'material-uploaded') {
              refreshState(selectedQuizFile);
              showToast('已导入课件：' + (ev.fileName || ''));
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
      const activeQuestionKey = activeQ ? (courseSlug + '::' + activeQ.id) : null;

      // Auto-switch AI Tutor conversation on every question change (one dedicated conversation per question, no manual click needed)
      useEffect(() => {
        if (!activeQuestionKey) return;
        const ai = bridge && bridge.aiSession;
        if (!ai || typeof ai.reset !== 'function') return;
        const prevKey = lastQuestionKeyRef.current;
        if (prevKey === activeQuestionKey) return;
        if (prevKey == null && !aiOpen) return; // first open selects/restores the right conversation for the current question
        lastQuestionKeyRef.current = activeQuestionKey;
        const isSwitch = prevKey != null;
        const seq = ++questionSwitchSeqRef.current;
        const map = questionSessionMapRef.current || {};
        const savedSid = map[activeQuestionKey] || null;
        const syncSnap = () => { try { if (typeof ai.getSnapshot === 'function') setAiState(ai.getSnapshot()); } catch {} };
        (async () => {
          try {
            if (typeof ai.cancel === 'function') { try { await ai.cancel(); } catch {} }
            if (seq !== questionSwitchSeqRef.current) return;
            try { ai.reset(); } catch {}
            syncSnap();
            if (savedSid && typeof ai.openSession === 'function') {
              let ok = false;
              try { ok = await ai.openSession(savedSid); } catch {}
              if (seq !== questionSwitchSeqRef.current) return;
              if (!ok) {
                try { ai.reset(); } catch {}
                syncSnap();
              }
            }
            activeBoundQuestionKeyRef.current = activeQuestionKey;
            if (isSwitch && aiOpen) showToast(savedSid ? '已切回本题专属的 AI 助教对话' : '已自动为本题开启新的 AI 助教对话');
          } catch {
            activeBoundQuestionKeyRef.current = activeQuestionKey;
          }
        })();
      }, [activeQuestionKey, aiOpen, bridge.aiSession, courseSlug, showToast]);

      // Persist the active DSH session id under the question it belongs to
      useEffect(() => {
        const sid = aiState.sessionId;
        const key = activeBoundQuestionKeyRef.current;
        if (!sid || !key) return;
        const map = questionSessionMapRef.current || (questionSessionMapRef.current = {});
        if (map[key] === sid) return;
        map[key] = sid;
        try { localStorage.setItem(QUESTION_SESSION_STORAGE_KEY, JSON.stringify(map)); } catch {}
      }, [aiState.sessionId]);

      // Keep tablet cast open across ALL non-code questions (single / multi / fill / step); only close on code lab problems!
      useEffect(() => {
        if (!activeQ || activeQ.type === 'code') setCastSplitOpen(false);
      }, [activeQ && activeQ.id, activeQ && activeQ.type]);

      const activeIsCppSplit = !!(activeQ && activeQ.type === 'code');
      const activeIsCastSplit = !!(activeQ && activeQ.type !== 'code' && castSplitOpen);
      const activeHasSplit = activeIsCppSplit || activeIsCastSplit;
      const isRailPinned = prefs.sidebarMode === 'pinned' && !activeHasSplit;

      // Sync active question OR free tablet mode context to LAN Tablet Cast companion page
      useEffect(() => {
        if (!castSplitOpen && tab !== 'tablet' && !(castStatus && castStatus.running)) return;
        const payload = tab === 'tablet'
          ? {
              courseLabel: currentCourse ? currentCourse.label : courseSlug,
              questionId: 'FREE',
              topic: '无题模式（平板自带题目）',
              promptPreview: '',
            }
          : (activeQ ? {
              courseLabel: currentCourse ? currentCourse.label : courseSlug,
              questionId: activeQ.id,
              topic: activeQ.topic || '',
              promptPreview: String(activeQ.prompt || '').replace(/\s+/g, ' ').slice(0, 120),
            } : null);
        if (!payload) return;
        fetch(API_BASE + '/cast/context', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }).catch(() => {});
      }, [tab, activeQ && activeQ.id, castSplitOpen, castStatus && castStatus.running, currentCourse, courseSlug]);

      // Build Structured Current Page Context for In-Page AI Drawer
      const buildPageContext = useCallback(() => {
        if (tab === 'tablet') {
          const lines = ['[当前无题模式上下文]'];
          if (currentCourse) {
            lines.push('当前归属课程：' + currentCourse.label + '（目录 courses/' + currentCourse.slug + '，examFormat: ' + (currentCourse.examFormat || '卷面考试') + '）');
          }
          lines.push('当前模式：无题模式（无预设电脑题干）');
          lines.push('说明：题目、手写过程、PDF 讲义或演算草稿全部位于用户附带的平板投屏画面中。请直接识别图片内容并按用户指令进行逐行批改、20 秒急救讲解、给思路提示、转 Markdown/LaTeX 笔记，或在用户要求收错题时直接调用 finals_record_mistake 工具写入上述课程错题本。');
          return lines.join('\n');
        }
        const lines = ['[当前刷题页面上下文]'];
        if (currentCourse) lines.push('当前课程：' + currentCourse.label + '（' + (currentCourse.examFormat || '卷面考试') + '）');
        lines.push('当前视图：' + ({ drill: '刷题', tablet: '无题模式', learn: '速览', syllabus: '考点图谱', mistakes: '错题本', cheatsheet: '急救小抄' }[tab] || tab));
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

      const hasTabletLiveOrFrame = Boolean((castStatus && (castStatus.frame || (castStatus.nativeCapture && castStatus.nativeCapture.running))) || (liveCastCaptureRef.current && liveCastCaptureRef.current.hasContent));

      const contextSummary = useMemo(() => {
        if (tab === 'tablet') {
          return (currentCourse ? currentCourse.short : courseSlug) + ' · 无题模式' + (hasTabletLiveOrFrame ? '（自动附图）' : '（待连接）');
        }
        if (!activeQ) return (currentCourse ? currentCourse.short : courseSlug) + ' · ' + tab;
        const extra = activeQ.type === 'code'
          ? (activeA && activeA.judgeRes ? '（含代码与判题）' : '（含代码）')
          : (activeQ.type !== 'code' && castStatus && castStatus.frame ? '（含平板投屏图）' : '');
        return activeQ.id + ' ' + (activeQ.topic || '') + extra;
      }, [activeQ, activeA, castStatus, currentCourse, courseSlug, tab, hasTabletLiveOrFrame]);

      // Real-time vision capture: snapshot the freshest tablet / cast / saved pages automatically (no manual allow dialog)
      const captureLiveImageForAi = useCallback(async () => {
        let overrideDataUrl = null;
        try {
          if (liveCastCaptureRef.current && typeof liveCastCaptureRef.current.prepareSnapshot === 'function') {
            const snap = await liveCastCaptureRef.current.prepareSnapshot();
            if (snap && snap.ready) overrideDataUrl = snap.overrideDataUrl || null;
          } else if (castStatus && castStatus.nativeCapture && castStatus.nativeCapture.running) {
            try {
              const r = await fetch(API_BASE + '/capture/grade-snap', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ questionId: tab === 'tablet' ? 'FREE' : (activeQ ? activeQ.id : null), dataUrl: null }),
              });
              const d = await r.json().catch(() => null);
              if (!r.ok || !d || !d.ok) {
                // Fall through to the latest cached frame if a fresh native capture is unavailable.
              }
            } catch {}
          }
        } catch {}
        const rawPages = [];
        if (overrideDataUrl) {
          const m = String(overrideDataUrl).match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
          if (m) rawPages.push({ mediaType: m[1], base64: m[2], pageNumber: 1 });
        }
        if (!rawPages.length) {
          try {
            const fr = await fetch(API_BASE + '/cast/frame?format=json', { cache: 'no-store' });
            if (!fr.ok || fr.status === 204) return null;
            const fd = await fr.json();
            const pages = Array.isArray(fd.pages) && fd.pages.length
              ? fd.pages
              : (fd && fd.base64 ? [{ pageNumber: 1, mediaType: fd.mediaType || 'image/png', base64: fd.base64, savedPath: fd.meta && fd.meta.savedPath }] : []);
            pages.forEach(pg => rawPages.push(pg));
          } catch { return null; }
        }
        const imageParts = [];
        const imageDataUrls = [];
        const savedPaths = [];
        rawPages.forEach((pg, idx) => {
          if (!pg || !pg.base64) return;
          const mt = pg.mediaType || 'image/png';
          const pNum = pg.pageNumber || (idx + 1);
          imageParts.push({ mediaType: mt, data: pg.base64, name: 'live-' + (activeQ ? activeQ.id.toLowerCase() : 'tablet') + '-page-' + pNum + '.png' });
          imageDataUrls.push('data:' + mt + ';base64,' + pg.base64);
          if (pg.savedPath) savedPaths.push('第' + pNum + '页: ' + pg.savedPath);
        });
        if (!imageParts.length) return null;
        return { imageParts, imageDataUrls, savedPaths };
      }, [castStatus, tab, activeQ]);

      // Send message directly to In-Page AI Drawer (NEVER leaves the study panel!)
      const sendToInPageAi = useCallback(async (visiblePrompt, opts = {}) => {
        setAiOpen(true);
        const useCtx = opts.forceContext != null ? opts.forceContext : attachContext;
        const baseCtx = useCtx ? buildPageContext() : '';
        let extraCtx = opts.extraContext ? ('\n' + opts.extraContext) : '';
        let imageParts = Array.isArray(opts.imageParts) ? opts.imageParts.slice() : (opts.imagePart ? [opts.imagePart] : []);
        let imageDataUrls = Array.isArray(opts.imageDataUrls) ? opts.imageDataUrls.slice() : (opts.imageDataUrl ? [opts.imageDataUrl] : []);
        // 实时读图（默认常驻开启）：有平板/投屏/已存画面时自动附上最新图片，模型直接读图，无需逐次人工允许
        if (!imageParts.length && opts.autoLiveRead !== false && omfPrefs.get().autoReadLiveImage !== false && hasTabletLiveOrFrame) {
          let live = null;
          try { live = await captureLiveImageForAi(); } catch {}
          if (live && live.imageParts && live.imageParts.length) {
            imageParts = live.imageParts;
            imageDataUrls = live.imageDataUrls || [];
            extraCtx += '\n[实时读图] 已自动附上当前平板/投屏最新画面（共 ' + imageParts.length + ' 页）。用户已开启常驻读图授权，请直接读图分析，不要反问“是否允许读图”。' + (live.savedPaths && live.savedPaths.length ? ('\n[平板投屏画面本地备份]\n' + live.savedPaths.join('\n')) : '');
          }
        }
        const ctxPrefix = (baseCtx + extraCtx).trim();
        const wsRoot = wsState ? wsState.workspaceRoot : '';
        if (!bridge.aiSession || typeof bridge.aiSession.send !== 'function') {
          showToast('当前环境未检测到 DSH 会话服务');
          return;
        }
        await bridge.aiSession.send({
          visiblePrompt,
          contextPrefix: ctxPrefix,
          imageParts,
          imageDataUrls,
          title: opts.title || ('刷题助教 · ' + (currentCourse ? currentCourse.short : courseSlug)),
          workspaceRoot: wsRoot,
        });
      }, [attachContext, buildPageContext, wsState, bridge.aiSession, currentCourse, courseSlug, showToast, hasTabletLiveOrFrame, captureLiveImageForAi]);

      // Deep-link subscriber: receives navigation intents from DSH Main Chat Tool Cards, Selection Actions, File Context Menus, Document Preview & Shortcuts!
      const sendToInPageAiRef = useRef(sendToInPageAi);
      sendToInPageAiRef.current = sendToInPageAi;
      const refreshStateRef = useRef(refreshState);
      refreshStateRef.current = refreshState;
      useEffect(() => {
        if (!bridge.studioNav || typeof bridge.studioNav.subscribe !== 'function') return;
        const applyIntent = (intent) => {
          if (!intent) return;
          if (intent.courseSlug) setCourseSlug(intent.courseSlug);
          if (intent.tab) setTab(intent.tab);
          if (intent.quizFile) {
            refreshStateRef.current(intent.quizFile);
          } else if (intent.refresh) {
            refreshStateRef.current();
          }
          if (intent.openAi) {
            aiAutoOpenedRef.current = false;
            setAiOpen(true);
          }
          if (intent.toast) showToast(intent.toast);
          if (intent.aiPrompt) {
            setTimeout(() => {
              sendToInPageAiRef.current(intent.aiPrompt, {
                forceContext: false,
                title: intent.aiTitle || '刷题助教',
              });
            }, 80);
          }
        };
        const pending = bridge.studioNav.consumePending ? bridge.studioNav.consumePending() : null;
        if (pending) applyIntent(pending);
        return bridge.studioNav.subscribe(applyIntent);
      }, [bridge.studioNav, showToast]);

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

      const clearCastFrame = useCallback(async () => {
        await fetch(API_BASE + '/cast/frame', { method: 'DELETE' }).catch(() => {});
        await fetchCastStatus();
      }, [fetchCastStatus]);

      const pushLocalCastDataUrl = useCallback(async (dataUrl, source) => {
        const r = await fetch(API_BASE + '/cast/frame', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl, source: source || 'local', questionId: tab === 'tablet' ? 'FREE' : (activeQ ? activeQ.id : null) }),
        });
        if (!r.ok) throw new Error('上传画面失败');
        await fetchCastStatus();
      }, [tab, activeQ, fetchCastStatus]);

      const gradeTabletWithAi = useCallback(async (overrideDataUrl, customPrompt, customTitle) => {
        const isFreeMode = tab === 'tablet' || !activeQ;
        setCastGrading(true);
        try {
          const imageParts = [];
          const imageDataUrls = [];
          const savedPaths = [];
          const namePrefix = isFreeMode ? 'tablet-free' : activeQ.id.toLowerCase();
          if (overrideDataUrl) {
            const m = String(overrideDataUrl).match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
            if (m) {
              imageParts.push({ mediaType: m[1], data: m[2], name: namePrefix + '-page-1.png' });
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
              imageParts.push({ mediaType: mt, data: pg.base64, name: namePrefix + '-page-' + pNum + '.png' });
              imageDataUrls.push('data:' + mt + ';base64,' + pg.base64);
              if (pg.savedPath) savedPaths.push('第' + pNum + '页: ' + pg.savedPath);
            });
          }
          if (!imageParts.length) { showToast('未能提取平板图片'); return; }
          const pageHint = imageParts.length > 1 ? ('（共 ' + imageParts.length + ' 页，已按顺序全部附上）') : '';
          let visiblePrompt = customPrompt;
          if (!visiblePrompt) {
            if (isFreeMode) {
              visiblePrompt = '请直接识别我平板画面上的题目与手写内容' + pageHint + '：如果有手写解答请逐行批改、指出具体错误步骤并给出最简订正；如果画面只有原题或讲义，请用 20 秒急救法讲透核心考点与破题第一步。';
            } else if (activeQ.type === 'step') {
              visiblePrompt = '请逐行批改我平板上手写的这道大题（' + activeQ.id + ' ' + (activeQ.topic || '') + '）' + pageHint + '，对照评分细则给出每步得分、错因与订正提示。';
            } else {
              visiblePrompt = '请查看我平板上手写的演算草稿（' + activeQ.id + ' ' + (activeQ.topic || '') + '）' + pageHint + '，帮我核对推导过程、指出计算或思路问题，并对照题干给出最简订正提示。';
            }
          }
          await sendToInPageAi(visiblePrompt, {
            forceContext: true,
            extraContext: savedPaths.length ? ('[平板投屏画面全部页面本地备份]\n' + savedPaths.join('\n')) : '',
            imageParts,
            imageDataUrls,
            title: customTitle || (isFreeMode ? ('平板读图：' + (currentCourse ? currentCourse.short : courseSlug)) : ('平板判题：' + (activeQ.topic || activeQ.id))),
          });
        } finally {
          setCastGrading(false);
        }
      }, [tab, activeQ, currentCourse, courseSlug, sendToInPageAi, showToast]);

      // Free Tablet Mode helper: snaps latest live frame/pages before triggering any AI action!
      const runFreeTabletAiAction = useCallback(async (prompt, title) => {
        if (liveCastCaptureRef.current && typeof liveCastCaptureRef.current.prepareSnapshot === 'function') {
          const snap = await liveCastCaptureRef.current.prepareSnapshot();
          if (!snap.ready) {
            showToast(snap.error || '请先在左侧连接平板画面或粘贴图片');
            return;
          }
          await gradeTabletWithAi(snap.overrideDataUrl || null, prompt, title);
          return;
        }
        await gradeTabletWithAi(null, prompt, title);
      }, [gradeTabletWithAi, showToast]);

      // Smart In-Page AI Drawer send handler: in Free Tablet Mode, ANY typed prompt automatically attaches the live tablet screen!
      const handleDrawerSend = useCallback(async (text) => {
        if (tab === 'tablet' && attachContext && omfPrefs.get().autoReadLiveImage !== false) {
          if (liveCastCaptureRef.current && typeof liveCastCaptureRef.current.prepareSnapshot === 'function') {
            const snap = await liveCastCaptureRef.current.prepareSnapshot();
            if (snap.ready) {
              await gradeTabletWithAi(snap.overrideDataUrl || null, text, '平板助教：' + (currentCourse ? currentCourse.short : courseSlug));
              return;
            }
          } else if (castStatus && castStatus.frame) {
            await gradeTabletWithAi(null, text, '平板助教：' + (currentCourse ? currentCourse.short : courseSlug));
            return;
          }
        }
        await sendToInPageAi(text);
      }, [tab, attachContext, castStatus, currentCourse, courseSlug, gradeTabletWithAi, sendToInPageAi]);

      // Real-time Server-Sent Events (SSE) push stream from Host CastManager (0ms delay while writing!)
      useEffect(() => {
        if (!castSplitOpen && tab !== 'tablet' && !(castStatus && castStatus.running)) return;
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
              setCastStatus(prev => ({ ...(prev || {}), frame: payload.frame, gradeRequestedAt: payload.gradeRequestedAt }));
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
      }, [castSplitOpen, tab, castStatus && castStatus.running, fetchCastStatus, gradeTabletWithAi, showToast]);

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
      }, [tab, currentCourse, courseSlug, activeQ, castStatus, gradeTabletWithAi, runFreeTabletAiAction, sendToInPageAi]);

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
                  activeQ.type !== 'code' ? h('button', {
                    className: 'omf-btn omf-btn-sm ' + (castSplitOpen ? 'omf-btn-brand' : ''),
                    onClick: () => setCastSplitOpen(o => !o),
                    title: '打开/收起平板投屏（支持 USB 直连、局域网无线直采、投影窗口捕获与扫码手写纸）',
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

            // Step big question
            activeQ.type === 'step' ? h('div', { style: { marginTop: 14 } },
              h('textarea', {
                className: 'omf-textarea',
                placeholder: '可在纸/平板上手写推导（点上方「平板投屏」即可接入并让 AI 读图判题），或在此简要记录草稿结论...',
                value: activeA.value || '',
                onChange: (e) => updateA(activeQ.id, { value: e.target.value }),
              }),
              !activeRevealed && !isExamMode ? h('div', { style: { marginTop: 9, display: 'flex', gap: 8, flexWrap: 'wrap' } },
                h('button', { className: 'omf-btn omf-btn-cta', onClick: () => updateA(activeQ.id, (cur) => evaluate(activeQ, { ...cur, checked: true, showEmergency: true })) }, '核对步骤分')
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
          activeIsCastSplit
            ? h('div', { ref: castSplitRef, className: 'omf-cast-split' },
                  h('div', { className: 'omf-ide-left', style: { width: castLeftPct + '%', flexShrink: 0, borderRight: 'none' } }, problemBody),
                  h('div', {
                    className: 'omf-mx-vsplit',
                    title: '左右拖拽自由调整题目区与投屏窗口占比',
                    onMouseDown: (e) => {
                      e.preventDefault();
                      const shell = castSplitRef.current;
                      if (!shell) return;
                      const rect = shell.getBoundingClientRect();
                      const onMove = (me) => {
                        const pct = ((me.clientX - rect.left) / rect.width) * 100;
                        updateCastLeftPct(pct);
                      };
                      const onUp = () => {
                        window.removeEventListener('mousemove', onMove);
                        window.removeEventListener('mouseup', onUp);
                      };
                      window.addEventListener('mousemove', onMove);
                      window.addEventListener('mouseup', onUp);
                    },
                  }),
                  h('div', { style: { flex: 1, minWidth: 260, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' } },
                    h(TabletCastWorkbench, {
                      castStatus,
                      questionId: activeQ.id,
                      questionType: activeQ.type,
                      platform: wsState && wsState.platform,
                      castLeftPct,
                      onSetCastLeftPct: updateCastLeftPct,
                      onStartLan: startLanCast,
                      onStopLan: stopLanCast,
                      onUsbDirect: setupUsbDirect,
                      onSelectIp: selectCastIp,
                      onClearFrame: clearCastFrame,
                      onPushLocalDataUrl: pushLocalCastDataUrl,
                      onGradeWithAi: gradeTabletWithAi,
                      onClose: () => setCastSplitOpen(false),
                      showToast, grading: castGrading,
                    })
                  )
                )
              : h('div', { className: 'omf-stage-scroll' }, h('div', { className: 'omf-stage-inner' }, problemBody))
        );
      }

      // ===== Standalone Question-Free Tablet Cast Tab =====
      function renderTabletTab() {
        return h('div', { className: 'omf-free-cast-shell' },
          h(TabletCastWorkbench, {
            castStatus,
            questionId: 'FREE',
            questionType: 'free',
            freeMode: true,
            liveCaptureRef: liveCastCaptureRef,
            platform: wsState && wsState.platform,
            onStartLan: startLanCast,
            onStopLan: stopLanCast,
            onUsbDirect: setupUsbDirect,
            onSelectIp: selectCastIp,
            onClearFrame: clearCastFrame,
            onPushLocalDataUrl: pushLocalCastDataUrl,
            onGradeWithAi: (overrideDataUrl) => gradeTabletWithAi(overrideDataUrl),
            showToast,
            grading: castGrading,
          })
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
        if (tab === 'tablet' && Array.from(e.dataTransfer.items || []).some(it => it.type && it.type.startsWith('image/'))) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setDropActive(true);
      };
      const onRootDragOver = (e) => {
        if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
        if (tab === 'tablet' && Array.from(e.dataTransfer.items || []).some(it => it.type && it.type.startsWith('image/'))) return;
        e.preventDefault();
      };
      const onRootDragLeave = (e) => {
        if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDropActive(false);
      };
      const onRootDrop = (e) => {
        if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
        if (tab === 'tablet' && Array.from(e.dataTransfer.files).every(f => f.type && f.type.startsWith('image/'))) {
          dragDepthRef.current = 0;
          setDropActive(false);
          return;
        }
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
          ),

          h('div', { className: 'omf-top-right' },
            // Universal Tablet Cast quick button for ALL non-code questions (single / multi / fill / step)!
            tab === 'drill' && activeQ && activeQ.type !== 'code'
              ? h('button', {
                  className: 'omf-btn omf-btn-sm ' + (castSplitOpen ? 'omf-btn-brand' : 'omf-btn-ghost'),
                  onClick: () => setCastSplitOpen(o => !o),
                  title: '打开/收起平板投屏（支持选择/填空/大题演算草稿投屏与 AI 读图判题）',
                }, h(Icon, { name: 'tablet', size: 13 }), '投屏')
              : null,
            h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: () => refreshState(selectedQuizFile), title: '刷新题库与文件' }, h(Icon, { name: 'refresh', size: 13 })),
            bridge.toggleSidebar ? h('button', { className: 'omf-btn omf-btn-sm omf-btn-ghost', onClick: bridge.toggleSidebar, title: '折叠左侧栏进入全屏专注' }, h(Icon, { name: 'focus', size: 13 })) : null,
            h('button', {
              className: 'omf-btn omf-btn-sm ' + (aiOpen ? 'omf-btn-brand' : ''),
              onClick: () => { aiAutoOpenedRef.current = false; setAiOpen(o => !o); },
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
              : tab === 'tablet' ? renderTabletTab()
              : tab === 'learn' ? renderLearnTab()
              : tab === 'syllabus' ? renderSyllabusTab()
              : tab === 'mistakes' ? renderDocTab('mistakes')
              : renderDocTab('cheatsheet')
          ),

          aiOpen ? h(InPageAiDrawer, {
            aiState,
            freeTabletMode: tab === 'tablet',
            attachContext, setAttachContext,
            contextSummary,
            quickChips: drawerQuickChips,
            onSend: handleDrawerSend,
            onCancel: () => bridge.aiSession && bridge.aiSession.cancel && bridge.aiSession.cancel(),
            onReset: () => { if (bridge.aiSession && bridge.aiSession.reset) bridge.aiSession.reset(); showToast('已开启新的页内助教对话'); },
            onSwitchSession: (sid) => {
              if (bridge.aiSession && bridge.aiSession.openSession) {
                bridge.aiSession.openSession(sid).then(ok => {
                  if (ok) showToast('已切换历史刷题对话');
                });
              }
            },
            onClose: () => { aiAutoOpenedRef.current = false; setAiOpen(false); },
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
            onAnswerQuestion: (answers) => {
              if (bridge.aiSession && bridge.aiSession.answerQuestion) {
                bridge.aiSession.answerQuestion(answers);
              }
            },
            onDismissQuestion: () => {
              if (bridge.aiSession && bridge.aiSession.dismissQuestion) {
                bridge.aiSession.dismissQuestion();
              }
            },
            autoReadLive: prefs.autoReadLiveImage !== false,
            onToggleAutoRead: () => {
              const next = omfPrefs.get().autoReadLiveImage === false;
              omfPrefs.set({ autoReadLiveImage: next });
              showToast(next ? '已开启实时读图：提问自动附带当前平板/投屏画面，无需逐次确认' : '已关闭实时读图');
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

      // Observe global DSH catalog, pending tool approvals/questions & session list for history switcher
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
        try {
          const sessions = ctx.get('sessions');
          if (sessions && sessions.list && typeof sessions.list.subscribe === 'function') {
            globalUnsubs.push(sessions.list.subscribe(notify));
          }
        } catch {}
      };
      attachGlobalObservers();

      function loadSavedSessionsMeta() {
        try {
          const raw = JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY) || 'null');
          if (raw && typeof raw === 'object') {
            return {
              lastSessionId: typeof raw.lastSessionId === 'string' ? raw.lastSessionId : null,
              ids: Array.isArray(raw.ids) ? raw.ids.filter(x => typeof x === 'string') : [],
            };
          }
        } catch {}
        return { lastSessionId: null, ids: [] };
      }

      function saveSessionMeta(sessionId, clearLast) {
        const cur = loadSavedSessionsMeta();
        if (clearLast) {
          cur.lastSessionId = null;
        } else if (sessionId) {
          cur.lastSessionId = sessionId;
          cur.ids = [sessionId, ...cur.ids.filter(x => x !== sessionId)].slice(0, 16);
        }
        try { localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(cur)); } catch {}
      }

      function readRecentStudySessions() {
        try {
          const sessions = ctx.get('sessions');
          const snap = sessions && sessions.list && typeof sessions.list.getSnapshot === 'function'
            ? sessions.list.getSnapshot()
            : null;
          if (!snap) return [];
          const rawList = Array.isArray(snap.items)
            ? snap.items
            : (snap.byId && typeof snap.byId === 'object' ? Object.values(snap.byId) : []);
          const saved = loadSavedSessionsMeta();
          const savedSet = new Set(saved.ids);
          const studyRe = /^(刷题|平板|无题|精讲|代码审查|卷面|生成刷题|错题|划词|AI\s*助教)/;
          const out = [];
          for (const item of rawList) {
            if (!item || item.removed || item.archived) continue;
            const sid = item.sessionId || item.id;
            if (!sid) continue;
            const title = String(item.displayTitle || item.title || '').trim();
            if (!savedSet.has(sid) && !studyRe.test(title)) continue;
            out.push({
              sessionId: sid,
              title: title || ('刷题对话 ' + String(sid).slice(0, 6)),
              updatedAt: Number(item.updatedAt || item.createdAt || 0),
            });
          }
          out.sort((a, b) => b.updatedAt - a.updatedAt);
          return out.slice(0, 12);
        } catch {
          return [];
        }
      }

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

      function readPendingInteraction(sessionId) {
        if (!sessionId) return null;
        try {
          const uiSession = ctx.get('uiSession');
          const snap = uiSession && uiSession.pendingInteractions && uiSession.pendingInteractions.getSnapshot();
          if (!snap) return null;
          return typeof snap.get === 'function' ? snap.get(sessionId) : snap[sessionId];
        } catch {}
        return null;
      }

      function readPendingApproval(sessionId) {
        const item = readPendingInteraction(sessionId);
        if (item && item.kind === 'approval' && item.answerable) return item;
        return null;
      }

      function readPendingQuestion(sessionId) {
        const item = readPendingInteraction(sessionId);
        if (item && (item.kind === 'question' || item.kind === 'plan-review') && Array.isArray(item.questions) && item.questions.length) {
          return item;
        }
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
        const pendingQuestion = readPendingQuestion(sessionId);
        const recentSessions = readRecentStudySessions();
        return {
          messages, running, streamingText, streamingReasoning, streamingTools, error, sessionId,
          models: modelState.models,
          currentModel: modelState.currentModel,
          recentSessions,
          pendingApproval: pendingApproval ? {
            key: pendingApproval.key,
            toolName: pendingApproval.toolName,
            reason: pendingApproval.reason,
            displayReason: pendingApproval.displayReason,
          } : null,
          pendingQuestion: pendingQuestion ? {
            key: pendingQuestion.key,
            kind: pendingQuestion.kind,
            questions: pendingQuestion.questions,
          } : null,
        };
      }

      let restoredOnce = false;
      let restoreBusy = false;

      async function bindExistingSession(sessionId) {
        const sessions = ctx.get('sessions');
        if (!sessions || typeof sessions.retain !== 'function' || !sessionId) return false;
        if (binding && binding.sessionId === sessionId) return true;
        unsubs.forEach(fn => { try { fn(); } catch {} });
        unsubs = [];
        if (modelDirUnsub) { try { modelDirUnsub(); } catch {} modelDirUnsub = null; }
        modelDirectory = null;
        if (ref) { try { ref.release(); } catch {} ref = null; }
        binding = null;
        localEchoes = [];
        lastLocalError = null;
        try {
          ref = sessions.retain(sessionId, { source: 'oh-my-finals', connection: true });
          binding = await ref.ready;
          attachSessionModelDirectory(sessionId);
          unsubs = [
            binding.session.subscribe(notify),
            binding.eventSource.subscribe(notify),
          ];
          saveSessionMeta(sessionId, false);
          notify();
          return true;
        } catch {
          if (ref) { try { ref.release(); } catch {} ref = null; }
          binding = null;
          notify();
          return false;
        }
      }

      async function restoreLastSession() {
        if (restoredOnce || restoreBusy || binding) return false;
        restoredOnce = true;
        const saved = loadSavedSessionsMeta();
        if (!saved.lastSessionId) return false;
        const list = readRecentStudySessions();
        if (list.length > 0 && !list.some(s => s.sessionId === saved.lastSessionId)) {
          saveSessionMeta(null, true);
          return false;
        }
        restoreBusy = true;
        try { return await bindExistingSession(saved.lastSessionId); }
        finally { restoreBusy = false; }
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
        saveSessionMeta(sessionId, false);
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
        restoredOnce = true;
        saveSessionMeta(null, true);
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

      async function answerQuestion(answers) {
        const sid = binding ? binding.sessionId : null;
        const pending = readPendingQuestion(sid);
        if (pending && typeof pending.answer === 'function') {
          try { await pending.answer({ answers }); } catch {}
          notify();
        }
      }

      async function dismissQuestion() {
        const sid = binding ? binding.sessionId : null;
        const pending = readPendingQuestion(sid);
        if (pending && typeof pending.dismiss === 'function') {
          try { await pending.dismiss(); } catch {}
          notify();
        }
      }

      function dispose() {
        unsubs.forEach(fn => { try { fn(); } catch {} });
        unsubs = [];
        if (modelDirUnsub) { try { modelDirUnsub(); } catch {} modelDirUnsub = null; }
        modelDirectory = null;
        if (ref) { try { ref.release(); } catch {} ref = null; }
        binding = null;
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
        openSession: bindExistingSession,
        restoreLastSession,
        selectModel,
        answerApproval,
        answerQuestion,
        dismissQuestion,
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
      const isAutoOpen = prefs.autoOpenOnLaunch !== false;
      const courses = (ws && Array.isArray(ws.courses)) ? ws.courses : [];
      const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || '');

      return h('div', { className: 'omf-set-sec' },
        h('div', { className: 'omf-set-card' },
          h('div', { className: 'omf-set-row' },
            h('div', null,
              h('div', { className: 'omf-set-title' }, '启动 DeepSeek Harness 时自动进入「刷题」'),
              h('div', { className: 'omf-set-desc' }, '关闭后启动默认停留在主对话首页，随时按 ' + (isMac ? '⌘⇧F' : 'Ctrl+Shift+F') + ' 或点左侧图标进入')
            ),
            h('button', {
              className: 'omf-switch-btn' + (isAutoOpen ? ' on' : ''),
              onClick: () => omfPrefs.set({ autoOpenOnLaunch: !isAutoOpen }),
            }, h('span', { className: 'omf-switch-track' }, h('span', { className: 'omf-switch-thumb' })))
          ),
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
              h('span', { style: { color: 'var(--dsw-alias-label-secondary, #9ea3ad)' } }, '原生斜杠与全局快捷键'),
              h('strong', null, '/finals · ' + (isMac ? '⌘⇧F / ⌘⇧U / ⌘⇧L' : 'Ctrl+Shift+F / U / L'))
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

    // ===== Native DSH Tool Call Cards (tool.call.toolview inside Main Chat & Sidechat!) =====
    function parseToolResultJson(block) {
      if (!block || !('kind' in block) || block.isError) return null;
      const content = Array.isArray(block.content) ? block.content : [];
      const raw = content.map(c => (c && c.type === 'text' ? c.text : '')).join('\n').trim();
      if (!raw) return null;
      try { return JSON.parse(raw); } catch { return null; }
    }

    function readToolArgs(block) {
      if (!block) return {};
      if (block.args && typeof block.args === 'object') return block.args;
      const raw = (block.call && block.call.argsRaw) || block.argsRaw || '';
      if (typeof raw === 'string' && raw.trim().startsWith('{')) {
        try { return JSON.parse(raw); } catch {}
      }
      return {};
    }

    function FinalsPublishQuizCard(props) {
      useEffect(() => { ensureAssets(); }, []);
      const openStudioWith = props && props.openStudioWith;
      const block = props && props.block;
      const settled = Boolean(block && ('kind' in block));
      const isErr = Boolean(settled && block.isError);
      const args = readToolArgs(block);
      const res = parseToolResultJson(block);
      const quizTitle = (res && res.title) || (args && args.quiz && args.quiz.title) || (args && args.slug) || '新刷题集';
      const cSlug = (res && res.courseSlug) || (args && args.courseSlug) || 'coa';
      const qCnt = (res && res.questionCount) || (args && args.quiz && Array.isArray(args.quiz.questions) ? args.quiz.questions.length : 0);
      const pts = (res && res.totalPoints) || 0;
      const quizFile = res && res.quizFile;

      return h('div', { className: 'omf-dsh-card' },
        h('div', { className: 'omf-dsh-card-top' },
          h('div', { className: 'omf-dsh-card-title' },
            h(Icon, { name: 'sidebar-glyph', size: 14 }),
            h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, quizTitle),
            h('span', { className: 'omf-dsh-badge ' + (isErr ? 'err' : (settled ? 'ok' : '')) },
              isErr ? '发布失败' : (settled ? '已推送刷题台' : '生成验题中...')
            )
          ),
          settled && !isErr && quizFile && openStudioWith ? h('button', {
            className: 'omf-dsh-cta',
            onClick: () => openStudioWith({ courseSlug: cSlug, tab: 'drill', quizFile }),
          }, '立即开始刷题', h(Icon, { name: 'right', size: 12 })) : null
        ),
        h('div', { className: 'omf-dsh-card-meta' },
          h('span', null, '科目：' + cSlug),
          qCnt > 0 ? h('span', null, '· 共 ' + qCnt + ' 题') : null,
          pts > 0 ? h('span', null, '· ' + pts + ' 分') : null,
          isErr ? h('span', { style: { color: 'var(--dsw-alias-state-error-primary, #f25a5a)' } }, '请检查科目卷面/上机约束或 C++17 编译报错') : null
        )
      );
    }

    function FinalsRecordMistakeCard(props) {
      useEffect(() => { ensureAssets(); }, []);
      const openStudioWith = props && props.openStudioWith;
      const block = props && props.block;
      const settled = Boolean(block && ('kind' in block));
      const isErr = Boolean(settled && block.isError);
      const args = readToolArgs(block);
      const res = parseToolResultJson(block);
      const cSlug = (res && res.courseSlug) || (args && args.courseSlug) || 'coa';
      const cLabel = (res && (res.courseShort || res.courseLabel)) || cSlug;
      const added = (res && Number(res.addedCount)) || 0;
      const updated = (res && Number(res.updatedCount)) || 0;
      const missedList = Array.isArray(args && args.missed) ? args.missed : [];

      return h('div', { className: 'omf-dsh-card' },
        h('div', { className: 'omf-dsh-card-top' },
          h('div', { className: 'omf-dsh-card-title' },
            h(Icon, { name: 'save', size: 14 }),
            h('span', null, '错题已同步 · ' + cLabel),
            h('span', { className: 'omf-dsh-badge ' + (isErr ? 'err' : (settled ? 'warn' : '')) },
              isErr ? '写入失败' : (settled ? ('新增 ' + added + (updated > 0 ? (' / 更新 ' + updated) : '')) : '写入错题本...')
            )
          ),
          settled && !isErr && openStudioWith ? h('button', {
            className: 'omf-dsh-cta subtle',
            onClick: () => openStudioWith({ courseSlug: cSlug, tab: 'mistakes', refresh: true }),
          }, '查看错题本', h(Icon, { name: 'right', size: 12 })) : null
        ),
        missedList.length > 0 ? h('div', { className: 'omf-dsh-card-meta' },
          missedList.slice(0, 3).map((m, i) => h('span', { key: i, className: 'omf-dsh-badge' }, (m && (m.topic || m.id)) || '错题'))
        ) : null
      );
    }

    function FinalsUpdateDocCard(props) {
      useEffect(() => { ensureAssets(); }, []);
      const openStudioWith = props && props.openStudioWith;
      const block = props && props.block;
      const settled = Boolean(block && ('kind' in block));
      const isErr = Boolean(settled && block.isError);
      const args = readToolArgs(block);
      const res = parseToolResultJson(block);
      const cSlug = (res && res.courseSlug) || (args && args.courseSlug) || 'coa';
      const cLabel = (res && (res.courseLabel || res.courseShort)) || cSlug;
      const kind = (res && res.docKind) || (args && args.docKind) || 'cheatsheet';
      const isSyl = kind === 'syllabus';

      return h('div', { className: 'omf-dsh-card' },
        h('div', { className: 'omf-dsh-card-top' },
          h('div', { className: 'omf-dsh-card-title' },
            h(Icon, { name: 'sparkles', size: 14 }),
            h('span', null, cLabel + ' · ' + (isSyl ? '考点图谱' : '考前急救小抄')),
            h('span', { className: 'omf-dsh-badge ' + (isErr ? 'err' : (settled ? 'ok' : '')) },
              isErr ? '更新失败' : (settled ? '已热更新' : '写入中...')
            )
          ),
          settled && !isErr && openStudioWith ? h('button', {
            className: 'omf-dsh-cta subtle',
            onClick: () => openStudioWith({ courseSlug: cSlug, tab: isSyl ? 'syllabus' : 'cheatsheet', refresh: true }),
          }, isSyl ? '打开考点图谱' : '打开急救小抄', h(Icon, { name: 'right', size: 12 })) : null
        )
      );
    }

    function FinalsStatusToolCard(props) {
      useEffect(() => { ensureAssets(); }, []);
      const openStudioWith = props && props.openStudioWith;
      const block = props && props.block;
      const settled = Boolean(block && ('kind' in block));
      const res = parseToolResultJson(block);
      const courses = (res && Array.isArray(res.courses)) ? res.courses : [];
      const pending = (res && Number(res.totalPendingMistakes)) || 0;

      return h('div', { className: 'omf-dsh-card' },
        h('div', { className: 'omf-dsh-card-top' },
          h('div', { className: 'omf-dsh-card-title' },
            h(Icon, { name: 'sidebar-glyph', size: 14 }),
            h('span', null, '期末刷题进度总览'),
            settled ? h('span', { className: 'omf-dsh-badge ' + (pending > 0 ? 'warn' : 'ok') },
              pending > 0 ? ('待复测错题 ' + pending + ' 道') : '暂无待复测错题'
            ) : h('span', { className: 'omf-dsh-badge' }, '读取中...')
          ),
          settled && openStudioWith ? h('button', {
            className: 'omf-dsh-cta subtle',
            onClick: () => openStudioWith({ tab: 'drill' }),
          }, '进入刷题台', h(Icon, { name: 'right', size: 12 })) : null
        ),
        courses.length > 0 ? h('div', { className: 'omf-dsh-status-grid' },
          courses.map(c => {
            const p = (c.mistakeCounts && c.mistakeCounts.pending) || 0;
            const cd = c.daysUntilExam != null && c.daysUntilExam >= 0 ? ('距考 ' + c.daysUntilExam + ' 天') : '';
            return h('button', {
              key: c.slug,
              className: 'omf-dsh-status-cell',
              onClick: () => openStudioWith && openStudioWith({ courseSlug: c.slug, tab: p > 0 ? 'mistakes' : 'drill' }),
            },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 } },
                h('strong', { style: { fontSize: 12.5 } }, c.short || c.slug),
                cd ? h('span', { style: { fontSize: 10.5, color: 'var(--dsw-alias-state-warn-primary, #f7ad31)' } }, cd) : null
              ),
              h('span', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary, #9ea3ad)' } },
                '题集 ' + ((c.quizzes && c.quizzes.length) || 0) + ' · 待复测 ' + p
              )
            );
          })
        ) : null
      );
    }

    // ===== Native Main Chat Floating Selection Actions (conversation.chat.selection-actions) =====
    function FinalsSelectionActions(props) {
      useEffect(() => { ensureAssets(); }, []);
      const readText = props && props.readText;
      const clearSelection = props && props.clearSelection;
      const dismiss = props && props.dismiss;
      const onQuickMistake = props && props.onQuickMistake;
      const onDrillVariant = props && props.onDrillVariant;

      const handleClip = async () => {
        const text = typeof readText === 'function' ? readText() : null;
        if (!text || !String(text).trim()) { if (dismiss) dismiss(); return; }
        if (clearSelection) clearSelection();
        if (dismiss) dismiss();
        if (onQuickMistake) await onQuickMistake(String(text).trim());
      };

      const handleVariant = () => {
        const text = typeof readText === 'function' ? readText() : null;
        if (!text || !String(text).trim()) { if (dismiss) dismiss(); return; }
        if (clearSelection) clearSelection();
        if (dismiss) dismiss();
        if (onDrillVariant) onDrillVariant(String(text).trim());
      };

      return h('span', { className: 'omf-dsh-sel-group' },
        h('button', {
          type: 'button',
          className: 'omf-dsh-sel-btn',
          title: '将选中内容一键存入当前科目错题本',
          onPointerDown: (e) => e.preventDefault(),
          onClick: handleClip,
        }, h(Icon, { name: 'save', size: 12 }), '记错题'),
        h('button', {
          type: 'button',
          className: 'omf-dsh-sel-btn',
          title: '跳到刷题工作台，让 AI 针对选中内容出一道变式题',
          onPointerDown: (e) => e.preventDefault(),
          onClick: handleVariant,
        }, h(Icon, { name: 'sparkles', size: 12 }), '出变式')
      );
    }

    // ===== Native New-Chat Hero Study Pill (conversation.hero.options) =====
    function FinalsHeroStudyChip(props) {
      const liveStore = props && props.liveStore;
      const openStudioWith = props && props.openStudioWith;
      const [ws, setWs] = useState(() => liveStore ? liveStore.get() : null);

      useEffect(() => {
        ensureAssets();
        if (!liveStore) return;
        setWs(liveStore.get());
        return liveStore.subscribe(setWs);
      }, [liveStore]);

      const pending = (ws && Number(ws.totalPendingMistakes)) || 0;
      const courses = (ws && Array.isArray(ws.courses)) ? ws.courses : [];
      const nearest = courses
        .filter(c => typeof c.daysUntilExam === 'number' && c.daysUntilExam >= 0)
        .sort((a, b) => a.daysUntilExam - b.daysUntilExam)[0];

      const label = pending > 0
        ? ('刷题 · 待斩 ' + pending + ' 题')
        : (nearest ? ('刷题 · ' + nearest.short + ' 距考 ' + nearest.daysUntilExam + ' 天') : '进入刷题');

      return h('div', { className: 'omf-dsh-hero-wrap' },
        h('button', {
          type: 'button',
          className: 'omf-dsh-hero-btn',
          onClick: () => openStudioWith && openStudioWith({ tab: pending > 0 ? 'mistakes' : 'drill', courseSlug: nearest ? nearest.slug : undefined }),
          title: '进入 oh-my-finals 刷题工作台 (⌘⇧F)',
        },
          h(Icon, { name: 'sidebar-glyph', size: 13 }),
          h('span', null, label)
        ),
        h('button', {
          type: 'button',
          className: 'omf-dsh-hero-btn',
          onClick: () => openStudioWith && openStudioWith({ tab: 'tablet' }),
          title: '直达无题模式：平板自带题目投屏批改 (⌘⇧U)',
        },
          h(Icon, { name: 'tablet', size: 13 }),
          h('span', null, '无题')
        )
      );
    }

    // ===== Native Document Preview Header Action (sidebar.right.tab.document.actions) =====
    function parseQuizRelFromAbsPath(absPath) {
      const norm = String(absPath || '').replace(/\\/g, '/');
      const m = norm.match(/(?:^|\/)(courses\/([a-z0-9-]+)\/mocks\/[^/]+\.json)$/i);
      return m ? { quizFile: m[1], courseSlug: m[2] } : null;
    }

    const IMPORTABLE_DOC_EXT_RE = /\.(pdf|pptx?|docx?|md|txt|png|jpe?g|webp|csv)$/i;

    function FinalsDocumentToolbarAction(props) {
      useEffect(() => { ensureAssets(); }, []);
      const absPath = props && props.absolutePath;
      const onImportFile = props && props.onImportFile;
      const openStudioWith = props && props.openStudioWith;
      const [busy, setBusy] = useState(false);

      if (!absPath) return null;
      const quizMatch = parseQuizRelFromAbsPath(absPath);
      if (quizMatch) {
        return h('button', {
          type: 'button',
          className: 'omf-dsh-doc-btn',
          onClick: () => openStudioWith && openStudioWith({ courseSlug: quizMatch.courseSlug, tab: 'drill', quizFile: quizMatch.quizFile }),
          title: '在「刷题」工作台中交互式作答这套题集',
        }, h(Icon, { name: 'sidebar-glyph', size: 12 }), '开始刷这套题');
      }

      const norm = String(absPath).replace(/\\/g, '/');
      if (!IMPORTABLE_DOC_EXT_RE.test(norm) || /\/courses\/[a-z0-9-]+\/materials\//i.test(norm)) {
        return null;
      }

      return h('button', {
        type: 'button',
        className: 'omf-dsh-doc-btn',
        disabled: busy,
        onClick: async () => {
          if (busy || !onImportFile) return;
          setBusy(true);
          try { await onImportFile(absPath); }
          finally { setBusy(false); }
        },
        title: '复制到当前科目 materials/ 供刷题工作台一键建图出题',
      }, h(Icon, { name: 'upload', size: 12 }), busy ? '导入中...' : '导入刷题');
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

      // Deep-link Navigation Bridge (powers Tool Cards, Selection Actions, File Menus, Hero Chip & Shortcuts!)
      let pendingNavIntent = null;
      const navListeners = new Set();
      const studioNav = {
        subscribe(fn) { navListeners.add(fn); return () => navListeners.delete(fn); },
        consumePending() {
          const p = pendingNavIntent;
          pendingNavIntent = null;
          return p;
        },
        dispatch(intent) {
          if (navListeners.size > 0) {
            navListeners.forEach(fn => { try { fn(intent); } catch {} });
          } else {
            pendingNavIntent = intent;
          }
        },
      };

      const notifyHostToast = (message, ok = true) => {
        try {
          const cm = ctx.get('contextMenus');
          if (cm && typeof cm.notify === 'function') {
            cm.notify(message, ok);
            return true;
          }
        } catch {}
        return false;
      };

      const openStudioWith = (intent) => {
        try { ctx.layout.selectPanel(PANEL_ID); } catch {}
        if (intent) studioNav.dispatch(intent);
      };

      const getActiveCourseInfo = () => {
        const slug = omfPrefs.get().activeCourseSlug || 'coa';
        const ws = liveStore.get();
        const found = ws && Array.isArray(ws.courses) ? ws.courses.find(c => c.slug === slug) : null;
        return { slug, short: (found && found.short) || slug, label: (found && found.label) || slug };
      };

      const importLocalFileToActiveCourse = async (absPath) => {
        const cur = getActiveCourseInfo();
        try {
          const r = await fetch(API_BASE + '/import-local-file', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ courseSlug: cur.slug, sourcePath: absPath }),
          });
          const data = await r.json();
          if (!r.ok || !data.ok) throw new Error((data && data.error) || '导入失败');
          liveStore.refresh();
          const msg = '已导入「' + data.fileName + '」到 ' + (data.courseShort || cur.short) + ' 课件库';
          if (!notifyHostToast(msg, true)) openStudioWith({ courseSlug: cur.slug, tab: 'syllabus', refresh: true, toast: msg });
          return true;
        } catch (err) {
          notifyHostToast('导入课件失败：' + (err && err.message ? err.message : String(err)), false);
          return false;
        }
      };

      const quickMistakeFromChatSelection = async (text) => {
        const cur = getActiveCourseInfo();
        try {
          const r = await fetch(API_BASE + '/quick-mistake', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ courseSlug: cur.slug, text }),
          });
          const data = await r.json();
          if (!r.ok || !data.ok) throw new Error((data && data.error) || '收藏失败');
          liveStore.refresh();
          notifyHostToast('已记入「' + (data.courseShort || cur.short) + '」错题本：' + (data.topic || ''), true);
        } catch (err) {
          notifyHostToast('记错题失败：' + (err && err.message ? err.message : String(err)), false);
        }
      };

      const drillVariantFromChatSelection = (text) => {
        const cur = getActiveCourseInfo();
        const excerpt = text.length > 800 ? (text.slice(0, 800) + '...') : text;
        openStudioWith({
          courseSlug: cur.slug,
          tab: 'drill',
          openAi: true,
          aiTitle: '划词变式题 · ' + cur.short,
          aiPrompt: '请针对我刚才在主对话中划词选中的这段知识点/解析，为课程「' + cur.label + '」出一道同考点微调变式题考考我（先不要公布答案，等我作答；如果需要，也可以直接调用 `finals_publish_quiz` 推到左侧刷题区）：\n\n> ' + excerpt.replace(/\n/g, '\n> '),
        });
      };

      ctx.on('dispose', () => {
        aiSession.dispose();
        liveStore.dispose();
        aiDrawerToggleListeners.clear();
        navListeners.clear();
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
        studioNav,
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
          if (omfPrefs.get().autoOpenOnLaunch !== false) {
            setTimeout(() => { try { ctx.layout.selectPanel(PANEL_ID); } catch (_e) {} }, 120);
          }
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

      // Native DSH Main Chat Custom Tool Call Cards (renders interactive cards for our 4 tools!)
      ctx.slots.inject('tool.call.toolview', function* () {
        yield ctx.slots.register({
          name: 'tool.call.toolview',
          key: 'finals_publish_quiz',
          inject: () => ({ openStudioWith }),
        }, FinalsPublishQuizCard);
        yield ctx.slots.register({
          name: 'tool.call.toolview',
          key: 'finals_record_mistake',
          inject: () => ({ openStudioWith }),
        }, FinalsRecordMistakeCard);
        yield ctx.slots.register({
          name: 'tool.call.toolview',
          key: 'finals_update_doc',
          inject: () => ({ openStudioWith }),
        }, FinalsUpdateDocCard);
        yield ctx.slots.register({
          name: 'tool.call.toolview',
          key: 'finals_get_status',
          inject: () => ({ openStudioWith }),
        }, FinalsStatusToolCard);
      });

      // Native DSH Main Chat Text-Selection Floating Pill ("记错题" & "出变式" right beside "引用"!)
      ctx.slots.inject('conversation.chat.selection-actions', () => ctx.slots.register({
        name: 'conversation.chat.selection-actions',
        id: 'oh-my-finals.selection',
        order: 60,
        label: () => '刷题划词',
        inject: () => ({
          onQuickMistake: quickMistakeFromChatSelection,
          onDrillVariant: drillVariantFromChatSelection,
        }),
      }, FinalsSelectionActions));

      // Native DSH New-Session Welcome Hero Study Pill ("刷题 · 待斩 N 题" + "无题")
      ctx.slots.inject('conversation.hero.options', () => ctx.slots.register({
        name: 'conversation.hero.options',
        id: 'oh-my-finals.hero',
        order: 90,
        label: () => '刷题入口',
        inject: () => ({ liveStore, openStudioWith }),
      }, FinalsHeroStudyChip));

      // Native DSH Right Document Preview Header Toolbar ("导入刷题" / "开始刷这套题")
      ctx.slots.inject('sidebar.right.tab.document.actions', () => ctx.slots.register({
        name: 'sidebar.right.tab.document.actions',
        id: 'oh-my-finals.doc-action',
        order: 80,
        label: () => '导入刷题',
        inject: () => ({
          onImportFile: importLocalFileToActiveCourse,
          openStudioWith,
        }),
      }, FinalsDocumentToolbarAction));

      // Native DSH Context Menu Icon & File Right-Click Actions (Import Courseware / Open Quiz JSON!)
      ctx.slots.inject('contextMenu.icon', () => ctx.slots.register({
        name: 'contextMenu.icon',
        key: 'oh-my-finals.icon',
      }, () => h(FinalsPanelIcon, { size: 14 })));

      ctx.inject(['contextMenus'], (cmCtx) => {
        if (!cmCtx.contextMenus || typeof cmCtx.contextMenus.register !== 'function') return;
        try {
          cmCtx.effect(() => cmCtx.contextMenus.register({
            id: 'oh-my-finals.file',
            target: 'file',
            order: 240,
            resolve: async ({ sessionId, path: filePath, hostId }, signal) => {
              let absPath = filePath;
              try {
                const remote = ctx.get('remote');
                if (remote && remote.workspaceFiles && typeof remote.workspaceFiles.stat === 'function') {
                  const loc = hostId === void 0 ? { path: filePath } : { path: filePath, hostId };
                  const res = await remote.workspaceFiles.stat(sessionId, loc, signal);
                  if (res && res.ok && res.value && res.value.absolutePath) absPath = res.value.absolutePath;
                }
              } catch {}
              if (signal && signal.aborted) return [];
              if (!absPath) return [];

              const quizMatch = parseQuizRelFromAbsPath(absPath);
              if (quizMatch) {
                return [{
                  id: 'oh-my-finals.open-quiz',
                  icon: { key: 'oh-my-finals.icon' },
                  separatorBefore: true,
                  label: '在「刷题」工作台打开此题集',
                  run: () => openStudioWith({ courseSlug: quizMatch.courseSlug, tab: 'drill', quizFile: quizMatch.quizFile }),
                }];
              }

              const norm = String(absPath).replace(/\\/g, '/');
              if (IMPORTABLE_DOC_EXT_RE.test(norm) && !/\/courses\/[a-z0-9-]+\/materials\//i.test(norm)) {
                const cur = getActiveCourseInfo();
                return [{
                  id: 'oh-my-finals.import-material',
                  icon: { key: 'oh-my-finals.icon' },
                  separatorBefore: true,
                  label: '导入到刷题课件（' + cur.short + '）',
                  run: () => importLocalFileToActiveCourse(absPath),
                }];
              }
              return [];
            },
          }), 'oh-my-finals: file context menu');
        } catch (err) {
          console.warn('[oh-my-finals] file context menu skipped:', err);
        }
      });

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
            id: 'oh-my-finals.free-mode',
            label: () => '一键打开「无题模式」（平板投屏批改）',
            aliases: ['finals free', 'tablet', 'cast', '无题模式', '平板投屏'],
            defaults: {
              'desktop:macos': { code: 'KeyU', modifiers: ['primary', 'shift'] },
              'desktop:windows': { code: 'KeyU', modifiers: ['primary', 'shift'] },
              'desktop:linux': { code: 'KeyU', modifiers: ['primary', 'shift'] },
              'web:macos': { code: 'KeyU', modifiers: ['primary', 'alt'] },
              'web:windows': { code: 'KeyU', modifiers: ['primary', 'alt'] },
            },
            regions: ['page', 'editable'],
            resolve: ({ modal }) => modal !== null ? { status: 'pass' } : {
              status: 'handled',
              run: () => { openStudioWith({ tab: 'tablet' }); },
            },
          }), 'oh-my-finals: shortcut free tablet mode');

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
