import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  COMPOSER_DRAFT_MAX_CHARS,
  COMPOSER_DRAFT_TTL_MS,
  createComposerDraftsStore,
  normalizeDraftScopeKey,
  normalizeDraftText,
  pruneComposerDrafts
} from '../lib/composer-drafts-store.mjs';
import { nativeSource } from '../lib/native-host.mjs';

test('Issue #516: composer-drafts-store persists multiline drafts atomically, enforces TTL/size/count caps, and deletes cleanly', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-drafts-store-'));
  let nowMs = 1_700_000_000_000;
  try {
    assert.equal(normalizeDraftScopeKey('conv:abc-123_XYZ'), 'conv:abc-123_XYZ');
    assert.equal(normalizeDraftScopeKey('path:/'), 'path:/');
    assert.equal(normalizeDraftScopeKey('root'), 'root');
    assert.equal(normalizeDraftScopeKey('../escape'), '');
    assert.equal(normalizeDraftText('line 1\r\nline 2\rline 3'), 'line 1\nline 2\nline 3');
    assert.equal(normalizeDraftText('   \n\t  '), '');

    const store = createComposerDraftsStore(dir, { now: () => nowMs, maxEntries: 3 });
    const s1 = store.set('conv:c1', '第一行\r\n第二行\n  缩进第三行', nowMs);
    assert.equal(s1.ok, true);
    assert.equal(store.list()['conv:c1'].text, '第一行\n第二行\n  缩进第三行');

    // Oversized draft is rejected without corrupting valid drafts
    const tooBig = store.set('conv:big', 'a'.repeat(COMPOSER_DRAFT_MAX_CHARS + 1), nowMs);
    assert.equal(tooBig.ok, false);
    assert.equal(tooBig.code, 'too-large');
    assert.equal(store.list()['conv:c1'].text, '第一行\n第二行\n  缩进第三行');

    // Cap evicts oldest entries by atMs
    store.set('conv:c2', 'draft 2', nowMs + 10);
    store.set('conv:c3', 'draft 3', nowMs + 20);
    store.set('conv:c4', 'draft 4', nowMs + 30);
    const listed = store.list();
    assert.deepEqual(Object.keys(listed).sort(), ['conv:c2', 'conv:c3', 'conv:c4']);

    // Clearing by empty string removes entry
    const cleared = store.set('conv:c3', '   \n  ', nowMs + 40);
    assert.equal(cleared.ok, true);
    assert.equal(cleared.removed, true);
    assert.equal('conv:c3' in store.list(), false);

    // Expired entries (> 7 days) are pruned on load
    nowMs += COMPOSER_DRAFT_TTL_MS + 1000;
    assert.deepEqual(store.list(), {});

    // Corrupted JSON recovers cleanly
    writeFileSync(store.filePath, '{corrupted json', 'utf8');
    assert.deepEqual(store.list(), {});
    assert.equal(store.set('conv:fresh', 'recovered', nowMs).ok, true);
    const onDisk = JSON.parse(readFileSync(store.filePath, 'utf8'));
    assert.equal(onDisk.drafts['conv:fresh'].text, 'recovered');
    assert.deepEqual(pruneComposerDrafts({ bad: { text: 'x', atMs: nowMs } }, { nowMs }), {});
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('#580: host orders writes, explicit clears and absent-key deletes across restarts', t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-draft-versions-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let nowMs = Date.now();
  const store = createComposerDraftsStore(dir, { now: () => nowMs });
  const key = 'conv:demo';
  store.set(key, 'new', nowMs);
  store.set(key, 'old', nowMs - 1000);
  store.set(key, 'conflict', nowMs);
  store.set(key, '', nowMs - 50);
  store.remove(key, nowMs - 10);
  assert.equal(store.list()[key].text, 'new');
  store.remove(key);
  store.remove('conv:empty', nowMs);
  const restarted = createComposerDraftsStore(dir, { now: () => nowMs });
  const deletedAt = restarted.snapshot().tombstones[key];
  assert.ok(deletedAt >= nowMs);
  restarted.set(key, 'late', nowMs - 3000);
  restarted.set(key, 'same version', deletedAt);
  restarted.set('conv:empty', 'late first write', nowMs - 1);
  assert.deepEqual(store.list(), {});
  assert.match(nativeSource('https://example.test', [], { dataDir: dir }), /__agyInitialComposerDraftTombstones=.*conv:demo/);
  restarted.set(key, 'replacement', deletedAt + 1);
  store.remove(key, deletedAt);
  assert.equal(store.list()[key].text, 'replacement');
  nowMs += COMPOSER_DRAFT_TTL_MS + 100;
  assert.deepEqual(store.snapshot(), { drafts: {}, tombstones: {} });
});

test('Issue #516: native-ui debounces typing to localStorage and Sidecar, restores multiline drafts across restart/crash, ignores side-question/edit mode, and clears on send or manual clear', async () => {
  const uiCode = readFileSync(new URL('../lib/native-ui.js', import.meta.url), 'utf8');
  const storage = new Map();
  const rpcCalls = [];
  const docListeners = new Map();
  const winListeners = new Map();
  const timeouts = [];
  let nextTimerId = 1;
  let routePath = '/c/conv-a';
  let mainText = '';
  let sideText = '';
  let pendingEdit = null;
  let onUserSendCb = null;

  const makeEditor = (getText, setText, isSide = false) => {
    const editor = {
      nodeType: 1,
      isConnected: true,
      get textContent() { return getText(); },
      set textContent(v) { setText(String(v)); },
      get innerText() { return getText(); },
      contains(node) { return node === editor; },
      closest(sel) {
        if (isSide && /side-question/.test(sel)) return { nodeType: 1 };
        if (/surface-composer-card/.test(sel)) return card;
        return null;
      },
      __lexicalEditor: {
        update(fn) { fn(); },
        getEditorState() {
          return {
            _nodeMap: new Map([['root', {
              selectEnd() {
                let buf = getText();
                return {
                  insertText(t) { buf += t; setText(buf); },
                  insertParagraph() { buf += '\n'; setText(buf); }
                };
              }
            }]])
          };
        }
      }
    };
    const card = {
      nodeType: 1,
      closest(sel) { return isSide && /side-question/.test(sel) ? { nodeType: 1 } : null; },
      querySelector(sel) { return /lexical-editor|contenteditable/.test(sel) ? editor : null; }
    };
    return { card, editor };
  };

  const mainComposer = makeEditor(() => mainText, v => { mainText = v; }, false);
  const sideComposer = makeEditor(() => sideText, v => { sideText = v; }, true);

  function bootRenderer({ initialDiskDrafts = {} } = {}) {
    docListeners.clear();
    winListeners.clear();
    timeouts.length = 0;
    const ctx = vm.createContext({
      console,
      URL,
      Set,
      Map,
      Promise,
      Date,
      Math,
      JSON,
      AbortController,
      MutationObserver: class { observe() {} disconnect() {} },
      React: { createElement: () => null, Fragment: 'f', useState: v => [v, () => {}], useEffect() {}, useRef: v => ({ current: v }), useMemo: f => f(), useCallback: f => f },
      ReactDOM: { createRoot: () => ({ render() {}, unmount() {} }) },
      HC: () => null,
      location: { origin: 'https://127.0.0.1:59001', get pathname() { return routePath; } },
      localStorage: {
        getItem: k => (storage.has(k) ? storage.get(k) : null),
        setItem: (k, v) => storage.set(k, String(v)),
        removeItem: k => storage.delete(k)
      },
      document: {
        readyState: 'complete',
        title: 'Antigravity',
        head: { append() {}, appendChild() {}, querySelectorAll: () => [] },
        body: { append() {}, appendChild() {}, querySelectorAll: () => [] },
        documentElement: { setAttribute() {}, removeAttribute() {}, toggleAttribute() {}, getAttribute: () => null, classList: { add() {}, remove() {}, toggle() {} }, style: { setProperty() {}, removeProperty() {} } },
        activeElement: null,
        createElement: () => ({ style: {}, dataset: {}, setAttribute() {}, removeAttribute() {}, appendChild() {}, remove() {}, classList: { add() {}, remove() {} } }),
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: sel => (sel === '.surface-composer-card' ? [sideComposer.card, mainComposer.card] : []),
        addEventListener(type, fn, opts) {
          const arr = docListeners.get(type) || [];
          const entry = { fn };
          arr.push(entry);
          docListeners.set(type, arr);
          opts?.signal?.addEventListener?.('abort', () => {
            const idx = arr.indexOf(entry);
            if (idx >= 0) arr.splice(idx, 1);
          });
        }
      },
      window: {
        top: null,
        innerWidth: 1280,
        innerHeight: 800,
        addEventListener(type, fn, opts) {
          const arr = winListeners.get(type) || [];
          const entry = { fn };
          arr.push(entry);
          winListeners.set(type, arr);
          opts?.signal?.addEventListener?.('abort', () => {
            const idx = arr.indexOf(entry);
            if (idx >= 0) arr.splice(idx, 1);
          });
        },
        removeEventListener() {}
      },
      setTimeout(fn, ms) {
        const id = nextTimerId++;
        const rec = { id, fn, ms, cleared: false };
        timeouts.push(rec);
        return id;
      },
      clearTimeout(id) {
        const rec = timeouts.find(t => t.id === id);
        if (rec) rec.cleared = true;
      },
      setInterval: () => 1,
      clearInterval() {},
      __agyBundleHash: 'test-draft-hash',
      __agyInitialSettings: { enabled: true },
      __agyInitialComposerDrafts: initialDiskDrafts,
      __agyPowertoolsHost(raw) {
        const req = JSON.parse(raw);
        rpcCalls.push(req);
        if (req.method === 'settings.get') {
          ctx.__agyPowertoolsReceive(req.id, { enabled: true });
        } else {
          ctx.__agyPowertoolsReceive(req.id, { ok: true });
        }
      },
      __agyNativeAdapter: {
        active: true,
        get pendingEdit() { return pendingEdit; },
        onUserSend(fn) { onUserSendCb = fn; return () => { if (onUserSendCb === fn) onUserSendCb = null; }; },
        readComposerDraft: el => ({ text: el === sideComposer.editor ? sideText : mainText }),
        replaceComposerText: (text, el) => {
          if (el === mainComposer.editor) { mainText = text; return true; }
          return false;
        },
        composerCascadeId: card => (card === mainComposer.card ? routePath.match(/^\/c\/([^/]+)/)?.[1] || '' : ''),
        capabilities: () => ({}),
        dispose() {}
      }
    });
    ctx.globalThis = ctx;
    ctx.window.top = ctx.window;
    vm.runInContext(uiCode, ctx);
    return ctx;
  }

  // 1. Continuous debounced typing saves to localStorage (400ms) and Sidecar disk (1500ms), ignoring side-question
  let ctx = bootRenderer();
  sideText = 'side question noise';
  for (const h of docListeners.get('input') || []) h.fn({ target: sideComposer.editor });
  assert.equal(storage.has('agy-powertools-pending-drafts'), false);

  mainText = '第一行内容\n第二行内容';
  for (const h of docListeners.get('input') || []) h.fn({ target: mainComposer.editor });
  const localT = timeouts.findLast(t => t.ms === 400 && !t.cleared);
  const diskT = timeouts.findLast(t => t.ms === 1500 && !t.cleared);
  assert.ok(localT && diskT);
  localT.fn();
  assert.equal(JSON.parse(storage.get('agy-powertools-pending-drafts'))['conv:conv-a'].text, '第一行内容\n第二行内容');
  diskT.fn();
  const diskSet = rpcCalls.findLast(c => c.method === 'drafts.set');
  assert.equal(diskSet.scopeKey, 'conv:conv-a');
  assert.equal(diskSet.text, '第一行内容\n第二行内容');

  // Edit mode must NOT overwrite saved draft
  pendingEdit = { cascadeId: 'conv-a' };
  mainText = 'historical edited turn';
  for (const h of docListeners.get('input') || []) h.fn({ target: mainComposer.editor });
  assert.equal(JSON.parse(storage.get('agy-powertools-pending-drafts'))['conv:conv-a'].text, '第一行内容\n第二行内容');
  pendingEdit = null;

  // beforeunload flushes current draft synchronously
  mainText = '重启前最后一句\n换行保留';
  for (const h of winListeners.get('beforeunload') || []) h.fn();
  assert.equal(JSON.parse(storage.get('agy-powertools-pending-drafts'))['conv:conv-a'].text, '重启前最后一句\n换行保留');
  ctx.__agyPowertools.dispose();

  // 2. Simulate Electron crash where localStorage lost writes, Sidecar disk copy (__agyInitialComposerDrafts) restores multiline draft!
  storage.clear();
  mainText = '';
  ctx = bootRenderer({
    initialDiskDrafts: { 'conv:conv-a': { text: '崩溃恢复第一行\n崩溃恢复第二行', atMs: Date.now() } }
  });
  const bootRestore = timeouts.find(t => t.ms === 600 && !t.cleared);
  bootRestore.fn();
  assert.equal(mainText, '崩溃恢复第一行\n崩溃恢复第二行');
  // Stays persisted until explicitly cleared or sent
  assert.equal(JSON.parse(storage.get('agy-powertools-pending-drafts'))['conv:conv-a'].text, '崩溃恢复第一行\n崩溃恢复第二行');

  // 3. Conflict guard: if composer already has new text on restart, never overwrite!
  ctx.__agyPowertools.dispose();
  mainText = '用户手动新打的字';
  ctx = bootRenderer();
  timeouts.find(t => t.ms === 600 && !t.cleared).fn();
  assert.equal(mainText, '用户手动新打的字');

  // 4. Sending message clears both localStorage and Sidecar disk immediately
  rpcCalls.length = 0;
  for (const h of docListeners.get('keydown') || []) h.fn({ key: 'Enter', target: mainComposer.editor });
  const sendId = {};
  onUserSendCb({ phase: 'start', id: sendId, cascadeId: 'conv-a', sourcePath: routePath, items: messageItems(mainText) });
  mainText = '';
  timeouts.findLast(t => t.ms === 0 && !t.cleared).fn();
  onUserSendCb({ phase: 'success', id: sendId, cascadeId: 'conv-a' });
  assert.equal(storage.has('agy-powertools-pending-drafts'), false);
  assert.ok(rpcCalls.some(c => c.method === 'drafts.delete' && c.scopeKey === 'conv:conv-a'));

  // 5. After sending (tombstone recorded), stale older disk copy must NOT resurrect on next boot
  const staleAt = Date.now() - 5000;
  ctx.__agyPowertools.dispose();
  mainText = '';
  ctx = bootRenderer({
    initialDiskDrafts: { 'conv:conv-a': { text: 'old already sent', atMs: staleAt } }
  });
  timeouts.find(t => t.ms === 600 && !t.cleared).fn();
  assert.equal(mainText, '');

  // 6. Manual clearing to empty deletes draft immediately
  mainText = 'temp draft';
  for (const h of docListeners.get('input') || []) h.fn({ target: mainComposer.editor });
  timeouts.findLast(t => t.ms === 400 && !t.cleared).fn();
  assert.equal(JSON.parse(storage.get('agy-powertools-pending-drafts'))['conv:conv-a'].text, 'temp draft');
  mainText = '   ';
  rpcCalls.length = 0;
  for (const h of docListeners.get('input') || []) h.fn({ target: mainComposer.editor });
  assert.equal(storage.has('agy-powertools-pending-drafts'), false);
  assert.ok(rpcCalls.some(c => c.method === 'drafts.delete' && c.scopeKey === 'conv:conv-a'));

  ctx.__agyPowertools.dispose();
});

test('Issue #516: nativeSource injects __agyInitialComposerDrafts from disk store', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-drafts-boot-'));
  try {
    const store = createComposerDraftsStore(dir);
    store.set('conv:boot-1', 'boot line 1\nboot line 2');
    const src = nativeSource('https://127.0.0.1:59001', [], { dataDir: dir });
    assert.match(src, /__agyInitialComposerDrafts=.*boot-1.*boot line 1\\nboot line 2/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const DRAFT_STORAGE_KEY = 'agy-powertools-pending-drafts';
const messageItems = text => [{ chunk: { case: 'text', value: text } }];

function createDraftHarness(t, { startRoute = '/c/conv-a', hasLexical = true, modEnter = false, ssh = false, realDraftReader = false, lexicalItems = null, sideQuestion = '' } = {}) {
  const uiCode = readFileSync(new URL('../lib/native-ui.js', import.meta.url), 'utf8');
  const clientCode = readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8');
  const dir = mkdtempSync(join(tmpdir(), 'agy-draft-renderer-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const storage = new Map();
  const rpcCalls = [];
  const disk = createComposerDraftsStore(dir);
  const docListeners = new Map();
  const winListeners = new Map();
  const timeouts = new Map();
  const messages = new Map();
  const menuNodes = [];
  let nextTimerId = 1;
  let routePath = startRoute;
  let interval;
  let ctx;
  let provider;
  let nextSend;
  let sendCount = 0;
  let nowMs = Date.now();
  let lexicalJson = null;
  class DraftDate extends Date {
    static now() { return nowMs; }
  }
  const matchesSideQuestion = sel => Boolean(sideQuestion) && (
    sel.includes(sideQuestion) ||
    (sideQuestion.startsWith('[data-testid="side-question') && sel.includes('[data-testid*="side-question"]'))
  );

  function makeComposer(text = '') {
    const listeners = new Set();
    const attrs = new Map();
    const editor = {
      nodeType: 1,
      isConnected: true,
      textContent: text,
      attrs,
      getAttribute(name) { return attrs.get(name) ?? null; },
      setAttribute(name, value) { attrs.set(name, String(value)); },
      removeAttribute(name) { attrs.delete(name); },
      get innerText() { return this.textContent; },
      contains(node) { return node === this; },
      closest(sel) { return sel.includes('.surface-composer-card') ? card : (matchesSideQuestion(sel) ? { nodeType: 1 } : null); }
    };
    if (hasLexical) {
      editor.__lexicalEditor = {
        isComposing: () => false,
        registerUpdateListener(fn) {
          listeners.add(fn);
          return () => listeners.delete(fn);
        },
        getEditorState() { return { toJSON: () => lexicalJson }; }
      };
    }
    const card = {
      nodeType: 1,
      closest: sel => (matchesSideQuestion(sel) ? { nodeType: 1 } : null),
      prepend(node) { this.notice = node; node.parentNode = this; },
      querySelector() { return editor; }
    };
    const button = {
      nodeType: 1,
      closest(sel) {
        if (sel.includes('send-button')) return button;
        if (sel.includes('.surface-composer-card')) return card;
        if (matchesSideQuestion(sel)) return { nodeType: 1 };
        return null;
      }
    };
    return { editor, card, button, listeners };
  }
  let composer = makeComposer();

  function makeProvider() {
    return {
      forkConversation() {},
      sendUserCascadeMessage() {
        sendCount++;
        assert.ok(nextSend, 'test must provide a result for the next native send');
        const result = nextSend;
        nextSend = null;
        return result;
      }
    };
  }

  function addListener(map, type, fn, opts) {
    const entries = map.get(type) || [];
    const entry = { fn, capture: Boolean(typeof opts === 'boolean' ? opts : opts?.capture) };
    entries.push(entry);
    map.set(type, entries);
    opts?.signal?.addEventListener('abort', () => entries.splice(entries.indexOf(entry), 1));
  }

  function boot({ withService = true } = {}) {
    ctx?.__agyPowertools?.dispose();
    docListeners.clear();
    winListeners.clear();
    timeouts.clear();
    provider = withService ? makeProvider() : { forkConversation() {} };
    const source = { '__reactFiber$drafts': { tag: 10, memoizedProps: { value: provider } } };
    composer.editor['__reactFiber$drafts'] = { memoizedProps: { sendWithModEnter: modEnter }, return: source['__reactFiber$drafts'] };
    const renderer = vm.createContext({
      console, URL, Set, Map, Promise, Date: DraftDate, Math, JSON, AbortController,
      MutationObserver: class { observe() {} disconnect() {} },
      React: { createElement: () => null, Fragment: 'f', useState: v => [v, () => {}], useEffect() {}, useRef: v => ({ current: v }), useMemo: f => f(), useCallback: f => f },
      ReactDOM: { createRoot: () => ({ render() {}, unmount() {} }) },
      HC: () => null,
      location: { origin: 'https://127.0.0.1:59001', get pathname() { return routePath; } },
      ...(lexicalItems ? { LN: lexicalItems } : {}),
      ...(ssh ? { sshRemote: { getState: async () => ({ currentHost: 'draft-test' }) } } : {}),
      localStorage: {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, String(value)),
        removeItem: key => storage.delete(key)
      },
      document: {
        readyState: 'complete',
        title: ssh ? 'Antigravity [SSH: draft-test]' : 'Antigravity',
        head: { append() {}, appendChild() {}, querySelectorAll: () => [] },
        body: { append() {}, appendChild() {}, querySelectorAll: () => [] },
        documentElement: { setAttribute() {}, removeAttribute() {}, toggleAttribute() {}, getAttribute: () => null, classList: { add() {}, remove() {}, toggle() {} }, style: { setProperty() {}, removeProperty() {} } },
        get activeElement() { return composer.editor; },
        createElement: () => ({
          style: {}, dataset: {}, setAttribute() {}, removeAttribute() {}, classList: { add() {}, remove() {} },
          appendChild(child) { this.child = child; },
          remove() { if (this.parentNode?.notice === this) delete this.parentNode.notice; }
        }),
        getElementById: () => null,
        querySelector: sel => sel.startsWith('[aria-label="Message input"]') ? source : null,
        querySelectorAll(sel) {
          if (sel === '.surface-composer-card') return [composer.card];
          if (sel === '[data-testid="user-input-step"]') return [...messages.keys()];
          if (sel.includes('[role="listbox"]')) return [...menuNodes];
          return [];
        },
        addEventListener: (...args) => addListener(docListeners, ...args)
      },
      window: {
        top: null, innerWidth: 1280, innerHeight: 800,
        addEventListener: (...args) => addListener(winListeners, ...args),
        removeEventListener() {}
      },
      setTimeout(fn, ms) {
        const id = nextTimerId++;
        timeouts.set(id, { fn, ms });
        return id;
      },
      clearTimeout: id => timeouts.delete(id),
      setInterval(fn, ms) { if (ms === 2000) interval = fn; return 1; },
      clearInterval() {},
      __agyBundleHash: 'test-draft-hash',
      __agyInitialSettings: { enabled: true },
      __agyInitialComposerDrafts: disk.list(),
      __agyInitialComposerDraftTombstones: disk.snapshot().tombstones,
      __agyPowertoolsHost(raw) {
        const req = JSON.parse(raw);
        rpcCalls.push(req);
        let result;
        if (req.method === 'settings.get') result = { enabled: true };
        else if (req.method === 'drafts.set') result = disk.set(req.scopeKey, req.text, req.atMs, req.unconfirmed);
        else if (req.method === 'drafts.delete') result = disk.remove(req.scopeKey, req.atMs);
        else if (req.method === 'drafts.list') result = { ok: true, ...disk.snapshot() };
        else result = { ok: true };
        renderer.__agyPowertoolsReceive?.(req.id, result);
      }
    });
    ctx = renderer;
    ctx.globalThis = ctx;
    ctx.window.top = ctx.window;
    vm.runInContext(clientCode, ctx);
    const overrides = {
      composerCascadeId: () => routePath.match(/^\/c\/([^/]+)/)?.[1] || '',
      replaceComposerText: (text, target) => { target.textContent = text; return true; },
      userMessage: node => messages.get(node),
      capabilities: () => ({}),
      installPage: () => false
    };
    if (!realDraftReader) overrides.readComposerDraft = target => ({ text: target.textContent });
    Object.assign(ctx.__agyNativeAdapter, overrides);
    vm.runInContext(uiCode, ctx);
  }

  function fire(type, event = {}) {
    for (const { fn } of docListeners.get(type) || []) fn({ type, target: composer.editor, ...event });
  }

  function update(text, { dom = !hasLexical, selectionOnly = false } = {}) {
    composer.editor.textContent = text;
    const changes = selectionOnly ? { dirtyElements: new Map(), dirtyLeaves: new Set() } : { dirtyLeaves: new Set(['root']) };
    for (const fn of [...composer.listeners]) fn(changes);
    if (dom) fire('input');
  }

  function runTimer(ms) {
    const entry = [...timeouts].find(([, timer]) => timer.ms === ms);
    if (!entry) return false;
    timeouts.delete(entry[0]);
    entry[1].fn();
    return true;
  }

  function send(cascadeId, text, { clientMessageId = 'draft-send' } = {}) {
    const method = provider.sendUserCascadeMessage;
    let resolve;
    let reject;
    nextSend = new Promise((success, failure) => { resolve = success; reject = failure; });
    const items = Array.isArray(text) ? text : messageItems(text);
    const promise = method({ cascadeId, clientMessageId, items });
    return { resolve, reject, promise };
  }

  function renderMessage(cascadeId, text, { optimistic = false, createdAt = nowMs, id = 'cached-send' } = {}) {
    const node = {};
    const message = {
      cascadeId,
      isOptimistic: optimistic,
      metadata: { createdAt: { seconds: Math.floor(createdAt / 1000), nanos: createdAt % 1000 * 1000000 } },
      step: { clientMessageId: id, items: messageItems(text) }
    };
    messages.set(node, message);
    return message;
  }

  return {
    boot, update, fire, send, runTimer, renderMessage, storage, disk, docListeners, rpcCalls, menuNodes,
    get adapter() { return ctx.__agyNativeAdapter; },
    get composer() { return composer; },
    get sendCount() { return sendCount; },
    get now() { return nowMs; },
    advance(ms) { nowMs += ms; },
    setLexicalJson(json) { lexicalJson = json; },
    get provider() { return provider; },
    setRoute(path) { routePath = path; composer.editor.textContent = ''; },
    remount() {
      const fiber = composer.editor['__reactFiber$drafts'];
      composer.editor.isConnected = false;
      composer = makeComposer();
      composer.editor['__reactFiber$drafts'] = fiber;
    },
    async refresh() { interval(); await new Promise(resolve => setImmediate(resolve)); },
    flushUnload() { for (const { fn } of winListeners.get('beforeunload') || []) fn(); },
    localText(scopeKey) { return JSON.parse(storage.get(DRAFT_STORAGE_KEY) || '{}')[scopeKey]?.text; },
    diskText(scopeKey) { return disk.list()[scopeKey]?.text; },
    dispose() { ctx.__agyPowertools?.dispose(); }
  };
}

test('#580: delayed timers and unload snapshots cannot overwrite another window or undo deletion', t => {
  const ui = createDraftHarness(t);
  const key = 'conv:conv-a';
  ui.boot();
  ui.update('delayed');
  const newer = { text: 'other window', atMs: ui.now + 50 };
  ui.storage.set(DRAFT_STORAGE_KEY, JSON.stringify({ [key]: newer }));
  ui.disk.set(key, newer.text, newer.atMs);
  ui.advance(2000);
  assert.ok(ui.runTimer(400));
  assert.ok(ui.runTimer(1500));
  ui.flushUnload();
  assert.equal(ui.localText(key), newer.text);
  assert.equal(ui.diskText(key), newer.text);
  ui.update('second delayed');
  const deletedAt = ui.now + 100;
  ui.storage.delete(DRAFT_STORAGE_KEY);
  ui.storage.set('agy-powertools-draft-tombstones', JSON.stringify({ [key]: deletedAt }));
  ui.disk.remove(key, deletedAt);
  ui.advance(2000);
  ui.runTimer(400);
  ui.runTimer(1500);
  ui.flushUnload();
  assert.equal(ui.localText(key), undefined);
  assert.equal(ui.diskText(key), undefined);
  ui.storage.clear();
  ui.storage.set(DRAFT_STORAGE_KEY, JSON.stringify({ [key]: newer, 'path:/c/conv-a': newer }));
  ui.setRoute('/c/conv-a');
  ui.boot();
  ui.runTimer(600);
  assert.equal(ui.composer.editor.textContent, '');
  assert.equal(ui.localText(key), undefined);
  assert.equal(ui.localText('path:/c/conv-a'), undefined);
  ui.update('fresh');
  ui.flushUnload();
  assert.equal(ui.localText(key), 'fresh');
  assert.equal(ui.diskText(key), 'fresh');
});

test('#580: a sidecar rejection corrects a stale renderer even with separate local storage', async t => {
  const ui = createDraftHarness(t);
  const key = 'conv:conv-a';
  ui.boot();
  ui.update('stale');
  ui.disk.set(key, 'newer', ui.now + 200);
  ui.flushUnload();
  await ui.refresh();
  assert.equal(ui.localText(key), 'newer');
  assert.equal(ui.diskText(key), 'newer');
  ui.update('stale again');
  ui.disk.remove(key, ui.now + 400);
  ui.flushUnload();
  await ui.refresh();
  assert.equal(ui.localText(key), undefined);
  assert.equal(ui.diskText(key), undefined);
});

test('#580: overflow preserves the last valid draft, warns once and resumes saving under the limit', t => {
  const ui = createDraftHarness(t);
  const key = 'conv:conv-a';
  ui.boot();
  const full = 'a'.repeat(COMPOSER_DRAFT_MAX_CHARS);
  ui.update(full);
  ui.runTimer(400);
  ui.runTimer(1500);
  ui.update(full + 'b');
  const notice = ui.composer.card.notice;
  assert.match(notice.textContent, /65536.*未保存/);
  ui.update(full + 'bc');
  assert.equal(ui.composer.card.notice, notice);
  ui.flushUnload();
  assert.equal(ui.localText(key), full);
  assert.equal(ui.diskText(key), full);
  assert.equal(ui.composer.editor.textContent, full + 'bc');
  assert.equal(ui.rpcCalls.some(req => req.method === 'drafts.delete'), false);
  ui.update('short');
  assert.equal(ui.composer.card.notice, undefined);
  ui.update(full + 'd');
  ui.flushUnload();
  assert.equal(ui.localText(key), 'short');
  assert.equal(ui.diskText(key), 'short');
  ui.update('');
  assert.equal(ui.composer.card.notice, undefined);
  assert.equal(ui.localText(key), undefined);
  assert.equal(ui.diskText(key), undefined);
});

function startUnansweredSend(ui, text = 'message') {
  ui.boot();
  ui.update(text);
  ui.fire('keydown', { key: 'Enter' });
  ui.update('');
  return ui.send('conv-a', text);
}

test('#580: a missing callback expires after checking for a matching committed message', async t => {
  const ui = createDraftHarness(t);
  startUnansweredSend(ui);
  ui.renderMessage('conv-a', 'message', { id: 'draft-send' });
  ui.advance(119999);
  await ui.refresh();
  assert.equal(ui.diskText('conv:conv-a'), 'message');
  ui.advance(1);
  assert.ok(ui.runTimer(120000));
  assert.equal(ui.localText('conv:conv-a'), undefined);
  assert.equal(ui.diskText('conv:conv-a'), undefined);
  assert.equal(ui.composer.editor.textContent, '');
  assert.equal(ui.composer.card.notice, undefined);
  assert.equal(ui.sendCount, 1);
});

test('#580: uncertain sends require manual recovery after a day, remount and disk-only restart', async t => {
  const ui = createDraftHarness(t);
  startUnansweredSend(ui);
  ui.renderMessage('conv-b', 'message', { id: 'draft-send' });
  ui.renderMessage('conv-a', 'message', { id: 'other' });
  ui.renderMessage('conv-a', 'message', { id: 'draft-send', optimistic: true });
  ui.renderMessage('conv-a', 'message', { id: 'draft-send', createdAt: ui.now - 5000 });
  ui.advance(86400000);
  await ui.refresh();
  assert.equal(ui.disk.list()['conv:conv-a'].unconfirmed, true);
  assert.equal(ui.composer.editor.textContent, '');
  assert.match(ui.composer.card.notice.textContent, /无法确认/);
  ui.remount();
  ui.runTimer(600);
  assert.equal(ui.composer.editor.textContent, '');
  ui.storage.clear();
  ui.boot();
  ui.runTimer(600);
  assert.equal(ui.composer.editor.textContent, '');
  const button = ui.composer.card.notice.child;
  assert.equal(button.textContent, '恢复草稿');
  ui.composer.editor.textContent = 'new input before listener';
  button.onclick();
  assert.equal(ui.composer.editor.textContent, 'new input before listener');
  ui.composer.editor.textContent = '';
  button.onclick();
  assert.equal(ui.composer.editor.textContent, 'message');
  assert.equal(ui.disk.list()['conv:conv-a'].unconfirmed, undefined);
  assert.equal(ui.composer.card.notice, undefined);
  assert.equal(ui.sendCount, 1);
});

test('#580: a late receipt removes the uncertain draft while a replacement survives', async t => {
  for (const replacement of ['', 'new input']) {
    const ui = createDraftHarness(t);
    const send = startUnansweredSend(ui);
    ui.advance(120000);
    ui.runTimer(120000);
    const staleButton = ui.composer.card.notice.child;
    if (replacement) ui.update(replacement);
    send.resolve({});
    await send.promise;
    staleButton.onclick();
    ui.flushUnload();
    assert.equal(ui.composer.editor.textContent, replacement);
    assert.equal(ui.composer.card.notice, undefined);
    assert.equal(ui.diskText('conv:conv-a'), replacement || undefined);
    assert.equal(ui.localText('conv:conv-a'), replacement || undefined);
    assert.equal(ui.sendCount, 1);
  }
});

test('#580: no request hook also offers manual recovery and never replaces a newer edit', async t => {
  const ui = createDraftHarness(t);
  ui.boot({ withService: false });
  ui.update('cached send');
  ui.fire('click', { target: ui.composer.button });
  ui.update('');
  ui.advance(120001);
  await ui.refresh();
  const button = ui.composer.card.notice.child;
  ui.update('unsent replacement');
  button.onclick();
  ui.flushUnload();
  assert.equal(ui.composer.editor.textContent, 'unsent replacement');
  assert.equal(ui.diskText('conv:conv-a'), 'unsent replacement');
  assert.equal(ui.sendCount, 0);
});

test('drafts observe Lexical changes, skip selection updates, and detach on a remount or dispose', async t => {
  const ui = createDraftHarness(t);
  ui.boot();
  const original = ui.composer;
  assert.equal(original.listeners.size, 1);
  assert.ok(ui.docListeners.get('input').every(listener => !listener.capture));
  ui.update('restored draft');
  ui.update('ignored selection-only read', { selectionOnly: true });
  assert.ok(ui.runTimer(400));
  assert.ok(ui.runTimer(1500));
  assert.equal(ui.localText('conv:conv-a'), 'restored draft');
  assert.equal(ui.diskText('conv:conv-a'), 'restored draft');

  ui.remount();
  assert.ok(ui.runTimer(600));
  assert.equal(original.listeners.size, 0);
  assert.equal(ui.composer.listeners.size, 1);
  assert.equal(ui.composer.editor.textContent, 'restored draft');
  ui.update('');
  assert.equal(ui.localText('conv:conv-a'), undefined);
  assert.equal(ui.diskText('conv:conv-a'), undefined);
  ui.dispose();
  assert.equal(ui.composer.listeners.size, 0);
  assert.equal(ui.docListeners.get('input').length, 0);
});

test('a late acknowledgement for A preserves B typed in the same composer before either debounce', async t => {
  const ui = createDraftHarness(t);
  ui.boot();
  ui.update('message A');
  ui.fire('keydown', { key: 'Enter' });
  ui.update('');
  const a = ui.send('conv-a', 'message A');
  ui.update('draft B');
  a.resolve({});
  await a.promise;
  assert.equal(ui.localText('conv:conv-a'), 'draft B');
  assert.equal(ui.diskText('conv:conv-a'), 'draft B');
});

test('the second identical draft survives an acknowledgement, a route switch, and disk-only rehydration', async t => {
  const ui = createDraftHarness(t);
  ui.boot();
  ui.update('可以');
  ui.fire('click', { target: ui.composer.button });
  ui.update('');
  const first = ui.send('conv-a', '可以');
  const submittedAt = ui.disk.list()['conv:conv-a'].atMs;
  ui.update('可以');
  first.resolve({});
  await first.promise;
  assert.ok(ui.disk.list()['conv:conv-a'].atMs > submittedAt);

  await ui.refresh();
  ui.setRoute('/c/conv-b');
  await ui.refresh();
  ui.setRoute('/c/conv-a');
  await ui.refresh();
  ui.runTimer(350);
  assert.equal(ui.composer.editor.textContent, '可以');

  ui.setRoute('/c/conv-a');
  ui.storage.clear();
  ui.boot();
  ui.runTimer(600);
  assert.equal(ui.diskText('conv:conv-a'), '可以');
  assert.equal(ui.composer.editor.textContent, '可以');
});

test('acknowledgement for an established conversation clears only its draft after typing at path:/', async t => {
  const ui = createDraftHarness(t);
  ui.boot();
  ui.update('message A');
  ui.fire('keydown', { key: 'Enter' });
  const a = ui.send('conv-a', 'message A');
  ui.setRoute('/');
  ui.runTimer(0);
  ui.update('new conversation draft B', { dom: true });
  a.resolve({});
  await a.promise;
  ui.runTimer(400);
  ui.runTimer(1500);
  assert.equal(ui.localText('conv:conv-a'), undefined);
  assert.equal(ui.diskText('conv:conv-a'), undefined);
  assert.equal(ui.localText('path:/'), 'new conversation draft B');
  assert.equal(ui.diskText('path:/'), 'new conversation draft B');
});

test('new conversation acknowledgement protects a replacement root draft and a failed send retains its snapshot', async t => {
  const ui = createDraftHarness(t, { startRoute: '/' });
  ui.boot();
  ui.update('new conversation message');
  ui.fire('click', { target: ui.composer.button });
  ui.update('');
  ui.setRoute('/c/new-conv');
  const outbound = ui.send('new-conv', 'new conversation message');
  await ui.refresh();
  ui.setRoute('/');
  await ui.refresh();
  ui.update('unsent root draft');
  outbound.resolve({});
  await outbound.promise;
  assert.equal(ui.localText('path:/'), 'unsent root draft');
  assert.equal(ui.diskText('path:/'), 'unsent root draft');

  ui.fire('keydown', { key: 'Enter' });
  ui.update('');
  const failed = ui.send('failed-new-conv', 'unsent root draft');
  ui.flushUnload();
  failed.reject(new Error('service unavailable'));
  await assert.rejects(failed.promise, /service unavailable/);
  assert.equal(ui.localText('path:/'), 'unsent root draft');
  assert.equal(ui.diskText('path:/'), 'unsent root draft');
  ui.storage.clear();
  ui.boot();
  ui.runTimer(600);
  assert.equal(ui.composer.editor.textContent, 'unsent root draft');
});

test('the cached-send fallback requires a fresh committed user message even after an optimistic navigation', async t => {
  const ui = createDraftHarness(t, { startRoute: '/', hasLexical: false, modEnter: true });
  ui.boot();
  ui.update('cached send');
  ui.runTimer(400);
  ui.fire('keydown', { key: 'Enter' });
  ui.update('cached send\n');
  ui.setRoute('/c/unrelated');
  assert.equal(ui.runTimer(0), false, 'plain Enter configured for newlines must not arm a send');
  await ui.refresh();
  assert.equal(ui.diskText('path:/'), 'cached send\n');

  ui.setRoute('/');
  await ui.refresh();
  ui.update('cached send');
  ui.fire('keydown', { key: 'Enter', ctrlKey: true });
  ui.setRoute('/c/optimistic');
  ui.runTimer(0);
  ui.renderMessage('optimistic', 'cached send', { createdAt: Date.now() - 10000, id: 'old' });
  const optimistic = ui.renderMessage('optimistic', 'cached send', { optimistic: true });
  await ui.refresh();
  assert.equal(ui.localText('path:/'), 'cached send');
  assert.equal(ui.diskText('path:/'), 'cached send');
  optimistic.isOptimistic = false;
  await ui.refresh();
  assert.equal(ui.localText('path:/'), undefined);
  assert.equal(ui.diskText('path:/'), undefined);
});

test('a cached new conversation send can finish before the optimistic message renders', async t => {
  const ui = createDraftHarness(t, { startRoute: '/' });
  ui.boot();
  ui.update('quick send');
  ui.fire('click', { target: ui.composer.button });
  ui.update('');
  ui.setRoute('/c/created');
  ui.runTimer(0);
  ui.renderMessage('different', 'quick send', { id: 'unrelated' });
  await ui.refresh();
  assert.equal(ui.diskText('path:/'), 'quick send');
  ui.renderMessage('created', 'quick send');
  await ui.refresh();
  assert.equal(ui.diskText('path:/'), undefined);
});

test('composition, a stopped send shortcut, and the manual delete fallback keep distinct behavior', async t => {
  const ui = createDraftHarness(t, { hasLexical: false });
  ui.boot();
  ui.update('IME draft');
  ui.runTimer(400);
  ui.runTimer(1500);
  ui.fire('compositionstart');
  ui.fire('keydown', { key: 'Enter', isComposing: true });
  ui.update('');
  ui.flushUnload();
  assert.equal(ui.diskText('conv:conv-a'), 'IME draft');
  ui.fire('compositionend');
  ui.runTimer(0);
  assert.equal(ui.diskText('conv:conv-a'), 'IME draft');
  ui.update('IME draft');
  ui.fire('keydown', { key: 'Enter', keyCode: 229 });
  ui.fire('keydown', { key: 'Enter', defaultPrevented: true });
  assert.equal(ui.runTimer(0), false);
  ui.fire('beforeinput', { inputType: 'deleteContentBackward' });
  ui.composer.editor.textContent = '';
  assert.ok(ui.runTimer(0));
  assert.equal(ui.localText('conv:conv-a'), undefined);
  assert.equal(ui.diskText('conv:conv-a'), undefined);

  ui.dispose();
  const stale = { text: 'stale sent draft', atMs: Date.now() - 10000 };
  ui.disk.set('conv:conv-a', stale.text, stale.atMs);
  assert.equal(ui.diskText('conv:conv-a'), undefined);
  writeFileSync(ui.disk.filePath, JSON.stringify({ version: 1, drafts: { 'conv:conv-a': stale } }));
  ui.boot();
  ui.runTimer(600);
  assert.equal(ui.diskText('conv:conv-a'), 'stale sent draft');
  assert.equal(ui.localText('conv:conv-a'), undefined);
  assert.equal(ui.composer.editor.textContent, '');
});

test('SSH service without a send method can mount later and remount without mixing originals', async t => {
  const ui = createDraftHarness(t, { ssh: true });
  ui.boot({ withService: false });
  const first = ui.provider;
  const second = { forkConversation() {}, sendUserCascadeMessage: () => ({ ok: false }) };
  const originalFirst = () => ({ ok: true });
  const originalSecond = second.sendUserCascadeMessage;
  first.sendUserCascadeMessage = originalFirst;
  const source = provider => ({ '__reactFiber$test': { tag: 10, memoizedProps: { value: provider } } });
  const events = [];
  const legacyEvents = [];
  ui.adapter.onUserSend(event => events.push(event), { lifecycle: true });
  ui.adapter.onUserSend(event => legacyEvents.push(event.cascadeId));
  ui.adapter.ensureRequestHook(source(first));
  const capturedFirst = first.sendUserCascadeMessage;
  ui.adapter.ensureRequestHook(source(first));
  assert.equal(first.sendUserCascadeMessage, capturedFirst);
  ui.adapter.ensureRequestHook(source(second));
  assert.equal(first.sendUserCascadeMessage, originalFirst);
  assert.notEqual(second.sendUserCascadeMessage, originalSecond);
  assert.deepEqual(await capturedFirst({ cascadeId: 'first' }), { ok: true });
  assert.deepEqual(await second.sendUserCascadeMessage({ cascadeId: 'second' }), { ok: false });
  assert.deepEqual(events.map(({ phase, cascadeId }) => [phase, cascadeId]), [
    ['start', 'first'], ['success', 'first'], ['start', 'second'], ['fail', 'second']
  ]);
  assert.deepEqual(legacyEvents, ['first']);
  assert.equal(events[0].id, events[1].id);
  assert.equal(events[2].id, events[3].id);
  ui.dispose();
  assert.equal(second.sendUserCascadeMessage, originalSecond);
});

test('Issue #606: composerMessageText export, mention/multiline normalization, second-precision timestamps, untracked sends, unload marking, and return-to-chat DOM reconciliation prevent false unconfirmed notices and silent auto-refill', async t => {
  const ui = createDraftHarness(t);
  ui.boot();
  assert.equal(typeof ui.adapter.composerMessageText, 'function');

  // 1. Multiline + whitespace + @mention send matches and clears immediately (no unconfirmed banner)
  ui.update('@src/app.ts  first line\n\nsecond line  ');
  ui.fire('keydown', { key: 'Enter' });
  ui.update('');
  const mentionSend = ui.send('conv-a', [
    { chunk: { case: 'context', value: { uri: 'file:///src/app.ts' } } },
    { chunk: { case: 'text', value: ' first line\nsecond line' } }
  ]);
  mentionSend.resolve({});
  await mentionSend.promise;
  assert.equal(ui.localText('conv:conv-a'), undefined);
  assert.equal(ui.diskText('conv:conv-a'), undefined);

  // 2. Untracked send (e.g., button/shortcut missed noteComposerSubmitIntent) still clears saved draft on success
  ui.update('direct send without keydown');
  ui.runTimer(400);
  ui.runTimer(1500);
  assert.equal(ui.diskText('conv:conv-a'), 'direct send without keydown');
  const untracked = ui.send('conv-a', 'direct send without keydown');
  untracked.resolve({});
  await untracked.promise;
  assert.equal(ui.localText('conv:conv-a'), undefined);
  assert.equal(ui.diskText('conv:conv-a'), undefined);

  // 3. Unload while send is in flight marks draft unconfirmed so restart never silently auto-refills
  ui.update('in-flight before reload');
  ui.fire('keydown', { key: 'Enter' });
  ui.update('');
  ui.send('conv-a', 'in-flight before reload');
  ui.flushUnload();
  assert.equal(ui.disk.list()['conv:conv-a'].unconfirmed, true);
  ui.storage.clear();
  ui.boot();
  ui.runTimer(600);
  assert.equal(ui.composer.editor.textContent, '');
  assert.match(ui.composer.card.notice.textContent, /无法确认/);

  // 4. Unhooked send + second-precision createdAt (nanos=0, 800ms earlier) + switch away & back clears stale notice
  const ui2 = createDraftHarness(t);
  ui2.boot({ withService: false });
  ui2.update('sent then switched away');
  ui2.fire('keydown', { key: 'Enter' });
  ui2.update('');
  const sentAtTruncated = ui2.now - 800;
  ui2.setRoute('/c/conv-b');
  await ui2.refresh();
  ui2.advance(120001);
  await ui2.refresh();
  assert.equal(ui2.disk.list()['conv:conv-a'].unconfirmed, true);
  ui2.renderMessage('conv-a', 'sent then switched away', { id: 'committed-1', createdAt: sentAtTruncated });
  ui2.setRoute('/c/conv-a');
  await ui2.refresh();
  ui2.runTimer(350);
  assert.equal(ui2.localText('conv:conv-a'), undefined);
  assert.equal(ui2.diskText('conv:conv-a'), undefined);
  assert.equal(ui2.composer.card.notice, undefined);
  assert.equal(ui2.composer.editor.textContent, '');
});

test('Issue #797: slash-command completion menus and bare slash commands do not stage unconfirmed drafts while parameterized commands stay protected', async t => {
  // Scenario A1: aria-activedescendant completion menu open + Enter + clear -> no unconfirmed draft / notice
  const uiA1 = createDraftHarness(t);
  uiA1.boot({ withService: false });
  uiA1.update('/com');
  uiA1.composer.editor.setAttribute('aria-activedescendant', 'slash-option-0');
  uiA1.fire('keydown', { key: 'Enter' });
  uiA1.composer.editor.removeAttribute('aria-activedescendant');
  uiA1.update('');
  await uiA1.refresh();
  uiA1.advance(120001);
  await uiA1.refresh();
  assert.equal(uiA1.disk.list()['conv:conv-a'], undefined);
  assert.equal(uiA1.localText('conv:conv-a'), undefined);
  assert.equal(uiA1.composer.card.notice, undefined);

  // Scenario A2: visible [role="listbox"] with [role="option"] open + Enter + clear -> no unconfirmed draft / notice
  const uiA2 = createDraftHarness(t);
  uiA2.boot({ withService: false });
  uiA2.update('/com');
  uiA2.menuNodes.push({
    isConnected: true,
    hidden: false,
    getAttribute: () => null,
    hasAttribute: () => false,
    closest: () => null,
    getClientRects: () => [{ width: 200, height: 120 }],
    querySelector: sel => (sel.includes('[role="option"]') ? { nodeType: 1 } : null)
  });
  uiA2.fire('keydown', { key: 'Enter' });
  uiA2.menuNodes.length = 0;
  uiA2.update('');
  await uiA2.refresh();
  uiA2.advance(120001);
  await uiA2.refresh();
  assert.equal(uiA2.disk.list()['conv:conv-a'], undefined);
  assert.equal(uiA2.localText('conv:conv-a'), undefined);
  assert.equal(uiA2.composer.card.notice, undefined);

  // Scenario B: bare slash command /compact without menu + Enter + clear -> no unconfirmed draft / notice
  const uiB = createDraftHarness(t);
  uiB.boot({ withService: false });
  uiB.update('/compact');
  uiB.fire('keydown', { key: 'Enter' });
  uiB.update('');
  await uiB.refresh();
  uiB.advance(120001);
  await uiB.refresh();
  assert.equal(uiB.disk.list()['conv:conv-a'], undefined);
  assert.equal(uiB.localText('conv:conv-a'), undefined);
  assert.equal(uiB.composer.card.notice, undefined);

  // Scenario C (regression guard): parameterized slash command /plan ... still keeps unconfirmed draft protection
  const uiC = createDraftHarness(t);
  uiC.boot({ withService: false });
  uiC.update('/plan migrate auth middleware');
  uiC.fire('keydown', { key: 'Enter' });
  uiC.update('');
  await uiC.refresh();
  uiC.advance(120001);
  await uiC.refresh();
  assert.equal(uiC.disk.list()['conv:conv-a']?.text, '/plan migrate auth middleware');
  assert.equal(uiC.disk.list()['conv:conv-a']?.unconfirmed, true);
  assert.match(uiC.composer.card.notice?.textContent || '', /无法确认/);
});

test('composer-drafts extracts Lexical lists/blocks and clears sent Markdown list messages without unconfirmed notices', async t => {
  const extractUi = createDraftHarness(t, { realDraftReader: true });
  extractUi.boot();
  extractUi.setLexicalJson({
    root: {
      type: 'root',
      children: [
        { type: 'heading', tag: 'h2', children: [{ type: 'text', text: 'Plan' }] },
        {
          type: 'list',
          listType: 'bullet',
          tag: 'ul',
          children: [
            {
              type: 'listitem',
              children: [
                { type: 'text', text: 'alpha' },
                { type: 'tab' },
                { type: 'text', text: 'beta' },
                { type: 'contextScopeItemMention', version: 1 }
              ]
            },
            {
              type: 'listitem',
              children: [
                {
                  type: 'list',
                  listType: 'bullet',
                  tag: 'ul',
                  children: [{ type: 'listitem', children: [{ type: 'text', text: 'gamma' }] }]
                }
              ]
            }
          ]
        },
        {
          type: 'list',
          listType: 'number',
          tag: 'ol',
          start: 3,
          children: [
            { type: 'listitem', children: [{ type: 'text', text: 'first' }] },
            {
              type: 'listitem',
              children: [
                {
                  type: 'list',
                  listType: 'number',
                  tag: 'ol',
                  start: 1,
                  children: [{ type: 'listitem', children: [{ type: 'text', text: 'nested one' }] }]
                }
              ]
            },
            { type: 'listitem', children: [{ type: 'text', text: 'second' }] }
          ]
        },
        {
          type: 'list',
          listType: 'check',
          tag: 'ul',
          children: [
            { type: 'listitem', checked: true, children: [{ type: 'text', text: 'done' }] },
            { type: 'listitem', checked: false, children: [{ type: 'text', text: 'todo' }] }
          ]
        },
        {
          type: 'quote',
          children: [
            { type: 'text', text: 'quoted' },
            { type: 'linebreak' },
            { type: 'text', text: 'second line' }
          ]
        }
      ]
    }
  });
  const expected = '## Plan\n- alpha\tbeta\n  - gamma\n3. first\n  1. nested one\n4. second\n- [x] done\n- [ ] todo\n> quoted\n> second line';
  assert.equal(extractUi.adapter.readComposerDraft(extractUi.composer.editor, { includeSnapshot: false }).text, expected);
  assert.equal(extractUi.adapter.readComposerDraft(extractUi.composer.editor).text, expected);
  extractUi.update('ignored');
  extractUi.runTimer(400);
  extractUi.runTimer(1500);
  assert.equal(extractUi.diskText('conv:conv-a'), expected);
  extractUi.dispose();

  const ui = createDraftHarness(t, { realDraftReader: true });
  ui.boot();
  ui.setLexicalJson({
    root: {
      type: 'root',
      children: [
        {
          type: 'list',
          listType: 'bullet',
          tag: 'ul',
          children: [
            {
              type: 'listitem',
              children: [
                { type: 'text', text: 'top' },
                {
                  type: 'list',
                  listType: 'bullet',
                  tag: 'ul',
                  children: [{ type: 'listitem', children: [{ type: 'text', text: 'nested' }] }]
                }
              ]
            },
            { type: 'listitem', children: [{ type: 'text', text: 'star' }] }
          ]
        }
      ]
    }
  });
  ui.update('ignored');
  ui.fire('keydown', { key: 'Enter' });
  ui.setLexicalJson({ root: { type: 'root', children: [] } });
  ui.update('');
  const sent = ui.send('conv-a', [{ chunk: { case: 'text', value: '- top\n   - nested\n* star' } }]);
  sent.resolve({});
  await sent.promise;
  assert.equal(ui.localText('conv:conv-a'), undefined);
  assert.equal(ui.diskText('conv:conv-a'), undefined);
  ui.advance(120001);
  await ui.refresh();
  assert.equal(ui.disk.list()['conv:conv-a'], undefined);
  assert.equal(ui.composer.card.notice, undefined);
});

test('composer-drafts matches compact mentions, Markdown bullet markers, and innerText list fallbacks without marker-only false positives', async t => {
  const mentionUi = createDraftHarness(t, {
    lexicalItems: items => JSON.stringify({
      root: {
        type: 'root',
        children: [{
          type: 'paragraph',
          children: items.map(item => item.chunk.case === 'text'
            ? { type: 'text', text: item.chunk.value }
            : { type: 'mention', mentionName: '[cost.md]' })
        }]
      }
    })
  });
  mentionUi.boot();
  mentionUi.update('修改，然后');
  mentionUi.fire('keydown', { key: 'Enter' });
  mentionUi.update('');
  const mentionSend = mentionUi.send('conv-a', [
    { chunk: { case: 'text', value: '修改' } },
    { chunk: { case: 'item', value: { scopeItem: { case: 'file', value: { absoluteUri: 'file:///cost.md' } } } } },
    { chunk: { case: 'text', value: '，然后' } }
  ]);
  mentionSend.resolve({});
  await mentionSend.promise;
  assert.equal(mentionUi.localText('conv:conv-a'), undefined);
  assert.equal(mentionUi.diskText('conv:conv-a'), undefined);
  mentionUi.advance(120001);
  await mentionUi.refresh();
  assert.equal(mentionUi.composer.card.notice, undefined);

  const markerUi = createDraftHarness(t);
  markerUi.boot();
  markerUi.update('- first\n- second');
  markerUi.fire('keydown', { key: 'Enter' });
  markerUi.update('');
  const markerSend = markerUi.send('conv-a', '* first\n* second');
  markerSend.resolve({});
  await markerSend.promise;
  assert.equal(markerUi.localText('conv:conv-a'), undefined);
  assert.equal(markerUi.diskText('conv:conv-a'), undefined);
  markerUi.advance(120001);
  await markerUi.refresh();
  assert.equal(markerUi.composer.card.notice, undefined);

  const dashUi = createDraftHarness(t);
  dashUi.boot();
  dashUi.update('-');
  dashUi.fire('keydown', { key: 'Enter' });
  dashUi.update('');
  const dashSend = dashUi.send('conv-a', '*');
  dashSend.resolve({});
  await dashSend.promise;
  assert.equal(dashUi.diskText('conv:conv-a'), '-');
  dashUi.advance(120001);
  await dashUi.refresh();
  assert.equal(dashUi.disk.list()['conv:conv-a']?.text, '-');
  assert.equal(dashUi.disk.list()['conv:conv-a']?.unconfirmed, true);
  assert.match(dashUi.composer.card.notice?.textContent || '', /无法确认/);

  const domUi = createDraftHarness(t, { hasLexical: false });
  domUi.boot();
  domUi.update('item one\n    nested item');
  domUi.fire('keydown', { key: 'Enter' });
  domUi.update('');
  const domSend = domUi.send('conv-a', '- item one\n   - nested item');
  domSend.resolve({});
  await domSend.promise;
  assert.equal(domUi.localText('conv:conv-a'), undefined);
  assert.equal(domUi.diskText('conv:conv-a'), undefined);
  domUi.advance(120001);
  await domUi.refresh();
  assert.equal(domUi.composer.card.notice, undefined);
});

test('composer-drafts isolates cross-conversation sends and ignores side-question surfaces', async t => {
  const crossUi = createDraftHarness(t);
  crossUi.boot();
  crossUi.update('cross conversation follow-up');
  crossUi.fire('keydown', { key: 'Enter' });
  crossUi.update('');
  const crossSend = crossUi.send('conv-side', 'cross conversation follow-up');
  crossSend.resolve({});
  await crossSend.promise;
  assert.equal(crossUi.localText('conv:conv-a'), undefined);
  assert.equal(crossUi.diskText('conv:conv-a'), undefined);
  crossUi.advance(120001);
  await crossUi.refresh();
  assert.equal(crossUi.disk.list()['conv:conv-a'], undefined);
  assert.equal(crossUi.composer.card.notice, undefined);

  const failedUi = createDraftHarness(t);
  failedUi.boot();
  failedUi.update('failed cross conversation');
  failedUi.fire('keydown', { key: 'Enter' });
  failedUi.update('');
  const failedSend = failedUi.send('conv-side', 'failed cross conversation');
  failedSend.reject(new Error('network down'));
  await assert.rejects(failedSend.promise, /network down/);
  assert.equal(failedUi.localText('conv:conv-a'), 'failed cross conversation');
  assert.equal(failedUi.diskText('conv:conv-a'), 'failed cross conversation');

  const switchingUi = createDraftHarness(t);
  switchingUi.boot();
  switchingUi.update('same text');
  switchingUi.fire('keydown', { key: 'Enter' });
  switchingUi.update('');
  switchingUi.setRoute('/c/conv-b');
  await switchingUi.refresh();
  switchingUi.runTimer(350);
  switchingUi.update('same text');
  switchingUi.fire('keydown', { key: 'Enter' });
  switchingUi.update('');
  const bSend = switchingUi.send('conv-b', 'same text');
  bSend.resolve({});
  await bSend.promise;
  assert.equal(switchingUi.localText('conv:conv-b'), undefined);
  assert.equal(switchingUi.diskText('conv:conv-b'), undefined);
  assert.equal(switchingUi.localText('conv:conv-a'), 'same text');
  assert.equal(switchingUi.diskText('conv:conv-a'), 'same text');
  switchingUi.advance(120001);
  await switchingUi.refresh();
  assert.equal(switchingUi.disk.list()['conv:conv-a']?.text, 'same text');
  assert.equal(switchingUi.disk.list()['conv:conv-a']?.unconfirmed, true);

  for (const sideQuestion of ['[data-side-question="true"]', '[data-testid="side-question-popover"]']) {
    const sideUi = createDraftHarness(t, { sideQuestion });
    sideUi.boot();
    sideUi.update('side question draft', { dom: true });
    sideUi.runTimer(400);
    sideUi.runTimer(1500);
    assert.equal(sideUi.localText('conv:conv-a'), undefined);
    assert.equal(sideUi.diskText('conv:conv-a'), undefined);
    sideUi.fire('keydown', { key: 'Enter' });
    sideUi.update('');
    sideUi.advance(120001);
    await sideUi.refresh();
    assert.equal(sideUi.composer.card.notice, undefined);
  }
});
