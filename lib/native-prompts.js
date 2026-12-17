(() => {
  'use strict';

  const STYLE_ID = 'agy-pt-prompts-style';
  const ADD_CONTEXT_HEADER_RE = /^(?:Add Context|添加上下文|加入上下文|コンテキストを追加|컨텍스트 추가|Kontext hinzufügen|Ajouter un contexte|Agregar contexto|Adicionar contexto|Добавить контекст|เพิ่มบริบท|Bağlam ekle|Thêm ngữ cảnh)$/i;

  function buildStylesheet() {
    return `
      .pt-pm-menu-sep{
        height:1px;
        margin:4px 2px;
        background:color-mix(in srgb,var(--border) 82%,transparent);
        pointer-events:none;
      }
      .pt-pm-menu-item{
        display:flex;
        align-items:center;
        gap:6px;
        width:100%;
        min-width:120px;
        padding:4px 8px 4px 6px;
        border:0;
        border-radius:6px;
        background:transparent;
        color:var(--secondary-foreground,var(--foreground));
        font:inherit;
        font-size:13px;
        line-height:17px;
        text-align:left;
        cursor:pointer;
        user-select:none;
        outline:none;
        box-sizing:border-box;
        transition:background-color 110ms ease,color 110ms ease;
      }
      .pt-pm-menu-item:hover,.pt-pm-menu-item:focus-visible{
        background:var(--secondary);
        color:var(--foreground);
      }
      .pt-pm-menu-item svg{
        width:14px;
        height:14px;
        flex:none;
        color:var(--secondary-foreground,var(--muted-foreground));
      }
      .pt-pm-menu-item:hover svg,.pt-pm-menu-item:focus-visible svg{
        color:var(--foreground);
      }
      .pt-pm-backdrop{
        position:fixed;
        inset:0;
        z-index:10001;
        background:transparent;
      }
      @keyframes pt-pm-enter{
        from{opacity:0;transform:translateY(5px) scale(.985)}
        to{opacity:1;transform:translateY(0) scale(1)}
      }
      .pt-pm-popover{
        position:fixed;
        z-index:10002;
        display:flex;
        flex-direction:column;
        width:min(568px,calc(100vw - 24px));
        max-height:min(440px,calc(100vh - 32px));
        border-radius:12px;
        border:1px solid color-mix(in srgb,var(--border) 92%,transparent);
        background:var(--popover,var(--card,#ffffff));
        color:var(--popover-foreground,var(--foreground));
        box-shadow:0 12px 36px rgba(0,0,0,.12),0 2px 8px rgba(0,0,0,.06);
        overflow:hidden;
        box-sizing:border-box;
        font-family:inherit;
        animation:pt-pm-enter 120ms cubic-bezier(.2,.8,.2,1);
      }
      .dark .pt-pm-popover{
        box-shadow:0 18px 48px rgba(0,0,0,.46),0 2px 10px rgba(0,0,0,.24);
      }
      .pt-pm-popover[data-compact-form="true"]{
        width:min(424px,calc(100vw - 24px));
      }
      @media (prefers-reduced-motion:reduce){
        .pt-pm-popover{animation:none}
      }
      .pt-pm-header{
        display:flex;
        align-items:center;
        gap:8px;
        height:44px;
        padding:0 10px 0 12px;
        border-bottom:1px solid color-mix(in srgb,var(--border) 74%,transparent);
        flex:none;
      }
      .pt-pm-search-icon{
        flex:none;
        width:14px;
        height:14px;
        color:var(--muted-foreground);
      }
      .pt-pm-search{
        flex:1;
        min-width:0;
        height:28px;
        padding:0;
        border:0;
        background:transparent;
        color:var(--foreground);
        font:inherit;
        font-size:13px;
        outline:none;
      }
      .pt-pm-search::placeholder{
        color:var(--muted-foreground);
        opacity:.82;
      }
      .pt-pm-title-bar{
        flex:1;
        min-width:0;
        display:flex;
        align-items:center;
        gap:7px;
        font-size:13px;
        font-weight:var(--agy-fw-semibold,600);
        color:var(--foreground);
      }
      .pt-pm-title-bar svg{
        width:14px;
        height:14px;
        color:var(--primary);
        flex:none;
      }
      .pt-pm-head-actions{
        display:inline-flex;
        align-items:center;
        gap:4px;
        flex:none;
      }
      .pt-pm-new-btn{
        display:inline-flex;
        align-items:center;
        gap:4px;
        height:26px;
        padding:0 9px;
        border:1px solid color-mix(in srgb,var(--border) 80%,transparent);
        border-radius:7px;
        background:color-mix(in srgb,var(--secondary) 75%,transparent);
        color:var(--foreground);
        font:inherit;
        font-size:12px;
        font-weight:var(--agy-fw-medium,500);
        cursor:pointer;
        transition:background-color 110ms ease,border-color 110ms ease;
      }
      .pt-pm-new-btn:hover{
        background:var(--secondary);
        border-color:color-mix(in srgb,var(--foreground) 18%,var(--border));
      }
      .pt-pm-icon-btn{
        display:inline-flex;
        align-items:center;
        justify-content:center;
        width:26px;
        height:26px;
        padding:0;
        border:0;
        border-radius:7px;
        background:transparent;
        color:var(--muted-foreground);
        cursor:pointer;
        transition:background-color 110ms ease,color 110ms ease;
      }
      .pt-pm-icon-btn:hover{
        background:var(--secondary);
        color:var(--foreground);
      }
      .pt-pm-icon-btn[data-tone="danger"]:hover{
        background:color-mix(in srgb,var(--destructive,#ef4444) 12%,transparent);
        color:var(--destructive,#ef4444);
      }
      .pt-pm-icon-btn:focus-visible,.pt-pm-new-btn:focus-visible,.pt-pm-btn:focus-visible,.pt-pm-pill:focus-visible{
        outline:2px solid var(--primary);
        outline-offset:-1px;
      }
      .pt-pm-groups{
        display:flex;
        align-items:center;
        gap:4px;
        padding:7px 12px;
        border-bottom:1px solid color-mix(in srgb,var(--border) 56%,transparent);
        overflow-x:auto;
        scrollbar-width:none;
        flex:none;
      }
      .pt-pm-groups::-webkit-scrollbar{display:none}
      .pt-pm-pill{
        flex:none;
        display:inline-flex;
        align-items:center;
        height:22px;
        padding:0 9px;
        border:1px solid transparent;
        border-radius:9999px;
        background:transparent;
        color:var(--muted-foreground);
        font:inherit;
        font-size:11.5px;
        font-weight:var(--agy-fw-normal,400);
        cursor:pointer;
        transition:background-color 110ms ease,color 110ms ease;
      }
      .pt-pm-pill:hover{
        color:var(--foreground);
        background:color-mix(in srgb,var(--secondary) 70%,transparent);
      }
      .pt-pm-pill[data-active="true"]{
        background:color-mix(in srgb,var(--foreground) 9%,transparent);
        color:var(--foreground);
        font-weight:var(--agy-fw-medium,500);
      }
      .pt-pm-body{
        display:flex;
        flex:1;
        min-height:264px;
        height:316px;
        max-height:calc(100vh - 180px);
        overflow:hidden;
      }
      .pt-pm-list-pane{
        width:218px;
        flex:none;
        border-right:1px solid color-mix(in srgb,var(--border) 68%,transparent);
        overflow-y:auto;
        padding:6px;
        display:flex;
        flex-direction:column;
        gap:2px;
        scrollbar-width:thin;
      }
      .pt-pm-row{
        position:relative;
        display:flex;
        align-items:center;
        gap:6px;
        width:100%;
        padding:7px 8px;
        border:0;
        border-radius:8px;
        background:transparent;
        color:var(--secondary-foreground,var(--foreground));
        font:inherit;
        text-align:left;
        cursor:pointer;
        box-sizing:border-box;
        transition:background-color 100ms ease,color 100ms ease;
      }
      .pt-pm-row[data-active="true"]{
        background:var(--sidebar-muted,var(--secondary));
        color:var(--foreground);
      }
      .pt-pm-row-main{
        flex:1;
        min-width:0;
        display:flex;
        flex-direction:column;
        gap:1px;
      }
      .pt-pm-row-name{
        font-size:12.5px;
        font-weight:var(--agy-fw-medium,500);
        line-height:1.35;
        overflow:hidden;
        text-overflow:ellipsis;
        white-space:nowrap;
      }
      .pt-pm-row-group{
        font-size:11px;
        line-height:1.25;
        color:var(--muted-foreground);
        opacity:.84;
        overflow:hidden;
        text-overflow:ellipsis;
        white-space:nowrap;
      }
      .pt-pm-row-edit{
        flex:none;
        display:inline-flex;
        align-items:center;
        justify-content:center;
        width:22px;
        height:22px;
        border:0;
        border-radius:6px;
        background:transparent;
        color:var(--muted-foreground);
        cursor:pointer;
        opacity:0;
        transition:opacity 100ms ease,background-color 100ms ease,color 100ms ease;
      }
      .pt-pm-row:hover .pt-pm-row-edit,.pt-pm-row:focus-within .pt-pm-row-edit{
        opacity:1;
      }
      .pt-pm-row-edit:hover{
        background:color-mix(in srgb,var(--foreground) 9%,transparent);
        color:var(--foreground);
      }
      .pt-pm-detail-pane{
        flex:1;
        min-width:0;
        display:flex;
        flex-direction:column;
        overflow:hidden;
      }
      .pt-pm-detail-head{
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:8px;
        padding:10px 12px 8px 14px;
        border-bottom:1px solid color-mix(in srgb,var(--border) 50%,transparent);
        flex:none;
      }
      .pt-pm-detail-meta{
        flex:1;
        min-width:0;
        display:flex;
        align-items:center;
        gap:6px;
      }
      .pt-pm-detail-title{
        font-size:13px;
        font-weight:var(--agy-fw-semibold,600);
        line-height:1.35;
        color:var(--foreground);
        overflow:hidden;
        text-overflow:ellipsis;
        white-space:nowrap;
      }
      .pt-pm-group-tag{
        flex:none;
        display:inline-flex;
        align-items:center;
        height:18px;
        padding:0 7px;
        border-radius:9999px;
        background:color-mix(in srgb,var(--foreground) 7%,transparent);
        color:var(--muted-foreground);
        font-size:10.5px;
        font-weight:var(--agy-fw-medium,500);
        max-width:110px;
        overflow:hidden;
        text-overflow:ellipsis;
        white-space:nowrap;
      }
      .pt-pm-detail-actions{
        display:inline-flex;
        align-items:center;
        gap:2px;
        flex:none;
      }
      .pt-pm-confirm-del{
        height:24px;
        padding:0 8px;
        border:0;
        border-radius:6px;
        background:var(--destructive,#ef4444);
        color:#ffffff;
        font:inherit;
        font-size:11.5px;
        font-weight:var(--agy-fw-medium,500);
        cursor:pointer;
      }
      .pt-pm-preview{
        flex:1;
        min-height:0;
        overflow-y:auto;
        padding:12px 14px;
        font-size:12.5px;
        line-height:1.6;
        color:var(--secondary-foreground,var(--foreground));
        white-space:pre-wrap;
        word-break:break-word;
        scrollbar-width:thin;
      }
      .pt-pm-footer{
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:8px;
        padding:8px 12px;
        border-top:1px solid color-mix(in srgb,var(--border) 62%,transparent);
        flex:none;
      }
      .pt-pm-hints{
        display:flex;
        align-items:center;
        gap:10px;
        min-width:0;
        font-size:11px;
        color:var(--muted-foreground);
      }
      .pt-pm-hint{
        display:inline-flex;
        align-items:center;
        gap:4px;
        white-space:nowrap;
      }
      .pt-pm-kbd{
        display:inline-flex;
        align-items:center;
        justify-content:center;
        height:17px;
        padding:0 4px;
        border-radius:4px;
        border:1px solid color-mix(in srgb,var(--border) 90%,transparent);
        background:color-mix(in srgb,var(--secondary) 70%,transparent);
        color:var(--muted-foreground);
        font-family:inherit;
        font-size:10px;
        line-height:1;
      }
      .pt-pm-btn-row{
        display:inline-flex;
        align-items:center;
        gap:6px;
        margin-inline-start:auto;
      }
      .pt-pm-btn{
        display:inline-flex;
        align-items:center;
        justify-content:center;
        gap:5px;
        height:28px;
        padding:0 12px;
        border-radius:7px;
        border:1px solid color-mix(in srgb,var(--border) 88%,transparent);
        background:transparent;
        color:var(--foreground);
        font:inherit;
        font-size:12px;
        font-weight:var(--agy-fw-medium,500);
        cursor:pointer;
        transition:background-color 110ms ease,opacity 110ms ease;
      }
      .pt-pm-btn:hover{
        background:var(--secondary);
      }
      .pt-pm-btn[data-primary="true"]{
        border-color:transparent;
        background:var(--primary);
        color:var(--primary-foreground,#ffffff);
      }
      .pt-pm-btn[data-primary="true"]:hover{
        opacity:.92;
        background:var(--primary);
      }
      .pt-pm-btn:disabled{
        opacity:.5;
        cursor:not-allowed;
      }
      .pt-pm-form{
        display:flex;
        flex-direction:column;
        gap:10px;
        flex:1;
        min-height:0;
        padding:12px 14px;
        overflow-y:auto;
        box-sizing:border-box;
      }
      .pt-pm-field{
        display:flex;
        flex-direction:column;
        gap:4px;
      }
      .pt-pm-field[data-grow="true"]{
        flex:1;
        min-height:108px;
      }
      .pt-pm-label{
        font-size:11.5px;
        font-weight:var(--agy-fw-medium,500);
        color:var(--muted-foreground);
      }
      .pt-pm-input,.pt-pm-textarea{
        width:100%;
        padding:7px 9px;
        border-radius:8px;
        border:1px solid color-mix(in srgb,var(--border) 92%,transparent);
        background:color-mix(in srgb,var(--background) 78%,transparent);
        color:var(--foreground);
        font:inherit;
        font-size:12.5px;
        line-height:1.45;
        box-sizing:border-box;
        outline:none;
        transition:border-color 110ms ease,box-shadow 110ms ease;
      }
      .pt-pm-input:focus,.pt-pm-textarea:focus{
        border-color:var(--primary);
        box-shadow:0 0 0 2px color-mix(in srgb,var(--primary) 16%,transparent);
      }
      .pt-pm-textarea{
        flex:1;
        min-height:96px;
        resize:none;
        line-height:1.55;
      }
      .pt-pm-group-suggest{
        display:flex;
        flex-wrap:wrap;
        gap:4px;
        margin-top:2px;
      }
      .pt-pm-suggest-chip{
        height:20px;
        padding:0 7px;
        border-radius:9999px;
        border:1px solid color-mix(in srgb,var(--border) 82%,transparent);
        background:transparent;
        color:var(--muted-foreground);
        font:inherit;
        font-size:11px;
        cursor:pointer;
      }
      .pt-pm-suggest-chip:hover{
        background:var(--secondary);
        color:var(--foreground);
      }
      .pt-pm-error{
        font-size:11.5px;
        color:var(--destructive,#ef4444);
        line-height:1.35;
      }
      .pt-pm-empty{
        display:flex;
        flex-direction:column;
        align-items:center;
        justify-content:center;
        gap:8px;
        flex:1;
        min-height:220px;
        padding:24px 20px;
        text-align:center;
      }
      .pt-pm-empty-icon{
        display:inline-flex;
        align-items:center;
        justify-content:center;
        width:36px;
        height:36px;
        border-radius:10px;
        background:color-mix(in srgb,var(--secondary) 85%,transparent);
        color:var(--muted-foreground);
      }
      .pt-pm-empty-title{
        font-size:13.5px;
        font-weight:var(--agy-fw-semibold,600);
        color:var(--foreground);
      }
      .pt-pm-empty-desc{
        max-width:290px;
        font-size:12px;
        line-height:1.5;
        color:var(--muted-foreground);
      }
      .pt-pm-ctx-menu{
        position:fixed;
        z-index:10003;
        min-width:168px;
        padding:4px;
        border-radius:9px;
        border:1px solid color-mix(in srgb,var(--border) 92%,transparent);
        background:var(--popover,var(--card,#ffffff));
        color:var(--popover-foreground,var(--foreground));
        box-shadow:0 10px 28px rgba(0,0,0,.16),0 2px 6px rgba(0,0,0,.08);
        display:flex;
        flex-direction:column;
        gap:1px;
      }
      .dark .pt-pm-ctx-menu{
        box-shadow:0 14px 36px rgba(0,0,0,.48),0 2px 8px rgba(0,0,0,.24);
      }
    `;
  }

  function svgPath(h, d, size = 14, extra = {}) {
    return h('svg', {
      xmlns: 'http://www.w3.org/2000/svg',
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.85,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
      ...extra
    }, ...(Array.isArray(d) ? d : [d]).map((seg, i) => h('path', { key: i, d: seg })));
  }

  function createSvgDom(doc, paths, size = 14) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = doc.createElementNS ? doc.createElementNS(ns, 'svg') : doc.createElement('svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.85');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of (Array.isArray(paths) ? paths : [paths])) {
      const p = doc.createElementNS ? doc.createElementNS(ns, 'path') : doc.createElement('path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
    return svg;
  }

  const ICONS = {
    prompt: ['M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z'],
    search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4.35-4.35'],
    plus: ['M12 5v14', 'M5 12h14'],
    close: ['M18 6L6 18', 'M6 6l12 12'],
    edit: ['M12 20h9', 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z'],
    copy: ['M8 8h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'],
    trash: ['M3 6h18', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6'],
    upload: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M17 8l-5-5-5 5', 'M12 3v12'],
    download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3']
  };

  function fallbackListGroups(prompts) {
    const set = new Set();
    for (const p of (Array.isArray(prompts) ? prompts : [])) {
      const g = String(p?.group || '').trim();
      if (g) set.add(g);
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
  }

  function fallbackFilterPrompts(prompts, query = '', group = '') {
    const q = String(query || '').trim().toLowerCase();
    const g = String(group || '').trim();
    const out = (Array.isArray(prompts) ? prompts : []).filter(p => {
      if (!p) return false;
      if (g && String(p.group || '').trim() !== g) return false;
      if (!q) return true;
      return String(p.name || '').toLowerCase().includes(q)
        || String(p.group || '').toLowerCase().includes(q)
        || String(p.content || '').toLowerCase().includes(q);
    });
    return out.sort((a, b) => {
      const usedDiff = (Number(b.lastUsedAt) || 0) - (Number(a.lastUsedAt) || 0);
      if (usedDiff) return usedDiff;
      const updDiff = (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
      if (updDiff) return updDiff;
      return String(a.name || '').localeCompare(String(b.name || ''), 'zh-Hans-CN');
    });
  }

  function fallbackSuggestName(text) {
    const firstLine = String(text || '').replace(/\r\n?/g, '\n').split('\n').map(s => s.trim()).find(Boolean) || '';
    const cleaned = firstLine.replace(/^[#>*\-\s`"']+/, '').replace(/\s+/g, ' ').trim();
    return cleaned.slice(0, 32);
  }

  function createPromptManager(env = {}) {
    const doc = env.document || globalThis.document;
    const win = env.window || doc?.defaultView || globalThis.window;
    const R = env.React || globalThis.React;
    const RDOM = env.ReactDOM || globalThis.ReactDOM;
    const h = R?.createElement;
    if (!doc || !R || !RDOM || !h) {
      return {
        sync() {},
        openPopover() {},
        openSavePrompt() {},
        closePopover() {},
        showSelectionMenu() { return false; },
        getPrompts() { return []; },
        dispose() {}
      };
    }

    const uiText = (zh, en) => {
      if (typeof env.uiText === 'function') return env.uiText(zh, en);
      const lang = env.options?.()?.language || 'zh-CN';
      return globalThis.__agyI18n?.uiText?.(zh, en, lang)
        ?? (lang === 'zh-CN' ? zh : lang === 'zh-TW' ? (globalThis.__agyToZhTw?.(zh) ?? zh) : en);
    };

    const listGroups = prompts => typeof listPromptGroups === 'function' ? listPromptGroups(prompts) : fallbackListGroups(prompts);
    const filterList = (prompts, query, group) => typeof filterPrompts === 'function' ? filterPrompts(prompts, query, group) : fallbackFilterPrompts(prompts, query, group);
    const suggestName = text => typeof suggestPromptNameFromText === 'function' ? suggestPromptNameFromText(text) : fallbackSuggestName(text);

    let disposed = false;
    let styleEl = null;
    let prompts = Array.isArray(globalThis.__agyInitialPrompts) ? globalThis.__agyInitialPrompts.slice() : [];
    let loadedOnce = Array.isArray(globalThis.__agyInitialPrompts);
    let rev = 0;
    const listeners = new Set();
    const emit = () => { rev++; for (const fn of listeners) { try { fn(); } catch {} } };
    const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };

    let popoverMount = null;
    let popoverRoot = null;
    let popoverState = null;
    let activeCtxMenuCleanup = null;
    let lastPlusContext = null;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let menuObserver = null;
    let pendingMenuScan = null;
    let menuConfig;
    const menuSelector = '[role="menu"],[data-testid="menu-section-header"]';

    function affectsMenu(mutation) {
      const target = mutation.target;
      if (target?.closest?.('[data-agy-powertools-root]')) return false;
      if (mutation.addedNodes?.length && Array.from(mutation.addedNodes).every(node => node.hasAttribute?.('data-agy-powertools-root'))) return false;
      if (target?.closest?.(menuSelector)) return true;
      for (const node of mutation.addedNodes || []) {
        if (node.matches?.(menuSelector) || node.querySelector?.(menuSelector)) return true;
      }
      return false;
    }

    function isActive() {
      const opts = env.options?.() || {};
      return Boolean(!disposed && opts.enabled && opts.promptManager !== false);
    }

    function ensureStyle() {
      if (!doc.head || styleEl?.isConnected) return;
      const existing = doc.getElementById?.(STYLE_ID);
      if (existing) { styleEl = existing; return; }
      styleEl = doc.createElement('style');
      styleEl.id = STYLE_ID;
      styleEl.textContent = buildStylesheet();
      doc.head.appendChild(styleEl);
    }

    function removeStyle() {
      styleEl?.remove?.();
      styleEl = null;
    }

    function toast(message, title) {
      if (typeof env.notify === 'function') {
        env.notify({ title: title || uiText('提示词库', 'Prompt Library'), message, tag: 'agy-prompt-library' });
      }
    }

    async function copyToClipboard(text) {
      const value = String(text ?? '');
      try {
        if (win?.navigator?.clipboard?.writeText) {
          await win.navigator.clipboard.writeText(value);
          return true;
        }
      } catch {}
      try {
        const ta = doc.createElement('textarea');
        ta.value = value;
        ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0';
        doc.body?.appendChild(ta);
        try {
          ta.select();
          return Boolean(doc.execCommand?.('copy'));
        } finally {
          ta.remove();
        }
      } catch {
        return false;
      }
    }

    async function refreshPrompts() {
      if (disposed || typeof env.request !== 'function') return prompts;
      try {
        const res = await env.request('prompts.list');
        if (!disposed && res?.ok && Array.isArray(res.prompts)) {
          prompts = res.prompts;
          loadedOnce = true;
          emit();
        }
      } catch {}
      return prompts;
    }

    function localizeError(res) {
      const code = String(res?.code || '');
      if (code === 'empty-name') return uiText('名称不能为空', 'Name is required');
      if (code === 'empty-content') return uiText('内容不能为空', 'Content is required');
      if (code === 'duplicate-name') return uiText('已存在同名 Prompt', 'A prompt with this name already exists');
      return String(res?.error || uiText('操作失败', 'Operation failed'));
    }

    function computePopoverCoords(anchorRect, compactForm) {
      const vw = Number(win?.innerWidth) || 1200;
      const vh = Number(win?.innerHeight) || 800;
      const w = Math.min(compactForm ? 424 : 568, vw - 24);
      const estH = compactForm ? 360 : 410;
      const margin = 12;
      if (anchorRect && Number.isFinite(anchorRect.left) && Number.isFinite(anchorRect.top)) {
        let left = anchorRect.left;
        if (left + w > vw - margin) left = vw - margin - w;
        if (left < margin) left = margin;
        const spaceAbove = anchorRect.top - margin - 8;
        const spaceBelow = vh - anchorRect.bottom - margin - 8;
        if (spaceAbove >= Math.min(estH, 280) || spaceAbove >= spaceBelow) {
          const bottom = Math.max(margin, vh - anchorRect.top + 8);
          return { left: Math.round(left), bottom: Math.round(bottom), top: 'auto' };
        }
        const top = Math.min(vh - margin - 220, Math.max(margin, anchorRect.bottom + 8));
        return { left: Math.round(left), top: Math.round(top), bottom: 'auto' };
      }
      return {
        left: Math.round(Math.max(margin, (vw - w) / 2)),
        top: Math.round(Math.max(margin, (vh - estH) / 2)),
        bottom: 'auto'
      };
    }

    function closeSelectionMenu() {
      activeCtxMenuCleanup?.();
      activeCtxMenuCleanup = null;
    }

    function closePopover() {
      if (!popoverState && !popoverRoot) return;
      popoverState = null;
      if (popoverRoot) {
        try { popoverRoot.unmount(); } catch {}
        popoverRoot = null;
      }
      popoverMount?.remove?.();
      popoverMount = null;
    }

    function insertPromptIntoComposer(prompt, composerEl, savedRange) {
      if (!prompt?.content) return false;
      const ok = env.adapter?.insertComposerText?.(prompt.content, composerEl, savedRange) === true;
      if (ok) {
        if (typeof env.request === 'function') {
          void env.request('prompts.touch', { promptId: prompt.id }).then(res => {
            if (!disposed && res?.ok && Array.isArray(res.prompts)) {
              prompts = res.prompts;
              emit();
            }
          }).catch(() => {});
        }
        toast(uiText('已插入提示词', 'Prompt inserted'));
      }
      return ok;
    }

    function PromptPopoverView({ initial }) {
      R.useSyncExternalStore(subscribe, () => rev);
      const compactFormOnly = initial.mode === 'quick-save';
      const [mode, setMode] = R.useState(() => (initial.mode === 'create' || initial.mode === 'quick-save' ? 'form' : 'browse'));
      const [editingId, setEditingId] = R.useState(null);
      const [query, setQuery] = R.useState('');
      const [groupFilter, setGroupFilter] = R.useState('');
      const [selectedId, setSelectedId] = R.useState(null);
      const [confirmDeleteId, setConfirmDeleteId] = R.useState(null);
      const [formName, setFormName] = R.useState(() => (initial.initialContent ? suggestName(initial.initialContent) : ''));
      const [formGroup, setFormGroup] = R.useState('');
      const [formContent, setFormContent] = R.useState(() => String(initial.initialContent || ''));
      const [formError, setFormError] = R.useState('');
      const [saving, setSaving] = R.useState(false);

      const searchRef = R.useRef(null);
      const nameInputRef = R.useRef(null);
      const fileInputRef = R.useRef(null);

      const groups = listGroups(prompts);
      const filtered = filterList(prompts, query, groupFilter);
      const activePrompt = filtered.find(p => p.id === selectedId) || filtered[0] || null;
      const hasComposer = Boolean(initial.hasComposer);

      R.useEffect(() => {
        if (groupFilter && !groups.includes(groupFilter)) setGroupFilter('');
      }, [groups.join('\0'), groupFilter]);

      R.useEffect(() => {
        if (mode === 'form') {
          const el = nameInputRef.current;
          if (el) {
            el.focus?.();
            if (initial.initialContent && !editingId) el.select?.();
          }
        } else {
          searchRef.current?.focus?.();
        }
      }, [mode, editingId]);

      const startCreate = (prefillContent = '') => {
        setEditingId(null);
        setFormName(prefillContent ? suggestName(prefillContent) : '');
        setFormGroup(groupFilter || '');
        setFormContent(prefillContent);
        setFormError('');
        setConfirmDeleteId(null);
        setMode('form');
      };

      const startEdit = prompt => {
        if (!prompt) return;
        setEditingId(prompt.id);
        setFormName(prompt.name || '');
        setFormGroup(prompt.group || '');
        setFormContent(prompt.content || '');
        setFormError('');
        setConfirmDeleteId(null);
        setMode('form');
      };

      const handleInsert = prompt => {
        if (!prompt) return;
        if (hasComposer) {
          closePopover();
          insertPromptIntoComposer(prompt, initial.composerEl, initial.savedRange);
        } else {
          void copyToClipboard(prompt.content).then(ok => {
            if (ok) toast(uiText('已复制', 'Copied'));
          });
        }
      };

      const handleSave = async () => {
        if (saving) return;
        const cleanName = formName.trim();
        const cleanGroup = formGroup.trim();
        if (!cleanName) { setFormError(uiText('名称不能为空', 'Name is required')); nameInputRef.current?.focus?.(); return; }
        if (!formContent.trim()) { setFormError(uiText('内容不能为空', 'Content is required')); return; }
        setSaving(true);
        setFormError('');
        try {
          const method = editingId ? 'prompts.update' : 'prompts.create';
          const payload = editingId
            ? { promptId: editingId, name: cleanName, group: cleanGroup, content: formContent }
            : { name: cleanName, group: cleanGroup, content: formContent };
          const res = await env.request?.(method, payload);
          if (!res?.ok) {
            setFormError(localizeError(res));
            return;
          }
          if (Array.isArray(res.prompts)) {
            prompts = res.prompts;
            emit();
          }
          if (res.prompt?.id) setSelectedId(res.prompt.id);
          toast(editingId ? uiText('已更新 Prompt', 'Prompt updated') : uiText('已保存 Prompt', 'Prompt saved'));
          if (compactFormOnly) {
            closePopover();
          } else {
            setMode('browse');
          }
        } catch (err) {
          setFormError(String(err?.message || uiText('操作失败', 'Operation failed')));
        } finally {
          setSaving(false);
        }
      };

      const handleDelete = async id => {
        if (!id) return;
        if (confirmDeleteId !== id) {
          setConfirmDeleteId(id);
          return;
        }
        setConfirmDeleteId(null);
        try {
          const res = await env.request?.('prompts.delete', { promptId: id });
          if (res?.ok && Array.isArray(res.prompts)) {
            prompts = res.prompts;
            emit();
            toast(uiText('已删除 Prompt', 'Prompt deleted'));
          } else {
            toast(localizeError(res));
          }
        } catch (err) {
          toast(String(err?.message || uiText('操作失败', 'Operation failed')));
        }
      };

      const handleExport = () => {
        try {
          const blob = new Blob([JSON.stringify({ version: 1, prompts }, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = doc.createElement('a');
          a.href = url;
          a.download = `agy-prompts-${new Date().toISOString().slice(0, 10)}.json`;
          doc.body?.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          toast(uiText('已导出提示词', 'Prompts exported'));
        } catch {}
      };

      const handleImportFile = async event => {
        const file = event.target?.files?.[0];
        if (event.target) event.target.value = '';
        if (!file) return;
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.prompts) ? parsed.prompts : null);
          if (!list) {
            toast(uiText('导入失败：JSON 格式无效', 'Import failed: invalid JSON'));
            return;
          }
          const res = await env.request?.('prompts.import', { prompts: list, mode: 'merge' });
          if (res?.ok && Array.isArray(res.prompts)) {
            prompts = res.prompts;
            emit();
            const count = Number.isInteger(res.imported) ? ` ${res.imported}/${list.length}` : '';
            toast(uiText('已导入提示词', 'Prompts imported') + count);
          } else {
            toast(localizeError(res));
          }
        } catch {
          toast(uiText('导入失败：JSON 格式无效', 'Import failed: invalid JSON'));
        }
      };

      const onPopoverKeyDown = event => {
        if (event.defaultPrevented || event.isComposing || event.nativeEvent?.isComposing ||
            event.keyCode === 229 || event.nativeEvent?.keyCode === 229) return;
        if (event.key === 'Enter' && event.target?.closest?.('button')) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (mode === 'form' && !compactFormOnly) {
            setMode('browse');
            setFormError('');
          } else {
            closePopover();
          }
          return;
        }
        if (mode === 'form') {
          if (event.key === 'Enter' && (event.target === nameInputRef.current || event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void handleSave();
          }
          return;
        }
        if (!filtered.length) return;
        const idx = Math.max(0, filtered.findIndex(p => p.id === activePrompt?.id));
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          const next = filtered[(idx + 1) % filtered.length];
          if (next) { setSelectedId(next.id); setConfirmDeleteId(null); }
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          const prev = filtered[(idx - 1 + filtered.length) % filtered.length];
          if (prev) { setSelectedId(prev.id); setConfirmDeleteId(null); }
        } else if (event.key === 'Enter' && activePrompt) {
          event.preventDefault();
          handleInsert(activePrompt);
        }
      };

      const coords = computePopoverCoords(initial.anchorRect, compactFormOnly);
      const popoverStyle = {
        left: `${coords.left}px`,
        ...(coords.top !== 'auto' ? { top: `${coords.top}px` } : {}),
        ...(coords.bottom !== 'auto' ? { bottom: `${coords.bottom}px` } : {})
      };

      const renderForm = () => h(R.Fragment, null,
        h('div', { className: 'pt-pm-form', 'data-testid': 'agy-prompt-form' },
          h('div', { className: 'pt-pm-field' },
            h('label', { className: 'pt-pm-label', htmlFor: 'pt-pm-name-input' }, uiText('名称', 'Name')),
            h('input', {
              id: 'pt-pm-name-input',
              ref: nameInputRef,
              className: 'pt-pm-input',
              'data-testid': 'agy-prompt-name-input',
              maxLength: 80,
              value: formName,
              placeholder: uiText('输入提示词名称', 'Enter prompt name'),
              onChange: e => { setFormName(e.target.value); if (formError) setFormError(''); }
            })),
          h('div', { className: 'pt-pm-field' },
            h('label', { className: 'pt-pm-label', htmlFor: 'pt-pm-group-input' }, uiText('分组（可选）', 'Group (optional)')),
            h('input', {
              id: 'pt-pm-group-input',
              className: 'pt-pm-input',
              'data-testid': 'agy-prompt-group-input',
              maxLength: 60,
              value: formGroup,
              placeholder: uiText('例如：代码审查、翻译', 'e.g. Code Review, Writing'),
              onChange: e => setFormGroup(e.target.value)
            }),
            groups.length > 0 && h('div', { className: 'pt-pm-group-suggest' },
              ...groups.slice(0, 8).map(g => h('button', {
                key: g,
                type: 'button',
                className: 'pt-pm-suggest-chip',
                onClick: () => setFormGroup(g)
              }, g)))),
          h('div', { className: 'pt-pm-field', 'data-grow': 'true' },
            h('label', { className: 'pt-pm-label', htmlFor: 'pt-pm-content-input' }, uiText('提示词内容', 'Prompt content')),
            h('textarea', {
              id: 'pt-pm-content-input',
              className: 'pt-pm-textarea',
              'data-testid': 'agy-prompt-content-input',
              maxLength: 20000,
              value: formContent,
              placeholder: uiText('输入可复用的提示词正文', 'Enter reusable prompt content'),
              onChange: e => { setFormContent(e.target.value); if (formError) setFormError(''); }
            })),
          formError && h('div', { className: 'pt-pm-error', role: 'alert', 'data-testid': 'agy-prompt-form-error' }, formError)),
        h('div', { className: 'pt-pm-footer' },
          h('div', { className: 'pt-pm-hints' },
            h('span', { className: 'pt-pm-hint' }, h('kbd', { className: 'pt-pm-kbd' }, 'Ctrl+Enter'), uiText('保存', 'Save'))),
          h('div', { className: 'pt-pm-btn-row' },
            h('button', {
              type: 'button',
              className: 'pt-pm-btn',
              onClick: () => { if (compactFormOnly) closePopover(); else { setMode('browse'); setFormError(''); } }
            }, uiText('取消', 'Cancel')),
            h('button', {
              type: 'button',
              className: 'pt-pm-btn',
              'data-primary': 'true',
              'data-testid': 'agy-prompt-save-btn',
              disabled: saving,
              onClick: () => { void handleSave(); }
            }, uiText('保存', 'Save')))));

      return h(R.Fragment, null,
        h('div', {
          className: 'pt-pm-backdrop',
          'data-testid': 'agy-prompt-backdrop',
          onMouseDown: e => { e.preventDefault(); closePopover(); }
        }),
        h('div', {
          className: 'pt-pm-popover',
          role: 'dialog',
          'aria-label': uiText('提示词库', 'Prompt Library'),
          'data-testid': 'agy-prompt-popover',
          'data-compact-form': compactFormOnly ? 'true' : undefined,
          style: popoverStyle,
          onKeyDown: onPopoverKeyDown
        },
          h('input', {
            ref: fileInputRef,
            type: 'file',
            accept: '.json,application/json',
            style: { display: 'none' },
            onChange: handleImportFile
          }),
          h('div', { className: 'pt-pm-header' },
            compactFormOnly
              ? h('div', { className: 'pt-pm-title-bar' },
                  svgPath(h, ICONS.prompt, 14),
                  h('span', null, uiText('保存为 Prompt', 'Save as Prompt')))
              : h(R.Fragment, null,
                  svgPath(h, ICONS.search, 14, { className: 'pt-pm-search-icon' }),
                  h('input', {
                    ref: searchRef,
                    type: 'text',
                    className: 'pt-pm-search',
                    'data-testid': 'agy-prompt-search',
                    value: query,
                    placeholder: uiText('搜索提示词名称、分组或内容', 'Search prompts by name, group, or content'),
                    onChange: e => { setQuery(e.target.value); if (mode !== 'browse') setMode('browse'); }
                  })),
            h('div', { className: 'pt-pm-head-actions' },
              !compactFormOnly && h('button', {
                type: 'button',
                className: 'pt-pm-new-btn',
                'data-testid': 'agy-prompt-new-btn',
                onClick: () => startCreate('')
              }, svgPath(h, ICONS.plus, 12), h('span', null, uiText('新建', 'New'))),
              !compactFormOnly && h('button', {
                type: 'button',
                className: 'pt-pm-icon-btn',
                'aria-label': uiText('导入 JSON', 'Import JSON'),
                'data-pt-tip': uiText('导入 JSON', 'Import JSON'),
                'data-testid': 'agy-prompt-import-btn',
                onClick: () => fileInputRef.current?.click?.()
              }, svgPath(h, ICONS.upload, 13)),
              !compactFormOnly && prompts.length > 0 && h('button', {
                type: 'button',
                className: 'pt-pm-icon-btn',
                'aria-label': uiText('导出 JSON', 'Export JSON'),
                'data-pt-tip': uiText('导出 JSON', 'Export JSON'),
                'data-testid': 'agy-prompt-export-btn',
                onClick: handleExport
              }, svgPath(h, ICONS.download, 13)),
              h('button', {
                type: 'button',
                className: 'pt-pm-icon-btn',
                'aria-label': uiText('关闭', 'Close'),
                'data-testid': 'agy-prompt-close-btn',
                onClick: closePopover
              }, svgPath(h, ICONS.close, 14)))),
          !compactFormOnly && groups.length > 0 && h('div', { className: 'pt-pm-groups', role: 'tablist' },
            h('button', {
              type: 'button',
              role: 'tab',
              className: 'pt-pm-pill',
              'data-active': !groupFilter ? 'true' : undefined,
              onClick: () => { setGroupFilter(''); if (mode !== 'browse') setMode('browse'); }
            }, uiText('全部', 'All')),
            ...groups.map(g => h('button', {
              key: g,
              type: 'button',
              role: 'tab',
              className: 'pt-pm-pill',
              'data-active': groupFilter === g ? 'true' : undefined,
              onClick: () => { setGroupFilter(g); if (mode !== 'browse') setMode('browse'); }
            }, g))),
          compactFormOnly
            ? renderForm()
            : (!prompts.length && mode === 'browse')
              ? h('div', { className: 'pt-pm-empty', 'data-testid': 'agy-prompt-empty' },
                  h('div', { className: 'pt-pm-empty-icon' }, svgPath(h, ICONS.prompt, 18)),
                  h('div', { className: 'pt-pm-empty-title' }, uiText('暂无提示词', 'No prompts yet')),
                  h('div', { className: 'pt-pm-empty-desc' }, uiText('选中任意文本右键即可保存，或点击上方新建。', 'Right-click any selected text to save, or click New above.')),
                  h('button', {
                    type: 'button',
                    className: 'pt-pm-btn',
                    'data-primary': 'true',
                    'data-testid': 'agy-prompt-empty-create',
                    onClick: () => startCreate('')
                  }, svgPath(h, ICONS.plus, 13), h('span', null, uiText('新建提示词', 'New Prompt'))))
              : h('div', { className: 'pt-pm-body' },
                  h('div', { className: 'pt-pm-list-pane', role: 'listbox', 'data-testid': 'agy-prompt-list' },
                    filtered.length
                      ? filtered.map(p => {
                          const active = activePrompt?.id === p.id && mode === 'browse';
                          return h('div', {
                            key: p.id,
                            role: 'option',
                            'aria-selected': active ? 'true' : 'false',
                            className: 'pt-pm-row',
                            'data-active': active ? 'true' : undefined,
                            'data-testid': 'agy-prompt-row',
                            'data-prompt-id': p.id,
                            onMouseEnter: () => {
                              if (selectedId !== p.id) { setSelectedId(p.id); setConfirmDeleteId(null); }
                            },
                            onClick: () => {
                              setSelectedId(p.id);
                              setConfirmDeleteId(null);
                              if (mode === 'form') { setMode('browse'); return; }
                              handleInsert(p);
                            }
                          },
                            h('div', { className: 'pt-pm-row-main' },
                              h('div', { className: 'pt-pm-row-name' }, p.name),
                              !groupFilter && p.group && h('div', { className: 'pt-pm-row-group' }, p.group)),
                            h('button', {
                              type: 'button',
                              className: 'pt-pm-row-edit',
                              'aria-label': uiText('编辑提示词', 'Edit Prompt'),
                              'data-testid': 'agy-prompt-row-edit',
                              onClick: e => { e.stopPropagation(); startEdit(p); }
                            }, svgPath(h, ICONS.edit, 12)));
                        })
                      : h('div', { className: 'pt-pm-empty', style: { minHeight: '180px', padding: '16px 10px' } },
                          h('div', { className: 'pt-pm-empty-desc' }, uiText('未找到匹配的提示词', 'No matching prompts')))),
                  h('div', { className: 'pt-pm-detail-pane' },
                    mode === 'form'
                      ? renderForm()
                      : activePrompt
                        ? h(R.Fragment, null,
                            h('div', { className: 'pt-pm-detail-head' },
                              h('div', { className: 'pt-pm-detail-meta' },
                                h('div', { className: 'pt-pm-detail-title' }, activePrompt.name),
                                activePrompt.group && h('span', { className: 'pt-pm-group-tag' }, activePrompt.group)),
                              h('div', { className: 'pt-pm-detail-actions' },
                                h('button', {
                                  type: 'button',
                                  className: 'pt-pm-icon-btn',
                                  'aria-label': uiText('复制内容', 'Copy content'),
                                  'data-pt-tip': uiText('复制内容', 'Copy content'),
                                  onClick: () => {
                                    void copyToClipboard(activePrompt.content).then(ok => {
                                      if (ok) toast(uiText('已复制', 'Copied'));
                                    });
                                  }
                                }, svgPath(h, ICONS.copy, 13)),
                                h('button', {
                                  type: 'button',
                                  className: 'pt-pm-icon-btn',
                                  'aria-label': uiText('编辑提示词', 'Edit Prompt'),
                                  'data-pt-tip': uiText('编辑提示词', 'Edit Prompt'),
                                  'data-testid': 'agy-prompt-detail-edit',
                                  onClick: () => startEdit(activePrompt)
                                }, svgPath(h, ICONS.edit, 13)),
                                confirmDeleteId === activePrompt.id
                                  ? h('button', {
                                      type: 'button',
                                      className: 'pt-pm-confirm-del',
                                      'data-testid': 'agy-prompt-confirm-delete',
                                      onClick: () => { void handleDelete(activePrompt.id); }
                                    }, uiText('确认删除', 'Confirm delete'))
                                  : h('button', {
                                      type: 'button',
                                      className: 'pt-pm-icon-btn',
                                      'data-tone': 'danger',
                                      'aria-label': uiText('删除', 'Delete'),
                                      'data-pt-tip': uiText('删除', 'Delete'),
                                      'data-testid': 'agy-prompt-detail-delete',
                                      onClick: () => { void handleDelete(activePrompt.id); }
                                    }, svgPath(h, ICONS.trash, 13)))),
                            h('div', { className: 'pt-pm-preview', 'data-testid': 'agy-prompt-preview' }, activePrompt.content),
                            h('div', { className: 'pt-pm-footer' },
                              h('div', { className: 'pt-pm-hints' },
                                h('span', { className: 'pt-pm-hint' }, h('kbd', { className: 'pt-pm-kbd' }, '↑↓'), uiText('切换', 'Navigate')),
                                h('span', { className: 'pt-pm-hint' }, h('kbd', { className: 'pt-pm-kbd' }, 'Enter'), hasComposer ? uiText('插入', 'Insert') : uiText('复制', 'Copy')),
                                h('span', { className: 'pt-pm-hint' }, h('kbd', { className: 'pt-pm-kbd' }, 'Esc'), uiText('关闭', 'Close'))),
                              h('div', { className: 'pt-pm-btn-row' },
                                h('button', {
                                  type: 'button',
                                  className: 'pt-pm-btn',
                                  'data-primary': 'true',
                                  'data-testid': 'agy-prompt-insert-btn',
                                  onClick: () => handleInsert(activePrompt)
                                }, hasComposer ? uiText('插入到输入框', 'Insert into composer') : uiText('复制内容', 'Copy content')))))
                        : h('div', { className: 'pt-pm-empty', style: { minHeight: '180px' } },
                            h('div', { className: 'pt-pm-empty-desc' }, uiText('未找到匹配的提示词', 'No matching prompts')))))));
    }

    function openPopover({ mode = 'browse', anchorEl = null, anchorRect = null, composerEl = null, savedRange = null, initialContent = '', fromSettings = false } = {}) {
      if (!isActive() || !doc.body) return;
      ensureStyle();
      closeSelectionMenu();
      closePopover();
      const rect = anchorRect || (anchorEl?.getBoundingClientRect ? anchorEl.getBoundingClientRect() : null);
      const resolvedComposer = composerEl || (mode === 'browse' && !fromSettings
        ? doc.querySelector?.('[data-testid="conversation-view"] [data-testid="agent-input-box"] [contenteditable="true"],[data-testid="agent-input-box"] [contenteditable="true"],.surface-composer-card [contenteditable="true"]')
        : null);
      const hasComposer = Boolean(resolvedComposer && resolvedComposer.isConnected !== false && mode !== 'quick-save' && !fromSettings);
      popoverState = {
        mode,
        anchorRect: rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height } : null,
        composerEl: resolvedComposer,
        savedRange,
        hasComposer,
        initialContent
      };
      popoverMount = doc.createElement('div');
      popoverMount.dataset.agyPowertoolsRoot = 'prompt-popover';
      doc.body.appendChild(popoverMount);
      popoverRoot = RDOM.createRoot(popoverMount);
      popoverRoot.render(h(PromptPopoverView, { initial: popoverState }));
      if (!loadedOnce || mode === 'browse') void refreshPrompts();
    }

    function openSavePrompt(selectedText, point = null) {
      const content = String(selectedText || '').trim();
      if (!content || !isActive()) return;
      const anchorRect = point && Number.isFinite(point.x) && Number.isFinite(point.y)
        ? { left: point.x, top: point.y, right: point.x, bottom: point.y, width: 0, height: 0 }
        : null;
      openPopover({ mode: 'quick-save', anchorRect, initialContent: content });
    }

    function captureComposerContext(triggerBtn) {
      const card = triggerBtn?.closest?.('.surface-composer-card,[data-testid="agent-input-box"],form') || null;
      const composerEl = card?.querySelector?.('[contenteditable="true"]') || null;
      let savedRange = null;
      try {
        const sel = win?.getSelection?.();
        if (sel && sel.rangeCount > 0) {
          const r = sel.getRangeAt(0);
          if (composerEl && composerEl.contains?.(r.startContainer) && composerEl.contains?.(r.endContainer)) {
            savedRange = r.cloneRange();
          }
        }
      } catch {}
      const rect = triggerBtn?.getBoundingClientRect ? triggerBtn.getBoundingClientRect() : null;
      lastPlusContext = {
        triggerBtn,
        composerEl,
        savedRange,
        anchorRect: rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height } : null,
        at: Date.now()
      };
    }

    function isAddContextMenu(el) {
      if (!el || el.nodeType !== 1) return false;
      if (el.hasAttribute?.('data-closed')) return false;
      if (el.closest?.('[data-agy-powertools-root]')) return false;
      if (el.querySelector?.('[data-testid="chat-composer-context-files"],[data-testid="chat-composer-context-mentions"]')) return true;
      const headers = el.querySelectorAll?.('[data-testid="menu-section-header"],[role="group"] > [role="presentation"],[role="presentation"]') || [];
      for (const hd of headers) {
        if (hd.children?.length > 0 && !hd.getAttribute?.('data-testid')) continue;
        const orig = String(hd.getAttribute?.('data-agy-orig') || '').trim();
        const txt = String(hd.textContent || '').trim();
        if ((orig && ADD_CONTEXT_HEADER_RE.test(orig)) || (txt && txt.length <= 40 && ADD_CONTEXT_HEADER_RE.test(txt))) return true;
      }
      return false;
    }

    function findAddContextMenuContainer(node) {
      const menus = node?.querySelectorAll?.('[role="menu"]') || [];
      const found = [];
      for (const m of menus) {
        if (isAddContextMenu(m)) found.push(m);
      }
      if (!found.length && node?.querySelectorAll) {
        const headers = node.querySelectorAll('[data-testid="menu-section-header"]');
        for (const hd of headers) {
          const orig = String(hd.getAttribute?.('data-agy-orig') || '').trim();
          const txt = String(hd.textContent || '').trim();
          if (!ADD_CONTEXT_HEADER_RE.test(orig) && !ADD_CONTEXT_HEADER_RE.test(txt)) continue;
          const box = hd.closest?.('[role="menu"],[data-side],[data-radix-popper-content-wrapper] > div') || hd.parentElement?.parentElement;
          if (box && !found.includes(box) && !box.closest?.('[data-agy-powertools-root]')) found.push(box);
        }
      }
      return found;
    }

    function dismissNativeMenu(menuEl, triggerBtn) {
      try {
        if (menuEl && typeof menuEl === 'object') {
          const fk = Object.keys(menuEl).find(k => k.startsWith('__reactFiber'));
          let f = fk ? menuEl[fk] : null;
          for (let i = 0; f && i < 35; i++, f = f.return) {
            const p = f.memoizedProps;
            if (typeof p?.value?.store?.setOpen === 'function') {
              p.value.store.setOpen(false, { reason: 'item-press', event: new (win?.Event || Event)('click') });
              break;
            }
            if (typeof p?.onOpenChange === 'function' && p.open === true) {
              p.onOpenChange(false);
              break;
            }
          }
        }
        const KeyboardEventCtor = win?.KeyboardEvent || globalThis.KeyboardEvent;
        if (typeof KeyboardEventCtor === 'function') {
          const makeEsc = () => new KeyboardEventCtor('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
          menuEl?.dispatchEvent?.(makeEsc());
          doc.dispatchEvent?.(makeEsc());
          win?.dispatchEvent?.(makeEsc());
        }
        if (menuEl?.isConnected && !menuEl.hasAttribute?.('data-closed') && triggerBtn?.isConnected && triggerBtn.getAttribute?.('aria-expanded') === 'true') {
          triggerBtn.click?.();
        }
      } catch {}
    }

    function injectAddContextMenus() {
      if (!isActive() || !doc.body) {
        const stale = doc.querySelectorAll?.('[data-agy-powertools-root="prompt-menu-entry"]') || [];
        for (const el of stale) el.remove();
        return;
      }
      const menus = findAddContextMenuContainer(doc);
      if (!menus.length) return;
      ensureStyle();
      const labelText = uiText('插入提示词', 'Insert Prompt');
      for (const menu of menus) {
        const existing = menu.querySelector?.('[data-agy-powertools-root="prompt-menu-entry"]');
        if (existing) {
          const labelSpan = existing.querySelector?.('.truncate');
          if (labelSpan && labelSpan.textContent !== labelText) labelSpan.textContent = labelText;
          continue;
        }
        const wrap = doc.createElement('div');
        wrap.dataset.agyPowertoolsRoot = 'prompt-menu-entry';
        const sep = doc.createElement('div');
        sep.className = 'pt-pm-menu-sep';
        sep.setAttribute('role', 'separator');
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'menuitem');
        btn.setAttribute('data-testid', 'agy-prompt-menu-item');
        btn.className = 'pt-pm-menu-item';
        btn.appendChild(createSvgDom(doc, ICONS.prompt, 14));
        const span = doc.createElement('span');
        span.className = 'truncate';
        span.textContent = labelText;
        btn.appendChild(span);
        btn.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          const ctx = (lastPlusContext && Date.now() - lastPlusContext.at < 30_000) ? lastPlusContext : null;
          const fallbackTrigger = ctx?.triggerBtn?.isConnected
            ? ctx.triggerBtn
            : doc.querySelector?.('button[aria-label="Add context"][aria-expanded="true"],[data-testid="chat-composer-attach"][aria-expanded="true"]')
              || doc.querySelector?.('button[aria-label="Add context"],[data-testid="chat-composer-attach"]');
          const fallbackRect = ctx?.anchorRect || (fallbackTrigger?.getBoundingClientRect ? fallbackTrigger.getBoundingClientRect() : null);
          const fallbackComposer = ctx?.composerEl?.isConnected
            ? ctx.composerEl
            : fallbackTrigger?.closest?.('.surface-composer-card,[data-testid="agent-input-box"],form')?.querySelector?.('[contenteditable="true"]') || null;
          dismissNativeMenu(menu, fallbackTrigger || null);
          const openNow = () => openPopover({
            mode: 'browse',
            anchorEl: fallbackTrigger || null,
            anchorRect: fallbackRect,
            composerEl: fallbackComposer,
            savedRange: ctx?.savedRange || null
          });
          if (typeof setTimeout === 'function') setTimeout(openNow, 0);
          else openNow();
        });
        wrap.appendChild(sep);
        wrap.appendChild(btn);
        menu.appendChild(wrap);
        const adjustMenuTop = () => {
          if (!menu.isConnected || menu.getAttribute?.('data-side') !== 'top') return;
          try {
            const menuRect = menu.getBoundingClientRect?.();
            const activeTrigger = lastPlusContext?.triggerBtn?.isConnected
              ? lastPlusContext.triggerBtn
              : doc.querySelector?.('button[aria-label="Add context"][aria-expanded="true"],[data-testid="chat-composer-attach"][aria-expanded="true"]');
            const anchorTop = Number.isFinite(lastPlusContext?.anchorRect?.top)
              ? lastPlusContext.anchorRect.top
              : activeTrigger?.getBoundingClientRect?.()?.top;
            if (!menuRect || !Number.isFinite(anchorTop)) return;
            const prevMargin = parseFloat(menu.style.marginTop) || 0;
            const overflow = Math.ceil(menuRect.bottom - (anchorTop - 4));
            if (overflow > 0) {
              const nextMargin = Math.max(-120, Math.round(prevMargin - overflow));
              menu.style.marginTop = `${nextMargin}px`;
            }
          } catch {}
        };
        adjustMenuTop();
        if (typeof win?.requestAnimationFrame === 'function') {
          win.requestAnimationFrame(() => adjustMenuTop());
        }
      }
    }

    function showSelectionMenu({ x, y, text, editable, target }) {
      const cleanText = String(text || '').trim();
      if (!cleanText || !isActive()) return false;
      const point = { x, y };
      const nativeShow = win?.electronNative?.showContextMenu;
      if (typeof nativeShow === 'function') {
        const items = [];
        const actions = new Map();
        if (editable) {
          items.push({ id: 'agy-sel-cut', label: uiText('剪切', 'Cut'), type: 'normal', accelerator: 'CmdOrCtrl+X' });
          actions.set('agy-sel-cut', () => { try { doc.execCommand?.('cut'); } catch {} });
        }
        items.push({ id: 'agy-sel-copy', label: uiText('复制', 'Copy'), type: 'normal', accelerator: 'CmdOrCtrl+C' });
        actions.set('agy-sel-copy', () => { void copyToClipboard(cleanText); });
        if (editable) {
          items.push({ id: 'agy-sel-paste', label: uiText('粘贴', 'Paste'), type: 'normal', accelerator: 'CmdOrCtrl+V' });
          actions.set('agy-sel-paste', () => {
            void win?.navigator?.clipboard?.readText?.().then(clip => {
              if (!clip) return;
              if (target?.closest?.('.surface-composer-card,[data-testid="agent-input-box"]')) {
                env.adapter?.insertComposerText?.(clip, target);
              } else {
                try { doc.execCommand?.('insertText', false, clip); } catch {}
              }
            }).catch(() => {});
          });
        }
        items.push({ id: 'agy-sel-sep', type: 'separator' });
        items.push({ id: 'agy-save-as-prompt', label: uiText('保存为 Prompt', 'Save as Prompt'), type: 'normal' });
        actions.set('agy-save-as-prompt', () => openSavePrompt(cleanText, point));
        void Promise.resolve(nativeShow(items)).then(chosen => {
          if (chosen && actions.has(chosen)) actions.get(chosen)();
        }).catch(() => {});
        return true;
      }

      // DOM fallback when Electron native menu is unavailable
      ensureStyle();
      closeSelectionMenu();
      const mount = doc.createElement('div');
      mount.dataset.agyPowertoolsRoot = 'prompt-selection-menu';
      const menu = doc.createElement('div');
      menu.className = 'pt-pm-ctx-menu';
      menu.setAttribute('role', 'menu');
      menu.setAttribute('data-testid', 'agy-prompt-selection-menu');
      const vw = Number(win?.innerWidth) || 1200;
      const vh = Number(win?.innerHeight) || 800;
      menu.style.left = `${Math.max(8, Math.min(vw - 184, x))}px`;
      menu.style.top = `${Math.max(8, Math.min(vh - 130, y))}px`;

      const menuCtrl = typeof AbortController === 'function' ? new AbortController() : null;
      const cleanup = () => {
        menuCtrl?.abort?.();
        mount.remove();
        if (activeCtxMenuCleanup === cleanup) activeCtxMenuCleanup = null;
      };
      activeCtxMenuCleanup = cleanup;

      const addItem = (label, iconPaths, onClick, testId) => {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'pt-pm-menu-item';
        btn.setAttribute('role', 'menuitem');
        if (testId) btn.setAttribute('data-testid', testId);
        if (iconPaths) btn.appendChild(createSvgDom(doc, iconPaths, 14));
        const sp = doc.createElement('span');
        sp.className = 'truncate';
        sp.textContent = label;
        btn.appendChild(sp);
        btn.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          cleanup();
          onClick();
        });
        menu.appendChild(btn);
      };

      addItem(uiText('复制', 'Copy'), ICONS.copy, () => { void copyToClipboard(cleanText); }, 'agy-sel-copy');
      const sep = doc.createElement('div');
      sep.className = 'pt-pm-menu-sep';
      sep.setAttribute('role', 'separator');
      menu.appendChild(sep);
      addItem(uiText('保存为 Prompt', 'Save as Prompt'), ICONS.prompt, () => openSavePrompt(cleanText, point), 'agy-sel-save-prompt');
      mount.appendChild(menu);
      doc.body?.appendChild(mount);

      const sig = menuCtrl ? { signal: menuCtrl.signal } : undefined;
      doc.addEventListener('mousedown', e => { if (!menu.contains(e.target)) cleanup(); }, { capture: true, ...(sig || {}) });
      doc.addEventListener('keydown', e => { if (e.key === 'Escape') cleanup(); }, { capture: true, ...(sig || {}) });
      win?.addEventListener?.('blur', cleanup, sig);
      win?.addEventListener?.('resize', cleanup, sig);
      return true;
    }

    const onPointerDownCapture = event => {
      if (!isActive()) return;
      const btn = event.target?.closest?.('button[aria-label="Add context"],[data-testid="chat-composer-attach"]');
      if (btn) captureComposerContext(btn);
    };
    const sigOpt = controller ? { capture: true, signal: controller.signal } : { capture: true };
    doc.addEventListener?.('pointerdown', onPointerDownCapture, sigOpt);
    doc.addEventListener?.('click', onPointerDownCapture, sigOpt);

    if (typeof MutationObserver === 'function' && doc.body) {
      menuObserver = new MutationObserver(mutations => {
        if (pendingMenuScan || !isActive() || !mutations.some(affectsMenu)) return;
        const ticket = pendingMenuScan = {};
        Promise.resolve().then(() => {
          if (pendingMenuScan !== ticket) return;
          pendingMenuScan = null;
          if (isActive()) injectAddContextMenus();
        });
      });
      menuObserver.observe(doc.body, { childList: true, subtree: true });
    }

    function sync() {
      if (disposed) return;
      const config = isActive() ? uiText('插入提示词', 'Insert Prompt') : null;
      if (config === menuConfig) return;
      menuConfig = config;
      pendingMenuScan = null;
      if (config === null) {
        closePopover();
        closeSelectionMenu();
        const stale = doc.querySelectorAll?.('[data-agy-powertools-root="prompt-menu-entry"]') || [];
        for (const el of stale) el.remove();
        removeStyle();
        return;
      }
      injectAddContextMenus();
    }

    function dispose() {
      disposed = true;
      controller?.abort?.();
      pendingMenuScan = null;
      menuObserver?.disconnect?.();
      menuObserver = null;
      closePopover();
      closeSelectionMenu();
      const stale = doc.querySelectorAll?.('[data-agy-powertools-root="prompt-menu-entry"]') || [];
      for (const el of stale) el.remove();
      removeStyle();
      listeners.clear();
    }

    return {
      sync,
      openPopover,
      openSavePrompt,
      closePopover,
      showSelectionMenu,
      getPrompts: () => prompts.slice(),
      refreshPrompts,
      dispose
    };
  }

  globalThis.__agyPromptManager = createPromptManager;
  globalThis.__agyPromptManagerHelpers = {
    buildStylesheet,
    ADD_CONTEXT_HEADER_RE,
    fallbackSuggestName
  };
})();
