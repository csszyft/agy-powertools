import { PLUGIN_VERSION, sanitizeModConfig } from './config.mjs';

function ptmodGreetingRunner(expectedOrigin, rawModConfig, revision, pluginVersion) {
  if (typeof window !== 'object' || window !== window.top) return;
  if (expectedOrigin && location.origin !== expectedOrigin) return;

  const BUILD_ID = pluginVersion;
  // 若已有同构建实例在运行，优先走无损热更新分支，避免闪烁销毁已挂载的设置输入框焦点
  if (globalThis.__ptmodGreeting?.buildId === BUILD_ID && typeof globalThis.__ptmodGreeting.applyConfig === 'function') {
    globalThis.__ptmodGreeting.applyConfig(rawModConfig, revision);
    return;
  }
  try { globalThis.__ptmodGreeting?.dispose?.(); } catch {}

  const STYLE_ID = 'ptmod-greeting-style';
  const origTextMap = globalThis.__ptmodGreetingOrigMap instanceof WeakMap
    ? globalThis.__ptmodGreetingOrigMap
    : (globalThis.__ptmodGreetingOrigMap = new WeakMap());
  const appliedTextMap = globalThis.__ptmodGreetingAppliedMap instanceof WeakMap
    ? globalThis.__ptmodGreetingAppliedMap
    : (globalThis.__ptmodGreetingAppliedMap = new WeakMap());

  let disposed = false;
  let currentRev = Number(revision) || 1;
  let currentEnabled = rawModConfig?.enabled !== false;
  let currentHonorific = sanitizeText(rawModConfig?.honorific);

  const abortController = new AbortController();
  const { signal } = abortController;
  const cleanups = [];
  const syncedInputs = new Set();

  function onCleanup(fn) {
    if (typeof fn === 'function') cleanups.push(fn);
  }

  function sanitizeText(val) {
    if (typeof val !== 'string') return '';
    return val.replace(/[\r\n\u0000-\u001f\u00b7\u2022\u2027\u30fb]/g, '').trim().slice(0, 24);
  }

  function getPtSettings() {
    return globalThis.__agyPowertools?.settings || globalThis.__agyInitialSettings || {};
  }

  function currentLang() {
    return String(getPtSettings().language || document.documentElement?.lang || navigator?.language || 'zh-CN');
  }

  function isZhLang() {
    return /^zh/i.test(currentLang());
  }

  function isZhTw() {
    return /^zh[-_](?:tw|hk|mo|hant)/i.test(currentLang());
  }

  function localizeZh(zhText) {
    if (isZhTw() && typeof globalThis.__agyToZhTw === 'function') {
      try { return globalThis.__agyToZhTw(zhText); } catch {}
    }
    return zhText;
  }

  function uiText(zh, en) {
    return isZhLang() ? localizeZh(zh) : en;
  }

  function transformGreetingText(trimmed, honorific) {
    if (!trimmed || !honorific) return null;
    const h = honorific;
    const zhMode = isZhLang();

    if (/^(?:Hey\s+.+?,\s+what should we build today\??|嗨(?:[，,\s]+.+?)?[，,]\s*(?:今天我们要构建什么|今天打算构建点什么)[？?]|嗨(?:[，,\s]+.+?)?[，,]\s*(?:今天我們要構建什麼|今天打算構建點什麼)[？?])$/i.test(trimmed)) {
      return zhMode ? localizeZh(`嗨，${h}，今天我们要构建什么？`) : `Hey ${h}, what should we build today?`;
    }
    if (/^(?:Welcome back(?:,\s*.+?)?\.\s*Where should we pick up\??|欢迎回来(?:[，,\s]*.+?)?[。.]\s*(?:我们|要)从哪里继续[？?]|歡迎回來(?:[，,\s]*.+?)?[。.]\s*(?:我們|要)從哪裡繼續[？?])$/i.test(trimmed)) {
      return zhMode ? localizeZh(`欢迎回来，${h}。我们从哪里继续？`) : `Welcome back, ${h}. Where should we pick up?`;
    }
    if (/^(?:Good to see you(?:,\s*.+?)?\.\s*What['’]s next\??|很高兴见到[您你](?:[，,\s]*.+?)?[。.]\s*接下来做什么[？?]|很高興見到[您你](?:[，,\s]*.+?)?[。.]\s*接下來做什麼[？?])$/i.test(trimmed)) {
      return zhMode ? localizeZh(`很高兴见到您，${h}。接下来做什么？`) : `Good to see you, ${h}. What's next?`;
    }
    if (/^(?:Good to see you(?:,\s*.+?)?[!.]?|很高兴见到[您你](?:[，,\s]+.+?)?[！!。.]?|很高興見到[您你](?:[，,\s]+.+?)?[！!。.]?)$/i.test(trimmed)) {
      return zhMode ? localizeZh(`很高兴见到您，${h}`) : `Good to see you, ${h}`;
    }
    if (/^(?:Hi|Hello|Hey)\s+.+?,\s*(?:what|how) can I help(?: you)?(?: with)?(?: today)?\??$/i.test(trimmed) || /^(?:[您你]好)(?:[，,\s]+.+?)?[，,]\s*有什么可以帮[您你][？?]$/i.test(trimmed)) {
      return zhMode ? localizeZh(`您好，${h}，有什么可以帮您？`) : `Hello ${h}, how can I help you today?`;
    }
    if (/^(?:What should we build today|What are we building today|What would you like to build today|What would you like to work on(?: today)?)\??$/i.test(trimmed)) {
      return zhMode ? localizeZh(`${h}，今天我们要构建什么？`) : `${h}, what should we build today?`;
    }
    if (/^(?:Good morning|Good afternoon|Good evening)(?:,\s*.+?)?[!.]?$/i.test(trimmed)) {
      if (zhMode) {
        const prefix = /morning/i.test(trimmed) ? '早上好' : /afternoon/i.test(trimmed) ? '下午好' : '晚上好';
        return localizeZh(`${prefix}，${h}`);
      }
      const enPrefix = /morning/i.test(trimmed) ? 'Good morning' : /afternoon/i.test(trimmed) ? 'Good afternoon' : 'Good evening';
      return `${enPrefix}, ${h}`;
    }
    const zhTimeGreet = trimmed.match(/^(早上好|下午好|晚上好|早安|午安|晚安)(?:[，,\s]+(.+?))?[！!。.]?$/);
    if (zhTimeGreet) {
      return localizeZh(`${zhTimeGreet[1]}，${h}`);
    }
    return null;
  }

  function applyOrRestoreGreeting() {
    if (disposed || typeof document !== 'object') return;
    const container = document.querySelector?.('[data-testid="home-greeting"]');
    if (!container) return;

    const shouldReplace = currentEnabled && Boolean(currentHonorific);
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const curRaw = String(node.nodeValue ?? '');
      if (!curRaw.trim()) continue;

      const lastApplied = appliedTextMap.get(node);
      let origRaw = origTextMap.get(node);
      if (origRaw === undefined || (lastApplied !== undefined && curRaw !== lastApplied)) {
        origRaw = curRaw;
        origTextMap.set(node, origRaw);
      }

      if (!shouldReplace) {
        if (lastApplied !== undefined && curRaw === lastApplied && origRaw !== undefined && curRaw !== origRaw) {
          node.nodeValue = origRaw;
        }
        appliedTextMap.delete(node);
        continue;
      }

      const baseTrimmed = String(origRaw || '').trim();
      const replaced = transformGreetingText(baseTrimmed, currentHonorific);
      if (replaced) {
        const lead = origRaw.match(/^\s*/)?.[0] || '';
        const trail = origRaw.match(/\s*$/)?.[0] || '';
        const nextRaw = `${lead}${replaced}${trail}`;
        appliedTextMap.set(node, nextRaw);
        if (node.nodeValue !== nextRaw) {
          node.nodeValue = nextRaw;
        }
      }
    }
  }

  // 0ms 首屏零闪烁抢先监听（仅在配置了非空称谓时激活，默认空值保持零额外开销）
  let preBootObserver = null;
  let preBootTimer = null;
  function stopPreBootObserver() {
    if (preBootObserver) {
      try { preBootObserver.disconnect(); } catch {}
      preBootObserver = null;
    }
    if (preBootTimer) {
      clearTimeout(preBootTimer);
      preBootTimer = null;
    }
  }

  function ensurePreBootObserver() {
    stopPreBootObserver();
    if (!currentEnabled || !currentHonorific || typeof MutationObserver !== 'function') return;
    if (location.pathname !== '/') return;
    applyOrRestoreGreeting();
    if (document.documentElement) {
      preBootObserver = new MutationObserver(() => {
        if (location.pathname === '/') applyOrRestoreGreeting();
      });
      preBootObserver.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
      preBootTimer = setTimeout(stopPreBootObserver, 12000);
    }
  }
  onCleanup(stopPreBootObserver);
  ensurePreBootObserver();

  function injectStyle() {
    if (!document.head) return;
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      document.head.appendChild(style);
    }
    style.textContent = [
      '.ptmod-greeting-fallback-row {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 16px;',
      '  padding: 12px 16px;',
      '}',
      '.ptmod-greeting-meta {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 3px;',
      '  min-width: 0;',
      '  flex: 1 1 auto;',
      '}',
      '.ptmod-greeting-title {',
      '  font-size: 13px;',
      '  font-weight: var(--agy-fw-medium, 500);',
      '  line-height: 1.4;',
      '  color: var(--foreground);',
      '}',
      '.ptmod-greeting-desc {',
      '  font-size: 12px;',
      '  line-height: 1.45;',
      '  color: var(--muted-foreground);',
      '}',
      '.ptmod-greeting-controls {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  flex-shrink: 0;',
      '  flex-wrap: wrap;',
      '  justify-content: flex-end;',
      '}',
      '.ptmod-greeting-input {',
      '  width: 176px;',
      '  max-width: 44vw;',
      '  height: 30px;',
      '  padding: 0 10px;',
      '  border-radius: 7px;',
      '  border: 1px solid var(--border);',
      '  background: var(--background);',
      '  color: var(--foreground);',
      '  font: inherit;',
      '  font-size: 12px;',
      '  line-height: 28px;',
      '  box-sizing: border-box;',
      '  outline: none;',
      '  transition: border-color 120ms ease, box-shadow 120ms ease;',
      '}',
      '.ptmod-greeting-input:focus {',
      '  border-color: var(--primary);',
      '  box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary) 18%, transparent);',
      '}',
      '.ptmod-greeting-btn {',
      '  height: 30px;',
      '  padding: 0 10px;',
      '  border-radius: 7px;',
      '  border: 1px solid var(--border);',
      '  background: var(--secondary);',
      '  color: var(--foreground);',
      '  font: inherit;',
      '  font-size: 12px;',
      '  font-weight: var(--agy-fw-medium, 500);',
      '  cursor: pointer;',
      '  white-space: nowrap;',
      '  transition: background-color 120ms ease, opacity 120ms ease;',
      '}',
      '.ptmod-greeting-btn:hover:not(:disabled) {',
      '  background: color-mix(in srgb, var(--foreground) 10%, var(--secondary));',
      '}',
      '.ptmod-greeting-btn:disabled {',
      '  opacity: 0.48;',
      '  cursor: default;',
      '}',
      '.ptmod-greeting-status {',
      '  font-size: 11px;',
      '  line-height: 1.2;',
      '  color: var(--success, #10b981);',
      '  white-space: nowrap;',
      '}'
    ].join('\n');
    onCleanup(() => {
      try { style?.remove?.(); } catch {}
    });
  }

  function persistHonorific(nextRaw) {
    const clean = sanitizeText(nextRaw);
    currentHonorific = clean;
    for (const entry of syncedInputs) {
      if (document.activeElement !== entry.input && entry.input.value !== clean) {
        entry.input.value = clean;
      }
      entry.syncButtons();
    }
    applyOrRestoreGreeting();
    if (typeof globalThis.__ptmodGreetingSave === 'function') {
      try {
        globalThis.__ptmodGreetingSave(JSON.stringify({ honorific: clean }));
      } catch {}
    }
    return clean;
  }

  function createGreetingSettingRow(testId, templateRow) {
    const row = document.createElement('div');
    row.setAttribute('data-testid', testId);
    row.setAttribute('data-ptmod-greeting-ui', '1');
    row.className = (templateRow && typeof templateRow.className === 'string' && templateRow.className.trim())
      ? templateRow.className
      : 'py-2 px-3 w-full bg-transparent flex justify-between gap-4 items-center';

    const meta = document.createElement('div');
    meta.className = 'min-w-0 flex-1 flex flex-col gap-0.5';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'flex min-w-0 items-center gap-1.5';
    const titleEl = document.createElement('span');
    titleEl.className = 'min-w-0';
    titleEl.textContent = uiText('首页欢迎语称谓', 'Home greeting honorific');
    titleWrap.appendChild(titleEl);

    const descEl = document.createElement('span');
    descEl.className = 'text-sm text-muted-foreground whitespace-pre-wrap';
    descEl.textContent = uiText(
      '自定义首页问候语中的称呼；留空则保持原生账户名称不替换。',
      'Customize the honorific in the home greeting; leave empty to keep your default account name.'
    );

    meta.appendChild(titleWrap);
    meta.appendChild(descEl);

    const controls = document.createElement('div');
    controls.className = 'shrink-0 ptmod-greeting-controls';

    const statusEl = document.createElement('span');
    statusEl.className = 'ptmod-greeting-status';
    statusEl.setAttribute('aria-live', 'polite');

    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 24;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.className = 'ptmod-greeting-input';
    input.setAttribute('data-testid', `${testId}-input`);
    input.placeholder = uiText('留空默认不替换（如：阁下）', 'Empty = default (e.g. Sir)');
    input.value = currentHonorific;

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'ptmod-greeting-btn';
    saveBtn.setAttribute('data-testid', `${testId}-save`);
    saveBtn.textContent = uiText('保存', 'Save');

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'ptmod-greeting-btn';
    resetBtn.setAttribute('data-testid', `${testId}-reset`);
    resetBtn.textContent = uiText('恢复默认', 'Default');

    let statusTimer = null;
    const flashStatus = msg => {
      if (statusTimer) clearTimeout(statusTimer);
      statusEl.textContent = msg;
      statusTimer = setTimeout(() => {
        statusEl.textContent = '';
      }, 1800);
    };

    const syncButtons = () => {
      const draft = sanitizeText(input.value);
      saveBtn.disabled = draft === currentHonorific;
      resetBtn.disabled = !currentHonorific && !draft;
    };
    syncButtons();

    const commitValue = val => {
      const saved = persistHonorific(val);
      input.value = saved;
      syncButtons();
      flashStatus(saved ? uiText('已生效', 'Saved') : uiText('已恢复默认', 'Default restored'));
    };

    input.addEventListener('input', syncButtons, { signal });
    input.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        commitValue(input.value);
      } else if (ev.key === 'Escape') {
        input.value = currentHonorific;
        syncButtons();
        input.blur();
      }
    }, { signal });
    input.addEventListener('blur', () => {
      const draft = sanitizeText(input.value);
      if (draft !== currentHonorific) {
        commitValue(draft);
      }
    }, { signal });

    saveBtn.addEventListener('click', () => commitValue(input.value), { signal });
    resetBtn.addEventListener('click', () => commitValue(''), { signal });

    controls.appendChild(statusEl);
    controls.appendChild(input);
    controls.appendChild(saveBtn);
    controls.appendChild(resetBtn);

    row.appendChild(meta);
    row.appendChild(controls);

    const record = { row, input, syncButtons, refreshLocale() {
      titleEl.textContent = uiText('首页欢迎语称谓', 'Home greeting honorific');
      descEl.textContent = uiText(
        '自定义首页问候语中的称呼；留空则保持原生账户名称不替换。',
        'Customize the honorific in the home greeting; leave empty to keep your default account name.'
      );
      input.placeholder = uiText('留空默认不替换（如：阁下）', 'Empty = default (e.g. Sir)');
      saveBtn.textContent = uiText('保存', 'Save');
      resetBtn.textContent = uiText('恢复默认', 'Default');
    } };
    syncedInputs.add(record);
    return record;
  }

  function pruneDetachedInputs() {
    for (const entry of [...syncedInputs]) {
      if (!entry.row.isConnected) {
        syncedInputs.delete(entry);
      }
    }
  }

  function findNativeAppearanceCard() {
    const onSettingsRoute = location.pathname.startsWith('/settings');
    const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(d => !d.closest('[data-agy-powertools-root]'));
    if (!onSettingsRoute && !dialogs.length) return null;

    const scopes = onSettingsRoute ? [document] : dialogs;
    const appearanceHeadingRe = /^(?:外观|Appearance|主题|Theme|界面与外观|个性化|Personalization)$/i;
    const appearanceItemRe = /隐藏节日氛围特效|Hide Seasonal Touches|隐藏姓名与邮箱|Hide name and email|配色主题|Color [Tt]heme/;

    for (const scope of scopes) {
      const cards = [...scope.querySelectorAll('.agy-card')].filter(el => !el.closest('[data-agy-powertools-root]'));
      for (const card of cards) {
        const prevText = String(card.previousElementSibling?.textContent || '').trim();
        if (appearanceHeadingRe.test(prevText)) return card;
        const heading = card.parentElement?.querySelector?.('h1,h2,h3,h4,[role="heading"]');
        if (heading && appearanceHeadingRe.test(String(heading.textContent || '').trim())) return card;
        if (appearanceItemRe.test(String(card.textContent || ''))) return card;
      }
      if (onSettingsRoute && /appearance/i.test(location.pathname + location.search + location.hash) && cards.length) {
        return cards[0];
      }
    }
    return null;
  }

  function syncSettingsUi() {
    if (disposed || !currentEnabled || !document.body) return;
    pruneDetachedInputs();

    // 1. Powertools「设置 -> 常规与外观」语言行下方直接挂载（兼容完整 /powertools 页与右上角快捷概览浮窗）
    const langRows = document.querySelectorAll('[data-testid="agy-setting-row-language"]');
    for (const langRow of langRows) {
      const parent = langRow.parentElement;
      if (!parent) continue;
      const existing = parent.querySelector('[data-testid="ptmod-greeting-setting-row"]');
      if (!existing) {
        const created = createGreetingSettingRow('ptmod-greeting-setting-row', langRow);
        langRow.insertAdjacentElement('afterend', created.row);
      }
    }

    // 2. Powertools 设置面板搜索过滤支持（当搜索词命中「欢迎/称谓/问候/阁下/外观/greeting」时展示）
    const searchMatchRe = /欢迎|问候|称谓|称呼|阁下|名字|外观|greeting|honorific|welcome|appearance/i;
    const ptRoots = document.querySelectorAll('[data-agy-powertools-root]');
    for (const root of ptRoots) {
      const hasLangRow = Boolean(root.querySelector('[data-testid="agy-setting-row-language"]'));
      const searchInput = root.querySelector('input[type="search"], input[placeholder*="搜索设置"], input[placeholder*="Search settings"]');
      const query = String(searchInput?.value || '').trim();
      const existingCard = root.querySelector('[data-testid="ptmod-greeting-search-card"]');
      if (!hasLangRow && searchInput && query && searchMatchRe.test(query)) {
        if (!existingCard) {
          const card = document.createElement('div');
          card.setAttribute('data-testid', 'ptmod-greeting-search-card');
          card.setAttribute('data-ptmod-greeting-ui', '1');
          card.className = 'agy-card bg-transparent rounded-xl border border-border overflow-hidden divide-y divide-border';
          const created = createGreetingSettingRow('ptmod-greeting-search-row', null);
          card.appendChild(created.row);
          const listHost = searchInput.closest('div')?.parentElement || root;
          listHost.appendChild(card);
        }
      } else if (existingCard) {
        existingCard.remove();
      }
    }

    // 3. Antigravity 原生「设置 -> 外观 (Appearance)」卡片挂载
    const nativeCard = findNativeAppearanceCard();
    if (nativeCard) {
      if (!nativeCard.querySelector('[data-testid="ptmod-greeting-native-row"]')) {
        const templateRow = nativeCard.firstElementChild;
        const created = createGreetingSettingRow('ptmod-greeting-native-row', templateRow);
        nativeCard.appendChild(created.row);
      }
    }
  }

  function startRuntime() {
    injectStyle();
    applyOrRestoreGreeting();
    syncSettingsUi();

    let rafId = 0;
    const scheduleSync = () => {
      if (rafId || disposed) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (disposed) return;
        if (location.pathname === '/') applyOrRestoreGreeting();
        syncSettingsUi();
      });
    };

    // 仅在首页或外观设置行出现时调度，日常对话流式输出 0 开销
    const observer = new MutationObserver(records => {
      if (location.pathname === '/') {
        scheduleSync();
        return;
      }
      for (const rec of records) {
        if (!rec.addedNodes?.length) continue;
        for (const n of rec.addedNodes) {
          if (n.nodeType !== Node.ELEMENT_NODE) continue;
          if (
            n.getAttribute?.('data-testid') === 'agy-setting-row-language' ||
            n.querySelector?.('[data-testid="agy-setting-row-language"]')
          ) {
            scheduleSync();
            return;
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    // 搜索框输入实时响应
    const onInput = ev => {
      const t = ev.target;
      if (t instanceof HTMLInputElement && t.closest?.('[data-agy-powertools-root]')) {
        scheduleSync();
      }
    };
    document.addEventListener('input', onInput, { capture: true, passive: true, signal });
    window.addEventListener('popstate', scheduleSync, { passive: true, signal });

    onCleanup(() => {
      try { observer.disconnect(); } catch {}
      if (rafId) cancelAnimationFrame(rafId);
      document.querySelectorAll('[data-ptmod-greeting-ui="1"]').forEach(el => {
        try { el.remove(); } catch {}
      });
      syncedInputs.clear();
    });
  }

  if (document.body) {
    startRuntime();
  } else {
    window.addEventListener('DOMContentLoaded', startRuntime, { once: true, signal });
  }

  globalThis.__ptmodGreeting = {
    version: pluginVersion,
    buildId: BUILD_ID,
    get revision() { return currentRev; },
    get active() { return !disposed && currentEnabled; },
    getConfig() {
      return { enabled: currentEnabled, honorific: currentHonorific };
    },
    setHonorific(val) {
      return persistHonorific(val);
    },
    applyConfig(nextCfg, nextRev) {
      if (disposed) return;
      if (nextRev !== undefined) currentRev = Number(nextRev) || currentRev;
      currentEnabled = nextCfg?.enabled !== false;
      currentHonorific = sanitizeText(nextCfg?.honorific);
      for (const entry of syncedInputs) {
        if (document.activeElement !== entry.input) {
          entry.input.value = currentHonorific;
        }
        entry.refreshLocale();
        entry.syncButtons();
      }
      applyOrRestoreGreeting();
      if (!currentEnabled) {
        document.querySelectorAll('[data-ptmod-greeting-ui="1"]').forEach(el => {
          try { el.remove(); } catch {}
        });
        syncedInputs.clear();
      } else {
        syncSettingsUi();
      }
    },
    dispose() {
      if (disposed) return;
      currentEnabled = false;
      currentHonorific = '';
      try { applyOrRestoreGreeting(); } catch {}
      disposed = true;
      abortController.abort();
      while (cleanups.length) {
        const fn = cleanups.pop();
        try { fn(); } catch {}
      }
    }
  };
}

export function buildGreetingPayload({ origin = '', config = {}, revision = 1 } = {}) {
  const safeCfg = sanitizeModConfig(config);
  return `(${ptmodGreetingRunner.toString()})(${JSON.stringify(String(origin || ''))},${JSON.stringify(safeCfg)},${Number(revision) || 1},${JSON.stringify(PLUGIN_VERSION)});\n//# sourceURL=agy-powertools-mods-greeting-v${PLUGIN_VERSION}.js`;
}

export function buildDisposePayload() {
  return 'try{globalThis.__ptmodGreeting?.dispose?.();delete globalThis.__ptmodGreeting;}catch{}';
}
