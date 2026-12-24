// @author zhongzhaorui
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import vm from 'node:vm';
import {
  SUBAGENT_ADAPTER_FILENAME,
  discoverCompanionSubagentAdapters,
  listCompanionMods,
  validateSubagentAdapterManifest
} from '../lib/companion-mods.mjs';
import {
  COMPANION_MAX_QUOTA_STDOUT,
  COMPANION_QUOTA_CACHE_TTL_MS,
  COMPANION_QUOTA_TIMEOUT_MS,
  clearCompanionAdapterCaches,
  readCompanionAdapterQuota,
  readTrustedCompanionQuotas
} from '../lib/companion-adapter-bridge.mjs';
import { startNativeIntegration } from '../lib/native-host.mjs';
import { createSettingsStore } from '../lib/settings.mjs';

const MOD_ID = 'agy-powertools-mods-buddy';
const ADAPTER_ID = 'buddy-bridge';
const MONTHLY_PILL = { id: 'monthly', window: 'monthly', label: '月', labelEn: 'mo', remainingFraction: 0.33, usedCredits: 240, totalCredits: 360, resetsAt: 1767225600, detail: '240 / 360 credits used', tone: 'warning' };
const QUOTA_PAYLOAD = { available: true, label: 'CodeBuddy', pills: [MONTHLY_PILL] };
const EMPTY_PILL = { id: '', window: '', label: '', labelEn: '', remainingFraction: 0, usedCredits: null, totalCredits: null, resetsAt: null, detail: '', tone: '' };

const QUOTA_ADAPTER_CODE = `
import { appendFileSync } from 'node:fs';

const emit = obj => process.stdout.write(JSON.stringify(obj) + '\\n');
let raw = '';
for await (const chunk of process.stdin) raw += chunk;
const req = JSON.parse(raw || '{}');
if (process.env.QUOTA_SENTINEL) appendFileSync(process.env.QUOTA_SENTINEL, [req.action, req.adapterId, req.modId].join(' ') + '\\n', 'utf8');
if (process.env.QUOTA_MODE === 'hang') {
  setInterval(() => {}, 1000);
} else {
  emit(${JSON.stringify(QUOTA_PAYLOAD)});
}
`;

function makeTempDir(prefix) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  return { dir, clean: () => rmSync(dir, { recursive: true, force: true }) };
}

function createQuotaMod(pluginsDir, capabilities = {}) {
  const modDir = join(pluginsDir, MOD_ID);
  mkdirSync(modDir, { recursive: true });
  writeFileSync(join(modDir, 'plugin.json'), JSON.stringify({
    name: MOD_ID, displayName: 'Buddy Bridge', version: '1.0.0', author: 'tester', description: 'Fixture quota adapter'
  }), 'utf8');
  writeFileSync(join(modDir, SUBAGENT_ADAPTER_FILENAME), JSON.stringify({
    schemaVersion: 1, id: ADAPTER_ID, displayName: 'Buddy Bridge', runtime: 'node', entry: 'adapter.mjs',
    capabilities: { streaming: true, resume: true, ...capabilities }
  }), 'utf8');
  writeFileSync(join(modDir, 'adapter.mjs'), QUOTA_ADAPTER_CODE, 'utf8');
  return modDir;
}

function makeAdapter(overrides = {}) {
  return {
    id: ADAPTER_ID,
    entryPath: '/mods/buddy/adapter.mjs',
    modId: MOD_ID,
    displayName: 'Buddy Bridge',
    trusted: true,
    capabilities: { quota: true },
    ...overrides
  };
}

// replyFor(args) returns { stdout, code, error } for the child, or null to keep it open.
function fakeSpawner(replyFor) {
  const calls = [];
  const spawnFn = (cmd, args, opts) => {
    const child = new EventEmitter();
    child.stdout = Object.assign(new EventEmitter(), { setEncoding() { return child.stdout; } });
    child.stderr = { on() {}, setEncoding() {} };
    child.stdin = {
      once() {},
      end(chunk, encoding) {
        calls.push({ cmd, args, opts, stdin: chunk, encoding });
        const reply = replyFor?.(args);
        if (!reply) return;
        setImmediate(() => {
          if (reply.stdout) child.stdout.emit('data', reply.stdout);
          if (reply.error) return child.emit('error', new Error('spawn failed'));
          child.emit('close', reply.code ?? 0);
        });
      }
    };
    child.kill = () => { setImmediate(() => child.emit('close', null)); return true; };
    return child;
  };
  return { spawnFn, calls };
}

const pill = (id, patch = {}) => ({ ...EMPTY_PILL, id, ...patch });

test.afterEach(() => clearCompanionAdapterCaches());

test('manifest parsing exposes capabilities.quota as an opt-in boolean', () => {
  const tmp = makeTempDir('agy-quota-manifest-');
  try {
    const pluginsDir = join(tmp.dir, 'plugins');
    const modDir = createQuotaMod(pluginsDir, { quota: true, images: false });
    const { quota, ...otherCaps } = JSON.parse(readFileSync(join(modDir, SUBAGENT_ADAPTER_FILENAME), 'utf8')).capabilities;
    const capsFor = capabilities => validateSubagentAdapterManifest(
      { schemaVersion: 1, id: ADAPTER_ID, entry: 'adapter.mjs', capabilities },
      { realModRoot: modDir }
    ).adapter.capabilities;

    assert.equal(capsFor({ ...otherCaps, quota: true }).quota, true);
    assert.equal(capsFor({ ...otherCaps, quota: 'yes' }).quota, false);
    assert.equal(capsFor(otherCaps).quota, false);

    const discovered = discoverCompanionSubagentAdapters({ home: tmp.dir, pluginsDir, trustedModIds: [MOD_ID] });
    assert.equal(discovered.adapters.length, 1);
    assert.equal(discovered.adapters[0].capabilities.quota, true);
    assert.equal(discovered.adapters[0].trusted, true);
    const listed = listCompanionMods({ home: tmp.dir, pluginsDir }).mods.find(mod => mod.id === MOD_ID);
    assert.equal(listed.subagentAdapter.capabilities.quota, true);
    assert.equal(listed.subagentAdapter.capabilities.images, false);
  } finally {
    tmp.clean();
  }
});

test('quota bridge writes the v1 request line and skips adapters that do not declare quota', async () => {
  const { spawnFn, calls } = fakeSpawner(() => ({ stdout: JSON.stringify(QUOTA_PAYLOAD) + '\n' }));
  assert.equal(await readCompanionAdapterQuota(null), null);
  assert.equal(await readCompanionAdapterQuota(makeAdapter({ capabilities: {} }), { spawnFn }), null);
  assert.equal(await readCompanionAdapterQuota(makeAdapter({ capabilities: { quota: 'yes' } }), { spawnFn }), null);
  assert.equal(await readCompanionAdapterQuota(makeAdapter({ entryPath: '' }), { spawnFn }), null);
  assert.equal(calls.length, 0);

  assert.deepEqual(await readCompanionAdapterQuota(makeAdapter(), { spawnFn }), { label: 'CodeBuddy', pills: [MONTHLY_PILL] });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].args, ['/mods/buddy/adapter.mjs', 'quota']);
  assert.equal(calls[0].cmd, process.execPath);
  assert.equal(calls[0].opts.shell, false);
  assert.equal(calls[0].opts.cwd, '/mods/buddy');
  assert.equal(calls[0].stdin, `${JSON.stringify({ protocolVersion: 1, action: 'quota', adapterId: ADAPTER_ID, modId: MOD_ID })}\n`);
});

test('quota bridge drops unusable pills, clamps fractions, and rejects control characters', async () => {
  const run = payload => readCompanionAdapterQuota(makeAdapter(), { force: true, spawnFn: fakeSpawner(() => ({ stdout: payload })).spawnFn });

  assert.equal(await run(''), null);
  assert.equal(await run('not json'), null);
  assert.equal(await run('{"available":false}'), null);
  assert.equal(await run('{"available":true,"label":"X","pills":[]}'), null);
  assert.equal(await run('{"available":true,"pills":[{"window":"5h"}]}'), null);

  const crowded = await run(JSON.stringify({
    available: true,
    label: 'Bad\u0000Label',
    pills: [
      { id: 'a', window: '5h', remainingFraction: 1.9 },
      { id: 'b', window: 'weekly', remainingFraction: -0.4 },
      { id: 'c\u001f', window: 'monthly', remainingFraction: 0.5 },
      { id: 'd', window: 'custom', remainingFraction: '0.5' },
      { id: 'e', window: 'custom', remainingFraction: 'abc' },
      { id: 'f', window: 'custom', remainingFraction: null },
      { id: 'g', window: 'custom', remainingFraction: '' },
      { id: 'h', window: 'custom', remainingFraction: false },
      { id: 'i', window: 'custom', remainingFraction: true },
      ...Array.from({ length: 6 }, (_, i) => ({ id: `x${i}`, window: '5h', remainingFraction: 0.1 }))
    ]
  }));
  assert.deepEqual(crowded, {
    label: '',
    pills: [
      pill('a', { window: '5h', remainingFraction: 1 }),
      pill('b', { window: 'weekly', remainingFraction: 0 }),
      pill('d', { window: 'custom', remainingFraction: 0.5 }),
      pill('x0', { window: '5h', remainingFraction: 0.1 })
    ]
  });
  const partial = await run(JSON.stringify({
    available: true,
    pills: [{ id: 'm', window: 'monthly', remainingFraction: '0.2', usedCredits: 80, totalCredits: '100', resetsAt: '2027-02-01T00:00:00.000Z', detail: 'line\nbreak', tone: 'loud' }]
  }));
  assert.deepEqual(partial, {
    label: '',
    pills: [pill('m', { window: 'monthly', remainingFraction: 0.2, usedCredits: 80, totalCredits: 100, resetsAt: Date.parse('2027-02-01T00:00:00.000Z') / 1000 })]
  });
  assert.equal(partial.pills[0].detail, '', 'control characters are rejected instead of sanitized');
});

test('quota bridge caches for 60s unless forced and returns null on timeout, spawn failure, non-zero exit, or oversized output', async () => {
  assert.equal(COMPANION_QUOTA_CACHE_TTL_MS, 60_000);
  assert.equal(COMPANION_QUOTA_TIMEOUT_MS, 4_000);
  assert.equal(COMPANION_MAX_QUOTA_STDOUT, 128 * 1024);
  let clock = 1_000_000;
  const now = () => clock;
  const { spawnFn, calls } = fakeSpawner(() => ({ stdout: JSON.stringify(QUOTA_PAYLOAD) }));
  const opts = { spawnFn, now };

  assert.ok(await readCompanionAdapterQuota(makeAdapter(), opts));
  await readCompanionAdapterQuota(makeAdapter(), opts);
  assert.equal(calls.length, 1, 'a warm cache skips the spawn');
  await readCompanionAdapterQuota(makeAdapter(), { ...opts, force: true });
  assert.equal(calls.length, 2, 'force bypasses the cache');
  clock += COMPANION_QUOTA_CACHE_TTL_MS - 1;
  await readCompanionAdapterQuota(makeAdapter(), opts);
  assert.equal(calls.length, 2);
  clock += 2;
  await readCompanionAdapterQuota(makeAdapter(), opts);
  assert.equal(calls.length, 3, 'an expired entry spawns again');
  clearCompanionAdapterCaches();
  await readCompanionAdapterQuota(makeAdapter(), opts);
  assert.equal(calls.length, 4);

  const startedAt = Date.now();
  assert.equal(await readCompanionAdapterQuota(makeAdapter(), { force: true, spawnFn: fakeSpawner(() => null).spawnFn, timeoutMs: 100 }), null);
  assert.ok(Date.now() - startedAt < 5_000, 'a hanging adapter is terminated at the timeout');
  assert.equal(await readCompanionAdapterQuota(makeAdapter(), { force: true, spawnFn: () => { throw new Error('ENOENT'); } }), null);
  assert.equal(await readCompanionAdapterQuota(makeAdapter(), { force: true, spawnFn: fakeSpawner(() => ({ error: true })).spawnFn }), null);
  assert.equal(await readCompanionAdapterQuota(makeAdapter(), { force: true, spawnFn: fakeSpawner(() => ({ code: 1, stdout: JSON.stringify(QUOTA_PAYLOAD) })).spawnFn }), null);
  assert.equal(await readCompanionAdapterQuota(makeAdapter(), { force: true, spawnFn: fakeSpawner(() => ({ stdout: 'x'.repeat(COMPANION_MAX_QUOTA_STDOUT + 1) })).spawnFn }), null);
  const roomy = JSON.stringify({ ...QUOTA_PAYLOAD, label: 'x'.repeat(100_000) });
  assert.ok(Buffer.byteLength(roomy) < COMPANION_MAX_QUOTA_STDOUT);
  assert.equal((await readCompanionAdapterQuota(makeAdapter(), { force: true, spawnFn: fakeSpawner(() => ({ stdout: roomy })).spawnFn })).label.length, 40);
});

test('quota bridge runs the real adapter process and times out a hung one', async t => {
  const tmp = makeTempDir('agy-quota-real-');
  t.after(() => tmp.clean());
  const sentinel = join(tmp.dir, 'sentinel');
  const adapter = { ...makeAdapter(), entryPath: join(createQuotaMod(join(tmp.dir, 'plugins'), { quota: true }), 'adapter.mjs') };

  assert.deepEqual(await readCompanionAdapterQuota(adapter, { env: { ...process.env, QUOTA_SENTINEL: sentinel } }), { label: 'CodeBuddy', pills: [MONTHLY_PILL] });
  assert.equal(readFileSync(sentinel, 'utf8'), `quota ${ADAPTER_ID} ${MOD_ID}\n`);
  const startedAt = Date.now();
  assert.equal(await readCompanionAdapterQuota(adapter, { env: { ...process.env, QUOTA_SENTINEL: sentinel, QUOTA_MODE: 'hang' }, force: true, timeoutMs: 300 }), null);
  assert.ok(Date.now() - startedAt < 8_000);
  assert.equal(readFileSync(sentinel, 'utf8'), `quota ${ADAPTER_ID} ${MOD_ID}\nquota ${ADAPTER_ID} ${MOD_ID}\n`);
});

test('readTrustedCompanionQuotas aggregates every trusted quota adapter with allSettled isolation', async () => {
  const stamp = 1_700_000_000_000;
  const realNow = Date.now;
  Date.now = () => stamp;
  const replies = new Map([
    ['/mods/buddy/adapter.mjs', { stdout: JSON.stringify(QUOTA_PAYLOAD) }],
    ['/mods/other/adapter.mjs', null]
  ]);
  const { spawnFn, calls } = fakeSpawner(args => replies.get(args[0]) ?? { stdout: '{"available":false}' });
  const adapters = [
    makeAdapter(),
    makeAdapter({ id: 'other-cli', entryPath: '/mods/other/adapter.mjs' }),
    makeAdapter({ id: 'untrusted', entryPath: '/mods/untrusted/adapter.mjs', trusted: false }),
    makeAdapter({ id: 'no-quota', entryPath: '/mods/no-quota/adapter.mjs', capabilities: {} }),
    null
  ];
  const expected = [{ adapterId: ADAPTER_ID, modId: MOD_ID, label: 'CodeBuddy', pills: [MONTHLY_PILL], fetchedAt: stamp }];
  try {
    assert.deepEqual(await readTrustedCompanionQuotas(adapters, { spawnFn, now: () => stamp, timeoutMs: 100 }), expected);
    assert.deepEqual(calls.map(call => call.args[0]), ['/mods/buddy/adapter.mjs', '/mods/other/adapter.mjs'], 'untrusted and non-quota adapters are never spawned');
    assert.deepEqual(await readTrustedCompanionQuotas(adapters, { spawnFn, now: () => stamp, timeoutMs: 100, force: true }), expected);
    assert.equal(calls.length, 4);
  } finally {
    Date.now = realNow;
  }
  assert.deepEqual(await readTrustedCompanionQuotas(null), []);
  assert.deepEqual(await readTrustedCompanionQuotas([makeAdapter()], { spawnFn: () => { throw new Error('ENOENT'); } }), []);
});

test('OverviewQuota renders companion rows with window labels, credit pills, and keeps the native badge independent', () => {
  let options = { language: 'en', overviewQuota: false, overviewCodexQuota: false };
  const groups = [{ displayName: 'Gemini', buckets: [{ window: '5h', remainingFraction: 0.8 }] }];
  const companionQuotas = [
    {
      adapterId: ADAPTER_ID, modId: MOD_ID, label: 'CodeBuddy', fetchedAt: 1,
      pills: [
        { ...MONTHLY_PILL, resetsAt: Math.floor(Date.now() / 1000) + 3600 },
        { id: 'five', window: '5h', remainingFraction: 0.5 },
        { id: 'week', window: 'weekly', remainingFraction: 0.05 },
        { id: 'gone', window: '5h', remainingFraction: 0.9, resetsAt: Math.floor(Date.now() / 1000) - 10 }
      ]
    },
    { adapterId: 'other-cli', label: '', pills: [{ id: 'burst', window: 'burst', label: '突发', labelEn: 'Burst', remainingFraction: 0.7 }] },
    { adapterId: 'empty-cli', pills: [] }
  ];
  let expanded = true;
  let remote = false;
  const timers = [];
  let refreshes = 0;
  const ctx = vm.createContext({
    React: { createElement: (type, props, ...children) => ({ type, props, children }), useState: () => [expanded, () => {}], useEffect: fn => fn() },
    document: { head: { append() {} }, createElement: () => ({ dataset: {}, remove() {} }) },
    setTimeout: (fn, delay) => { timers.push(delay); return 1; }, clearTimeout() {}, dq: 'icon',
    __agyAccounts: { formatResetCountdown: () => 'Resets in 1h' }
  });
  vm.runInContext(readFileSync(new URL('../lib/native-panels.js', import.meta.url), 'utf8'), ctx);
  const panels = ctx.__agyPanels({
    options: () => options, account: () => ({ groups }), companionQuotas: () => companionQuotas,
    refreshCompanionQuotas: () => { refreshes++; }, isRemoteSsh: () => remote, t: s => s
  });
  const flatten = node => node?.type ? [node, ...node.children.flatMap(flatten)] : [];
  const rows = tree => flatten(tree).filter(item => item.props?.className === 'pt-ov-quota-row pt-ov-companion-quota');
  const pills = rowsOf => rowsOf.flatMap(row => flatten(row).filter(item => item.props?.className === 'pt-ov-qpill'));
  const caption = pill => pill.children[0].children[0];
  const badge = tree => flatten(tree).find(item => item.props?.className === 'pt-ov-badge');

  assert.equal(panels.OverviewQuota(), null, 'hidden while overviewQuota is off');
  assert.equal(refreshes, 0);
  assert.equal(timers.length, 0);

  options = { ...options, overviewQuota: true };
  let tree = panels.OverviewQuota();
  assert.equal(refreshes, 1);
  assert.equal(flatten(tree).find(item => item.props?.['data-testid'] === 'agy-overview-quota')?.type, 'section');
  assert.deepEqual(rows(tree).map(row => row.props.key), [`companion-${ADAPTER_ID}`, 'companion-other-cli']);
  assert.deepEqual(rows(tree).map(row => row.props['data-testid']), [`agy-overview-quota-companion-${ADAPTER_ID}`, 'agy-overview-quota-companion-other-cli']);
  assert.equal(badge(tree).children[0], '1', 'the expanded badge only counts native groups');
  const codebuddy = pills([rows(tree)[0]]);
  assert.deepEqual(codebuddy.map(caption), ['mo', '5h', '7d'], 'an expired resetsAt pill is dropped');
  assert.equal(codebuddy[0].props['data-tone'], 'warning');
  assert.equal(codebuddy[0].props['data-pt-tip'], 'mo 33% (240 / 360 credits used) (Resets in 1h)');
  assert.equal(codebuddy[0].children[1].children[0], '33%');
  assert.equal(codebuddy[0].children[2].props.style.width, '33%');
  assert.equal(codebuddy[1].props['data-tone'], 'ok');
  assert.equal(codebuddy[1].props['data-pt-tip'], '5h 50%');
  assert.equal(codebuddy[2].props['data-tone'], 'critical');
  assert.equal(codebuddy[2].children[2].props.style.width, '5%');
  assert.equal(rows(tree)[0].children[0].children[0], 'CodeBuddy');
  const burst = pills([rows(tree)[1]]);
  assert.equal(burst.length, 1);
  assert.equal(caption(burst[0]), 'Burst', 'custom windows fall back to labelEn / label');
  assert.equal(burst[0].props['data-pt-tip'], 'Burst 70%');
  assert.equal(rows(tree)[1].children[0].children[0], 'other-cli', 'a missing label falls back to the adapter id');
  assert.equal(timers.length, 1);
  assert.ok(timers[0] > 0 && timers[0] <= 3_600_000, 'a future resetsAt schedules a refresh');

  options = { ...options, language: 'zh-CN' };
  tree = panels.OverviewQuota();
  assert.deepEqual(pills([rows(tree)[0]]).map(caption), ['月', '5h', '周']);
  assert.equal(caption(pills([rows(tree)[1]])[0]), '突发');

  expanded = false;
  assert.equal(badge(panels.OverviewQuota()).children[0], '80%', 'the collapsed badge only reflects native groups');
  groups.length = 0;
  assert.ok(panels.OverviewQuota(), 'overview quota section stays mounted without native groups');
  assert.equal(badge(panels.OverviewQuota()), undefined);
  assert.equal(flatten(tree).some(item => item.props?.className === 'pt-ov-quota-body'), true);
  expanded = true;
  assert.equal(rows(panels.OverviewQuota()).length, 2, 'companion rows render without native groups');
  remote = true;
  assert.equal(panels.OverviewQuota(), null, 'SSH windows never show companion quota');
});

function createMockCdpClient({ origin, sshKind = '', sshHost = '' }) {
  const listeners = new Set();
  const evals = [];
  const replies = [];
  const client = {
    evals,
    onEvent(fn) { listeners.add(fn); },
    emit(event) { return Promise.all([...listeners].map(fn => fn(event))); },
    socket: { addEventListener() {}, close() {} },
    async send(method, params = {}) {
      if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'main-frame' } } };
      if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'script-1' };
      if (method === 'Runtime.evaluate') {
        const expr = String(params.expression || '');
        evals.push(expr);
        if (expr.includes('navigator.userAgent')) {
          return { result: { value: { ua: 'Mozilla/5.0 Antigravity/2.34.0', isHub: true, sshKind, sshHost, title: sshHost ? `Proj (SSH: ${sshHost})` : 'Antigravity' } } };
        }
        if (expr.includes('ssh.getState')) return { result: { value: { sshHost, title: '' } } };
        if (expr.includes('globalThis.__agyPowertoolsReceive')) {
          const match = expr.match(/globalThis\.__agyPowertoolsReceive\?\.\((\d+),([\s\S]+)\)$/);
          if (match) replies.push({ id: Number(match[1]), payload: JSON.parse(match[2]) });
          return { result: { value: true } };
        }
      }
      return { result: { value: false } };
    }
  };
  return {
    client,
    async attachContext(contextId = 10) {
      await client.emit({ method: 'Runtime.executionContextCreated', params: { context: { id: contextId, origin, auxData: { isDefault: true, frameId: 'main-frame' } } } });
    },
    async rpc(id, body) {
      await client.emit({ method: 'Runtime.bindingCalled', params: { name: '__agyPowertoolsHost', executionContextId: 10, payload: JSON.stringify({ id, ...body }) } });
      return replies.find(reply => reply.id === id)?.payload;
    }
  };
}

test('native host serves companionQuotas.read for trusted quota adapters and republishes after companion workers finish', async t => {
  const tmp = makeTempDir('agy-quota-host-');
  const sentinel = join(tmp.dir, 'sentinel');
  const previousSentinel = process.env.QUOTA_SENTINEL;
  process.env.QUOTA_SENTINEL = sentinel;
  let stop;
  t.after(async () => {
    await stop?.();
    if (previousSentinel === undefined) delete process.env.QUOTA_SENTINEL; else process.env.QUOTA_SENTINEL = previousSentinel;
    tmp.clean();
  });
  const dataDir = join(tmp.dir, 'data');
  const homeDir = join(tmp.dir, 'home');
  createQuotaMod(join(homeDir, '.gemini', 'config', 'plugins'), { quota: true });
  const portFile = join(tmp.dir, 'port');
  writeFileSync(portFile, '12397\n');
  const origin = 'https://127.0.0.1:5037';
  t.mock.method(globalThis, 'fetch', async url => {
    if (String(url).includes('/json/list')) {
      return { json: async () => [{ id: 'local-quota', type: 'page', title: 'Antigravity', url: origin, webSocketDebuggerUrl: 'ws://127.0.0.1:12397/devtools/page/local-quota' }] };
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
  const mock = createMockCdpClient({ origin });
  const settings = createSettingsStore(dataDir);
  stop = startNativeIntegration({
    portFile, dataDir, home: homeDir, pluginDir: resolve('.'), onStatus() {}, settings,
    parseSessionData: () => null, discover: async () => ['sampleNativeName'], connect: async () => mock.client
  });
  await stop.ready;
  await mock.attachContext();
  const readCount = () => {
    try { return (readFileSync(sentinel, 'utf8').match(/quota/g) || []).length; }
    catch { return 0; }
  };
  const expected = [{ adapterId: ADAPTER_ID, modId: MOD_ID, label: 'CodeBuddy', pills: [MONTHLY_PILL] }];
  const withoutStamp = items => items.map(({ fetchedAt, ...item }) => {
    assert.ok(Number.isFinite(fetchedAt));
    return item;
  });

  settings.set({ overviewQuota: true });
  assert.deepEqual(await mock.rpc(1, { method: 'companionQuotas.read' }), { companionQuotas: [] });
  assert.equal(readCount(), 0, 'untrusted adapters are never executed');
  settings.set({ trustedCompanionAdapters: [MOD_ID] });
  const reply = await mock.rpc(2, { method: 'companionQuotas.read' });
  assert.deepEqual(withoutStamp(reply.companionQuotas), expected);
  assert.equal(readCount(), 1);
  assert.deepEqual(withoutStamp((await mock.rpc(3, { method: 'companionQuotas.read' })).companionQuotas), expected);
  assert.equal(readCount(), 1, 'a second read is served from the 60s cache');
  await mock.rpc(4, { method: 'companionQuotas.read', force: true });
  assert.equal(readCount(), 2);

  const statusDir = join(dataDir, 'external-workers', 'live-status');
  mkdirSync(statusDir, { recursive: true });
  writeFileSync(join(statusDir, 'buddy-worker.json'), JSON.stringify({ updatedAt: Date.now(), record: {
    sessionId: 'buddy-worker', backend: 'companion', finishedAt: Date.now(), status: 'completed'
  } }));
  const prefix = 'globalThis.__agyPowertoolsSetCompanionQuotas?.(';
  const deadline = Date.now() + 7000;
  while (!mock.client.evals.some(expr => expr.startsWith(prefix)) && Date.now() < deadline) {
    await new Promise(done => setTimeout(done, 50));
  }
  const pushed = mock.client.evals.filter(expr => expr.startsWith(prefix));
  assert.equal(pushed.length, 1);
  assert.deepEqual(withoutStamp(JSON.parse(pushed[0].slice(prefix.length, -1))), expected);
  assert.equal(readCount(), 3, 'worker completion forces a refresh');
});

test('native host force-refreshes and pushes companion quota when mod settings.json changes', async t => {
  const tmp = makeTempDir('agy-quota-settings-watch-');
  const sentinel = join(tmp.dir, 'sentinel');
  const previousSentinel = process.env.QUOTA_SENTINEL;
  process.env.QUOTA_SENTINEL = sentinel;
  let stop;
  t.after(async () => {
    await stop?.();
    if (previousSentinel === undefined) delete process.env.QUOTA_SENTINEL; else process.env.QUOTA_SENTINEL = previousSentinel;
    tmp.clean();
  });
  const dataDir = join(tmp.dir, 'data');
  const homeDir = join(tmp.dir, 'home');
  const modDir = createQuotaMod(join(homeDir, '.gemini', 'config', 'plugins'), { quota: true });
  const pluginDataDir = join(homeDir, '.gemini', 'config', 'plugin_data', MOD_ID);
  const pluginSettingsPath = join(pluginDataDir, 'settings.json');
  mkdirSync(pluginDataDir, { recursive: true });
  writeFileSync(pluginSettingsPath, JSON.stringify({ monthlyCredits: 4000 }), 'utf8');
  writeFileSync(join(modDir, 'adapter.mjs'), `
import { appendFileSync, readFileSync } from 'node:fs';
const settingsPath = ${JSON.stringify(pluginSettingsPath)};
let raw = '';
for await (const chunk of process.stdin) raw += chunk;
const req = JSON.parse(raw || '{}');
if (process.env.QUOTA_SENTINEL) appendFileSync(process.env.QUOTA_SENTINEL, req.action + '\\n', 'utf8');
const totalCredits = JSON.parse(readFileSync(settingsPath, 'utf8')).monthlyCredits;
process.stdout.write(JSON.stringify({
  available: true,
  label: 'CodeBuddy',
  pills: [{ id: 'monthly', window: 'monthly', label: '月', labelEn: 'mo', remainingFraction: 0.5, usedCredits: 2000, totalCredits, resetsAt: 1767225600, detail: '2000 / ' + totalCredits, tone: 'ok' }]
}) + '\\n');
`, 'utf8');
  const portFile = join(tmp.dir, 'port');
  writeFileSync(portFile, '12398\n');
  const origin = 'https://127.0.0.1:5038';
  t.mock.method(globalThis, 'fetch', async url => {
    if (String(url).includes('/json/list')) {
      return { json: async () => [{ id: 'local-quota-watch', type: 'page', title: 'Antigravity', url: origin, webSocketDebuggerUrl: 'ws://127.0.0.1:12398/devtools/page/local-quota-watch' }] };
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
  const mock = createMockCdpClient({ origin });
  const settings = createSettingsStore(dataDir);
  settings.set({ overviewQuota: true, trustedCompanionAdapters: [MOD_ID] });
  stop = startNativeIntegration({
    portFile, dataDir, home: homeDir, pluginDir: resolve('.'), onStatus() {}, settings,
    parseSessionData: () => null, discover: async () => ['sampleNativeName'], connect: async () => mock.client
  });
  await stop.ready;
  await mock.attachContext();
  const readCount = () => {
    try { return (readFileSync(sentinel, 'utf8').match(/quota/g) || []).length; }
    catch { return 0; }
  };

  const initialReply = await mock.rpc(1, { method: 'companionQuotas.read' });
  assert.equal(initialReply.companionQuotas[0].pills[0].totalCredits, 4000);
  assert.equal(readCount(), 1);

  await new Promise(done => setTimeout(done, 25));
  writeFileSync(pluginSettingsPath, JSON.stringify({ monthlyCredits: 12000 }), 'utf8');
  const prefix = 'globalThis.__agyPowertoolsSetCompanionQuotas?.(';
  const deadline = Date.now() + 7000;
  while (!mock.client.evals.some(expr => expr.startsWith(prefix)) && Date.now() < deadline) {
    await new Promise(done => setTimeout(done, 50));
  }
  const pushed = mock.client.evals.filter(expr => expr.startsWith(prefix));
  assert.equal(pushed.length, 1);
  assert.equal(JSON.parse(pushed[0].slice(prefix.length, -1))[0].pills[0].totalCredits, 12000);
  assert.equal(readCount(), 2, 'settings.json change forces a single quota refresh');

  await new Promise(done => setTimeout(done, 1100));
  assert.equal(readCount(), 2, 'unchanged settings.json does not re-trigger quota refresh');
});

test('external.workers.status still refreshes companion quota when overviewCodexQuota is false', async t => {
  const tmp = makeTempDir('agy-quota-no-codex-');
  const sentinel = join(tmp.dir, 'sentinel');
  const previousSentinel = process.env.QUOTA_SENTINEL;
  process.env.QUOTA_SENTINEL = sentinel;
  let stop;
  t.after(async () => {
    await stop?.();
    if (previousSentinel === undefined) delete process.env.QUOTA_SENTINEL; else process.env.QUOTA_SENTINEL = previousSentinel;
    tmp.clean();
  });
  const dataDir = join(tmp.dir, 'data');
  const homeDir = join(tmp.dir, 'home');
  createQuotaMod(join(homeDir, '.gemini', 'config', 'plugins'), { quota: true });
  const portFile = join(tmp.dir, 'port');
  writeFileSync(portFile, '12399\n');
  const origin = 'https://127.0.0.1:5039';
  t.mock.method(globalThis, 'fetch', async url => {
    if (String(url).includes('/json/list')) {
      return { json: async () => [{ id: 'local-quota-nocodex', type: 'page', title: 'Antigravity', url: origin, webSocketDebuggerUrl: 'ws://127.0.0.1:12399/devtools/page/local-quota-nocodex' }] };
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
  const mock = createMockCdpClient({ origin });
  const settings = createSettingsStore(dataDir);
  settings.set({ overviewQuota: true, overviewCodexQuota: false, trustedCompanionAdapters: [MOD_ID] });
  stop = startNativeIntegration({
    portFile, dataDir, home: homeDir, pluginDir: resolve('.'), onStatus() {}, settings,
    parseSessionData: () => null, discover: async () => ['sampleNativeName'], connect: async () => mock.client
  });
  await stop.ready;
  await mock.attachContext();

  const statusDir = join(dataDir, 'external-workers', 'live-status');
  mkdirSync(statusDir, { recursive: true });
  writeFileSync(join(statusDir, 'buddy-worker-2.json'), JSON.stringify({ updatedAt: Date.now(), record: {
    sessionId: 'buddy-worker-2', backend: 'companion', finishedAt: Date.now(), status: 'completed'
  } }));
  await mock.rpc(1, { method: 'external.workers.status' });

  const prefix = 'globalThis.__agyPowertoolsSetCompanionQuotas?.(';
  const deadline = Date.now() + 3000;
  while (!mock.client.evals.some(expr => expr.startsWith(prefix)) && Date.now() < deadline) {
    await new Promise(done => setTimeout(done, 25));
  }
  const pushed = mock.client.evals.filter(expr => expr.startsWith(prefix));
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].includes('CodeBuddy'), true);
});
