import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { buildCompatNoticeCopy, compatNoticeExpression, compatNoticeSyncExpression, disposeCompatNoticeExpression } from '../lib/native-compat-notice.mjs';
import { SUPPORTED_LANGUAGES, getLocalePack } from '../lib/locales/index.mjs';
import { createSettingsStore } from '../lib/settings.mjs';
import { createUpdateCheckStore } from '../lib/updates.mjs';
import { createCompatibilityRecoveryCoordinator } from '../lib/update-manager.mjs';
import { nativeBundleHash, nativeSource, startNativeIntegration } from '../lib/native-host.mjs';

const pkgVersion = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const FORBIDDEN_DOT = /[\u00b7\u2022\u2027\u30fb]/u;
const COMPAT_ERROR = 'Antigravity compatibility: Sy (missing); HC (missing)';

const settle = async (times = 4) => {
  for (let i = 0; i < times; i++) await new Promise(resolve => setImmediate(resolve));
};

class FakeNode {
  constructor(tag, ownerDocument) {
    this.nodeType = 1;
    this.tagName = String(tag || 'DIV').toUpperCase();
    this.nodeName = this.tagName;
    this.ownerDocument = ownerDocument;
    this.attributes = new Map();
    this.dataset = {};
    this.style = {};
    this.childNodes = [];
    this.parentElement = null;
    this.isConnected = false;
    this.listeners = [];
    this.disabled = false;
    this.hidden = false;
    this.value = '';
    this._text = '';
  }
  get className() { return this.attributes.get('class') || ''; }
  get firstChild() { return this.childNodes[0] || null; }
  get children() { return this.childNodes.filter(node => node.nodeType === 1); }
  get textContent() {
    if (this.childNodes.length) return this.childNodes.map(node => node.textContent).join('');
    return this._text;
  }
  set textContent(value) {
    this.childNodes = [];
    this._text = String(value ?? '');
  }
  setAttribute(name, value) {
    const text = String(value);
    this.attributes.set(name, text);
    if (name.startsWith('data-')) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      this.dataset[key] = text;
    }
  }
  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) {
    this.attributes.delete(name);
    if (name.startsWith('data-')) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      delete this.dataset[key];
    }
  }
  appendChild(child) {
    if (!child) return child;
    if (child.parentElement) child.parentElement.removeChild(child);
    child.parentElement = this;
    setConnectedTree(child, this.isConnected);
    this.childNodes.push(child);
    return child;
  }
  removeChild(child) {
    const index = this.childNodes.indexOf(child);
    if (index >= 0) {
      this.childNodes.splice(index, 1);
      child.parentElement = null;
      setConnectedTree(child, false);
    }
    return child;
  }
  remove() {
    if (this.parentElement) this.parentElement.removeChild(this);
    else setConnectedTree(this, false);
  }
  addEventListener(type, handler) {
    this.listeners.push({ type, handler });
  }
  click() {
    for (const listener of [...this.listeners]) {
      if (listener.type === 'click') listener.handler({ target: this, preventDefault() {} });
    }
  }
  querySelectorAll(selector) {
    const results = [];
    const walk = node => {
      for (const child of node.childNodes) {
        if (child.nodeType !== 1) continue;
        if (matchesSelector(child, selector)) results.push(child);
        walk(child);
      }
    };
    walk(this);
    return results;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

function setConnectedTree(node, connected) {
  node.isConnected = connected;
  for (const child of node.childNodes || []) setConnectedTree(child, connected);
}

function matchesSelector(element, selector) {
  let rest = String(selector || '').trim();
  if (!rest) return false;
  if (rest === '*') return true;
  const tag = /^([a-zA-Z][a-zA-Z0-9-]*)/.exec(rest);
  if (tag) {
    if (element.tagName !== tag[1].toUpperCase()) return false;
    rest = rest.slice(tag[0].length);
  }
  while (rest.length) {
    if (rest[0] === '[') {
      const end = rest.indexOf(']');
      if (end < 0) return false;
      const inside = rest.slice(1, end);
      const eq = inside.indexOf('=');
      if (eq < 0) {
        if (!element.attributes.has(inside)) return false;
      } else {
        const name = inside.slice(0, eq);
        let expected = inside.slice(eq + 1).trim();
        if ((expected.startsWith('"') && expected.endsWith('"')) || (expected.startsWith("'") && expected.endsWith("'"))) {
          expected = expected.slice(1, -1);
        }
        if (element.getAttribute(name) !== expected) return false;
      }
      rest = rest.slice(end + 1);
      continue;
    }
    return false;
  }
  return true;
}

function createRenderer({
  onHost,
  fakeIntervals = false,
  clipboard = true,
  execCommand = true,
  silent = false,
  setCredentials = true
} = {}) {
  const document = {
    nodeType: 9,
    head: null,
    body: null,
    documentElement: null,
    title: 'Antigravity',
    activeElement: null,
    createElement(tag) { return new FakeNode(tag, document); },
    querySelector(selector) { return document.documentElement.querySelector(selector); },
    querySelectorAll(selector) { return document.documentElement.querySelectorAll(selector); }
  };
  const root = new FakeNode('html', document);
  root.isConnected = true;
  const head = new FakeNode('head', document);
  const body = new FakeNode('body', document);
  document.head = head;
  document.body = body;
  document.documentElement = root;
  root.appendChild(head);
  root.appendChild(body);
  const copiedTexts = [];
  let execCommandCopyValue = '';
  document.execCommand = command => {
    if (command !== 'copy') return false;
    if (!execCommand) return false;
    const areas = root.querySelectorAll('textarea');
    execCommandCopyValue = areas.length ? areas[areas.length - 1].value : '';
    if (copyCallback) copyCallback(execCommandCopyValue);
    return true;
  };
  let copyCallback = null;
  const intervals = new Map();
  let nextIntervalId = 1;
  const intervalApi = fakeIntervals
    ? {
        setInterval(handler, ms) {
          const id = nextIntervalId++;
          intervals.set(id, { handler, ms });
          return id;
        },
        clearInterval(id) { intervals.delete(id); }
      }
    : { setInterval, clearInterval };
  const hostCalls = [];
  const navigator = {
    userAgent: 'Mozilla/5.0 Antigravity/2.41.1',
    ...(clipboard ? { clipboard: { writes: copiedTexts, async writeText(text) { copiedTexts.push(text); } } } : {})
  };
  const context = {
    console: silent ? { log() {}, warn() {}, error() {} } : console,
    document,
    location: { origin: 'http://127.0.0.1:41997', href: 'http://127.0.0.1:41997/workspace', pathname: '/workspace' },
    navigator,
    setTimeout,
    clearTimeout,
    setInterval: intervalApi.setInterval,
    clearInterval: intervalApi.clearInterval,
    URL,
    Date,
    Math,
    JSON,
    Promise,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Error,
    RegExp,
    __agyPowertoolsHost(raw) {
      const message = JSON.parse(raw);
      hostCalls.push(message);
      if (onHost) onHost(message, context);
    }
  };
  if (setCredentials) {
    context.window = context;
    context.top = context;
    context.globalThis = context;
  }
  if (silent) {
    context.ReactDOM = { createRoot() {} };
    context.createFileRoute = () => () => ({});
  }
  vm.createContext(context);
  const query = selector => root.querySelector(selector);
  const byTestId = id => query(`[data-testid="${id}"]`);
  return {
    context,
    root,
    document,
    body,
    head,
    hostCalls,
    copiedTexts,
    intervals,
    query,
    byTestId,
    get notice() { return context.__agyCompatNotice; },
    get execCommandCopyValue() { return execCommandCopyValue; },
    setCopyCallback(fn) { copyCallback = fn; },
    evaluate(expression) { return vm.runInContext(expression, context); },
    async tickIntervals() {
      for (const { handler } of [...intervals.values()]) handler();
      await settle();
    }
  };
}

function renderNotice(payload, options = {}) {
  const renderer = createRenderer(options);
  const result = renderer.evaluate(compatNoticeExpression(payload));
  return { ...renderer, result, notice: renderer.context.__agyCompatNotice };
}

function basePayload(overrides = {}) {
  return {
    pluginVersion: '2.20.6',
    clientVersion: '2.41.1',
    compatibilityError: COMPAT_ERROR,
    language: 'zh-CN',
    updateCheck: {
      status: 'available',
      version: '2.20.7',
      channel: 'stable',
      releaseUrl: 'https://github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.20.7',
      canInstall: true,
      dismissedVersion: '',
      checkedAtMs: 100
    },
    updateState: { status: 'idle', version: '', error: '' },
    ...overrides
  };
}

test('buildCompatNoticeCopy localizes shared labels, title, guidance, close, and progress across all 13 languages without middle dots', () => {
  assert.equal(SUPPORTED_LANGUAGES.length, 13);
  const requiredKeys = [
    'title', 'titleFallback', 'desc', 'details', 'close',
    'copyDiag', 'copiedDiag', 'checkUpdate', 'checkingUpdate',
    'installUpdate', 'installUpdateEmpty', 'updating', 'openDownload',
    'upToDateCompat', 'available', 'availableEmpty',
    'checkFailed', 'rateLimited', 'noRelease', 'pollDisconnected'
  ];
  const progressKeys = ['preparing', 'downloading', 'verifying', 'installing', 'completed', 'rolled-back', 'failed'];
  for (const language of SUPPORTED_LANGUAGES) {
    const copy = buildCompatNoticeCopy(language);
    for (const key of requiredKeys) {
      assert.equal(typeof copy[key], 'string', `${language}: ${key}`);
      assert.ok(copy[key].trim(), `${language}: empty ${key}`);
    }
    for (const key of progressKeys) {
      assert.equal(typeof copy.progress[key], 'string', `${language}: progress.${key}`);
      assert.ok(copy.progress[key].trim(), `${language}: empty progress.${key}`);
    }
    assert.equal(copy.title.includes('{clientVersion}'), false, language);
    assert.equal(copy.title.includes('{pluginVersion}'), false, language);
    assert.equal(copy.titleFallback.includes('{clientVersion}'), false, language);
    assert.equal(copy.titleFallback.includes('{pluginVersion}'), false, language);
    assert.match(copy.installUpdate, /\{version\}/, language);
    assert.match(copy.available, /\{version\}/, language);
    assert.ok(copy.desc.includes('Plugins -> Powertools'), `${language}: guidance must reference Plugins -> Powertools`);
    assert.equal(FORBIDDEN_DOT.test(JSON.stringify(copy)), false, `${language}: forbidden middle dot`);
    if (getLocalePack(language)) {
      const sidecar = getLocalePack(language).sidecar;
      assert.equal(copy.copyDiag, sidecar.copyDiag, language);
      assert.equal(copy.copiedDiag, sidecar.copiedDiag, language);
      assert.equal(copy.checkUpdate, sidecar.checkUpdate, language);
      assert.equal(copy.checkingUpdate, sidecar.checkingUpdate, language);
      assert.equal(copy.installUpdate, sidecar.installUpdate, language);
      assert.equal(copy.upToDateCompat, sidecar.upToDateCompat, language);
      assert.equal(copy.available, sidecar.available, language);
      assert.equal(copy.noRelease, sidecar.noRelease, language);
      for (const key of progressKeys) {
        assert.equal(copy.progress[key], sidecar.progress[key], `${language}: progress.${key}`);
      }
      assert.notEqual(copy.title, buildCompatNoticeCopy('en').title, language);
      assert.notEqual(copy.desc, buildCompatNoticeCopy('en').desc, language);
      assert.notEqual(copy.details, buildCompatNoticeCopy('en').details, language);
      assert.notEqual(copy.close, buildCompatNoticeCopy('en').close, language);
      assert.notEqual(copy.pollDisconnected, buildCompatNoticeCopy('en').pollDisconnected, language);
    }
  }
  const zh = buildCompatNoticeCopy('zh-CN');
  assert.equal(zh.title, 'Powertools 暂不兼容当前版本');
  assert.equal(zh.titleFallback, 'Powertools 暂不兼容当前版本');
  assert.equal(zh.details, '诊断详情');
  assert.equal(zh.close, '关闭');
  assert.ok(zh.desc.includes('Plugins -> Powertools'));
  const en = buildCompatNoticeCopy('en');
  assert.equal(en.title, 'Powertools needs an update');
  assert.equal(en.titleFallback, 'Powertools needs an update');
  assert.equal(en.details, 'Diagnostic details');
  assert.equal(en.close, 'Close');
  assert.ok(en.desc.includes('Plugins -> Powertools'));
  const tw = buildCompatNoticeCopy('zh-TW');
  assert.notEqual(tw.title, zh.title);
  assert.ok(tw.title.includes('Powertools'));
  assert.equal(tw.details, '診斷詳情');
  assert.ok(tw.desc.includes('Plugins -> Powertools'));
  assert.equal(tw.close, '關閉');
  assert.equal(buildCompatNoticeCopy('unsupported-language').title, en.title);
  const source = readFileSync(new URL('../lib/native-compat-notice.mjs', import.meta.url), 'utf8');
  assert.equal(FORBIDDEN_DOT.test(source), false, 'lib/native-compat-notice.mjs must not contain forbidden middle dots');
  const expression = compatNoticeExpression(basePayload());
  assert.equal(FORBIDDEN_DOT.test(expression), false, 'notice expression must not contain forbidden middle dots');
  assert.equal(expression.includes('innerHTML'), false);
  assert.equal(/\bReact\b/.test(expression), false);
  assert.equal(/\bTanStack\b/.test(expression), false);
});

test('compatNoticeExpression defensively no-ops without throwing when window or DOM is unavailable', () => {
  const payload = basePayload();
  const expression = compatNoticeExpression(payload);
  const noWindow = vm.createContext({});
  assert.equal(vm.runInContext(expression, noWindow), false);
  assert.equal(noWindow.__agyCompatNotice, undefined);

  const wrongTop = vm.createContext({ window: { top: null } });
  assert.equal(vm.runInContext(expression, wrongTop), false);

  const noDocument = vm.createContext({});
  noDocument.window = noDocument;
  noDocument.top = noDocument;
  vm.createContext(noDocument);
  assert.equal(vm.runInContext(expression, noDocument), false);

  const badCreate = vm.createContext({});
  badCreate.window = badCreate;
  badCreate.top = badCreate;
  badCreate.document = { createElement: null, body: { appendChild() {} } };
  vm.createContext(badCreate);
  assert.equal(vm.runInContext(expression, badCreate), false);

  const noBody = vm.createContext({});
  noBody.window = noBody;
  noBody.top = noBody;
  noBody.document = { createElement() { return {}; }, body: null };
  vm.createContext(noBody);
  assert.equal(vm.runInContext(expression, noBody), false);

  const badBody = vm.createContext({});
  badBody.window = badBody;
  badBody.top = badBody;
  badBody.document = { createElement() { return {}; }, body: { appendChild: null } };
  vm.createContext(badBody);
  assert.equal(vm.runInContext(expression, badBody), false);
  assert.equal(badBody.__agyCompatNotice, undefined);
});

test('renderer renders the floating fallback card with required attributes, styles, versioned title, guidance, error text, feedback, and localized copy', async () => {
  const renderer = renderNotice(basePayload());
  assert.equal(renderer.result, true);
  const notice = renderer.notice;
  assert.ok(notice);
  assert.equal(notice.isMounted(), true);
  assert.equal(notice.isDismissed(), false);
  const root = renderer.byTestId('agy-compat-fallback-notice');
  assert.ok(root);
  assert.equal(root.getAttribute('data-agy-powertools-root'), 'compat-fallback-notice');
  assert.equal(root.getAttribute('role'), 'status');
  const style = root.getAttribute('style');
  for (const token of [
    'var(--card, #1e1e1e)',
    'var(--border, rgba(127,127,127,0.28))',
    'var(--foreground, #f3f4f6)',
    'var(--muted-foreground, #9ca3af)',
    'var(--secondary, rgba(127,127,127,0.16))',
    'var(--primary, #2563eb)',
    'var(--primary-foreground, #ffffff)',
    'var(--error, #dc2626)',
    'var(--success, #16a34a)',
    'z-index:9150',
    '-webkit-app-region:no-drag',
    'app-region:no-drag'
  ]) {
    assert.ok(style.includes(token), `host style missing ${token}`);
  }
  const text = root.textContent;
  assert.ok(text.includes('Powertools 暂不兼容当前版本'));
  assert.ok(text.includes('Plugins -> Powertools'));
  const metaText = renderer.byTestId('agy-compat-notice-meta').textContent;
  assert.ok(metaText.includes('Antigravity 2.41.1'));
  assert.ok(metaText.includes('Powertools v2.20.6'));
  const diagToggle = renderer.byTestId('agy-compat-notice-diag-toggle');
  assert.equal(diagToggle.getAttribute('aria-expanded'), 'false');
  assert.equal(renderer.byTestId('agy-compat-notice-error').style.display, 'none');
  diagToggle.click();
  assert.equal(diagToggle.getAttribute('aria-expanded'), 'true');
  assert.equal(renderer.byTestId('agy-compat-notice-error').style.display, '');
  assert.equal(renderer.byTestId('agy-compat-notice-error').textContent, COMPAT_ERROR);
  assert.ok(renderer.byTestId('agy-compat-notice-feedback').textContent.includes('v2.20.7'));
  const close = renderer.byTestId('agy-compat-notice-close');
  assert.equal(close.textContent, '×');
  assert.equal(close.getAttribute('aria-label'), '关闭');
  assert.equal(close.getAttribute('title'), '关闭');
  assert.ok(renderer.byTestId('agy-compat-notice-install'));
  assert.equal(renderer.byTestId('agy-compat-notice-install').textContent, '立即更新到 v2.20.7');
  assert.equal(renderer.byTestId('agy-compat-notice-download'), null);
  assert.equal(renderer.byTestId('agy-compat-notice-check').textContent, '检查插件更新');
  assert.equal(renderer.byTestId('agy-compat-notice-copy-diag').textContent, '复制诊断信息');

  // Without clientVersion the meta pills show only the plugin version.
  const fallback = renderNotice(basePayload({ clientVersion: '', language: 'en' }));
  assert.ok(fallback.byTestId('agy-compat-fallback-notice').textContent.includes('Powertools needs an update'));
  assert.ok(fallback.byTestId('agy-compat-notice-meta').textContent.includes('Powertools v2.20.6'));
  assert.equal(fallback.byTestId('agy-compat-notice-meta').textContent.includes('Antigravity '), false);
  assert.ok(fallback.byTestId('agy-compat-notice-feedback').textContent.includes('Version v2.20.7 is available'));

  // Re-syncing an existing notice switches language in place.
  const firstNotice = renderer.context.__agyCompatNotice;
  renderer.evaluate(compatNoticeExpression(basePayload({ language: 'ja' })));
  assert.equal(renderer.context.__agyCompatNotice, firstNotice);
  assert.ok(renderer.byTestId('agy-compat-fallback-notice').textContent.includes('Powertools の更新が必要です'));
  assert.ok(renderer.byTestId('agy-compat-fallback-notice').textContent.includes('Plugins -> Powertools'));
  assert.equal(renderer.byTestId('agy-compat-notice-close').getAttribute('aria-label'), '閉じる');
});

test('updateCheck snapshot feedback prioritizes rate-limited, no-release, and error over the checkedAtMs up-to-date fallback', () => {
  const zh = buildCompatNoticeCopy('zh-CN');
  const cases = [
    ['rate-limited', zh.rateLimited],
    ['no-release', zh.noRelease],
    ['error', zh.checkFailed]
  ];
  for (const [status, expected] of cases) {
    const renderer = renderNotice(basePayload({
      updateCheck: {
        status,
        version: '',
        channel: 'stable',
        releaseUrl: '',
        canInstall: false,
        dismissedVersion: '',
        checkedAtMs: 123
      }
    }));
    const feedback = renderer.byTestId('agy-compat-notice-feedback');
    assert.equal(feedback.textContent, expected, status);
    assert.notEqual(feedback.textContent, zh.upToDateCompat, status);
    renderer.evaluate(disposeCompatNoticeExpression());
  }
  const current = renderNotice(basePayload({
    updateCheck: {
      status: 'current',
      version: '2.20.6',
      channel: 'stable',
      releaseUrl: '',
      canInstall: false,
      dismissedVersion: '',
      checkedAtMs: 123
    }
  }));
  assert.equal(current.byTestId('agy-compat-notice-feedback').textContent, zh.upToDateCompat);
  current.evaluate(disposeCompatNoticeExpression());
});

test('copy diagnostic uses clipboard, falls back to textarea + execCommand, and switches label temporarily', async () => {
  const renderer = renderNotice(basePayload());
  renderer.byTestId('agy-compat-notice-copy-diag').click();
  await settle();
  assert.deepEqual(renderer.copiedTexts, [
    'Powertools v2.20.6 / Antigravity 2.41.1 / Antigravity compatibility: Sy (missing); HC (missing)'
  ]);
  assert.equal(renderer.byTestId('agy-compat-notice-copy-diag').textContent, '已复制诊断信息');
  renderer.evaluate(disposeCompatNoticeExpression());

  const fallback = renderNotice(basePayload({ clientVersion: '' }), { clipboard: false });
  let copied = '';
  fallback.setCopyCallback(text => { copied = text; });
  fallback.byTestId('agy-compat-notice-copy-diag').click();
  await settle();
  assert.equal(copied, 'Powertools v2.20.6 / Antigravity unknown / Antigravity compatibility: Sy (missing); HC (missing)');
  assert.equal(fallback.byTestId('agy-compat-notice-copy-diag').textContent, '已复制诊断信息');
  assert.equal(fallback.body.querySelectorAll('textarea').length, 0);
  fallback.evaluate(disposeCompatNoticeExpression());
});

test('check updates button calls update.check, disables while checking, and renders available, current, rate-limited, no-release, and error feedback', async () => {
  let reply = { status: 'available', version: '2.20.8', canInstall: true, releaseUrl: 'https://github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.20.8' };
  let deferredResolve = null;
  const renderer = renderNotice(basePayload({
    updateCheck: { status: 'idle', version: '', canInstall: false, releaseUrl: '', dismissedVersion: '', checkedAtMs: 0 }
  }), {
    onHost(message, context) {
      if (message.method !== 'update.check') return;
      if (deferredResolve === 'manual') {
        deferredResolve = reply => context.__agyPowertoolsReceive?.(message.id, reply);
        return;
      }
      context.__agyPowertoolsReceive?.(message.id, reply);
    }
  });
  assert.equal(renderer.byTestId('agy-compat-notice-feedback').getAttribute('style').includes('display:none'), true);
  deferredResolve = 'manual';
  renderer.byTestId('agy-compat-notice-check').click();
  const checkButton = renderer.byTestId('agy-compat-notice-check');
  assert.equal(checkButton.disabled, true);
  assert.equal(checkButton.textContent, '正在检查更新…');
  const request = renderer.hostCalls.find(call => call.method === 'update.check');
  assert.ok(request);
  assert.equal(request.clientVersion, '2.41.1');
  assert.ok(Number.isInteger(request.id));
  const deliver = deferredResolve;
  deferredResolve = null;
  deliver(reply);
  await settle();
  assert.equal(renderer.byTestId('agy-compat-notice-check').disabled, false);
  assert.equal(renderer.byTestId('agy-compat-notice-check').textContent, '检查插件更新');
  assert.ok(renderer.byTestId('agy-compat-notice-feedback').textContent.includes('v2.20.8'));
  assert.equal(renderer.byTestId('agy-compat-notice-install').textContent, '立即更新到 v2.20.8');

  const cases = [
    [{ status: 'current', currentVersion: '2.20.6', version: '2.20.6' }, '已是当前最新版本'],
    [{ status: 'rate-limited' }, '检查次数过多'],
    [{ status: 'no-release' }, '暂未检测到可用正式版本'],
    [{ status: 'error' }, '检查更新失败'],
    [{ error: 'network down' }, '检查更新失败'],
    [{ error: '检查次数过多，请稍后重试', errorCode: 'RATE_LIMITED' }, '检查次数过多'],
    [{ status: 'available', version: '2.20.6', canInstall: false }, '已是当前最新版本']
  ];
  for (const [nextReply, expected] of cases) {
    reply = nextReply;
    renderer.byTestId('agy-compat-notice-check').click();
    await settle();
    assert.ok(renderer.byTestId('agy-compat-notice-feedback').textContent.includes(expected), `${JSON.stringify(nextReply)} => ${expected}`);
  }
  assert.equal(renderer.byTestId('agy-compat-notice-install'), null);

  // Chunked host reply reassembles and resolves; previous receivers stay chained and are restored on dispose.
  const chunked = createRenderer({
    onHost(message, context) {
      if (message.method !== 'update.check') return;
      const body = JSON.stringify({ status: 'available', version: '2.20.9', canInstall: true, releaseUrl: 'https://github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.20.9' });
      const split = Math.floor(body.length / 2);
      assert.equal(context.__agyPowertoolsReceiveChunk?.(message.id, 0, 2, body.slice(0, split)), 'ok');
      assert.equal(context.__agyPowertoolsReceiveChunk?.(message.id, 1, 2, body.slice(split)), 'ok');
    }
  });
  const previousReceiverCalls = [];
  const previousReceiver = (id, payload) => { previousReceiverCalls.push(['receive', id, payload]); };
  const previousChunk = (...args) => { previousReceiverCalls.push(['chunk', ...args]); return 'forwarded'; };
  chunked.context.__agyPowertoolsReceive = previousReceiver;
  chunked.context.__agyPowertoolsReceiveChunk = previousChunk;
  chunked.evaluate(compatNoticeExpression(basePayload({
    updateCheck: { status: 'idle', version: '', canInstall: false, releaseUrl: '', dismissedVersion: '', checkedAtMs: 0 }
  })));
  chunked.context.__agyPowertoolsReceive(2147483646, { unrelated: true });
  assert.equal(chunked.context.__agyPowertoolsReceiveChunk(2147483645, 0, 1, 'x'), 'forwarded');
  chunked.byTestId('agy-compat-notice-check').click();
  await settle();
  assert.ok(chunked.byTestId('agy-compat-notice-feedback').textContent.includes('v2.20.9'));
  assert.deepEqual(previousReceiverCalls.slice(0, 2), [['receive', 2147483646, { unrelated: true }], ['chunk', 2147483645, 0, 1, 'x']]);
  chunked.evaluate(disposeCompatNoticeExpression());
  assert.equal(chunked.context.__agyPowertoolsReceive, previousReceiver);
  assert.equal(chunked.context.__agyPowertoolsReceiveChunk, previousChunk);
  renderer.evaluate(disposeCompatNoticeExpression());
});

test('install update posts version and clientVersion, polls update.status every 900ms, shows live progress, and restores on completion', async () => {
  let statusReplies = [];
  const statusCalls = [];
  const renderer = renderNotice(basePayload(), {
    fakeIntervals: true,
    onHost(message, context) {
      if (message.method === 'update.install') {
        context.__agyPowertoolsReceive?.(message.id, { status: 'preparing', version: '2.20.7' });
      } else if (message.method === 'update.status') {
        statusCalls.push(message);
        const reply = statusReplies.shift() || { status: 'completed', version: '2.20.7' };
        context.__agyPowertoolsReceive?.(message.id, reply);
      }
    }
  });
  statusReplies = [
    { status: 'downloading', version: '2.20.7' },
    { status: 'verifying', version: '2.20.7' },
    { status: 'installing', version: '2.20.7' },
    { status: 'completed', version: '2.20.7' }
  ];
  renderer.byTestId('agy-compat-notice-install').click();
  await settle();
  const installCall = renderer.hostCalls.find(call => call.method === 'update.install');
  assert.ok(installCall);
  assert.equal(installCall.version, '2.20.7');
  assert.equal(installCall.clientVersion, '2.41.1');
  assert.equal(statusCalls.length, 1);
  assert.equal(renderer.intervals.size, 1);
  assert.equal([...renderer.intervals.values()][0].ms, 900);
  assert.equal(renderer.byTestId('agy-compat-notice-feedback').textContent, '正在下载安装包…');
  const dot = renderer.byTestId('agy-compat-fallback-notice').querySelector('span');
  assert.ok(dot.getAttribute('style').includes('var(--warning, #f59e0b)'));

  await renderer.tickIntervals();
  assert.equal(renderer.byTestId('agy-compat-notice-feedback').textContent, '正在校验 SHA-256…');
  await renderer.tickIntervals();
  assert.equal(renderer.byTestId('agy-compat-notice-feedback').textContent, '正在安装并启动新版本…');
  await renderer.tickIntervals();
  assert.equal(renderer.byTestId('agy-compat-notice-feedback').textContent, '更新完成，插件正在重新接入窗口…');
  assert.equal(renderer.intervals.size, 0);
  assert.equal(renderer.byTestId('agy-compat-notice-install'), null);
  assert.ok(dot.getAttribute('style').includes('var(--success, #16a34a)'));
  assert.equal(renderer.byTestId('agy-compat-notice-check').disabled, false);

  // Failed/rolled-back installs show error detail, stay retryable, and expose a safe download button.
  const failed = renderNotice(basePayload(), {
    fakeIntervals: true,
    onHost(message, context) {
      if (message.method === 'update.install') {
        context.__agyPowertoolsReceive?.(message.id, { status: 'preparing', version: '2.20.7' });
      } else if (message.method === 'update.status') {
        context.__agyPowertoolsReceive?.(message.id, { status: 'rolled-back', version: '2.20.7', error: 'worker crashed' });
      }
    }
  });
  failed.byTestId('agy-compat-notice-install').click();
  await settle(6);
  assert.ok(failed.byTestId('agy-compat-notice-feedback').textContent.includes('已自动回滚至旧版本'));
  assert.ok(failed.byTestId('agy-compat-notice-feedback').textContent.includes('(worker crashed)'));
  assert.ok(failed.byTestId('agy-compat-notice-install'));
  assert.ok(failed.byTestId('agy-compat-notice-download'));
  assert.equal(failed.intervals.size, 0);
  assert.ok(failed.byTestId('agy-compat-fallback-notice').querySelector('span').getAttribute('style').includes('var(--error, #dc2626)'));
  failed.evaluate(disposeCompatNoticeExpression());
  renderer.evaluate(disposeCompatNoticeExpression());
});

test('install handles VERSION_CHANGED, RATE_LIMITED, and generic host errors without leaving polling stuck', async () => {
  let checkReply = { status: 'available', version: '2.20.9', canInstall: true, releaseUrl: 'https://github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.20.9' };
  const versionChanged = renderNotice(basePayload(), {
    fakeIntervals: true,
    onHost(message, context) {
      if (message.method === 'update.install') {
        context.__agyPowertoolsReceive?.(message.id, {
          ok: false,
          status: 'failed',
          code: 'VERSION_CHANGED',
          error: '版本信息已变化，请重新检查',
          latest: { status: 'available', version: '2.20.8', canInstall: true, releaseUrl: 'https://github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.20.8' }
        });
      } else if (message.method === 'update.check') {
        context.__agyPowertoolsReceive?.(message.id, checkReply);
      }
    }
  });
  versionChanged.byTestId('agy-compat-notice-install').click();
  await settle();
  assert.ok(versionChanged.byTestId('agy-compat-notice-feedback').textContent.includes('v2.20.8'));
  assert.equal(versionChanged.byTestId('agy-compat-notice-install').textContent, '立即更新到 v2.20.8');
  versionChanged.evaluate(disposeCompatNoticeExpression());

  // Generic VERSION_CHANGED error (no latest) refreshes through update.check.
  const refresh = renderNotice(basePayload(), {
    fakeIntervals: true,
    onHost(message, context) {
      if (message.method === 'update.install') {
        context.__agyPowertoolsReceive?.(message.id, { error: '版本信息已变化，请重新检查', errorCode: 'VERSION_CHANGED' });
      } else if (message.method === 'update.check') {
        context.__agyPowertoolsReceive?.(message.id, checkReply);
      }
    }
  });
  refresh.byTestId('agy-compat-notice-install').click();
  await settle(6);
  assert.ok(refresh.hostCalls.some(call => call.method === 'update.check'));
  assert.ok(refresh.byTestId('agy-compat-notice-feedback').textContent.includes('v2.20.9'));
  refresh.evaluate(disposeCompatNoticeExpression());

  const limited = renderNotice(basePayload(), {
    fakeIntervals: true,
    onHost(message, context) {
      if (message.method === 'update.install') {
        context.__agyPowertoolsReceive?.(message.id, { error: '检查次数过多，请稍后重试', errorCode: 'RATE_LIMITED' });
      }
    }
  });
  limited.byTestId('agy-compat-notice-install').click();
  await settle();
  assert.ok(limited.byTestId('agy-compat-notice-feedback').textContent.includes('检查次数过多'));
  assert.equal(limited.byTestId('agy-compat-notice-install').textContent, '立即更新到 v2.20.7');
  assert.equal(limited.byTestId('agy-compat-notice-check').disabled, false);
  limited.evaluate(disposeCompatNoticeExpression());

  const failed = renderNotice(basePayload(), {
    fakeIntervals: true,
    onHost(message, context) {
      if (message.method === 'update.install') {
        context.__agyPowertoolsReceive?.(message.id, { error: 'worker launch failed' });
      }
    }
  });
  failed.byTestId('agy-compat-notice-install').click();
  await settle();
  assert.ok(failed.byTestId('agy-compat-notice-feedback').textContent.includes('更新失败'));
  assert.ok(failed.byTestId('agy-compat-notice-feedback').textContent.includes('worker launch failed'));
  assert.ok(failed.byTestId('agy-compat-notice-download'));
  failed.evaluate(disposeCompatNoticeExpression());
});

test('download button only allows strict https URLs without credentials and opens externally or via window.open', async () => {
  const opened = [];
  const renderer = renderNotice(basePayload({
    updateCheck: {
      status: 'available',
      version: '2.20.7',
      canInstall: false,
      releaseUrl: 'https://github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.20.7',
      dismissedVersion: '',
      checkedAtMs: 100
    }
  }));
  renderer.context.electronNative = {
    openExternal(url) {
      opened.push(['native', url]);
      return Promise.resolve();
    }
  };
  const download = renderer.byTestId('agy-compat-notice-download');
  assert.ok(download);
  assert.equal(renderer.byTestId('agy-compat-notice-install'), null);
  download.click();
  await settle();
  assert.deepEqual(opened, [['native', 'https://github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.20.7']]);

  // Falling back to window.open when electronNative is missing or rejects.
  renderer.context.electronNative = {
    openExternal() { return Promise.reject(new Error('blocked')); }
  };
  renderer.context.open = (...args) => { opened.push(['window', ...args]); };
  renderer.byTestId('agy-compat-notice-download').click();
  await settle();
  assert.deepEqual(opened.at(-1), [
    'window',
    'https://github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.20.7',
    '_blank',
    'noopener,noreferrer'
  ]);
  delete renderer.context.electronNative;
  renderer.byTestId('agy-compat-notice-download').click();
  assert.equal(opened.filter(item => item[0] === 'window').length, 2);

  const unsafeUrls = [
    'http://github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.20.7',
    'https://user:pass@github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.20.7',
    'https://user@github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.20.7',
    'javascript:alert(1)',
    '/releases/tag/v2.20.7',
    ''
  ];
  for (const releaseUrl of unsafeUrls) {
    renderer.evaluate(compatNoticeExpression(basePayload({
      updateCheck: {
        status: 'available',
        version: '2.20.7',
        canInstall: false,
        releaseUrl,
        dismissedVersion: '',
        checkedAtMs: 200
      }
    })));
    assert.equal(renderer.byTestId('agy-compat-notice-download'), null, `unsafe URL must be blocked: ${releaseUrl}`);
  }
  renderer.evaluate(disposeCompatNoticeExpression());
});

test('dismiss records baseKey/availableVersion, stays hidden for the same failure, and re-shows for a brand-new undismissed version', async () => {
  const renderer = renderNotice(basePayload({
    updateCheck: { status: 'current', version: '2.20.6', canInstall: false, releaseUrl: '', dismissedVersion: '', checkedAtMs: 100 }
  }));
  renderer.byTestId('agy-compat-notice-close').click();
  assert.equal(renderer.notice.isMounted(), false);
  assert.equal(renderer.notice.isDismissed(), true);
  assert.equal(renderer.byTestId('agy-compat-fallback-notice'), null);
  assert.deepEqual(JSON.parse(JSON.stringify(renderer.context.__agyCompatNoticeDismissed)), {
    baseKey: '2.20.6|2.41.1|Antigravity compatibility: Sy (missing); HC (missing)',
    availableVersion: ''
  });
  const samePayload = basePayload({
    updateCheck: { status: 'current', version: '2.20.6', canInstall: false, releaseUrl: '', dismissedVersion: '', checkedAtMs: 200 }
  });
  renderer.evaluate(compatNoticeExpression(samePayload));
  assert.equal(renderer.notice.isMounted(), false);
  assert.equal(renderer.notice.isDismissed(), true);
  assert.equal(renderer.byTestId('agy-compat-fallback-notice'), null);

  // A brand-new available version appears after dismissal.
  const newVersion = basePayload({
    updateCheck: {
      status: 'available',
      version: '2.20.7',
      canInstall: true,
      releaseUrl: 'https://github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.20.7',
      dismissedVersion: '',
      checkedAtMs: 300
    }
  });
  renderer.evaluate(compatNoticeExpression(newVersion));
  assert.equal(renderer.notice.isMounted(), true);
  assert.equal(renderer.notice.isDismissed(), false);
  assert.ok(renderer.byTestId('agy-compat-notice-install'));
  renderer.byTestId('agy-compat-notice-close').click();
  assert.deepEqual(JSON.parse(JSON.stringify(renderer.context.__agyCompatNoticeDismissed)), {
    baseKey: '2.20.6|2.41.1|Antigravity compatibility: Sy (missing); HC (missing)',
    availableVersion: '2.20.7'
  });
  renderer.evaluate(compatNoticeExpression(newVersion));
  assert.equal(renderer.notice.isMounted(), false);
  assert.equal(renderer.notice.isDismissed(), true);

  // Banner-dismissed versions never force the notice back open.
  renderer.evaluate(compatNoticeExpression(basePayload({
    updateCheck: {
      status: 'available',
      version: '2.20.8',
      canInstall: true,
      releaseUrl: 'https://github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.20.8',
      dismissedVersion: '2.20.8',
      checkedAtMs: 400
    }
  })));
  assert.equal(renderer.notice.isMounted(), false);
  renderer.evaluate(compatNoticeExpression(basePayload({
    updateCheck: {
      status: 'available',
      version: '2.20.9',
      canInstall: true,
      releaseUrl: 'https://github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.20.9',
      dismissedVersion: '2.20.8',
      checkedAtMs: 500
    }
  })));
  assert.equal(renderer.notice.isMounted(), true);

  // A different compatibility baseKey is not suppressed by the previous dismissal.
  renderer.byTestId('agy-compat-notice-close').click();
  renderer.evaluate(compatNoticeExpression(basePayload({
    clientVersion: '2.42.0',
    updateCheck: {
      status: 'available',
      version: '2.20.9',
      canInstall: true,
      releaseUrl: 'https://github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.20.9',
      dismissedVersion: '',
      checkedAtMs: 600
    }
  })));
  assert.equal(renderer.notice.isMounted(), true);
  renderer.evaluate(disposeCompatNoticeExpression());
});

test('host sync with an in-progress updateState starts status polling and shows live progress', async () => {
  const statusCalls = [];
  let deliverStatus = null;
  const renderer = renderNotice(basePayload({
    updateState: { status: 'preparing', version: '2.20.7', attemptId: 'compat-attempt', error: '' }
  }), {
    fakeIntervals: true,
    onHost(message, context) {
      if (message.method === 'update.status') {
        statusCalls.push(message);
        deliverStatus = reply => context.__agyPowertoolsReceive?.(message.id, reply);
      }
    }
  });
  await settle();
  assert.equal(renderer.byTestId('agy-compat-notice-feedback').textContent, '正在准备更新…');
  assert.equal(statusCalls.length, 1);
  assert.equal(renderer.intervals.size, 1);
  assert.equal(renderer.byTestId('agy-compat-notice-check').disabled, true);
  deliverStatus({ status: 'installing', version: '2.20.7' });
  await settle();
  assert.equal(renderer.byTestId('agy-compat-notice-feedback').textContent, '正在安装并启动新版本…');
  await renderer.tickIntervals();
  assert.equal(statusCalls.length, 2);
  deliverStatus({ status: 'completed', version: '2.20.7' });
  await settle();
  assert.equal(renderer.byTestId('agy-compat-notice-feedback').textContent, '更新完成，插件正在重新接入窗口…');
  assert.equal(renderer.intervals.size, 0);
  assert.ok(renderer.byTestId('agy-compat-fallback-notice').querySelector('span').getAttribute('style').includes('var(--success, #16a34a)'));
  renderer.evaluate(disposeCompatNoticeExpression());
});

test('dispose cleans up DOM, polling timers, pending RPCs, receiver wrappers, and the global instance while keeping dismissal state', async () => {
  const renderer = renderNotice(basePayload(), {
    fakeIntervals: true,
    onHost(message, context) {
      if (message.method === 'update.install') {
        context.__agyPowertoolsReceive?.(message.id, { status: 'preparing', version: '2.20.7' });
      }
    }
  });
  assert.equal(typeof renderer.context.__agyPowertoolsReceive, 'function');
  renderer.byTestId('agy-compat-notice-install').click();
  await settle();
  assert.equal(renderer.intervals.size, 1);
  const pendingBefore = renderer.context.__agyCompatNotice;
  assert.ok(pendingBefore);
  renderer.byTestId('agy-compat-notice-close').click();
  assert.ok(renderer.context.__agyCompatNoticeDismissed);
  renderer.evaluate(disposeCompatNoticeExpression());
  assert.equal(renderer.context.__agyCompatNotice, undefined);
  assert.equal(renderer.intervals.size, 0);
  assert.equal(renderer.byTestId('agy-compat-fallback-notice'), null);
  assert.ok(renderer.context.__agyCompatNoticeDismissed);
  // Dispose expression is safe to evaluate repeatedly and when no notice exists.
  assert.doesNotThrow(() => renderer.evaluate(disposeCompatNoticeExpression()));

  // Previous receiver chain is restored cleanly.
  const chained = createRenderer({
    onHost(message, context) {
      if (message.method === 'update.check') context.__agyPowertoolsReceive?.(message.id, { status: 'current' });
    }
  });
  const prev = () => {};
  chained.context.__agyPowertoolsReceive = prev;
  const prevChunk = () => 'prev';
  chained.context.__agyPowertoolsReceiveChunk = prevChunk;
  chained.evaluate(compatNoticeExpression(basePayload()));
  assert.notEqual(chained.context.__agyPowertoolsReceive, prev);
  assert.notEqual(chained.context.__agyPowertoolsReceiveChunk, prevChunk);
  chained.byTestId('agy-compat-notice-check').click();
  await settle();
  chained.evaluate(disposeCompatNoticeExpression());
  assert.equal(chained.context.__agyPowertoolsReceive, prev);
  assert.equal(chained.context.__agyPowertoolsReceiveChunk, prevChunk);
});

test('nativeSource and native-host wire notice disposal into finish, forceReload, and poll cleanup', () => {
  const hostSource = readFileSync(new URL('../lib/native-host.mjs', import.meta.url), 'utf8');
  assert.match(hostSource, /compatNoticeExpression/);
  assert.match(hostSource, /disposeCompatNoticeExpression/);
  assert.match(hostSource, /stop\.syncCompatNotice/);
  assert.ok(hostSource.includes("callBootHost('native.compatBlocked'"));
  const srcDir = mkdtempSync(join(tmpdir(), 'agy-compat-src-'));
  try {
    const source = nativeSource('http://127.0.0.1:41997', [], {
      dataDir: srcDir,
      settingsObj: { enabled: true, language: 'zh-CN' }
    });
    assert.ok(source.includes('globalThis.__agyCompatNotice?.dispose?.()'));
    assert.ok(source.includes("callBootHost('native.compatBlocked'"));
  } finally {
    rmSync(srcDir, { recursive: true, force: true });
  }
  const packageList = readFileSync(new URL('../lib/package.mjs', import.meta.url), 'utf8');
  assert.ok(packageList.includes("'lib/native-compat-notice.mjs'"));
  const mainSrc = readFileSync(new URL('../sidecars/inspector/main.mjs', import.meta.url), 'utf8');
  assert.ok(mainSrc.includes('stop.syncCompatNotice'));
  for (const rel of ['lib/native-compat-notice.mjs', 'lib/native-host.mjs', 'lib/update-manager.mjs', 'sidecars/inspector/main.mjs', 'tests/compat-notice.test.mjs']) {
    const content = readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
    assert.equal(FORBIDDEN_DOT.test(content), false, `${rel} must not contain forbidden middle dots`);
  }
});

function createIntegrationHarness({
  dir = mkdtempSync(join(tmpdir(), 'agy-compat-notice-e2e-')),
  initialSettings = { enabled: true, autoCheckUpdates: true, autoInstallUpdates: false, updateChannel: 'stable', language: 'zh-CN' },
  check = async ({ channel }) => ({ status: 'current', version: pkgVersion, channel, canInstall: false }),
  getUpdateStatus = async () => ({ status: 'idle' }),
  installUpdate = async ({ expectedVersion, attemptId }) => ({ status: 'preparing', version: expectedVersion, attemptId })
} = {}) {
  const portFile = join(dir, 'DevToolsActivePort');
  writeFileSync(portFile, '12458\n/devtools/browser/test\n');
  const settings = createSettingsStore(dir);
  settings.set(initialSettings);
  const checkCalls = [];
  const updateChecks = createUpdateCheckStore(dir, {
    check: async opts => {
      checkCalls.push(opts);
      return check(opts);
    }
  });
  updateChecks.setChannel(settings.get().updateChannel);
  const installCalls = [];
  const statuses = [];
  const recovery = createCompatibilityRecoveryCoordinator({
    currentVersion: pkgVersion,
    home: dir,
    settings,
    updateChecks,
    getUpdateStatus,
    installUpdate: async opts => {
      installCalls.push(opts);
      return installUpdate(opts);
    },
    onStatus: message => statuses.push(message)
  });
  const renderer = createRenderer({ silent: true });
  const origin = renderer.context.location.origin;
  const clients = [];
  const compatErrorEvents = [];
  const reportResults = [];
  let syncCompatCallsFromReport = 0;
  const originalFetch = globalThis.fetch;
  let comprehensionRecoveredCalls = 0;
  let stop = null;
  let pendingReport = Promise.resolve();
  const makeClient = () => {
    const eventListeners = [];
    const calls = [];
    const contextId = 1;
    const client = {
      calls,
      closed: false,
      closeListeners: [],
      socket: {
        addEventListener(type, handler) { client.closeListeners.push({ type, handler }); },
        close() { client.closed = true; }
      },
      onEvent(listener) { eventListeners.push(listener); },
      emit(event) { for (const listener of [...eventListeners]) listener(event); },
      emitBinding(raw) {
        let parsed = null;
        try { parsed = JSON.parse(raw); } catch {}
        if (parsed?.method === 'native.bridgeScope') {
          queueMicrotask(() => renderer.context.__agyPowertoolsReceive?.(parsed.id, { ok: true }));
          return;
        }
        client.emit({
          method: 'Runtime.bindingCalled',
          params: { name: '__agyPowertoolsHost', executionContextId: contextId, payload: raw }
        });
      },
      async send(method, params = {}) {
        calls.push({ method, params });
        if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'frame-1' } } };
        if (method === 'Runtime.enable') {
          client.emit({
            method: 'Runtime.executionContextCreated',
            params: { context: { id: contextId, origin, auxData: { isDefault: true, frameId: 'frame-1' } } }
          });
          return {};
        }
        if (method === 'Page.enable' || method === 'Runtime.addBinding') return {};
        if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'script-1' };
        if (method === 'Page.removeScriptToEvaluateOnNewDocument') return {};
        if (method === 'Runtime.releaseObject') return {};
        if (method === 'Runtime.evaluate') {
          try {
            let value = vm.runInContext(String(params.expression || ''), renderer.context);
            if (value && typeof value.then === 'function') value = await value;
            return { result: { value } };
          } catch (error) {
            return {
              exceptionDetails: {
                text: error?.message || String(error),
                exception: { description: error?.stack || String(error) }
              }
            };
          }
        }
        return {};
      }
    };
    renderer.context.__agyPowertoolsHost = raw => {
      queueMicrotask(() => client.emitBinding(raw));
    };
    clients.push(client);
    return client;
  };
  const target = {
    id: 'win-compat-notice',
    type: 'page',
    title: 'Antigravity',
    url: `${origin}/workspace`,
    webSocketDebuggerUrl: 'ws://127.0.0.1:12458/devtools/page/win-compat-notice'
  };
  const start = async () => {
    globalThis.fetch = async url => {
      if (String(url).includes('/json/list')) {
        return {
          ok: true,
          async json() { return [target]; }
        };
      }
      throw new Error(`unexpected fetch: ${url}`);
    };
    stop = startNativeIntegration({
      parseSessionData: () => ({}),
      portFile,
      dataDir: dir,
      home: dir,
      settings,
      updateChecks,
      getUpdateStatus,
      installUpdate: async opts => {
        installCalls.push(opts);
        return installUpdate(opts);
      },
      onStatus: message => statuses.push(message),
      onCompatibilityError(info) {
        compatErrorEvents.push(info);
        pendingReport = recovery.report(info).then(res => {
          reportResults.push(res);
          if (stop && res && res.action && res.action !== 'skip') {
            syncCompatCallsFromReport += 1;
            void stop.syncCompatNotice?.().catch(() => {});
          }
        }, () => {});
      },
      onCompatibilityRecovered() {
        comprehensionRecoveredCalls += 1;
        recovery.reset();
      },
      discover: async () => [],
      connect: async () => makeClient()
    });
    await stop.ready;
    return stop;
  };
  return {
    dir,
    portFile,
    settings,
    updateChecks,
    recovery,
    renderer,
    clients,
    compatErrorEvents,
    reportResults,
    statuses,
    checkCalls,
    installCalls,
    start,
    get stop() { return stop; },
    get pendingReport() { return pendingReport; },
    get recoveryCalls() { return comprehensionRecoveredCalls; },
    get syncCompatCallsFromReport() { return syncCompatCallsFromReport; },
    async waitFor(predicate, timeoutMs = 2500) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (predicate()) return true;
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      return predicate();
    },
    async cleanup() {
      recovery.dispose();
      try { await stop?.(); } catch {}
      globalThis.fetch = originalFetch;
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

test('end-to-end: default autoInstallUpdates=false shows the fallback notice immediately and pushes newly discovered updates into it', async t => {
  const h = createIntegrationHarness({
    initialSettings: { enabled: true, autoCheckUpdates: true, autoInstallUpdates: false, updateChannel: 'stable', language: 'zh-CN' },
    check: async ({ channel }) => ({
      status: 'available',
      version: '2.99.0',
      channel,
      canInstall: true,
      releaseUrl: 'https://github.com/WhiteBr1ck/agy-powertools/releases/tag/v2.99.0'
    })
  });
  t.after(() => h.cleanup());
  await h.start();
  assert.equal(await h.waitFor(() => Boolean(h.renderer.byTestId('agy-compat-fallback-notice'))), true);
  const root = h.renderer.byTestId('agy-compat-fallback-notice');
  assert.ok(root.textContent.includes('Antigravity 2.41.1'));
  assert.ok(root.textContent.includes(`Powertools v${pkgVersion}`));
  assert.equal(h.renderer.byTestId('agy-compat-notice-error').textContent.includes('Antigravity compatibility:'), true);
  assert.equal(h.renderer.notice.isMounted(), true);
  assert.equal(await h.waitFor(() => h.renderer.byTestId('agy-compat-notice-feedback')?.textContent.includes('v2.99.0')), true);
  assert.ok(h.renderer.byTestId('agy-compat-notice-install'));
  assert.equal(h.renderer.byTestId('agy-compat-notice-install').textContent, '立即更新到 v2.99.0');
  assert.equal(h.installCalls.length, 0, 'autoInstallUpdates=false must not auto-install');
  assert.ok(h.checkCalls.length >= 1);
  assert.equal(h.statuses.filter(message => message.includes('界面兼容失败 (Antigravity 2.41.1)')).length, 1);

  const noticeBeforePoll = h.renderer.context.__agyCompatNotice;
  await h.stop.check();
  await settle();
  assert.equal(h.renderer.context.__agyCompatNotice, noticeBeforePoll);
  assert.equal(await h.waitFor(() => Boolean(h.renderer.byTestId('agy-compat-fallback-notice'))), true);
});

test('end-to-end: enabled=false does not show the notice and disabling while shown disposes it', async t => {
  const disabled = createIntegrationHarness({
    initialSettings: { enabled: false, autoCheckUpdates: true, autoInstallUpdates: false, updateChannel: 'stable', language: 'zh-CN' }
  });
  t.after(() => disabled.cleanup());
  await disabled.start();
  await settle(6);
  await disabled.stop.check();
  await settle();
  assert.equal(disabled.renderer.byTestId('agy-compat-fallback-notice'), null);
  assert.equal(disabled.renderer.context.__agyCompatNotice, undefined);
  assert.equal(disabled.checkCalls.length, 0);

  const shown = createIntegrationHarness({
    initialSettings: { enabled: true, autoCheckUpdates: true, autoInstallUpdates: false, updateChannel: 'stable', language: 'zh-CN' }
  });
  t.after(() => shown.cleanup());
  await shown.start();
  assert.equal(await shown.waitFor(() => Boolean(shown.renderer.byTestId('agy-compat-fallback-notice'))), true);
  shown.settings.set({ enabled: false });
  await shown.stop.check();
  await settle();
  assert.equal(shown.renderer.byTestId('agy-compat-fallback-notice'), null);
  assert.equal(shown.renderer.context.__agyCompatNotice, undefined);

  // Re-enabling through settings sync restores the notice immediately without waiting for a poll.
  shown.settings.set({ enabled: true });
  await shown.stop.syncCompatNotice();
  await settle();
  assert.ok(shown.renderer.byTestId('agy-compat-fallback-notice'));
  assert.equal(shown.renderer.context.__agyCompatNotice.isMounted(), true);

  // Immediate settings sync disposes it again while keeping the block tracked.
  shown.settings.set({ enabled: false });
  await shown.stop.syncCompatNotice();
  await settle();
  assert.equal(shown.renderer.byTestId('agy-compat-fallback-notice'), null);
  assert.equal(shown.renderer.context.__agyCompatNotice, undefined);

  // Re-enabling through poll shows it again after sync-based disposal.
  shown.settings.set({ enabled: true });
  await shown.stop.check();
  assert.equal(await shown.waitFor(() => Boolean(shown.renderer.byTestId('agy-compat-fallback-notice'))), true);
});

test('end-to-end: healthy recovery and stop() cleanly dispose the fallback notice', async t => {
  const h = createIntegrationHarness({
    initialSettings: { enabled: true, autoCheckUpdates: true, autoInstallUpdates: false, updateChannel: 'stable', language: 'zh-CN' }
  });
  t.after(() => h.cleanup());
  await h.start();
  assert.equal(await h.waitFor(() => Boolean(h.renderer.byTestId('agy-compat-fallback-notice'))), true);
  assert.equal(h.renderer.context.__agyCompatNotice.isMounted(), true);
  const expectedHash = nativeBundleHash();
  h.renderer.context.__agyPowertools = {
    version: pkgVersion,
    bundleHash: expectedHash,
    status: { healthy: true, renderHealthy: true }
  };
  delete h.renderer.context.__agyCompatibilityError;
  delete h.renderer.context.__agyCompatibilityErrorVersion;
  delete h.renderer.context.__agyCompatibilityErrorBundleHash;
  delete h.renderer.context.__agyCompatibilityBlocked;
  await h.stop.check();
  await settle();
  assert.equal(h.renderer.byTestId('agy-compat-fallback-notice'), null);
  assert.equal(h.renderer.context.__agyCompatNotice, undefined);
  assert.equal(h.recoveryCalls, 1);

  // Simulate another compatibility block through the poll probe, then stop() must dispose the notice too.
  h.renderer.context.__agyCompatibilityError = COMPAT_ERROR;
  h.renderer.context.__agyCompatibilityErrorVersion = pkgVersion;
  h.renderer.context.__agyCompatibilityErrorBundleHash = expectedHash;
  h.renderer.context.__agyCompatibilityBlocked = true;
  delete h.renderer.context.__agyPowertools;
  await h.stop.check();
  assert.equal(await h.waitFor(() => Boolean(h.renderer.byTestId('agy-compat-fallback-notice'))), true);
  await h.stop();
  await settle();
  assert.equal(h.renderer.byTestId('agy-compat-fallback-notice'), null);
  assert.equal(h.renderer.context.__agyCompatNotice, undefined);
  await assert.doesNotReject(() => h.stop.syncCompatNotice());
});

test('active-locale-only payload and lightweight compatNoticeSyncExpression avoid shipping all 13 locales or full runtime', () => {
  const zhBootstrap = compatNoticeExpression(basePayload({ language: 'zh-CN' }), { origin: 'http://127.0.0.1:41997' });
  assert.ok(zhBootstrap.includes('暂不兼容'));
  assert.equal(zhBootstrap.includes('更新が必要です'), false, 'zh-CN payload must not embed Japanese dictionary');
  assert.equal(zhBootstrap.includes('Требуется обновление'), false, 'zh-CN payload must not embed Russian dictionary');
  assert.equal(zhBootstrap.includes('Mise à jour Powertools requise'), false, 'zh-CN payload must not embed French dictionary');
  assert.equal(zhBootstrap.includes('ต้องอัปเดต'), false, 'zh-CN payload must not embed Thai dictionary');
  assert.equal(zhBootstrap.includes('ALL_COMPAT_NOTICE_COPY'), false);

  const jaSync = compatNoticeSyncExpression(basePayload({ language: 'ja' }), { origin: 'http://127.0.0.1:41997' });
  assert.equal(jaSync.includes('createCompatNoticeRuntime'), false, 'lightweight sync must not embed bootstrap runtime');
  assert.equal(jaSync.includes('buildDom'), false);
  assert.ok(jaSync.length < 4000, `lightweight sync expression should stay small, got ${jaSync.length} chars`);
  assert.ok(jaSync.includes('更新が必要です'));
  assert.equal(jaSync.includes('暂不兼容'), false);

  const renderer = createRenderer();
  assert.equal(renderer.evaluate(jaSync), undefined, 'lightweight sync returns undefined before notice is installed');
  assert.equal(renderer.evaluate(zhBootstrap), true);
  assert.ok(renderer.byTestId('agy-compat-fallback-notice').textContent.includes('暂不兼容'));
  assert.equal(renderer.evaluate(jaSync), true);
  assert.ok(renderer.byTestId('agy-compat-fallback-notice').textContent.includes('Powertools の更新が必要です'));
  assert.equal(renderer.byTestId('agy-compat-notice-close').getAttribute('aria-label'), '閉じる');
  renderer.evaluate(disposeCompatNoticeExpression({ origin: 'http://127.0.0.1:41997' }));
  assert.equal(renderer.context.__agyCompatNotice, undefined);
});

test('origin mismatch skips DOM injection for bootstrap and lightweight sync expressions', () => {
  const renderer = createRenderer();
  renderer.context.location.origin = 'https://evil.example';
  const bootstrapExpr = compatNoticeExpression(basePayload(), { origin: 'http://127.0.0.1:41997' });
  assert.equal(renderer.evaluate(bootstrapExpr), false);
  assert.equal(renderer.byTestId('agy-compat-fallback-notice'), null);
  assert.equal(renderer.context.__agyCompatNotice, undefined);

  // Even if a notice already exists on the matching origin, a mismatched origin sync must no-op.
  renderer.context.location.origin = 'http://127.0.0.1:41997';
  assert.equal(renderer.evaluate(bootstrapExpr), true);
  renderer.context.location.origin = 'https://evil.example';
  const syncExpr = compatNoticeSyncExpression(basePayload({ language: 'ja' }), { origin: 'http://127.0.0.1:41997' });
  assert.equal(renderer.evaluate(syncExpr), false);
  assert.ok(renderer.byTestId('agy-compat-fallback-notice').textContent.includes('暂不兼容'));
  renderer.context.location.origin = 'http://127.0.0.1:41997';
  renderer.evaluate(disposeCompatNoticeExpression({ origin: 'http://127.0.0.1:41997' }));
});

test('pollStatus stops after 10 consecutive failures and switches UI to a retryable disconnected state', async () => {
  let mode = 'throw';
  let statusAttempts = 0;
  const renderer = renderNotice(basePayload(), {
    fakeIntervals: true,
    onHost(message, context) {
      if (message.method === 'update.install') {
        context.__agyPowertoolsReceive?.(message.id, { status: 'preparing', version: '2.20.7' });
      } else if (message.method === 'update.status') {
        statusAttempts += 1;
        if (mode === 'throw') throw new Error('sidecar disconnected');
        if (mode === 'error-reply') {
          context.__agyPowertoolsReceive?.(message.id, { error: 'host unavailable' });
          return;
        }
        if (mode === 'downloading') {
          context.__agyPowertoolsReceive?.(message.id, { status: 'downloading', version: '2.20.7' });
          return;
        }
        context.__agyPowertoolsReceive?.(message.id, { status: 'completed', version: '2.20.7' });
      }
    }
  });
  renderer.byTestId('agy-compat-notice-install').click();
  await settle();
  // Initial poll inside startStatusPoll already counted as failure #1.
  assert.equal(statusAttempts, 1);
  assert.equal(renderer.intervals.size, 1);

  // 3 more failures followed by a healthy response must reset consecutive failure counter.
  for (let i = 0; i < 3; i++) await renderer.tickIntervals();
  assert.equal(renderer.intervals.size, 1);
  mode = 'downloading';
  await renderer.tickIntervals();
  assert.equal(renderer.byTestId('agy-compat-notice-feedback').textContent, '正在下载安装包…');
  assert.equal(renderer.intervals.size, 1);

  // Now simulate 9 consecutive failures (mix of throws and error replies) -> still polling.
  mode = 'throw';
  for (let i = 0; i < 5; i++) await renderer.tickIntervals();
  mode = 'error-reply';
  for (let i = 0; i < 4; i++) await renderer.tickIntervals();
  assert.equal(renderer.intervals.size, 1);

  // 10th consecutive failure stops polling and shows retryable disconnected UI.
  await renderer.tickIntervals();
  assert.equal(renderer.intervals.size, 0);
  const feedback = renderer.byTestId('agy-compat-notice-feedback').textContent;
  assert.ok(feedback.includes(buildCompatNoticeCopy('zh-CN').progress.failed));
  assert.ok(feedback.includes(buildCompatNoticeCopy('zh-CN').pollDisconnected));
  assert.equal(renderer.byTestId('agy-compat-notice-install').disabled, false);
  assert.equal(renderer.byTestId('agy-compat-notice-check').disabled, false);
  assert.ok(renderer.byTestId('agy-compat-notice-download'));

  // Retry install recovers cleanly after disconnect.
  mode = 'completed';
  renderer.byTestId('agy-compat-notice-install').click();
  await settle();
  assert.equal(renderer.byTestId('agy-compat-notice-feedback').textContent, '更新完成，插件正在重新接入窗口…');
  assert.equal(renderer.intervals.size, 0);
  renderer.evaluate(disposeCompatNoticeExpression());
});

test('end-to-end: unchanged signature skips CDP re-evaluation on repeated polls and skip reports, while updates use lightweight sync with bootstrap fallback', async t => {
  const h = createIntegrationHarness({
    initialSettings: { enabled: true, autoCheckUpdates: true, autoInstallUpdates: false, updateChannel: 'stable', language: 'zh-CN' },
    check: async ({ channel }) => ({ status: 'current', version: pkgVersion, channel, canInstall: false })
  });
  t.after(() => h.cleanup());
  await h.start();
  assert.equal(await h.waitFor(() => Boolean(h.renderer.byTestId('agy-compat-fallback-notice'))), true);
  await h.pendingReport;
  await settle(6);

  const client = h.clients[0];
  const isNoticeEval = call => {
    if (call.method !== 'Runtime.evaluate') return false;
    const expr = String(call.params?.expression || '');
    return expr.includes('__agyCompatNotice') && !expr.includes('compatNoticeActive') && !expr.includes('__agyNativeBootPending');
  };
  const initialNoticeEvals = client.calls.filter(isNoticeEval);
  assert.ok(initialNoticeEvals.length >= 1);
  assert.ok(initialNoticeEvals[0].params.expression.includes('createCompatNoticeRuntime'));

  const beforeRepeated = client.calls.filter(isNoticeEval).length;
  const syncCallsBefore = h.syncCompatCallsFromReport;

  // Repeated polls while cooldown returns action='skip' and signature is unchanged must not re-evaluate the notice.
  await h.stop.check();
  await h.pendingReport;
  await h.stop.check();
  await h.pendingReport;
  await h.stop.syncCompatNotice();
  await settle(6);
  assert.equal(client.calls.filter(isNoticeEval).length, beforeRepeated, 'unchanged signature must not re-evaluate notice');
  assert.equal(h.syncCompatCallsFromReport, syncCallsBefore, 'action=skip must not trigger syncCompatNotice');
  assert.ok(h.reportResults.some(res => res?.action === 'skip'));

  // Changing language uses the lightweight sync expression (no full bootstrap runtime).
  h.settings.set({ language: 'ja' });
  await h.stop.syncCompatNotice();
  await settle();
  const afterLangEvals = client.calls.filter(isNoticeEval).slice(beforeRepeated);
  assert.equal(afterLangEvals.length, 1);
  assert.equal(afterLangEvals[0].params.expression.includes('createCompatNoticeRuntime'), false, 'installed notice must update via lightweight sync');
  assert.ok(afterLangEvals[0].params.expression.includes('globalThis.__agyCompatNotice?.sync?.'));
  assert.ok(h.renderer.byTestId('agy-compat-fallback-notice').textContent.includes('Powertools の更新が必要です'));

  // If the renderer loses __agyCompatNotice while host still thinks it is installed, lightweight sync returns undefined and falls back to bootstrap.
  h.renderer.evaluate(disposeCompatNoticeExpression());
  assert.equal(h.renderer.byTestId('agy-compat-fallback-notice'), null);
  const beforeFallback = client.calls.filter(isNoticeEval).length;
  await h.stop.syncCompatNotice({ force: true });
  await settle();
  const fallbackEvals = client.calls.filter(isNoticeEval).slice(beforeFallback);
  assert.equal(fallbackEvals.length, 2, 'should attempt lightweight sync then fall back to bootstrap');
  assert.equal(fallbackEvals[0].params.expression.includes('createCompatNoticeRuntime'), false);
  assert.equal(fallbackEvals[1].params.expression.includes('createCompatNoticeRuntime'), true);
  assert.ok(h.renderer.byTestId('agy-compat-fallback-notice'));
});

test('end-to-end: native.compatBlocked replies before syncing notice so bootRecv cleans up and is not captured by restoreReceivers', async t => {
  const h = createIntegrationHarness({
    initialSettings: { enabled: true, autoCheckUpdates: false, autoInstallUpdates: false, updateChannel: 'stable', language: 'zh-CN' }
  });
  t.after(() => h.cleanup());
  const sentinelReceiverCalls = [];
  const sentinelReceiver = (id, payload) => { sentinelReceiverCalls.push([id, payload]); };
  h.renderer.context.__agyPowertoolsReceive = sentinelReceiver;

  await h.start();
  assert.equal(await h.waitFor(() => Boolean(h.renderer.byTestId('agy-compat-fallback-notice'))), true);
  await settle(6);

  const evalExprs = h.clients[0].calls
    .filter(call => call.method === 'Runtime.evaluate')
    .map(call => String(call.params?.expression || ''));
  const replyIdx = evalExprs.findIndex(expr => expr.includes('globalThis.__agyPowertoolsReceive?.(') && expr.includes('{"ok":true}'));
  const noticeIdx = evalExprs.findIndex(expr => expr.includes('createCompatNoticeRuntime'));
  assert.ok(replyIdx >= 0, 'native.compatBlocked must send host reply');
  assert.ok(noticeIdx >= 0, 'compat notice must be injected');
  assert.ok(replyIdx < noticeIdx, `host reply (${replyIdx}) must complete before notice sync (${noticeIdx})`);

  // Disposing the notice must restore the original outer receiver, never a leaked bootRecv wrapper.
  h.renderer.evaluate(disposeCompatNoticeExpression());
  assert.equal(h.renderer.context.__agyPowertoolsReceive, sentinelReceiver);
  h.renderer.context.__agyPowertoolsReceive(999, { ping: true });
  assert.deepEqual(sentinelReceiverCalls, [[999, { ping: true }]]);
});

test('end-to-end: native.compatBlocked clamps error to 500 chars and rejects invalid clientVersion', async t => {
  const h = createIntegrationHarness({
    initialSettings: { enabled: true, autoCheckUpdates: false, autoInstallUpdates: false, updateChannel: 'stable', language: 'en' }
  });
  t.after(() => h.cleanup());
  // Clear Antigravity version from UA so fallback probe does not supply a version.
  h.renderer.context.navigator.userAgent = 'Mozilla/5.0 CustomHost';
  await h.start();
  assert.equal(await h.waitFor(() => Boolean(h.renderer.byTestId('agy-compat-fallback-notice'))), true);
  await settle(6);

  const client = h.clients[0];
  const hugeError = 'X'.repeat(1200);
  h.compatErrorEvents.length = 0;
  client.emitBinding(JSON.stringify({
    id: -4242,
    method: 'native.compatBlocked',
    error: hugeError,
    clientVersion: '2.41.1<script>alert(1)</script>'
  }));
  assert.equal(await h.waitFor(() => h.compatErrorEvents.length >= 1), true);
  await settle(6);
  const reported = h.compatErrorEvents.at(-1);
  assert.equal(reported.error.length, 500);
  assert.equal(reported.error, 'X'.repeat(500));
  assert.equal(reported.clientVersion, '');
  assert.equal(h.renderer.byTestId('agy-compat-notice-error').textContent.length, 500);
  assert.ok(h.renderer.byTestId('agy-compat-fallback-notice').textContent.includes('Powertools needs an update'));
  assert.ok(h.renderer.byTestId('agy-compat-notice-meta').textContent.includes(`Powertools v${pkgVersion}`));
  assert.equal(h.renderer.byTestId('agy-compat-notice-meta').textContent.includes('Antigravity '), false);

  // Overlong (>32 chars) numeric clientVersion must also be rejected.
  h.compatErrorEvents.length = 0;
  client.emitBinding(JSON.stringify({
    id: -4243,
    method: 'native.compatBlocked',
    error: 'short err',
    clientVersion: '1'.repeat(33)
  }));
  assert.equal(await h.waitFor(() => h.compatErrorEvents.length >= 1), true);
  assert.equal(h.compatErrorEvents.at(-1).clientVersion, '');
});
