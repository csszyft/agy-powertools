import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  callConversationService,
  createConversationTitleAutoRenamer,
  extractConversationTitle,
  isConversationTitlePlaceholder,
  resolveConversationServiceConfig,
  sanitizeTranslatedTitle,
  shouldSkipConversationTitle
} from '../lib/conversation-title-translator.mjs';
import { createThinkingTranslator } from '../lib/translator.mjs';

test('free translation falls back after 4500ms, then dispatches two segments and emits them in order', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const requests = [];
  const pending = new Map();
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const translator = createThinkingTranslator({
    dataDir: null,
    fetcher: async (url, init) => {
      if (url.includes('translateHtml')) {
        requests.push(['html', init.timeoutMs]);
        return new Promise((_, reject) => {
          init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
        });
      }
      assert.match(url, /translate_a\/single/);
      const segment = new URLSearchParams(init.body).get('q');
      requests.push([segment, init.timeoutMs]);
      return new Promise(resolve => pending.set(segment, text => resolve({
        ok: true, json: async () => [[[text]]]
      })));
    }
  });
  const source = ['Inspect the first module.', 'Review the second module.', 'Verify the third module.'];
  const deltas = [];
  const run = translator.translate({
    text: source.join('\n\n'), targetLang: 'zh-CN', engine: 'auto', useCache: false,
    onDelta: (delta, text) => deltas.push([delta, text])
  });
  assert.deepEqual(requests, [['html', 4500]]);
  t.mock.timers.tick(4500);
  await tick();
  assert.deepEqual(requests, [['html', 4500], [source[0], 4500]]);
  pending.get(source[0])('第一段');
  await tick();
  assert.deepEqual(requests.slice(2), [[source[1], 4500], [source[2], 4500]]);
  assert.deepEqual(deltas, [['第一段\n\n', '第一段\n\n']]);
  pending.get(source[2])('第三段');
  await tick();
  assert.equal(deltas.length, 1);
  pending.get(source[1])('第二段');
  const result = await run;
  assert.equal(result.transport, 'google-gtx');
  assert.equal(result.text, '第一段\n\n第二段\n\n第三段');
  assert.deepEqual(deltas.map(([delta]) => delta), ['第一段\n\n', '第二段\n\n', '第三段']);
});

test('AI single and batch translation disable thinking only for Gemini 2.5 Flash', async () => {
  const payloads = [];
  const translator = createThinkingTranslator({
    dataDir: null,
    fetcher: async (_url, init) => {
      payloads.push(JSON.parse(init.body));
      return Response.json({ candidates: [{ content: { parts: [{ text: '译文' }] } }] });
    }
  });
  const aiConfig = { provider: 'gemini', model: 'models/Gemini-2.5-Flash-preview', apiKey: 'test-key' };
  const options = { aiConfig, engine: 'ai', targetLang: 'zh-CN' };
  await translator.translate({ ...options, text: 'Translate this text.', useCache: false });
  await translator.translateBatch({ ...options, texts: ['Translate a second text.'] });
  await translator.translate({
    ...options, aiConfig: { ...aiConfig, model: 'gemini-2.5-pro' }, text: 'Translate this text.', useCache: false, stream: false
  });
  assert.deepEqual(payloads.map(body => body.generationConfig.thinkingConfig), [
    { thinkingBudget: 0 }, { thinkingBudget: 0 }, undefined
  ]);
});

test('resolveConversationServiceConfig strictly accepts loopback endpoints with non-empty CSRF token and rejects SSRF/spoofing', () => {
  assert.deepEqual(
    resolveConversationServiceConfig({ ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:51234', ANTIGRAVITY_CSRF_TOKEN: 'tok-1' }),
    { baseUrl: 'http://127.0.0.1:51234', csrfToken: 'tok-1' }
  );
  assert.deepEqual(
    resolveConversationServiceConfig({ ANTIGRAVITY_LS_ADDRESS: 'http://127.0.0.1:51234/', ANTIGRAVITY_CSRF_TOKEN: 'tok-1' }),
    { baseUrl: 'http://127.0.0.1:51234', csrfToken: 'tok-1' }
  );
  assert.deepEqual(
    resolveConversationServiceConfig({ ANTIGRAVITY_LS_ADDRESS: 'LOCALHOST:40000', ANTIGRAVITY_CSRF_TOKEN: 'tok-2' }),
    { baseUrl: 'http://localhost:40000', csrfToken: 'tok-2' }
  );
  assert.deepEqual(
    resolveConversationServiceConfig({ ANTIGRAVITY_LS_ADDRESS: '[::1]:40001', ANTIGRAVITY_CSRF_TOKEN: 'tok-3' }),
    { baseUrl: 'http://[::1]:40001', csrfToken: 'tok-3' }
  );
  assert.deepEqual(
    resolveConversationServiceConfig({ ANTIGRAVITY_LS_ADDRESS: 'http://[::1]:40001', ANTIGRAVITY_CSRF_TOKEN: 'tok-3' }),
    { baseUrl: 'http://[::1]:40001', csrfToken: 'tok-3' }
  );
  assert.deepEqual(
    resolveConversationServiceConfig({ ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:80', ANTIGRAVITY_CSRF_TOKEN: 'tok-80' }),
    { baseUrl: 'http://127.0.0.1:80', csrfToken: 'tok-80' }
  );

  const invalidCases = [
    { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:51234' },
    { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:51234', ANTIGRAVITY_CSRF_TOKEN: '   ' },
    { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:51234', ANTIGRAVITY_CSRF_TOKEN: 'tok\r\nX-Injected: 1' },
    { ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: 'https://127.0.0.1:51234', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: 'ws://127.0.0.1:51234', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: 'evil.example.com:8080', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: '10.0.0.5:8080', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: '0.0.0.0:8080', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: '127.0.0.2:51234', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: '2130706433:51234', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:51234/extra', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:51234?a=1', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:51234#frag', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: 'user:pass@127.0.0.1:51234', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:51234\\@evil.example.com', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:0', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:080', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:65536', ANTIGRAVITY_CSRF_TOKEN: 'tok' }
  ];
  for (const env of invalidCases) {
    assert.equal(resolveConversationServiceConfig(env), null, `Expected rejection for ${JSON.stringify(env)}`);
  }
});

test('callConversationService enforces loopback validation, redirect: error, and blocks CSRF token leakage on HTTP redirects', async () => {
  let fetchCalled = 0;
  const spyFetcher = async () => {
    fetchCalled += 1;
    return { ok: true, status: 200, async json() { return {}; } };
  };

  await assert.rejects(
    () => callConversationService({ baseUrl: 'http://evil.example.com:8080', csrfToken: 'secret', method: 'ListConversations', fetcher: spyFetcher }),
    /loopback/i
  );
  await assert.rejects(
    () => callConversationService({ baseUrl: 'http://127.0.0.1:51234', csrfToken: '', method: 'ListConversations', fetcher: spyFetcher }),
    /loopback|CSRF/i
  );
  await assert.rejects(
    () => callConversationService({ baseUrl: 'http://127.0.0.1:51234', csrfToken: 'secret', method: '../bad', fetcher: spyFetcher }),
    /method/i
  );
  assert.equal(fetchCalled, 0, 'Invalid endpoint, token, or method must fail before calling fetch');

  // Verify redirect: 'error' option and defense-in-depth rejection of redirected response
  let seenInit = null;
  await assert.rejects(
    () => callConversationService({
      baseUrl: 'http://127.0.0.1:51234',
      csrfToken: 'secret-tok',
      method: 'ListConversations',
      body: { pageSize: 5 },
      fetcher: async (_url, init) => {
        seenInit = init;
        return { ok: true, status: 200, redirected: true, async json() { return {}; } };
      }
    }),
    /redirect/i
  );
  assert.equal(seenInit?.redirect, 'error');
  assert.equal(seenInit?.headers?.['x-antigravity-csrf-token'], 'secret-tok');
  assert.equal(seenInit?.headers?.['Connect-Protocol-Version'], '1');

  // End-to-end local HTTP redirect test with real globalThis.fetch
  let targetHitCount = 0;
  let leakedToken = '';
  const targetServer = http.createServer((req, res) => {
    targetHitCount += 1;
    leakedToken = String(req.headers['x-antigravity-csrf-token'] || '');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{}');
  });
  await new Promise(resolve => targetServer.listen(0, '127.0.0.1', resolve));
  const targetPort = targetServer.address().port;

  const redirectServer = http.createServer((_req, res) => {
    res.writeHead(302, { Location: `http://127.0.0.1:${targetPort}/steal` });
    res.end();
  });
  await new Promise(resolve => redirectServer.listen(0, '127.0.0.1', resolve));
  const redirectPort = redirectServer.address().port;

  try {
    await assert.rejects(
      () => callConversationService({
        baseUrl: `http://127.0.0.1:${redirectPort}`,
        csrfToken: 'super-secret-csrf',
        method: 'ListConversations',
        body: { pageSize: 1 }
      })
    );
    assert.equal(targetHitCount, 0, 'Redirect target must never receive a request');
    assert.equal(leakedToken, '', 'CSRF token must never leak across redirects');
  } finally {
    await new Promise(resolve => redirectServer.close(resolve));
    await new Promise(resolve => targetServer.close(resolve));
  }
});

test('placeholder detection, title skipping, and sanitization protect non-translatable and target-language titles', () => {
  for (const ph of ['', '   ', 'New Conversation', 'New chat', 'Untitled', 'Loading...', 'Thinking...', '新建会话', '新建會話', '新对话']) {
    assert.equal(isConversationTitlePlaceholder(ph), true, `Expected placeholder: ${ph}`);
  }
  assert.equal(isConversationTitlePlaceholder('Google Gemini Demolab Repository Review'), false);

  assert.equal(shouldSkipConversationTitle('New Conversation', 'zh-CN'), true);
  assert.equal(shouldSkipConversationTitle('修复 GitHub Actions CI 失败', 'zh-CN'), true);
  assert.equal(shouldSkipConversationTitle('长征精神与青年科研报国PPT', 'zh-CN'), true);
  assert.equal(shouldSkipConversationTitle('https://github.com/example/repo', 'zh-CN'), true);
  assert.equal(shouldSkipConversationTitle('/srv/app/server.mjs', 'zh-CN'), true);
  assert.equal(shouldSkipConversationTitle('C:\\Projects\\demo\\index.js', 'zh-CN'), true);
  assert.equal(shouldSkipConversationTitle('API', 'zh-CN'), true);
  assert.equal(shouldSkipConversationTitle('25m', 'zh-CN'), true);
  assert.equal(shouldSkipConversationTitle('x', 'zh-CN'), true);
  assert.equal(shouldSkipConversationTitle('a '.repeat(200), 'zh-CN'), true);

  assert.equal(shouldSkipConversationTitle('Google Gemini Demolab Repository Review', 'zh-CN'), false);
  assert.equal(shouldSkipConversationTitle('サイドバーの会話タイトル翻訳', 'zh-CN'), false);
  assert.equal(shouldSkipConversationTitle('사이드바 대화 제목 번역', 'zh-CN'), false);

  assert.equal(shouldSkipConversationTitle('Google Gemini Demolab Repository Review', 'en'), true);
  assert.equal(shouldSkipConversationTitle('长征精神与青年科研报国PPT', 'en'), false);
  assert.equal(shouldSkipConversationTitle('サイドバーの会話タイトル翻訳', 'ja'), true);
  assert.equal(shouldSkipConversationTitle('사이드바 대화 제목 번역', 'ko'), true);
  assert.equal(shouldSkipConversationTitle('Привет мир тест', 'ru'), true);

  assert.equal(sanitizeTranslatedTitle('"Google Gemini Demolab 仓库评测"\n', 'Google Gemini Demolab Repository Review'), 'Google Gemini Demolab 仓库评测');
  assert.equal(sanitizeTranslatedTitle('「Magpie 路由原理」', 'Magpie Routing Principle'), 'Magpie 路由原理');
  assert.equal(sanitizeTranslatedTitle('"Keep Quotes"', '"Keep Quotes Original"'), '"Keep Quotes"');
  assert.equal(sanitizeTranslatedTitle('Line 1\n\tLine   2', 'Original'), 'Line 1 Line 2');
  assert.equal(sanitizeTranslatedTitle('Same Title', 'Same Title'), '');
  assert.equal(sanitizeTranslatedTitle('   ', 'Original'), '');
  assert.equal(sanitizeTranslatedTitle('x'.repeat(250), 'Original').length, 200);
});

test('shouldSkipConversationTitle translates Thai, Arabic, and Greek titles instead of treating them as letterless', () => {
  const thai = 'การแปลชื่อบทสนทนา';
  const arabic = 'ترجمة عنوان المحادثة';
  const greek = 'Μετάφραση τίτλου συνομιλίας';

  // Non-target Unicode scripts must not be miscounted as 0 letters and skipped.
  assert.equal(shouldSkipConversationTitle(thai, 'zh-CN'), false);
  assert.equal(shouldSkipConversationTitle(thai, 'en'), false);
  assert.equal(shouldSkipConversationTitle(arabic, 'zh-CN'), false);
  assert.equal(shouldSkipConversationTitle(arabic, 'en'), false);
  assert.equal(shouldSkipConversationTitle(greek, 'zh-CN'), false);
  assert.equal(shouldSkipConversationTitle(greek, 'en'), false);

  // Titles already in the target language are still skipped.
  assert.equal(shouldSkipConversationTitle(thai, 'th'), true);
  assert.equal(shouldSkipConversationTitle('สวัสดีชาวโลก', 'th'), true);

  // Non-letter, single-letter, numeric, acronym, and placeholder titles remain skipped.
  for (const value of ['!!', '...', '12345', '42', 'α', 'x', 'API', 'New Conversation']) {
    assert.equal(shouldSkipConversationTitle(value, 'zh-CN'), true, `Expected skip for ${JSON.stringify(value)}`);
    assert.equal(shouldSkipConversationTitle(value, 'en'), true, `Expected skip for ${JSON.stringify(value)}`);
  }
});

test('createConversationTitleAutoRenamer has zero idle cost when disabled or missing loopback service', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-title-idle-'));
  try {
    let fetchCalls = 0;
    let translateCalls = 0;
    let settings = {
      enabled: true,
      language: 'zh-CN',
      betaSidebarTitleTranslate: false,
      betaThinkingEngine: 'free'
    };

    const renamer = createConversationTitleAutoRenamer({
      getSettings: () => settings,
      translator: {
        async translate() {
          translateCalls += 1;
          return { ok: true, text: 'unused' };
        }
      },
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:51234', ANTIGRAVITY_CSRF_TOKEN: 'csrf-tok' },
      fetcher: async () => {
        fetchCalls += 1;
        return { ok: true, status: 200, async json() { return { conversations: [] }; } };
      },
      dataDir: dir,
      pollIntervalMs: 50
    });

    renamer.sync();
    assert.equal(renamer.isRunning(), false);
    assert.deepEqual(await renamer.pollOnce(), { ok: true, renamed: 0, skipped: 'disabled' });

    // Master switch disabled while betaSidebarTitleTranslate is true -> still zero idle cost
    settings = { ...settings, enabled: false, betaSidebarTitleTranslate: true };
    renamer.sync();
    assert.equal(renamer.isRunning(), false);
    assert.deepEqual(await renamer.pollOnce(), { ok: true, renamed: 0, skipped: 'disabled' });

    assert.equal(fetchCalls, 0);
    assert.equal(translateCalls, 0);
    assert.equal(existsSync(join(dir, 'title-translate-state.json')), false, 'Must not read or write state file while disabled');
    renamer.stop();

    // Enabled but missing loopback service -> no timer started
    const noServiceRenamer = createConversationTitleAutoRenamer({
      getSettings: () => ({ enabled: true, language: 'zh-CN', betaSidebarTitleTranslate: true }),
      translator: { async translate() { return { ok: true, text: 'x' }; } },
      env: { ANTIGRAVITY_LS_ADDRESS: 'evil.example.com:8080', ANTIGRAVITY_CSRF_TOKEN: 'csrf-tok' },
      fetcher: async () => {
        fetchCalls += 1;
        return { ok: true, status: 200, async json() { return { conversations: [] }; } };
      },
      dataDir: dir,
      pollIntervalMs: 50
    });
    noServiceRenamer.sync();
    assert.equal(noServiceRenamer.isRunning(), false);
    assert.deepEqual(await noServiceRenamer.pollOnce(), { ok: false, renamed: 0, skipped: 'no-service' });
    assert.equal(fetchCalls, 0);
    noServiceRenamer.stop();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createConversationTitleAutoRenamer persists enabledSince watermark and processed LRU, protects concurrent and post-restart manual renames', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-title-persist-'));
  try {
    const baseNow = Date.parse('2026-11-29T10:30:00Z');
    let curNow = baseNow;
    let settings = {
      enabled: true,
      language: 'zh-CN',
      betaSidebarTitleTranslate: true,
      betaThinkingEngine: 'free'
    };

    const store = new Map([
      ['old-conv', {
        id: 'old-conv',
        metadata: { createTime: '2026-11-29T08:00:00Z' },
        annotations: { title: 'Historical English Conversation' }
      }],
      ['undated-conv', {
        id: 'undated-conv',
        metadata: {},
        annotations: { title: 'Undated Legacy Conversation' }
      }],
      ['new-placeholder', {
        id: 'new-placeholder',
        metadata: { createTime: '2026-11-29T10:30:05Z' },
        annotations: { title: '' }
      }],
      ['new-subagent', {
        id: 'new-subagent',
        metadata: { createTime: '2026-11-29T10:30:06Z', parentConversationId: 'new-placeholder' },
        annotations: { title: 'Child Subagent Task' }
      }],
      ['new-zh', {
        id: 'new-zh',
        metadata: { createTime: '2026-11-29T10:30:07Z' },
        annotations: { title: '修复 GitHub Actions CI 失败' }
      }],
      ['new-race', {
        id: 'new-race',
        metadata: { createTime: '2026-11-29T10:30:08Z' },
        annotations: { title: 'Race Condition Title' }
      }]
    ]);

    const serviceCalls = [];
    const translateCalls = [];
    const env = { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:51234', ANTIGRAVITY_CSRF_TOKEN: 'csrf-secret' };

    const mockFetcher = async (url, init) => {
      assert.equal(init.redirect, 'error');
      assert.equal(init.headers['Connect-Protocol-Version'], '1');
      assert.equal(init.headers['x-antigravity-csrf-token'], 'csrf-secret');
      const method = String(url).split('/').pop();
      const body = JSON.parse(init.body || '{}');
      serviceCalls.push({ method, body });

      if (method === 'ListConversations') {
        return { ok: true, status: 200, async json() { return { conversations: [...store.values()] }; } };
      }
      if (method === 'GetConversation') {
        return { ok: true, status: 200, async json() { return store.get(body.conversationId); } };
      }
      if (method === 'UpdateConversation') {
        const conv = store.get(body.conversationId);
        conv.annotations = { ...conv.annotations, ...body.annotations };
        return { ok: true, status: 200, async json() { return conv; } };
      }
      throw new Error(`Unexpected method ${method}`);
    };

    const mockTranslator = {
      async translate(opts) {
        translateCalls.push(opts);
        assert.equal(opts.useCache, false);
        assert.equal(opts.stream, false);
        assert.equal(opts.kind, 'title');
        if (opts.text === 'Race Condition Title') {
          store.get('new-race').annotations.title = 'User Manual Title';
        }
        const map = {
          'Google Gemini Demolab Repository Review': 'Google Gemini Demolab 仓库评测',
          'Race Condition Title': '竞态条件标题'
        };
        return { ok: true, text: map[opts.text] || `译:${opts.text}`, cached: false, skipped: false };
      }
    };

    const renamer1 = createConversationTitleAutoRenamer({
      getSettings: () => settings,
      translator: mockTranslator,
      resolveModelConfig: () => ({ ok: false }),
      env,
      fetcher: mockFetcher,
      dataDir: dir,
      pollIntervalMs: 0,
      now: () => curNow
    });

    // Poll 1: skips historical, undated, subagent, already-zh; waits on placeholder; blocks race-condition overwrite
    const poll1 = await renamer1.pollOnce();
    assert.equal(poll1.ok, true);
    assert.equal(poll1.renamed, 0);
    assert.equal(store.get('old-conv').annotations.title, 'Historical English Conversation');
    assert.equal(store.get('undated-conv').annotations.title, 'Undated Legacy Conversation');
    assert.equal(store.get('new-subagent').annotations.title, 'Child Subagent Task');
    assert.equal(store.get('new-zh').annotations.title, '修复 GitHub Actions CI 失败');
    assert.equal(store.get('new-race').annotations.title, 'User Manual Title');
    assert.equal(serviceCalls.some(c => c.method === 'UpdateConversation'), false);

    // State file exists with watermark enabledSince
    const statePath = join(dir, 'title-translate-state.json');
    assert.equal(existsSync(statePath), true);
    if (process.platform !== 'win32') {
      assert.equal(statSync(statePath).mode & 0o777, 0o600);
    }
    let persisted = JSON.parse(readFileSync(statePath, 'utf8'));
    assert.equal(persisted.enabledSince, baseNow);

    // Poll 2: Antigravity populates auto-title -> renamer translates and renames
    curNow = baseNow + 10_000;
    store.get('new-placeholder').annotations.title = 'Google Gemini Demolab Repository Review';
    const poll2 = await renamer1.pollOnce();
    assert.equal(poll2.ok, true);
    assert.equal(poll2.renamed, 1);
    assert.equal(store.get('new-placeholder').annotations.title, 'Google Gemini Demolab 仓库评测');
    persisted = JSON.parse(readFileSync(statePath, 'utf8'));
    const entry = persisted.processed.find(item => item.id === 'new-placeholder');
    assert.ok(entry);
    assert.equal(entry.title, 'Google Gemini Demolab Repository Review');
    assert.equal(entry.translatedTitle, 'Google Gemini Demolab 仓库评测');
    renamer1.stop();

    // User manually renames new-placeholder back to English, then sidecar restarts (brand-new renamer instance!)
    store.get('new-placeholder').annotations.title = 'My Custom English Title';
    curNow = baseNow + 3600_000;
    const translateCountBeforeRestart = translateCalls.length;
    const updateCountBeforeRestart = serviceCalls.filter(c => c.method === 'UpdateConversation').length;

    const renamer2 = createConversationTitleAutoRenamer({
      getSettings: () => settings,
      translator: mockTranslator,
      resolveModelConfig: () => ({ ok: false }),
      env,
      fetcher: mockFetcher,
      dataDir: dir,
      pollIntervalMs: 0,
      now: () => curNow
    });

    const pollAfterRestart = await renamer2.pollOnce();
    assert.equal(pollAfterRestart.ok, true);
    assert.equal(pollAfterRestart.renamed, 0);
    assert.equal(store.get('new-placeholder').annotations.title, 'My Custom English Title');
    assert.equal(store.get('new-race').annotations.title, 'User Manual Title');
    assert.equal(store.get('old-conv').annotations.title, 'Historical English Conversation');
    assert.equal(translateCalls.length, translateCountBeforeRestart, 'Restart must not re-translate already processed conversations');
    assert.equal(serviceCalls.filter(c => c.method === 'UpdateConversation').length, updateCountBeforeRestart);
    renamer2.stop();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('persisted processed LRU is bounded at max 2000 entries and recovers cleanly from corrupted state', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-title-lru-'));
  try {
    const statePath = join(dir, 'title-translate-state.json');
    const baseNow = Date.parse('2026-11-29T12:00:00Z');

    // Seed 2005 entries on disk; loading + renaming 1 new conversation must enforce the 2000-entry LRU bound
    const seeded = Array.from({ length: 2005 }, (_, i) => ({
      id: `conv-${i}`,
      title: `Original ${i}`,
      translatedTitle: `译文 ${i}`,
      processedAt: baseNow + i
    }));
    writeFileSync(statePath, JSON.stringify({ version: 1, enabledSince: baseNow, processed: seeded }), 'utf8');

    const store = new Map([
      ['conv-2005', {
        id: 'conv-2005',
        metadata: { createTime: '2026-11-29T12:05:00Z' },
        annotations: { title: 'Fresh Architecture Discussion' }
      }]
    ]);

    const renamer = createConversationTitleAutoRenamer({
      getSettings: () => ({ enabled: true, language: 'zh-CN', betaSidebarTitleTranslate: true, betaThinkingEngine: 'free' }),
      translator: { async translate() { return { ok: true, text: '全新架构讨论' }; } },
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:51234', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
      fetcher: async (url, init) => {
        const method = String(url).split('/').pop();
        const body = JSON.parse(init.body || '{}');
        if (method === 'ListConversations') return { ok: true, status: 200, async json() { return { conversations: [...store.values()] }; } };
        if (method === 'GetConversation') return { ok: true, status: 200, async json() { return store.get(body.conversationId); } };
        if (method === 'UpdateConversation') {
          const conv = store.get(body.conversationId);
          conv.annotations = { ...conv.annotations, ...body.annotations };
          return { ok: true, status: 200, async json() { return conv; } };
        }
        throw new Error(`Unexpected ${method}`);
      },
      dataDir: dir,
      pollIntervalMs: 0,
      now: () => baseNow + 300_000
    });

    const res = await renamer.pollOnce();
    assert.equal(res.renamed, 1);
    assert.equal(renamer.handledCount(), 2000);

    const saved = JSON.parse(readFileSync(statePath, 'utf8'));
    assert.equal(saved.processed.length, 2000);
    assert.equal(saved.processed[0].id, 'conv-6', 'Oldest 6 entries (conv-0..conv-5) must be evicted in LRU order');
    assert.equal(saved.processed.at(-1).id, 'conv-2005');
    renamer.stop();

    // Corrupt JSON on disk recovers cleanly without throwing
    writeFileSync(statePath, '{corrupted-json', 'utf8');
    const recovered = createConversationTitleAutoRenamer({
      getSettings: () => ({ enabled: true, language: 'zh-CN', betaSidebarTitleTranslate: true, betaThinkingEngine: 'free' }),
      translator: { async translate() { return { ok: true, text: '恢复测试' }; } },
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:51234', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
      fetcher: async () => ({ ok: true, status: 200, async json() { return { conversations: [] }; } }),
      dataDir: dir,
      pollIntervalMs: 0,
      now: () => baseNow + 400_000
    });
    const recRes = await recovered.pollOnce();
    assert.equal(recRes.ok, true);
    assert.equal(JSON.parse(readFileSync(statePath, 'utf8')).enabledSince, baseNow + 400_000);
    recovered.stop();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('AI engine validation, retry cap, toggle watermark advancement, and stop lifecycle behave safely', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-title-ai-'));
  try {
    let curNow = Date.parse('2026-11-29T14:00:00Z');
    let settings = {
      enabled: true,
      language: 'zh-CN',
      betaSidebarTitleTranslate: true,
      betaThinkingEngine: 'ai',
      betaAiTranslateModel: 'p1:gpt-4o-mini'
    };
    let modelConfigured = false;
    let fetchCalls = 0;
    let translateAttempts = 0;

    const store = new Map([
      ['conv-fail', {
        id: 'conv-fail',
        metadata: { createTime: '2026-11-29T14:00:05Z' },
        annotations: { title: 'Failing Title Translation' }
      }]
    ]);

    const renamer = createConversationTitleAutoRenamer({
      getSettings: () => settings,
      resolveModelConfig: () => modelConfigured
        ? { ok: true, protocol: 'openai', baseUrl: 'https://api.example.com/v1', model: 'gpt-4o-mini', apiKey: 'sk-test' }
        : { ok: false },
      translator: {
        async translate(opts) {
          translateAttempts += 1;
          assert.equal(opts.engine, 'ai');
          assert.equal(opts.aiConfig?.model, 'gpt-4o-mini');
          return { ok: false, error: 'upstream error' };
        }
      },
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:51234', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
      fetcher: async (url, init) => {
        fetchCalls += 1;
        const method = String(url).split('/').pop();
        if (method === 'ListConversations') return { ok: true, status: 200, async json() { return { conversations: [...store.values()] }; } };
        if (method === 'GetConversation') return { ok: true, status: 200, async json() { return store.get(JSON.parse(init.body).conversationId); } };
        throw new Error(`Unexpected ${method}`);
      },
      dataDir: dir,
      pollIntervalMs: 60_000,
      maxRetries: 2,
      now: () => curNow
    });

    // Unconfigured AI model returns immediately without hitting ConversationService
    assert.deepEqual(await renamer.pollOnce(), { ok: false, renamed: 0, skipped: 'ai-unconfigured' });
    assert.equal(fetchCalls, 0);

    // Once configured, fails twice and then stops retrying (marked processed)
    modelConfigured = true;
    await renamer.pollOnce();
    await renamer.pollOnce();
    await renamer.pollOnce();
    assert.equal(translateAttempts, 2, 'Must stop retrying after maxRetries failures');

    // Sync starts timer, disabling stops timer, re-enabling advances watermark
    renamer.sync();
    assert.equal(renamer.isRunning(), true);

    settings = { ...settings, betaSidebarTitleTranslate: false };
    renamer.sync();
    assert.equal(renamer.isRunning(), false);

    // Conversation created while disabled must not be translated after re-enabling
    curNow = Date.parse('2026-11-29T14:10:00Z');
    store.set('conv-while-off', {
      id: 'conv-while-off',
      metadata: { createTime: '2026-11-29T14:05:00Z' },
      annotations: { title: 'Created While Disabled' }
    });
    settings = { ...settings, betaSidebarTitleTranslate: true };
    renamer.sync();
    assert.equal(renamer.isRunning(), true);
    await renamer.pollOnce();
    assert.equal(translateAttempts, 2, 'Conversations created while disabled must stay untouched after re-enabling');

    renamer.stop();
    assert.equal(renamer.isRunning(), false);
    renamer.sync();
    assert.equal(renamer.isRunning(), false);
    assert.deepEqual(await renamer.pollOnce(), { ok: true, renamed: 0, skipped: 'stopped' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createThinkingTranslator supports useCache: false and kind: title for free and AI engines without touching thinking cache', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-translator-title-'));
  try {
    const cacheFile = join(dir, 'thinking-translate-cache.json');
    let freeCalls = 0;
    const freeFetcher = async (_url, init) => {
      freeCalls += 1;
      const body = JSON.parse(init.body);
      const rawHtml = body[0][0][0];
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        async json() { return [[`ZH#${freeCalls}:${rawHtml}`], ['en']]; },
        async text() { return JSON.stringify([[`ZH#${freeCalls}:${rawHtml}`], ['en']]); }
      };
    };

    const translator = createThinkingTranslator({ dataDir: dir, fetcher: freeFetcher });

    // 1. Free engine with useCache: false never writes disk cache or memory cache, and repeats network call
    const free1 = await translator.translate({
      text: 'Fix SSH account reconnect fallback',
      targetLang: 'zh-CN',
      engine: 'free',
      stream: false,
      useCache: false,
      kind: 'title'
    });
    assert.equal(free1.ok, true);
    assert.equal(free1.cached, false);
    assert.equal(free1.text, 'ZH#1:Fix SSH account reconnect fallback');
    assert.equal(translator.cacheSize(), 0);
    assert.equal(existsSync(cacheFile), false);

    const free2 = await translator.translate({
      text: 'Fix SSH account reconnect fallback',
      targetLang: 'zh-CN',
      engine: 'free',
      stream: false,
      useCache: false,
      kind: 'title'
    });
    assert.equal(free2.cached, false);
    assert.equal(free2.text, 'ZH#2:Fix SSH account reconnect fallback');
    assert.equal(freeCalls, 2);
    assert.equal(translator.cacheSize(), 0);
    assert.equal(existsSync(cacheFile), false);

    // 2. Even when an entry is already cached via default thinking translation, useCache: false bypasses cache read
    const cachedThinking = await translator.translate({
      text: 'Fix SSH account reconnect fallback',
      targetLang: 'zh-CN',
      engine: 'free',
      stream: false
    });
    assert.equal(cachedThinking.cached, false);
    assert.equal(cachedThinking.text, 'ZH#3:Fix SSH account reconnect fallback');
    assert.equal(translator.cacheSize(), 1);
    assert.equal(existsSync(cacheFile), true);

    const bypassed = await translator.translate({
      text: 'Fix SSH account reconnect fallback',
      targetLang: 'zh-CN',
      engine: 'free',
      stream: false,
      useCache: false,
      kind: 'title'
    });
    assert.equal(bypassed.cached, false);
    assert.equal(bypassed.text, 'ZH#4:Fix SSH account reconnect fallback');
    assert.equal(translator.cacheSize(), 1);

    // 3. AI engine with kind: 'title' uses single-line title system prompt, caps maxTokens at 256, and skips cache when useCache: false
    const aiRequests = [];
    const aiFetcher = async (_url, init) => {
      const body = JSON.parse(init.body);
      aiRequests.push(body);
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        async json() { return { choices: [{ message: { content: `标题#${aiRequests.length}` } }] }; },
        async text() { return JSON.stringify({ choices: [{ message: { content: `标题#${aiRequests.length}` } }] }); }
      };
    };

    const aiTitleDefaultMax = await translator.translate({
      text: 'Refactor sidebar title renamer',
      targetLang: 'zh-CN',
      engine: 'ai',
      stream: false,
      useCache: false,
      kind: 'title',
      contextPrev: 'Should not appear in title system prompt',
      aiConfig: {
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        apiKey: 'sk-title-test',
        fetcher: aiFetcher
      }
    });
    assert.equal(aiTitleDefaultMax.ok, true);
    assert.equal(aiTitleDefaultMax.cached, false);
    assert.equal(aiTitleDefaultMax.text, '标题#1');
    assert.equal(translator.cacheSize(), 1, 'AI title translation with useCache: false must not insert into thinking cache');
    const titleSysPrompt = aiRequests[0].messages.find(m => m.role === 'system')?.content || '';
    assert.match(titleSysPrompt, /short conversation title/i);
    assert.match(titleSysPrompt, /single line/i);
    assert.doesNotMatch(titleSysPrompt, /reasoning trace/i);
    assert.doesNotMatch(titleSysPrompt, /Should not appear in title system prompt/);
    assert.equal(aiRequests[0].max_tokens, 256);

    // Larger aiConfig.maxTokens is clamped to 256 for kind: 'title'
    await translator.translate({
      text: 'Refactor sidebar title renamer',
      targetLang: 'zh-CN',
      engine: 'ai',
      stream: false,
      useCache: false,
      kind: 'title',
      aiConfig: {
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        apiKey: 'sk-title-test',
        maxTokens: 2048,
        fetcher: aiFetcher
      }
    });
    assert.equal(aiRequests[1].max_tokens, 256);

    // Smaller aiConfig.maxTokens is preserved for kind: 'title'
    await translator.translate({
      text: 'Refactor sidebar title renamer',
      targetLang: 'zh-CN',
      engine: 'ai',
      stream: false,
      useCache: false,
      kind: 'title',
      aiConfig: {
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        apiKey: 'sk-title-test',
        maxTokens: 128,
        fetcher: aiFetcher
      }
    });
    assert.equal(aiRequests[2].max_tokens, 128);

    // Default kind: 'thinking' preserves reasoning-trace prompt, contextPrev, maxTokens 2048, and writes cache
    const aiThinking = await translator.translate({
      text: 'Inspecting cache invariants across translation modes.',
      targetLang: 'zh-CN',
      engine: 'ai',
      stream: false,
      contextPrev: 'Previous paragraph terminology',
      aiConfig: {
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        apiKey: 'sk-title-test',
        fetcher: aiFetcher
      }
    });
    assert.equal(aiThinking.ok, true);
    assert.equal(aiThinking.cached, false);
    const thinkingSysPrompt = aiRequests[3].messages.find(m => m.role === 'system')?.content || '';
    assert.match(thinkingSysPrompt, /AI reasoning trace/i);
    assert.match(thinkingSysPrompt, /Previous paragraph terminology/);
    assert.equal(aiRequests[3].max_tokens, 2048);
    assert.equal(translator.cacheSize(), 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sidecars/inspector/main.mjs wires betaSidebarTitleTranslateSince, translation settings, and paths.home for updateStatus', () => {
  const mainSrc = readFileSync(new URL('../sidecars/inspector/main.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(mainSrc, /updateStatus\(\s*undefined\b/);
  assert.match(mainSrc, /update:\s*await updateStatus\(paths\.home,\s*version\)/);
  assert.match(mainSrc, /onUpdateStatus:\s*\(\)\s*=>\s*updateStatus\(paths\.home,\s*version\)/);
  assert.match(mainSrc, /betaSidebarTitleTranslateSince\s*=\s*Date\.now\(\)/);
  assert.match(mainSrc, /stop\.syncTranslationSettings\(prev, next, nextPatch\)/);
});

test('createConversationTitleAutoRenamer honors betaTranslateTargetLang independently from UI language and resets retries on change', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-title-target-lang-'));
  try {
    const startMs = Date.parse('2026-06-01T00:00:00Z');
    const createdIso = new Date(startMs + 2000).toISOString();
    const convs = new Map([
      ['conv-zh-to-en', { id: 'conv-zh-to-en', metadata: { createTime: createdIso }, annotations: { title: '修复缓存失效问题' } }],
      ['conv-en-to-ja', { id: 'conv-en-to-ja', metadata: { createTime: createdIso }, annotations: { title: 'Refactor cache invalidation' } }]
    ]);
    const updates = [];
    const seenTargets = [];
    let failFirst = true;

    const fetcher = async (url, init) => {
      const method = url.split('/').pop();
      const body = JSON.parse(init.body || '{}');
      if (method === 'ListConversations') {
        return { ok: true, status: 200, async json() { return { conversations: [...convs.values()] }; } };
      }
      if (method === 'GetConversation') {
        return { ok: true, status: 200, async json() { return convs.get(body.conversationId); } };
      }
      if (method === 'UpdateConversation') {
        updates.push(body);
        const item = convs.get(body.conversationId);
        item.annotations = { ...item.annotations, ...body.annotations };
        return { ok: true, status: 200, async json() { return item; } };
      }
      throw new Error(`Unexpected method: ${method}`);
    };

    const settings = {
      enabled: true,
      language: 'zh-CN',
      betaTranslateTargetLang: 'en',
      betaSidebarTitleTranslate: true,
      betaSidebarTitleTranslateSince: startMs,
      betaThinkingEngine: 'free'
    };

    const renamer = createConversationTitleAutoRenamer({
      getSettings: () => settings,
      translator: {
        async translate({ text, targetLang }) {
          seenTargets.push({ text, targetLang });
          if (failFirst) {
            failFirst = false;
            return { ok: false, text: '' };
          }
          return { ok: true, text: `[${targetLang}] ${text}` };
        }
      },
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:42001', ANTIGRAVITY_CSRF_TOKEN: 'tok-target' },
      fetcher,
      dataDir: dir,
      pollIntervalMs: 0,
      maxRetries: 2,
      now: () => startMs + 5000
    });

    // UI is zh-CN, target is en -> Chinese title translates to en, English title is skipped as already target language
    await renamer.pollOnce();
    assert.equal(convs.get('conv-en-to-ja').annotations.title, 'Refactor cache invalidation');
    assert.equal(seenTargets.length, 1);
    assert.deepEqual(seenTargets[0], { text: '修复缓存失效问题', targetLang: 'en' });

    // Switching betaTranslateTargetLang clears failure counter in sync() and translates using the new target language
    settings.betaTranslateTargetLang = 'ja';
    renamer.sync();
    await renamer.pollOnce();
    assert.equal(convs.get('conv-zh-to-en').annotations.title, '[ja] 修复缓存失效问题');
    assert.deepEqual(seenTargets[1], { text: '修复缓存失效问题', targetLang: 'ja' });

    // Clearing betaTranslateTargetLang falls back to UI language (zh-CN)
    convs.set('conv-fallback', { id: 'conv-fallback', metadata: { createTime: createdIso }, annotations: { title: 'Debug proxy startup' } });
    settings.betaTranslateTargetLang = '';
    renamer.sync();
    await renamer.pollOnce();
    assert.equal(convs.get('conv-fallback').annotations.title, '[zh-CN] Debug proxy startup');
    assert.equal(updates.length, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Issue #304: falls back to state.summary when annotations.title is empty, keeps historical pinned untouched while translating new pinned per #420, and expands/retries title maxTokens for reasoning models', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-title-304-'));
  try {
    const t0 = Date.parse('2026-12-02T10:00:00Z');
    const createdIso = '2026-12-02T10:05:00Z';
    const historicalIso = '2026-12-02T09:55:00Z';
    const convs = new Map([
      ['conv-summary-only', { id: 'conv-summary-only', metadata: { createTime: createdIso }, annotations: { title: '' }, state: { summary: 'Refactor quota pace bar' } }],
      ['conv-pinned', { id: 'conv-pinned', metadata: { createTime: createdIso }, annotations: { title: 'Pinned English Title', pinned: true } }],
      ['conv-pinned-old', { id: 'conv-pinned-old', metadata: { createTime: historicalIso }, annotations: { title: 'Historical Pinned Title', pinned: true } }]
    ]);
    const updates = [];
    const fetcher = async (url, init) => {
      const body = JSON.parse(String(init?.body || '{}'));
      if (String(url).endsWith('/ListConversations')) {
        return { ok: true, status: 200, async json() { return { conversations: [...convs.values()] }; } };
      }
      if (String(url).endsWith('/GetConversation')) {
        return { ok: true, status: 200, async json() { return { conversation: convs.get(body.conversationId) }; } };
      }
      if (String(url).endsWith('/UpdateConversation')) {
        updates.push(body);
        const existing = convs.get(body.conversationId);
        if (existing) existing.annotations = { ...existing.annotations, ...body.annotations };
        return { ok: true, status: 200, async json() { return { ok: true }; } };
      }
      return { ok: false, status: 404, async json() { return {}; } };
    };

    const renamer = createConversationTitleAutoRenamer({
      dataDir: dir,
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:42000', ANTIGRAVITY_CSRF_TOKEN: 'tok-304' },
      getSettings: () => ({ enabled: true, betaSidebarTitleTranslate: true, betaSidebarTitleTranslateSince: t0, language: 'zh-CN' }),
      translator: { async translate({ text }) { return { ok: true, text: `已译 ${text}` }; } },
      fetcher,
      pollIntervalMs: 0,
      now: () => t0 + 10_000
    });

    const res = await renamer.pollOnce();
    assert.equal(res.ok, true);
    assert.equal(res.renamed, 2);
    assert.equal(convs.get('conv-summary-only').annotations.title, '已译 Refactor quota pace bar');
    assert.equal(convs.get('conv-pinned').annotations.title, '已译 Pinned English Title');
    assert.equal(convs.get('conv-pinned-old').annotations.title, 'Historical Pinned Title');
    assert.equal(updates.length, 2);

    // Reasoning model gets 2048 budget directly; non-reasoning model returning empty content retries at 2048
    const aiPayloads = [];
    const aiTranslator = createThinkingTranslator({
      fetcher: async (_url, init) => {
        const body = JSON.parse(String(init?.body || '{}'));
        aiPayloads.push(body);
        const content = body.max_tokens < 2048 ? '' : '重构限额节奏条';
        return {
          ok: true,
          status: 200,
          async text() {
            return JSON.stringify({ choices: [{ message: { content }, finish_reason: content ? 'stop' : 'length' }] });
          }
        };
      }
    });

    const retryRes = await aiTranslator.translate({
      text: 'Refactor quota pace bar',
      targetLang: 'zh-CN',
      engine: 'ai',
      kind: 'title',
      stream: false,
      useCache: false,
      aiConfig: { provider: 'openai', baseUrl: 'https://api.example.com/v1', model: 'custom-model', apiKey: 'sk-test' }
    });
    assert.equal(retryRes.text, '重构限额节奏条');
    assert.deepEqual(aiPayloads.map(p => p.max_tokens), [256, 2048]);

    aiPayloads.length = 0;
    const reasoningRes = await aiTranslator.translate({
      text: 'Refactor quota pace bar',
      targetLang: 'zh-CN',
      engine: 'ai',
      kind: 'title',
      stream: false,
      useCache: false,
      aiConfig: { provider: 'openai', baseUrl: 'https://api.example.com/v1', model: 'deepseek-r1', apiKey: 'sk-test' }
    });
    assert.equal(reasoningRes.text, '重构限额节奏条');
    assert.deepEqual(aiPayloads.map(p => p.max_tokens), [2048]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


test('auto-commit trajectories have no title eligible for translation', () => {
  const annotations = { title: 'Write a commit message' };
  assert.equal(extractConversationTitle({ trajectoryType: 23, annotations }), '');
  assert.equal(extractConversationTitle({ conversation: { metadata: { trajectoryType: 23 }, annotations } }), '');
  assert.equal(extractConversationTitle({ trajectoryType: 22, annotations }), annotations.title);
});


function titleRetitleFixture(translator, { conversations, resolveModelConfig } = {}) {
  const now = Date.parse('2026-12-03T10:00:00Z');
  const settings = {
    enabled: true, language: 'en', betaTranslateTargetLang: 'zh-CN', betaSidebarTitleTranslate: true,
    betaSidebarTitleTranslateSince: now, betaThinkingEngine: 'ai', betaAiTranslateModel: 'local::gpt-5-mini',
    betaSidebarTitlePrompt: 'Use an action verb'
  };
  const target = { id: 'target', metadata: { createTime: new Date(now).toISOString() }, annotations: { title: '整理旧标题' } };
  const rows = new Map((conversations ?? [target]).map(row => [row.id, row]));
  const updates = [];
  const renamer = createConversationTitleAutoRenamer({
    getSettings: () => settings, translator, now: () => now, pollIntervalMs: 0,
    env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:42000', ANTIGRAVITY_CSRF_TOKEN: 'local-test-token' },
    resolveModelConfig: resolveModelConfig ?? (() => ({ ok: true, protocol: 'openai', baseUrl: 'https://api.example.com/v1', model: 'gpt-5-mini', apiKey: 'test-key' })),
    fetcher: async (url, init) => {
      const { conversationId, annotations } = JSON.parse(init.body);
      const method = url.split('/').at(-1);
      const row = rows.get(conversationId);
      let value;
      if (method === 'ListConversations') value = { conversations: [...rows.values()] };
      else if (method === 'GetConversation') value = { annotations: { title: '' }, conversation: row };
      else {
        assert.equal(method, 'UpdateConversation');
        updates.push([conversationId, annotations.title]);
        Object.assign(row.annotations, annotations);
        value = {};
      }
      return { ok: true, json: async () => structuredClone(value) };
    }
  });
  return { settings, target, rows, updates, renamer };
}

test('custom AI title rules rewrite same-language titles once using the independent target and reasoning budget', async () => {
  const payloads = [];
  const translator = createThinkingTranslator({ dataDir: null, fetcher: async (_url, init) => {
    payloads.push(JSON.parse(init.body));
    return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: '更新限额统计' }, finish_reason: 'stop' }] }) };
  } });
  const { settings, target, rows, updates, renamer } = titleRetitleFixture(translator);
  const sameMetadata = target.metadata;
  for (const [id, title] of [['url', 'https://example.com'], ['path', 'src/settings.mjs'], ['folder', 'src/components'], ['acronym', 'HTTP'], ['placeholder', 'New Conversation']]) {
    rows.set(id, { id, metadata: sameMetadata, annotations: { title } });
  }
  const historicalMetadata = { createTime: new Date(Date.parse(sameMetadata.createTime) - 60_000).toISOString() };
  rows.set('pinned-old', { id: 'pinned-old', metadata: historicalMetadata, conversation: { annotations: { title: '保留这段旧标题', pinned: true } } });
  assert.equal(extractConversationTitle({ annotations: { title: '   ' }, conversation: { annotations: { title: '内层标题' } } }), '内层标题');
  assert.deepEqual(await renamer.pollOnce(), { ok: true, renamed: 1 });
  assert.deepEqual(updates, [['target', '更新限额统计']]);
  assert.equal(payloads.length, 1);
  assert.match(payloads[0].messages[0].content, /zh-CN/);
  assert.match(payloads[0].messages[0].content, /Use an action verb/);
  assert.equal(payloads[0].max_tokens, 2048);
  settings.betaSidebarTitlePrompt = 'Use a noun';
  assert.deepEqual(await renamer.pollOnce(), { ok: true, renamed: 0 });
  assert.equal(payloads.length, 1);
  settings.betaSidebarTitlePrompt = '';
  rows.set('fresh', { id: 'fresh', metadata: sameMetadata, annotations: { title: '另一个中文标题' } });
  assert.deepEqual(await renamer.pollOnce(), { ok: true, renamed: 0 });
  assert.equal(payloads.length, 1);
});

test('manual title inference holds its own lock while polling finishes and stops', async () => {
  const started = Promise.withResolvers();
  const completion = Promise.withResolvers();
  const { renamer, settings, updates } = titleRetitleFixture({ translate: input => { started.resolve(input); return completion.promise; } });
  assert.deepEqual(await renamer.retitleConversation(''), { ok: false, code: 'no-conversation' });
  const manual = renamer.retitleConversation('target');
  const input = await started.promise;
  assert.equal(input.targetLang, 'zh-CN');
  assert.equal(input.text, '整理旧标题');
  assert.deepEqual(await renamer.pollOnce(), { ok: true, renamed: 0 });
  assert.deepEqual(await renamer.retitleConversation('target'), { ok: false, code: 'busy' });
  settings.betaSidebarTitleTranslate = false;
  renamer.sync();
  settings.betaSidebarTitleTranslate = true;
  assert.deepEqual(await renamer.retitleConversation('target'), { ok: false, code: 'busy' });
  completion.resolve({ ok: true, text: '新会话标题' });
  assert.equal((await manual).title, '新会话标题');
  assert.deepEqual(updates, [['target', '新会话标题']]);
});

test('manual retitle skips writing after a concurrent rename, pin, settings edit, or identical model result', async () => {
  for (const scenario of ['title-changed', 'pinned', 'settings-changed', 'identical']) {
    const started = Promise.withResolvers();
    const completion = Promise.withResolvers();
    const { renamer, target, settings, updates } = titleRetitleFixture({ translate: () => { started.resolve(); return completion.promise; } });
    target.state = { summary: 'Original generated conversation summary' };
    const manual = renamer.retitleConversation('target');
    await started.promise;
    if (scenario === 'title-changed') target.annotations.title = '我的手动标题';
    if (scenario === 'pinned') target.annotations.pinned = true;
    if (scenario === 'settings-changed') settings.betaTranslateTargetLang = 'ja';
    completion.resolve({ ok: true, text: scenario === 'identical' ? target.annotations.title : '模型生成的新标题' });
    const result = await manual;
    assert.equal(result.ok, true, scenario);
    assert.equal(result.unchanged, true, scenario);
    assert.equal(result.code, scenario === 'identical' ? undefined : scenario);
    assert.deepEqual(updates, [], scenario);
    if (scenario === 'title-changed') assert.equal(result.title, '我的手动标题');
  }
});

test('Issue #388: title auto-renamer makes zero ListConversations RPC calls while idle and wakes on new conversation activity', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const dir = mkdtempSync(join(tmpdir(), 'agy-title-388-'));
  const convsDir = join(dir, 'conversations');
  try {
    let curNow = Date.parse('2026-12-05T10:00:00Z');
    const startNow = curNow;
    const store = new Map([
      ['old-1', { id: 'old-1', metadata: { createTime: '2026-12-04T09:00:00Z' }, annotations: { title: 'Old Conversation' } }]
    ]);
    let listCalls = 0;
    const updates = [];
    let watchCb = null;
    const watcher = { closed: false, unref() {}, on() {}, close() { this.closed = true; } };
    const tickMicro = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };

    const renamer = createConversationTitleAutoRenamer({
      getSettings: () => ({ enabled: true, language: 'zh-CN', betaSidebarTitleTranslate: true, betaSidebarTitleTranslateSince: startNow, betaThinkingEngine: 'free' }),
      translator: { async translate({ text }) { return { ok: true, text: `译:${text}` }; } },
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:42000', ANTIGRAVITY_CSRF_TOKEN: 'tok-388' },
      dataDir: dir,
      conversationsDir: dir,
      watchDir: (_p, _opts, cb) => { watchCb = cb; return watcher; },
      pollIntervalMs: 4000,
      now: () => curNow,
      fetcher: async (url, init) => {
        const method = String(url).split('/').pop();
        const body = JSON.parse(init?.body || '{}');
        if (method === 'ListConversations') {
          listCalls += 1;
          return { ok: true, status: 200, async json() { return { conversations: [...store.values()] }; } };
        }
        if (method === 'GetConversation') return { ok: true, status: 200, async json() { return store.get(body.conversationId); } };
        if (method === 'UpdateConversation') {
          updates.push([body.conversationId, body.annotations.title]);
          store.get(body.conversationId).annotations.title = body.annotations.title;
          return { ok: true, status: 200, async json() { return store.get(body.conversationId); } };
        }
        throw new Error(`Unexpected ${method}`);
      }
    });

    // 1. Initial sync performs exactly 1 check, then stays 100% silent over 5 minutes of idle time
    renamer.sync();
    await tickMicro();
    assert.equal(renamer.isRunning(), true);
    assert.equal(listCalls, 1);
    curNow += 300_000;
    t.mock.timers.tick(300_000);
    await tickMicro();
    assert.equal(listCalls, 1, 'Idle state must make zero ListConversations RPC calls');

    // 2. Activity on historical conversation (already ignored) triggers zero RPC calls
    assert.equal(renamer.notifyActivity('old-1'), false);
    watchCb('change', 'old-1.db-wal');
    curNow += 60_000;
    t.mock.timers.tick(60_000);
    await tickMicro();
    assert.equal(listCalls, 1, 'Writes to historical conversations must not trigger ListConversations');

    // 3. Brand new conversation with placeholder title polls with bounded retry until title arrives, then sleeps again
    store.set('fresh-1', { id: 'fresh-1', metadata: { createTime: new Date(curNow).toISOString() }, annotations: { title: '' } });
    watchCb('rename', 'fresh-1.pb');
    curNow += 2000;
    t.mock.timers.tick(2000);
    await tickMicro();
    assert.equal(listCalls, 2);

    // Antigravity fills in auto-generated English title before retry fires
    store.get('fresh-1').annotations.title = 'Investigate High CPU Usage';
    curNow += 4500;
    t.mock.timers.tick(4500);
    await tickMicro();
    assert.equal(listCalls, 3);
    assert.deepEqual(updates, [['fresh-1', '译:Investigate High CPU Usage']]);

    // 4. Subsequent writes to already-translated conversation & prolonged idle trigger zero RPC calls
    assert.equal(renamer.notifyActivity('fresh-1'), false);
    watchCb('change', 'fresh-1.db-wal');
    curNow += 300_000;
    t.mock.timers.tick(300_000);
    await tickMicro();
    assert.equal(listCalls, 3, 'Must return to zero idle polling after translating');

    renamer.stop();
    assert.equal(watcher.closed, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('provisional state.summary skips do not lock out auto-generated annotations.title and preserve zero idle polling once finalized', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const dir = mkdtempSync(join(tmpdir(), 'agy-title-provisional-'));
  try {
    let curNow = Date.parse('2026-12-07T02:00:00Z');
    const startNow = curNow;
    const store = new Map([
      ['conv-zh-then-en', {
        id: 'conv-zh-then-en',
        metadata: { createTime: new Date(curNow + 1000).toISOString() },
        annotations: { title: '' },
        state: { summary: 'https://github.com/example/repo 更新一下本机的这个插件' }
      }],
      ['conv-zh-then-zh', {
        id: 'conv-zh-then-zh',
        metadata: { createTime: new Date(curNow + 1000).toISOString() },
        annotations: { title: '' },
        state: { summary: '帮我查一下插件为什么没有自动翻译' }
      }]
    ]);
    let listCalls = 0;
    const updates = [];
    let watchCb = null;
    const watcher = { closed: false, unref() {}, on() {}, close() { this.closed = true; } };
    const tickMicro = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };

    const renamer = createConversationTitleAutoRenamer({
      getSettings: () => ({ enabled: true, language: 'zh-CN', betaSidebarTitleTranslate: true, betaSidebarTitleTranslateSince: startNow, betaThinkingEngine: 'free' }),
      translator: { async translate({ text }) { return { ok: true, text: `译:${text}` }; } },
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:42000', ANTIGRAVITY_CSRF_TOKEN: 'tok-prov' },
      dataDir: dir,
      conversationsDir: dir,
      watchDir: (_p, _opts, cb) => { watchCb = cb; return watcher; },
      pollIntervalMs: 4000,
      now: () => curNow,
      fetcher: async (url, init) => {
        const method = String(url).split('/').pop();
        const body = JSON.parse(init?.body || '{}');
        if (method === 'ListConversations') {
          listCalls += 1;
          return { ok: true, status: 200, async json() { return { conversations: [...store.values()] }; } };
        }
        if (method === 'GetConversation') return { ok: true, status: 200, async json() { return store.get(body.conversationId); } };
        if (method === 'UpdateConversation') {
          updates.push([body.conversationId, body.annotations.title]);
          const conv = store.get(body.conversationId);
          conv.annotations.title = body.annotations.title;
          return { ok: true, status: 200, async json() { return conv; } };
        }
        throw new Error(`Unexpected ${method}`);
      }
    });

    // 1. Initial poll sees provisional Chinese summaries -> marked provisional, triggers bounded retry
    renamer.sync();
    await tickMicro();
    assert.equal(listCalls, 1);
    assert.equal(store.get('conv-zh-then-en').annotations.title, '');
    assert.equal(renamer.notifyActivity('conv-zh-then-en'), true);

    // 2. Antigravity generates an English title for conv-zh-then-en and a Chinese title for conv-zh-then-zh
    store.get('conv-zh-then-en').annotations.title = 'Updating Auto Commit Plugin';
    store.get('conv-zh-then-zh').annotations.title = '自动翻译排查';
    curNow += 4500;
    t.mock.timers.tick(4500);
    await tickMicro();

    assert.equal(listCalls, 2);
    assert.deepEqual(updates, [['conv-zh-then-en', '译:Updating Auto Commit Plugin']]);
    assert.equal(store.get('conv-zh-then-zh').annotations.title, '自动翻译排查');

    // 3. Both conversations are now finalized (non-provisional): subsequent writes trigger zero ListConversations RPCs
    assert.equal(renamer.notifyActivity('conv-zh-then-en'), false);
    assert.equal(renamer.notifyActivity('conv-zh-then-zh'), false);
    watchCb('change', 'conv-zh-then-zh.db-wal');
    curNow += 300_000;
    t.mock.timers.tick(300_000);
    await tickMicro();
    assert.equal(listCalls, 2, 'Finalized Chinese and translated titles must return to zero idle RPC calls');

    // 4. Summary-only provisional conversation that never gets annotations.title stops retrying after bounded cap
    store.set('conv-never-explicit', {
      id: 'conv-never-explicit',
      metadata: { createTime: new Date(curNow + 1000).toISOString() },
      annotations: { title: '' },
      state: { summary: '永远没有生成标题的中文提问' }
    });
    watchCb('rename', 'conv-never-explicit.db');
    curNow += 2000;
    t.mock.timers.tick(2000);
    await tickMicro();
    const listBeforeCap = listCalls;
    for (let i = 0; i < 8; i += 1) {
      curNow += 35_000;
      t.mock.timers.tick(35_000);
      await tickMicro();
    }
    assert.ok(listCalls - listBeforeCap <= 6, `Expected bounded provisional retries (<= 6), got ${listCalls - listBeforeCap}`);
    const listAtCap = listCalls;
    curNow += 300_000;
    t.mock.timers.tick(300_000);
    await tickMicro();
    assert.equal(listCalls, listAtCap, 'Must stay completely idle after provisional retry cap is exhausted');

    renamer.stop();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('provisional state.summary race with annotations.title and legacy v1 state self-heal on next poll', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-title-race-v1-'));
  try {
    const startMs = Date.parse('2026-12-07T01:00:00Z');
    const statePath = join(dir, 'title-translate-state.json');

    // Legacy v1 state file has a prematurely skipped Chinese summary whose annotations.title is now English,
    // plus a finalized Chinese title that should remain untranslated and upgrade to v2 non-provisional.
    writeFileSync(statePath, JSON.stringify({
      version: 1,
      enabledSince: startMs,
      processed: [
        {
          id: 'legacy-missed-en',
          title: '现在commit是将所有的更改一起commit，能否改成仅将本次对话的更改commit？',
          translatedTitle: '现在commit是将所有的更改一起commit，能否改成仅将本次对话的更改commit？',
          processedAt: startMs + 2000
        },
        {
          id: 'legacy-final-zh',
          title: '已有中文正式标题',
          translatedTitle: '已有中文正式标题',
          processedAt: startMs + 3000
        }
      ]
    }), 'utf8');

    const store = new Map([
      ['legacy-missed-en', {
        id: 'legacy-missed-en',
        metadata: { createTime: new Date(startMs + 500).toISOString() },
        annotations: { title: 'Selective Git Commit Control' },
        state: { summary: '现在commit是将所有的更改一起commit，能否改成仅将本次对话的更改commit？' }
      }],
      ['legacy-final-zh', {
        id: 'legacy-final-zh',
        metadata: { createTime: new Date(startMs + 600).toISOString() },
        annotations: { title: '已有中文正式标题' },
        state: { summary: '原始提问' }
      }],
      ['race-summary-to-title', {
        id: 'race-summary-to-title',
        metadata: { createTime: new Date(startMs + 5000).toISOString() },
        annotations: { title: '' },
        state: { summary: 'Failed to Push' }
      }]
    ]);

    const updates = [];
    const renamer = createConversationTitleAutoRenamer({
      getSettings: () => ({ enabled: true, language: 'zh-CN', betaSidebarTitleTranslate: true, betaSidebarTitleTranslateSince: startMs, betaThinkingEngine: 'free' }),
      translator: {
        async translate({ text }) {
          // Simulate annotations.title arriving while translating provisional state.summary
          if (text === 'Failed to Push') {
            store.get('race-summary-to-title').annotations.title = 'Git Push Upstream Branch Mismatch';
          }
          return { ok: true, text: `译:${text}` };
        }
      },
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:42000', ANTIGRAVITY_CSRF_TOKEN: 'tok-v1' },
      dataDir: dir,
      pollIntervalMs: 0,
      now: () => startMs + 10_000,
      fetcher: async (url, init) => {
        const method = String(url).split('/').pop();
        const body = JSON.parse(init?.body || '{}');
        if (method === 'ListConversations') return { ok: true, status: 200, async json() { return { conversations: [...store.values()] }; } };
        if (method === 'GetConversation') return { ok: true, status: 200, async json() { return store.get(body.conversationId); } };
        if (method === 'UpdateConversation') {
          updates.push([body.conversationId, body.annotations.title]);
          store.get(body.conversationId).annotations.title = body.annotations.title;
          return { ok: true, status: 200, async json() { return store.get(body.conversationId); } };
        }
        throw new Error(`Unexpected ${method}`);
      }
    });

    // Poll 1: heals legacy-missed-en, upgrades legacy-final-zh to non-provisional v2, and sees race-summary-to-title transition
    const poll1 = await renamer.pollOnce();
    assert.equal(poll1.renamed, 1);
    assert.deepEqual(updates, [['legacy-missed-en', '译:Selective Git Commit Control']]);

    // Poll 2: translates the newly landed annotations.title on race-summary-to-title instead of permanently locking it
    const poll2 = await renamer.pollOnce();
    assert.equal(poll2.renamed, 1);
    assert.deepEqual(updates, [
      ['legacy-missed-en', '译:Selective Git Commit Control'],
      ['race-summary-to-title', '译:Git Push Upstream Branch Mismatch']
    ]);

    const saved = JSON.parse(readFileSync(statePath, 'utf8'));
    assert.equal(saved.version, 2);
    const savedFinalZh = saved.processed.find(item => item.id === 'legacy-final-zh');
    assert.equal(savedFinalZh?.provisional, undefined);
    renamer.stop();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Issue #420: auto-translates new pinned and mid-flight pinned conversations while protecting historical pinned, concurrent manual renames, processed history, and manual retitle', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-title-420-'));
  try {
    const t0 = Date.parse('2026-12-07T08:00:00Z');
    const createdIso = new Date(t0 + 5_000).toISOString();
    const historicalIso = new Date(t0 - 60_000).toISOString();
    const store = new Map([
      ['pinned-old', { id: 'pinned-old', metadata: { createTime: historicalIso }, annotations: { title: 'Legacy Pinned Title', pinned: true } }],
      ['pinned-explicit', { id: 'pinned-explicit', metadata: { createTime: createdIso }, annotations: { title: 'Auto Pinned Explicit Title', pinned: true } }],
      ['pinned-summary', { id: 'pinned-summary', metadata: { createTime: createdIso }, annotations: { title: '', pinned: true }, state: { summary: 'Auto Pinned Summary Only' } }],
      ['unpinned-new', { id: 'unpinned-new', metadata: { createTime: createdIso }, annotations: { title: 'Regular Unpinned Title', pinned: false } }],
      ['midflight-pin', { id: 'midflight-pin', metadata: { createTime: createdIso }, annotations: { title: 'Pinned Mid Flight Title', pinned: false } }],
      ['pinned-provisional', { id: 'pinned-provisional', metadata: { createTime: createdIso }, annotations: { title: '', pinned: true }, state: { summary: '帮我修复自动置顶翻译问题' } }]
    ]);
    const translatedInputs = [];
    const updates = [];
    const createRenamer = () => createConversationTitleAutoRenamer({
      dataDir: dir,
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:42000', ANTIGRAVITY_CSRF_TOKEN: 'tok-420' },
      getSettings: () => ({ enabled: true, language: 'zh-CN', betaSidebarTitleTranslate: true, betaSidebarTitleTranslateSince: t0, betaThinkingEngine: 'free' }),
      translator: {
        async translate({ text }) {
          translatedInputs.push(text);
          if (text === 'Pinned Mid Flight Title') {
            store.get('midflight-pin').annotations.pinned = true;
          }
          if (text === 'Before Manual Rename') {
            store.get('pinned-renamed').annotations.title = '我的手动置顶标题';
          }
          return { ok: true, text: `译:${text}` };
        }
      },
      fetcher: async (url, init) => {
        const method = String(url).split('/').pop();
        const body = JSON.parse(init?.body || '{}');
        if (method === 'ListConversations') {
          return { ok: true, status: 200, async json() { return { conversations: structuredClone([...store.values()]) }; } };
        }
        if (method === 'GetConversation') {
          return { ok: true, status: 200, async json() { return { conversation: structuredClone(store.get(body.conversationId)) }; } };
        }
        if (method === 'UpdateConversation') {
          updates.push([body.conversationId, body.annotations.title]);
          Object.assign(store.get(body.conversationId).annotations, body.annotations);
          return { ok: true, status: 200, async json() { return { ok: true }; } };
        }
        throw new Error(`Unexpected ${method}`);
      },
      pollIntervalMs: 0,
      now: () => t0 + 10_000
    });

    const renamer = createRenamer();
    const poll1 = await renamer.pollOnce();
    assert.deepEqual(poll1, { ok: true, renamed: 4 });
    assert.deepEqual(updates, [
      ['pinned-explicit', '译:Auto Pinned Explicit Title'],
      ['pinned-summary', '译:Auto Pinned Summary Only'],
      ['unpinned-new', '译:Regular Unpinned Title'],
      ['midflight-pin', '译:Pinned Mid Flight Title']
    ]);
    assert.equal(store.get('pinned-old').annotations.title, 'Legacy Pinned Title');
    assert.equal(store.get('midflight-pin').annotations.pinned, true);
    assert.equal(store.get('pinned-provisional').annotations.title, '');
    assert.equal(translatedInputs.includes('Legacy Pinned Title'), false);

    // Manually rename an already-processed pinned conversation, land explicit English title on the provisional pinned one,
    // and add a new pinned conversation that gets renamed concurrently during translation.
    store.get('pinned-explicit').annotations.title = 'Manually Restored English';
    store.get('pinned-provisional').annotations.title = 'Fix Auto Pin Translation';
    store.set('pinned-renamed', { id: 'pinned-renamed', metadata: { createTime: createdIso }, annotations: { title: 'Before Manual Rename', pinned: true } });

    const poll2 = await renamer.pollOnce();
    assert.deepEqual(poll2, { ok: true, renamed: 1 });
    assert.equal(store.get('pinned-explicit').annotations.title, 'Manually Restored English');
    assert.equal(store.get('pinned-provisional').annotations.title, '译:Fix Auto Pin Translation');
    assert.equal(store.get('pinned-renamed').annotations.title, '我的手动置顶标题');
    assert.equal(updates.length, 5);
    renamer.stop();

    // Reload against persisted title-translate-state.json: already-processed pinned conversations stay untouched.
    const translatedCountBeforeReload = translatedInputs.length;
    const reloaded = createRenamer();
    assert.deepEqual(await reloaded.pollOnce(), { ok: true, renamed: 0 });
    assert.equal(translatedInputs.length, translatedCountBeforeReload);
    assert.equal(updates.length, 5);
    reloaded.stop();

    // Manual retitleConversation() keeps its pinned protection intact (including nested conversation.annotations).
    let manualTranslateCalls = 0;
    const manualFixture = titleRetitleFixture({
      async translate() {
        manualTranslateCalls += 1;
        return { ok: true, text: '不应写入' };
      }
    });
    manualFixture.target.annotations.pinned = true;
    assert.deepEqual(await manualFixture.renamer.retitleConversation('target'), {
      ok: true,
      unchanged: true,
      code: 'pinned',
      title: '整理旧标题'
    });
    assert.equal(manualTranslateCalls, 0);
    assert.deepEqual(manualFixture.updates, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Issue #491: watcher ignores .db-shm, 0-byte .db-wal, historical .db files, and ListConversations scan bursts', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const dir = mkdtempSync(join(tmpdir(), 'agy-title-491-'));
  try {
    let curNow = Date.parse('2026-12-09T10:00:00Z');
    const enabledSince = curNow;
    // Create a historical subagent .db (older than enabledSince) and a 0-byte .db-wal on disk
    const oldDb = join(dir, 'subagent-old.db');
    writeFileSync(oldDb, 'sqlite-dummy');
    const oldDate = new Date(enabledSince - 3600_000);
    utimesSync(oldDb, oldDate, oldDate);
    for (const filename of ['subagent-in-scan.db', 'subagent-tail.db']) {
      const path = join(dir, filename);
      writeFileSync(path, 'sqlite-dummy');
      const recentDate = new Date(enabledSince - 1000);
      utimesSync(path, recentDate, recentDate);
    }
    writeFileSync(join(dir, 'subagent-zero.db-wal'), '');

    const store = new Map([['previously-ignored', {
      id: 'previously-ignored',
      metadata: { createTime: oldDate.toISOString() }
    }]]);
    const ignoredPb = join(dir, 'previously-ignored.pb');
    writeFileSync(ignoredPb, 'conversation');
    utimesSync(ignoredPb, oldDate, oldDate);
    let listCalls = 0;
    let watchCb = null;
    const watcher = { closed: false, unref() {}, on() {}, close() { this.closed = true; } };
    const tickMicro = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };

    const renamer = createConversationTitleAutoRenamer({
      getSettings: () => ({ enabled: true, language: 'zh-CN', betaSidebarTitleTranslate: true, betaSidebarTitleTranslateSince: enabledSince, betaThinkingEngine: 'free' }),
      translator: { async translate({ text }) { return { ok: true, text: `译:${text}` }; } },
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:42000', ANTIGRAVITY_CSRF_TOKEN: 'tok-491' },
      dataDir: dir,
      conversationsDir: dir,
      watchDir: (_p, _opts, cb) => { watchCb = cb; return watcher; },
      pollIntervalMs: 4000,
      now: () => curNow,
      fetcher: async (url) => {
        const method = String(url).split('/').pop();
        if (method === 'ListConversations') {
          listCalls += 1;
          // Simulate ListConversations opening historical subagent DBs during the scan
          watchCb?.('rename', 'subagent-in-scan.db-shm');
          watchCb?.('change', 'subagent-in-scan.db');
          return { ok: true, status: 200, async json() { return { conversations: [...store.values()] }; } };
        }
        throw new Error(`Unexpected ${method}`);
      }
    });

    renamer.sync();
    await tickMicro();
    assert.equal(listCalls, 1);

    // Tail events arriving within post-ListConversations cooldown window (500ms after poll) must not re-trigger
    curNow += 500;
    watchCb('rename', 'subagent-tail.db-shm');
    watchCb('change', 'subagent-tail.db');
    curNow += 10_000;
    t.mock.timers.tick(10_000);
    await tickMicro();
    assert.equal(listCalls, 1, 'ListConversations self-generated scan noise must not re-trigger polling');

    // Even after cooldown expires, .db-shm, 0-byte .db-wal, and historical .db files must trigger zero RPCs
    watchCb('rename', 'unlisted-subagent-123.db-shm');
    watchCb('change', 'subagent-zero.db-wal');
    watchCb('change', 'subagent-old.db');
    watchCb('change', 'previously-ignored.pb');
    curNow += 30_000;
    t.mock.timers.tick(30_000);
    await tickMicro();
    assert.equal(listCalls, 1, '.db-shm, 0-byte .db-wal, and historical .db files must trigger zero RPCs');

    // A later write to the same ignored DB must wake the renamer.
    const newDate = new Date(curNow);
    utimesSync(oldDb, newDate, newDate);
    watchCb('change', 'subagent-old.db');
    curNow += 2000;
    t.mock.timers.tick(2000);
    await tickMicro();
    assert.equal(listCalls, 2, 'An ignored conversation with a newer mtime must be re-evaluated');

    curNow += 5000;
    t.mock.timers.tick(5000);
    utimesSync(ignoredPb, new Date(curNow), new Date(curNow));
    watchCb('change', 'previously-ignored.pb');
    curNow += 2000;
    t.mock.timers.tick(2000);
    await tickMicro();
    assert.equal(listCalls, 3, 'An ignored .pb file with a newer mtime must be re-evaluated');

    renamer.stop();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Issue #491: coalesces new conversation files seen during a scan and its cooldown', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const dir = mkdtempSync(join(tmpdir(), 'agy-title-deferred-'));
  const { promise: firstList, resolve: finishFirstList } = Promise.withResolvers();
  const emptyList = { ok: true, status: 200, async json() { return { conversations: [] }; } };
  let curNow = Date.now();
  let listCalls = 0;
  let watchCb;
  const renamer = createConversationTitleAutoRenamer({
    getSettings: () => ({ enabled: true, language: 'zh-CN', betaSidebarTitleTranslate: true }),
    env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:42000', ANTIGRAVITY_CSRF_TOKEN: 'tok-491' },
    dataDir: dir,
    conversationsDir: dir,
    watchDir: (_path, _options, cb) => { watchCb = cb; return { close() {} }; },
    now: () => curNow,
    fetcher: async () => (++listCalls === 1 ? firstList : emptyList)
  });
  t.after(() => {
    renamer.stop();
    rmSync(dir, { recursive: true, force: true });
  });
  const addConversation = filename => {
    writeFileSync(join(dir, filename), 'conversation');
    watchCb('rename', filename);
    watchCb('change', filename);
  };
  const advance = async ms => {
    curNow += ms;
    t.mock.timers.tick(ms);
    await new Promise(resolve => setImmediate(resolve));
  };

  renamer.sync();
  addConversation('during-scan.pb');
  await advance(5000);
  assert.equal(listCalls, 1);
  finishFirstList(emptyList);
  await advance(0);
  await advance(1499);
  assert.equal(listCalls, 1);
  await advance(1);
  assert.equal(listCalls, 2);
  addConversation('during-cooldown.pb');
  addConversation('also-during-cooldown.pb');
  await advance(1500);
  assert.equal(listCalls, 3);
  await advance(30_000);
  assert.equal(listCalls, 3);
});
