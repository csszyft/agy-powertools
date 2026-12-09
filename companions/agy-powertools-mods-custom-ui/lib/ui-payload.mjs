import { PLUGIN_VERSION, sanitizeModConfig } from './config.mjs';

function ptmodCustomUiRunner(expectedOrigin, rawModConfig, revision, pluginVersion = '1.2.2') {
  if (typeof window !== 'object' || window !== window.top) return;
  if (expectedOrigin && location.origin !== expectedOrigin) return;

  try { globalThis.__ptmodCustomUi?.dispose?.(); } catch {}
  try { globalThis.__agyCustomUiDispose?.(); } catch {}
  delete globalThis.__agyCustomUiDispose;

  const modConfig = rawModConfig && typeof rawModConfig === 'object' ? rawModConfig : {};
  const modulesCfg = modConfig.modules && typeof modConfig.modules === 'object' ? modConfig.modules : {};

  if (modConfig.enabled === false) {
    globalThis.__ptmodPopoverSplitActive = false;
    try { window.dispatchEvent(new Event('__ptmod_popover_prefs_changed')); } catch {}
    delete globalThis.__agyCustomUiCompanionActive;
    globalThis.__ptmodCustomUi = { version: pluginVersion, revision, active: false, dispose() {} };
    return;
  }

  globalThis.__agyCustomUiCompanionActive = true;
  globalThis.__ptmodPopoverSplitActive = modulesCfg.independentPopoverQuotaFilter !== false;

  // 模块 0：左下角账号切换弹窗的「仅 Gemini / 5H / 周」筛选状态与主页面「账号与额度」完全独立存储，互不同步干扰
  (function installPanelsPopoverSplitHook() {
    const PREFS_STORAGE_KEY = '__ptmod_popover_quota_prefs_v1';
    function readPopoverPrefs(baseOpts) {
      const fallbackHide = Boolean(baseOpts?.hideClaudeQuota);
      const fallbackWin = baseOpts?.accountQuotaWindow === 'weekly' ? 'weekly' : '5h';
      try {
        const raw = globalThis.localStorage?.getItem?.(PREFS_STORAGE_KEY);
        if (!raw) return { hideClaudeQuota: fallbackHide, accountQuotaWindow: fallbackWin };
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') {
          return { hideClaudeQuota: fallbackHide, accountQuotaWindow: fallbackWin };
        }
        return {
          hideClaudeQuota: typeof parsed.hideClaudeQuota === 'boolean' ? parsed.hideClaudeQuota : fallbackHide,
          accountQuotaWindow: parsed.accountQuotaWindow === 'weekly' || parsed.accountQuotaWindow === '5h'
            ? parsed.accountQuotaWindow
            : fallbackWin
        };
      } catch {
        return { hideClaudeQuota: fallbackHide, accountQuotaWindow: fallbackWin };
      }
    }
    function writePopoverPrefs(next) {
      try {
        globalThis.localStorage?.setItem?.(PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
    }
    if (!globalThis.__ptmodPopoverCaptureInstalled && typeof document === 'object' && typeof document.addEventListener === 'function') {
      globalThis.__ptmodPopoverCaptureInstalled = true;
      const markPopoverEvent = ev => {
        const t = ev?.target;
        if (t && typeof t.closest === 'function' && t.closest('[data-testid="agy-account-popover"]')) {
          globalThis.__ptmodLastPopoverInteractMs = Date.now();
        } else {
          globalThis.__ptmodLastPopoverInteractMs = 0;
        }
      };
      document.addEventListener('pointerdown', markPopoverEvent, true);
      document.addEventListener('click', markPopoverEvent, true);
      document.addEventListener('keydown', markPopoverEvent, true);
    }
    function wrapPanelsFactory(origFactory) {
      if (typeof origFactory !== 'function' || origFactory.__ptmodPopoverSplitWrapped) return origFactory;
      const wrappedFactory = function ptmodWrappedAgyPanels(env) {
        if (!env || typeof env !== 'object') return origFactory.call(this, env);
        let inPopoverScope = false;
        const isPopoverActionContext = () => {
          if (inPopoverScope) return true;
          try {
            const curEvTarget = globalThis.event?.target;
            if (curEvTarget && typeof curEvTarget.closest === 'function') {
              return Boolean(curEvTarget.closest('[data-testid="agy-account-popover"]'));
            }
          } catch {}
          if (Number(globalThis.__ptmodLastPopoverInteractMs) > 0 && Date.now() - globalThis.__ptmodLastPopoverInteractMs < 400) {
            return true;
          }
          try {
            const activeEl = typeof document === 'object' ? document?.activeElement : null;
            if (activeEl && typeof activeEl.closest === 'function' && activeEl.closest('[data-testid="agy-account-popover"]')) {
              return true;
            }
          } catch {}
          return false;
        };
        const listeners = new Set();
        const notifyListeners = () => {
          for (const fn of listeners) {
            try { fn(); } catch {}
          }
        };
        const proxiedEnv = {
          ...env,
          options() {
            const base = env.options?.() || {};
            if (!inPopoverScope || !globalThis.__ptmodPopoverSplitActive) return base;
            const prefs = readPopoverPrefs(base);
            return {
              ...base,
              hideClaudeQuota: prefs.hideClaudeQuota,
              accountQuotaWindow: prefs.accountQuotaWindow
            };
          },
          change(patch) {
            if (isPopoverActionContext() && globalThis.__ptmodPopoverSplitActive && patch && typeof patch === 'object') {
              const rest = { ...patch };
              let localChanged = false;
              if ('hideClaudeQuota' in rest || 'accountQuotaWindow' in rest) {
                const cur = readPopoverPrefs(env.options?.() || {});
                const next = {
                  hideClaudeQuota: 'hideClaudeQuota' in rest ? Boolean(rest.hideClaudeQuota) : cur.hideClaudeQuota,
                  accountQuotaWindow: rest.accountQuotaWindow === 'weekly' || rest.accountQuotaWindow === '5h'
                    ? rest.accountQuotaWindow
                    : cur.accountQuotaWindow
                };
                writePopoverPrefs(next);
                delete rest.hideClaudeQuota;
                delete rest.accountQuotaWindow;
                localChanged = true;
              }
              if (localChanged) {
                notifyListeners();
                try { window.dispatchEvent(new Event('__ptmod_popover_prefs_changed')); } catch {}
                if (Object.keys(rest).length === 0) return Promise.resolve();
                return env.change?.(rest);
              }
            }
            return env.change?.(patch);
          }
        };
        const panels = origFactory.call(this, proxiedEnv);
        const OrigAccountSwitcher = panels?.AccountSwitcher;
        if (typeof OrigAccountSwitcher === 'function') {
          panels.AccountSwitcher = function PtModSplitAccountSwitcher(props) {
            const R = globalThis.React;
            if (R?.useState && R?.useEffect) {
              const [, setRev] = R.useState(0);
              R.useEffect(() => {
                const bump = () => setRev(n => n + 1);
                listeners.add(bump);
                window.addEventListener('__ptmod_popover_prefs_changed', bump);
                return () => {
                  listeners.delete(bump);
                  window.removeEventListener('__ptmod_popover_prefs_changed', bump);
                };
              }, []);
            }
            inPopoverScope = true;
            try {
              return OrigAccountSwitcher(props);
            } finally {
              inPopoverScope = false;
            }
          };
        }
        return panels;
      };
      wrappedFactory.__ptmodPopoverSplitWrapped = true;
      wrappedFactory.__ptmodOrigFactory = origFactory;
      return wrappedFactory;
    }

    const desc = Object.getOwnPropertyDescriptor(globalThis, '__agyPanels');
    if (!desc || !desc.get?.__ptmodPopoverSplitGetter) {
      let currentVal = typeof globalThis.__agyPanels === 'function'
        ? wrapPanelsFactory(globalThis.__agyPanels)
        : globalThis.__agyPanels;
      const getter = function () { return currentVal; };
      getter.__ptmodPopoverSplitGetter = true;
      try {
        Object.defineProperty(globalThis, '__agyPanels', {
          configurable: true,
          enumerable: true,
          get: getter,
          set(v) {
            currentVal = typeof v === 'function' ? wrapPanelsFactory(v) : v;
          }
        });
      } catch {
        if (typeof globalThis.__agyPanels === 'function') {
          globalThis.__agyPanels = wrapPanelsFactory(globalThis.__agyPanels);
        }
      }
    }
    try { window.dispatchEvent(new Event('__ptmod_popover_prefs_changed')); } catch {}
  })();

  // 共享无环 __agyPowertoolsReceive 分发器，避免多伴生插件互相重包死循环
  function registerSharedPtReceiveHandler(pluginKey, handlerFn) {
    let bridge = globalThis.__ptmodHostBridge;
    if (!bridge || typeof bridge !== 'object' || !(bridge.handlers instanceof Map)) {
      bridge = { handlers: new Map() };
      globalThis.__ptmodHostBridge = bridge;
    }
    bridge.handlers.set(pluginKey, handlerFn);
    const ensureAttached = () => {
      const cur = globalThis.__agyPowertoolsReceive;
      if (typeof cur !== 'function' || cur.__ptmodSharedDispatcher) return;
      const prev = cur; // 局部不可变 const，绝不修改
      const dispatcher = function ptmodSharedDispatcher(id, reply) {
        for (const fn of bridge.handlers.values()) {
          try {
            if (fn(id, reply) === true) return;
          } catch {}
        }
        return prev.call(this, id, reply);
      };
      dispatcher.__ptmodSharedDispatcher = true;
      dispatcher.__ptmodPrev = prev;
      globalThis.__agyPowertoolsReceive = dispatcher;
    };
    ensureAttached();
    return {
      ensureAttached,
      unregister() { bridge.handlers.delete(pluginKey); }
    };
  }

  const STYLE_ID = 'ptmod-custom-ui-style';
  const abortController = new AbortController();
  const { signal } = abortController;
  const cleanups = [];
  let disposed = false;

  function onCleanup(fn) {
    if (typeof fn === 'function') cleanups.push(fn);
  }

  function getPt() {
    return globalThis.__agyPowertools || null;
  }

  function getPtSettings() {
    return getPt()?.settings || globalThis.__agyInitialSettings || {};
  }

  function isActive() {
    if (disposed || modConfig.enabled === false) return false;
    return getPtSettings().enabled !== false;
  }

  function isZhLang() {
    const lang = String(getPtSettings().language || navigator?.language || 'zh-CN');
    return /^zh/i.test(lang);
  }

  function uiText(zh, en) {
    return isZhLang() ? zh : en;
  }

  function injectCustomUiStyle() {
    if (!document.head) return null;
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      document.head.appendChild(style);
    }
    style.textContent = [
      'html[data-ptmod-quick-effort="1"] [data-testid="model-selector-panel"] {',
      '  visibility: hidden !important;',
      '  pointer-events: none !important;',
      '}',
      'html[data-ptmod-quick-effort="1"] [data-ptmod-quick-effort-outer="1"] {',
      '  transform: none !important;',
      '  left: 0 !important;',
      '  top: 0 !important;',
      '}',
      'html[data-ptmod-quick-effort="1"] [data-ptmod-quick-effort-main-menu="1"] {',
      '  visibility: hidden !important;',
      '  pointer-events: none !important;',
      '}',
      'html[data-ptmod-quick-effort="1"] [data-ptmod-quick-effort-wrapper="1"] {',
      '  position: fixed !important;',
      '  left: var(--ptmod-qe-left, 16px) !important;',
      '  top: var(--ptmod-qe-top, 16px) !important;',
      '  right: auto !important;',
      '  bottom: auto !important;',
      '  transform: none !important;',
      '  z-index: 9999 !important;',
      '  visibility: visible !important;',
      '  opacity: 1 !important;',
      '  pointer-events: auto !important;',
      '}',
      'html[data-ptmod-quick-effort="1"] [data-ptmod-quick-effort-wrapper="1"] * {',
      '  visibility: visible !important;',
      '}',
      '[data-testid="model-selector-trigger"] span.opacity-70 {',
      '  border-radius: 4px;',
      '  padding: 0 2px;',
      '  transition: background-color 120ms ease, opacity 120ms ease;',
      '}',
      '[data-testid="model-selector-trigger"] span.opacity-70:hover {',
      '  opacity: 1 !important;',
      '  background-color: color-mix(in srgb, currentColor 12%, transparent);',
      '}',
      '.pt-run-group {',
      '  box-sizing: border-box !important;',
      '  max-width: 100% !important;',
      '  min-width: 0;',
      '}'
    ].join('\n');
    onCleanup(() => {
      try { style?.remove?.(); } catch {}
    });
    return style;
  }

  // 模块 1：点击模型选择按钮右侧「思考深度 / 下拉箭头」直达当前模型的思考深度快捷子菜单
  function initQuickEffortPicker() {
    let bypassTrigger = false;
    let swallowUntil = 0;
    let activeSession = null;

    function clearQuickSession() {
      if (activeSession) {
        const s = activeSession;
        activeSession = null;
        if (s.pollTimer) clearInterval(s.pollTimer);
        if (s.safetyTimer) clearTimeout(s.safetyTimer);
        if (s.arrowTimer) clearTimeout(s.arrowTimer);
        if (s.observer) {
          try { s.observer.disconnect(); } catch {}
        }
        if (s.wrapper) {
          s.wrapper.removeAttribute('data-ptmod-quick-effort-wrapper');
          s.wrapper.style.removeProperty('--ptmod-qe-left');
          s.wrapper.style.removeProperty('--ptmod-qe-top');
        }
        if (s.mainMenu) s.mainMenu.removeAttribute('data-ptmod-quick-effort-main-menu');
        if (s.outerShell) s.outerShell.removeAttribute('data-ptmod-quick-effort-outer');
      }
      document.documentElement.removeAttribute('data-ptmod-quick-effort');
    }

    function isQuickEffortHit(event, trigger) {
      if (!trigger) return null;
      const effortSpan = trigger.querySelector('span.opacity-70');
      if (!effortSpan || !(effortSpan.textContent || '').trim()) return null;
      const target = event.target instanceof Element ? event.target : event.target?.parentElement;
      if (!target) return null;
      if (effortSpan.contains(target)) return effortSpan;
      const svg = target.closest('svg');
      if (svg && trigger.contains(svg)) return effortSpan;
      const rect = effortSpan.getBoundingClientRect();
      if (rect.width > 0 && Number.isFinite(event.clientX) && event.clientX >= rect.left - 4) {
        return effortSpan;
      }
      return null;
    }

    function extractBaseModelName(trigger, effortSpan) {
      const label = String(trigger.getAttribute('data-model-label') || '').trim();
      const fullText = String(trigger.textContent || '').trim();
      const effortText = String(effortSpan?.textContent || '').trim();
      let baseText = fullText;
      if (effortText && baseText.endsWith(effortText)) {
        baseText = baseText.slice(0, -effortText.length).trim();
      }
      return { label, baseText };
    }

    function hasSvgCheckmark(svg) {
      if (!svg || svg.closest('div.rounded-full')) return false;
      const cls = String(svg.getAttribute('class') || '');
      if (/check/i.test(cls)) return true;
      if (svg.querySelector('polyline')) return true;
      for (const pathEl of svg.querySelectorAll('path')) {
        const d = String(pathEl.getAttribute('d') || '');
        if (/M20\s*6|L9\s*17/i.test(d)) return true;
      }
      return false;
    }

    function findActiveEffortMenuItem(panel, { label, baseText }) {
      const items = [...panel.querySelectorAll('[role="menuitem"][aria-haspopup="menu"]')];
      if (!items.length) return null;

      const norm = str => String(str || '').trim().toLowerCase();
      const normLabel = norm(label);
      const normBase = norm(baseText);

      let bestItem = null;
      let bestScore = -1;
      for (const item of items) {
        const group = item.querySelector('[data-testid="model-selector-effort-group"]');
        const modelBase = norm(group?.getAttribute('data-model-base') || group?.textContent || '');
        let score = -1;
        if (modelBase) {
          if (normBase && modelBase === normBase) score = 1000 + modelBase.length;
          else if (normLabel && normLabel.startsWith(modelBase)) score = 800 + modelBase.length;
          else if (normBase && normBase.startsWith(modelBase)) score = 600 + modelBase.length;
          else if (normBase && modelBase.startsWith(normBase)) score = 400 + normBase.length;
        }
        if (score > bestScore) {
          bestScore = score;
          bestItem = item;
        }
      }
      if (bestItem && bestScore >= 0) return bestItem;

      for (const item of items) {
        if (item.getAttribute('aria-checked') === 'true' || item.getAttribute('data-state') === 'checked') {
          return item;
        }
        const svgs = [...item.querySelectorAll('svg')];
        if (svgs.some(hasSvgCheckmark)) return item;
      }
      return items[0];
    }

    function findSubMenu(panel) {
      const header = document.querySelector('[data-testid="model-selector-effort-header"]');
      const byHeader = header?.closest?.('[role="menu"]');
      if (byHeader && byHeader !== panel && !byHeader.contains(panel)) return byHeader;

      for (const menu of document.querySelectorAll('[role="menu"]')) {
        if (menu !== panel && !menu.contains(panel)) {
          if (getComputedStyle(menu).display !== 'none') return menu;
        }
      }
      return null;
    }

    function positionSubMenu(subMenu, panel, triggerRect, session) {
      const mainMenu = panel?.closest?.('[role="menu"]') || null;
      const outerShell = mainMenu?.parentElement || null;
      if (mainMenu) {
        mainMenu.setAttribute('data-ptmod-quick-effort-main-menu', '1');
        session.mainMenu = mainMenu;
      }
      if (outerShell && outerShell !== document.body && outerShell !== document.documentElement) {
        outerShell.setAttribute('data-ptmod-quick-effort-outer', '1');
        session.outerShell = outerShell;
      }

      const wrapper = subMenu.parentElement?.getAttribute?.('role') === 'presentation'
        ? subMenu.parentElement
        : (subMenu.closest('[data-radix-popper-content-wrapper]') || subMenu);
      const rect = subMenu.getBoundingClientRect();
      const w = rect.width > 20 ? rect.width : 160;
      const h = rect.height > 20 ? rect.height : 150;
      const pad = 8;
      const left = Math.max(pad, Math.min(triggerRect.right - w, window.innerWidth - w - pad));
      const preferTop = triggerRect.top - h - 8;
      const top = preferTop >= pad
        ? preferTop
        : Math.max(pad, Math.min(triggerRect.bottom + 6, window.innerHeight - h - pad));

      wrapper.setAttribute('data-ptmod-quick-effort-wrapper', '1');
      wrapper.style.setProperty('--ptmod-qe-left', `${Math.round(left)}px`);
      wrapper.style.setProperty('--ptmod-qe-top', `${Math.round(top)}px`);
      session.wrapper = wrapper;
    }

    function openSubTrigger(item, session) {
      const rect = item.getBoundingClientRect();
      const cx = rect.left + Math.max(4, rect.width / 2);
      const cy = rect.top + Math.max(4, rect.height / 2);
      const pointerInit = {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        clientX: cx,
        clientY: cy
      };
      const mouseInit = { bubbles: true, cancelable: true, clientX: cx, clientY: cy };
      try { item.focus({ preventScroll: true }); } catch {}
      try { item.dispatchEvent(new PointerEvent('pointerenter', { ...pointerInit, bubbles: false })); } catch {}
      try { item.dispatchEvent(new PointerEvent('pointerover', pointerInit)); } catch {}
      try { item.dispatchEvent(new PointerEvent('pointermove', pointerInit)); } catch {}
      try { item.dispatchEvent(new MouseEvent('mouseenter', { ...mouseInit, bubbles: false })); } catch {}
      try { item.dispatchEvent(new MouseEvent('mouseover', mouseInit)); } catch {}
      try { item.dispatchEvent(new MouseEvent('mousemove', mouseInit)); } catch {}

      const fireArrowRight = () => {
        if (!activeSession || activeSession !== session || !item.isConnected) return;
        if (session.subMenu && session.subMenu.isConnected) return;
        try { item.focus({ preventScroll: true }); } catch {}
        try {
          item.dispatchEvent(new KeyboardEvent('keydown', {
            key: 'ArrowRight',
            code: 'ArrowRight',
            keyCode: 39,
            which: 39,
            bubbles: true,
            cancelable: true
          }));
        } catch {}
      };
      fireArrowRight();
      session.arrowTimer = setTimeout(fireArrowRight, 45);
    }

    function dispatchEscape() {
      try {
        document.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          keyCode: 27,
          which: 27,
          bubbles: true,
          cancelable: true
        }));
      } catch {}
    }

    function launchQuickEffort(trigger, effortSpan) {
      const existingPanel = document.querySelector('[data-testid="model-selector-panel"]');
      if (existingPanel) {
        clearQuickSession();
        dispatchEscape();
        return;
      }

      clearQuickSession();
      const triggerRect = trigger.getBoundingClientRect();
      const modelInfo = extractBaseModelName(trigger, effortSpan);
      const session = {
        panel: null,
        itemTriggered: false,
        subMenu: null,
        wrapper: null,
        pollTimer: null,
        safetyTimer: null,
        arrowTimer: null,
        observer: null,
        startedAt: Date.now()
      };
      activeSession = session;
      document.documentElement.setAttribute('data-ptmod-quick-effort', '1');

      const step = () => {
        if (activeSession !== session) return;
        const panel = document.querySelector('[data-testid="model-selector-panel"]');
        if (session.panel && (!panel || !panel.isConnected)) {
          clearQuickSession();
          return;
        }
        if (!panel) {
          if (Date.now() - session.startedAt > 650) clearQuickSession();
          return;
        }
        session.panel = panel;

        if (!session.itemTriggered) {
          const targetItem = findActiveEffortMenuItem(panel, modelInfo);
          if (!targetItem) {
            clearQuickSession();
            return;
          }
          session.itemTriggered = true;
          openSubTrigger(targetItem, session);
        }

        const subMenu = findSubMenu(panel);
        if (subMenu) {
          if (session.subMenu !== subMenu) {
            session.subMenu = subMenu;
            positionSubMenu(subMenu, panel, triggerRect, session);
            requestAnimationFrame(() => {
              if (activeSession === session && subMenu.isConnected) {
                positionSubMenu(subMenu, panel, triggerRect, session);
              }
            });
            if (session.safetyTimer) {
              clearTimeout(session.safetyTimer);
              session.safetyTimer = null;
            }
            if (session.pollTimer) {
              clearInterval(session.pollTimer);
              session.pollTimer = setInterval(() => {
                if (activeSession !== session) return;
                if (!panel.isConnected || !subMenu.isConnected) {
                  const stillOpenPanel = document.querySelector('[data-testid="model-selector-panel"]');
                  clearQuickSession();
                  if (stillOpenPanel) dispatchEscape();
                }
              }, 80);
            }
          }
        } else if (session.subMenu) {
          const stillOpenPanel = document.querySelector('[data-testid="model-selector-panel"]');
          clearQuickSession();
          if (stillOpenPanel) dispatchEscape();
        }
      };

      session.observer = new MutationObserver(step);
      session.observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-state', 'aria-expanded'] });
      session.pollTimer = setInterval(step, 20);
      session.safetyTimer = setTimeout(() => {
        if (activeSession === session && !session.subMenu) clearQuickSession();
      }, 900);

      bypassTrigger = true;
      try {
        const cx = triggerRect.left + Math.max(4, triggerRect.width / 2);
        const cy = triggerRect.top + Math.max(4, triggerRect.height / 2);
        const opts = { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: cx, clientY: cy };
        try { trigger.dispatchEvent(new PointerEvent('pointerdown', { ...opts, pointerId: 1, pointerType: 'mouse', isPrimary: true })); } catch {}
        try { trigger.dispatchEvent(new MouseEvent('mousedown', opts)); } catch {}
        try { trigger.dispatchEvent(new PointerEvent('pointerup', { ...opts, buttons: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true })); } catch {}
        try { trigger.dispatchEvent(new MouseEvent('mouseup', { ...opts, buttons: 0 })); } catch {}
        if (!document.querySelector('[data-testid="model-selector-panel"]')) {
          try { trigger.click(); } catch {}
        }
      } finally {
        bypassTrigger = false;
      }
      step();
    }

    document.addEventListener('pointerdown', event => {
      if (bypassTrigger || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey) return;
      if (!isActive()) return;
      const trigger = event.target?.closest?.('[data-testid="model-selector-trigger"]');
      const effortSpan = isQuickEffortHit(event, trigger);
      if (!effortSpan) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      swallowUntil = Date.now() + 450;
      launchQuickEffort(trigger, effortSpan);
    }, { capture: true, signal });

    for (const type of ['mousedown', 'mouseup', 'click']) {
      document.addEventListener(type, event => {
        if (bypassTrigger || !event.isTrusted) return;
        if (Date.now() > swallowUntil) return;
        const trigger = event.target?.closest?.('[data-testid="model-selector-trigger"]');
        if (!trigger) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (type === 'click') swallowUntil = 0;
      }, { capture: true, signal });
    }

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && activeSession) {
        setTimeout(() => {
          const stillOpen = document.querySelector('[data-testid="model-selector-panel"]');
          clearQuickSession();
          if (stillOpen) dispatchEscape();
        }, 30);
      }
    }, { capture: true, signal });

    onCleanup(clearQuickSession);
  }

  // 模块 2：输入框底栏独立缓存 TTL 倒计时组件（支持 Powertools 晚启动与热更新自动重挂钩）
  function initComposerCacheTtl() {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const STATE_COOLDOWN_MS = 15000;
    const sessionRequestsMap = new Map();
    const lastFetchAtMap = new Map();
    const pendingStateIds = new Map();
    const inFlightCids = new Set();
    let customSeq = 920000000;

    const receiveBridge = registerSharedPtReceiveHandler('custom-ui', (id, reply) => {
      if (reply && typeof reply === 'object' && reply.conversationId && Array.isArray(reply.requests)) {
        sessionRequestsMap.set(reply.conversationId, reply.requests);
        lastFetchAtMap.set(reply.conversationId, Date.now());
      }
      if (pendingStateIds.has(id)) {
        const entry = pendingStateIds.get(id);
        pendingStateIds.delete(id);
        clearTimeout(entry.timer);
        inFlightCids.delete(entry.cid);
        lastFetchAtMap.set(entry.cid, Date.now());
        if (reply && Array.isArray(reply.requests)) {
          sessionRequestsMap.set(entry.cid, reply.requests);
        }
        setTimeout(updateComposerCache, 0);
        return true;
      }
      return false;
    });

    function requestSessionState(cid) {
      if (!cid || inFlightCids.has(cid)) return;
      const lastAt = lastFetchAtMap.get(cid) || 0;
      if (Date.now() - lastAt < STATE_COOLDOWN_MS) return;
      receiveBridge.ensureAttached();
      if (typeof globalThis.__agyPowertoolsHost !== 'function' || typeof globalThis.__agyPowertoolsReceive !== 'function') return;
      inFlightCids.add(cid);
      const id = ++customSeq;
      const timer = setTimeout(() => {
        pendingStateIds.delete(id);
        inFlightCids.delete(cid);
        lastFetchAtMap.set(cid, Date.now());
      }, 8000);
      pendingStateIds.set(id, { cid, timer });
      try {
        globalThis.__agyPowertoolsHost(JSON.stringify({ id, method: 'state', conversationId: cid }));
      } catch {
        clearTimeout(timer);
        pendingStateIds.delete(id);
        inFlightCids.delete(cid);
        lastFetchAtMap.set(cid, Date.now());
      }
    }

    function createCacheButton() {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-testid', 'agy-cache-observation');
      btn.setAttribute('data-ptmod-custom-ui', 'cache-ttl');
      btn.setAttribute('data-estimated', 'true');
      btn.style.cursor = 'default';

      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('width', '16');
      svg.setAttribute('height', '16');
      svg.setAttribute('viewBox', '0 0 18 18');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('class', 'shrink-0');
      svg.setAttribute('aria-hidden', 'true');

      const bgCircle = document.createElementNS(SVG_NS, 'circle');
      bgCircle.setAttribute('cx', '9');
      bgCircle.setAttribute('cy', '9');
      bgCircle.setAttribute('r', '6.5');
      bgCircle.setAttribute('stroke-opacity', '0.22');
      bgCircle.setAttribute('stroke-width', '1.9');

      const progressCircle = document.createElementNS(SVG_NS, 'circle');
      progressCircle.setAttribute('cx', '9');
      progressCircle.setAttribute('cy', '9');
      progressCircle.setAttribute('r', '6.5');
      progressCircle.setAttribute('stroke-width', '1.9');
      progressCircle.setAttribute('stroke-dasharray', '40.84');
      progressCircle.setAttribute('transform', 'rotate(-90 9 9)');

      const hand = document.createElementNS(SVG_NS, 'polyline');
      hand.setAttribute('points', '9,5.7 9,9.2 11.2,10.5');
      hand.setAttribute('stroke-width', '1.65');

      svg.append(bgCircle, progressCircle, hand);

      const label = document.createElement('span');
      label.className = 'text-sm tabular-nums agy-composer-label';

      btn.append(svg, label);
      btn._progressCircle = progressCircle;
      btn._label = label;
      return btn;
    }

    function removeAllCustomCacheNodes() {
      for (const el of document.querySelectorAll('[data-ptmod-custom-ui="cache-ttl"], [data-agy-custom-ui="cache-ttl"]')) {
        try { el.remove(); } catch {}
      }
    }

    function resolveConvRequests(pt, cid) {
      if (!cid) return [];
      const cached = sessionRequestsMap.get(cid);
      if (Array.isArray(cached) && cached.length) return cached;
      const allReqs = pt?.dashboard?.requests;
      if (Array.isArray(allReqs) && allReqs.length) {
        const filtered = allReqs.filter(r => r && r.conversationId === cid);
        if (filtered.length) return filtered;
      }
      requestSessionState(cid);
      return [];
    }

    function updateComposerCache() {
      if (!isActive()) {
        removeAllCustomCacheNodes();
        return;
      }
      receiveBridge.ensureAttached();
      const pt = getPt();
      const calc = globalThis.__agyDashboard?.cacheObservation;
      const cid = pt?.status?.conversationId || '';
      const settings = getPtSettings();
      const compact = Boolean(settings.compactIndicators);
      const muted = Boolean(settings.mutedIndicators);

      const convReqs = resolveConvRequests(pt, cid);
      const cache = (convReqs.length && typeof calc === 'function')
        ? calc(convReqs, Date.now())
        : null;

      for (const card of document.querySelectorAll('.surface-composer-card')) {
        const anchor = card.querySelector('[data-testid="agy-composer-quota-trigger"], [data-testid="agy-speed-stats-trigger"], [data-testid="agy-context-ring-trigger"]');
        const bar = anchor?.parentElement || null;
        const existingCustom = card.querySelector('[data-ptmod-custom-ui="cache-ttl"]');

        if (!bar || !cache || cache.remainingMs == null) {
          if (existingCustom) existingCustom.remove();
          continue;
        }

        const nativeExisting = [...bar.querySelectorAll('[data-testid="agy-cache-observation"]')]
          .find(el => el.getAttribute('data-ptmod-custom-ui') !== 'cache-ttl');
        if (nativeExisting) {
          if (existingCustom) existingCustom.remove();
          continue;
        }

        const btn = existingCustom || createCacheButton();
        if (btn.parentElement !== bar) bar.appendChild(btn);

        const remainingMs = Number(cache.remainingMs) || 0;
        const windowMs = Number(cache.assumedWindowMs) || 0;
        const ratio = windowMs > 0 ? Math.min(1, Math.max(0, remainingMs / windowMs)) : 0;
        const seconds = Math.ceil(remainingMs / 1000);
        const value = remainingMs > 0
          ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
          : uiText('待确认', 'Unconfirmed');
        const hitPercent = Number.isFinite(cache.hitPercent) ? cache.hitPercent : 0;
        const tip = uiText(`缓存倒计时 (命中 ${hitPercent}%)`, `Cache TTL (${hitPercent}% hit)`);

        btn.className = `inline-flex items-center justify-center ${compact ? 'w-7 px-0' : 'gap-1 px-1.5'} h-7 rounded-md text-muted-foreground${muted ? ' hover:text-foreground' : ''} hover:bg-secondary/60 transition-colors`;
        btn.style.color = (!muted && remainingMs > 0 && remainingMs <= 60000) ? 'var(--warning)' : '';
        btn.setAttribute('aria-label', uiText('缓存观察', 'Cache observation'));
        btn.title = tip;

        if (btn._progressCircle) {
          btn._progressCircle.style.display = ratio > 0 ? '' : 'none';
          btn._progressCircle.setAttribute('stroke-dashoffset', String(40.84 * (1 - ratio)));
        }
        if (btn._label) {
          btn._label.style.display = compact ? 'none' : '';
          if (btn._label.textContent !== value) btn._label.textContent = value;
        }
      }
    }

    receiveBridge.ensureAttached();
    updateComposerCache();
    const timer = setInterval(() => {
      if (typeof document === 'object' && document.hidden) return;
      updateComposerCache();
    }, 1000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) updateComposerCache();
    }, { signal });
    onCleanup(() => {
      clearInterval(timer);
      receiveBridge.unregister();
      for (const entry of pendingStateIds.values()) clearTimeout(entry.timer);
      pendingStateIds.clear();
      inFlightCids.clear();
      lastFetchAtMap.clear();
      removeAllCustomCacheNodes();
    });
  }

  // 模块 3：首条消息自动附加隐藏中文标题后缀并在气泡中隐去（仅监听节点挂载，零 characterData 流式开销）
  function initFirstTurnZhTitle() {
    const MARKER = '（请使用简体中文生成本会话标题）';
    const SUFFIX = `\n\n${MARKER}`;
    const TAIL_RE = /(?:\r?\n)*（请使用简体中文生成本会话标题）/g;

    function hideSuffixInStep(userStep) {
      const container = userStep?.querySelector?.('[data-quotable="true"], .whitespace-pre-wrap');
      if (!container || !container.textContent?.includes(MARKER)) return;
      const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (!node.nodeValue || !node.nodeValue.includes(MARKER)) continue;
        const nextVal = node.nodeValue.replace(TAIL_RE, '').replace(/\n+$/, '');
        if (nextVal !== node.nodeValue) node.nodeValue = nextVal;
      }
    }

    function scanUserSteps() {
      for (const step of document.querySelectorAll('[data-testid="user-input-step"]')) {
        hideSuffixInStep(step);
      }
    }

    function maybeInjectSuffix(card) {
      if (!isActive() || !isZhLang() || !card) return;
      const path = String(location.pathname || '');
      if (/^\/c\/[^/]+/i.test(path)) return;
      if (getPt()?.status?.conversationId) return;
      if (document.querySelectorAll('[data-testid="user-input-step"]').length > 0) return;
      const editor = card.querySelector('[data-lexical-editor="true"], [contenteditable="true"]');
      if (!editor) return;
      const raw = (editor.textContent || '').trim();
      if (!raw || raw.startsWith('/') || raw.includes(MARKER)) return;
      const le = editor.__lexicalEditor;
      if (le && typeof le.update === 'function') {
        try {
          le.update(() => {
            const root = le.getEditorState?.()?._nodeMap?.get?.('root');
            root?.selectEnd?.()?.insertText?.(SUFFIX);
          }, { discrete: true });
        } catch {}
      }
    }

    document.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
      const editor = event.target?.closest?.('[data-lexical-editor="true"], [contenteditable="true"]');
      if (!editor || editor.getAttribute('aria-expanded') === 'true') return;
      maybeInjectSuffix(editor.closest('.surface-composer-card'));
    }, { capture: true, signal });

    document.addEventListener('click', event => {
      if (event.button !== 0) return;
      const btn = event.target?.closest?.('.surface-composer-card [data-testid="send-button"]');
      if (btn) maybeInjectSuffix(btn.closest('.surface-composer-card'));
    }, { capture: true, signal });

    let scanTimer = null;
    const scheduleScan = records => {
      if (scanTimer) return;
      if (Array.isArray(records)) {
        let relevant = false;
        for (const rec of records) {
          if (!rec.addedNodes?.length) continue;
          for (const n of rec.addedNodes) {
            if (n.nodeType !== Node.ELEMENT_NODE) continue;
            if (n.getAttribute?.('data-testid') === 'user-input-step' || n.querySelector?.('[data-testid="user-input-step"]')) {
              relevant = true;
              break;
            }
          }
          if (relevant) break;
        }
        if (!relevant) return;
      }
      scanTimer = setTimeout(() => {
        scanTimer = null;
        scanUserSteps();
      }, 40);
    };

    const observer = new MutationObserver(scheduleScan);
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
    scanUserSteps();

    onCleanup(() => {
      observer.disconnect();
      if (scanTimer) clearTimeout(scanTimer);
    });
  }

  // 模块 4：模型菜单展开时按需处理「将于英文日期下线 -> 中文日期」与 New 文字精简（零全局 characterData 监听）
  function initCustomTextTweaks() {
    const MONTHS = {
      jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
      apr: 4, april: 4, may: 5, jun: 6, june: 6,
      jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
      oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12
    };

    function formatZhDate(raw) {
      const dm = String(raw || '').trim().match(/^([A-Za-z]+)\s+(\d+)(?:,\s*(\d{4}))?$/);
      const mon = dm && MONTHS[dm[1].toLowerCase()];
      if (!mon) return raw;
      return dm[3] ? `${dm[3]} 年 ${mon} 月 ${dm[2]} 日` : `${mon} 月 ${dm[2]} 日`;
    }

    function sweepModelPanel(panel) {
      if (!panel || !isActive()) return;
      const zh = isZhLang();
      const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const val = node.nodeValue;
        if (!val || !val.trim()) continue;
        const trimmed = val.trim();
        if (trimmed === 'New' || trimmed === '新') {
          const parent = node.parentElement;
          const badge = parent?.closest('div.rounded-full');
          if (badge && badge.querySelector('.google-symbols, svg') && parent !== badge) {
            parent.setAttribute('data-ptmod-hidden-new', '1');
            parent.style.display = 'none';
          }
          continue;
        }
        if (!zh) continue;
        const m = trimmed.match(/^(.*?)将于\s+([A-Za-z]+\s+\d+(?:,\s*\d{4})?)\s*下线([。.]?)$/);
        if (m) {
          node.nodeValue = `${m[1]}将于 ${formatZhDate(m[2])}下线${m[3] || '。'}`;
        }
      }
    }

    // 仅监听 document.body 直接子节点（Radix Portal 弹层挂载），零全局深层子树与文本节点开销
    const observer = new MutationObserver(records => {
      for (const rec of records) {
        if (!rec.addedNodes?.length) continue;
        for (const n of rec.addedNodes) {
          if (n.nodeType !== Node.ELEMENT_NODE) continue;
          const panel = n.getAttribute?.('data-testid') === 'model-selector-panel'
            ? n
            : n.querySelector?.('[data-testid="model-selector-panel"]');
          if (panel) {
            requestAnimationFrame(() => sweepModelPanel(panel));
          }
        }
      }
    });
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: false });
    }

    onCleanup(() => {
      observer.disconnect();
      for (const el of document.querySelectorAll('[data-ptmod-hidden-new="1"], [data-agy-hidden-new="1"]')) {
        el.style.removeProperty('display');
        el.removeAttribute('data-ptmod-hidden-new');
        el.removeAttribute('data-agy-hidden-new');
      }
    });
  }

  // 模块 5：侧边栏账号切换器弹窗 5H 额度重置倒计时
  function initAccount5hCountdown() {
    function normalizeLiveGroups(groups) {
      if (!Array.isArray(groups)) return [];
      return groups.map(g => ({
        ...g,
        buckets: Array.isArray(g?.buckets)
          ? g.buckets.map(b => {
              const rawFrac = b?.remaining?.case === 'remainingFraction' ? b.remaining.value : b?.remainingFraction;
              const rawReset = b?.resetTimeMs ?? (b?.resetTime ? Date.parse(b.resetTime) : null);
              return {
                ...b,
                remainingFraction: typeof rawFrac === 'number' && Number.isFinite(rawFrac) ? rawFrac : null,
                resetTimeMs: Number.isFinite(rawReset) ? rawReset : null
              };
            })
          : []
      }));
    }

    function compactGroupName(group) {
      const raw = String(group?.displayName || group?.label || group?.key || '').trim();
      if (/claude|gpt|3p/i.test(raw)) return 'Claude';
      if (/argon/i.test(raw)) return 'Argon';
      if (/gemini/i.test(raw)) return 'Gemini';
      return raw || 'Quota';
    }

    function formatClock(ms, lang) {
      try {
        return new Date(ms).toLocaleTimeString(lang === 'en' ? 'en-US' : 'zh-CN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
        });
      } catch {
        return '';
      }
    }

    function removeCustom5hNodes() {
      for (const el of document.querySelectorAll('[data-ptmod-custom-ui="acct-5h"], [data-agy-custom-ui="acct-5h"]')) {
        try { el.remove(); } catch {}
      }
      for (const el of document.querySelectorAll('[data-ptmod-hidden-updated="1"], [data-agy-hidden-updated="1"]')) {
        el.style.removeProperty('display');
        el.removeAttribute('data-ptmod-hidden-updated');
        el.removeAttribute('data-agy-hidden-updated');
      }
    }

    function readEffectivePopoverPrefs() {
      const base = getPtSettings();
      const fallbackHide = Boolean(base.hideClaudeQuota);
      const fallbackWin = base.accountQuotaWindow === 'weekly' ? 'weekly' : '5h';
      if (!globalThis.__ptmodPopoverSplitActive) {
        return { hideClaudeQuota: fallbackHide, accountQuotaWindow: fallbackWin };
      }
      try {
        const raw = globalThis.localStorage?.getItem?.('__ptmod_popover_quota_prefs_v1');
        if (!raw) return { hideClaudeQuota: fallbackHide, accountQuotaWindow: fallbackWin };
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') {
          return { hideClaudeQuota: fallbackHide, accountQuotaWindow: fallbackWin };
        }
        return {
          hideClaudeQuota: typeof parsed.hideClaudeQuota === 'boolean' ? parsed.hideClaudeQuota : fallbackHide,
          accountQuotaWindow: parsed.accountQuotaWindow === 'weekly' || parsed.accountQuotaWindow === '5h'
            ? parsed.accountQuotaWindow
            : fallbackWin
        };
      } catch {
        return { hideClaudeQuota: fallbackHide, accountQuotaWindow: fallbackWin };
      }
    }

    function updateAccountPopover() {
      if (typeof document === 'object' && document.hidden) return;
      const popover = document.querySelector('[data-testid="agy-account-popover"]');
      if (!popover || !isActive()) return;

      const pt = getPt();
      const H = globalThis.__agyAccounts;
      if (!pt || !H || typeof H.summarizeAccountQuota !== 'function') return;

      const popPrefs = readEffectivePopoverPrefs();
      const popShowsNative5h = popPrefs.accountQuotaWindow !== 'weekly' || popPrefs.hideClaudeQuota;
      const store = pt.accounts;
      const liveAccount = pt.account;
      const accounts = Array.isArray(store?.accounts) ? store.accounts : [];
      const liveGroups = normalizeLiveGroups(liveAccount?.groups);
      const lang = String(getPtSettings().language || 'zh-CN');
      const now = Date.now();

      for (const row of popover.querySelectorAll('[data-testid^="agy-account-row-"]')) {
        const testId = row.getAttribute('data-testid') || '';
        const acctId = testId.slice('agy-account-row-'.length);
        if (!acctId) continue;

        const nativeNode = [...row.querySelectorAll(`[data-testid="agy-account-5h-reset-${acctId}"]`)]
          .find(el => el.getAttribute('data-ptmod-custom-ui') !== 'acct-5h');
        if (nativeNode) continue;
        if (popShowsNative5h && row.querySelector('[data-testid="agy-acct-mini-reset"]')) {
          const staleCustom = row.querySelector('[data-ptmod-custom-ui="acct-5h"]');
          if (staleCustom) staleCustom.remove();
          continue;
        }

        const isActiveRow = row.getAttribute('data-active') === 'true';
        let acct = accounts.find(a => a && a.id === acctId) || null;
        if (!acct && acctId === 'live-current' && liveAccount) {
          acct = { id: 'live-current', groups: liveGroups, syncedAtMs: now };
        }
        if (!acct) continue;

        const effectiveAcct = (isActiveRow && liveGroups.length > 0)
          ? { ...acct, groups: liveGroups }
          : acct;

        const summary = H.summarizeAccountQuota(effectiveAcct, now, {
          isActive: isActiveRow,
          syncedAtMs: isActiveRow ? now : acct.syncedAtMs
        });
        const fiveHList = (summary?.groups || [])
          .map(g => {
            const b = (g.buckets || []).find(item => item.window === '5h');
            return b ? { g, b } : null;
          })
          .filter(Boolean);

        const existingCustom = row.querySelector('[data-ptmod-custom-ui="acct-5h"]');
        if (!fiveHList.length) {
          if (existingCustom) existingCustom.remove();
          continue;
        }

        for (const div of row.querySelectorAll('div.pt-row.pt-muted')) {
          if (div.getAttribute('data-ptmod-custom-ui') === 'acct-5h') continue;
          const txt = (div.textContent || '').trim();
          if (/^(更新于\s|Updated\s)/.test(txt)) {
            div.setAttribute('data-ptmod-hidden-updated', '1');
            div.style.display = 'none';
          }
        }

        const activeResets = fiveHList
          .filter(({ b }) => Number.isFinite(b.resetTimeMs) && b.resetTimeMs > now && !b.isReset)
          .sort((a, b) => a.b.resetTimeMs - b.b.resetTimeMs);

        let label = '';
        let tip = '';
        if (activeResets.length) {
          const allClose = activeResets.every(x => Math.abs(x.b.resetTimeMs - activeResets[0].b.resetTimeMs) <= 120000);
          if (activeResets.length === 1) {
            const first = activeResets[0];
            const cd = H.formatResetCountdown(first.b.resetTimeMs, now, lang);
            const clk = formatClock(first.b.resetTimeMs, lang);
            const gTag = fiveHList.length > 1 ? `${compactGroupName(first.g)} ` : '';
            label = `${gTag}5H ${cd}${clk ? ` (${clk})` : ''}`;
          } else if (allClose) {
            const first = activeResets[0];
            const cd = H.formatResetCountdown(first.b.resetTimeMs, now, lang);
            const clk = formatClock(first.b.resetTimeMs, lang);
            label = `5H ${cd}${clk ? ` (${clk})` : ''}`;
          } else {
            label = activeResets
              .map(({ g, b }) => {
                const c = H.formatCompactCountdown(b.resetTimeMs, now);
                const clk = formatClock(b.resetTimeMs, lang);
                return `${compactGroupName(g)} 5H ${c}${clk ? ` (${clk})` : ''}`;
              })
              .join(' / ') + uiText(' 后重置', ' left');
          }
          tip = activeResets
            .map(({ g, b }) => {
              const cd = H.formatResetCountdown(b.resetTimeMs, now, lang);
              const clk = formatClock(b.resetTimeMs, lang);
              return `${compactGroupName(g)} 5H: ${cd}${clk ? ` (${clk})` : ''}`;
            })
            .join(' | ');
        } else if (fiveHList.some(({ b }) => b.isReset)) {
          label = uiText('5H 额度已重置', '5H quota reset');
        } else {
          label = uiText('5H 额度满额（未计时）', '5H quota full');
        }

        if (!isActiveRow && acct.syncedAtMs && typeof H.formatRelativeTime === 'function') {
          const syncHint = `${uiText('上次同步 ', 'Synced ')}${H.formatRelativeTime(acct.syncedAtMs, now, lang)}`;
          tip = tip ? `${tip} | ${syncHint}` : syncHint;
        }

        let footer = existingCustom;
        if (!footer) {
          footer = document.createElement('div');
          footer.className = 'pt-row pt-muted tabular-nums';
          footer.style.fontSize = '11px';
          footer.setAttribute('data-testid', `agy-account-5h-reset-${acctId}`);
          footer.setAttribute('data-ptmod-custom-ui', 'acct-5h');
          const span = document.createElement('span');
          span.className = 'pt-label';
          footer.appendChild(span);
          row.appendChild(footer);
        }
        if (tip) {
          footer.setAttribute('data-pt-tip', tip);
          footer.title = tip;
        } else {
          footer.removeAttribute('data-pt-tip');
          footer.removeAttribute('title');
        }
        const span = footer.querySelector('span.pt-label');
        if (span && span.textContent !== label) span.textContent = label;
      }
    }

    let debounceTimer = null;
    let trackedPopover = null;
    const scheduleUpdate = records => {
      if (debounceTimer) return;
      if (trackedPopover && !trackedPopover.isConnected) trackedPopover = null;
      if (!trackedPopover && Array.isArray(records)) {
        let maybeOpened = false;
        for (const rec of records) {
          if (!rec.addedNodes?.length) continue;
          for (const n of rec.addedNodes) {
            if (n.nodeType !== Node.ELEMENT_NODE) continue;
            if (n.getAttribute('data-testid') === 'agy-account-popover') {
              trackedPopover = n;
              maybeOpened = true;
              break;
            }
            const inner = n.querySelector?.('[data-testid="agy-account-popover"]');
            if (inner) {
              trackedPopover = inner;
              maybeOpened = true;
              break;
            }
          }
          if (maybeOpened) break;
        }
        if (!maybeOpened) return;
      }
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        updateAccountPopover();
      }, 40);
    };

    const observer = new MutationObserver(scheduleUpdate);
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
    const timer = setInterval(updateAccountPopover, 15000);
    window.addEventListener('__ptmod_popover_prefs_changed', updateAccountPopover, { signal });
    updateAccountPopover();

    onCleanup(() => {
      observer.disconnect();
      clearInterval(timer);
      if (debounceTimer) clearTimeout(debounceTimer);
      removeCustom5hNodes();
    });
  }

  // 模块 6：纯本地遥测未关闭隐私提醒（侧栏切号按钮徽章、浮窗横幅、账号与额度横幅、一次性提醒）
  function initLocalTelemetryReminder() {
    const warnedEmails = new Set();
    let lastSig = '';
    let cachedTelEnabled = false;
    let storeSyncTimer = null;

    function readTelemetryStatus() {
      try {
        const us = globalThis.__agyNativeAdapter?.store?.()?.getState?.()?.userStatus;
        const email = typeof us?.email === 'string' ? us.email.trim() : '';
        if (!email) return { email: '', telemetryDisabled: null, telemetryEnabled: false };
        const disabled = Boolean(us.disableTelemetry || us.userDataCollectionForceDisabled);
        return { email, telemetryDisabled: disabled, telemetryEnabled: !disabled };
      } catch {
        return { email: '', telemetryDisabled: null, telemetryEnabled: false };
      }
    }

    function openNativeAccountSettings() {
      const env = globalThis.__ptmodPanelsEnv;
      if (typeof env?.openNativeSettings === 'function') {
        env.openNativeSettings();
        return;
      }
      const settingsBtn = document.querySelector('[data-testid="settings-button"], a[href="/settings"]');
      if (settingsBtn instanceof HTMLElement) settingsBtn.click();
    }

    function clearTelemetryNodes() {
      for (const el of document.querySelectorAll('[data-ptmod-telemetry="1"]')) {
        try { el.remove(); } catch {}
      }
    }

    function syncTelemetryUi() {
      if (!isActive()) {
        cachedTelEnabled = false;
        clearTelemetryNodes();
        return;
      }
      const tel = readTelemetryStatus();
      const lowerEmail = tel.email.toLowerCase();
      const switchPending = Boolean(getPt()?.accounts?.switchPending);
      const activeWarn = Boolean(lowerEmail && tel.telemetryEnabled === true && !switchPending);
      cachedTelEnabled = activeWarn;

      const maskTelemetryEmail = raw => {
        const s = String(raw || '').trim();
        const at = s.indexOf('@');
        if (at <= 0) return s;
        const local = s.slice(0, at);
        const domain = s.slice(at);
        const keep = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
        return `${keep}***${domain}`;
      };
      const shownEmail = getPtSettings().accountPrivacyMode ? maskTelemetryEmail(tel.email) : tel.email;

      const sig = `${lowerEmail}:${String(activeWarn)}`;
      if (sig !== lastSig) {
        lastSig = sig;
        if (lowerEmail && tel.telemetryDisabled === true) {
          warnedEmails.delete(lowerEmail);
        } else if (activeWarn && !warnedEmails.has(lowerEmail)) {
          warnedEmails.add(lowerEmail);
          globalThis.__ptmodPanelsEnv?.notify?.({
            title: uiText('隐私提醒：当前账号尚未关闭遥测', 'Privacy reminder: Telemetry is still enabled'),
            message: uiText(
              `当前账号 (${shownEmail}) 尚未关闭遥测收集，建议前往原生「设置 -> 账户 -> 启用遥测」手动关闭。`,
              `Telemetry is still enabled for ${shownEmail}. Turn off "Enable telemetry" under Settings -> Account.`
            ),
            tag: 'agy-telemetry-enabled-warning'
          });
        }
      }

      if (!activeWarn) {
        clearTelemetryNodes();
        return;
      }

      // 1) 侧栏切号按钮「遥测未关」胶囊
      const trigger = document.querySelector('[data-testid="agy-account-switcher-trigger"]');
      if (trigger && !trigger.querySelector('[data-testid="agy-trigger-telemetry-warning"]')) {
        const planMini = trigger.querySelector('.pt-acct-plan-mini');
        const row = planMini?.parentElement;
        if (row) {
          const pill = document.createElement('span');
          pill.className = 'pt-acct-pill';
          pill.setAttribute('data-tone', 'warning');
          pill.setAttribute('data-ptmod-telemetry', '1');
          pill.setAttribute('data-testid', 'agy-trigger-telemetry-warning');
          const tip = uiText('当前账号尚未关闭遥测收集，建议前往原生设置关闭', 'Telemetry is still enabled on this account');
          pill.setAttribute('data-pt-tip', tip);
          pill.title = tip;
          pill.style.fontSize = '10px';
          pill.style.flexShrink = '0';
          pill.textContent = uiText('遥测未关', 'Telemetry ON');
          row.appendChild(pill);
        }
      }

      // 2) 侧栏切号浮窗横幅
      const popover = document.querySelector('[data-testid="agy-account-popover"]');
      if (popover && !popover.querySelector('[data-testid="agy-popover-telemetry-warning"]')) {
        const banner = document.createElement('button');
        banner.type = 'button';
        banner.className = 'pt-acct-warn-box';
        banner.setAttribute('data-ptmod-telemetry', '1');
        banner.setAttribute('data-testid', 'agy-popover-telemetry-warning');
        banner.style.cssText = 'margin:4px 6px;font-size:11px;padding:6px 8px;width:calc(100% - 12px);text-align:left;cursor:pointer;';
        banner.textContent = uiText(
          '当前账号尚未关闭遥测收集，点击打开原生设置前往「账户」关闭',
          'Telemetry is still enabled for this account. Click to open native Settings -> Account.'
        );
        banner.addEventListener('click', () => openNativeAccountSettings());
        const innerWrap = popover.querySelector('.pt-acct-popover') || popover;
        const list = innerWrap.querySelector('.pt-acct-pop-list') || innerWrap.firstElementChild;
        if (list && list.parentElement === innerWrap) innerWrap.insertBefore(banner, list);
        else innerWrap.appendChild(banner);
      }

      // 3) 账号与额度页横幅
      const planRow = document.querySelector('[data-testid="agy-setting-row-current-plan"]');
      const sectionWrap = planRow?.closest?.('section, .pt-stack') || null;
      if (sectionWrap?.parentElement && !document.querySelector('[data-testid="agy-accounts-telemetry-warning"]')) {
        const box = document.createElement('div');
        box.className = 'pt-acct-warn-box';
        box.setAttribute('data-ptmod-telemetry', '1');
        box.setAttribute('data-testid', 'agy-accounts-telemetry-warning');
        box.style.cssText = 'align-items:center;justify-content:space-between;gap:10px;';
        const msg = document.createElement('span');
        msg.textContent = uiText(
          `当前登录账号 (${shownEmail}) 尚未关闭遥测收集，建议前往原生「设置 -> 账户 -> 启用遥测」手动关闭。`,
          `Telemetry is still enabled for the active account (${shownEmail}). Turn off "Enable telemetry" in native Settings -> Account.`
        );
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.style.cssText = 'height:28px;padding:0 10px;border-radius:6px;border:1px solid var(--border);background:var(--secondary);color:var(--foreground);font:inherit;font-size:12px;cursor:pointer;flex-shrink:0;';
        btn.textContent = uiText('前往设置', 'Settings');
        btn.addEventListener('click', () => openNativeAccountSettings());
        box.append(msg, btn);
        sectionWrap.insertAdjacentElement('afterend', box);
      }
    }

    let unsubStore = null;
    const scheduleTelemetrySync = () => {
      if (disposed) return;
      if (storeSyncTimer) clearTimeout(storeSyncTimer);
      storeSyncTimer = setTimeout(() => {
        storeSyncTimer = null;
        if (!disposed) syncTelemetryUi();
      }, 1500);
    };
    const trySub = () => {
      if (!unsubStore && typeof globalThis.__agyNativeAdapter?.subscribeStore === 'function') {
        const unsub = globalThis.__agyNativeAdapter.subscribeStore(() => scheduleTelemetrySync());
        if (typeof unsub === 'function') unsubStore = unsub;
      }
    };
    trySub();
    syncTelemetryUi();

    let raf = 0;
    const obs = new MutationObserver(records => {
      // 使用局部缓存标记直接短路，做到每次 DOM 变更 0 次 Fiber 遍历
      if (!cachedTelEnabled) return;
      let hit = false;
      for (const rec of records) {
        if (!rec.addedNodes?.length) continue;
        for (const n of rec.addedNodes) {
          if (n.nodeType === Node.ELEMENT_NODE) { hit = true; break; }
        }
        if (hit) break;
      }
      if (!hit || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        trySub();
        syncTelemetryUi();
      });
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });
    const timer = setInterval(() => {
      if (typeof document === 'object' && document.hidden) return;
      trySub();
      syncTelemetryUi();
    }, 15000);

    onCleanup(() => {
      obs.disconnect();
      clearInterval(timer);
      if (storeSyncTimer) {
        clearTimeout(storeSyncTimer);
        storeSyncTimer = null;
      }
      if (raf) cancelAnimationFrame(raf);
      try { unsubStore?.(); } catch {}
      clearTelemetryNodes();
    });
  }

  let domReadyTimer = null;
  function mountWhenDomReady() {
    if (disposed) return;
    if (!document.head || !document.body) {
      domReadyTimer = setTimeout(mountWhenDomReady, 16);
      return;
    }
    domReadyTimer = null;
    injectCustomUiStyle();
    if (modulesCfg.quickEffortPicker !== false) {
      initQuickEffortPicker();
    }
    if (modulesCfg.composerCacheTtl !== false) initComposerCacheTtl();
    if (modulesCfg.firstTurnZhTitle !== false) initFirstTurnZhTitle();
    if (modulesCfg.customTextTweaks !== false) initCustomTextTweaks();
    if (modulesCfg.account5hCountdown !== false) initAccount5hCountdown();
    if (modulesCfg.telemetryReminder !== false) initLocalTelemetryReminder();
  }
  mountWhenDomReady();

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (domReadyTimer) {
      clearTimeout(domReadyTimer);
      domReadyTimer = null;
    }
    try { abortController.abort(); } catch {}
    for (let i = cleanups.length - 1; i >= 0; i--) {
      try { cleanups[i](); } catch {}
    }
    cleanups.length = 0;
    if (globalThis.__ptmodCustomUi?.dispose === dispose) {
      delete globalThis.__ptmodCustomUi;
    }
    globalThis.__ptmodPopoverSplitActive = false;
    try { window.dispatchEvent(new Event('__ptmod_popover_prefs_changed')); } catch {}
    delete globalThis.__agyCustomUiCompanionActive;
  }

  globalThis.__ptmodCustomUi = {
    version: pluginVersion,
    revision,
    active: true,
    config: modConfig,
    dispose
  };
}

export function buildCustomUiPayload({ origin = '', config, extraJs = '', revision = 1 } = {}) {
  const cleanConfig = sanitizeModConfig(config);
  const coreExpr = `(${ptmodCustomUiRunner.toString()})(${JSON.stringify(origin)},${JSON.stringify(cleanConfig)},${JSON.stringify(revision)},${JSON.stringify(PLUGIN_VERSION)});`;
  if (!cleanConfig.enabled || !extraJs || !extraJs.trim()) {
    return coreExpr;
  }
  return `${coreExpr}\n;(function(){\ntry {\n${extraJs}\n} catch (err) { console.error('[ptmod-custom-ui extra.js]', err); }\n})();`;
}

export function buildDisposePayload() {
  return 'try { globalThis.__ptmodCustomUi?.dispose?.(); } catch {} delete globalThis.__ptmodCustomUi; delete globalThis.__agyCustomUiCompanionActive;';
}
