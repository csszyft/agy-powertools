import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const uiSrc = readFileSync(new URL('../lib/native-ui.js', import.meta.url), 'utf8');
const panelsSrc = readFileSync(new URL('../lib/native-panels.js', import.meta.url), 'utf8');

function createHarness(initialSettings = {}, { pathname = '/c/conv-1', captureTimers = false } = {}) {
  const observers = [];
  const fibers = new WeakMap();
  const timers = new Map();
  let nextTimerId = 1;

  const parseSimpleSelector = sel => {
    const s = sel.trim();
    const attrs = [];
    let rest = s.replace(/\[([^\]]+)\]/g, (_, inner) => {
      const eq = inner.indexOf('=');
      if (eq < 0) {
        attrs.push({ name: inner.trim(), op: 'exists', value: null });
      } else {
        let name = inner.slice(0, eq).trim();
        let op = '=';
        if (name.endsWith('*')) { op = '*='; name = name.slice(0, -1).trim(); }
        const value = inner.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
        attrs.push({ name, op, value });
      }
      return '';
    });
    const classes = [];
    rest = rest.replace(/\.([a-zA-Z0-9_-]+)/g, (_, cls) => {
      classes.push(cls);
      return '';
    });
    const tag = rest.trim().toUpperCase();
    return { tag, classes, attrs };
  };

  const matchSimple = (el, sel) => {
    if (!sel) return false;
    if (sel.trim() === '*') return true;
    const { tag, classes, attrs } = parseSimpleSelector(sel);
    if (tag && tag !== '*' && el.tagName !== tag) return false;
    for (const cls of classes) {
      if (!el.className.split(/\s+/).includes(cls)) return false;
    }
    for (const { name, op, value } of attrs) {
      if (op === 'exists') {
        if (!el.hasAttribute(name)) return false;
      } else if (op === '=') {
        if (el.getAttribute(name) !== value) return false;
      } else if (op === '*=') {
        const actual = el.getAttribute(name);
        if (actual == null || !actual.includes(value)) return false;
      }
    }
    return true;
  };

  const makeEl = (tagName = 'DIV', { className = '', attrs = {}, textContent = '', onClick = null } = {}) => {
    const attrMap = new Map(Object.entries(attrs).map(([k, v]) => [k, String(v)]));
    const listeners = new Map();
    const children = [];
    const el = {
      nodeType: 1,
      tagName: tagName.toUpperCase(),
      className,
      dataset: {},
      children,
      parentElement: null,
      isConnected: true,
      clickCount: 0,
      style: { setProperty() {}, removeProperty() {} },
      get textContent() {
        if (children.length === 0) return textContent;
        return textContent + children.map(c => c.textContent).join('');
      },
      set textContent(v) { textContent = String(v); },
      get firstChild() { return children[0] || null; },
      get firstElementChild() { return children[0] || null; },
      get nextSibling() {
        if (!this.parentElement) return null;
        const i = this.parentElement.children.indexOf(this);
        return i >= 0 ? (this.parentElement.children[i + 1] || null) : null;
      },
      setAttribute(name, value) {
        const next = String(value);
        const prev = attrMap.get(name);
        attrMap.set(name, next);
        if (name.startsWith('data-')) {
          const k = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
          this.dataset[k] = next;
        }
        if (prev !== next) notifyObservers(this, 'attributes', name);
      },
      getAttribute(name) { return attrMap.has(name) ? attrMap.get(name) : null; },
      removeAttribute(name) {
        const had = attrMap.has(name);
        attrMap.delete(name);
        if (name.startsWith('data-')) {
          const k = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
          delete this.dataset[k];
        }
        if (had) notifyObservers(this, 'attributes', name);
      },
      hasAttribute(name) { return attrMap.has(name); },
      toggleAttribute(name, force) {
        const next = force === undefined ? !attrMap.has(name) : Boolean(force);
        if (next) this.setAttribute(name, '');
        else this.removeAttribute(name);
        return next;
      },
      append(...items) {
        const addedNodes = [];
        for (const item of items) {
          if (!item) continue;
          item.parentElement = this;
          item.isConnected = this.isConnected;
          children.push(item);
          addedNodes.push(item);
        }
        notifyObservers(this, 'childList', null, { addedNodes });
      },
      remove() {
        const parent = this.parentElement;
        if (parent) {
          const idx = parent.children.indexOf(this);
          if (idx >= 0) parent.children.splice(idx, 1);
          this.parentElement = null;
        }
        this.isConnected = false;
        if (parent) notifyObservers(parent, 'childList', null, { removedNodes: [this] });
      },
      contains(target) {
        for (let cur = target; cur; cur = cur.parentElement) if (cur === this) return true;
        return false;
      },
      addEventListener(type, fn, opts = false) {
        const capture = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
        const key = `${type}:${capture}`;
        if (!listeners.has(key)) listeners.set(key, []);
        const list = listeners.get(key);
        if (!list.includes(fn)) list.push(fn);
        if (opts && typeof opts === 'object' && opts.signal && typeof opts.signal.addEventListener === 'function') {
          if (opts.signal.aborted) {
            this.removeEventListener(type, fn, capture);
          } else {
            opts.signal.addEventListener('abort', () => this.removeEventListener(type, fn, capture), { once: true });
          }
        }
      },
      removeEventListener(type, fn, opts = false) {
        const capture = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
        const key = `${type}:${capture}`;
        const list = listeners.get(key);
        if (!list) return;
        const idx = list.indexOf(fn);
        if (idx >= 0) list.splice(idx, 1);
      },
      listenerCount(type, capture = true) {
        return (listeners.get(`${type}:${Boolean(capture)}`) || []).length;
      },
      dispatchEvent(event) {
        const path = [];
        for (let cur = this; cur; cur = cur.parentElement) path.push(cur);
        const evt = { target: this, defaultPrevented: false, isTrusted: false, ...event };
        for (let i = path.length - 1; i >= 0; i--) {
          const list = [...(path[i]._listeners.get(`${evt.type}:true`) || [])];
          for (const fn of list) fn(evt);
        }
        for (let i = 0; i < path.length; i++) {
          const list = [...(path[i]._listeners.get(`${evt.type}:false`) || [])];
          for (const fn of list) fn(evt);
        }
        return !evt.defaultPrevented;
      },
      click() {
        this.clickCount += 1;
        this.dispatchEvent({ type: 'click', isTrusted: false, button: 0 });
        if (typeof onClick === 'function') onClick(this);
      },
      _listeners: listeners,
      matches(selectorList) {
        return selectorList.split(',').some(sel => matchSimple(this, sel));
      },
      closest(selectorList) {
        for (let cur = this; cur; cur = cur.parentElement) {
          if (cur.matches(selectorList)) return cur;
        }
        return null;
      },
      querySelectorAll(selectorList) {
        const out = [];
        for (const rawPart of selectorList.split(',')) {
          const part = rawPart.trim();
          if (part.startsWith(':scope >')) {
            const sub = part.slice(':scope >'.length).trim();
            for (const ch of this.children) {
              if (matchSimple(ch, sub) && !out.includes(ch)) out.push(ch);
            }
            continue;
          }
          const tokens = part.split(/\s+/).filter(Boolean);
          const walk = node => {
            for (const ch of node.children) {
              if (tokens.length === 1) {
                if (matchSimple(ch, tokens[0]) && !out.includes(ch)) out.push(ch);
              } else if (matchSimple(ch, tokens[tokens.length - 1])) {
                let ancestor = ch.parentElement;
                let idx = tokens.length - 2;
                while (ancestor && idx >= 0) {
                  if (matchSimple(ancestor, tokens[idx])) idx--;
                  ancestor = ancestor.parentElement;
                }
                if (idx < 0 && !out.includes(ch)) out.push(ch);
              }
              walk(ch);
            }
          };
          walk(this);
        }
        return out;
      },
      querySelector(selectorList) {
        return this.querySelectorAll(selectorList)[0] || null;
      }
    };
    return el;
  };

  function notifyObservers(target, type, attributeName, { addedNodes = [], removedNodes = [] } = {}) {
    for (const obs of [...observers]) {
      if (!obs.active || !obs.target) continue;
      if (!obs.target.contains(target)) continue;
      if (type === 'attributes') {
        if (!obs.opts?.attributes) continue;
        if (Array.isArray(obs.opts.attributeFilter) && !obs.opts.attributeFilter.includes(attributeName)) continue;
      }
      if (type === 'childList' && !obs.opts?.childList) continue;
      obs.callback([{ type, target, attributeName, addedNodes, removedNodes }]);
    }
  }

  class MockMutationObserver {
    constructor(callback) {
      this.callback = callback;
      this.target = null;
      this.opts = null;
      this.active = false;
      observers.push(this);
    }
    observe(target, opts) {
      this.target = target;
      this.opts = opts;
      this.active = true;
    }
    disconnect() {
      this.active = false;
      this.target = null;
    }
  }

  const html = makeEl('html');
  const head = makeEl('head');
  const body = makeEl('body');
  html.append(head, body);

  const document = {
    readyState: 'complete',
    documentElement: html,
    head,
    body,
    title: 'Antigravity',
    createElement: tag => makeEl(tag),
    addEventListener: (...args) => html.addEventListener(...args),
    removeEventListener: (...args) => html.removeEventListener(...args),
    querySelector: sel => html.querySelector(sel),
    querySelectorAll: sel => html.querySelectorAll(sel)
  };

  const originalK0 = function nativeCollapsible() {};
  let stored = { enabled: true, autoExpandThinking: false, autoCollapseMcpTools: false, ...initialSettings };
  let env = null;
  const location = { pathname, search: '' };
  const context = vm.createContext({
    document,
    location,
    AbortController,
    k0: originalK0,
    React: { createElement() { return {}; } },
    ReactDOM: { createRoot() { return { render() {}, unmount() {} }; } },
    HC() {},
    MutationObserver: MockMutationObserver,
    __agyInitialSettings: stored,
    __agyNativeAdapter: {
      wrap() {},
      fiber: el => fibers.get(el) || null,
      installPage: () => true
    },
    __agyPanels: value => { env = value; return { dispose() {} }; },
    __agyPowertoolsHost: raw => {
      const req = JSON.parse(raw);
      if (req.method === 'settings.set') stored = { ...stored, ...req.settings };
      queueMicrotask(() => context.__agyPowertoolsReceive?.(req.id, req.method.startsWith('settings.') ? stored : {}));
    },
    setInterval: () => 1,
    clearInterval() {},
    setTimeout: (fn, ms = 0) => {
      if (!captureTimers) return 1;
      const id = nextTimerId++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) {
      if (captureTimers) timers.delete(id);
    }
  });

  const makeConversationView = (attrs = {}) => {
    const view = makeEl('div', { attrs: { 'data-testid': 'conversation-view', ...attrs } });
    body.append(view);
    return view;
  };

  const makeSidePane = (testId = 'subagent-tab-conversation', attrs = {}) => {
    const pane = makeEl('div', { attrs: { 'data-testid': testId, ...attrs } });
    body.append(pane);
    return pane;
  };

  const makeThinkingTrigger = ({ expanded = false, broken = false } = {}) => {
    const btn = makeEl('button', {
      attrs: { 'data-testid': 'thinking-collapsible-trigger', 'aria-expanded': String(expanded) },
      textContent: 'Thought for 2s',
      onClick: el => {
        if (broken) return;
        const next = el.getAttribute('aria-expanded') === 'true' ? 'false' : 'true';
        el.setAttribute('aria-expanded', next);
      }
    });
    return btn;
  };

  const makeMcpStep = ({
    expanded = true,
    fiberProps = undefined,
    shimmer = false,
    waitingInput = false,
    waitingFooter = false,
    errorDom = false,
    broken = false,
    withSidePaneCta = false
  } = {}) => {
    const step = makeEl('div', { attrs: { 'data-testid': 'mcp-tool-step' } });
    const header = makeEl('div', {
      attrs: { role: 'button', 'aria-expanded': String(expanded) },
      onClick: el => {
        if (broken) return;
        const next = el.getAttribute('aria-expanded') === 'true' ? 'false' : 'true';
        el.setAttribute('aria-expanded', next);
      }
    });
    const title = makeEl('span', { className: shimmer ? 'animate-shimmer-text' : '', textContent: 'mcp_tool' });
    header.append(title);
    let sidePaneBtn = null;
    if (withSidePaneCta) {
      sidePaneBtn = makeEl('button', { attrs: { 'data-testid': 'mcp-app-open-in-side-pane' }, textContent: 'Open' });
      header.append(sidePaneBtn);
    }
    step.append(header);
    const bodyEl = makeEl('div', { className: 'mcp-body' });
    if (waitingInput) bodyEl.append(makeEl('input', { attrs: { type: 'text' } }));
    if (waitingFooter) bodyEl.append(makeEl('div', { textContent: 'Waiting...' }));
    if (errorDom) bodyEl.append(makeEl('div', { attrs: { role: 'alert' }, textContent: 'Tool failed' }));
    step.append(bodyEl);
    if (fiberProps !== undefined) {
      fibers.set(step, { memoizedProps: {}, return: { memoizedProps: fiberProps, return: null } });
    }
    return { step, header, title, bodyEl, sidePaneBtn };
  };

  const FOLD_VIEW_TESTIDS = new Set([
    'conversation-view',
    'subagent-tab-conversation',
    'side-question-tab-conversation'
  ]);
  const viewObservers = () => observers.filter(o => o.target && FOLD_VIEW_TESTIDS.has(o.target.getAttribute?.('data-testid')));
  const pendingTimers = ms => [...timers.values()].filter(t => ms === undefined || t.ms === ms);
  const flushTimers = ms => {
    for (const [id, entry] of [...timers.entries()]) {
      if (ms !== undefined && entry.ms !== ms) continue;
      timers.delete(id);
      entry.fn();
    }
  };

  const boot = () => {
    vm.runInContext(uiSrc, context);
    return { env, powertools: context.__agyPowertools };
  };

  const userClick = el => {
    el.dispatchEvent({ type: 'click', isTrusted: true, button: 0 });
    const interactive = el.closest('[data-testid="thinking-collapsible-trigger"], [role="button"][aria-expanded]');
    const nested = el.closest('button, a, input, [role="button"]');
    if (nested && nested !== interactive) return;
    if (interactive && typeof interactive.getAttribute === 'function') {
      const next = interactive.getAttribute('aria-expanded') === 'true' ? 'false' : 'true';
      interactive.setAttribute('aria-expanded', next);
    }
  };

  const userKeydown = (el, key = 'Enter') => {
    el.dispatchEvent({ type: 'keydown', isTrusted: true, key, code: key === ' ' ? 'Space' : key });
    const interactive = el.closest('[data-testid="thinking-collapsible-trigger"], [role="button"][aria-expanded]');
    const nested = el.closest('button, a, input, [role="button"]');
    if (nested && nested !== interactive) return;
    if (interactive && (key === 'Enter' || key === ' ')) {
      const next = interactive.getAttribute('aria-expanded') === 'true' ? 'false' : 'true';
      interactive.setAttribute('aria-expanded', next);
    }
  };

  return {
    context,
    document,
    body,
    location,
    observers,
    fibers,
    originalK0,
    makeEl,
    makeConversationView,
    makeSidePane,
    makeThinkingTrigger,
    makeMcpStep,
    viewObservers,
    pendingTimers,
    flushTimers,
    boot,
    userClick,
    userKeydown,
    get env() { return env; }
  };
}

test('Issue #218 defaults are off with zero conversation-view observer/listeners and never monkey-patch k0', () => {
  const h = createHarness({}, { captureTimers: true });
  const view = h.makeConversationView();
  const subPane = h.makeSidePane('subagent-tab-conversation');
  const sidePane = h.makeSidePane('side-question-tab-conversation');
  const trigger = h.makeThinkingTrigger({ expanded: false });
  const mcp = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  const subTrigger = h.makeThinkingTrigger({ expanded: false });
  const sideTrigger = h.makeThinkingTrigger({ expanded: false });
  const tabBtn = h.makeEl('button', { attrs: { role: 'tab' } });
  view.append(trigger, mcp.step);
  subPane.append(subTrigger);
  sidePane.append(sideTrigger);
  h.body.append(tabBtn);

  h.boot();
  assert.equal(h.context.__agyPowertools.settings.sidebarTitleContext, false);
  assert.equal(h.context.__agyPowertools.settings.autoExpandThinking, false);
  assert.equal(h.context.__agyPowertools.settings.autoCollapseMcpTools, false);
  assert.equal(h.context.k0, h.originalK0, 'must never monkey-patch globalThis.k0');
  assert.equal(h.viewObservers().length, 0, 'zero fold MutationObservers when both toggles are off');
  assert.equal(view.listenerCount('click', true), 0);
  assert.equal(view.listenerCount('keydown', true), 0);
  assert.equal(subPane.listenerCount('click', true), 0);
  assert.equal(sidePane.listenerCount('click', true), 0);
  tabBtn.click();
  assert.equal(h.pendingTimers(60).length, 0, 'zero document tab click rescan when toggles are off');
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(mcp.header.getAttribute('aria-expanded'), 'true');
  assert.equal(subTrigger.getAttribute('aria-expanded'), 'false');
  assert.equal(sideTrigger.getAttribute('aria-expanded'), 'false');

  // Verify densityStyle includes PR #216 title prefix rule and panels include new toggles without forbidden dots
  const styleEls = h.document.head.children.filter(el => el.dataset?.agyDensityStyle === '');
  assert.equal(styleEls.length, 1);
  assert.match(styleEls[0].textContent, /\[data-agy-sidebar-title-prefix\]::before\{content:attr\(data-agy-sidebar-title-prefix\);color:var\(--muted-foreground\);opacity:\.78;font-weight:var\(--agy-fw-normal,400\);font-variant-numeric:tabular-nums;margin-right:6px\}/);
  assert.match(panelsSrc, /id:'sidebarTitleContext'/);
  assert.match(panelsSrc, /id:'autoExpandThinking'/);
  assert.match(panelsSrc, /id:'autoCollapseMcpTools'/);
  h.context.__agyPowertools.dispose();
});

test('autoExpandThinking expands main and nested subagent/side-question triggers with single deduped observer, respects manual collapse, excludes powertools/ext roots, and guards against loops', async () => {
  const h = createHarness({ autoExpandThinking: true });
  const view = h.makeConversationView();
  const mainTrigger = h.makeThinkingTrigger({ expanded: false });
  const brokenTrigger = h.makeThinkingTrigger({ expanded: false, broken: true });

  const subagentWrap = h.makeEl('div', { attrs: { 'data-testid': 'subagent-tab-conversation' } });
  const subagentTrigger = h.makeThinkingTrigger({ expanded: false });
  subagentWrap.append(subagentTrigger);

  const sideWrap = h.makeEl('div', { attrs: { 'data-testid': 'side-question-tab-conversation' } });
  const sideTrigger = h.makeThinkingTrigger({ expanded: false });
  sideWrap.append(sideTrigger);

  const ptWrap = h.makeEl('div', { attrs: { 'data-agy-powertools-root': 'custom' } });
  const ptTrigger = h.makeThinkingTrigger({ expanded: false });
  ptWrap.append(ptTrigger);

  const extWrap = h.makeEl('div', { attrs: { 'data-agy-ext-root': 'companion' } });
  const extTrigger = h.makeThinkingTrigger({ expanded: false });
  extWrap.append(extTrigger);

  view.append(mainTrigger, brokenTrigger, subagentWrap, sideWrap, ptWrap, extWrap);
  h.boot();
  await Promise.resolve();

  // Nested subagent/side-question roots inside conversation-view are deduplicated to one top-level observer
  const obsList = h.viewObservers();
  assert.equal(obsList.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(obsList[0].opts)), { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });

  // Main, nested subagent, and nested side-question triggers auto-expanded; powertools/ext roots untouched; broken trigger clicked once
  assert.equal(mainTrigger.getAttribute('aria-expanded'), 'true');
  assert.equal(mainTrigger.clickCount, 1);
  assert.equal(brokenTrigger.getAttribute('aria-expanded'), 'false');
  assert.equal(brokenTrigger.clickCount, 1);
  assert.equal(subagentTrigger.getAttribute('aria-expanded'), 'true');
  assert.equal(subagentTrigger.clickCount, 1);
  assert.equal(sideTrigger.getAttribute('aria-expanded'), 'true');
  assert.equal(sideTrigger.clickCount, 1);
  assert.equal(ptTrigger.getAttribute('aria-expanded'), 'false');
  assert.equal(extTrigger.getAttribute('aria-expanded'), 'false');

  // Untrusted synthetic click does NOT record user collapse intent
  mainTrigger.dispatchEvent({ type: 'click', isTrusted: false, button: 0 });
  // Native k0 auto-collapses mainTrigger when thinking completes -> re-expanded on the next microtask
  mainTrigger.setAttribute('aria-expanded', 'false');
  await Promise.resolve();
  assert.equal(mainTrigger.getAttribute('aria-expanded'), 'true');
  assert.equal(mainTrigger.clickCount, 2);
  // Broken trigger still was not clicked again on subsequent sync pass
  assert.equal(brokenTrigger.clickCount, 1);

  // User manually collapses via trusted click -> stays collapsed
  h.userClick(mainTrigger);
  assert.equal(mainTrigger.getAttribute('aria-expanded'), 'false');
  assert.equal(mainTrigger.clickCount, 2);

  // User manually re-expands via Space keydown -> auto-expand resumes if k0 collapses later
  h.userKeydown(mainTrigger, ' ');
  assert.equal(mainTrigger.getAttribute('aria-expanded'), 'true');
  mainTrigger.setAttribute('aria-expanded', 'false');
  await Promise.resolve();
  assert.equal(mainTrigger.getAttribute('aria-expanded'), 'true');
  assert.equal(mainTrigger.clickCount, 3);

  // User manually collapses via Enter keydown -> stays collapsed
  h.userKeydown(mainTrigger, 'Enter');
  assert.equal(mainTrigger.getAttribute('aria-expanded'), 'false');

  // New thinking trigger inserted later in streaming turn auto-expands immediately
  const laterTrigger = h.makeThinkingTrigger({ expanded: false });
  view.append(laterTrigger);
  await Promise.resolve();
  assert.equal(laterTrigger.getAttribute('aria-expanded'), 'true');

  // Disabling toggle disconnects observer & listeners WITHOUT force-collapsing currently open blocks
  const docCaptureClicksBeforeDisable = h.document.documentElement.listenerCount('click', true);
  const docCaptureKeydownsBeforeDisable = h.document.documentElement.listenerCount('keydown', true);
  await h.env.change({ autoExpandThinking: false });
  assert.equal(h.viewObservers().length, 0);
  assert.equal(view.listenerCount('click', true), 0);
  assert.equal(view.listenerCount('keydown', true), 0);
  assert.equal(h.document.documentElement.listenerCount('click', true), docCaptureClicksBeforeDisable - 1, 'disabling removes document tab click listener');
  assert.equal(h.document.documentElement.listenerCount('keydown', true), docCaptureKeydownsBeforeDisable - 1, 'disabling removes document tab keydown listener');
  assert.equal(laterTrigger.getAttribute('aria-expanded'), 'true', 'must not force-collapse open thinking blocks on disable');

  h.context.__agyPowertools.dispose();
});

test('autoCollapseMcpTools collapses completed cards, protects running/waiting/error cards, respects manual expand, ignores inner CTAs, and cleans up on disable/dispose', async () => {
  const h = createHarness({ autoCollapseMcpTools: true });
  const view = h.makeConversationView();

  const doneCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null }, withSidePaneCta: true });
  const canceledCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 6, loading: false, error: null, requestedInteraction: null } });
  const interruptedCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 12, loading: false, error: null, requestedInteraction: null } });
  const runningCards = [1, 2, 8, 11].map(status => h.makeMcpStep({ expanded: true, fiberProps: { status, loading: false, error: null, requestedInteraction: null } }));
  const loadingCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: true, error: null, requestedInteraction: null } });
  const waitingCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 9, loading: false, error: null, requestedInteraction: null } });
  const elicitationCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: { prompt: 'Approve?' } } });
  const errorStatusCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 7, loading: false, error: null, requestedInteraction: null } });
  const errorPropCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: 'timeout', requestedInteraction: null } });
  const brokenDoneCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null }, broken: true });

  // DOM fallback cards (no fiber)
  const domDoneCard = h.makeMcpStep({ expanded: true });
  const domShimmerCard = h.makeMcpStep({ expanded: true, shimmer: true });
  const domFormCard = h.makeMcpStep({ expanded: true, waitingInput: true });
  const domWaitingFooterCard = h.makeMcpStep({ expanded: true, waitingFooter: true });
  const domErrorCard = h.makeMcpStep({ expanded: true, errorDom: true });

  // Excluded Powertools root
  const ptWrap = h.makeEl('div', { attrs: { 'data-agy-powertools-root': 'overlay' } });
  const ptMcpCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  ptWrap.append(ptMcpCard.step);

  view.append(
    doneCard.step,
    canceledCard.step,
    interruptedCard.step,
    ...runningCards.map(c => c.step),
    loadingCard.step,
    waitingCard.step,
    elicitationCard.step,
    errorStatusCard.step,
    errorPropCard.step,
    brokenDoneCard.step,
    domDoneCard.step,
    domShimmerCard.step,
    domFormCard.step,
    domWaitingFooterCard.step,
    domErrorCard.step,
    ptWrap
  );

  h.boot();
  await Promise.resolve();

  // Terminal non-error cards collapsed
  assert.equal(doneCard.header.getAttribute('aria-expanded'), 'false');
  assert.equal(canceledCard.header.getAttribute('aria-expanded'), 'false');
  assert.equal(interruptedCard.header.getAttribute('aria-expanded'), 'false');
  assert.equal(domDoneCard.header.getAttribute('aria-expanded'), 'false');

  // Running, loading, waiting, elicitation, error, DOM active/waiting/error, and Powertools root stay expanded
  for (const card of runningCards) assert.equal(card.header.getAttribute('aria-expanded'), 'true');
  assert.equal(loadingCard.header.getAttribute('aria-expanded'), 'true');
  assert.equal(waitingCard.header.getAttribute('aria-expanded'), 'true');
  assert.equal(elicitationCard.header.getAttribute('aria-expanded'), 'true');
  assert.equal(errorStatusCard.header.getAttribute('aria-expanded'), 'true');
  assert.equal(errorPropCard.header.getAttribute('aria-expanded'), 'true');
  assert.equal(domShimmerCard.header.getAttribute('aria-expanded'), 'true');
  assert.equal(domFormCard.header.getAttribute('aria-expanded'), 'true');
  assert.equal(domWaitingFooterCard.header.getAttribute('aria-expanded'), 'true');
  assert.equal(domErrorCard.header.getAttribute('aria-expanded'), 'true');
  assert.equal(ptMcpCard.header.getAttribute('aria-expanded'), 'true');

  // Anti-loop guard on unresponsive header
  assert.equal(brokenDoneCard.header.clickCount, 1);

  // Clicking inner CTA button ([data-testid="mcp-app-open-in-side-pane"]) does NOT mark card as user-expanded
  h.userClick(doneCard.sidePaneBtn);
  doneCard.header.setAttribute('aria-expanded', 'true');
  await Promise.resolve();
  assert.equal(doneCard.header.getAttribute('aria-expanded'), 'false', 'inner CTA click must not block auto-collapse');

  // User manually expands collapsed card via trusted click -> stays expanded
  h.userClick(doneCard.title);
  assert.equal(doneCard.header.getAttribute('aria-expanded'), 'true');

  // User manually collapses it again -> clears userExpandedMcp, so future programmatic open collapses again
  h.userClick(doneCard.header);
  assert.equal(doneCard.header.getAttribute('aria-expanded'), 'false');
  doneCard.header.setAttribute('aria-expanded', 'true');
  await Promise.resolve();
  assert.equal(doneCard.header.getAttribute('aria-expanded'), 'false');

  // User manually expands via Enter keydown -> stays expanded
  h.userKeydown(doneCard.header, 'Enter');
  assert.equal(doneCard.header.getAttribute('aria-expanded'), 'true');

  // Running card finishes (fiber transitions status 2 -> 3 and result node mounts) -> auto-collapses!
  const activeCard = runningCards[1];
  h.fibers.set(activeCard.step, { memoizedProps: { status: 3, loading: false, error: null, requestedInteraction: null }, return: null });
  activeCard.bodyEl.append(h.makeEl('pre', { textContent: '{"ok":true}' }));
  await Promise.resolve();
  assert.equal(activeCard.header.getAttribute('aria-expanded'), 'false');
  assert.equal(brokenDoneCard.header.clickCount, 1, 'broken card still not re-clicked');

  // Dispose cleans up observer and capture-phase listeners cleanly
  h.context.__agyPowertools.dispose();
  assert.equal(h.viewObservers().length, 0);
  assert.equal(view.listenerCount('click', true), 0);
  assert.equal(view.listenerCount('keydown', true), 0);
});

test('conversation switch resets tracking WeakSets and re-attaches observer to the new conversation view', async () => {
  const h = createHarness({ autoExpandThinking: true, autoCollapseMcpTools: true }, { pathname: '/c/conv-a' });
  const viewA = h.makeConversationView();
  const triggerA = h.makeThinkingTrigger({ expanded: false });
  viewA.append(triggerA);
  h.boot();

  assert.equal(triggerA.getAttribute('aria-expanded'), 'true');
  h.userClick(triggerA);
  assert.equal(triggerA.getAttribute('aria-expanded'), 'false');

  // Switch conversation: replace viewA with viewB and navigate to /c/conv-b
  viewA.remove();
  const viewB = h.makeConversationView();
  const triggerB = h.makeThinkingTrigger({ expanded: false });
  const mcpB = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  viewB.append(triggerB, mcpB.step);
  h.location.pathname = '/c/conv-b';
  // Trigger mount via settings sync / navigation
  await h.env.change({ autoExpandThinking: true });

  assert.equal(viewA.listenerCount('click', true), 0, 'old view listeners removed');
  assert.equal(viewB.listenerCount('click', true), 1, 'new view listeners attached');
  assert.equal(triggerB.getAttribute('aria-expanded'), 'true');
  assert.equal(mcpB.header.getAttribute('aria-expanded'), 'false');

  h.context.__agyPowertools.dispose();
});

test('non-bubbling __reactProps$*.onClick avoids firing document click listeners and falls back to .click() when absent', async () => {
  const h = createHarness({ autoExpandThinking: true, autoCollapseMcpTools: true });
  const view = h.makeConversationView();

  let docBubblingClicks = 0;
  let docCaptureClicks = 0;
  h.document.addEventListener('click', () => { docBubblingClicks += 1; }, false);
  h.document.addEventListener('click', () => { docCaptureClicks += 1; }, true);

  const thinkingReactEvents = [];
  const reactThinking = h.makeThinkingTrigger({ expanded: false });
  reactThinking.__reactProps$test99 = {
    onClick(evt) {
      thinkingReactEvents.push(evt);
      const next = reactThinking.getAttribute('aria-expanded') === 'true' ? 'false' : 'true';
      reactThinking.setAttribute('aria-expanded', next);
    }
  };

  const mcpReactEvents = [];
  const reactMcp = h.makeMcpStep({
    expanded: true,
    fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null }
  });
  reactMcp.header.__reactProps$test99 = {
    onClick(evt) {
      mcpReactEvents.push(evt);
      const next = reactMcp.header.getAttribute('aria-expanded') === 'true' ? 'false' : 'true';
      reactMcp.header.setAttribute('aria-expanded', next);
    }
  };

  // Anti-loop with __reactProps$.onClick that fails to flip aria-expanded
  let brokenReactCalls = 0;
  const brokenReactThinking = h.makeThinkingTrigger({ expanded: false, broken: true });
  brokenReactThinking.__reactProps$test99 = {
    onClick() { brokenReactCalls += 1; }
  };

  view.append(reactThinking, reactMcp.step, brokenReactThinking);
  h.boot();

  assert.equal(reactThinking.getAttribute('aria-expanded'), 'true');
  assert.equal(reactThinking.clickCount, 0, 'must invoke React onClick instead of native .click()');
  assert.equal(thinkingReactEvents.length, 1);
  assert.equal(thinkingReactEvents[0].bubbles, false);
  assert.equal(thinkingReactEvents[0].isTrusted, false);
  assert.equal(thinkingReactEvents[0].target, reactThinking);
  assert.equal(thinkingReactEvents[0].currentTarget, reactThinking);
  assert.equal(typeof thinkingReactEvents[0].preventDefault, 'function');
  assert.equal(typeof thinkingReactEvents[0].stopPropagation, 'function');

  assert.equal(reactMcp.header.getAttribute('aria-expanded'), 'false');
  assert.equal(reactMcp.header.clickCount, 0, 'must invoke React onClick instead of native .click()');
  assert.equal(mcpReactEvents.length, 1);
  assert.equal(mcpReactEvents[0].bubbles, false);
  assert.equal(mcpReactEvents[0].isTrusted, false);
  assert.equal(mcpReactEvents[0].target, reactMcp.header);
  assert.equal(mcpReactEvents[0].currentTarget, reactMcp.header);

  assert.equal(brokenReactCalls, 1, 'anti-loop WeakSet stops repeated React onClick attempts');
  assert.equal(docBubblingClicks, 0, 'document bubbling click listener MUST NOT fire for __reactProps$ onClick');
  assert.equal(docCaptureClicks, 0, 'document capture click listener MUST NOT fire for __reactProps$ onClick');

  // Plain DOM elements without __reactProps$ fall back cleanly to .click()
  const fallbackThinking = h.makeThinkingTrigger({ expanded: false });
  const fallbackMcp = h.makeMcpStep({
    expanded: true,
    fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null }
  });
  view.append(fallbackThinking, fallbackMcp.step);
  await Promise.resolve();

  assert.equal(fallbackThinking.getAttribute('aria-expanded'), 'true');
  assert.equal(fallbackThinking.clickCount, 1);
  assert.equal(fallbackMcp.header.getAttribute('aria-expanded'), 'false');
  assert.equal(fallbackMcp.header.clickCount, 1);
  assert.equal(docBubblingClicks, 2, 'fallback .click() fires DOM click as expected');
  assert.equal(brokenReactCalls, 1, 'broken React trigger still not re-invoked');

  h.context.__agyPowertools.dispose();
});

test('visible overlays pause programmatic toggling and immediately resume on dismissal while hidden portals never stall scanning', async () => {
  const h = createHarness({ autoExpandThinking: true, autoCollapseMcpTools: true });
  const view = h.makeConversationView();

  // Hidden/collapsed portals already present must NOT block initial scan
  const hiddenQuick = h.makeEl('div', { attrs: { 'data-testid': 'agy-quick-popover', style: 'display: none' } });
  const hiddenDialog = h.makeEl('div', { attrs: { role: 'dialog', hidden: '' } });
  const closedPopper = h.makeEl('div', { attrs: { 'data-radix-popper-content-wrapper': '' } });
  closedPopper.append(h.makeEl('div', { attrs: { role: 'menu', 'data-state': 'closed' } }));
  h.body.append(hiddenQuick, hiddenDialog, closedPopper);

  const initialThinking = h.makeThinkingTrigger({ expanded: false });
  initialThinking.setAttribute('data-state', 'closed');
  const collapsibleWrap = h.makeEl('div', { attrs: { 'data-state': 'closed' } });
  collapsibleWrap.append(initialThinking);
  const initialMcp = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  view.append(collapsibleWrap, initialMcp.step);
  h.boot();

  assert.equal(initialThinking.getAttribute('aria-expanded'), 'true', 'hidden portals and Radix collapsible data-state="closed" must not stall thinking expand');
  assert.equal(initialMcp.header.getAttribute('aria-expanded'), 'false', 'hidden portals must not stall MCP collapse');

  // 1. Open QuickPopover pauses toggling and resumes immediately when removed
  const openQuick = h.makeEl('div', { attrs: { 'data-testid': 'agy-quick-popover', role: 'dialog' } });
  h.body.append(openQuick);
  const t1 = h.makeThinkingTrigger({ expanded: false });
  const m1 = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  view.append(t1, m1.step);
  await Promise.resolve();
  assert.equal(t1.getAttribute('aria-expanded'), 'false', 'open QuickPopover pauses thinking expand');
  assert.equal(m1.header.getAttribute('aria-expanded'), 'true', 'open QuickPopover pauses MCP collapse');

  openQuick.remove();
  assert.equal(t1.getAttribute('aria-expanded'), 'true', 'closing QuickPopover resumes thinking expand immediately');
  assert.equal(m1.header.getAttribute('aria-expanded'), 'false', 'closing QuickPopover resumes MCP collapse immediately');

  // 2. Open Radix popper wrapper pauses toggling and resumes immediately when child flips data-state="closed"
  const openPopper = h.makeEl('div', { attrs: { 'data-radix-popper-content-wrapper': '' } });
  const popperContent = h.makeEl('div', { attrs: { role: 'menu', 'data-state': 'open' } });
  openPopper.append(popperContent);
  h.body.append(openPopper);

  const t2 = h.makeThinkingTrigger({ expanded: false });
  const m2 = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  view.append(t2, m2.step);
  await Promise.resolve();
  assert.equal(t2.getAttribute('aria-expanded'), 'false', 'open Radix popper pauses thinking expand');
  assert.equal(m2.header.getAttribute('aria-expanded'), 'true', 'open Radix popper pauses MCP collapse');

  popperContent.setAttribute('data-state', 'closed');
  assert.equal(t2.getAttribute('aria-expanded'), 'true', 'closing Radix popper resumes thinking expand immediately');
  assert.equal(m2.header.getAttribute('aria-expanded'), 'false', 'closing Radix popper resumes MCP collapse immediately');
  openPopper.remove();

  // 3. Open [role="dialog"] pauses toggling and resumes when hidden via attribute; dispose cleans up overlay observer
  const openDialog = h.makeEl('div', { attrs: { role: 'dialog' } });
  h.body.append(openDialog);
  const t3 = h.makeThinkingTrigger({ expanded: false });
  view.append(t3);
  await Promise.resolve();
  assert.equal(t3.getAttribute('aria-expanded'), 'false', 'open dialog pauses toggling');

  openDialog.setAttribute('aria-hidden', 'true');
  assert.equal(t3.getAttribute('aria-expanded'), 'true', 'hiding dialog via aria-hidden resumes immediately');

  // Verify overlay watcher disconnects cleanly on dispose even if an overlay is open
  openDialog.removeAttribute('aria-hidden');
  const t4 = h.makeThinkingTrigger({ expanded: false });
  view.append(t4);
  await Promise.resolve();
  assert.equal(t4.getAttribute('aria-expanded'), 'false');
  h.context.__agyPowertools.dispose();
  assert.equal(h.observers.filter(o => o.active && o.target === h.body && o.opts?.attributeFilter?.includes('data-state')).length, 0);
});

test('autoCollapseMcpMode "always" collapses running MCP cards immediately while protecting WAITING (9), ERROR (7), and manually expanded cards', async () => {
  const h = createHarness({ autoCollapseMcpTools: true, autoCollapseMcpMode: 'always' });
  const view = h.makeConversationView();

  const runningCards = [1, 2, 8, 11].map(status =>
    h.makeMcpStep({ expanded: true, fiberProps: { status, loading: false, error: null, requestedInteraction: null } })
  );
  const loadingCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: true, error: null, requestedInteraction: null } });
  const doneCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  const domShimmerCard = h.makeMcpStep({ expanded: true, shimmer: true });

  // Strictly protected even in "always" mode
  const waitingCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 9, loading: false, error: null, requestedInteraction: null } });
  const elicitationCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 2, loading: false, error: null, requestedInteraction: { prompt: 'Approve?' } } });
  const errorStatusCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 7, loading: false, error: null, requestedInteraction: null } });
  const errorPropCard = h.makeMcpStep({ expanded: true, fiberProps: { status: 2, loading: false, error: 'boom', requestedInteraction: null } });
  const domWaitingInput = h.makeMcpStep({ expanded: true, waitingInput: true });
  const domWaitingFooter = h.makeMcpStep({ expanded: true, waitingFooter: true });
  const domErrorCard = h.makeMcpStep({ expanded: true, errorDom: true });
  const domRedIconError = h.makeMcpStep({ expanded: true });
  domRedIconError.header.append(h.makeEl('span', { className: 'stroke-red-600' }));

  view.append(
    ...runningCards.map(c => c.step),
    loadingCard.step,
    doneCard.step,
    domShimmerCard.step,
    waitingCard.step,
    elicitationCard.step,
    errorStatusCard.step,
    errorPropCard.step,
    domWaitingInput.step,
    domWaitingFooter.step,
    domErrorCard.step,
    domRedIconError.step
  );
  h.boot();

  assert.equal(h.context.__agyPowertools.settings.autoCollapseMcpMode, 'always');
  for (const card of runningCards) {
    assert.equal(card.header.getAttribute('aria-expanded'), 'false', 'running/pending/generating/queued MCP cards collapse immediately in always mode');
  }
  assert.equal(loadingCard.header.getAttribute('aria-expanded'), 'false');
  assert.equal(doneCard.header.getAttribute('aria-expanded'), 'false');
  assert.equal(domShimmerCard.header.getAttribute('aria-expanded'), 'false');

  // WAITING (9), elicitation, ERROR (7), error prop, and DOM waiting/error stay expanded
  assert.equal(waitingCard.header.getAttribute('aria-expanded'), 'true', 'WAITING (9) must NEVER collapse');
  assert.equal(elicitationCard.header.getAttribute('aria-expanded'), 'true', 'requestedInteraction must NEVER collapse');
  assert.equal(errorStatusCard.header.getAttribute('aria-expanded'), 'true', 'ERROR (7) must NEVER collapse');
  assert.equal(errorPropCard.header.getAttribute('aria-expanded'), 'true', 'error prop must NEVER collapse');
  assert.equal(domWaitingInput.header.getAttribute('aria-expanded'), 'true', 'DOM waiting input must NEVER collapse');
  assert.equal(domWaitingFooter.header.getAttribute('aria-expanded'), 'true', 'DOM waiting footer must NEVER collapse');
  assert.equal(domErrorCard.header.getAttribute('aria-expanded'), 'true', 'DOM error alert must NEVER collapse');
  assert.equal(domRedIconError.header.getAttribute('aria-expanded'), 'true', 'DOM red error icon must NEVER collapse');

  // Manually expanding a collapsed running card keeps it expanded
  const manualRunning = runningCards[1];
  h.userClick(manualRunning.header);
  assert.equal(manualRunning.header.getAttribute('aria-expanded'), 'true');
  manualRunning.bodyEl.append(h.makeEl('span', { textContent: 'progress update' }));
  await Promise.resolve();
  assert.equal(manualRunning.header.getAttribute('aria-expanded'), 'true', 'manually expanded running card stays open');

  // Switching mode to "done" keeps newly rendered running cards expanded until finished
  await h.env.change({ autoCollapseMcpMode: 'done' });
  const laterRunning = h.makeMcpStep({ expanded: true, fiberProps: { status: 2, loading: false, error: null, requestedInteraction: null } });
  view.append(laterRunning.step);
  assert.equal(laterRunning.header.getAttribute('aria-expanded'), 'true', 'done mode keeps running card expanded');

  // Once finished, it collapses
  h.fibers.set(laterRunning.step, { memoizedProps: { status: 3, loading: false, error: null, requestedInteraction: null }, return: null });
  laterRunning.bodyEl.append(h.makeEl('pre', { textContent: '{"done":true}' }));
  await Promise.resolve();
  assert.equal(laterRunning.header.getAttribute('aria-expanded'), 'false', 'done mode collapses once finished');

  h.context.__agyPowertools.dispose();
});

test('fold scans coalesce, skip styles for settled nodes and cancel on disposal', async () => {
  const h = createHarness({ autoExpandThinking: true, autoCollapseMcpTools: true });
  const view = h.makeConversationView();
  const thinking = h.makeThinkingTrigger({ expanded: true });
  const card = h.makeMcpStep({ expanded: false });
  view.append(thinking, card.step);
  let styles = 0;
  h.context.getComputedStyle = el => {
    if (el === thinking || el === card.step || el === card.header) styles++;
    return {};
  };
  h.boot();
  const query = view.querySelectorAll.bind(view);
  let scans = 0;
  view.querySelectorAll = sel => { scans++; return query(sel); };
  for (let i = 0; i < 10; i++) view.append(h.makeEl('span'));
  assert.equal(scans, 0);
  await Promise.resolve();
  assert.equal(scans, 2);
  assert.equal(styles, 0);
  view.append(h.makeEl('span'));
  h.context.__agyPowertools.dispose();
  await Promise.resolve();
  assert.equal(scans, 2);
});

test('fold controller excludes and ignores mutations inside [data-agy-ext-root] companion plugin roots', async () => {
  const h = createHarness({ autoExpandThinking: true, autoCollapseMcpTools: true, autoCollapseMcpMode: 'always' });
  const view = h.makeConversationView();

  const extRoot = h.makeEl('div', { attrs: { 'data-agy-ext-root': 'true' } });
  const extThinking = h.makeThinkingTrigger({ expanded: false });
  const extMcp = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  extRoot.append(extThinking, extMcp.step);
  view.append(extRoot);
  h.boot();

  assert.equal(extThinking.getAttribute('aria-expanded'), 'false', 'thinking inside [data-agy-ext-root] must be ignored');
  assert.equal(extMcp.header.getAttribute('aria-expanded'), 'true', 'MCP card inside [data-agy-ext-root] must be ignored');

  // Verify mutations inside [data-agy-ext-root] do not wake a fold scan
  let queryCalls = 0;
  const origQueryAll = view.querySelectorAll.bind(view);
  view.querySelectorAll = sel => { queryCalls += 1; return origQueryAll(sel); };

  extRoot.append(h.makeEl('div', { textContent: 'companion update' }));
  extThinking.setAttribute('aria-expanded', 'false');
  const extSibling = h.makeEl('div', { attrs: { 'data-agy-ext-root': 'true' } });
  view.append(extSibling);
  await Promise.resolve();
  assert.equal(queryCalls, 0, 'mutations inside or adding [data-agy-ext-root] must not trigger fold scans');

  h.context.__agyPowertools.dispose();
});

test('sibling subagent and side-question panes auto-expand thinking, auto-collapse MCP cards (done & always), respect manual toggles, and exclude powertools/ext roots', async () => {
  const h = createHarness({ autoExpandThinking: true, autoCollapseMcpTools: true, autoCollapseMcpMode: 'done' });
  const mainView = h.makeConversationView();
  const subPane = h.makeSidePane('subagent-tab-conversation', { 'data-cascade-id': 'sub-1' });
  const sidePane = h.makeSidePane('side-question-tab-conversation', { 'data-cascade-id': 'side-1' });

  const subThinking = h.makeThinkingTrigger({ expanded: false });
  const subDoneMcp = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  const subRunningMcp = h.makeMcpStep({ expanded: true, fiberProps: { status: 2, loading: false, error: null, requestedInteraction: null } });
  const subWaitingMcp = h.makeMcpStep({ expanded: true, fiberProps: { status: 9, loading: false, error: null, requestedInteraction: null } });
  const subPtWrap = h.makeEl('div', { attrs: { 'data-agy-powertools-root': 'sub-overlay' } });
  const subPtThinking = h.makeThinkingTrigger({ expanded: false });
  const subPtMcp = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  subPtWrap.append(subPtThinking, subPtMcp.step);
  subPane.append(subThinking, subDoneMcp.step, subRunningMcp.step, subWaitingMcp.step, subPtWrap);

  const sideThinking = h.makeThinkingTrigger({ expanded: false });
  const sideDoneMcp = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  const sideExtWrap = h.makeEl('div', { attrs: { 'data-agy-ext-root': 'side-ext' } });
  const sideExtThinking = h.makeThinkingTrigger({ expanded: false });
  const sideExtMcp = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  sideExtWrap.append(sideExtThinking, sideExtMcp.step);
  sidePane.append(sideThinking, sideDoneMcp.step, sideExtWrap);

  h.boot();
  await Promise.resolve();

  // Three independent top-level roots observed separately
  assert.equal(h.viewObservers().length, 3);
  assert.equal(mainView.listenerCount('click', true), 1);
  assert.equal(subPane.listenerCount('click', true), 1);
  assert.equal(sidePane.listenerCount('click', true), 1);

  // Side panes auto-expand thinking and auto-collapse finished MCP cards while protecting running/waiting and excluding pt/ext roots
  assert.equal(subThinking.getAttribute('aria-expanded'), 'true');
  assert.equal(subDoneMcp.header.getAttribute('aria-expanded'), 'false');
  assert.equal(subRunningMcp.header.getAttribute('aria-expanded'), 'true');
  assert.equal(subWaitingMcp.header.getAttribute('aria-expanded'), 'true');
  assert.equal(subPtThinking.getAttribute('aria-expanded'), 'false');
  assert.equal(subPtMcp.header.getAttribute('aria-expanded'), 'true');

  assert.equal(sideThinking.getAttribute('aria-expanded'), 'true');
  assert.equal(sideDoneMcp.header.getAttribute('aria-expanded'), 'false');
  assert.equal(sideExtThinking.getAttribute('aria-expanded'), 'false');
  assert.equal(sideExtMcp.header.getAttribute('aria-expanded'), 'true');

  // Manual collapse of thinking & manual expand of MCP inside side panes are preserved across subsequent mutations
  h.userClick(subThinking);
  assert.equal(subThinking.getAttribute('aria-expanded'), 'false');
  subPane.append(h.makeEl('span', { textContent: 'stream chunk' }));
  await Promise.resolve();
  assert.equal(subThinking.getAttribute('aria-expanded'), 'false', 'manual thinking collapse in subagent pane must stick');

  h.userClick(sideDoneMcp.header);
  assert.equal(sideDoneMcp.header.getAttribute('aria-expanded'), 'true');
  sidePane.append(h.makeEl('span', { textContent: 'side update' }));
  await Promise.resolve();
  assert.equal(sideDoneMcp.header.getAttribute('aria-expanded'), 'true', 'manual MCP expand in side-question pane must stick');

  // Switching to "always" mode collapses running MCP cards in side panes immediately while still protecting WAITING (9) and manual expands
  await h.env.change({ autoCollapseMcpMode: 'always' });
  assert.equal(subRunningMcp.header.getAttribute('aria-expanded'), 'false', 'always mode collapses running MCP card in subagent pane');
  assert.equal(subWaitingMcp.header.getAttribute('aria-expanded'), 'true', 'always mode still protects WAITING MCP card in subagent pane');
  assert.equal(sideDoneMcp.header.getAttribute('aria-expanded'), 'true', 'always mode still respects manually expanded MCP card in side-question pane');

  // Newly appended thinking trigger inside subagent pane auto-expands on microtask
  const laterSubThinking = h.makeThinkingTrigger({ expanded: false });
  subPane.append(laterSubThinking);
  await Promise.resolve();
  assert.equal(laterSubThinking.getAttribute('aria-expanded'), 'true');

  h.context.__agyPowertools.dispose();
  assert.equal(h.viewObservers().length, 0);
  assert.equal(subPane.listenerCount('click', true), 0);
  assert.equal(sidePane.listenerCount('click', true), 0);
});

test('main conversation switch resets only conversation-view while preserving live side-pane state; cascade-id switch resets only that pane; removed panes disconnect cleanly', async () => {
  const h = createHarness({ autoExpandThinking: true, autoCollapseMcpTools: true }, { pathname: '/c/conv-a' });
  const mainViewA = h.makeConversationView();
  const mainThinkingA = h.makeThinkingTrigger({ expanded: false });
  mainViewA.append(mainThinkingA);

  const subPane = h.makeSidePane('subagent-tab-conversation', { 'data-cascade-id': 'sub-1' });
  const subThinking = h.makeThinkingTrigger({ expanded: false });
  const subMcp = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  subPane.append(subThinking, subMcp.step);

  const sidePane = h.makeSidePane('side-question-tab-conversation', { 'data-cascade-id': 'side-1' });
  const sideThinking = h.makeThinkingTrigger({ expanded: false });
  sidePane.append(sideThinking);

  h.boot();
  await Promise.resolve();

  // User manually collapses thinking in main + subagent + side-question, and manually expands MCP in subagent
  h.userClick(mainThinkingA);
  h.userClick(subThinking);
  h.userClick(subMcp.header);
  h.userClick(sideThinking);
  assert.equal(mainThinkingA.getAttribute('aria-expanded'), 'false');
  assert.equal(subThinking.getAttribute('aria-expanded'), 'false');
  assert.equal(subMcp.header.getAttribute('aria-expanded'), 'true');
  assert.equal(sideThinking.getAttribute('aria-expanded'), 'false');

  // Switch main conversation (/c/conv-a -> /c/conv-b) while subPane & sidePane remain open
  mainViewA.remove();
  const mainViewB = h.makeConversationView();
  const mainThinkingB = h.makeThinkingTrigger({ expanded: false });
  mainViewB.append(mainThinkingB);
  h.location.pathname = '/c/conv-b';
  await h.env.change({ autoExpandThinking: true });

  // Main view switched & reset; side panes stayed observed with manual fold/expand choices intact
  assert.equal(mainViewA.listenerCount('click', true), 0, 'old main view listeners removed');
  assert.equal(mainViewB.listenerCount('click', true), 1, 'new main view listeners attached');
  assert.equal(mainThinkingB.getAttribute('aria-expanded'), 'true', 'new main view thinking expands');
  assert.equal(subThinking.getAttribute('aria-expanded'), 'false', 'subagent manual thinking collapse survives main-chat switch');
  assert.equal(subMcp.header.getAttribute('aria-expanded'), 'true', 'subagent manual MCP expand survives main-chat switch');
  assert.equal(sideThinking.getAttribute('aria-expanded'), 'false', 'side-question manual thinking collapse survives main-chat switch');
  assert.equal(subPane.listenerCount('click', true), 1);
  assert.equal(sidePane.listenerCount('click', true), 1);
  assert.equal(h.viewObservers().length, 3);

  // Switching data-cascade-id on subPane resets ONLY subPane WeakSets, not sidePane
  subPane.setAttribute('data-cascade-id', 'sub-2');
  subPane.append(h.makeEl('span', { textContent: 'new subagent content' }));
  await Promise.resolve();
  assert.equal(subThinking.getAttribute('aria-expanded'), 'true', 'subagent cascade-id change resets its thinking WeakSet');
  assert.equal(subMcp.header.getAttribute('aria-expanded'), 'false', 'subagent cascade-id change resets its MCP WeakSet');
  assert.equal(sideThinking.getAttribute('aria-expanded'), 'false', 'other side pane state untouched by subagent cascade-id change');

  // Removing sidePane and syncing disconnects its observer and listeners without leaking
  sidePane.remove();
  await h.env.change({ autoExpandThinking: true });
  assert.equal(sidePane.listenerCount('click', true), 0, 'removed side pane click listener cleaned up');
  assert.equal(sidePane.listenerCount('keydown', true), 0, 'removed side pane keydown listener cleaned up');
  assert.equal(h.viewObservers().length, 2, 'only main + remaining subagent observers stay active');

  h.context.__agyPowertools.dispose();
  assert.equal(h.viewObservers().length, 0);
});

test('hidden side-pane tabs rescan cleanly when switched visible via [role="tab"] or button[data-tab-id], with debounced timer and full cleanup on dispose', async () => {
  const h = createHarness({ autoExpandThinking: true, autoCollapseMcpTools: true }, { captureTimers: true });
  h.makeConversationView();

  // Hidden via display:none (will become visible synchronously during tab click)
  const subTabPanel = h.makeEl('div', { attrs: { style: 'display: none' } });
  const subPane = h.makeEl('div', { attrs: { 'data-testid': 'subagent-tab-conversation' } });
  const subThinking = h.makeThinkingTrigger({ expanded: false });
  const subMcp = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  subPane.append(subThinking, subMcp.step);
  subTabPanel.append(subPane);
  h.body.append(subTabPanel);

  // Hidden via hidden attribute (will become visible asynchronously before the 60ms debounced rescan)
  const sideTabPanel = h.makeEl('div', { attrs: { hidden: '' } });
  const sidePane = h.makeEl('div', { attrs: { 'data-testid': 'side-question-tab-conversation' } });
  const sideThinking = h.makeThinkingTrigger({ expanded: false });
  sidePane.append(sideThinking);
  sideTabPanel.append(sidePane);
  h.body.append(sideTabPanel);

  const subTabBtn = h.makeEl('button', {
    attrs: { role: 'tab' },
    onClick: () => { subTabPanel.removeAttribute('style'); }
  });
  const subTabLabel = h.makeEl('span', { textContent: 'Subagent' });
  subTabBtn.append(subTabLabel);

  const sideTabBtn = h.makeEl('button', { attrs: { 'data-tab-id': 'side-question-1' } });
  const plainBtn = h.makeEl('button', { textContent: 'Not a tab' });
  h.body.append(subTabBtn, sideTabBtn, plainBtn);

  h.boot();
  await Promise.resolve();

  // Hidden panes are not toggled while invisible
  assert.equal(subThinking.getAttribute('aria-expanded'), 'false');
  assert.equal(subMcp.header.getAttribute('aria-expanded'), 'true');
  assert.equal(sideThinking.getAttribute('aria-expanded'), 'false');

  // Clicking an unrelated button does not schedule a tab rescan timer
  plainBtn.click();
  assert.equal(h.pendingTimers(60).length, 0);

  // Clicking [role="tab"] reveals subTabPanel and triggers immediate microtask rescan
  subTabBtn.click();
  assert.equal(h.pendingTimers(60).length, 1);
  await Promise.resolve();
  assert.equal(subThinking.getAttribute('aria-expanded'), 'true', 'subagent thinking expands when hidden tab switches visible');
  assert.equal(subMcp.header.getAttribute('aria-expanded'), 'false', 'subagent MCP collapses when hidden tab switches visible');

  // Clicking button[data-tab-id] when DOM reveals asynchronously after microtask is caught by the 60ms timer
  sideTabBtn.click();
  assert.equal(h.pendingTimers(60).length, 1, 'debounced 60ms timer replaces prior pending timer');
  await Promise.resolve();
  assert.equal(sideThinking.getAttribute('aria-expanded'), 'false', 'still hidden during microtask');
  sideTabPanel.removeAttribute('hidden');
  h.flushTimers(60);
  assert.equal(sideThinking.getAttribute('aria-expanded'), 'true', '60ms fallback rescan catches async tab reveal');

  // Dispose removes document tab click/keydown listeners and cancels any pending 60ms rescan timer
  subTabLabel.dispatchEvent({ type: 'click', isTrusted: true, button: 0 });
  assert.equal(h.pendingTimers(60).length, 1);
  h.context.__agyPowertools.dispose();
  assert.equal(h.pendingTimers(60).length, 0, 'dispose cancels pending tab rescan timer');
  assert.equal(h.document.documentElement.listenerCount('click', true), 0, 'dispose removes document tab click listener');
  assert.equal(h.document.documentElement.listenerCount('keydown', true), 0, 'dispose removes document tab keydown listener');
  subTabBtn.click();
  subTabBtn.dispatchEvent({ type: 'keydown', isTrusted: true, key: 'ArrowRight' });
  assert.equal(h.pendingTimers(60).length, 0, 'tab clicks and keydowns after dispose schedule no rescan');
});

test('multi-container fold scans coalesce into a single microtask and skip getComputedStyle for settled nodes across panes', async () => {
  const h = createHarness({ autoExpandThinking: true, autoCollapseMcpTools: true });
  const mainView = h.makeConversationView();
  const subPane = h.makeSidePane('subagent-tab-conversation');
  const mainThinking = h.makeThinkingTrigger({ expanded: true });
  const mainMcp = h.makeMcpStep({ expanded: false });
  const subThinking = h.makeThinkingTrigger({ expanded: true });
  const subMcp = h.makeMcpStep({ expanded: false });
  mainView.append(mainThinking, mainMcp.step);
  subPane.append(subThinking, subMcp.step);

  let styleCalls = 0;
  h.context.getComputedStyle = el => {
    if (el === mainThinking || el === mainMcp.header || el === subThinking || el === subMcp.header) styleCalls += 1;
    return {};
  };

  h.boot();

  let mainScans = 0;
  let subScans = 0;
  const origMainQuery = mainView.querySelectorAll.bind(mainView);
  const origSubQuery = subPane.querySelectorAll.bind(subPane);
  mainView.querySelectorAll = sel => { mainScans += 1; return origMainQuery(sel); };
  subPane.querySelectorAll = sel => { subScans += 1; return origSubQuery(sel); };

  // Burst mutations in both containers simultaneously -> coalesced into one single pass (2 queries per container)
  for (let i = 0; i < 8; i++) {
    mainView.append(h.makeEl('span'));
    subPane.append(h.makeEl('span'));
  }
  assert.equal(mainScans, 0);
  assert.equal(subScans, 0);
  await Promise.resolve();
  assert.equal(mainScans, 2, 'main view scanned once (thinking + mcp)');
  assert.equal(subScans, 2, 'subagent pane scanned once (thinking + mcp)');
  assert.equal(styleCalls, 0, 'zero getComputedStyle calls for settled nodes across all panes');

  subPane.append(h.makeEl('span'));
  h.context.__agyPowertools.dispose();
  await Promise.resolve();
  assert.equal(mainScans, 2);
  assert.equal(subScans, 2);
});

test('main-chat streaming updates never scan hidden side panes or trigger getComputedStyle / MCP Fiber walks on them', async () => {
  const h = createHarness({ autoExpandThinking: true, autoCollapseMcpTools: true });
  const mainView = h.makeConversationView();
  mainView.append(h.makeThinkingTrigger({ expanded: true }), h.makeMcpStep({ expanded: false }).step);

  // Hidden subagent side pane with 3 unsettled thinking blocks + 3 unsettled finished MCP cards
  const hiddenWrap = h.makeEl('div', { attrs: { style: 'display: none' } });
  const subPane = h.makeEl('div', { attrs: { 'data-testid': 'subagent-tab-conversation' } });
  for (let i = 0; i < 3; i++) {
    subPane.append(
      h.makeThinkingTrigger({ expanded: false }),
      h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } }).step
    );
  }
  hiddenWrap.append(subPane);
  h.body.append(hiddenWrap);

  let styleCalls = 0;
  let fiberCalls = 0;
  h.context.getComputedStyle = () => { styleCalls += 1; return {}; };
  const origFiber = h.context.__agyNativeAdapter.fiber;
  h.context.__agyNativeAdapter.fiber = el => { fiberCalls += 1; return origFiber(el); };

  h.boot();
  await new Promise(resolve => setImmediate(resolve));

  // Even initial boot sync incurs zero getComputedStyle / Fiber walks on the display:none side pane
  assert.equal(styleCalls, 0, 'boot sync must not invoke getComputedStyle for display:none side pane');
  assert.equal(fiberCalls, 0, 'boot sync must not walk MCP Fibers for display:none side pane');

  let subQueryCalls = 0;
  const origSubQueryAll = subPane.querySelectorAll.bind(subPane);
  subPane.querySelectorAll = sel => { subQueryCalls += 1; return origSubQueryAll(sel); };

  // 10 separate streaming ticks in mainView -> dirty-view scheduling never touches hidden subPane
  for (let i = 0; i < 10; i++) {
    mainView.append(h.makeEl('span', { textContent: `chunk-${i}` }));
    await Promise.resolve();
  }

  assert.equal(subQueryCalls, 0, 'main-chat streaming must not querySelectorAll inside untouched hidden side pane');
  assert.equal(styleCalls, 0, 'main-chat streaming must incur zero getComputedStyle calls');
  assert.equal(fiberCalls, 0, 'main-chat streaming must incur zero MCP Fiber reads on hidden side pane');

  // Even a full sync() pass skips inline-hidden side panes before querySelectorAll / getComputedStyle / Fiber walks
  await h.env.change({ autoExpandThinking: true });
  assert.equal(styleCalls, 0, 'full sync must still incur zero getComputedStyle on display:none side pane');
  assert.equal(fiberCalls, 0, 'full sync must still incur zero Fiber walks on display:none side pane');

  h.context.__agyPowertools.dispose();
});

test('streaming updates inside hidden side panes (display:none and hidden) skip getComputedStyle and MCP Fiber walks, then settle once shown', async () => {
  const h = createHarness({ autoExpandThinking: true, autoCollapseMcpTools: true }, { captureTimers: true });
  h.makeConversationView();

  const hiddenStyleWrap = h.makeEl('div', { attrs: { style: 'display: none' } });
  const subPane = h.makeEl('div', { attrs: { 'data-testid': 'subagent-tab-conversation' } });
  const subThinking = h.makeThinkingTrigger({ expanded: false });
  const subMcp = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  subPane.append(subThinking, subMcp.step);
  hiddenStyleWrap.append(subPane);

  const hiddenAttrWrap = h.makeEl('div', { attrs: { hidden: '' } });
  const sidePane = h.makeEl('div', { attrs: { 'data-testid': 'side-question-tab-conversation' } });
  const sideMcp = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  sidePane.append(sideMcp.step);
  hiddenAttrWrap.append(sidePane);

  const tabBtn = h.makeEl('button', {
    attrs: { role: 'tab' },
    onClick: () => {
      hiddenStyleWrap.removeAttribute('style');
      hiddenAttrWrap.removeAttribute('hidden');
    }
  });
  h.body.append(hiddenStyleWrap, hiddenAttrWrap, tabBtn);

  let styleCalls = 0;
  let fiberCalls = 0;
  h.context.getComputedStyle = () => { styleCalls += 1; return {}; };
  const origFiber = h.context.__agyNativeAdapter.fiber;
  h.context.__agyNativeAdapter.fiber = el => { fiberCalls += 1; return origFiber(el); };

  h.boot();
  await Promise.resolve();

  // Stream nodes directly into both hidden side panes (including sidePane with ONLY MCP card, no thinking trigger)
  for (let i = 0; i < 5; i++) {
    subPane.append(h.makeEl('span', { textContent: `sub-${i}` }));
    sidePane.append(h.makeEl('span', { textContent: `side-${i}` }));
    await Promise.resolve();
  }

  assert.equal(styleCalls, 0, 'hidden side panes must short-circuit via Pass 1 with zero getComputedStyle');
  assert.equal(fiberCalls, 0, 'hidden side panes must short-circuit before MCP Fiber walks');
  assert.equal(subThinking.getAttribute('aria-expanded'), 'false');
  assert.equal(subMcp.header.getAttribute('aria-expanded'), 'true');
  assert.equal(sideMcp.header.getAttribute('aria-expanded'), 'true');

  // Switch tabs visible -> thinking expands and both MCP cards collapse immediately
  tabBtn.click();
  await Promise.resolve();
  assert.equal(subThinking.getAttribute('aria-expanded'), 'true');
  assert.equal(subMcp.header.getAttribute('aria-expanded'), 'false');
  assert.equal(sideMcp.header.getAttribute('aria-expanded'), 'false');

  // Also verify computed-style-only hiding (non-inline CSS display:none) short-circuits container before MCP Fiber walks
  const cssHiddenWrap = h.makeEl('div', { className: 'tab-inactive' });
  const cssPane = h.makeEl('div', { attrs: { 'data-testid': 'subagent-tab-conversation' } });
  const cssThinking = h.makeThinkingTrigger({ expanded: false });
  const cssMcp1 = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  const cssMcp2 = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  cssPane.append(cssThinking, cssMcp1.step, cssMcp2.step);
  cssHiddenWrap.append(cssPane);
  h.body.append(cssHiddenWrap);

  let cssHidden = true;
  fiberCalls = 0;
  h.context.getComputedStyle = el => (cssHidden && el === cssHiddenWrap ? { display: 'none' } : {});
  await h.env.change({ autoExpandThinking: true });
  assert.equal(fiberCalls, 0, 'computed display:none container short-circuits before any MCP Fiber walks');
  assert.equal(cssThinking.getAttribute('aria-expanded'), 'false');
  assert.equal(cssMcp1.header.getAttribute('aria-expanded'), 'true');

  cssHidden = false;
  tabBtn.click();
  await Promise.resolve();
  assert.equal(cssThinking.getAttribute('aria-expanded'), 'true');
  assert.equal(cssMcp1.header.getAttribute('aria-expanded'), 'false');
  assert.equal(cssMcp2.header.getAttribute('aria-expanded'), 'false');

  h.context.__agyPowertools.dispose();
});

test('non-tab side-pane entry clicks, [role="tab"] keyboard switching, and multi-container overlay dismissal recovery all rescan reliably', async () => {
  const h = createHarness({ autoExpandThinking: true, autoCollapseMcpTools: true }, { captureTimers: true });
  const mainView = h.makeConversationView();

  // 1. Subagent pane revealed by clicking [data-testid="subagent-node"]
  const subWrap = h.makeEl('div', { attrs: { style: 'display: none' } });
  const subPane = h.makeEl('div', { attrs: { 'data-testid': 'subagent-tab-conversation' } });
  const subThinking = h.makeThinkingTrigger({ expanded: false });
  const subMcp = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  subPane.append(subThinking, subMcp.step);
  subWrap.append(subPane);

  // 2. Side Question pane revealed by clicking [data-testid="side-question-row"]
  const sideWrap = h.makeEl('div', { attrs: { hidden: '' } });
  const sidePane = h.makeEl('div', { attrs: { 'data-testid': 'side-question-tab-conversation' } });
  const sideThinking = h.makeThinkingTrigger({ expanded: false });
  sidePane.append(sideThinking);
  sideWrap.append(sidePane);

  // 3. Second subagent pane revealed by ArrowRight keydown on [role="tab"]
  const kbWrap = h.makeEl('div', { attrs: { style: 'display: none' } });
  const kbPane = h.makeEl('div', { attrs: { 'data-testid': 'subagent-tab-conversation' } });
  const kbThinking = h.makeThinkingTrigger({ expanded: false });
  kbPane.append(kbThinking);
  kbWrap.append(kbPane);

  const subNodeEntry = h.makeEl('div', {
    attrs: { 'data-testid': 'subagent-node' },
    onClick: () => { subWrap.removeAttribute('style'); }
  });
  const sideRowEntry = h.makeEl('div', {
    attrs: { 'data-testid': 'side-question-row' },
    onClick: () => { sideWrap.removeAttribute('hidden'); }
  });
  const tabEl = h.makeEl('button', { attrs: { role: 'tab' } });
  h.body.append(subWrap, sideWrap, kbWrap, subNodeEntry, sideRowEntry, tabEl);

  h.boot();
  await Promise.resolve();

  assert.equal(subThinking.getAttribute('aria-expanded'), 'false');
  assert.equal(subMcp.header.getAttribute('aria-expanded'), 'true');
  assert.equal(sideThinking.getAttribute('aria-expanded'), 'false');
  assert.equal(kbThinking.getAttribute('aria-expanded'), 'false');

  // Click [data-testid="subagent-node"] -> reveals and settles subPane
  subNodeEntry.click();
  await Promise.resolve();
  assert.equal(subThinking.getAttribute('aria-expanded'), 'true', 'subagent-node click triggers rescan');
  assert.equal(subMcp.header.getAttribute('aria-expanded'), 'false', 'subagent-node click collapses finished MCP card');

  // Click [data-testid="side-question-row"] -> reveals and settles sidePane
  sideRowEntry.click();
  await Promise.resolve();
  assert.equal(sideThinking.getAttribute('aria-expanded'), 'true', 'side-question-row click triggers rescan');

  // Non-navigation key on [role="tab"] does not schedule rescan; ArrowRight reveals & settles kbPane
  h.flushTimers(60);
  tabEl.dispatchEvent({ type: 'keydown', isTrusted: true, key: 'Escape' });
  assert.equal(h.pendingTimers(60).length, 0, 'unrelated keydown on tab must not schedule rescan');

  kbWrap.removeAttribute('style');
  tabEl.dispatchEvent({ type: 'keydown', isTrusted: true, key: 'ArrowRight' });
  assert.equal(h.pendingTimers(60).length, 1);
  await Promise.resolve();
  assert.equal(kbThinking.getAttribute('aria-expanded'), 'true', 'ArrowRight on [role="tab"] triggers rescan');

  // Multi-container overlay pause & recovery: mutations across main + side pane while dialog is open both settle on dismissal
  const openDialog = h.makeEl('div', { attrs: { role: 'dialog' } });
  h.body.append(openDialog);
  const delayedMainThinking = h.makeThinkingTrigger({ expanded: false });
  const delayedSubThinking = h.makeThinkingTrigger({ expanded: false });
  const delayedSubMcp = h.makeMcpStep({ expanded: true, fiberProps: { status: 3, loading: false, error: null, requestedInteraction: null } });
  mainView.append(delayedMainThinking);
  subPane.append(delayedSubThinking, delayedSubMcp.step);
  await Promise.resolve();

  assert.equal(delayedMainThinking.getAttribute('aria-expanded'), 'false', 'dialog pauses main view');
  assert.equal(delayedSubThinking.getAttribute('aria-expanded'), 'false', 'dialog pauses side pane thinking');
  assert.equal(delayedSubMcp.header.getAttribute('aria-expanded'), 'true', 'dialog pauses side pane MCP');

  openDialog.remove();
  assert.equal(delayedMainThinking.getAttribute('aria-expanded'), 'true', 'dialog dismissal resumes main view');
  assert.equal(delayedSubThinking.getAttribute('aria-expanded'), 'true', 'dialog dismissal resumes side pane thinking');
  assert.equal(delayedSubMcp.header.getAttribute('aria-expanded'), 'false', 'dialog dismissal resumes side pane MCP');

  h.context.__agyPowertools.dispose();
  assert.equal(h.document.documentElement.listenerCount('click', true), 0);
  assert.equal(h.document.documentElement.listenerCount('keydown', true), 0);
});
