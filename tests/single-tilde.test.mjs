import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { resolveCurrentAccount } from '../lib/account-helpers.mjs';
import { findComposerPasteTarget } from '../lib/native-composer-drop.mjs';

const source = readFileSync(new URL('../lib/native-ui.js', import.meta.url), 'utf8');

class FakeElement {
  constructor(tagName, attrs = {}, textContent = '') {
    this.nodeType = 1;
    this.tagName = String(tagName || 'DIV').toUpperCase();
    this.attrs = new Map(Object.entries(attrs).map(([k, v]) => [k, String(v)]));
    this.children = [];
    this.parentElement = null;
    this.isConnected = false;
    this.dataset = {};
    this._textContent = textContent;
    this.style = { setProperty() {}, removeProperty() {} };
  }
  get textContent() {
    if (this.children.length === 0) return this._textContent;
    return this.children.map(c => c.textContent).join('');
  }
  set textContent(v) {
    this._textContent = String(v ?? '');
  }
  append(...nodes) {
    for (const child of nodes) {
      if (!child) continue;
      child.parentElement = this;
      this._setConnected(child, this.isConnected);
      this.children.push(child);
    }
  }
  _setConnected(node, connected) {
    node.isConnected = connected;
    for (const c of node.children || []) this._setConnected(c, connected);
  }
  remove() {
    if (this.parentElement) {
      const idx = this.parentElement.children.indexOf(this);
      if (idx !== -1) this.parentElement.children.splice(idx, 1);
      this.parentElement = null;
    }
    this._setConnected(this, false);
  }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  hasAttribute(name) { return this.attrs.has(name); }
  removeAttribute(name) { this.attrs.delete(name); }
  toggleAttribute(name, force) {
    const next = force === undefined ? !this.attrs.has(name) : Boolean(force);
    if (next) this.attrs.set(name, '');
    else this.attrs.delete(name);
    return next;
  }
  addEventListener() {}
  matches(selector) {
    return selector.split(',').map(s => s.trim()).some(part => this._matchesSingle(part));
  }
  _matchesSingle(part) {
    if (!part) return false;
    if (part === '[data-markdown-root]') return this.hasAttribute('data-markdown-root');
    if (part === '[data-agy-single-tilde]') return this.hasAttribute('data-agy-single-tilde');
    if (part === 'del') return this.tagName === 'DEL';
    if (part === 'code') return this.tagName === 'CODE';
    if (part === 'pre') return this.tagName === 'PRE';
    if (part.startsWith('[') && part.endsWith(']')) {
      const inner = part.slice(1, -1);
      const eq = inner.indexOf('=');
      if (eq === -1) return this.hasAttribute(inner);
      const k = inner.slice(0, eq);
      const v = inner.slice(eq + 1).replace(/^"|"$/g, '');
      return this.getAttribute(k) === v;
    }
    return this.tagName.toLowerCase() === part.toLowerCase();
  }
  closest(selector) {
    let cur = this;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
  _walk(out) {
    for (const child of this.children) {
      out.push(child);
      child._walk(out);
    }
  }
  querySelectorAll(selector) {
    const all = [];
    this._walk(all);
    if (selector === '[data-markdown-root] del') {
      return all.filter(el => el.tagName === 'DEL' && Boolean(el.closest('[data-markdown-root]')));
    }
    return all.filter(el => el.matches(selector));
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

function createHarness() {
  const head = new FakeElement('head');
  const body = new FakeElement('body');
  const docEl = new FakeElement('html');
  head.isConnected = true;
  body.isConnected = true;
  docEl.isConnected = true;

  const timers = new Map();
  let nextTimerId = 1;
  const observers = [];

  const document = {
    readyState: 'complete',
    visibilityState: 'visible',
    head,
    body,
    documentElement: docEl,
    createElement(tag) { return new FakeElement(tag); },
    addEventListener() {},
    removeEventListener() {},
    querySelectorAll(sel) { return body.querySelectorAll(sel); },
    querySelector(sel) { return body.querySelector(sel); }
  };

  class FakeMutationObserver {
    constructor(cb) {
      this.cb = cb;
      this.disconnected = false;
      observers.push(this);
    }
    observe() {}
    disconnect() { this.disconnected = true; }
    emit(records) { if (!this.disconnected) this.cb(records); }
  }

  const context = vm.createContext({
    document,
    location: { pathname: '/c/conv-1', search: '' },
    AbortController,
    findComposerPasteTarget,
    React: { createElement() { return {}; } },
    ReactDOM: { createRoot() { return { render() {}, unmount() {} }; } },
    HC() {},
    __agyNativeAdapter: { wrap() {} },
    __agyAccounts: { resolveCurrentAccount },
    MutationObserver: FakeMutationObserver,
    setInterval: () => 1,
    clearInterval() {},
    setTimeout(fn) {
      const id = nextTimerId++;
      timers.set(id, fn);
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    }
  });

  function flushTimers() {
    const entries = [...timers.entries()];
    timers.clear();
    for (const [, fn] of entries) fn();
  }

  function addMarkdownRoot(markdown, delSpecs) {
    const root = new FakeElement('div', { 'data-markdown-root': '' });
    root.__reactFiber$test = { return: { memoizedProps: { markdown } } };
    const dels = [];
    for (const spec of delSpecs) {
      const text = typeof spec === 'string' ? spec : spec.text;
      const inCode = typeof spec === 'object' && spec.inCode;
      const del = new FakeElement('del', {}, text);
      if (inCode) {
        const code = new FakeElement('code');
        code.append(del);
        root.append(code);
      } else {
        const p = new FakeElement('p');
        p.append(del);
        root.append(p);
      }
      dels.push(del);
    }
    body.append(root);
    return { root, dels };
  }

  return { context, document, head, body, observers, flushTimers, addMarkdownRoot };
}

test('single-tilde strikethrough CSS rule is injected and restores literal tildes on Chinese ranges while keeping double-tilde and HTML del', t => {
  const h = createHarness();
  const { dels } = h.addMarkdownRoot(
    '大概 10~20 秒，或 30~40 秒；这是 ~~真正删除~~ 和 <del>显式删除</del>。',
    ['20 秒，或 30', '真正删除', '显式删除']
  );

  vm.runInContext(source, h.context);
  t.after(() => h.context.__agyPowertools?.dispose());

  const styleText = h.head.children.map(n => n.textContent).join('\n');
  assert.match(styleText, /del\[data-agy-single-tilde="1"\]\{text-decoration:none!important\}/);
  assert.match(styleText, /del\[data-agy-single-tilde="1"\]::before,\[data-markdown-root\] del\[data-agy-single-tilde="1"\]::after\{content:"~"\}/);

  assert.equal(dels[0].getAttribute('data-agy-single-tilde'), '1');
  assert.equal(dels[1].getAttribute('data-agy-single-tilde'), null);
  assert.equal(dels[2].getAttribute('data-agy-single-tilde'), null);
});

test('mixed duplicate text, inline formatting, code blocks, inline math, URLs, and code-wrapped del are classified accurately', t => {
  const h = createHarness();
  const markdown = [
    '```txt',
    '10~20 inside fenced backticks',
    '```',
    '~~~txt',
    '10~20 inside fenced tildes',
    '~~~',
    '内联代码 `a~b`、公式 $f(x)~dx$、块公式 $$y~z$$、链接 [主页](https://example.com/~alice) 和 <https://example.com/~bob> 都不影响：',
    '先来 ~~same~~ 再来 ~same~，然后 10~20 **秒** 或 30~40 秒，还有 中文~~（括号）~~中文。'
  ].join('\n');
  const { dels } = h.addMarkdownRoot(markdown, [
    'same',
    'same',
    '20 秒 或 30',
    '（括号）',
    { text: 'inside-code', inCode: true }
  ]);

  vm.runInContext(source, h.context);
  t.after(() => h.context.__agyPowertools?.dispose());

  assert.equal(dels[0].getAttribute('data-agy-single-tilde'), null);
  assert.equal(dels[1].getAttribute('data-agy-single-tilde'), '1');
  assert.equal(dels[2].getAttribute('data-agy-single-tilde'), '1');
  assert.equal(dels[3].getAttribute('data-agy-single-tilde'), null);
  assert.equal(dels[4].getAttribute('data-agy-single-tilde'), null);
});

test('block boundaries (list items, headings, GFM pipe tables) reset tilde pairing so lone tildes in earlier blocks do not break later ranges', t => {
  const h = createHarness();
  const markdown = [
    '# 延迟 10~20ms',
    '- 第一项 10~20ms',
    '- 第二项 30~40ms，或 50~60ms',
    '',
    '| 指标 | 范围 |',
    '| --- | --- |',
    '| P50 | 10~20ms |',
    '| P99 | 30~40ms，或 50~60ms |'
  ].join('\n');
  const { dels } = h.addMarkdownRoot(markdown, [
    '40ms，或 50',
    '40ms，或 50'
  ]);

  vm.runInContext(source, h.context);
  t.after(() => h.context.__agyPowertools?.dispose());

  assert.equal(dels[0].getAttribute('data-agy-single-tilde'), '1');
  assert.equal(dels[1].getAttribute('data-agy-single-tilde'), '1');
});

test('MutationObserver handles streaming additions, single-to-double upgrades, mixed batches, disable toggle, and dispose cleanly', async t => {
  const h = createHarness();
  vm.runInContext(source, h.context);
  t.after(() => h.context.__agyPowertools?.dispose());

  const root = new FakeElement('div', { 'data-markdown-root': '' });
  const fiber = { memoizedProps: { markdown: '大概 10~20 秒，或 30~40 秒' } };
  root.__reactFiber$stream = { return: fiber };
  const p = new FakeElement('p');
  const del = new FakeElement('del', {}, '20 秒，或 30');
  p.append(del);
  root.append(p);
  h.body.append(root);

  // Batch starts with an unrelated non-ignored mutation followed by the markdown root addition
  const unrelated = new FakeElement('div');
  h.body.append(unrelated);
  const observer = h.observers.find(o => !o.disconnected);
  observer.emit([
    { type: 'childList', target: h.body, addedNodes: [unrelated], removedNodes: [] },
    { type: 'childList', target: h.body, addedNodes: [root], removedNodes: [] }
  ]);
  h.flushTimers();
  assert.equal(del.getAttribute('data-agy-single-tilde'), '1');

  // Stream finishes upgrading the same <del> element into a real ~~...~~ strikethrough
  fiber.memoizedProps = { markdown: '大概 ~~20 秒，或 30~~' };
  const tailSpan = new FakeElement('span', {}, '');
  p.append(tailSpan);
  observer.emit([
    { type: 'childList', target: p, addedNodes: [tailSpan], removedNodes: [] }
  ]);
  h.flushTimers();
  assert.equal(del.getAttribute('data-agy-single-tilde'), null);

  // Switch back to single tilde, then verify disable + re-enable + dispose
  fiber.memoizedProps = { markdown: '10~20~30' };
  del.textContent = '20';
  observer.emit([{ type: 'childList', target: p, addedNodes: [], removedNodes: [] }]);
  h.flushTimers();
  assert.equal(del.getAttribute('data-agy-single-tilde'), '1');

  await h.context.__agyPowertools.syncSettings({ enabled: false });
  assert.equal(del.getAttribute('data-agy-single-tilde'), null);

  await h.context.__agyPowertools.syncSettings({ enabled: true });
  assert.equal(del.getAttribute('data-agy-single-tilde'), '1');

  h.context.__agyPowertools.dispose();
  assert.equal(del.getAttribute('data-agy-single-tilde'), null);
});
