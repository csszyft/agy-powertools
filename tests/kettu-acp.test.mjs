import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import {
  classifyAcpClient,
  clearAcpDiscoveryCaches,
  discoverExternalAcpSources,
  loadDiscoveredAcpRegistry,
  parseAcpProcessCommandLine,
  saveDiscoveredAcpRegistry
} from '../lib/acp-discovery.mjs';
import { flushPendingAnalyticsWrites, resolveUsageDataDirs, usageDashboard } from '../lib/analytics.mjs';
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
  model = 'Gemini 4 Neon',
  inTok = 500_000,
  cacheTok = 0,
  outTok = 25_000,
  sec = Math.floor(Date.now() / 1000) - 60,
  workspaceUri = ''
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
    if (workspaceUri) {
      db.exec("CREATE TABLE IF NOT EXISTS trajectory_metadata_blob(id TEXT PRIMARY KEY DEFAULT 'main', data BLOB);");
      db.prepare("INSERT OR REPLACE INTO trajectory_metadata_blob(id, data) VALUES ('main', ?)").run(
        bytesField(1, bytesField(1, workspaceUri))
      );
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
    useId: () => 'tip-kettu',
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
    includeExternalAcp: false,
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
    capabilities: () => ({ plan: 'Google AI Pro', email: 'alpha@example.com' }),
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

test('parseAcpProcessCommandLine infers Kettu --gemini-dir/antigravity-cli, honors explicit --app-data-dir, and excludes probe/router processes', () => {
  // Space-separated --gemini-dir without --app-data-dir derives <geminiDir>/antigravity-cli
  assert.deepEqual(
    parseAcpProcessCommandLine(
      '/srv/alice/.local/bin/agy acp --gemini-dir /Users/alice/.kettu/agents/antigravity~alpha/.gemini --dangerously-skip-permissions',
      { home: '/Users/alice', platform: 'linux' }
    ),
    {
      dataDir: '/Users/alice/.kettu/agents/antigravity~alpha/.gemini/antigravity-cli',
      source: 'kettu',
      label: 'Kettu'
    }
  );

  // = syntax and --gemini_dir variant plus leading tilde on Windows and POSIX
  assert.deepEqual(
    parseAcpProcessCommandLine(
      'agy acp --gemini-dir=~/.kettu/agents/antigravity~beta/.gemini',
      { home: '/Users/alice', platform: 'darwin' }
    ),
    {
      dataDir: '/Users/alice/.kettu/agents/antigravity~beta/.gemini/antigravity-cli',
      source: 'kettu',
      label: 'Kettu'
    }
  );

  assert.deepEqual(
    parseAcpProcessCommandLine(
      '"C:\\Tools\\agy.exe" acp --gemini_dir="C:\\Users\\alice\\.kettu\\agents\\antigravity~win\\.gemini"',
      { home: 'C:\\Users\\alice', platform: 'win32' }
    ),
    {
      dataDir: 'C:\\Users\\alice\\.kettu\\agents\\antigravity~win\\.gemini\\antigravity-cli',
      source: 'kettu',
      label: 'Kettu'
    }
  );

  // Explicit --app-data-dir continues to take precedence over --gemini-dir fallback
  assert.deepEqual(
    parseAcpProcessCommandLine(
      'agy acp --gemini-dir /Users/alice/.kettu/agents/antigravity~alpha/.gemini --app-data-dir antigravity-acp',
      { home: '/Users/alice', platform: 'linux' }
    ),
    {
      dataDir: '/Users/alice/.kettu/agents/antigravity~alpha/.gemini/antigravity-acp',
      source: 'kettu',
      label: 'Kettu'
    }
  );
  assert.deepEqual(
    parseAcpProcessCommandLine(
      'agy acp --gemini-dir /Users/alice/.kettu/agents/antigravity~alpha/.gemini --app-data-dir /Users/alice/Zed/antigravity-acp',
      { home: '/Users/alice', platform: 'linux' }
    ),
    {
      dataDir: '/Users/alice/Zed/antigravity-acp',
      source: 'acp',
      label: 'Zed'
    }
  );

  // Probe directories must always be rejected
  assert.equal(
    parseAcpProcessCommandLine(
      'agy acp --gemini-dir /Users/alice/.kettu/agents/antigravity~alpha/.kettu-usage-probe/.gemini',
      { home: '/Users/alice', platform: 'linux' }
    ),
    null
  );
  assert.equal(
    parseAcpProcessCommandLine(
      'agy.exe acp --app-data-dir "C:\\Users\\alice\\.kettu\\agents\\.kettu-usage-probe\\.gemini\\antigravity-cli"',
      { home: 'C:\\Users\\alice', platform: 'win32' }
    ),
    null
  );

  // Kettu router processes carrying template --session-arg / --session-flag must be ignored
  assert.equal(
    parseAcpProcessCommandLine(
      '/opt/kettu/app/kettu /opt/kettu/router.js --folder-per-session --session-flag=--dangerously-skip-permissions --session-arg=--app-data-dir /usr/local/bin/agy acp --gemini-dir /Users/alice/.kettu/agents/antigravity~alpha/.gemini',
      { home: '/Users/alice', platform: 'linux' }
    ),
    null
  );
  assert.equal(
    parseAcpProcessCommandLine(
      'agy acp --session-arg=--app-data-dir --gemini-dir /Users/alice/.kettu/agents/antigravity~alpha/.gemini',
      { home: '/Users/alice', platform: 'linux' }
    ),
    null
  );

  // Non-acp subcommands or language_server without --app-data-dir still return null
  assert.equal(
    parseAcpProcessCommandLine(
      'agy chat --gemini-dir /Users/alice/.kettu/agents/antigravity~alpha/.gemini',
      { home: '/Users/alice', platform: 'linux' }
    ),
    null
  );
  assert.equal(
    parseAcpProcessCommandLine(
      'language_server_linux_x64 --gemini-dir /Users/alice/.kettu/agents/antigravity~alpha/.gemini',
      { home: '/Users/alice', platform: 'linux' }
    ),
    null
  );

  // classifyAcpClient recognizes both POSIX and Windows Kettu profile paths and arbitrary profile folder names
  assert.deepEqual(classifyAcpClient('/Users/alice/.kettu/agents/custom-profile/.gemini/antigravity-cli'), { source: 'kettu', label: 'Kettu' });
  assert.deepEqual(classifyAcpClient('C:\\Users\\alice\\.kettu\\agents\\antigravity~promo\\.gemini\\antigravity-cli'), { source: 'kettu', label: 'Kettu' });
});

test('Kettu Layer 2 preset discovery stays zero-I/O when disabled, scales beyond 32 profiles, and filters probe/symlink/empty entries', t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-kettu-layer2-'));
  t.after(() => {
    clearAcpDiscoveryCaches();
    rmSync(root, { recursive: true, force: true });
  });

  const primary = join(root, '.gemini', 'antigravity');
  const agentsDir = join(root, '.kettu', 'agents');
  const kettuConfigUsageDb = join(root, '.config', 'Kettu', 'state', 'usage.db');
  mkdirSync(join(primary, 'conversations'), { recursive: true });
  mkdirSync(join(root, '.config', 'Kettu', 'state'), { recursive: true });
  writeFileSync(kettuConfigUsageDb, 'not-an-acp-dir');

  // Create 35 valid Kettu profiles (> MAX_REGISTRY_ENTRIES = 32), each with a probe subdir that must be skipped
  const profileCliDirs = [];
  for (let i = 0; i < 35; i++) {
    const profileName = `antigravity~p${String(i).padStart(2, '0')}`;
    const cliDir = join(agentsDir, profileName, '.gemini', 'antigravity-cli');
    mkdirSync(join(cliDir, 'conversations'), { recursive: true });
    profileCliDirs.push(cliDir);

    const nestedProbeCli = join(agentsDir, profileName, '.kettu-usage-probe', '.gemini', 'antigravity-cli');
    mkdirSync(join(nestedProbeCli, 'conversations'), { recursive: true });
  }

  // Probe directory directly under agents/
  const rootProbeCli = join(agentsDir, '.kettu-usage-probe', '.gemini', 'antigravity-cli');
  mkdirSync(join(rootProbeCli, 'conversations'), { recursive: true });

  // Profile missing conversations/
  const noConvCli = join(agentsDir, 'antigravity~noconv', '.gemini', 'antigravity-cli');
  mkdirSync(noConvCli, { recursive: true });

  // Symlinked profile, symlinked .gemini, symlinked antigravity-cli, and symlinked conversations
  const symTarget = join(root, 'symlink-target-profile');
  mkdirSync(join(symTarget, '.gemini', 'antigravity-cli', 'conversations'), { recursive: true });
  const symGeminiTarget = join(root, 'symlink-target-gemini');
  mkdirSync(join(symGeminiTarget, 'antigravity-cli', 'conversations'), { recursive: true });
  const symCliTarget = join(root, 'symlink-target-cli');
  mkdirSync(join(symCliTarget, 'conversations'), { recursive: true });
  const symConvTarget = join(root, 'symlink-target-conv');
  mkdirSync(symConvTarget, { recursive: true });

  try {
    symlinkSync(symTarget, join(agentsDir, 'antigravity~sym-profile'), process.platform === 'win32' ? 'junction' : 'dir');
    const symGeminiParent = join(agentsDir, 'antigravity~sym-gemini');
    mkdirSync(symGeminiParent, { recursive: true });
    symlinkSync(symGeminiTarget, join(symGeminiParent, '.gemini'), process.platform === 'win32' ? 'junction' : 'dir');
    const symCliParent = join(agentsDir, 'antigravity~sym-cli', '.gemini');
    mkdirSync(symCliParent, { recursive: true });
    symlinkSync(symCliTarget, join(symCliParent, 'antigravity-cli'), process.platform === 'win32' ? 'junction' : 'dir');
    const symConvParent = join(agentsDir, 'antigravity~sym-conv', '.gemini', 'antigravity-cli');
    mkdirSync(symConvParent, { recursive: true });
    symlinkSync(symConvTarget, join(symConvParent, 'conversations'), process.platform === 'win32' ? 'junction' : 'dir');
  } catch { /* Windows without symlink privilege skips symlink setup cleanly. */ }

  // 1. Zero I/O when external ACP is disabled
  const touched = [];
  const norm = p => String(p || '').replace(/\\/g, '/').toLowerCase();
  const kettuNeedle = norm(join(root, '.kettu'));
  const origExists = fs.existsSync;
  const origReaddir = fs.readdirSync;
  const origStat = fs.statSync;
  const origLstat = fs.lstatSync;
  const wrap = (name, orig) => (p, ...rest) => {
    if (norm(p).includes(kettuNeedle)) touched.push(`${name}:${p}`);
    return orig(p, ...rest);
  };
  const m1 = t.mock.method(fs, 'existsSync', wrap('existsSync', origExists));
  const m2 = t.mock.method(fs, 'readdirSync', wrap('readdirSync', origReaddir));
  const m3 = t.mock.method(fs, 'statSync', wrap('statSync', origStat));
  const m4 = t.mock.method(fs, 'lstatSync', wrap('lstatSync', origLstat));
  syncBuiltinESMExports();
  try {
    assert.deepEqual(
      resolveUsageDataDirs(primary, { includeCli: false, includeExternalAcp: false, home: root, env: {} }),
      [primary]
    );
    assert.deepEqual(touched, []);
  } finally {
    m1.mock.restore();
    m2.mock.restore();
    m3.mock.restore();
    m4.mock.restore();
    syncBuiltinESMExports();
  }

  // 2. Discovers all 35 profiles without registry 32-entry cap and without creating discovered-acp-dirs.json
  clearAcpDiscoveryCaches();
  const sources = discoverExternalAcpSources(primary, {
    includeExternalAcp: true,
    home: root,
    scanProcesses: false,
    env: {}
  });
  assert.equal(sources.length, 35);
  assert.equal(sources.every(s => s.source === 'kettu' && s.label === 'Kettu' && s.origin === 'preset'), true);
  assert.equal(sources.some(s => s.dataDir.includes('.kettu-usage-probe')), false);
  assert.equal(sources.some(s => s.dataDir.includes('antigravity~noconv')), false);
  assert.equal(sources.some(s => s.dataDir.includes('antigravity~sym-')), false);
  assert.equal(sources.some(s => s.dataDir.includes('usage.db')), false);
  assert.equal(existsSync(join(primary, 'plugin_data', 'agy-powertools', 'discovered-acp-dirs.json')), false);

  // 3. kettuDataDir (.kettu root or direct agents dir) and KETTU_AGENTS_DIR overrides (empty string disables)
  const altAgents = join(root, 'alt-kettu', 'agents');
  const altCli = join(altAgents, 'antigravity~alt', '.gemini', 'antigravity-cli');
  mkdirSync(join(altCli, 'conversations'), { recursive: true });
  assert.deepEqual(
    discoverExternalAcpSources(primary, { includeExternalAcp: true, home: root, scanProcesses: false, env: {}, kettuDataDir: join(root, 'alt-kettu') }).map(s => s.dataDir),
    [altCli]
  );
  assert.deepEqual(
    discoverExternalAcpSources(primary, { includeExternalAcp: true, home: root, scanProcesses: false, env: {}, kettuDataDir: altAgents }).map(s => s.dataDir),
    [altCli]
  );
  assert.deepEqual(
    discoverExternalAcpSources(primary, { includeExternalAcp: true, home: root, scanProcesses: false, env: { KETTU_AGENTS_DIR: altAgents } }).map(s => s.dataDir),
    [altCli]
  );
  assert.deepEqual(
    discoverExternalAcpSources(primary, { includeExternalAcp: true, home: root, scanProcesses: false, env: { KETTU_AGENTS_DIR: '' } }),
    []
  );

  // 4. sanitizeRegistryEntries and extraAcpDirs strip probe directories
  saveDiscoveredAcpRegistry(primary, [
    { dataDir: rootProbeCli, source: 'kettu', label: 'Kettu', discoveredAtMs: 1000, lastSeenAtMs: 2000 },
    { dataDir: profileCliDirs[0], source: 'kettu', label: 'Kettu', discoveredAtMs: 1000, lastSeenAtMs: 2000 }
  ]);
  assert.deepEqual(loadDiscoveredAcpRegistry(primary).map(e => e.dataDir), [profileCliDirs[0]]);
  const manualWithProbe = discoverExternalAcpSources(primary, {
    includeExternalAcp: false,
    extraAcpDirs: [rootProbeCli]
  });
  assert.deepEqual(manualWithProbe, []);
});

test('end-to-end Kettu discovery deduplicates primary CLI and processes, isolates per-profile emails, quota, and usage-sync', async t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-kettu-e2e-'));
  t.after(async () => {
    clearAcpDiscoveryCaches();
    await flushPendingAnalyticsWrites({ timeoutMs: 0 });
    rmSync(root, { recursive: true, force: true });
  });

  const primary = join(root, '.gemini', 'antigravity');
  const mainCli = join(root, '.gemini', 'antigravity-cli');
  const alphaCli = join(root, '.kettu', 'agents', 'antigravity~alpha', '.gemini', 'antigravity-cli');
  const betaCli = join(root, '.kettu', 'agents', 'antigravity~beta', '.gemini', 'antigravity-cli');
  const unattrCli = join(root, '.kettu', 'agents', 'antigravity~gamma', '.gemini', 'antigravity-cli');
  const probeCli = join(root, '.kettu', 'agents', 'antigravity~alpha', '.kettu-usage-probe', '.gemini', 'antigravity-cli');

  const nowMs = Date.now();
  const sec = Math.floor(nowMs / 1000) - 180;

  writeSyntheticConversationDb(primary, 'conv-app', { requestId: 'req-app', inTok: 1_000_000, outTok: 50_000, sec });
  writeSyntheticConversationDb(mainCli, 'conv-main-cli', { requestId: 'req-main-cli', inTok: 300_000, outTok: 15_000, sec: sec + 5 });
  writeSyntheticConversationDb(alphaCli, 'conv-kettu-alpha', {
    requestId: 'req-kettu-alpha',
    inTok: 500_000,
    outTok: 25_000,
    sec: sec + 10,
    workspaceUri: 'file:///Users/alice/projects/repo-alpha'
  });
  writeSyntheticConversationDb(betaCli, 'conv-kettu-beta', { requestId: 'req-kettu-beta', inTok: 500_000, outTok: 25_000, sec: sec + 20 });
  writeSyntheticConversationDb(unattrCli, 'conv-kettu-unattr', { requestId: 'req-kettu-unattr', inTok: 500_000, outTok: 25_000, sec: sec + 30 });
  writeSyntheticConversationDb(probeCli, 'conv-kettu-probe', { requestId: 'req-kettu-probe', inTok: 999_999, outTok: 99_999, sec: sec + 40 });

  writeFileSync(join(alphaCli, 'antigravity-oauth-token'), JSON.stringify({
    id_token_email: 'Alpha@Example.com',
    access_token: 'ya29.SECRET-ALPHA'
  }));
  writeFileSync(join(betaCli, 'antigravity-oauth-token'), JSON.stringify({
    id_token_email: 'Beta@Example.com',
    refresh_token: '1//SECRET-BETA'
  }));

  let orcaCliCalled = false;
  const mockPs = () => [
    `agy acp --gemini-dir "${join(root, '.gemini')}"`,
    `agy acp --gemini-dir "${join(root, '.kettu', 'agents', 'antigravity~alpha', '.gemini')}"`,
    `agy acp --gemini-dir "${join(root, '.kettu', 'agents', 'antigravity~alpha', '.kettu-usage-probe', '.gemini')}"`,
    `/opt/kettu/kettu router.js --session-arg=--app-data-dir agy acp --gemini-dir "${join(root, '.kettu', 'agents', 'antigravity~beta', '.gemini')}"`
  ].join('\n');

  clearAcpDiscoveryCaches();
  const discovered = discoverExternalAcpSources(primary, {
    includeExternalAcp: true,
    home: root,
    env: {},
    execFileFn: mockPs,
    orcaEmailFn: () => { orcaCliCalled = true; return 'wrong@example.com'; }
  });
  assert.equal(orcaCliCalled, false, 'Kettu sources must read their own token files without invoking Orca CLI');
  assert.equal(discovered.length, 3, 'Must deduplicate process + preset hits and exclude primary antigravity-cli and probe dir');
  assert.equal(discovered.find(s => s.dataDir === alphaCli)?.accountEmail, 'alpha@example.com');
  assert.equal(discovered.find(s => s.dataDir === betaCli)?.accountEmail, 'beta@example.com');
  assert.equal(discovered.find(s => s.dataDir === unattrCli)?.accountEmail, '');

  const dash = usageDashboard(primary, {
    includeCli: true,
    includeExternalAcp: true,
    home: root,
    env: {},
    execFileFn: mockPs,
    force: true
  });
  const byId = new Map(dash.requests.map(r => [r.id, r]));
  assert.equal(dash.requests.length, 5);
  assert.equal(byId.get('req-kettu-probe'), undefined);
  assert.equal(byId.get('req-main-cli')?.source, 'cli');
  assert.equal(byId.get('req-kettu-alpha')?.source, 'kettu');
  assert.equal(byId.get('req-kettu-alpha')?.accountEmail, 'alpha@example.com');
  assert.equal(byId.get('req-kettu-alpha')?.projectName, 'repo-alpha');
  assert.equal(byId.get('req-kettu-beta')?.source, 'kettu');
  assert.equal(byId.get('req-kettu-beta')?.accountEmail, 'beta@example.com');
  assert.equal(byId.get('req-kettu-beta')?.projectName, 'Kettu');
  assert.equal(byId.get('req-kettu-unattr')?.source, 'kettu');
  assert.equal(byId.get('req-kettu-unattr')?.unattributedExternal, true);
  assert.equal(byId.get('req-kettu-unattr')?.accountEmail, undefined);
  assert.equal(existsSync(join(alphaCli, 'plugin_data')), false);

  assert.equal(normalizeUsageSource('kettu'), 'kettu');
  assert.equal(summarizeRequests(dash.requests, { start: 0, end: nowMs + 60_000 }, [], { source: 'kettu' }).requests.length, 3);
  assert.equal(summarizeProjects(dash.requests).some(p => p.name === 'Kettu' && p.requests === 2), true);

  // Quota calibration isolates alpha@example.com vs beta@example.com and ignores unattributed Kettu
  const rates = [{ model: 'gemini-4-neon', input: 2, output: 12, cache: 0.2 }];
  const groups = [
    {
      displayName: 'Gemini',
      buckets: [
        { bucketId: 'gemini-5h', remainingFraction: 0.8, resetTimeMs: nowMs + 4 * 3600_000 }
      ]
    }
  ];
  const quotaDir = join(root, 'quota-kettu');
  const tracker = createQuotaTracker(quotaDir);
  tracker.recordAccount('alpha@example.com', (sec - 60) * 1000, { knownAccountCount: 2 });

  const alphaEst = tracker.observe(groups, dash.requests, rates, nowMs, 'alpha@example.com', {
    includeCli: true,
    includeExternalAcp: true,
    knownAccountCount: 2
  });
  // app (1M*2 + 50k*12 = 2.6) + main-cli (0.3M*2 + 15k*12 = 0.78) + alpha (0.5M*2 + 25k*12 = 1.3) = 4.68
  assert.equal(alphaEst.estimates[0].observedRequests, 3);
  assert.ok(Math.abs(alphaEst.estimates[0].observedCostUsd - 4.68) < 1e-9);

  const betaEst = tracker.observe(groups, dash.requests, rates, nowMs, 'beta@example.com', {
    includeCli: true,
    includeExternalAcp: true,
    knownAccountCount: 2
  });
  assert.equal(betaEst.estimates[0].observedRequests, 1);
  assert.ok(Math.abs(betaEst.estimates[0].observedCostUsd - 1.3) < 1e-9);

  // usage-sync preserves kettu source + per-profile emails and filters by includeExternalAcp
  const prepared = preparePeerRequests(dash.requests, {
    deviceId: 'peer-kettu-1',
    deviceName: 'Peer Box',
    fallbackEmail: 'alpha@example.com',
    now: nowMs
  });
  assert.equal(prepared.find(r => r.id === 'req-kettu-beta')?.accountEmail, 'beta@example.com');
  assert.equal(prepared.find(r => r.id === 'req-kettu-unattr')?.accountEmail, '');
  assert.equal(prepared.find(r => r.id === 'req-kettu-unattr')?.unattributedExternal, true);

  const sanitizedBeta = sanitizePeerRequest(prepared.find(r => r.id === 'req-kettu-beta'), { deviceId: 'peer-kettu-1', deviceName: 'Peer Box' });
  assert.equal(sanitizedBeta.source, 'kettu');
  assert.equal(sanitizedBeta.accountEmail, 'beta@example.com');

  const syncFolder = join(root, 'sync-folder');
  mkdirSync(syncFolder, { recursive: true });
  writeFileSync(
    join(syncFolder, 'device-peer-kettu-1.json'),
    JSON.stringify(buildPeerSnapshot({ deviceId: 'peer-kettu-1', deviceName: 'Peer Box', requests: prepared, now: nowMs }))
  );

  let curSettings = {
    syncEnabled: true,
    syncDir: syncFolder,
    includeCliUsage: true,
    includeT3Acp: false,
    includeOrcaAcp: false,
    includeExternalAcp: false
  };
  const sync = createUsageSyncCoordinator({
    dataDir: join(root, 'sync-data'),
    home: root,
    env: {},
    appDataDirGetter: () => primary,
    settingsGetter: () => curSettings
  });
  await sync.refreshPeers({ peerReadTimeoutMs: 2000 });
  assert.equal(sync.mergedDashboard({ force: true }).requests.some(r => r.source === 'kettu'), false);

  curSettings = { ...curSettings, includeExternalAcp: true };
  const mergedOn = sync.mergedDashboard({ force: true });
  assert.equal(mergedOn.requests.some(r => r.id === 'req-kettu-beta' && r.source === 'kettu' && r.accountEmail === 'beta@example.com'), true);

  // Turning includeExternalAcp off hides archived Kettu history without leaking
  const disabledDash = usageDashboard(primary, { includeCli: false, includeExternalAcp: false, home: root, env: {}, force: true });
  assert.equal(disabledDash.requests.some(r => r.source === 'kettu'), false);
});

test('UI renders Kettu source pill, source filter, and settings search cleanly without middle dots', () => {
  const now = Date.now();
  const dashboard = {
    requests: [
      { id: 'r-app', conversationId: 'c1', source: 'app', timestampMs: now - 30_000, model: 'Gemini 4 Neon', inputTokens: 100, cacheReadTokens: 0, outputTokens: 20, status: 'success', retryErrors: [] },
      { id: 'r-kettu', conversationId: 'c2', source: 'kettu', accountEmail: 'alpha@example.com', projectName: 'Kettu', timestampMs: now - 10_000, model: 'Gemini 4 Neon', inputTokens: 150, cacheReadTokens: 0, outputTokens: 30, status: 'success', retryErrors: [] }
    ]
  };
  const ui = createPanelsContext({ dashboard });
  let tree = ui.renderSettings();
  ui.find(tree, 'agy-settings-cat-features').props.onClick();
  tree = ui.renderSettings();

  const searchInput = ui.find(tree, 'agy-settings-search');
  searchInput.props.onChange({ target: { value: 'Kettu' } });
  const filteredSettings = ui.renderSettings();
  assert.ok(ui.find(filteredSettings, 'agy-setting-row-extraUsageSources'));

  const eventsTree = ui.renderEvents();
  const badges = t => ui.findAll(t, n => n?.props?.className === 'pt-source-tag');
  const kettuBadges = badges(eventsTree).filter(n => n?.props?.['data-source'] === 'kettu');
  assert.equal(kettuBadges.length, 1);
  assert.equal(ui.textOf(kettuBadges[0]).trim(), 'Kettu');
  assert.equal(kettuBadges[0].props.translate, 'no');
  assert.equal(kettuBadges[0].props['data-pt-tip'], 'Kettu Antigravity ACP');

  const kettuFilter = ui.find(eventsTree, 'agy-source-filter-kettu');
  assert.ok(kettuFilter);
  assert.equal(ui.textOf(kettuFilter).trim(), 'Kettu');
  kettuFilter.props.onClick();
  assert.deepEqual(badges(ui.renderEvents()).map(n => n.props['data-source']), ['kettu']);

  assert.equal(/[\u00b7\u2022\u2027\u30fb]/.test(ui.textOf(eventsTree)), false);
  assert.equal(/[\u00b7\u2022\u2027\u30fb]/.test(ui.textOf(filteredSettings)), false);
});
