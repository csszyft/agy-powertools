import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { getLocalePack } from '../lib/locales/index.mjs';
import { toZhTw } from '../lib/zh-tw.mjs';

const source = readFileSync(new URL('../lib/native-ui.js', import.meta.url), 'utf8');

function page(ready = false) {
  const callbacks = new Map();
  const nodes = [];
  const node = () => ({
    dataset: {}, isConnected: false,
    append(child) { child.isConnected = true; },
    setAttribute() {}, addEventListener() {}, remove() { this.isConnected = false; }
  });
  const attrs = new Set();
  const document = {
    readyState: ready ? 'complete' : 'loading',
    head: ready ? node() : null, body: ready ? node() : null,
    documentElement: { toggleAttribute(name, force) { if (force === undefined ? !attrs.has(name) : force) attrs.add(name); else attrs.delete(name); }, removeAttribute(name) { attrs.delete(name); }, hasAttribute(name) { return attrs.has(name); } },
    createElement() { const element = node(); nodes.push(element); return element; },
    addEventListener(event, callback) { if (!callbacks.has(event)) callbacks.set(event, []); callbacks.get(event).push(callback); },
    querySelectorAll() { return []; },
    querySelector() { return null; }
  };
  const context = vm.createContext({
    document, location: { pathname: '/' }, AbortController,
    React: { createElement() { return {}; } }, ReactDOM: { createRoot() { throw new Error('No DOM roots expected'); } }, HC() {},
    __agyNativeAdapter: { wrap() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {}
  });
  return { context, document, nodes, callbacks, node };
}

test('new-document injection waits for head and body and initializes exactly once', () => {
  const p = page();
  vm.runInContext(source, p.context);
  vm.runInContext(source, p.context);
  assert.equal(p.nodes.length, 0);
  assert.equal(p.context.__agyPowertools, undefined);
  assert.equal(p.callbacks.get('DOMContentLoaded').length, 1);
  p.document.head = p.node(); p.document.body = p.node();
  p.callbacks.get('DOMContentLoaded')[0]();
  assert.equal(p.context.__agyPowertools.status.healthy, true);
  assert.equal(p.context.__agyPowertoolsPending, undefined);
  assert.equal(p.nodes.length, 1);
  vm.runInContext(source, p.context);
  assert.equal(p.nodes.length, 1);
});

test('already-loaded injection initializes without waiting and disposes cleanly', () => {
  const p = page(true);
  vm.runInContext(source, p.context);
  assert.equal(p.callbacks.has('DOMContentLoaded'), false);
  assert.equal(p.context.__agyPowertools.status.healthy, true);
  assert.equal(p.document.documentElement.hasAttribute('data-agy-keep-outline'), true);
  p.context.__agyPowertools.dispose();
  assert.equal(p.context.__agyPowertools, undefined);
  assert.equal(p.document.documentElement.hasAttribute('data-agy-keep-outline'), false);
  assert.ok(p.nodes.every(n => !n.isConnected));
});

test('pure /compact metadata stays right-aligned under the matching user step through response redraws and cleanup', async t => {
  const p = page(true);
  p.context.location.pathname = '/c/compact';
  const nativeUiChild = () => ({
    isConnected: true, closest: () => null, querySelector: () => null, querySelectorAll: () => [],
    get nextSibling() { return this.parentElement?.children[this.parentElement.children.indexOf(this) + 1] ?? null; }
  });
  const list = () => ({
    ...nativeUiChild(), children: [],
    insertBefore(child, before) {
      if (child === before) return;
      child.remove?.();
      const index = before ? this.children.indexOf(before) : this.children.length;
      assert.ok(index >= 0);
      this.children.splice(index, 0, child);
      child.parentElement = this;
      child.isConnected = true;
    }
  });
  const create = p.document.createElement;
  p.document.createElement = tag => {
    const node = create(tag);
    node.remove = function () {
      if (this.parentElement) this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1);
      this.parentElement = null;
      this.isConnected = false;
    };
    return node;
  };
  const row = list();
  const nativeButton = nativeUiChild();
  row.insertBefore(nativeButton, null);
  const makeUser = (index, cascadeId = 'compact') => Object.assign(nativeUiChild(), { index, cascadeId });
  const nativeTurn = (index, actionRow = null) => {
    const container = list(), user = makeUser(index), response = nativeUiChild();
    response.index = index;
    response.querySelector = sel => sel === '[aria-label="Bad response"]' && actionRow ? nativeButton : null;
    container.insertBefore(user, null);
    container.insertBefore(response, null);
    return { container, user, response };
  };
  const compact = nativeTurn(5, row);
  const next = nativeTurn(9);
  const otherChat = nativeTurn(5);
  otherChat.user.cascadeId = 'other';
  let users = [otherChat.user, compact.user], responses = [compact.response];
  p.document.querySelectorAll = sel => sel === '[data-testid="user-input-step"]' ? users : sel === '[data-testid="agent-response"]' ? responses : [];
  p.context.HU = m => m?.index;
  const adapter = p.context.__agyNativeAdapter;
  adapter.fiber = node => ({ memoizedProps: { container: { steps: [{ step: { case: 'userInput' }, metadata: { index: node.index } }] } } });
  adapter.userMessage = node => ({ cascadeId: node.cascadeId, metadata: { index: node.index } });
  adapter.wrap = el => el;
  adapter.installPage = () => true;
  p.context.React.createElement = (type, props, ...children) => ({ type, props: props || {}, children });
  p.context.ReactDOM.createRoot = node => ({
    render(tree) { if (node.dataset.agyPowertoolsRoot.endsWith('turn-meta')) node.tree = tree.type(tree.props); },
    unmount() { delete node.tree; }
  });
  let redraw, env;
  p.context.MutationObserver = class { constructor(callback) { redraw = callback; } observe() {} disconnect() {} };
  p.context.setTimeout = setTimeout;
  p.context.clearTimeout = clearTimeout;
  p.context.__agyPanels = value => { env = value; return { dispose() {} }; };
  let settings = { enabled: true, turnMeta: true, contextRing: false, timing: false, messageEdit: false, responseBranch: false, language: 'en' };
  const compactTurn = {
    turnNumber: 1, stepIndexStart: 5, stepIndexEnd: 8, status: 'complete', isCompactionTurn: true, compactionCount: 2,
    shortModel: 'Hydrogen', modelName: 'Gemini 4 Hydrogen (High)', newInputTokens: 2000, cacheReadTokens: 8000,
    totalInputTokens: 10000, outputTokens: 300, thinkingTokens: 10, cacheHitPercent: 80, durationMs: 2500, costUsd: 0.0035
  };
  let turns = [{ turnNumber: 1, stepIndexStart: 5, stepIndexEnd: 8, status: 'complete', modelName: 'Gemini 4 Neon', shortModel: 'Neon' }];
  p.context.__agyInitialSettings = settings;
  p.context.__agyPowertoolsHost = raw => {
    const req = JSON.parse(raw);
    if (req.method === 'settings.set') settings = { ...settings, ...req.settings };
    const reply = req.method.startsWith('settings.') ? settings : req.method === 'state' ? {
      conversationId: req.conversationId, turns: req.conversationId === 'compact' ? turns : [], settings
    } : {};
    queueMicrotask(() => p.context.__agyPowertoolsReceive(req.id, reply));
  };
  vm.runInContext(source, p.context);
  t.after(() => p.context.__agyPowertools?.dispose());
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const mutate = async () => {
    redraw([{ target: compact.container }]);
    await new Promise(resolve => setTimeout(resolve, 110));
  };
  const mounts = () => p.nodes.filter(n => n.isConnected && n.dataset.agyPowertoolsRoot === 'compact-turn-meta');
  await tick();
  const [oldFooter] = p.nodes.filter(n => n.isConnected && n.dataset.agyPowertoolsRoot === 'turn-meta');
  assert.match(oldFooter.tree.props['data-pt-tip'], /Neon/);
  assert.deepEqual(row.children, [nativeButton, oldFooter]);
  assert.deepEqual(mounts(), []);

  const responseIndex = compact.response.index;
  delete compact.response.index;
  turns = [compactTurn];
  await env.refreshState();
  const [initial] = mounts();
  assert.equal(oldFooter.isConnected, false);
  assert.equal(oldFooter.tree, undefined);
  assert.deepEqual(compact.container.children, [compact.user, initial, compact.response]);
  assert.deepEqual(row.children, [nativeButton]);
  assert.deepEqual(mounts(), [initial]);
  compact.response.index = responseIndex;
  await mutate();
  assert.deepEqual(mounts(), [initial]);
  assert.equal(p.nodes.some(n => n.isConnected && n.dataset.agyPowertoolsRoot === 'turn-meta'), false);
  const css = p.nodes.find(n => n.dataset.agyDensityStyle === '').textContent;
  assert.match(css, /\[data-agy-powertools-root="compact-turn-meta"\]\{[^}]*justify-content:flex-end[^}]*text-align:right/);
  assert.match(initial.tree.props.className, /justify-end/);
  const text = tree => typeof tree === 'string' ? tree : (tree?.children || []).map(text).filter(Boolean).join(' ');
  assert.match(text(initial.tree), /Compact Hydrogen Cache 80% In 10\.0k \/ Out 300 \$0\.0035/);
  assert.doesNotMatch(text(initial.tree), /\u00b7/);
  const tooltip = initial.tree.props['data-pt-tip'];
  assert.match(tooltip, /Context compaction\nModel: Gemini 4 Hydrogen \(High\)/);
  assert.match(tooltip, /Total input: 10\.0k \(New 2\.0k \/ Cached 8\.0k\)/);
  assert.match(tooltip, /Compaction duration: 3s/);

  const empty = { ...nativeUiChild(), index: 5 };
  compact.container.children.pop();
  compact.container.insertBefore(empty, null);
  users = [next.user, compact.user];
  responses = [next.response, empty];
  turns = [...turns, { turnNumber: 2, stepIndexStart: 9, stepIndexEnd: 10, status: 'complete' }];
  await env.refreshState();
  assert.equal(env.state().turns.length, 2);
  await mutate();
  assert.deepEqual(mounts(), [initial]);
  assert.deepEqual(compact.container.children, [compact.user, initial, empty]);
  assert.deepEqual(next.container.children, [next.user, next.response]);

  const rebuilt = nativeTurn(5);
  users = [rebuilt.user, next.user];
  responses = [next.response, rebuilt.response];
  await mutate();
  const [replacement] = mounts();
  assert.notEqual(replacement, initial);
  assert.equal(initial.isConnected, false);
  assert.deepEqual(rebuilt.container.children, [rebuilt.user, replacement, rebuilt.response]);
  assert.equal(replacement.tree.props['data-pt-tip'], tooltip);

  await env.change({ turnMeta: false });
  assert.deepEqual(mounts(), []);
  await env.change({ turnMeta: true });
  assert.equal(mounts().length, 1);
  await env.change({ enabled: false });
  assert.deepEqual(mounts(), []);
  await env.change({ enabled: true });
  assert.equal(mounts().length, 1);
  p.context.location.pathname = '/c/other';
  await mutate();
  assert.deepEqual(mounts(), []);
  assert.deepEqual(rebuilt.container.children, [rebuilt.user, rebuilt.response]);
  p.context.location.pathname = '/c/compact';
  await mutate();
  assert.equal(mounts().length, 1);
  p.context.__agyPowertools.dispose();
  assert.deepEqual(mounts(), []);
});

test('overview mounts OverviewExternalWorkers between progress and overviewQuota only when externalSubagents is enabled', async () => {
  const p = page(true);
  p.context.location.pathname = '/c/conv-ov-ext';
  let insertCount = 0;
  let env = null;
  let floating = true;
  const makeNode = (className = '') => {
    const attrs = new Map(), css = new Map();
    return {
      isConnected: true, className, dataset: {}, children: [],
      contains(node) { return this === node || this.children.some(child => child.contains?.(node)); },
      setAttribute: (key, value) => attrs.set(key, value),
      hasAttribute: key => attrs.has(key),
      removeAttribute: key => attrs.delete(key),
      style: { setProperty: (k, v) => css.set(k, v), getPropertyValue: k => css.get(k), removeProperty: k => css.delete(k) },
      insertBefore(node, before) {
        insertCount++;
        if (node.parentElement) node.remove();
        assert.ok(!before || this.children.includes(before), 'reference node must share the parent');
        this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, node);
        node.parentElement = this;
        node.isConnected = true;
        const sync = () => this.children.forEach((child, i) => { child.nextSibling = this.children[i + 1] || null; });
        node.remove = () => {
          this.children.splice(this.children.indexOf(node), 1);
          node.isConnected = false;
          node.parentElement = null;
          sync();
        };
        sync();
      }
    };
  };
  const overview = makeNode('flex flex-col');
  const toolbar = makeNode(), trigger = makeNode(), row = makeNode(), sash = makeNode();
  let nativeRows = [row];
  const triggerWrap = makeNode();
  const body = makeNode('overflow-y-auto');
  const intermediate = makeNode('flex flex-col');
  overview.insertBefore(toolbar, null);
  toolbar.insertBefore(trigger, null);
  overview.insertBefore(sash, null);
  overview.insertBefore(row, null);
  overview.querySelector = sel => sel === '[data-testid="overview-panel-customize-trigger"]' ? trigger : null;
  overview.querySelectorAll = sel => sel.includes('overview-panel-row-') ? nativeRows : [];
  overview.getBoundingClientRect = () => ({ top: 93 });
  overview.closest = sel => floating && sel.includes('overview-panel-host-overlay') ? overview : null;
  let observerCb = null;
  let scheduled = null;
  p.context.MutationObserver = class {
    constructor(cb) { observerCb = cb; }
    observe() {}
    disconnect() {}
  };
  p.context.setTimeout = cb => { scheduled = cb; return 1; };
  p.context.ReactDOM = { createRoot() { return { render() {}, unmount() {} }; } };
  p.context.__agyNativeAdapter.installPage = () => true;
  p.context.__agyPanels = value => {
    env = value;
    return { Page: () => null, Sidebar: () => null, Progress: () => null, OverviewQuota: () => null, OverviewExternalWorkers: () => null, dispose() {} };
  };
  let currentSettings = { enabled: true, progress: true, overviewQuota: true, externalSubagents: true };
  p.context.__agyPowertoolsHost = raw => {
    const req = JSON.parse(raw);
    if (req.method === 'settings.get') {
      queueMicrotask(() => p.context.__agyPowertoolsReceive(req.id, currentSettings));
      return;
    }
    if (req.method === 'settings.set') {
      currentSettings = { ...currentSettings, ...req.settings };
      queueMicrotask(() => p.context.__agyPowertoolsReceive(req.id, currentSettings));
      return;
    }
    if (req.method === 'state') {
      queueMicrotask(() => p.context.__agyPowertoolsReceive(req.id, { conversationId: 'conv-ov-ext', turns: [], requests: [], progress: { status: 'complete', tasks: [] } }));
      return;
    }
    queueMicrotask(() => p.context.__agyPowertoolsReceive(req.id, {}));
  };
  p.document.querySelector = sel => sel === '[data-testid="overview-panel"]' ? overview : null;
  p.context.__agyInitialSettings = currentSettings;
  vm.runInContext(source, p.context);
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  const kinds = node => node.children.map(c => c.dataset.agyPowertoolsRoot).filter(Boolean);
  const all = ['progress', 'overview-external-workers', 'overview-quota'];
  assert.deepEqual(kinds(overview), all);
  const pin = toolbar.children[0];
  assert.deepEqual(toolbar.children, [pin, trigger]);
  assert.deepEqual(kinds(toolbar), ['overview-pin']);
  assert.ok(overview.hasAttribute('data-agy-ov-scroll'));
  assert.ok(toolbar.hasAttribute('data-agy-ov-toolbar'));
  assert.equal(sash.hasAttribute('data-agy-ov-toolbar'), false);
  assert.ok(overview.hasAttribute('data-agy-ov-floating'));
  assert.equal(overview.style.getPropertyValue('--pt-ov-top'), '93px');
  const css = p.nodes.find(el => el.dataset?.agyDensityStyle === '')?.textContent || '';
  assert.match(css, /data-agy-ov-scroll[^}]*flex:1 1 auto;min-height:0[^;]*;overflow-y:auto[^;]*;overscroll-behavior:contain/);
  assert.match(css, /max-block-size:calc\(100vh - var\(--pt-ov-top,72px\) - 16px\)/);
  floating = false;
  overview.insertBefore(intermediate, null);
  intermediate.insertBefore(body, null);
  body.insertBefore(row, null);
  body.scrollHeight = body.clientHeight = 120;
  const remount = () => {
    observerCb?.([{ target: { closest: () => null } }]);
    scheduled?.();
  };
  toolbar.insertBefore(triggerWrap, null);
  triggerWrap.insertBefore(trigger, null);
  remount();
  assert.ok(toolbar.hasAttribute('data-agy-ov-toolbar') === false, 'separate scroll body leaves toolbar outside scroll');
  assert.deepEqual(kinds(triggerWrap), ['overview-pin']);
  row.remove();
  nativeRows = [];
  remount();
  assert.deepEqual(kinds(body), all, 'empty native body remains the scroll host');
  assert.ok(body.hasAttribute('data-agy-ov-native-scroll'));
  body.remove();
  remount();
  assert.ok(toolbar.hasAttribute('data-agy-ov-toolbar'), 'outer toolbar is sticky despite nested trigger');
  assert.equal(triggerWrap.hasAttribute('data-agy-ov-toolbar'), false);
  assert.deepEqual(kinds(triggerWrap), ['overview-pin']);
  intermediate.insertBefore(body, null);
  body.insertBefore(row, body.children[0]);
  nativeRows = [row];
  remount();
  assert.deepEqual(kinds(body), all);
  assert.equal(body.children[0], row);
  assert.deepEqual(kinds(overview), []);
  assert.deepEqual(toolbar.children, [triggerWrap]);
  assert.equal(overview.hasAttribute('data-agy-ov-floating'), false);
  assert.equal(overview.hasAttribute('data-agy-ov-scroll'), false);
  assert.ok(intermediate.hasAttribute('data-agy-ov-flex'));
  assert.ok(body.hasAttribute('data-agy-ov-native-scroll'));
  const stableCount = insertCount;
  for (let i = 0; i < 4; i++) remount();
  assert.equal(insertCount, stableCount, 'Repeated mount cycles must cause zero insertBefore ping-pong');
  await env.change({ externalSubagents: false });
  assert.deepEqual(kinds(body), ['progress', 'overview-quota']);
  await env.change({ externalSubagents: true });
  assert.deepEqual(kinds(body), all);
  p.context.__agyPowertools.dispose();
  assert.deepEqual(body.children, [row]);
  assert.deepEqual(toolbar.children, [triggerWrap]);
  assert.deepEqual(triggerWrap.children, [trigger]);
  assert.equal(body.hasAttribute('data-agy-ov-native-scroll'), false);
});
