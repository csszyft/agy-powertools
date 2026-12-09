import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const promptsUiSrc = readFileSync(new URL('../lib/native-prompts.js', import.meta.url), 'utf8');

function collectTree(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) collectTree(item, out);
    return out;
  }
  out.push(node);
  if (node.children) collectTree(node.children, out);
  if (node.props?.children) collectTree(node.props.children, out);
  return out;
}

function createFakeReact() {
  let states = [];
  let refs = [];
  let stateIdx = 0;
  let refIdx = 0;
  let rerender = null;
  let mountedNode = null;
  let lastEffectCleanups = [];

  const React = {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) {
      const flat = children.flat(Infinity).filter(v => v !== null && v !== undefined && v !== false && v !== true);
      return { type, props: props || {}, children: flat };
    },
    useState(init) {
      const i = stateIdx++;
      if (!(i in states)) states[i] = typeof init === 'function' ? init() : init;
      const set = next => {
        states[i] = typeof next === 'function' ? next(states[i]) : next;
        rerender?.();
      };
      return [states[i], set];
    },
    useRef(init) {
      const i = refIdx++;
      if (!(i in refs)) refs[i] = { current: init };
      return refs[i];
    },
    useSyncExternalStore(_sub, getSnap) {
      return getSnap();
    },
    useEffect(fn) {
      const cleanup = fn();
      if (typeof cleanup === 'function') lastEffectCleanups.push(cleanup);
    }
  };

  function renderVNode(vnode) {
    if (!vnode || typeof vnode !== 'object') return vnode;
    if (Array.isArray(vnode)) return vnode.map(renderVNode);
    if (typeof vnode.type === 'function') {
      return renderVNode(vnode.type(vnode.props || {}));
    }
    return {
      ...vnode,
      children: (vnode.children || []).map(renderVNode)
    };
  }

  const ReactDOM = {
    createRoot() {
      let currentEl = null;
      const renderNow = () => {
        stateIdx = 0;
        refIdx = 0;
        for (const c of lastEffectCleanups) { try { c(); } catch {} }
        lastEffectCleanups = [];
        mountedNode = currentEl ? renderVNode(currentEl) : null;
      };
      rerender = renderNow;
      return {
        render(el) {
          currentEl = el;
          states = [];
          refs = [];
          renderNow();
        },
        unmount() {
          for (const c of lastEffectCleanups) { try { c(); } catch {} }
          lastEffectCleanups = [];
          currentEl = null;
          mountedNode = null;
          rerender = null;
        }
      };
    }
  };

  return {
    React,
    ReactDOM,
    getTree: () => mountedNode,
    findTestId: id => collectTree(mountedNode).find(n => n?.props?.['data-testid'] === id),
    findAllTestId: id => collectTree(mountedNode).filter(n => n?.props?.['data-testid'] === id)
  };
}

test('native-prompts.js static hygiene: zero forbidden middle dots, zero innerHTML, zero hardcoded local paths', () => {
  assert.doesNotMatch(promptsUiSrc, /[·•‧・]/);
  assert.doesNotMatch(promptsUiSrc, /\.innerHTML\b/);
  assert.doesNotMatch(promptsUiSrc, /1Sync|Users\/YOU|Users\\YOU/i);
});

test('Add Context + menu injects Insert Prompt once, opens dual-pane popover, and inserts into composer on click', async t => {
  const dom = new JSDOM(`<!doctype html><html><head></head><body>
    <div class="surface-composer-card">
      <div contenteditable="true">Hello</div>
      <button type="button" aria-label="Add context">+</button>
    </div>
    <div role="menu" id="ctx-menu">
      <div role="group" aria-labelledby="base-ui-hdr">
        <div id="base-ui-hdr" role="presentation">添加上下文</div>
        <div role="menuitem">文件</div>
      </div>
    </div>
  </body></html>`);
  const { window } = dom;
  const { document } = window;
  t.after(() => window.close());

  const fake = createFakeReact();
  const inserted = [];
  const rpcCalls = [];
  const toasts = [];
  const opts = { enabled: true, promptManager: true, language: 'zh-CN' };

  const initialPrompts = [
    { id: 'pm_1', name: '代码审查', group: '开发', content: '请逐行检查这段代码的安全隐患。', updatedAt: 100, lastUsedAt: 200 },
    { id: 'pm_2', name: '中译英', group: '翻译', content: 'Translate into concise natural English.', updatedAt: 150, lastUsedAt: 0 }
  ];

  const ctx = vm.createContext({
    document,
    window,
    MutationObserver: window.MutationObserver,
    AbortController: window.AbortController,
    KeyboardEvent: window.KeyboardEvent,
    setTimeout: fn => { fn(); return 1; },
    clearTimeout() {},
    __agyInitialPrompts: initialPrompts
  });
  vm.runInContext(promptsUiSrc, ctx);

  const mgr = ctx.__agyPromptManager({
    document,
    window,
    React: fake.React,
    ReactDOM: fake.ReactDOM,
    options: () => opts,
    adapter: {
      insertComposerText(text, composerEl) {
        inserted.push({ text, composerEl });
        return true;
      }
    },
    request: async (method, params) => {
      rpcCalls.push({ method, params });
      if (method === 'prompts.list') return { ok: true, prompts: initialPrompts };
      if (method === 'prompts.touch') return { ok: true, prompts: initialPrompts };
      return { ok: true };
    },
    notify: payload => toasts.push(payload)
  });
  t.after(() => mgr.dispose());

  mgr.sync();
  mgr.sync();

  const items = document.querySelectorAll('[data-testid="agy-prompt-menu-item"]');
  assert.equal(items.length, 1);
  assert.equal(items[0].textContent, '插入提示词');

  // Capture composer context via + button click, then click Insert Prompt
  const plusBtn = document.querySelector('button[aria-label="Add context"]');
  plusBtn.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
  items[0].dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  const popover = fake.findTestId('agy-prompt-popover');
  assert.ok(popover, 'floating prompt popover opens from + menu');
  assert.equal(popover.props['data-compact-form'], undefined);

  const rows = fake.findAllTestId('agy-prompt-row');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].props['data-prompt-id'], 'pm_1');

  // Single click inserts into composer and calls prompts.touch
  rows[0].props.onClick();
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].text, '请逐行检查这段代码的安全隐患。');
  assert.equal(inserted[0].composerEl, document.querySelector('[contenteditable="true"]'));
  assert.ok(rpcCalls.some(c => c.method === 'prompts.touch' && c.params?.promptId === 'pm_1'));
  assert.equal(fake.getTree(), null, 'popover closes after inserting');

  // Disabling promptManager removes injected menu item cleanly
  mgr.sync();
  assert.equal(document.querySelectorAll('[data-testid="agy-prompt-menu-item"]').length, 1);
  opts.promptManager = false;
  mgr.sync();
  assert.equal(document.querySelectorAll('[data-testid="agy-prompt-menu-item"]').length, 0);
});

test('right-click selection menu uses Electron showContextMenu when available and opens compact Quick Save form', async t => {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>');
  const { window } = dom;
  const { document } = window;
  t.after(() => window.close());

  let menuItemsShown = null;
  window.electronNative = {
    async showContextMenu(items) {
      menuItemsShown = items;
      return 'agy-save-as-prompt';
    }
  };

  const fake = createFakeReact();
  const createdPayloads = [];
  const ctx = vm.createContext({
    document,
    window,
    MutationObserver: window.MutationObserver,
    AbortController: window.AbortController,
    setTimeout,
    clearTimeout,
    __agyInitialPrompts: []
  });
  vm.runInContext(promptsUiSrc, ctx);

  const mgr = ctx.__agyPromptManager({
    document,
    window,
    React: fake.React,
    ReactDOM: fake.ReactDOM,
    options: () => ({ enabled: true, promptManager: true, language: 'zh-CN' }),
    request: async (method, params) => {
      if (method === 'prompts.create') {
        createdPayloads.push(params);
        return { ok: true, prompt: { id: 'pm_new', ...params }, prompts: [{ id: 'pm_new', ...params }] };
      }
      return { ok: true, prompts: [] };
    },
    notify() {}
  });
  t.after(() => mgr.dispose());

  const handled = mgr.showSelectionMenu({
    x: 200,
    y: 180,
    text: '# 代码审查\n请检查潜在的竞态与内存泄漏。',
    editable: false,
    target: document.body
  });
  assert.equal(handled, true);
  await new Promise(resolve => setTimeout(resolve, 10));

  assert.ok(Array.isArray(menuItemsShown));
  assert.ok(menuItemsShown.some(i => i.id === 'agy-sel-copy'));
  assert.ok(menuItemsShown.some(i => i.id === 'agy-save-as-prompt' && i.label === '保存为 Prompt'));

  const popover = fake.findTestId('agy-prompt-popover');
  assert.ok(popover);
  assert.equal(popover.props['data-compact-form'], 'true');
  assert.equal(fake.findTestId('agy-prompt-name-input').props.value, '代码审查');
  assert.equal(fake.findTestId('agy-prompt-content-input').props.value, '# 代码审查\n请检查潜在的竞态与内存泄漏。');

  // Save directly via Save button
  fake.findTestId('agy-prompt-save-btn').props.onClick();
  await new Promise(resolve => setTimeout(resolve, 10));

  assert.equal(createdPayloads.length, 1);
  assert.equal(createdPayloads[0].name, '代码审查');
  assert.equal(fake.getTree(), null, 'Quick Save popover closes after saving');
});
