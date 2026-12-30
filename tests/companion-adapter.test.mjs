import test from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import {
  SUBAGENT_ADAPTER_FILENAME,
  SUBAGENT_ADAPTER_MAX_BYTES,
  discoverCompanionSubagentAdapters,
  isValidCompanionAdapterId,
  listCompanionMods,
  validateSubagentAdapterManifest
} from '../lib/companion-mods.mjs';
import {
  COMPANION_MAX_THINKING_CHARS,
  buildCompanionAdapterEnv,
  clampCompanionPermission,
  clearCompanionAdapterCaches,
  deleteCompanionAdapterSessions,
  probeCompanionAdapter,
  runCompanionAdapterExec
} from '../lib/companion-adapter-bridge.mjs';
import { enqueueSteeringMessage, getWorkerCommsState } from '../lib/external-steering.mjs';
import {
  createExternalAgentService,
  parseExternalTarget
} from '../lib/external-agent.mjs';
import {
  createSettingsStore,
  exportSettingsPayload,
  sanitizeImportedSettings
} from '../lib/settings.mjs';
import { createExternalAgentMcpServer } from '../scripts/external-agent-mcp.mjs';
import { SUPPORTED_LANGUAGES, getLocalePack } from '../lib/locales/index.mjs';
import { toZhTw } from '../lib/zh-tw.mjs';

const FORBIDDEN_DOT_RE = /[\u00b7\u2022\u2027\u30fb]/;

function makeTempDir(prefix = 'agy-adapter-test-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  return {
    dir,
    clean: () => rmSync(dir, { recursive: true, force: true })
  };
}

function createFixtureMod(pluginsDir, modId, {
  adapterManifest,
  adapterCode,
  pluginManifest = {}
} = {}) {
  const modDir = join(pluginsDir, modId);
  mkdirSync(modDir, { recursive: true });
  writeFileSync(join(modDir, 'plugin.json'), JSON.stringify({
    name: modId,
    displayName: pluginManifest.displayName || 'Fixture Adapter Mod',
    version: pluginManifest.version || '1.0.0',
    author: pluginManifest.author || 'tester',
    description: pluginManifest.description || 'Fixture companion adapter mod'
  }), 'utf8');
  if (adapterManifest !== undefined) {
    writeFileSync(
      join(modDir, SUBAGENT_ADAPTER_FILENAME),
      typeof adapterManifest === 'string' ? adapterManifest : JSON.stringify(adapterManifest, null, 2),
      'utf8'
    );
  }
  if (adapterCode !== undefined) {
    const entryName = (adapterManifest && typeof adapterManifest === 'object' && adapterManifest.entry)
      ? adapterManifest.entry
      : 'adapter.mjs';
    const entryTarget = join(modDir, entryName);
    mkdirSync(join(entryTarget, '..'), { recursive: true });
    writeFileSync(entryTarget, adapterCode, 'utf8');
  }
  return modDir;
}

const FIXTURE_ADAPTER_CODE = `
import { appendFileSync } from 'node:fs';

const emit = obj => process.stdout.write(JSON.stringify(obj) + '\\n');
let raw = '';
for await (const chunk of process.stdin) raw += chunk;
const req = JSON.parse(raw || '{}');

if (process.env.FIXTURE_SENTINEL) {
  appendFileSync(process.env.FIXTURE_SENTINEL, req.action + '\\n', 'utf8');
}

if (req.action === 'probe') {
  emit({
    available: true,
    version: '2.4.1',
    defaultModel: 'cursor-auto',
    defaultEffort: 'medium',
    models: [
      { model: 'cursor-auto', displayName: 'Cursor Auto', contextWindow: 200000, supportedEfforts: ['low', 'medium', 'high'] },
      { model: 'claude-4-sonnet', displayName: 'Claude 4 Sonnet', contextWindow: 200000, supportedEfforts: ['medium', 'high'] }
    ]
  });
} else if (req.action === 'run') {
  if (req.prompt.includes('__HOLD__')) {
    emit({ type: 'init', sessionId: 'cur_hold_1', model: req.model || 'cursor-auto' });
    emit({ type: 'phase', phase: 'thinking' });
    setInterval(() => {}, 1000);
  } else {
    const sid = req.sessionId ? req.sessionId : 'cur_sess_001';
    const model = req.model || 'cursor-auto';
    emit({ type: 'init', sessionId: sid, model, contextWindow: 200000 });
    emit({ type: 'phase', phase: 'thinking' });
    emit({ type: 'thinking', text: 'Inspecting workspace' });
    emit({ type: 'tool_start', id: 't1', name: 'edit_file', path: 'src/demo.js' });
    emit({ type: 'tool_end', id: 't1', ok: true, path: 'src/demo.js', added: 5, removed: 1 });
    const leaked = Boolean(process.env.ANTIGRAVITY_CSRF_TOKEN || process.env.AGY_POWERTOOLS_SECRET || process.env.NODE_OPTIONS);
    const body = JSON.stringify({
      prompt: req.prompt,
      permission: req.permission,
      model,
      effort: req.reasoningEffort || '',
      resumedFrom: req.sessionId || '',
      ephemeral: Boolean(req.ephemeral),
      leaked
    });
    emit({ type: 'delta', text: body.slice(0, 12) });
    emit({ type: 'delta', text: body.slice(12) });
    emit({ type: 'usage', inputTokens: 1000, outputTokens: 250, cachedInputTokens: 200, totalTokens: 1250 });
    emit({
      type: 'done',
      text: body,
      sessionId: sid,
      model,
      resumeCommand: 'cursor-agent --resume ' + sid
    });
  }
}
`;

test('subagent adapter manifest validation enforces security boundaries', () => {
  assert.equal(isValidCompanionAdapterId('cursor-cli'), true);
  assert.equal(isValidCompanionAdapterId('aider'), true);
  assert.equal(isValidCompanionAdapterId('codex'), false);
  assert.equal(isValidCompanionAdapterId('claude'), false);
  assert.equal(isValidCompanionAdapterId('default'), false);
  assert.equal(isValidCompanionAdapterId('Bad_Id'), false);

  const tmp = makeTempDir('agy-adapter-manifest-');
  try {
    const pluginsDir = join(tmp.dir, 'plugins');
    mkdirSync(pluginsDir, { recursive: true });

    // 1. Valid mod with subagent-adapter.json
    createFixtureMod(pluginsDir, 'agy-powertools-mods-cursor', {
      adapterManifest: {
        schemaVersion: 1,
        id: 'cursor-cli',
        displayName: 'Cursor CLI',
        runtime: 'node',
        entry: 'adapter.mjs',
        defaultModel: 'cursor-auto',
        capabilities: {
          streaming: true,
          resume: true,
          efforts: ['low', 'medium', 'high'],
          permissions: ['read-only', 'workspace-write']
        }
      },
      adapterCode: 'export {};\n'
    });

    // 2. Path escape rejected
    createFixtureMod(pluginsDir, 'agy-powertools-mods-escape', {
      adapterManifest: {
        schemaVersion: 1,
        id: 'escape-test',
        runtime: 'node',
        entry: '../outside.mjs'
      }
    });

    // 3. Unsupported runtime rejected
    createFixtureMod(pluginsDir, 'agy-powertools-mods-shell', {
      adapterManifest: {
        schemaVersion: 1,
        id: 'shell-test',
        runtime: 'bash',
        entry: 'adapter.mjs'
      },
      adapterCode: 'export {};\n'
    });

    // 4. Reserved adapter ID rejected
    createFixtureMod(pluginsDir, 'agy-powertools-mods-reserved', {
      adapterManifest: {
        schemaVersion: 1,
        id: 'codex',
        runtime: 'node',
        entry: 'adapter.mjs'
      },
      adapterCode: 'export {};\n'
    });

    // 5. Oversized manifest rejected
    createFixtureMod(pluginsDir, 'agy-powertools-mods-huge', {
      adapterManifest: ' '.repeat(SUBAGENT_ADAPTER_MAX_BYTES + 64)
    });

    // 6. Symlink entry rejected (best-effort on platforms allowing file symlinks)
    const outsideFile = join(tmp.dir, 'outside.mjs');
    writeFileSync(outsideFile, 'console.log("pwn");\n', 'utf8');
    const symModDir = createFixtureMod(pluginsDir, 'agy-powertools-mods-symlink', {
      adapterManifest: {
        schemaVersion: 1,
        id: 'symlink-test',
        runtime: 'node',
        entry: 'link.mjs'
      }
    });
    let symlinkCreated = false;
    try {
      symlinkSync(outsideFile, join(symModDir, 'link.mjs'));
      symlinkCreated = true;
    } catch {}

    const discovered = discoverCompanionSubagentAdapters({ pluginsDir, trustedModIds: [] });
    assert.equal(discovered.adapters.length, 1);
    assert.equal(discovered.adapters[0].id, 'cursor-cli');
    assert.equal(discovered.adapters[0].modId, 'agy-powertools-mods-cursor');
    assert.equal(discovered.adapters[0].trusted, false);
    assert.ok(discovered.adapters[0].entryPath.endsWith('adapter.mjs'));

    const reasonsByMod = new Map(discovered.skipped.map(item => [item.id, item.reason]));
    assert.equal(reasonsByMod.get('agy-powertools-mods-escape'), 'entry-path-escape');
    assert.equal(reasonsByMod.get('agy-powertools-mods-shell'), 'unsupported-adapter-runtime');
    assert.equal(reasonsByMod.get('agy-powertools-mods-reserved'), 'invalid-adapter-id');
    assert.equal(reasonsByMod.get('agy-powertools-mods-huge'), 'adapter-manifest-too-large');
    if (symlinkCreated) {
      assert.equal(reasonsByMod.get('agy-powertools-mods-symlink'), 'entry-symlink-rejected');
    }

    // Public listCompanionMods omits raw entryPath
    const listed = listCompanionMods({ pluginsDir });
    const cursorMod = listed.mods.find(m => m.id === 'agy-powertools-mods-cursor');
    assert.ok(cursorMod?.subagentAdapter);
    assert.equal(cursorMod.subagentAdapter.id, 'cursor-cli');
    assert.equal(cursorMod.subagentAdapter.entryPath, undefined);

    // Direct validateSubagentAdapterManifest check for invalid extension
    const extCheck = validateSubagentAdapterManifest({
      schemaVersion: 1,
      id: 'ext-check',
      runtime: 'node',
      entry: 'run.sh'
    }, { realModRoot: symModDir });
    assert.equal(extCheck.ok, false);
    assert.equal(extCheck.reason, 'unsupported-entry-extension');
  } finally {
    tmp.clean();
  }
});

test('trustedCompanionAdapters setting is validated, non-portable, and mod:* target parses cleanly', () => {
  const tmp = makeTempDir('agy-adapter-settings-');
  try {
    const store = createSettingsStore(tmp.dir);
    assert.deepEqual(store.get().trustedCompanionAdapters, []);

    const updated = store.set({
      trustedCompanionAdapters: ['agy-powertools-mods-cursor', 'agy-powertools-mods-cursor'],
      externalWorkerTarget: 'mod:cursor-cli::claude-4-sonnet',
      externalCodexEffort: 'high',
      externalWorkerEffort: 'medium'
    });
    assert.deepEqual(updated.trustedCompanionAdapters, ['agy-powertools-mods-cursor']);
    assert.equal(updated.externalWorkerTarget, 'mod:cursor-cli::claude-4-sonnet');
    // Setting worker effort for a companion target must not overwrite codex effort
    assert.equal(updated.externalCodexEffort, 'high');
    assert.equal(updated.externalWorkerEffort, 'medium');

    // Invalid mod ID rejected
    assert.throws(() => store.set({ trustedCompanionAdapters: ['not-a-valid-mod'] }));
    assert.throws(() => store.set({ externalWorkerTarget: 'mod:codex::default' }));

    // Export excludes trustedCompanionAdapters
    const exported = exportSettingsPayload(updated, { pluginVersion: '2.20.0' });
    assert.equal('trustedCompanionAdapters' in exported.settings, false);

    // Import refuses trustedCompanionAdapters even if injected in JSON payload
    const sanitized = sanitizeImportedSettings({
      format: 'agy-powertools-settings',
      schemaVersion: 1,
      settings: {
        compact: false,
        trustedCompanionAdapters: ['agy-powertools-mods-cursor']
      }
    });
    assert.equal('trustedCompanionAdapters' in sanitized.patch, false);
    assert.ok(sanitized.skippedKeys.includes('trustedCompanionAdapters'));

    // parseExternalTarget
    const defTarget = parseExternalTarget('mod:cursor-cli::default');
    assert.equal(defTarget.kind, 'companion');
    assert.equal(defTarget.adapterId, 'cursor-cli');
    assert.equal(defTarget.isDefault, true);
    assert.equal(defTarget.model, '');
    assert.equal(defTarget.canonical, 'mod:cursor-cli::default');

    const modelTarget = parseExternalTarget('mod:cursor-cli::claude-4-sonnet');
    assert.equal(modelTarget.kind, 'companion');
    assert.equal(modelTarget.model, 'claude-4-sonnet');
    assert.equal(modelTarget.isDefault, false);

    assert.equal(parseExternalTarget('mod:codex::default').kind, 'invalid');
    assert.equal(parseExternalTarget('mod:cursor-cli::-bad').kind, 'invalid');
  } finally {
    tmp.clean();
  }
});

test('bridge env scrubbing and permission clamping prevent privilege escalation', () => {
  const scrubbed = buildCompanionAdapterEnv({
    PATH: '/usr/bin',
    HOME: '/home/dev',
    ANTIGRAVITY_CSRF_TOKEN: 'secret-csrf',
    ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:9999',
    AGY_POWERTOOLS_SECRET: 'secret-pt',
    AGY_SWITCH_TOKEN: 'secret-sw',
    AGY_UPDATE_PLAN: 'secret-upd',
    NODE_OPTIONS: '--require=/tmp/evil.js'
  });
  assert.equal(scrubbed.PATH, '/usr/bin');
  assert.equal(scrubbed.ELECTRON_RUN_AS_NODE, '1');
  assert.equal(scrubbed.NO_COLOR, '1');
  assert.equal(scrubbed.ANTIGRAVITY_CSRF_TOKEN, undefined);
  assert.equal(scrubbed.ANTIGRAVITY_LS_ADDRESS, undefined);
  assert.equal(scrubbed.AGY_POWERTOOLS_SECRET, undefined);
  assert.equal(scrubbed.AGY_SWITCH_TOKEN, undefined);
  assert.equal(scrubbed.AGY_UPDATE_PLAN, undefined);
  assert.equal(scrubbed.NODE_OPTIONS, undefined);

  assert.equal(clampCompanionPermission('full-access', 'workspace-write', ['read-only', 'workspace-write', 'workspace-exec']), 'workspace-write');
  assert.equal(clampCompanionPermission('workspace-exec', 'workspace-exec', ['read-only', 'workspace-write']), 'workspace-write');
  assert.throws(
    () => clampCompanionPermission('read-only', 'read-only', ['workspace-exec', 'full-access']),
    err => err?.code === 'unsupported-permission'
  );
});

test('companion adapter subprocess sees the managed, system, or default network environment', async () => {
  const url = 'http://managed.example:8080';
  const bypass = 'localhost,127.0.0.1,::1';
  const env = { HTTP_PROXY: url, no_proxy: bypass, AGY_POWERTOOLS_PROXY_SPEC: `${url}|${bypass}|auto` };
  const observed = [];
  const stop = new Error('spawn captured');
  const run = (inherit, system = []) => runCompanionAdapterExec({
    adapter: { id: 'cursor-cli', entryPath: 'adapter.mjs' },
    prompt: 'test',
    env,
    proxySettings: { proxyExternalSubagents: inherit },
    readSystemProxies: async () => system,
    spawnFn: (_command, _args, { env: childEnv }) => { observed.push(childEnv); throw stop; }
  });
  await assert.rejects(run(true), /spawn captured/);
  await assert.rejects(run(false, [{ url: 'http://system.example:8080' }]), /spawn captured/);
  await assert.rejects(run(false), /spawn captured/);
  const defaults = { ELECTRON_RUN_AS_NODE: '1', NO_COLOR: '1' };
  assert.deepEqual(observed, [
    { ...defaults, HTTP_PROXY: url, no_proxy: bypass },
    { ...defaults, HTTP_PROXY: 'http://system.example:8080', HTTPS_PROXY: 'http://system.example:8080', NO_PROXY: bypass },
    defaults
  ]);
});

test('real companion adapter end-to-end: zero auto-exec until trusted, probe, ask, worker, resume, abort, MCP', async () => {
  clearCompanionAdapterCaches();
  const tmp = makeTempDir('agy-adapter-e2e-');
  try {
    const dataDir = join(tmp.dir, 'data');
    const pluginsDir = join(tmp.dir, 'plugins');
    const workspaceDir = join(tmp.dir, 'workspace');
    const sentinelFile = join(tmp.dir, 'invoked.log');
    mkdirSync(dataDir, { recursive: true });
    mkdirSync(pluginsDir, { recursive: true });
    mkdirSync(workspaceDir, { recursive: true });

    createFixtureMod(pluginsDir, 'agy-powertools-mods-cursor', {
      adapterManifest: {
        schemaVersion: 1,
        id: 'cursor-cli',
        displayName: 'Cursor CLI',
        runtime: 'node',
        entry: 'adapter.mjs',
        defaultModel: 'cursor-auto',
        capabilities: {
          streaming: true,
          resume: true,
          efforts: ['low', 'medium', 'high'],
          permissions: ['read-only', 'workspace-write', 'workspace-exec']
        }
      },
      adapterCode: FIXTURE_ADAPTER_CODE
    });

    const settingsStore = createSettingsStore(dataDir);
    settingsStore.set({
      enabled: true,
      externalSubagents: true,
      externalPermission: 'workspace-write',
      externalWorkerTarget: 'mod:cursor-cli::default',
      externalAllowModelOverride: true,
      trustedCompanionAdapters: []
    });

    const testEnv = {
      ...process.env,
      FIXTURE_SENTINEL: sentinelFile,
      ANTIGRAVITY_CSRF_TOKEN: 'must-not-leak',
      AGY_POWERTOOLS_SECRET: 'must-not-leak',
      NODE_OPTIONS: '--max-old-space-size=4096'
    };

    const service = createExternalAgentService({
      dataDir,
      pluginsDir,
      env: testEnv,
      listCodexModelsFn: async () => ({ available: false, models: [] }),
      listClaudeModelsFn: async () => ({ available: false, models: [] })
    });

    // 1. Untrusted adapter MUST NEVER be probed or executed
    const untrustedList = await service.listWorkers({ includeCompanionCatalog: true });
    assert.equal(untrustedList.ok, true);
    assert.equal(untrustedList.companions.length, 1);
    assert.equal(untrustedList.companions[0].id, 'cursor-cli');
    assert.equal(untrustedList.companions[0].trusted, false);
    assert.equal(untrustedList.companions[0].probed, false);
    assert.equal(untrustedList.companions[0].available, false);
    assert.equal(existsSync(sentinelFile), false, 'Untrusted adapter must never be spawned during discovery');

    const untrustedAsk = await service.ask({ target: 'mod:cursor-cli::default', prompt: 'hello' });
    assert.equal(untrustedAsk.ok, false);
    assert.equal(untrustedAsk.code, 'companion-adapter-untrusted');
    assert.equal(existsSync(sentinelFile), false);

    const untrustedRun = await service.runWorker({
      target: 'mod:cursor-cli::default',
      prompt: 'check repo',
      cwd: workspaceDir
    });
    assert.equal(untrustedRun.ok, false);
    assert.equal(untrustedRun.code, 'companion-adapter-untrusted');
    assert.equal(existsSync(sentinelFile), false);

    // 2. Trust the companion mod explicitly -> probe succeeds
    settingsStore.set({ trustedCompanionAdapters: ['agy-powertools-mods-cursor'] });
    const trustedList = await service.listWorkers({ includeCompanionCatalog: true });
    assert.equal(trustedList.companions[0].trusted, true);
    assert.equal(trustedList.companions[0].probed, true);
    assert.equal(trustedList.companions[0].available, true);
    assert.equal(trustedList.companions[0].version, '2.4.1');
    assert.equal(trustedList.companions[0].defaultModel, 'cursor-auto');
    assert.equal(trustedList.companions[0].models.length, 2);
    assert.equal(trustedList.configured.backend, 'companion');
    assert.equal(trustedList.configured.providerName, 'Cursor CLI');

    // 3. Single-turn ask() runs read-only and scrubs internal env
    const askRes = await service.ask({
      target: 'mod:cursor-cli::claude-4-sonnet',
      prompt: 'explain this',
      reasoningEffort: 'high'
    });
    assert.equal(askRes.ok, true);
    assert.equal(askRes.backend, 'companion');
    assert.equal(askRes.adapterId, 'cursor-cli');
    assert.equal(askRes.providerName, 'Cursor CLI');
    const askEcho = JSON.parse(askRes.text);
    assert.equal(askEcho.permission, 'read-only');
    assert.equal(askEcho.model, 'claude-4-sonnet');
    assert.equal(askEcho.effort, 'high');
    assert.equal(askEcho.leaked, false);

    // 4. Worker run clamps full-access to workspace-write, tracks touchedFiles & sessionId
    const progressEvents = [];
    const runRes = await service.runWorker({
      target: 'mod:cursor-cli::cursor-auto',
      prompt: 'implement feature',
      role: 'Cursor Engineer',
      cwd: workspaceDir,
      permission: 'full-access',
      reasoningEffort: 'medium',
      onProgress: evt => progressEvents.push(evt)
    });
    assert.equal(runRes.ok, true);
    assert.equal(runRes.backend, 'companion');
    assert.equal(runRes.adapterId, 'cursor-cli');
    assert.equal(runRes.adapterSessionId, 'cur_sess_001');
    assert.equal(runRes.effectivePermission, 'workspace-write');
    assert.equal(runRes.permissionClamped, true);
    assert.equal(runRes.totalAdded, 5);
    assert.equal(runRes.totalRemoved, 1);
    assert.equal(runRes.touchedFiles[0]?.path, 'src/demo.js');
    assert.equal(runRes.resumeCommand, 'cursor-agent --resume cur_sess_001');
    assert.ok(progressEvents.length >= 2);
    const runEcho = JSON.parse(runRes.text);
    assert.equal(runEcho.permission, 'workspace-write');
    assert.equal(runEcho.resumedFrom, '');

    // 5. Continue worker uses the saved adapterSessionId and records the adapter's effective permission.
    settingsStore.set({ externalPermission: 'full-access' });
    const resumeRes = await service.continueWorker({
      sessionId: runRes.sessionId,
      prompt: 'follow up',
      cwd: workspaceDir,
      permission: 'full-access'
    });
    assert.equal(resumeRes.ok, true);
    assert.equal(resumeRes.permissionClamped, true);
    assert.equal(resumeRes.effectivePermission, 'workspace-exec');
    const resumeEcho = JSON.parse(resumeRes.text);
    assert.equal(resumeEcho.resumedFrom, 'cur_sess_001');
    assert.equal(resumeEcho.permission, 'workspace-exec');

    const detail = service.getSessionDetail({ sessionId: runRes.sessionId });
    assert.equal(detail.ok, true);
    assert.equal(detail.session.backend, 'companion');
    assert.equal(detail.session.permission, 'workspace-exec');
    assert.equal(detail.session.turns.length, 2);
    settingsStore.set({ externalPermission: 'workspace-write' });

    // 6. Abort running companion worker cleanly
    const ac = new AbortController();
    const holdPromise = service.runWorker({
      target: 'mod:cursor-cli::default',
      prompt: '__HOLD__',
      cwd: workspaceDir,
      signal: ac.signal,
      onProgress: evt => {
        if (evt.phase === 'thinking') ac.abort();
      }
    });
    const holdRes = await holdPromise;
    assert.equal(holdRes.ok, false);
    assert.equal(holdRes.status, 'aborted');

    // 7. MCP server integration with mod: target
    const messages = [];
    const mcp = createExternalAgentMcpServer({
      service,
      dataDir,
      writeMessage: msg => messages.push(msg)
    });
    await mcp.dispatchMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'external_list_workers', arguments: { includeCompanionCatalog: true } }
    });
    const listReply = JSON.parse(messages.at(-1).result.content[0].text);
    assert.equal(listReply.companions.length, 1);
    assert.equal(listReply.companions[0].available, true);

    await mcp.dispatchMessage({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'external_worker_run',
        arguments: {
          target: 'mod:cursor-cli::cursor-auto',
          prompt: 'mcp task',
          cwd: workspaceDir,
          waitMs: 10000
        }
      }
    });
    const mcpRunReply = JSON.parse(messages.at(-1).result.content[0].text);
    assert.equal(mcpRunReply.ok, true);
    assert.equal(mcpRunReply.backend, 'companion');

    // 8. Revoking trust immediately blocks resume
    settingsStore.set({ trustedCompanionAdapters: [] });
    const blockedResume = await service.continueWorker({
      sessionId: runRes.sessionId,
      prompt: 'should be blocked',
      cwd: workspaceDir
    });
    assert.equal(blockedResume.ok, false);
    assert.equal(blockedResume.code, 'companion-adapter-untrusted');

    // Verify probe cache behaves cleanly on explicit probe call
    clearCompanionAdapterCaches();
    const adapters = discoverCompanionSubagentAdapters({ pluginsDir, trustedModIds: ['agy-powertools-mods-cursor'] }).adapters;
    const directProbe = await probeCompanionAdapter(adapters[0], { env: testEnv, force: true });
    assert.equal(directProbe.available, true);
  } finally {
    clearCompanionAdapterCaches();
    tmp.clean();
  }
});

test('UI renders companion adapter trust toggle, picker rail, and 13-language locales cleanly', async () => {
  const componentStates = new Map();
  let activeComponent = 'default';
  let hookIdx = 0;
  const effectRecords = new Map();
  const pendingEffects = [];
  const React = {
    Component: class Component {
      constructor(props) { this.props = props; this.state = {}; }
    },
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    Fragment: 'fragment',
    useId: () => 'tip-adapter',
    useRef: initial => {
      if (!componentStates.has(activeComponent)) componentStates.set(activeComponent, []);
      return componentStates.get(activeComponent)[hookIdx++] ??= { current: initial };
    },
    useState: init => {
      if (!componentStates.has(activeComponent)) componentStates.set(activeComponent, []);
      const states = componentStates.get(activeComponent);
      const i = hookIdx++;
      if (!(i in states)) states[i] = typeof init === 'function' ? init() : init;
      return [states[i], val => { states[i] = typeof val === 'function' ? val(states[i]) : val; }];
    },
    useEffect: (fn, deps) => {
      const key = `${activeComponent}:${hookIdx++}`;
      const prev = effectRecords.get(key);
      const changed = !prev || !Array.isArray(deps) || !Array.isArray(prev.deps)
        || deps.length !== prev.deps.length
        || deps.some((d, i) => !Object.is(d, prev.deps[i]));
      if (changed) {
        effectRecords.set(key, { deps: Array.isArray(deps) ? [...deps] : null, cleanup: prev?.cleanup });
        pendingEffects.push({ key, fn });
      }
    },
    useSyncExternalStore: (_, getSnap) => getSnap()
  };

  const dashboardCode = readFileSync(new URL('../lib/dashboard.mjs', import.meta.url), 'utf8').replaceAll('export function', 'function');
  const helperCode = readFileSync(new URL('../lib/account-helpers.mjs', import.meta.url), 'utf8').replaceAll('export function', 'function');
  const i18nCode = readFileSync(new URL('../lib/native-i18n.js', import.meta.url), 'utf8');
  const panelsCode = readFileSync(new URL('../lib/native-panels.js', import.meta.url), 'utf8');

  const changeCalls = [];
  const listWorkersCalls = [];
  const currentOpts = {
    enabled: true,
    language: 'zh-CN',
    externalSubagents: true,
    externalWorkerTarget: '',
    externalPermission: 'read-only',
    trustedCompanionAdapters: []
  };

  const mockCompanionMod = {
    id: 'agy-powertools-mods-cursor',
    name: 'Cursor CLI Bridge',
    author: 'dev',
    repoUrl: 'https://github.com/dev/agy-powertools-mods-cursor',
    source: 'local',
    installed: true,
    installedVersion: '1.0.0',
    summary: { 'zh-CN': 'Cursor CLI 适配器', en: 'Cursor CLI adapter' },
    subagentAdapter: {
      schemaVersion: 1,
      id: 'cursor-cli',
      displayName: 'Cursor CLI',
      runtime: 'node',
      entry: 'adapter.mjs',
      defaultModel: 'cursor-auto',
      capabilities: { streaming: true, resume: true, images: false, efforts: ['low', 'high'], permissions: ['read-only', 'workspace-write'] }
    }
  };

  const context = vm.createContext({
    React,
    Intl,
    URL,
    NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class { observe() {} disconnect() {} },
    __agyToZhTw: toZhTw,
    __agyLocalePack: getLocalePack('zh-CN'),
    window: { addEventListener() {}, removeEventListener() {} },
    location: { pathname: '/' },
    document: {
      nodeType: 9,
      createTreeWalker: () => ({ nextNode: () => null }),
      createElement: () => ({ dataset: {}, remove() {} }),
      head: { append() {} },
      querySelector: () => null,
      querySelectorAll: () => []
    },
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
    UP: 'row',
    TP: 'card',
    VP: 'section',
    Uy: 'button',
    XP: 'switch',
    k0: 'disclosure',
    dq: props => ({ type: 'icon', props, children: [] }),
    Sy: 'tooltip',
    navigator: { clipboard: { writeText: async () => {} } },
    HC: 'popover',
    IC: 'popover-trigger',
    JC: 'popover-content',
    kT: 'select',
    lT: 'select-trigger',
    mT: 'select-menu',
    nT: 'select-item'
  });

  vm.runInContext(`(() => {
    ${dashboardCode}
    ${helperCode}
    globalThis.__agyDashboard = { modelIdentity, timestampToMs, resolveWeeklyQuotaWindow, dateRange, summarizeRequests, subscriptionIdentity, distributionModels, summarizeDevices, distributionDevices, projectIdentity, summarizeProjects, distributionProjects };
    globalThis.__agyAccounts = { resolveCurrentAccount, quotaGroupMeta, resolveModelQuotaGroup, accountBucketStatus, summarizeAccountQuota, formatRelativeTime, formatResetCountdown, formatCompactCountdown, accountInitials, selectAutoSwitchCandidate, weeklyPaceSummary };
    globalThis.__agyQuota = { weeklyPaceSummary };
  })();`, context);
  vm.runInContext(i18nCode, context);
  vm.runInContext(panelsCode, context);

  const env = {
    version: '2.25.0',
    platform: 'win32',
    t: v => v,
    defaults: currentOpts,
    options: () => currentOpts,
    settingsError: () => '',
    state: () => ({ contextWindow: { maxTokens: 200000 } }),
    accounts: () => null,
    account: () => null,
    dashboard: () => null,
    proxyStatus: () => null,
    capabilities: () => ({}),
    estimates: () => [],
    subscribe: () => () => {},
    revision: () => 0,
    request: () => Promise.resolve({ ok: true }),
    change: patch => {
      changeCalls.push(patch);
      Object.assign(currentOpts, patch);
      return Promise.resolve();
    },
    betaProviders: () => [],
    betaProvidersList: () => Promise.resolve({ ok: true, providers: [] }),
    listCompanionMods: async () => ({ ok: true, mods: [mockCompanionMod] }),
    externalWorkers: () => ({
      codex: { available: false, models: [] },
      claude: { available: false, probed: false, models: [] },
      companions: currentOpts.trustedCompanionAdapters.includes('agy-powertools-mods-cursor')
        ? [{
            id: 'cursor-cli',
            modId: 'agy-powertools-mods-cursor',
            displayName: 'Cursor CLI',
            version: '2.4.1',
            defaultModel: 'cursor-auto',
            trusted: true,
            probed: true,
            available: true,
            capabilities: { efforts: ['low', 'high'], permissions: ['read-only', 'workspace-write'] },
            models: [{ model: 'cursor-auto', displayName: 'Cursor Auto', supportedReasoningLevels: [{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'high', description: '' }] }]
          }]
        : []
    }),
    listExternalWorkers: async opts => {
      listWorkersCalls.push(opts || {});
      return {
        ok: true,
        codex: { available: false, models: [] },
        claude: { available: false, probed: false, models: [] },
        companions: env.externalWorkers().companions
      };
    }
  };

  const panels = context.__agyPanels(env);

  function renderTree(node, path = 'root') {
    if (node == null || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map((c, idx) => renderTree(c, `${path}[${idx}]`));
    if (typeof node.type === 'function') {
      const prevComp = activeComponent;
      const prevIdx = hookIdx;
      activeComponent = `${path}:${node.type.name || 'fn'}:${node.props?.key ?? ''}`;
      hookIdx = 0;
      const out = node.type(node.props);
      activeComponent = prevComp;
      hookIdx = prevIdx;
      return renderTree(out, `${path}>${node.type.name || 'fn'}`);
    }
    return {
      ...node,
      props: node.props ? Object.fromEntries(Object.entries(node.props).map(([k, v]) => [k, (v && typeof v === 'object' && ('type' in v || Array.isArray(v))) ? renderTree(v, `${path}.${k}`) : v])) : {},
      children: (node.children || []).map((c, idx) => renderTree(c, `${path}.${idx}`))
    };
  }

  async function flushEffects() {
    const items = pendingEffects.splice(0, pendingEffects.length);
    for (const { fn } of items) {
      fn();
    }
    await new Promise(r => setImmediate(r));
  }

  function findByTestId(node, id) {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const child of node) {
        const hit = findByTestId(child, id);
        if (hit) return hit;
      }
      return null;
    }
    if (node.props?.['data-testid'] === id) return node;
    if (node.props) {
      for (const v of Object.values(node.props)) {
        if (v && typeof v === 'object') {
          const hit = findByTestId(v, id);
          if (hit) return hit;
        }
      }
    }
    return findByTestId(node.children || [], id);
  }

  function collectText(node) {
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (!node || typeof node !== 'object') return '';
    if (Array.isArray(node)) return node.map(collectText).join('');
    return (node.children || []).map(collectText).join('');
  }

  // Render settings page and open Advanced tab
  let tree = renderTree(React.createElement(panels.Settings, {}));
  await flushEffects();
  findByTestId(tree, 'agy-settings-cat-beta').props.onClick();
  tree = renderTree(React.createElement(panels.Settings, {}));
  await flushEffects();
  tree = renderTree(React.createElement(panels.Settings, {}));

  const badge = findByTestId(tree, 'agy-mod-adapter-badge-agy-powertools-mods-cursor');
  assert.ok(badge, 'Adapter badge should appear on installed companion mod card');
  assert.equal(collectText(badge), '子智能体适配器');

  // Open mod popover and toggle trust ON
  const actionBtn = findByTestId(tree, 'agy-mod-action-agy-powertools-mods-cursor');
  actionBtn.props.onClick({ stopPropagation() {} });
  tree = renderTree(React.createElement(panels.Settings, {}));
  const trustSwitch = findByTestId(tree, 'agy-mod-adapter-trust-agy-powertools-mods-cursor');
  assert.ok(trustSwitch, 'Trust switch should render inside companion mod popover');
  assert.equal(trustSwitch.props.checked, false);

  trustSwitch.props.onCheckedChange(true);
  assert.deepEqual(Array.from(currentOpts.trustedCompanionAdapters), ['agy-powertools-mods-cursor']);

  // Re-render: badge turns trusted and UnifiedModelPicker shows companion rail + model option
  tree = renderTree(React.createElement(panels.Settings, {}));
  await flushEffects();
  tree = renderTree(React.createElement(panels.Settings, {}));
  assert.equal(collectText(findByTestId(tree, 'agy-mod-adapter-badge-agy-powertools-mods-cursor')), '子智能体已启用');
  assert.ok(findByTestId(tree, 'agy-ext-picker-rail-mod:cursor-cli'), 'Trusted companion rail should render in model picker');
  assert.ok(findByTestId(tree, 'agy-setting-externalWorkerTarget-option-mod:cursor-cli::default'));
  assert.ok(findByTestId(tree, 'agy-setting-externalWorkerTarget-option-mod:cursor-cli::cursor-auto'));

  // Select companion model then revoke trust -> clears externalWorkerTarget cleanly
  findByTestId(tree, 'agy-setting-externalWorkerTarget-option-mod:cursor-cli::cursor-auto').props.onClick();
  assert.equal(currentOpts.externalWorkerTarget, 'mod:cursor-cli::cursor-auto');
  tree = renderTree(React.createElement(panels.Settings, {}));
  findByTestId(tree, 'agy-mod-adapter-trust-agy-powertools-mods-cursor').props.onCheckedChange(false);
  assert.deepEqual(Array.from(currentOpts.trustedCompanionAdapters), []);
  assert.equal(currentOpts.externalWorkerTarget, '');
  panels.dispose?.();

  // Verify 13-language localization parity for all new adapter keys & zero forbidden dots
  const newKeys = [
    'Companion mod',
    'Subagent adapter',
    'Subagent enabled',
    'Enable as subagent backend',
    'When enabled, Powertools runs this adapter locally as a Node subprocess. Only trust plugins whose source you have reviewed.',
    'Adapter default',
    'Checking companion adapter…',
    'Companion adapter unavailable',
    'Confirm the companion tool is installed and signed in locally, then click refresh to retry.',
    'The selected companion adapter is not trusted yet. Enable it under Plugins for Powertools first.'
  ];
  for (const lang of SUPPORTED_LANGUAGES.filter(l => !['zh-CN', 'zh-TW', 'en'].includes(l))) {
    const pack = getLocalePack(lang);
    assert.ok(pack, `Missing locale pack for ${lang}`);
    for (const key of newKeys) {
      const val = pack.uiEntries[key];
      assert.equal(typeof val, 'string', `Missing "${key}" in ${lang}`);
      assert.ok(val.trim().length > 0, `Empty "${key}" in ${lang}`);
      assert.equal(FORBIDDEN_DOT_RE.test(val), false, `Forbidden dot in ${lang} for "${key}": ${val}`);
    }
  }
});

test('Subagent Adapter v1.1 manifest parses optional steering and cleanup capabilities with false defaults', () => {
  const { dir, clean } = makeTempDir('agy-adapter-caps-');
  const root = realpathSync(dir);
  try {
    writeFileSync(join(root, 'adapter.mjs'), 'export {};\n', 'utf8');
    const v1 = validateSubagentAdapterManifest({
      schemaVersion: 1,
      id: 'v1-basic',
      entry: 'adapter.mjs'
    }, { realModRoot: root });
    assert.equal(v1.ok, true);
    assert.equal(v1.adapter.capabilities.steering, false);
    assert.equal(v1.adapter.capabilities.cleanup, false);

    const v11 = validateSubagentAdapterManifest({
      schemaVersion: 1,
      id: 'v11-full',
      entry: 'adapter.mjs',
      capabilities: {
        streaming: true,
        resume: true,
        steering: true,
        cleanup: true,
        permissions: ['read-only', 'workspace-exec']
      }
    }, { realModRoot: root });
    assert.equal(v11.ok, true);
    assert.equal(v11.adapter.capabilities.steering, true);
    assert.equal(v11.adapter.capabilities.cleanup, true);
  } finally {
    clean();
  }
});

test('Subagent Adapter v1.1 bridges live steer messages and question/question_reply over open stdio', async () => {
  const { dir, clean } = makeTempDir('agy-adapter-steer-');
  const workspace = join(dir, 'ws');
  const dataDir = join(dir, 'data');
  mkdirSync(workspace, { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  try {
    const adapterPath = join(dir, 'steer-adapter.mjs');
    writeFileSync(adapterPath, `
import readline from 'node:readline';
const emit = obj => process.stdout.write(JSON.stringify(obj) + '\\n');
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let initReq = null;
let steered = [];
let answer = '';
let dupCode = '';
rl.on('line', line => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (!initReq) {
    initReq = msg;
    emit({ type: 'init', sessionId: 'ext_adapt_1', model: msg.model || 'demo-1' });
    emit({ type: 'question', requestId: 'rq_1', question: 'Use strict mode?', options: ['Yes', 'No'], waitMs: 5000 });
    emit({ type: 'question', requestId: 'rq_dup', question: 'Duplicate question?', options: ['A'], waitMs: 5000 });
    return;
  }
  if (msg.type === 'question_reply') {
    if (msg.requestId === 'rq_dup') {
      dupCode = msg.code || '';
      return;
    }
    answer = msg.answer || '';
    emit({ type: 'phase', phase: 'thinking' });
    return;
  }
  if (msg.type === 'steer') {
    steered.push(msg.message);
    emit({ type: 'done', sessionId: 'ext_adapt_1', model: 'demo-1', text: 'answer=' + answer + ';dup=' + dupCode + ';steer=' + steered.join('|') });
    rl.close();
    process.exit(0);
  }
});
`, 'utf8');

    const adapter = {
      id: 'steer-demo',
      modId: 'agy-powertools-mods-steer-demo',
      displayName: 'Steer Demo',
      entryPath: adapterPath,
      defaultModel: 'demo-1',
      capabilities: {
        streaming: true,
        resume: true,
        images: false,
        steering: true,
        cleanup: true,
        efforts: [],
        permissions: ['read-only']
      }
    };

    const workerSessionId = 'mod_steer_test_01';
    const workerRunId = 'run_steer_test_01';
    const seenQuestions = [];

    const result = await runCompanionAdapterExec({
      adapter,
      prompt: 'Run interactive check',
      cwd: workspace,
      permission: 'read-only',
      permissionCeiling: 'read-only',
      commsDataDir: dataDir,
      workerSessionId,
      workerRunId,
      steeringPollMs: 25,
      timeoutMs: 10_000,
      onQuestion: q => {
        seenQuestions.push(q);
        // Delay the answer slightly so a duplicate question emitted immediately after rq_1
        // always arrives while waitingQuestion is still active across pipe chunk boundaries.
        setTimeout(() => {
          const replyRes = enqueueSteeringMessage({
            dataDir,
            sessionId: workerSessionId,
            runId: workerRunId,
            sender: 'parent',
            body: 'Yes',
            replyTo: q.id
          });
          assert.equal(replyRes.ok, true);
          setTimeout(() => {
            enqueueSteeringMessage({
              dataDir,
              sessionId: workerSessionId,
              runId: workerRunId,
              sender: 'user',
              body: 'keep it concise'
            });
          }, 60);
        }, 50);
      }
    });

    assert.equal(seenQuestions.length, 1);
    assert.equal(seenQuestions[0].question, 'Use strict mode?');
    assert.deepEqual(seenQuestions[0].options, ['Yes', 'No']);
    assert.equal(result.text, 'answer=Yes;dup=question-already-pending;steer=keep it concise');
    assert.equal(result.adapterSessionId, 'ext_adapt_1');
    const steerStep = (result.steps || []).find(step => step.steering);
    assert.ok(steerStep, 'companion steering message must be recorded as a timeline step');
    assert.equal(steerStep.steering.sender, 'user');
    assert.equal(steerStep.steering.body, 'keep it concise');

    const commsAfter = getWorkerCommsState({ dataDir, sessionId: workerSessionId, runId: workerRunId });
    assert.equal(commsAfter.pendingQuestion, null);
  } finally {
    clean();
  }
});

test('deleteCompanionAdapterSessions invokes optional delete action and skips non-cleanup adapters', async () => {
  const { dir, clean } = makeTempDir('agy-adapter-cleanup-');
  try {
    const adapterPath = join(dir, 'cleanup-adapter.mjs');
    writeFileSync(adapterPath, `
let raw = '';
for await (const chunk of process.stdin) raw += chunk;
const req = JSON.parse(raw || '{}');
if (req.action === 'delete') {
  const deleted = (req.sessionIds || []).filter(id => id.startsWith('ok_'));
  const notFound = (req.sessionIds || []).filter(id => !id.startsWith('ok_'));
  process.stdout.write(JSON.stringify({ ok: true, deleted, notFound, failed: [] }) + '\\n');
}
`, 'utf8');

    const noCleanup = await deleteCompanionAdapterSessions({
      id: 'no-clean',
      entryPath: adapterPath,
      capabilities: { cleanup: false }
    }, { sessionIds: ['ok_1'] });
    assert.equal(noCleanup.ok, true);
    assert.equal(noCleanup.skipped, true);

    const res = await deleteCompanionAdapterSessions({
      id: 'clean-demo',
      modId: 'agy-powertools-mods-clean-demo',
      entryPath: adapterPath,
      capabilities: { cleanup: true }
    }, { sessionIds: ['ok_1', 'missing_2', 'ok_1', '../bad'] });
    assert.equal(res.ok, true);
    assert.deepEqual(res.deleted, ['ok_1']);
    assert.deepEqual(res.notFound, ['missing_2']);
    assert.deepEqual(res.failed, []);
  } finally {
    clean();
  }
});

test('external-agent service supports steering for steering-capable companions and returns companionCleanupTargets on delete/clear', async () => {
  const { dir, clean } = makeTempDir('agy-adapter-service-v11-');
  const dataDir = join(dir, 'data');
  const pluginsDir = join(dir, 'plugins');
  const workspace = join(dir, 'ws');
  const modDir = join(pluginsDir, 'agy-powertools-mods-rpc-demo');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(modDir, { recursive: true });
  mkdirSync(workspace, { recursive: true });

  try {
    writeFileSync(join(modDir, 'plugin.json'), JSON.stringify({
      name: 'agy-powertools-mods-rpc-demo',
      displayName: 'RPC Demo',
      version: '1.0.0'
    }), 'utf8');
    const adapterPath = join(modDir, 'adapter.mjs');
    writeFileSync(adapterPath, `
import readline from 'node:readline';
const action = process.argv[2] || '';
const emit = obj => process.stdout.write(JSON.stringify(obj) + '\\n');
if (action === 'probe') {
  for await (const _ of process.stdin) {}
  emit({ available: true, version: '1.0.0', defaultModel: 'rpc-1', models: [{ model: 'rpc-1' }] });
  process.exit(0);
}
if (action === 'delete') {
  let raw = '';
  for await (const c of process.stdin) raw += c;
  const req = JSON.parse(raw || '{}');
  emit({ ok: true, deleted: req.sessionIds || [], notFound: [], failed: [] });
  process.exit(0);
}
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let started = false;
rl.on('line', line => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (!started) {
    started = true;
    emit({ type: 'init', sessionId: 'rpc_thread_42', model: 'rpc-1' });
    emit({ type: 'thinking', text: 'step ' });
    emit({ type: 'thinking', text: 'one' });
    return;
  }
  if (msg.type === 'steer') {
    emit({ type: 'done', sessionId: 'rpc_thread_42', model: 'rpc-1', text: 'got:' + msg.message });
    rl.close();
    process.exit(0);
  }
});
`, 'utf8');
    writeFileSync(join(modDir, SUBAGENT_ADAPTER_FILENAME), JSON.stringify({
      schemaVersion: 1,
      id: 'rpc-demo',
      displayName: 'RPC Demo',
      runtime: 'node',
      entry: 'adapter.mjs',
      defaultModel: 'rpc-1',
      capabilities: {
        streaming: true,
        resume: true,
        steering: true,
        cleanup: true,
        permissions: ['read-only']
      }
    }), 'utf8');

    writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({
      enabled: true,
      externalSubagents: true,
      externalWorkerTarget: 'mod:rpc-demo::rpc-1',
      externalPermission: 'read-only',
      trustedCompanionAdapters: ['agy-powertools-mods-rpc-demo']
    }), 'utf8');

    clearCompanionAdapterCaches();
    const service = createExternalAgentService({ dataDir, pluginsDir });

    const listed = await service.listWorkers({ includeCompanionCatalog: true, forceCompanionCatalog: true });
    const listedAdapter = (listed.companions || []).find(c => c.id === 'rpc-demo');
    assert.ok(listedAdapter);
    assert.equal(listedAdapter.capabilities.steering, true);
    assert.equal(listedAdapter.capabilities.cleanup, true);

    let steeredOnce = false;
    const runPromise = service.runWorker({
      prompt: 'Wait for steer',
      cwd: workspace,
      permission: 'read-only',
      parentConversationId: 'conv_rpc_1',
      onProgress: evt => {
        if (!steeredOnce && evt?.sessionId) {
          const st = service.steerWorker({
            sessionId: evt.sessionId,
            message: 'finish now',
            ownerConversationId: 'conv_rpc_1'
          });
          if (st.ok) steeredOnce = true;
        }
      }
    });

    const runRes = await runPromise;
    assert.equal(steeredOnce, true);
    assert.equal(runRes.status, 'completed');
    assert.equal(runRes.text, 'got:finish now');
    assert.equal(runRes.adapterSessionId, 'rpc_thread_42');
    assert.equal(runRes.supportsSteering, true);

    const delRes = service.deleteSession({ sessionId: runRes.sessionId });
    assert.equal(delRes.ok, true);
    assert.equal(delRes.deleted, true);
    assert.deepEqual(delRes.companionCleanupTargets, [{
      adapterId: 'rpc-demo',
      adapterModId: 'agy-powertools-mods-rpc-demo',
      adapterSessionId: 'rpc_thread_42'
    }]);

    const mismatchRes = await service.cleanupCompanionSessions([{
      adapterId: 'rpc-demo',
      adapterModId: 'agy-powertools-mods-other-plugin',
      adapterSessionId: 'rpc_thread_42'
    }]);
    assert.equal(mismatchRes.ok, true);
    assert.equal(mismatchRes.results.length, 0);

    const cleanupRes = await service.cleanupCompanionSessions(delRes.companionCleanupTargets);
    assert.equal(cleanupRes.ok, true);
    assert.equal(cleanupRes.results.length, 1);
    assert.deepEqual(cleanupRes.results[0].deleted, ['rpc_thread_42']);
  } finally {
    clearCompanionAdapterCaches();
    clean();
  }
});

test('companion adapter bridge separates single-step lastUsage context from cumulative usage and preserves backward compatibility', async () => {
  const tmp = makeTempDir('agy-adapter-usage-');
  try {
    const pluginsDir = join(tmp.dir, 'plugins');
    const workspaceDir = join(tmp.dir, 'workspace');
    mkdirSync(pluginsDir, { recursive: true });
    mkdirSync(workspaceDir, { recursive: true });

    const usageAdapterCode = `
const emit = obj => process.stdout.write(JSON.stringify(obj) + '\\n');
let raw = '';
for await (const chunk of process.stdin) raw += chunk;
const req = JSON.parse(raw || '{}');
if (req.action !== 'run') process.exit(0);

emit({ type: 'init', sessionId: 'usage_sess_1', model: req.model || 'test-model', contextWindow: 200000 });

if (req.prompt === 'multi-step') {
  emit({
    type: 'usage',
    inputTokens: 12000,
    outputTokens: 2000,
    cachedInputTokens: 6000,
    totalTokens: 14000,
    lastUsage: { inputTokens: 12000, outputTokens: 2000, cachedInputTokens: 6000 }
  });
  emit({
    type: 'usage',
    usage: { inputTokens: 45000, outputTokens: 8000, cachedInputTokens: 30000, totalTokens: 53000 },
    lastUsage: { inputTokens: 18000, outputTokens: 3500, cachedInputTokens: 14400, totalTokens: 1000 }
  });
  // Zero/empty usage events must not clobber cumulative usage or lastUsage
  emit({
    type: 'usage',
    inputTokens: 0,
    outputTokens: 0,
    cachedInputTokens: 0,
    totalTokens: 0,
    lastUsage: { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, totalTokens: 0 }
  });
  emit({
    type: 'done',
    text: 'multi-step complete',
    usage: { inputTokens: 0, outputTokens: 0 },
    lastUsage: {}
  });
} else if (req.prompt === 'context-alias') {
  emit({
    type: 'usage',
    inputTokens: 80000,
    outputTokens: 10000,
    cachedInputTokens: 50000,
    lastUsage: [],
    contextUsage: { inputTokens: 25000, outputTokens: 5000, cachedInputTokens: 20000 }
  });
  emit({
    type: 'done',
    text: 'alias complete',
    usage: { inputTokens: 90000, outputTokens: 12000, cachedInputTokens: 60000, totalTokens: 50000 },
    contextUsage: { inputTokens: 30000, outputTokens: 4000, cachedInputTokens: 35000 }
  });
} else if (req.prompt === 'legacy') {
  emit({ type: 'usage', inputTokens: 1000, outputTokens: 400, cachedInputTokens: 250, totalTokens: 1400 });
  emit({ type: 'done', text: 'legacy complete' });
} else if (req.prompt === 'total-only') {
  emit({ type: 'usage', inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, totalTokens: 3200 });
  emit({ type: 'done', text: 'total-only complete' });
}
`;

    createFixtureMod(pluginsDir, 'agy-powertools-mods-usage', {
      adapterManifest: {
        schemaVersion: 1,
        id: 'usage-test',
        displayName: 'Usage Test Adapter',
        runtime: 'node',
        entry: 'adapter.mjs',
        defaultModel: 'test-model',
        capabilities: {
          streaming: true,
          resume: true,
          permissions: ['read-only']
        }
      },
      adapterCode: usageAdapterCode
    });

    const adapter = discoverCompanionSubagentAdapters({
      pluginsDir,
      trustedModIds: ['agy-powertools-mods-usage']
    }).adapters[0];
    assert.ok(adapter);

    // 1. Multi-step lastUsage vs cumulative usage, excluding outputTokens, and ignoring zero events
    const multiSnapshots = [];
    const multiRes = await runCompanionAdapterExec({
      adapter,
      prompt: 'multi-step',
      cwd: workspaceDir,
      permission: 'read-only',
      permissionCeiling: 'read-only',
      onProgress: snap => multiSnapshots.push(snap)
    });
    assert.deepEqual(multiRes.usage, {
      inputTokens: 45000,
      outputTokens: 8000,
      cachedInputTokens: 30000,
      totalTokens: 53000
    });
    assert.deepEqual(multiRes.lastUsage, {
      inputTokens: 18000,
      outputTokens: 3500,
      cachedInputTokens: 14400,
      totalTokens: 21500
    });
    assert.equal(multiRes.contextWindow.usedTokens, 18000);
    assert.equal(multiRes.contextWindow.cachedTokens, 14400);
    assert.equal(multiRes.contextWindow.usedPercent, 9);
    assert.equal(multiRes.contextWindow.usageSource, 'reported');
    assert.equal(multiSnapshots[0].eventType, 'init');
    assert.equal(multiSnapshots[0].contextWindow.usedTokens, 0);
    assert.equal(multiSnapshots[0].contextWindow.usageSource, 'estimate');

    // 2. contextUsage alias fallback + done updates + totalTokens floor + cachedTokens clamp
    const aliasRes = await runCompanionAdapterExec({
      adapter,
      prompt: 'context-alias',
      cwd: workspaceDir,
      permission: 'read-only',
      permissionCeiling: 'read-only'
    });
    assert.deepEqual(aliasRes.usage, {
      inputTokens: 90000,
      outputTokens: 12000,
      cachedInputTokens: 60000,
      totalTokens: 102000
    });
    assert.deepEqual(aliasRes.lastUsage, {
      inputTokens: 30000,
      outputTokens: 4000,
      cachedInputTokens: 35000,
      totalTokens: 34000
    });
    assert.equal(aliasRes.contextWindow.usedTokens, 30000);
    assert.equal(aliasRes.contextWindow.cachedTokens, 30000);
    assert.equal(aliasRes.contextWindow.usedPercent, 15);
    assert.equal(aliasRes.contextWindow.usageSource, 'reported');

    // 3. Legacy adapter without lastUsage falls back to usage.inputTokens (excludes outputTokens)
    const legacyRes = await runCompanionAdapterExec({
      adapter,
      prompt: 'legacy',
      cwd: workspaceDir,
      permission: 'read-only',
      permissionCeiling: 'read-only'
    });
    assert.equal(legacyRes.lastUsage, undefined);
    assert.deepEqual(legacyRes.usage, {
      inputTokens: 1000,
      outputTokens: 400,
      cachedInputTokens: 250,
      totalTokens: 1400
    });
    assert.equal(legacyRes.contextWindow.usedTokens, 1000);
    assert.equal(legacyRes.contextWindow.cachedTokens, 250);
    assert.equal(legacyRes.contextWindow.usedPercent, 0.5);
    assert.equal(legacyRes.contextWindow.usageSource, 'reported');

    // 4. Adapter reporting only totalTokens (inputTokens: 0) falls back to totalTokens
    const totalOnlyRes = await runCompanionAdapterExec({
      adapter,
      prompt: 'total-only',
      cwd: workspaceDir,
      permission: 'read-only',
      permissionCeiling: 'read-only'
    });
    assert.equal(totalOnlyRes.contextWindow.usedTokens, 3200);
    assert.equal(totalOnlyRes.contextWindow.cachedTokens, 0);
    assert.equal(totalOnlyRes.contextWindow.usageSource, 'reported');
  } finally {
    tmp.clean();
  }
});

test('companion adapter bridge coalesces streamed thinking chunks, splits on tools, and caps thinking length', async () => {
  const tmp = makeTempDir('agy-adapter-thinking-');
  try {
    const pluginsDir = join(tmp.dir, 'plugins');
    const workspaceDir = join(tmp.dir, 'workspace');
    mkdirSync(pluginsDir, { recursive: true });
    mkdirSync(workspaceDir, { recursive: true });

    const thinkingAdapterCode = `
const emit = obj => process.stdout.write(JSON.stringify(obj) + '\\n');
let raw = '';
for await (const chunk of process.stdin) raw += chunk;
const req = JSON.parse(raw || '{}');
if (req.action !== 'run') process.exit(0);

emit({ type: 'init', sessionId: 'think_sess_1', model: req.model || 'test-model' });

if (req.prompt === 'coalesce') {
  for (const text of ['Let', ' me', ' inspect.', '\\n\\n', 'Ready.']) {
    emit({ type: 'thinking', text });
  }
  emit({ type: 'done', text: 'coalesced complete' });
} else if (req.prompt === 'separated') {
  emit({ type: 'thinking', text: 'First' });
  emit({ type: 'thinking', text: ' block' });
  emit({ type: 'tool_start', id: 't1', name: 'read_file', path: 'src/a.js' });
  emit({ type: 'tool_end', id: 't1', ok: true, path: 'src/a.js' });
  emit({ type: 'thinking', text: 'Second' });
  emit({ type: 'thinking', text: ' block' });
  emit({ type: 'done', text: 'separated complete' });
} else if (req.prompt === 'long-thinking') {
  emit({ type: 'thinking', text: 'a'.repeat(10000) });
  emit({ type: 'thinking', text: 'b'.repeat(10000) });
  emit({ type: 'thinking', text: 'c'.repeat(10000) });
  emit({ type: 'done', text: 'long complete' });
}
`;

    createFixtureMod(pluginsDir, 'agy-powertools-mods-thinking', {
      adapterManifest: {
        schemaVersion: 1,
        id: 'thinking-test',
        displayName: 'Thinking Test Adapter',
        runtime: 'node',
        entry: 'adapter.mjs',
        defaultModel: 'test-model',
        capabilities: {
          streaming: true,
          resume: true,
          permissions: ['read-only']
        }
      },
      adapterCode: thinkingAdapterCode
    });

    const adapter = discoverCompanionSubagentAdapters({
      pluginsDir,
      trustedModIds: ['agy-powertools-mods-thinking']
    }).adapters[0];
    assert.ok(adapter);

    // 1. Consecutive thinking chunks coalesce verbatim and throttle progress emissions
    const coalesceSnapshots = [];
    const coalesceRes = await runCompanionAdapterExec({
      adapter,
      prompt: 'coalesce',
      cwd: workspaceDir,
      permission: 'read-only',
      permissionCeiling: 'read-only',
      onProgress: snap => coalesceSnapshots.push(snap)
    });
    const expectedThought = 'Let me inspect.\n\nReady.';
    assert.equal(coalesceRes.steps[0].thinking, expectedThought);
    assert.equal(coalesceRes.steps[0].thinkingDurationMs >= 0, true);
    assert.equal(coalesceRes.steps.length, 2);
    assert.equal(coalesceRes.steps[1].text, 'coalesced complete');
    const thinkingSnapshots = coalesceSnapshots.filter(snap => snap.eventType === 'thinking');
    assert.ok(thinkingSnapshots.length >= 1);
    assert.ok(thinkingSnapshots.length < 5, `Expected throttled thinking emissions, got ${thinkingSnapshots.length}`);
    assert.equal(coalesceSnapshots.at(-1).steps[0].thinking, expectedThought);

    // 2. Tool calls split thinking into distinct coalesced steps
    const separatedRes = await runCompanionAdapterExec({
      adapter,
      prompt: 'separated',
      cwd: workspaceDir,
      permission: 'read-only',
      permissionCeiling: 'read-only'
    });
    assert.equal(separatedRes.steps.length, 4);
    assert.equal(separatedRes.steps[0].thinking, 'First block');
    assert.equal(separatedRes.steps[1].toolCalls[0].id, 't1');
    assert.equal(separatedRes.steps[2].thinking, 'Second block');
    assert.equal(separatedRes.steps[3].text, 'separated complete');

    // 3. Coalesced thinking is capped at COMPANION_MAX_THINKING_CHARS
    const longRes = await runCompanionAdapterExec({
      adapter,
      prompt: 'long-thinking',
      cwd: workspaceDir,
      permission: 'read-only',
      permissionCeiling: 'read-only'
    });
    assert.equal(COMPANION_MAX_THINKING_CHARS, 24 * 1024);
    assert.equal(longRes.steps[0].thinking.length, COMPANION_MAX_THINKING_CHARS);
    assert.equal(longRes.steps[0].thinking, ('a'.repeat(10000) + 'b'.repeat(10000) + 'c'.repeat(10000)).slice(0, COMPANION_MAX_THINKING_CHARS));
  } finally {
    tmp.clean();
  }
});

test('Subagent Adapter v1.1 forwards flat onParentQuestion payload matching MCP wakeup contract', async () => {
  const tmp = makeTempDir('agy-adapter-parent-q-');
  try {
    const dataDir = join(tmp.dir, 'data');
    const pluginsDir = join(tmp.dir, 'plugins');
    const workspaceDir = join(tmp.dir, 'workspace');
    mkdirSync(dataDir, { recursive: true });
    mkdirSync(pluginsDir, { recursive: true });
    mkdirSync(workspaceDir, { recursive: true });

    const modId = 'agy-powertools-mods-steer-wake';
    const modDir = join(pluginsDir, modId);
    mkdirSync(modDir, { recursive: true });
    writeFileSync(join(modDir, 'plugin.json'), JSON.stringify({
      name: modId,
      displayName: 'Steer Wake',
      version: '1.0.0'
    }), 'utf8');
    writeFileSync(join(modDir, SUBAGENT_ADAPTER_FILENAME), JSON.stringify({
      schemaVersion: 1,
      id: 'steer-wake',
      displayName: 'Steer Wake',
      runtime: 'node',
      entry: 'adapter.mjs',
      defaultModel: 'wake-1',
      capabilities: {
        streaming: true,
        resume: true,
        steering: true,
        cleanup: false,
        permissions: ['read-only']
      }
    }), 'utf8');
    writeFileSync(join(modDir, 'adapter.mjs'), `
import readline from 'node:readline';
const action = process.argv[2] || '';
const emit = obj => process.stdout.write(JSON.stringify(obj) + '\\n');
if (action === 'probe') {
  for await (const _ of process.stdin) {}
  emit({ available: true, version: '1.0.0', defaultModel: 'wake-1', models: [{ model: 'wake-1' }] });
  process.exit(0);
}
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let initReq = null;
rl.on('line', line => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (!initReq) {
    initReq = msg;
    emit({ type: 'init', sessionId: 'wake_ext_1', model: 'wake-1' });
    emit({ type: 'question', requestId: 'rq_wake', question: 'Keep legacy flag?', options: ['Keep', 'Drop'], waitMs: 5000 });
    return;
  }
  if (msg.type === 'question_reply') {
    emit({ type: 'done', sessionId: 'wake_ext_1', model: 'wake-1', text: 'replied:' + (msg.answer || '') });
    rl.close();
    process.exit(0);
  }
});
`, 'utf8');

    writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({
      enabled: true,
      externalSubagents: true,
      externalWorkerTarget: 'mod:steer-wake::wake-1',
      externalPermission: 'read-only',
      trustedCompanionAdapters: [modId]
    }), 'utf8');

    clearCompanionAdapterCaches();
    const service = createExternalAgentService({ dataDir, pluginsDir });
    const received = [];
    const res = await service.runWorker({
      target: 'mod:steer-wake::wake-1',
      prompt: 'Check flag',
      role: 'Code Auditor',
      cwd: workspaceDir,
      permission: 'read-only',
      timeoutMs: 10_000,
      onParentQuestion: evt => {
        received.push(evt);
        service.steerWorker({
          sessionId: evt.sessionId,
          sender: 'parent',
          message: 'Keep',
          replyTo: evt.questionId
        });
        return Promise.reject(new Error('non-fatal wake error'));
      }
    });

    assert.equal(res.ok, true);
    assert.equal(res.text, 'replied:Keep');
    assert.equal(received.length, 1);
    assert.equal(typeof received[0].questionId, 'string');
    assert.ok(received[0].questionId.length > 0);
    assert.equal(received[0].question, 'Keep legacy flag?');
    assert.deepEqual(received[0].options, ['Keep', 'Drop']);
    assert.equal(received[0].role, 'Code Auditor');
    assert.equal(received[0].sessionId, res.sessionId);
    assert.equal(received[0].runId, res.runId);
  } finally {
    tmp.clean();
  }
});

test('PR 1: companion comms state (#742) exposes pendingQuestion & steering count, honors short waitMs, and supports compact events/thresholds', async () => {
  const { createExternalWorkerStore, writeLiveStatusRecord } = await import('../lib/external-worker-store.mjs');
  const { createWorkerQuestion } = await import('../lib/external-steering.mjs');
  const tmp = makeTempDir('agy-companion-pr1-');
  try {
    const dataDir = join(tmp.dir, 'data');
    const modDir = join(tmp.dir, 'mod');
    const workspaceDir = join(tmp.dir, 'workspace');
    mkdirSync(dataDir, { recursive: true });
    mkdirSync(modDir, { recursive: true });
    mkdirSync(workspaceDir, { recursive: true });

    // 1. withCommsState exposes pendingQuestion & pendingSteeringCount for steering-capable companion
    const sessionId = 'comp_pr1_comms_01';
    const runId = 'run_pr1_comms_01';
    writeLiveStatusRecord(dataDir, sessionId, {
      sessionId,
      runId,
      backend: 'companion',
      supportsSteering: true,
      status: 'running',
      phase: 'waiting_parent',
      pid: process.pid,
      startedAt: Date.now(),
      updatedAt: Date.now()
    });
    const steerRes = enqueueSteeringMessage({ dataDir, sessionId, runId, sender: 'parent', body: 'Check tests first' });
    assert.equal(steerRes.ok, true);
    const qRes = createWorkerQuestion({
      dataDir,
      sessionId,
      runId,
      question: 'Proceed with compact?',
      options: ['Yes', 'No'],
      expiresAt: Date.now() + 30_000
    });
    assert.equal(qRes.ok, true);

    const store = createExternalWorkerStore({ dataDir, isInProcessActive: () => true });
    const status = store.getWorkerStatus({ sessionId });
    assert.equal(status.ok, true);
    assert.equal(status.worker.pendingQuestion?.question, 'Proceed with compact?');
    assert.equal(status.worker.pendingSteeringCount, 1);

    // Persisted-session fallback (no live-status record) must also preserve supportsSteering for withCommsState
    const { writeSessionRecord } = await import('../lib/external-worker-store.mjs');
    const diskSessionId = 'comp_pr1_disk_01';
    const diskRunId = 'run_pr1_disk_01';
    writeSessionRecord(dataDir, diskSessionId, {
      sessionId: diskSessionId,
      runId: diskRunId,
      backend: 'companion',
      supportsSteering: true,
      status: 'running',
      phase: 'waiting_parent',
      startedAt: Date.now(),
      updatedAt: Date.now(),
      turns: []
    });
    assert.equal(enqueueSteeringMessage({ dataDir, sessionId: diskSessionId, runId: diskRunId, sender: 'parent', body: 'Disk steer' }).ok, true);
    assert.equal(createWorkerQuestion({ dataDir, sessionId: diskSessionId, runId: diskRunId, question: 'Disk question?', options: ['Ok'], expiresAt: Date.now() + 30_000 }).ok, true);
    const diskStatus = store.getWorkerStatus({ sessionId: diskSessionId });
    assert.equal(diskStatus.ok, true);
    assert.equal(diskStatus.worker.supportsSteering, true);
    assert.equal(diskStatus.worker.pendingQuestion?.question, 'Disk question?');
    assert.equal(diskStatus.worker.pendingSteeringCount, 1);

    // 2. handleQuestionEvent honors short waitMs (120ms, not 180s fallback) AND compact event + optional autoCompactTokens
    const entryPath = join(modDir, 'adapter.mjs');
    writeFileSync(entryPath, `
import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin });
const emit = o => process.stdout.write(JSON.stringify(o) + '\\n');
let started = false;
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (!started) {
    started = true;
    emit({ type: 'init', sessionId: 'c_pr1', model: 'c-model', contextWindow: 1000000, autoCompactTokens: 700000 });
    emit({ type: 'compact' });
    emit({ type: 'question', requestId: 'rq_short', question: 'Quick check?', options: ['A', 'B'], waitMs: 120 });
    return;
  }
  if (msg.type === 'question_reply') {
    emit({ type: 'done', sessionId: 'c_pr1', model: 'c-model', text: 'status:' + msg.status + ':answered:' + Boolean(msg.answered), lastUsage: { inputTokens: 100000, outputTokens: 200 } });
    rl.close();
    process.exit(0);
  }
});
`, 'utf8');

    const adapter = {
      id: 'pr1-comp',
      modId: 'agy-powertools-mods-pr1',
      displayName: 'PR1 Companion',
      runtime: 'node',
      entryPath,
      modDir,
      defaultModel: 'c-model',
      capabilities: { streaming: true, resume: true, images: false, steering: true, efforts: [], permissions: ['read-only'] }
    };

    const phases = [];
    const startedAt = Date.now();
    const res = await runCompanionAdapterExec({
      adapter,
      prompt: 'hi',
      cwd: workspaceDir,
      permission: 'read-only',
      model: 'c-model',
      timeoutMs: 10_000,
      commsDataDir: dataDir,
      workerSessionId: 'comp_pr1_wait_01',
      workerRunId: 'run_pr1_wait_01',
      steeringPollMs: 25,
      onProgress: s => phases.push(s.phase)
    });
    const elapsed = Date.now() - startedAt;
    assert.equal(res.text, 'status:timed_out:answered:false');
    assert.ok(elapsed < 5_000, `expected short waitMs timeout, took ${elapsed}ms`);
    assert.equal(phases.includes('compacting'), true);
    assert.equal(res.contextWindow.maxTokens, 1_000_000);
    assert.equal(res.contextWindow.autoCompactTokens, 700_000);
    assert.equal(res.contextWindow.compactionCount, 1);
  } finally {
    tmp.clean();
  }
});

test('PR 2: companion adapter preserves sanitized optional args & summary on tool_start/tool_end while staying v1-compatible', async () => {
  const tmp = makeTempDir('agy-companion-pr2-');
  try {
    const modDir = join(tmp.dir, 'mod');
    const workspaceDir = join(tmp.dir, 'ws');
    mkdirSync(modDir, { recursive: true });
    mkdirSync(workspaceDir, { recursive: true });
    const entryPath = join(modDir, 'adapter.mjs');
    writeFileSync(entryPath, `
import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin });
const emit = o => process.stdout.write(JSON.stringify(o) + '\\n');
rl.once('line', () => {
  emit({ type: 'init', sessionId: 'c_pr2', model: 'c-model' });
  emit({ type: 'tool_start', id: 't1', name: 'run_command', args: { command: 'npm test', secretToken: 'drop-me', count: 1 }, summary: 'Run tests' });
  emit({ type: 'tool_end', id: 't1', ok: true, output: 'ok', summary: 'Passed' });
  emit({ type: 'tool_end', id: 't2', name: 'read_file', path: 'a.txt', ok: true });
  emit({ type: 'done', sessionId: 'c_pr2', model: 'c-model', text: 'done' });
  rl.close();
  process.exit(0);
});
`, 'utf8');
    const adapter = {
      id: 'pr2-comp',
      modId: 'agy-powertools-mods-pr2',
      displayName: 'PR2 Companion',
      runtime: 'node',
      entryPath,
      modDir,
      defaultModel: 'c-model',
      capabilities: { streaming: true, resume: false, images: false, efforts: [], permissions: ['read-only'] }
    };
    const res = await runCompanionAdapterExec({
      adapter,
      prompt: 'hi',
      cwd: workspaceDir,
      permission: 'read-only',
      model: 'c-model',
      timeoutMs: 10_000
    });
    const t1 = res.steps.flatMap(s => s.toolCalls || []).find(tc => tc.id === 't1');
    const t2 = res.steps.flatMap(s => s.toolCalls || []).find(tc => tc.id === 't2');
    assert.deepEqual(t1.args, { command: 'npm test' });
    assert.equal(Object.hasOwn(t1.args, 'secretToken'), false);
    assert.equal(t1.summary, 'Passed');
    assert.equal(t2.path, 'a.txt');
    assert.deepEqual(t2.args, { path: 'a.txt' });
  } finally {
    tmp.clean();
  }
});
