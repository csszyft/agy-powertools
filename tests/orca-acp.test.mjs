import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import {
  createSettingsStore,
  DEFAULT_SETTINGS,
  exportSettingsPayload,
  sanitizeImportedSettings
} from '../lib/settings.mjs';
import { clearAcpDiscoveryCaches, discoverExternalAcpSources, readOrcaAntigravityEmail } from '../lib/acp-discovery.mjs';
import {
  flushPendingAnalyticsWrites,
  resolveUsageDataDirs,
  usageDashboard
} from '../lib/analytics.mjs';
import { decodeWorkspaceDetails, decodeWorkspaceMetadata } from '../lib/database.mjs';
import { normalizeUsageSource, summarizeProjects, summarizeRequests } from '../lib/dashboard.mjs';
import { createQuotaTracker } from '../lib/quota.mjs';
import { buildPeerSnapshot, createUsageSyncCoordinator, preparePeerRequests, sanitizePeerRequest } from '../lib/usage-sync.mjs';
import { toZhTw } from '../lib/zh-tw.mjs';

function varint(n) {
  let v = BigInt(n);
  const out = [];
  do {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if (v > 0n) b |= 0x80;
    out.push(b);
  } while (v > 0n);
  return Buffer.from(out);
}

function intField(num, val) {
  return Buffer.concat([varint((num << 3) | 0), varint(val)]);
}

function bytesField(num, data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
  return Buffer.concat([varint((num << 3) | 2), varint(buf.length), buf]);
}

function writeSyntheticConversationDb(rootDir, conversationId, {
  requestId = 'req-1',
  model = 'Gemini 4 Hydrogen (High)',
  inTok = 120,
  cacheTok = 0,
  outTok = 30,
  sec = Math.floor(Date.now() / 1000) - 60,
  metadataBlob = null
} = {}) {
  const convDir = join(rootDir, 'conversations');
  mkdirSync(convDir, { recursive: true });
  const dbPath = join(convDir, `${conversationId}.db`);
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('CREATE TABLE IF NOT EXISTS gen_metadata(idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE IF NOT EXISTS steps(idx INTEGER PRIMARY KEY, step_type INTEGER, metadata BLOB);');
    const chat = Buffer.concat([
      bytesField(4, Buffer.concat([intField(2, inTok), intField(3, outTok), intField(5, cacheTok)])),
      bytesField(11, intField(1, 1)),
      bytesField(12, intField(1, 2)),
      bytesField(20, Buffer.concat([bytesField(1, 'request_id'), bytesField(2, requestId)])),
      bytesField(21, model)
    ]);
    const gen = Buffer.concat([bytesField(1, chat), intField(2, 1), bytesField(4, conversationId)]);
    db.prepare('INSERT OR REPLACE INTO gen_metadata(idx, data) VALUES (0, ?)').run(gen);
    const stepMeta = Buffer.concat([bytesField(1, intField(1, sec)), bytesField(8, intField(1, sec + 2))]);
    db.prepare('INSERT OR REPLACE INTO steps(idx, step_type, metadata) VALUES (1, 2, ?)').run(stepMeta);
    if (metadataBlob) {
      db.exec("CREATE TABLE IF NOT EXISTS trajectory_metadata_blob(id TEXT PRIMARY KEY DEFAULT 'main', data BLOB);");
      db.prepare("INSERT OR REPLACE INTO trajectory_metadata_blob(id, data) VALUES ('main', ?)").run(metadataBlob);
    }
  } finally {
    db.close();
  }
  return dbPath;
}

function createPanelsContext({ dashboard, settings = {}, language = 'zh-CN' } = {}) {
  const componentStates = new Map();
  let activeKey = 'default';
  let hookIdx = 0;
  const React = {
    Component: class Component { constructor(props) { this.props = props; this.state = {}; } },
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    Fragment: 'fragment',
    useId: () => 'tip-orca',
    useRef: init => {
      if (!componentStates.has(activeKey)) componentStates.set(activeKey, []);
      return componentStates.get(activeKey)[hookIdx++] ??= { current: init };
    },
    useState: init => {
      if (!componentStates.has(activeKey)) componentStates.set(activeKey, []);
      const s = componentStates.get(activeKey);
      const i = hookIdx++;
      if (!(i in s)) s[i] = typeof init === 'function' ? init() : init;
      return [s[i], v => { s[i] = typeof v === 'function' ? v(s[i]) : v; }];
    },
    useEffect() {},
    useSyncExternalStore: (_, getSnap) => getSnap()
  };
  const dashboardCode = readFileSync(new URL('../lib/dashboard.mjs', import.meta.url), 'utf8').replaceAll('export function', 'function');
  const helperCode = readFileSync(new URL('../lib/account-helpers.mjs', import.meta.url), 'utf8').replaceAll('export function', 'function');
  const panelsCode = readFileSync(new URL('../lib/native-panels.js', import.meta.url), 'utf8');
  const currentOpts = {
    enabled: true,
    language,
    overviewRange: 'all',
    includeCliUsage: true,
    includeSafetyMonitor: false,
    includeT3Acp: false,
    includeOrcaAcp: false,
    composerGitBar: false,
    multiAccount: false,
    ...settings
  };
  const context = vm.createContext({
    React,
    Intl,
    URL,
    __agyToZhTw: toZhTw,
    window: { addEventListener() {}, removeEventListener() {} },
    location: { pathname: '/' },
    document: { createElement: () => ({ dataset: {}, remove() {} }), head: { append() {} }, querySelector: () => null },
    setInterval: () => 1,
    clearInterval() {},
    setTimeout: () => 1,
    clearTimeout() {},
    UP: 'row', TP: 'card', VP: 'section', Uy: 'button', XP: 'switch', k0: 'disclosure',
    dq: props => ({ type: 'icon', props, children: [] }),
    Sy: 'tooltip', HC: 'popover', IC: 'popover-trigger', JC: 'popover-content',
    kT: 'select', lT: 'select-trigger', mT: 'select-menu', nT: 'select-item'
  });
  vm.runInContext(`(() => { ${dashboardCode}\n${helperCode}\nglobalThis.__agyDashboard = { modelIdentity, timestampToMs, resolveWeeklyQuotaWindow, dateRange, summarizeRequests, subscriptionIdentity, distributionModels, summarizeDevices, distributionDevices, projectIdentity, summarizeProjects, distributionProjects }; globalThis.__agyAccounts = { resolveCurrentAccount, quotaGroupMeta, resolveModelQuotaGroup, accountBucketStatus, summarizeAccountQuota, formatRelativeTime, formatResetCountdown, formatCompactCountdown, accountInitials, selectAutoSwitchCandidate, buildBurnCurveSparkline, formatBurnSpan }; })();`, context);
  vm.runInContext(panelsCode, context);
  const panels = context.__agyPanels({
    version: '2.38.0',
    t: v => v,
    defaults: currentOpts,
    options: () => currentOpts,
    settingsError: () => '',
    state: () => ({}),
    accounts: () => null,
    account: () => null,
    dashboard: () => dashboard || null,
    capabilities: () => ({ plan: 'Google AI Pro', email: 'alice@example.com' }),
    estimates: () => [],
    subscribe: () => () => {},
    revision: () => 0,
    request: async () => ({}),
    change: patch => { Object.assign(currentOpts, patch); return Promise.resolve(); },
    loadDashboard: async () => dashboard || null,
    loadAccounts: async () => null
  });
  const expand = (node, keyPrefix = 'root') => {
    if (node == null || typeof node === 'boolean') return null;
    if (Array.isArray(node)) return node.map((c, idx) => expand(c, `${keyPrefix}.${idx}`));
    if (typeof node !== 'object') return node;
    if (typeof node.type === 'function') {
      const prevKey = activeKey;
      const prevIdx = hookIdx;
      activeKey = `${keyPrefix}:${node.type.name || 'fn'}`;
      hookIdx = 0;
      const out = node.type({ ...node.props, children: node.children });
      activeKey = prevKey;
      hookIdx = prevIdx;
      return expand(out, activeKey);
    }
    return { ...node, children: (node.children || []).map((c, idx) => expand(c, `${keyPrefix}.${idx}`)) };
  };
  const findAll = (tree, pred, out = []) => {
    if (!tree || typeof tree !== 'object') return out;
    if (Array.isArray(tree)) { for (const c of tree) findAll(c, pred, out); return out; }
    if (pred(tree)) out.push(tree);
    for (const c of tree.children || []) findAll(c, pred, out);
    return out;
  };
  const find = (tree, testId) => findAll(tree, n => n?.props?.['data-testid'] === testId)[0] || null;
  const textOf = tree => {
    if (tree == null || typeof tree === 'boolean') return '';
    if (typeof tree === 'string' || typeof tree === 'number') return String(tree);
    if (Array.isArray(tree)) return tree.map(textOf).join('');
    const propText = [tree.props?.label, tree.props?.description, tree.props?.rightElement].map(textOf).join(' ');
    return propText + (tree.children || []).map(textOf).join('');
  };
  return {
    panels,
    currentOpts,
    renderSettings: () => { activeKey = 'settings'; hookIdx = 0; return expand(panels.Settings(), 'settings'); },
    renderEvents: () => { activeKey = 'events'; hookIdx = 0; return expand(panels.EventTable({ dashboard }), 'events'); },
    find,
    findAll,
    textOf
  };
}

test('decodeWorkspaceMetadata and decodeWorkspaceDetails decode protobuf field 7 URIs and ignore non-URIs', () => {
  const field7Only = Buffer.concat([
    bytesField(6, 'ab45e6ad-6689-4cf6-8519-c47091979a26'),
    bytesField(7, 'file:///C:/Users/alice/.orca/bots/gemini')
  ]);
  assert.deepEqual(decodeWorkspaceMetadata(field7Only), {
    name: 'gemini',
    path: 'C:/Users/alice/.orca/bots/gemini'
  });
  assert.deepEqual(decodeWorkspaceDetails(field7Only), {
    name: 'gemini',
    path: 'C:/Users/alice/.orca/bots/gemini',
    workspaces: [{ name: 'gemini', path: 'C:/Users/alice/.orca/bots/gemini' }]
  });

  const posixField7 = bytesField(7, 'file:///Users/alice/projects/YS');
  assert.deepEqual(decodeWorkspaceMetadata(posixField7), {
    name: 'YS',
    path: '/Users/alice/projects/YS'
  });

  const nonUriField7 = Buffer.concat([
    bytesField(7, 'outside-of-project'),
    bytesField(7, 'not-a-uri-value')
  ]);
  assert.equal(decodeWorkspaceMetadata(nonUriField7), null);
  assert.equal(decodeWorkspaceDetails(nonUriField7), null);

  // Field 1 retains priority over field 7 when both are present.
  const bothFields = Buffer.concat([
    bytesField(1, bytesField(1, 'file:///E:/PrimaryRepo')),
    bytesField(7, 'file:///E:/FallbackRepo')
  ]);
  assert.deepEqual(decodeWorkspaceMetadata(bothFields), {
    name: 'PrimaryRepo',
    path: 'E:/PrimaryRepo'
  });
});

test('Orca ACP settings default to false, validate booleans, and round-trip portably', t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-orca-settings-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const store = createSettingsStore(dir);
  assert.equal(DEFAULT_SETTINGS.includeOrcaAcp, false);
  assert.equal(store.get().includeOrcaAcp, false);

  assert.throws(() => store.set({ includeOrcaAcp: 'yes' }), /设置/);
  store.set({ includeOrcaAcp: true });
  assert.equal(createSettingsStore(dir).get().includeOrcaAcp, true);

  const exported = exportSettingsPayload(store.get());
  assert.equal(exported.settings.includeOrcaAcp, true);
  assert.equal(sanitizeImportedSettings(exported).patch.includeOrcaAcp, true);

  assert.equal(store.reset().includeOrcaAcp, false);
});

test('Orca ACP disabled mode performs zero I/O on Orca paths', t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-orca-zero-io-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const primary = join(root, '.gemini', 'antigravity');
  const orcaDir = join(root, 'orca-custom', 'antigravity-acp');
  writeSyntheticConversationDb(primary, 'app-conv-1', { requestId: 'req-app-1', inTok: 100 });
  writeSyntheticConversationDb(orcaDir, 'orca-conv-1', { requestId: 'req-orca-1', inTok: 500 });

  const touched = [];
  const norm = p => String(p || '').replace(/\\/g, '/').toLowerCase();
  const orcaNeedle = norm(orcaDir);
  const origExists = fs.existsSync;
  const origReaddir = fs.readdirSync;
  const origStat = fs.statSync;
  const origReadFile = fs.readFileSync;
  const wrap = (name, orig) => (p, ...rest) => {
    const np = norm(p);
    if (np.includes(orcaNeedle) || np.includes('/orca/antigravity-chat')) touched.push(`${name}:${p}`);
    return orig(p, ...rest);
  };
  const m1 = t.mock.method(fs, 'existsSync', wrap('existsSync', origExists));
  const m2 = t.mock.method(fs, 'readdirSync', wrap('readdirSync', origReaddir));
  const m3 = t.mock.method(fs, 'statSync', wrap('statSync', origStat));
  const m4 = t.mock.method(fs, 'readFileSync', wrap('readFileSync', origReadFile));
  syncBuiltinESMExports();
  try {
    const dirs = resolveUsageDataDirs(primary, {
      includeCli: false,
      includeOrcaAcp: false,
      env: { ORCA_ANTIGRAVITY_DATA_DIR: orcaDir }
    });
    assert.deepEqual(dirs, [primary]);

    const dash = usageDashboard(primary, {
      includeCli: false,
      includeOrcaAcp: false,
      env: { ORCA_ANTIGRAVITY_DATA_DIR: orcaDir },
      maxAgeMs: 0
    });
    assert.equal(dash.requests.length, 1);
    assert.equal(dash.requests[0].id, 'req-app-1');
    assert.deepEqual(touched, []);
  } finally {
    m1.mock.restore();
    m2.mock.restore();
    m3.mock.restore();
    m4.mock.restore();
    syncBuiltinESMExports();
  }
});

test('Orca ACP discovery honors OS-standard paths and ORCA_ANTIGRAVITY_DATA_DIR, stays read-only, and attributes projects cleanly', async t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-orca-discover-'));
  t.after(async () => {
    await flushPendingAnalyticsWrites({ timeoutMs: 0 });
    rmSync(root, { recursive: true, force: true });
  });
  const primary = join(root, '.gemini', 'antigravity');
  const cliDir = join(root, '.gemini', 'antigravity-cli');
  const osBase = process.platform === 'win32'
    ? join(root, 'AppData', 'Roaming')
    : process.platform === 'darwin'
      ? join(root, 'Library', 'Application Support')
      : join(root, '.config');
  const orcaDir = join(osBase, 'orca', 'antigravity-chat', 'antigravity-acp');
  const sec = Math.floor(Date.now() / 1000) - 180;

  writeSyntheticConversationDb(primary, 'conv-app', { requestId: 'req-app', inTok: 150, sec });
  writeSyntheticConversationDb(cliDir, 'conv-cli-helper-1', {
    requestId: 'req-cli-helper-1',
    inTok: 180,
    sec: sec + 5,
    metadataBlob: bytesField(1, bytesField(1, 'file:///C:/Users/alice/AppData/Roaming/orca/acp-tool-free/run-DaatmH'))
  });
  writeSyntheticConversationDb(cliDir, 'conv-cli-helper-2', {
    requestId: 'req-cli-helper-2',
    inTok: 190,
    sec: sec + 8,
    metadataBlob: bytesField(1, bytesField(1, 'file:///C:/Users/alice/AppData/Roaming/orca/acp-tool-free/run-ToA7Px'))
  });
  writeSyntheticConversationDb(orcaDir, 'conv-orca-bot', {
    requestId: 'req-orca-bot',
    inTok: 420,
    sec: sec + 10,
    metadataBlob: Buffer.concat([bytesField(6, 'conv-orca-bot'), bytesField(7, 'file:///C:/Users/alice/.orca/bots/gemini')])
  });
  writeSyntheticConversationDb(orcaDir, 'conv-orca-unassigned', {
    requestId: 'req-orca-unassigned',
    inTok: 210,
    sec: sec + 15
  });

  // Sensitive settings/profile/oauth files in Orca ACP dir must never be read;
  // acp_token.json without an email falls back safely to unattributedExternal without leaking secrets.
  writeFileSync(join(orcaDir, 'acp_token.json'), JSON.stringify({ token: 'secret-acp' }));
  writeFileSync(join(orcaDir, 'settings.json'), JSON.stringify({ email: 'secret-orca@example.com' }));
  writeFileSync(join(orcaDir, 'profile.json'), JSON.stringify({ email: 'profile-orca@example.com' }));
  writeFileSync(join(orcaDir, 'oauth.json'), JSON.stringify({ email: 'oauth-orca@example.com' }));

  const forbiddenReads = [];
  const tokenReads = [];
  const origReadFile = fs.readFileSync;
  const readMock = t.mock.method(fs, 'readFileSync', (p, ...rest) => {
    const normalized = String(p || '').replace(/\\/g, '/').toLowerCase();
    if (normalized.endsWith('/antigravity-acp/settings.json') || normalized.endsWith('/profile.json') || normalized.endsWith('/oauth.json')) {
      forbiddenReads.push(String(p));
    }
    if (normalized.endsWith('/acp_token.json') || normalized.endsWith('/antigravity-oauth-token')) {
      tokenReads.push(String(p));
    }
    return origReadFile(p, ...rest);
  });
  syncBuiltinESMExports();
  try {
    clearAcpDiscoveryCaches();
    // Empty ORCA_ANTIGRAVITY_DATA_DIR disables Orca discovery even when includeOrcaAcp is true.
    assert.deepEqual(
      resolveUsageDataDirs(primary, { includeCli: false, includeOrcaAcp: true, env: { ORCA_ANTIGRAVITY_DATA_DIR: '' } }),
      [primary]
    );

    const discovered = resolveUsageDataDirs(primary, { includeCli: true, includeOrcaAcp: true, env: {} });
    assert.deepEqual(discovered, [primary, cliDir, orcaDir]);

    // When readExternalAcpEmail is false, even acp_token.json is never read.
    tokenReads.length = 0;
    const noEmailDash = usageDashboard(primary, { includeCli: true, includeOrcaAcp: true, readExternalAcpEmail: false, env: {}, force: true });
    assert.equal(forbiddenReads.length, 0);
    assert.equal(tokenReads.length, 0);
    assert.equal(noEmailDash.requests.filter(r => r.source === 'orca').every(r => r.unattributedExternal === true && r.accountEmail === undefined), true);

    const dash = usageDashboard(primary, { includeCli: true, includeOrcaAcp: true, env: {}, force: true });
    assert.equal(forbiddenReads.length, 0);
    assert.equal(JSON.stringify(dash).includes('secret-acp'), false);
    assert.equal(existsSync(join(orcaDir, 'plugin_data')), false, 'Must never write plugin_data inside Orca ACP dir');

    const orcaEvents = dash.requests.filter(r => r.source === 'orca');
    assert.equal(orcaEvents.length, 2);
    for (const evt of orcaEvents) {
      assert.equal(evt.unattributedExternal, true);
      assert.equal(evt.accountEmail, undefined);
    }

    const botEvt = orcaEvents.find(r => r.id === 'req-orca-bot');
    assert.equal(botEvt.projectName, 'Orca (gemini)');
    assert.equal(botEvt.projectPath, 'C:/Users/alice/.orca/bots/gemini');

    const fallbackEvt = orcaEvents.find(r => r.id === 'req-orca-unassigned');
    assert.equal(fallbackEvt.projectName, 'Orca (agy)');
    assert.equal(fallbackEvt.projectPath, '');

    const helper1 = dash.requests.find(r => r.id === 'req-cli-helper-1');
    const helper2 = dash.requests.find(r => r.id === 'req-cli-helper-2');
    assert.equal(helper1.projectName, 'Orca (ACP)');
    assert.equal(helper2.projectName, 'Orca (ACP)');
    assert.equal(helper1.projectPath, 'C:/Users/alice/AppData/Roaming/orca/acp-tool-free');

    const projects = summarizeProjects(dash.requests);
    assert.ok(projects.some(p => p.name === 'Orca (gemini)' && p.requests === 1));
    assert.ok(projects.some(p => p.name === 'Orca (ACP)' && p.requests === 2));
    assert.ok(projects.some(p => p.name === 'Orca (agy)' && p.requests === 1));

    const fullRange = { start: 0, end: Date.now() + 60_000 };
    assert.equal(normalizeUsageSource('orca'), 'orca');
    assert.equal(summarizeRequests(dash.requests, fullRange, [], { source: 'orca' }).requests.length, 2);

    // Turning includeOrcaAcp off hides orphaned Orca external archives cleanly.
    const disabled = usageDashboard(primary, { includeCli: false, includeOrcaAcp: false, env: {}, force: true });
    assert.equal(disabled.requests.some(r => r.source === 'orca'), false);
  } finally {
    clearAcpDiscoveryCaches();
    readMock.mock.restore();
    syncBuiltinESMExports();
  }
});

test('Orca ACP attributes local id_token_email into matching account quota without leaking secrets or reading forbidden files', async t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-orca-email-quota-'));
  t.after(async () => {
    clearAcpDiscoveryCaches();
    await flushPendingAnalyticsWrites({ timeoutMs: 0 });
    rmSync(root, { recursive: true, force: true });
  });
  const primary = join(root, '.gemini', 'antigravity');
  const orcaDir = join(root, 'orca-custom', 'antigravity-acp');
  const nowMs = Date.now();
  const sec = Math.floor(nowMs / 1000) - 90;

  writeSyntheticConversationDb(primary, 'conv-app', { requestId: 'req-app', model: 'Gemini 4 Neon', inTok: 1000000, outTok: 50000, sec });
  writeSyntheticConversationDb(orcaDir, 'conv-orca-1', { requestId: 'req-orca-1', model: 'Gemini 4 Neon', inTok: 500000, outTok: 25000, sec: sec + 5 });
  writeSyntheticConversationDb(orcaDir, 'conv-orca-2', { requestId: 'req-orca-2', model: 'Gemini 4 Neon', inTok: 500000, outTok: 25000, sec: sec + 10 });

  writeFileSync(join(orcaDir, 'acp_token.json'), JSON.stringify({
    id_token_email: 'OrcaUser@Example.com',
    access_token: 'ya29.SECRET-ORCA-ACCESS',
    refresh_token: '1//SECRET-ORCA-REFRESH'
  }));
  writeFileSync(join(orcaDir, 'settings.json'), JSON.stringify({ email: 'wrong-settings@example.com' }));
  writeFileSync(join(orcaDir, 'profile.json'), JSON.stringify({ email: 'wrong-profile@example.com' }));
  writeFileSync(join(orcaDir, 'oauth.json'), JSON.stringify({ email: 'wrong-oauth@example.com' }));

  const forbiddenReads = [];
  const origReadFile = fs.readFileSync;
  const readMock = t.mock.method(fs, 'readFileSync', (p, ...rest) => {
    const normalized = String(p || '').replace(/\\/g, '/').toLowerCase();
    if (normalized.endsWith('/settings.json') || normalized.endsWith('/profile.json') || normalized.endsWith('/oauth.json')) {
      forbiddenReads.push(String(p));
    }
    return origReadFile(p, ...rest);
  });
  syncBuiltinESMExports();
  try {
    clearAcpDiscoveryCaches();
    const dash = usageDashboard(primary, {
      includeCli: false,
      includeOrcaAcp: true,
      env: { ORCA_ANTIGRAVITY_DATA_DIR: orcaDir },
      force: true
    });
    assert.deepEqual(forbiddenReads, []);
    const serialized = JSON.stringify(dash);
    assert.equal(serialized.includes('SECRET-ORCA-ACCESS'), false);
    assert.equal(serialized.includes('SECRET-ORCA-REFRESH'), false);

    const orcaEvents = dash.requests.filter(r => r.source === 'orca');
    assert.equal(orcaEvents.length, 2);
    for (const evt of orcaEvents) {
      assert.equal(evt.accountEmail, 'orcauser@example.com');
      assert.equal(evt.unattributedExternal, undefined);
    }

    const rates = [{ model: 'gemini-4-neon', input: 2, output: 12, cache: 0.2 }];
    const groups = [{ displayName: 'Gemini', buckets: [{ bucketId: 'gemini-5h', remainingFraction: 0.9, resetTimeMs: nowMs + 4 * 3600_000 }] }];

    const matchTracker = createQuotaTracker(join(root, 'quota-orca-match'));
    const matchEst = matchTracker.observe(groups, dash.requests, rates, nowMs, 'orcauser@example.com', { includeCli: false, includeOrcaAcp: true });
    assert.equal(matchEst.estimates[0].observedRequests, 3);

    const otherTracker = createQuotaTracker(join(root, 'quota-orca-other'));
    const otherEst = otherTracker.observe(groups, dash.requests, rates, nowMs, 'other@example.com', { includeCli: false, includeOrcaAcp: true });
    assert.equal(otherEst.estimates[0].observedRequests, 1);

    const prepared = preparePeerRequests(dash.requests, {
      deviceId: 'peer-1',
      deviceName: 'Peer Box',
      fallbackEmail: 'desktop@example.com',
      now: nowMs
    });
    const syncedOrca = prepared.find(r => r.id === 'req-orca-1');
    assert.equal(syncedOrca?.accountEmail, 'orcauser@example.com');
    assert.equal(syncedOrca?.unattributedExternal, undefined);
  } finally {
    readMock.mock.restore();
    syncBuiltinESMExports();
  }
});

test('usage-sync preserves Orca external attribution and filters by includeOrcaAcp', t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-orca-sync-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const now = Date.now();

  const prepared = preparePeerRequests([
    { id: 'req-app', source: 'app', conversationId: 'c1', timestampMs: now - 10_000, model: 'Gemini 4 Neon', inputTokens: 100, cacheReadTokens: 0, outputTokens: 20, retryErrors: [] },
    { id: 'req-orca', source: 'orca', conversationId: 'c2', projectName: 'Orca (gemini)', timestampMs: now - 5_000, model: 'Gemini 4 Hydrogen (High)', inputTokens: 200, cacheReadTokens: 0, outputTokens: 40, retryErrors: [] }
  ], {
    deviceId: 'peer-1',
    deviceName: 'Peer Box',
    fallbackEmail: 'desktop@example.com',
    now
  });
  const syncedOrca = prepared.find(r => r.id === 'req-orca');
  assert.equal(syncedOrca.source, 'orca');
  assert.equal(syncedOrca.unattributedExternal, true);
  assert.equal(syncedOrca.accountEmail, '');

  const sanitized = sanitizePeerRequest(syncedOrca, { deviceId: 'peer-1', deviceName: 'Peer Box' });
  assert.equal(sanitized.source, 'orca');
  assert.equal(sanitized.unattributedExternal, true);

  const syncDir = join(dataDir, 'sync-folder');
  mkdirSync(syncDir, { recursive: true });
  const peerSnapshot = buildPeerSnapshot({
    deviceId: 'peer-remote-1234',
    deviceName: 'Remote',
    requests: prepared,
    now
  });
  writeFileSync(join(syncDir, 'device-peer-remote-1234.json'), JSON.stringify(peerSnapshot));

  let curSettings = { syncEnabled: true, syncDir, includeCliUsage: true, includeT3Acp: false, includeOrcaAcp: false };
  const sync = createUsageSyncCoordinator({
    dataDir,
    home: dataDir,
    env: {},
    appDataDirGetter: () => join(dataDir, '.gemini', 'antigravity'),
    settingsGetter: () => curSettings
  });
  return sync.refreshPeers({ peerReadTimeoutMs: 2000 }).then(() => {
    const offDash = sync.mergedDashboard({ force: true });
    assert.equal(offDash.requests.some(r => r.source === 'orca'), false);

    curSettings = { ...curSettings, includeOrcaAcp: true };
    const onDash = sync.mergedDashboard({ force: true });
    assert.equal(onDash.requests.some(r => r.id === 'req-orca' && r.source === 'orca'), true);
  });
});

test('Settings extraUsageSources consolidates Orca into External ACP toggle and EventTable renders Orca pill cleanly without middle dots', () => {
  const now = Date.now();
  const dashboard = {
    requests: [
      { id: 'r-app', conversationId: 'c1', source: 'app', timestampMs: now - 30_000, model: 'Gemini 4 Neon', inputTokens: 100, cacheReadTokens: 0, outputTokens: 20, status: 'success', retryErrors: [] },
      { id: 'r-orca', conversationId: 'c2', source: 'orca', unattributedExternal: true, projectName: 'Orca (gemini)', timestampMs: now - 10_000, model: 'Gemini 4 Hydrogen (High)', inputTokens: 150, cacheReadTokens: 0, outputTokens: 30, status: 'success', retryErrors: [] }
    ]
  };
  const ui = createPanelsContext({ dashboard });
  let tree = ui.renderSettings();
  ui.find(tree, 'agy-settings-cat-features').props.onClick();
  tree = ui.renderSettings();

  const groupPanel = ui.find(tree, 'agy-extra-usage-sources-panel');
  assert.equal(ui.find(groupPanel, 'agy-setting-row-includeOrcaAcp'), null, 'Redundant per-client Orca toggle must be consolidated into includeExternalAcp');
  assert.ok(ui.find(groupPanel, 'agy-setting-row-includeExternalAcp'));
  ui.find(groupPanel, 'agy-setting-includeExternalAcp').props.onCheckedChange(true);
  assert.equal(ui.currentOpts.includeExternalAcp, true);
  tree = ui.renderSettings();
  assert.match(ui.textOf(ui.find(tree, 'agy-setting-row-extraUsageSources')), /2 \/ 3/);

  const searchInput = ui.find(tree, 'agy-settings-search');
  searchInput.props.onChange({ target: { value: 'Orca' } });
  const filtered = ui.renderSettings();
  assert.ok(ui.find(filtered, 'agy-setting-row-extraUsageSources'));

  const eventsTree = ui.renderEvents();
  const orcaPills = ui.findAll(eventsTree, n => n?.props?.className === 'pt-source-tag' && n?.props?.['data-source'] === 'orca');
  assert.equal(orcaPills.length, 1);
  assert.equal(ui.textOf(orcaPills[0]).trim(), 'Orca');
  assert.equal(orcaPills[0].props.translate, 'no');
  assert.equal(/[\u00b7\u2022\u2027\u30fb]/.test(ui.textOf(eventsTree)), false);
});

test('readOrcaAntigravityEmail extracts active email safely, isolates command cache keys, and preserves prior email on transient errors', () => {
  clearAcpDiscoveryCaches();
  const calls = [];
  const makeSpawn = handler => (cmd, args) => {
    calls.push({ cmd, args });
    return handler(cmd, args);
  };

  const direct = readOrcaAntigravityEmail({
    force: true,
    platform: 'linux',
    env: {},
    spawnFn: makeSpawn(() => ({
      status: 0,
      stdout: JSON.stringify({
        ok: true,
        result: { antigravity: { currentAccount: { email: '  Alice@Example.com  ' } } }
      })
    }))
  });
  assert.equal(direct, 'alice@example.com');
  assert.equal(calls[0].cmd, 'orca-ide');
  assert.deepEqual(calls[0].args, ['account', 'list', '--json']);

  const fallbackActive = readOrcaAntigravityEmail({
    force: true,
    platform: 'win32',
    env: {},
    spawnFn: makeSpawn(cmd => {
      if (cmd === 'orca') return { error: { code: 'ENOENT' } };
      return {
        status: 0,
        stdout: JSON.stringify({
          antigravity: {
            activeAccountId: 'acct-2',
            accounts: [
              { id: 'acct-1', email: 'first@example.com' },
              { id: 'acct-2', email: 'Bob@Example.com' }
            ]
          }
        })
      };
    })
  });
  assert.equal(fallbackActive, 'bob@example.com');

  const malformed = readOrcaAntigravityEmail({
    force: true,
    platform: 'linux',
    env: {},
    spawnFn: makeSpawn(() => ({
      status: 0,
      stdout: JSON.stringify({ result: { antigravity: { currentAccount: { email: 'bad email\n@example.com' } } } })
    }))
  });
  assert.equal(malformed, '');

  const failed = readOrcaAntigravityEmail({
    force: true,
    platform: 'linux',
    env: {},
    spawnFn: makeSpawn(() => ({ status: 1, error: { code: 'ETIMEDOUT' }, stdout: '' }))
  });
  assert.equal(failed, '');
});

test('discoverExternalAcpSources honors externalAcpQuotaEmails overrides, isolates tmpdir from host CLI, and reverts cached manual bindings', async t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-orca-override-'));
  t.after(async () => {
    await flushPendingAnalyticsWrites({ timeoutMs: 0 });
    rmSync(root, { recursive: true, force: true });
  });
  const primary = join(root, '.gemini', 'antigravity');
  const orcaDir = join(root, 'orca-acp');
  writeSyntheticConversationDb(primary, 'app-conv', { requestId: 'req-app', inTok: 100 });
  writeSyntheticConversationDb(orcaDir, 'orca-conv', { requestId: 'req-orca', inTok: 400 });
  const env = { ORCA_ANTIGRAVITY_DATA_DIR: orcaDir };

  // Without host-CLI opt-in or real home primary dir, tmpdir Orca without token email stays unattributed
  clearAcpDiscoveryCaches();
  const isolated = discoverExternalAcpSources(primary, { includeExternalAcp: true, env });
  const srcIsolated = isolated.find(s => s.source === 'orca');
  assert.ok(srcIsolated);
  assert.equal(srcIsolated.detectedEmail, '');
  assert.equal(srcIsolated.accountEmail, '');

  // With injected Orca account detection, __none__ excludes quota attribution and removing it restores detectedEmail
  const orcaEmailFn = () => 'alice@example.com';
  const detected = discoverExternalAcpSources(primary, { includeExternalAcp: true, env, orcaEmailFn });
  const srcId = detected.find(s => s.source === 'orca').id;
  assert.equal(detected.find(s => s.id === srcId).accountEmail, 'alice@example.com');

  const excluded = discoverExternalAcpSources(primary, {
    includeExternalAcp: true,
    env,
    orcaEmailFn,
    externalAcpQuotaEmails: { [srcId]: '__none__' }
  });
  assert.equal(excluded.find(s => s.id === srcId).detectedEmail, 'alice@example.com');
  assert.equal(excluded.find(s => s.id === srcId).accountEmail, '');
  assert.equal(excluded.find(s => s.id === srcId).quotaOverride, '__none__');

  const dashExcluded = usageDashboard(primary, {
    includeExternalAcp: true,
    env,
    orcaEmailFn,
    externalAcpQuotaEmails: { [srcId]: '__none__' },
    force: true
  });
  const orcaEx = dashExcluded.requests.find(r => r.source === 'orca');
  assert.equal(orcaEx.accountEmail, undefined);
  assert.equal(orcaEx.unattributedExternal, true);

  // Manual override on a source with no detected email cleanly reverts when externalAcpQuotaEmails is cleared
  const boundDash = usageDashboard(primary, {
    includeExternalAcp: true,
    env,
    externalAcpQuotaEmails: { [srcId]: 'bob@example.com' },
    force: true
  });
  const boundReq = boundDash.requests.find(r => r.source === 'orca');
  assert.equal(boundReq.accountEmail, 'bob@example.com');
  assert.equal(boundReq.externalEmailOverridden, true);

  const revertedDash = usageDashboard(primary, {
    includeExternalAcp: true,
    env,
    externalAcpQuotaEmails: {}
  });
  const revertedReq = revertedDash.requests.find(r => r.source === 'orca');
  assert.equal(revertedReq.accountEmail, undefined);
  assert.equal(revertedReq.unattributedExternal, true);
  assert.equal(revertedReq.externalEmailOverridden, undefined);
});

test('Orca account switches preserve recorded usage through reparse, archive recovery, and quota overrides', async t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-orca-history-'));
  t.after(async () => {
    await flushPendingAnalyticsWrites({ timeoutMs: 0 });
    rmSync(root, { recursive: true, force: true });
  });
  const primary = join(root, '.gemini', 'antigravity');
  const orcaDir = join(root, 'orca-acp');
  const liveDb = writeSyntheticConversationDb(orcaDir, 'live', { requestId: 'live-old' });
  const archivedDb = writeSyntheticConversationDb(orcaDir, 'archived', { requestId: 'archived-old' });
  let currentEmail = 'old@example.com';
  const opts = {
    includeOrcaAcp: true,
    env: { ORCA_ANTIGRAVITY_DATA_DIR: orcaDir },
    orcaEmailFn: () => currentEmail,
    force: true
  };
  const emails = overrides => new Map(usageDashboard(primary, { ...opts, ...overrides }).requests.map(r => [r.id, r.accountEmail]));
  assert.equal(emails().get('live-old'), 'old@example.com');
  const source = discoverExternalAcpSources(primary, opts)[0];

  rmSync(archivedDb);
  writeSyntheticConversationDb(orcaDir, 'live', { requestId: 'live-old', inTok: 222 });
  writeSyntheticConversationDb(orcaDir, 'new', { requestId: 'new' });
  currentEmail = 'new@example.com';
  assert.deepEqual(emails(), new Map([['live-old', 'old@example.com'], ['archived-old', 'old@example.com'], ['new', 'new@example.com']]));
  assert.equal(emails({ externalAcpQuotaEmails: { [source.id]: '__none__' } }).get('live-old'), undefined);
  assert.equal(emails({ externalAcpQuotaEmails: { [source.id]: 'mapped@example.com' } }).get('live-old'), 'mapped@example.com');
  assert.equal(emails().get('live-old'), 'old@example.com');

  const externalDir = join(primary, 'plugin_data', 'agy-powertools', 'external');
  const cacheDir = join(externalDir, fs.readdirSync(externalDir)[0]);
  rmSync(join(cacheDir, 'db-events-cache.sqlite'));
  usageDashboard(primary, { includeOrcaAcp: false, force: true });
  assert.equal(emails().get('live-old'), 'old@example.com');
  assert.equal(emails().get('archived-old'), 'old@example.com');
  assert.ok(existsSync(liveDb));
});

test('Orca scans more than 32 sessions without assigning the current CLI account to historical sessions', async t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-orca-sessions-'));
  t.after(async () => {
    clearAcpDiscoveryCaches();
    await flushPendingAnalyticsWrites({ timeoutMs: 0 });
    rmSync(root, { recursive: true, force: true });
  });
  const primary = join(root, '.gemini', 'antigravity');
  const osBase = process.platform === 'win32'
    ? join(root, 'AppData', 'Roaming')
    : process.platform === 'darwin'
      ? join(root, 'Library', 'Application Support')
      : join(root, '.config');
  const orcaBase = join(osBase, 'orca');
  const legacyDir = join(orcaBase, 'antigravity-chat', 'antigravity-acp');
  const sessionsRoot = join(orcaBase, 'agy-sessions');
  const extraOtherDir = join(root, 'other', 'orca', 'agy-sessions', 'deadbeef000011112222333344445555');
  const symlinkTarget = join(root, 'symlink-target');

  writeSyntheticConversationDb(primary, 'app-conv', { requestId: 'req-app', inTok: 100 });
  writeSyntheticConversationDb(legacyDir, 'legacy-conv', { requestId: 'req-legacy', inTok: 150 });
  writeSyntheticConversationDb(extraOtherDir, 'other-conv', { requestId: 'req-other', inTok: 120 });
  mkdirSync(join(symlinkTarget, 'conversations'), { recursive: true });

  // Create 35 agy-sessions subdirs (exceeding MAX_REGISTRY_ENTRIES = 32), plus non-session entries to ignore.
  const sessionDirs = [];
  for (let i = 0; i < 35; i++) {
    const id = String(i).padStart(2, '0') + 'a1b2c3d4e5f60718293a4b5c6d7e8f';
    const dir = join(sessionsRoot, id);
    if (i < 2) {
      writeSyntheticConversationDb(dir, `sess-conv-${i}`, { requestId: `req-sess-${i}`, inTok: 200 + i * 10 });
    } else {
      mkdirSync(join(dir, 'conversations'), { recursive: true });
    }
    sessionDirs.push(dir);
  }
  mkdirSync(join(sessionsRoot, 'empty-without-conversations'), { recursive: true });
  mkdirSync(join(sessionsRoot, 'unrelated', 'conversations'), { recursive: true });
  writeFileSync(join(sessionDirs[1], 'acp_token.json'), JSON.stringify({ id_token_email: 'previous@example.com' }));
  writeFileSync(join(sessionsRoot, 'stray-file.txt'), 'ignore');
  try {
    symlinkSync(symlinkTarget, join(sessionsRoot, 'symlink-session'), process.platform === 'win32' ? 'junction' : 'dir');
  } catch { /* Symlink creation may require elevated permissions on some Windows setups. */ }

  const cliCalls = [];
  const opts = {
    home: root,
    includeExternalAcp: true,
    scanProcesses: false,
    extraAcpDirs: [extraOtherDir],
    env: {},
    orcaEmailFn: ({ dataDir }) => {
      cliCalls.push(dataDir);
      return 'OrcaUser@Example.com';
    }
  };

  clearAcpDiscoveryCaches();
  const sources = discoverExternalAcpSources(primary, opts);
  const orcaSources = sources.filter(s => s.source === 'orca');

  // 1 legacy + 1 aggregated agy-sessions root (35 valid sessions) + 1 manual extra dir = 3.
  assert.equal(orcaSources.length, 3);
  assert.equal(orcaSources.some(s => s.dataDir.endsWith('empty-without-conversations')), false);
  assert.equal(orcaSources.some(s => s.dataDir.endsWith('symlink-session')), false);

  const presetSources = orcaSources.filter(s => s.origin === 'preset');
  assert.equal(presetSources.length, 2);
  const legacySrc = presetSources.find(s => s.dataDir === legacyDir);
  const sessionsSrc = presetSources.find(s => s.dataDir === sessionsRoot);
  assert.ok(legacySrc);
  assert.ok(sessionsSrc);
  assert.equal(legacySrc.accountEmail, 'orcauser@example.com');
  assert.equal(sessionsSrc.sessionCount, 35);
  assert.equal(sessionsSrc.sessionDirs.length, 35);
  assert.equal(sessionsSrc.detectedEmail, 'previous@example.com');
  assert.equal(sessionsSrc.sessionDirs.find(s => s.dataDir === sessionDirs[0]).detectedEmail, '');
  assert.equal(sessionsSrc.sessionDirs.find(s => s.dataDir === sessionDirs[1]).detectedEmail, 'previous@example.com');
  assert.deepEqual(cliCalls, [legacyDir]);

  // Non-host manual Orca dir must NOT receive host CLI email automatically.
  const otherSrc = orcaSources.find(s => s.dataDir === extraOtherDir);
  assert.ok(otherSrc);
  assert.equal(otherSrc.detectedEmail, '');
  assert.equal(otherSrc.accountEmail, '');

  // Explicit overrides on the aggregated agy-sessions root apply to all child sessions cleanly,
  // and per-session overrides still take precedence when present.
  const firstSess = sessionsSrc.sessionDirs.find(s => s.dataDir === sessionDirs[0]);
  const secondSess = sessionsSrc.sessionDirs.find(s => s.dataDir === sessionDirs[1]);
  const rootExcluded = discoverExternalAcpSources(primary, {
    ...opts,
    externalAcpQuotaEmails: {
      [sessionsSrc.id]: '__none__',
      [secondSess.id]: 'legacy-stale@example.com'
    }
  });
  const rootExcludedSess = rootExcluded.find(s => s.id === sessionsSrc.id);
  assert.equal(rootExcludedSess.accountEmail, '');
  assert.equal(rootExcludedSess.sessionDirs.every(s => s.accountEmail === ''), true);

  const overridden = discoverExternalAcpSources(primary, {
    ...opts,
    externalAcpQuotaEmails: {
      [firstSess.id]: '__none__',
      [secondSess.id]: 'custom@example.com'
    }
  });
  const overriddenSess = overridden.find(s => s.id === sessionsSrc.id);
  assert.equal(overriddenSess.sessionDirs.find(s => s.id === firstSess.id).accountEmail, '');
  assert.equal(overriddenSess.sessionDirs.find(s => s.id === secondSess.id).accountEmail, 'custom@example.com');

  // End-to-end dashboard attributes requests from legacy and modern agy-sessions directories cleanly.
  const dash = usageDashboard(primary, { ...opts, includeCli: false, force: true });
  const reqById = new Map(dash.requests.map(r => [r.id, r]));
  assert.equal(reqById.get('req-legacy')?.accountEmail, 'orcauser@example.com');
  assert.equal(reqById.get('req-legacy')?.unattributedExternal, undefined);
  assert.equal(reqById.get('req-sess-0')?.accountEmail, undefined);
  assert.equal(reqById.get('req-sess-0')?.unattributedExternal, true);
  assert.equal(reqById.get('req-sess-1')?.accountEmail, 'previous@example.com');
  assert.equal(reqById.get('req-sess-1')?.unattributedExternal, undefined);
  assert.equal(reqById.get('req-other')?.accountEmail, undefined);
  assert.equal(reqById.get('req-other')?.unattributedExternal, true);

  // Disabling the single aggregated agy-sessions source excludes all child sessions without leaking archives.
  const disabledDash = usageDashboard(primary, {
    ...opts,
    includeCli: false,
    disabledAcpSourceIds: [sessionsSrc.id],
    force: true
  });
  assert.equal(disabledDash.requests.some(r => r.id === 'req-sess-0' || r.id === 'req-sess-1'), false);
  assert.equal(disabledDash.requests.some(r => r.id === 'req-legacy'), true);
});

test('Orca agy-sessions resolves per-session historical accounts from agent-session-domain.db independently of current login', async t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-orca-session-db-'));
  t.after(async () => {
    clearAcpDiscoveryCaches();
    await flushPendingAnalyticsWrites({ timeoutMs: 0 });
    rmSync(root, { recursive: true, force: true });
  });
  const primary = join(root, '.gemini', 'antigravity');
  const osBase = process.platform === 'win32'
    ? join(root, 'AppData', 'Roaming')
    : process.platform === 'darwin'
      ? join(root, 'Library', 'Application Support')
      : join(root, '.config');
  const orcaBase = join(osBase, 'orca');
  const sessionsRoot = join(orcaBase, 'agy-sessions');
  const hashFor = sid => createHash('sha256').update(sid).digest('hex').slice(0, 32);

  const sidAlice = '11111111-1111-4111-8111-111111111111';
  const sidBob = '22222222-2222-4222-8222-222222222222';
  const sidPersonal = '33333333-3333-4333-8333-333333333333';
  const sidRemoved = '44444444-4444-4444-8444-444444444444';
  const sidToken = '55555555-5555-4555-8555-555555555555';

  writeSyntheticConversationDb(primary, 'app-conv', { requestId: 'req-app', inTok: 100 });
  writeSyntheticConversationDb(join(sessionsRoot, hashFor(sidAlice)), 'conv-alice', { requestId: 'req-alice', inTok: 200 });
  writeSyntheticConversationDb(join(sessionsRoot, hashFor(sidBob)), 'conv-bob', { requestId: 'req-bob', inTok: 250 });
  writeSyntheticConversationDb(join(sessionsRoot, hashFor(sidPersonal)), 'conv-personal', { requestId: 'req-personal', inTok: 300 });
  writeSyntheticConversationDb(join(sessionsRoot, hashFor(sidRemoved)), 'conv-removed', { requestId: 'req-removed', inTok: 350 });
  const tokenSessDir = join(sessionsRoot, hashFor(sidToken));
  writeSyntheticConversationDb(tokenSessDir, 'conv-token', { requestId: 'req-token', inTok: 400 });
  writeFileSync(join(tokenSessDir, 'acp_token.json'), JSON.stringify({ id_token_email: 'localtoken@example.com' }));

  const db = new DatabaseSync(join(orcaBase, 'agent-session-domain.db'));
  try {
    db.exec('CREATE TABLE agent_session_records (session_id TEXT PRIMARY KEY, record_json TEXT NOT NULL);');
    const ins = db.prepare('INSERT INTO agent_session_records (session_id, record_json) VALUES (?, ?)');
    ins.run(sidAlice, JSON.stringify({ provider: 'antigravity', launchedAccount: { accountId: 'acct-alice' } }));
    ins.run(sidBob, JSON.stringify({ provider: 'antigravity', launchedAccount: { accountId: 'acct-bob' } }));
    ins.run(sidPersonal, JSON.stringify({ provider: 'antigravity', launchedAccount: { accountId: 'auth:oauth-personal' } }));
    ins.run(sidRemoved, JSON.stringify({ provider: 'antigravity', launchedAccount: { accountId: 'acct-deleted' } }));
    ins.run(sidToken, JSON.stringify({ provider: 'antigravity', launchedAccount: { accountId: 'acct-bob' } }));
    ins.run('codex-ignored-session', JSON.stringify({ provider: 'codex', launchedAccount: { accountId: 'acct-bob' } }));
  } finally {
    db.close();
  }

  // Multi-account mode: Bob is currently logged in, but Alice's historical session stays attributed to Alice;
  // removed account and ambiguous auth:oauth-personal stay unattributed; local token wins over DB.
  clearAcpDiscoveryCaches();
  const multiOpts = {
    home: root,
    includeExternalAcp: true,
    scanProcesses: false,
    env: {},
    orcaAccountsFn: () => ({
      currentEmail: 'bob@example.com',
      accounts: [
        { id: 'acct-alice', email: 'Alice@Example.com' },
        { id: 'acct-bob', email: 'Bob@Example.com' }
      ]
    })
  };
  const multiSources = discoverExternalAcpSources(primary, multiOpts);
  assert.equal(multiSources.length, 1);
  assert.equal(multiSources[0].dataDir, sessionsRoot);
  assert.equal(multiSources[0].sessionCount, 5);
  assert.deepEqual(multiSources[0].detectedEmails, ['alice@example.com', 'bob@example.com', 'localtoken@example.com']);
  assert.equal(multiSources[0].detectedEmail, 'bob@example.com');

  const multiDash = usageDashboard(primary, { ...multiOpts, includeCli: false, force: true });
  const multiById = new Map(multiDash.requests.map(r => [r.id, r]));
  assert.equal(multiById.get('req-alice')?.accountEmail, 'alice@example.com');
  assert.equal(multiById.get('req-bob')?.accountEmail, 'bob@example.com');
  assert.equal(multiById.get('req-token')?.accountEmail, 'localtoken@example.com');
  assert.equal(multiById.get('req-personal')?.accountEmail, undefined);
  assert.equal(multiById.get('req-personal')?.unattributedExternal, true);
  assert.equal(multiById.get('req-removed')?.accountEmail, undefined);
  assert.equal(multiById.get('req-removed')?.unattributedExternal, true);

  // Single-account mode: auth:oauth-personal also safely resolves to the sole Orca account.
  clearAcpDiscoveryCaches();
  const singleOpts = {
    home: root,
    includeExternalAcp: true,
    scanProcesses: false,
    env: {},
    orcaAccountsFn: () => ({
      currentEmail: 'alice@example.com',
      accounts: [{ id: 'acct-alice', email: 'alice@example.com' }]
    })
  };
  const singleDash = usageDashboard(primary, { ...singleOpts, includeCli: false, force: true });
  const singleById = new Map(singleDash.requests.map(r => [r.id, r]));
  assert.equal(singleById.get('req-alice')?.accountEmail, 'alice@example.com');
  assert.equal(singleById.get('req-personal')?.accountEmail, 'alice@example.com');
  assert.equal(singleById.get('req-removed')?.accountEmail, undefined);
  assert.equal(singleById.get('req-removed')?.unattributedExternal, true);
});

test('Orca process discovery and registry collapse agy-sessions subdirs and ignore ephemeral agy-discovery dirs', async t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-orca-collapse-'));
  t.after(() => {
    clearAcpDiscoveryCaches();
    rmSync(root, { recursive: true, force: true });
  });
  const primary = join(root, '.gemini', 'antigravity');
  const orcaBase = join(root, 'custom-support', 'orca');
  const sessionsRoot = join(orcaBase, 'agy-sessions');
  const sessA = join(sessionsRoot, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  const sessB = join(sessionsRoot, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
  const probeDir = join(orcaBase, 'agy-discovery', 'run-77834-09V3iD', 'agy-home', 'antigravity-cli');
  mkdirSync(join(primary, 'plugin_data', 'agy-powertools'), { recursive: true });
  mkdirSync(join(sessA, 'conversations'), { recursive: true });
  mkdirSync(join(sessB, 'conversations'), { recursive: true });
  mkdirSync(join(probeDir, 'conversations'), { recursive: true });

  // Seed legacy registry with multiple per-session dirs and an ephemeral agy-discovery dir.
  writeFileSync(join(primary, 'plugin_data', 'agy-powertools', 'discovered-acp-dirs.json'), JSON.stringify({
    version: 1,
    entries: [
      { dataDir: sessA, source: 'orca', label: 'Orca', discoveredAtMs: 1000, lastSeenAtMs: 2000 },
      { dataDir: sessB, source: 'orca', label: 'Orca', discoveredAtMs: 1000, lastSeenAtMs: 3000 },
      { dataDir: probeDir, source: 'orca', label: 'Orca', discoveredAtMs: 1000, lastSeenAtMs: 4000 }
    ]
  }));

  clearAcpDiscoveryCaches();
  const discovered = discoverExternalAcpSources(primary, {
    home: root,
    includeExternalAcp: true,
    execFileFn: () => [
      `agy acp --app-data-dir "${sessA}"`,
      `agy acp --app-data-dir "${sessB}"`,
      `agy acp --app-data-dir "${probeDir}"`
    ].join('\n')
  });
  const orcaSources = discovered.filter(s => s.source === 'orca');
  assert.equal(orcaSources.length, 1);
  assert.equal(orcaSources[0].dataDir, sessionsRoot);
  assert.equal(orcaSources[0].sessionCount, 2);
});
