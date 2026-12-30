import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import {
  CLAUDE_EFFORTS,
  CLAUDE_MIN_PERMISSION_PROMPTS_VERSION,
  buildClaudeChildEnv,
  buildClaudeResumeCommand,
  clearClaudeCaches,
  compareClaudeSemver,
  detectClaudeBinary,
  isValidClaudeEffort,
  isValidClaudeModel,
  isValidClaudeSessionId,
  listClaudeModels,
  parseClaudeSemver,
  readClaudeSettingsPreferences,
  resolveClaudeAutoCompactConfig,
  resolveClaudeModelUsageWindow,
  runClaudeExec,
  supportsClaudePermissionPromptsNone
} from '../lib/claude-bridge.mjs';
import { createExternalAgentService, parseExternalTarget } from '../lib/external-agent.mjs';
import { enqueueSteeringMessage } from '../lib/external-steering.mjs';
import { createSettingsStore } from '../lib/settings.mjs';
import { SUPPORTED_LANGUAGES, getLocalePack } from '../lib/locales/index.mjs';
import { toZhTw } from '../lib/zh-tw.mjs';

const FORBIDDEN_DOT_RE = /[\u00b7\u2022\u2027\u30fb]/;

function makeFakeChild({ onStdinEnd, killSpy } = {}) {
  const child = new EventEmitter();
  child.pid = 424242;
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.killed = false;
  child.kill = sig => {
    child.killed = true;
    killSpy?.(sig);
    setImmediate(() => child.emit('close', null, sig || 'SIGTERM'));
    return true;
  };
  const chunks = [];
  child.stdin.on('data', chunk => chunks.push(Buffer.from(chunk)));
  child.stdin.on('end', () => {
    const body = Buffer.concat(chunks).toString('utf8');
    onStdinEnd?.(body, child);
  });
  return child;
}

function makeSandbox(prefix = 'agy-claude-test-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  const dataDir = join(dir, 'data');
  const workspace = join(dir, 'workspace');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(workspace, { recursive: true });
  return {
    dir,
    dataDir,
    workspace,
    clean: () => rmSync(dir, { recursive: true, force: true })
  };
}

function createPanelsHarness(initialOpts = {}, hooks = {}) {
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
    useId: () => 'tip-claude',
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

  const currentOpts = {
    enabled: true,
    language: 'zh-CN',
    externalSubagents: true,
    externalWorkerTarget: '',
    externalWorkerEffort: '',
    externalCodexEffort: '',
    externalClaudeEffort: '',
    externalCodexServiceTier: '',
    externalPermission: 'read-only',
    betaThinkingTranslate: true,
    betaThinkingEngine: 'ai',
    betaComposerPredict: true,
    betaPromptEnhance: true,
    ...initialOpts
  };

  const context = vm.createContext({
    React,
    Intl,
    URL,
    NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class { observe() {} disconnect() {} },
    __agyToZhTw: toZhTw,
    __agyLocalePack: getLocalePack(currentOpts.language),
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
    setInterval: hooks.setInterval || (() => 1),
    clearInterval: () => {},
    setTimeout: hooks.setTimeout || (() => 1),
    clearTimeout: hooks.clearTimeout || (() => {}),
    UP: 'row',
    TP: 'card',
    VP: 'section',
    Uy: 'button',
    XP: 'switch',
    k0: 'disclosure',
    dq: props => ({ type: 'icon', props, children: [] }),
    Sy: 'tooltip',
    navigator: { clipboard: { writeText: async txt => { hooks.onClipboardWrite?.(txt); } } },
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

  const panels = context.__agyPanels({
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
      Object.assign(currentOpts, patch);
      if (patch.language) context.__agyLocalePack = getLocalePack(patch.language);
      hooks.onChange?.(patch);
      return Promise.resolve();
    },
    betaProviders: () => hooks.providers || [],
    betaProvidersList: () => Promise.resolve({ ok: true, providers: hooks.providers || [] }),
    externalWorkers: () => hooks.initialExternalWorkers || null,
    externalWorkerDetail: id => (hooks.externalWorkerDetail ? hooks.externalWorkerDetail(id) : null),
    listExternalWorkers: opts => (hooks.listExternalWorkers ? hooks.listExternalWorkers(opts) : Promise.resolve({ ok: true })),
    getExternalWorkerStatus: opts => (hooks.getExternalWorkerStatus ? hooks.getExternalWorkerStatus(opts) : Promise.resolve({ ok: true, active: [], recent: [] })),
    getExternalWorkerDetail: (id, opts) => (hooks.getExternalWorkerDetail ? hooks.getExternalWorkerDetail(id, opts) : Promise.resolve({ ok: true, session: null })),
    listCompanionMods: () => Promise.resolve({ ok: true, mods: [] })
  });

  const renderNode = (node, path = 'root') => {
    if (node == null || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map((c, idx) => renderNode(c, `${path}[${idx}]`));
    if (typeof node.type === 'function') {
      const prevComp = activeComponent;
      const prevIdx = hookIdx;
      activeComponent = `${path}:${node.type.name || 'fn'}:${node.props?.key ?? ''}`;
      hookIdx = 0;
      const out = node.type(node.props);
      activeComponent = prevComp;
      hookIdx = prevIdx;
      return renderNode(out, `${path}>${node.type.name || 'fn'}`);
    }
    return {
      ...node,
      props: node.props ? Object.fromEntries(Object.entries(node.props).map(([k, v]) => [k, (v && typeof v === 'object' && ('type' in v || Array.isArray(v))) ? renderNode(v, `${path}.${k}`) : v])) : {},
      children: (node.children || []).map((c, idx) => renderNode(c, `${path}.${idx}`))
    };
  };

  const find = (node, testId) => {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const c of node) {
        const hit = find(c, testId);
        if (hit) return hit;
      }
      return null;
    }
    if (node.props?.['data-testid'] === testId) return node;
    if (node.props) {
      for (const v of Object.values(node.props)) {
        if (v && typeof v === 'object') {
          const hit = find(v, testId);
          if (hit) return hit;
        }
      }
    }
    return find(node.children, testId);
  };

  const collectText = node => {
    if (node == null || typeof node === 'boolean') return '';
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(collectText).join(' ');
    const parts = [];
    if (node.props?.label) parts.push(collectText(node.props.label));
    if (node.props?.description) parts.push(collectText(node.props.description));
    if (node.props?.title) parts.push(collectText(node.props.title));
    if (node.props?.rightElement) parts.push(collectText(node.props.rightElement));
    if (node.children) parts.push(collectText(node.children));
    return parts.filter(Boolean).join(' ');
  };

  const flushEffects = async () => {
    const items = pendingEffects.splice(0, pendingEffects.length);
    for (const { key, fn } of items) {
      const rec = effectRecords.get(key);
      if (typeof rec?.cleanup === 'function') {
        try { rec.cleanup(); } catch {}
        rec.cleanup = null;
      }
      const cleanup = fn();
      if (typeof cleanup === 'function' && rec) rec.cleanup = cleanup;
    }
    await new Promise(r => setImmediate(r));
  };

  return {
    options: currentOpts,
    setLanguage(lang) {
      currentOpts.language = lang;
      context.__agyLocalePack = getLocalePack(lang);
    },
    renderSettings: () => renderNode(React.createElement(panels.Settings), 'Settings'),
    renderSubagentWorkspace: (props = {}, root = 'SubagentWorkspace') => renderNode(React.createElement(panels.SubagentWorkspaceView, props), root),
    find,
    collectText,
    flushEffects,
    dispose: () => panels.dispose?.()
  };
}

test('Claude Code semver parsing and --permission-prompts none >= 2.1.259 capability guard', () => {
  assert.equal(CLAUDE_MIN_PERMISSION_PROMPTS_VERSION, '2.1.259');
  assert.deepEqual(parseClaudeSemver('2.1.259 (Claude Code)'), {
    major: 2,
    minor: 1,
    patch: 259,
    prerelease: '',
    version: '2.1.259'
  });
  assert.deepEqual(parseClaudeSemver('v2.1.259-beta.1+build.4'), {
    major: 2,
    minor: 1,
    patch: 259,
    prerelease: 'beta.1',
    version: '2.1.259-beta.1'
  });
  assert.equal(parseClaudeSemver(''), null);
  assert.equal(parseClaudeSemver('Claude Code dev build'), null);

  assert.equal(compareClaudeSemver('2.1.258', '2.1.259'), -1);
  assert.equal(compareClaudeSemver('2.1.259-beta.1', '2.1.259'), -1);
  assert.equal(compareClaudeSemver('2.1.259', '2.1.259'), 0);
  assert.equal(compareClaudeSemver('2.1.336', '2.1.259'), 1);
  assert.equal(compareClaudeSemver('2.2.0', '2.1.259'), 1);
  assert.equal(compareClaudeSemver('3.0.0', '2.1.259'), 1);

  for (const unsupported of ['2.1.258', '2.1.259-rc.1', '2.1.0', '2.0.999', '1.9.999', '', 'unknown']) {
    assert.equal(supportsClaudePermissionPromptsNone(unsupported), false, `Expected ${unsupported} to be unsupported`);
  }
  for (const supported of ['2.1.259', '2.1.259 (Claude Code)', '2.1.260', '2.1.336', '2.2.0', '3.0.0']) {
    assert.equal(supportsClaudePermissionPromptsNone(supported), true, `Expected ${supported} to be supported`);
  }

  assert.equal(isValidClaudeModel('sonnet'), true);
  assert.equal(isValidClaudeModel('claude-opus-4-6'), true);
  assert.equal(isValidClaudeModel('--dangerously-skip-permissions'), false);
  assert.equal(isValidClaudeModel('bad\nmodel'), false);
  assert.equal(isValidClaudeEffort('high'), true);
  assert.equal(isValidClaudeEffort('ultra'), false);
  assert.equal(isValidClaudeSessionId('sess_abc-123'), true);
  assert.equal(isValidClaudeSessionId('--resume'), false);
  assert.equal(buildClaudeResumeCommand('sess_abc-123', { fromPath: true }), 'claude --resume sess_abc-123');
});

test('runClaudeExec rejects workspace-exec on Claude Code < 2.1.259 without spawning and allows >= 2.1.259', async () => {
  let spawnCount = 0;
  const failIfSpawned = () => {
    spawnCount += 1;
    throw new Error('Should not spawn Claude worker when version guard rejects');
  };

  // 1. Explicit unsupported cliVersion (< 2.1.259) rejects before spawning
  await assert.rejects(
    () => runClaudeExec({
      binPath: '/usr/local/bin/claude',
      cliVersion: '2.1.258',
      prompt: 'Run tests',
      permission: 'workspace-exec',
      permissionCeiling: 'workspace-exec',
      spawnFn: failIfSpawned
    }),
    err => err.code === 'claude-version-unsupported'
      && err.requiredVersion === '2.1.259'
      && err.detectedVersion === '2.1.258'
      && err.message.includes('2.1.259')
  );
  assert.equal(spawnCount, 0);

  // 2. Omitted cliVersion auto-probes --version and rejects < 2.1.259
  let probedArgs = null;
  await assert.rejects(
    () => runClaudeExec({
      binPath: '/usr/local/bin/claude',
      prompt: 'Run tests',
      permission: 'workspace-exec',
      permissionCeiling: 'workspace-exec',
      execFileFn: async (cmd, args) => {
        probedArgs = [cmd, ...args];
        return { stdout: '2.1.250 (Claude Code)\n', stderr: '' };
      },
      spawnFn: failIfSpawned
    }),
    err => err.code === 'claude-version-unsupported' && err.detectedVersion === '2.1.250'
  );
  assert.deepEqual(probedArgs, ['/usr/local/bin/claude', '--version']);
  assert.equal(spawnCount, 0);

  // 3. Unparseable/failed --version probe also rejects workspace-exec fail-closed
  await assert.rejects(
    () => runClaudeExec({
      binPath: '/usr/local/bin/claude',
      prompt: 'Run tests',
      permission: 'workspace-exec',
      permissionCeiling: 'workspace-exec',
      execFileFn: async () => ({ stdout: 'custom-unversioned-build', stderr: '' }),
      spawnFn: failIfSpawned
    }),
    err => err.code === 'claude-version-unsupported' && err.detectedVersion === ''
  );
  assert.equal(spawnCount, 0);

  // 4. Version >= 2.1.259 passes --permission-prompts none
  const spawnedArgs = [];
  const res = await runClaudeExec({
    binPath: '/usr/local/bin/claude',
    cliVersion: '2.1.259',
    prompt: 'Run tests',
    permission: 'workspace-exec',
    permissionCeiling: 'workspace-exec',
    spawnFn: (cmd, args, opts) => {
      spawnedArgs.push({ cmd, args, opts });
      return makeFakeChild({
        onStdinEnd: (_stdin, child) => {
          child.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'OK', usage: { input_tokens: 10, output_tokens: 5 } })}\n`);
          child.stdout.end();
          child.emit('close', 0);
        }
      });
    }
  });
  assert.equal(res.text, 'OK');
  assert.equal(spawnedArgs.length, 1);
  assert.equal(spawnedArgs[0].opts.shell, false);
  assert.ok(spawnedArgs[0].args.includes('--permission-prompts'));
  assert.equal(spawnedArgs[0].args[spawnedArgs[0].args.indexOf('--permission-prompts') + 1], 'none');

  // 5. read-only / workspace-write still succeed on < 2.1.259 without --permission-prompts
  const roArgs = [];
  const roRes = await runClaudeExec({
    binPath: '/usr/local/bin/claude',
    cliVersion: '2.1.100',
    prompt: 'Inspect repo',
    permission: 'workspace-write',
    permissionCeiling: 'workspace-write',
    spawnFn: (cmd, args) => {
      roArgs.push(args);
      return makeFakeChild({
        onStdinEnd: (_stdin, child) => {
          child.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'Edited', usage: { input_tokens: 10, output_tokens: 5 } })}\n`);
          child.stdout.end();
          child.emit('close', 0);
        }
      });
    }
  });
  assert.equal(roRes.text, 'Edited');
  assert.equal(roArgs[0].includes('--permission-prompts'), false);
  assert.ok(roArgs[0].includes('--disallowedTools'));
});

test('runClaudeExec isolates stream-json state by (parent_tool_use_id, message.id) across interleaved parent and nested subagent events', async () => {
  const progressSnapshots = [];
  const lines = [
    JSON.stringify({ type: 'system', subtype: 'init', session_id: 'main_sess_01', model: 'claude-opus-4-6' }),
    // Main session starts msg_shared
    JSON.stringify({
      type: 'stream_event',
      session_id: 'main_sess_01',
      event: {
        type: 'message_start',
        message: {
          id: 'msg_shared',
          model: 'claude-opus-4-6',
          usage: { input_tokens: 1000, cache_read_input_tokens: 2000, cache_creation_input_tokens: 500, output_tokens: 10 }
        }
      }
    }),
    // Main session invokes nested Task subagent tool
    JSON.stringify({
      type: 'assistant',
      session_id: 'main_sess_01',
      message: {
        id: 'msg_shared',
        model: 'claude-opus-4-6',
        usage: { input_tokens: 1000, cache_read_input_tokens: 2000, cache_creation_input_tokens: 500, output_tokens: 40 },
        content: [{ type: 'tool_use', id: 'toolu_sub_1', name: 'Agent', input: { prompt: 'subtask' } }]
      }
    }),
    // Nested subagent starts with SAME message.id "msg_shared" and different model + smaller usage!
    JSON.stringify({
      type: 'stream_event',
      parent_tool_use_id: 'toolu_sub_1',
      session_id: 'sub_sess_99',
      event: {
        type: 'message_start',
        message: {
          id: 'msg_shared',
          model: 'claude-haiku-4-5',
          usage: { input_tokens: 120, cache_read_input_tokens: 0, output_tokens: 15 }
        }
      }
    }),
    JSON.stringify({
      type: 'stream_event',
      parent_tool_use_id: 'toolu_sub_1',
      event: {
        type: 'message_delta',
        usage: { output_tokens: 65 }
      }
    }),
    JSON.stringify({
      type: 'assistant',
      parent_tool_use_id: 'toolu_sub_1',
      message: {
        id: 'msg_shared',
        model: 'claude-haiku-4-5',
        usage: { input_tokens: 120, output_tokens: 65 },
        content: [{ type: 'text', text: 'CHILD_INTERNAL_TEXT_MUST_NOT_LEAK' }]
      }
    }),
    JSON.stringify({
      type: 'stream_event',
      parent_tool_use_id: 'toolu_sub_1',
      event: { type: 'message_stop' }
    }),
    // Main session receives message_delta AFTER child stopped -> must STILL resolve main's activeMessageId ("msg_shared")!
    JSON.stringify({
      type: 'stream_event',
      session_id: 'main_sess_01',
      event: {
        type: 'message_delta',
        usage: { output_tokens: 250 }
      }
    }),
    JSON.stringify({
      type: 'assistant',
      session_id: 'main_sess_01',
      message: {
        id: 'msg_shared',
        model: 'claude-opus-4-6',
        usage: { input_tokens: 1000, cache_read_input_tokens: 2000, cache_creation_input_tokens: 500, output_tokens: 250 },
        content: [{ type: 'text', text: 'MAIN_PARENT_ANSWER' }]
      }
    }),
    JSON.stringify({
      type: 'result',
      subtype: 'success',
      is_error: false,
      result: 'MAIN_PARENT_ANSWER',
      duration_ms: 1500,
      duration_api_ms: 1000,
      modelUsage: {
        'claude-opus-4-6': { contextWindow: 1_000_000 },
        'claude-haiku-4-5': { contextWindow: 200_000 }
      }
    })
  ];

  let tick = 1000;
  const result = await runClaudeExec({
    binPath: '/usr/local/bin/claude',
    cliVersion: '2.1.336',
    prompt: 'Analyze repo',
    permission: 'read-only',
    permissionCeiling: 'read-only',
    now: () => (tick += 300),
    onProgress: snap => progressSnapshots.push(snap),
    spawnFn: () => makeFakeChild({
      onStdinEnd: (_stdin, child) => {
        for (const line of lines) child.stdout.write(`${line}\n`);
        child.stdout.end();
        child.emit('close', 0);
      }
    })
  });

  // Parent session model, sessionId, answer text, and lastUsage must NEVER be overwritten by child subagent!
  assert.equal(result.model, 'claude-opus-4-6');
  assert.equal(result.claudeSessionId, 'main_sess_01');
  assert.equal(result.text, 'MAIN_PARENT_ANSWER');
  assert.equal(result.text.includes('CHILD_INTERNAL_TEXT'), false);
  assert.equal(progressSnapshots.every(s => s.model === 'claude-opus-4-6'), true);
  assert.equal(progressSnapshots.every(s => s.claudeSessionId === 'main_sess_01'), true);

  // Parent lastUsage must equal main message usage (1000 + 2000 + 500 = 3500 input, 250 output = 3750 total)
  assert.deepEqual(result.lastUsage, {
    inputTokens: 3500,
    outputTokens: 250,
    cachedInputTokens: 2000,
    cacheCreationInputTokens: 500,
    totalTokens: 3750
  });
  // Context window reflects main session's activeModel (1,000,000) & main input tokens (3500, excluding 250 output tokens), NOT child haiku (200,000 / 185)!
  assert.equal(result.contextWindow.maxTokens, 1_000_000);
  assert.equal(result.contextWindow.usedTokens, 3500);
  assert.equal(result.contextWindow.maxSource, 'runtime');
  // Aggregate usage sums BOTH main (3500/250) and child (120/65) cleanly without clobbering on colliding msg_shared ID!
  assert.deepEqual(result.usage, {
    inputTokens: 3620,
    outputTokens: 315,
    cachedInputTokens: 2000,
    cacheCreationInputTokens: 500,
    totalTokens: 3935
  });
});

test('runClaudeExec retains explicit proxy values and preserves its default environment', async () => {
  const managed = 'http://managed.example:8080';
  const custom = 'http://custom.example:8080';
  const bypass = 'localhost,127.0.0.1,::1';
  const env = {
    AGY_POWERTOOLS_PROXY_SPEC: `${managed}|${bypass}|auto`,
    HTTPS_PROXY: managed, NO_PROXY: bypass, https_proxy: custom, no_proxy: '.custom.example'
  };
  const observed = [];
  const stop = new Error('spawn captured');
  const run = inherit => runClaudeExec({
    binPath: process.execPath,
    prompt: 'test',
    env,
    proxySettings: { proxyExternalSubagents: inherit },
    readSystemProxies: async () => { throw new Error('explicit proxy should skip system lookup'); },
    spawnFn: (_command, _args, { env: childEnv }) => { observed.push(childEnv); throw stop; }
  });
  await assert.rejects(run(true), /spawn captured/);
  await assert.rejects(run(false), /spawn captured/);
  assert.deepEqual(observed, [
    { ...env, NO_COLOR: '1' },
    { https_proxy: custom, no_proxy: '.custom.example', NO_COLOR: '1' }
  ]);
});

test('runClaudeExec resolves child proxy env by default and when subagents opt out, using the supplied home', async t => {
  const home = mkdtempSync(join(tmpdir(), 'agy-claude-proxy-home-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const dataDir = join(home, '.gemini', 'antigravity', 'plugin_data', 'agy-powertools');
  mkdirSync(dataDir, { recursive: true });
  const managed = 'http://managed.example:8080';
  const bypass = 'localhost,127.0.0.1,::1';
  const system = 'socks5h://system.example:1080';
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({
    proxyEnabled: true,
    proxyUrl: managed,
    proxyBypass: bypass
  }));
  const observed = [];
  const stop = new Error('spawn captured');
  const readSystemProxies = async () => [{ url: system }];
  const run = (overrides = {}) => runClaudeExec({
    binPath: process.execPath,
    prompt: 'test',
    home,
    env: { PATH: '/usr/bin' },
    readSystemProxies,
    spawnFn: (_command, _args, { env: childEnv }) => { observed.push(childEnv); throw stop; },
    ...overrides
  });
  const optOut = {
    proxyExternalSubagents: false,
    proxyEnabled: true,
    proxyUrl: managed,
    proxyBypass: bypass
  };
  const inherited = {
    HTTP_PROXY: managed,
    HTTPS_PROXY: managed,
    NO_PROXY: bypass,
    AGY_POWERTOOLS_PROXY_SPEC: `${managed}|${bypass}|auto`
  };
  await assert.rejects(run({ proxySettings: null }), /spawn captured/);
  await assert.rejects(run({ proxySettings: { proxyExternalSubagents: true } }), /spawn captured/);
  await assert.rejects(run({ proxySettings: optOut }), /spawn captured/);
  await assert.rejects(run({ env: inherited, proxySettings: optOut }), /spawn captured/);
  const defaults = { PATH: '/usr/bin', NO_COLOR: '1' };
  assert.deepEqual(observed, [
    { ...defaults, HTTP_PROXY: managed, HTTPS_PROXY: managed, NO_PROXY: bypass },
    { ...defaults, HTTP_PROXY: managed, HTTPS_PROXY: managed, NO_PROXY: bypass },
    { ...defaults, ALL_PROXY: system, NO_PROXY: bypass },
    { ALL_PROXY: system, NO_COLOR: '1', NO_PROXY: bypass }
  ]);
});

test('ExternalAgentService forwards home to runClaudeExec for Claude ask and worker delegation', async () => {
  const s = makeSandbox('agy-claude-delegate-home-');
  try {
    createSettingsStore(s.dataDir).set({
      enabled: true,
      externalSubagents: true,
      externalWorkerTarget: 'claude::sonnet',
      externalPermission: 'read-only'
    });
    const calls = [];
    const customHome = join(s.dir, 'custom-home');
    const svc = createExternalAgentService({
      dataDir: s.dataDir,
      home: customHome,
      env: { PATH: '/usr/bin' },
      listCodexModelsFn: async () => ({ available: false }),
      listClaudeModelsFn: async () => ({
        available: true,
        version: '2.1.336',
        source: 'claude-cli',
        path: '/usr/local/bin/claude',
        fromPath: true,
        capabilities: { permissionPromptsNone: true },
        defaultModel: 'sonnet',
        defaultEffort: 'medium',
        models: [
          { model: 'default', isDefault: true, supportedReasoningEfforts: [...CLAUDE_EFFORTS] },
          { model: 'sonnet', isDefault: false, supportedReasoningEfforts: [...CLAUDE_EFFORTS] }
        ]
      }),
      runClaudeExecFn: async opts => {
        calls.push(opts);
        return {
          text: `ok:${opts.prompt}`,
          model: opts.model || 'sonnet',
          claudeSessionId: opts.sessionId || 'claude_sess_delegate',
          usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
          durationMs: 10
        };
      }
    });
    const asked = await svc.ask({ target: 'claude::sonnet', prompt: 'Ask Claude' });
    assert.equal(asked.ok, true, asked.error);
    const worked = await svc.runWorker({ target: 'claude::sonnet', prompt: 'Work with Claude', cwd: s.workspace });
    assert.equal(worked.ok, true, worked.error);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].prompt, 'Ask Claude');
    assert.equal(calls[1].prompt, 'Work with Claude');
    for (const call of calls) {
      assert.equal(call.home, customHome);
      assert.equal(call.proxySettings, null);
    }
  } finally {
    s.clean();
  }
});

test('runClaudeExec enforces stdin-only prompt delivery, env hygiene, stdout line cap, abort/timeout cleanup, and Windows .cmd resolution', async () => {
  const childEnv = buildClaudeChildEnv({
    PATH: '/usr/bin',
    CLAUDECODE: '1',
    CLAUDE_CODE_ENTRYPOINT: 'cli',
    NO_COLOR: '0',
    HOME: '/home/tester'
  });
  assert.equal('CLAUDECODE' in childEnv, false);
  assert.equal('CLAUDE_CODE_ENTRYPOINT' in childEnv, false);
  assert.equal(childEnv.NO_COLOR, '1');
  assert.equal(childEnv.HOME, '/home/tester');

  // 1. Prompt delivered via stdin only (never in argv), Windows .cmd resolves to cli.js with ELECTRON_RUN_AS_NODE=1 & shell=false
  const secretPrompt = '--dangerously-skip-permissions $(rm -rf /) && echo PWNED';
  let receivedStdin = '';
  let capturedSpawn = null;
  const winCmdRes = await runClaudeExec({
    binPath: 'C:\\Users\\demo\\AppData\\Roaming\\npm\\claude.cmd',
    cliVersion: '2.1.336',
    platform: 'win32',
    prompt: secretPrompt,
    permission: 'read-only',
    permissionCeiling: 'read-only',
    isRunnableFn: () => false,
    isExistingFileFn: p => p.endsWith('cli.js'),
    spawnFn: (cmd, args, opts) => {
      capturedSpawn = { cmd, args, opts };
      return makeFakeChild({
        onStdinEnd: (stdinText, child) => {
          receivedStdin = stdinText;
          child.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'safe', usage: { input_tokens: 5, output_tokens: 2 } })}\n`);
          child.stdout.end();
          child.emit('close', 0);
        }
      });
    }
  });
  assert.equal(winCmdRes.text, 'safe');
  assert.equal(receivedStdin, secretPrompt);
  assert.equal(capturedSpawn.cmd, process.execPath);
  assert.ok(capturedSpawn.args[0].endsWith('cli.js'));
  assert.equal(capturedSpawn.opts.shell, false);
  assert.equal(capturedSpawn.opts.env.ELECTRON_RUN_AS_NODE, '1');
  assert.equal(capturedSpawn.args.some(a => a.includes('PWNED') || a.includes('--dangerously-skip-permissions')), false);

  // 2. Per-line stdout byte cap kills process and rejects with claude-output-too-large
  let capKilled = false;
  await assert.rejects(
    () => runClaudeExec({
      binPath: '/usr/local/bin/claude',
      cliVersion: '2.1.336',
      prompt: 'hi',
      permission: 'read-only',
      permissionCeiling: 'read-only',
      maxLineBytes: 128,
      spawnFn: () => makeFakeChild({
        killSpy: () => { capKilled = true; },
        onStdinEnd: (_stdin, child) => {
          child.stdout.write(`${'A'.repeat(200)}\n`);
        }
      })
    }),
    err => err.code === 'claude-output-too-large'
  );
  assert.equal(capKilled, true);

  // 3. AbortSignal kills child cleanly and rejects with ABORT_ERR
  const ac = new AbortController();
  let abortKilled = false;
  await assert.rejects(
    () => runClaudeExec({
      binPath: '/usr/local/bin/claude',
      cliVersion: '2.1.336',
      prompt: 'long task',
      permission: 'read-only',
      permissionCeiling: 'read-only',
      signal: ac.signal,
      spawnFn: () => makeFakeChild({
        killSpy: () => { abortKilled = true; },
        onStdinEnd: () => {
          setTimeout(() => ac.abort(), 15);
        }
      })
    }),
    err => err.code === 'ABORT_ERR'
  );
  assert.equal(abortKilled, true);

  // 3b. Idle timeout kills child cleanly and rejects with TIMEOUT
  let timeoutKilled = false;
  await assert.rejects(
    () => runClaudeExec({
      binPath: '/usr/local/bin/claude',
      cliVersion: '2.1.336',
      prompt: 'stalled task',
      permission: 'read-only',
      permissionCeiling: 'read-only',
      timeoutMs: 5000,
      idleTimeoutMs: 25,
      spawnFn: () => makeFakeChild({
        killSpy: () => { timeoutKilled = true; }
      })
    }),
    err => err.code === 'TIMEOUT'
  );
  assert.equal(timeoutKilled, true);

  // 4. Permission ceiling check inside runClaudeExec rejects escalation
  await assert.rejects(
    () => runClaudeExec({
      binPath: '/usr/local/bin/claude',
      cliVersion: '2.1.336',
      prompt: 'escalate',
      permission: 'full-access',
      permissionCeiling: 'workspace-exec',
      spawnFn: () => { throw new Error('must not spawn on ceiling violation'); }
    }),
    err => err.code === 'unsupported-permission'
  );
});

test('runClaudeExec rejects async spawn errors without exit/close and cleans up timers and abort listener', async () => {
  const makeErrorOnlyChild = () => {
    const child = new EventEmitter();
    child.pid = undefined;
    child.stdin = new PassThrough();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.killed = false;
    child.kill = () => {
      child.killed = true;
      return true;
    };
    return child;
  };

  // 1. ENOENT spawn error with pid undefined rejects promptly via the error event alone
  const ac = new AbortController();
  const enoentChild = makeErrorOnlyChild();
  const startedAt = Date.now();
  await assert.rejects(
    () => runClaudeExec({
      binPath: '/usr/local/bin/claude',
      cliVersion: '2.1.336',
      prompt: 'spawn error',
      permission: 'read-only',
      permissionCeiling: 'read-only',
      timeoutMs: 60_000,
      idleTimeoutMs: 60_000,
      signal: ac.signal,
      spawnFn: () => {
        setImmediate(() => {
          const err = new Error('spawn /usr/local/bin/claude ENOENT');
          err.code = 'ENOENT';
          enoentChild.emit('error', err);
        });
        return enoentChild;
      }
    }),
    err => {
      assert.equal(err.code, 'ENOENT');
      assert.match(err.message, /Claude process error/);
      assert.match(err.message, /ENOENT/);
      return true;
    }
  );
  assert.ok(Date.now() - startedAt < 5000, 'spawn error should reject long before 60s timeouts');
  assert.equal(enoentChild.killed, false);
  // Extra close after rejection and aborting after rejection must be harmless
  assert.doesNotThrow(() => enoentChild.emit('close', null, null));
  assert.doesNotThrow(() => ac.abort());

  // 2. Error without .code falls back to claude-spawn-failed; later close is ignored
  const noCodeChild = makeErrorOnlyChild();
  await assert.rejects(
    () => runClaudeExec({
      binPath: '/usr/local/bin/claude',
      cliVersion: '2.1.336',
      prompt: 'spawn error no code',
      permission: 'read-only',
      permissionCeiling: 'read-only',
      timeoutMs: 60_000,
      idleTimeoutMs: 60_000,
      spawnFn: () => {
        setImmediate(() => noCodeChild.emit('error', new Error('spawn failed without code')));
        return noCodeChild;
      }
    }),
    err => {
      assert.equal(err.code, 'claude-spawn-failed');
      assert.match(err.message, /Claude process error/);
      assert.match(err.message, /spawn failed without code/);
      return true;
    }
  );
  assert.doesNotThrow(() => noCodeChild.emit('close', 0));
});

test('detectClaudeBinary caches probes and listClaudeModels reads Claude settings & capabilities', async () => {
  clearClaudeCaches();
  let execCalls = 0;
  const binPath = process.platform === 'win32' ? 'C:\\tools\\claude.exe' : '/usr/local/bin/claude';
  const env = process.platform === 'win32'
    ? { PATH: 'C:\\tools', CLAUDE_CONFIG_DIR: 'C:\\claude-cfg' }
    : { PATH: '/usr/local/bin', CLAUDE_CONFIG_DIR: '/tmp/claude-cfg' };
  const deps = {
    home: process.platform === 'win32' ? 'C:\\Users\\demo' : '/home/demo',
    env,
    platform: process.platform,
    isRunnableFn: file => file.toLowerCase() === binPath.toLowerCase(),
    execFileFn: async () => {
      execCalls += 1;
      return { stdout: '2.1.336 (Claude Code)\n', stderr: '' };
    },
    readFileFn: () => JSON.stringify({ model: 'claude-sonnet-4-6', effortLevel: 'high' })
  };

  const first = await listClaudeModels(deps);
  assert.equal(first.available, true);
  assert.equal(first.version, '2.1.336');
  assert.equal(first.capabilities.permissionPromptsNone, true);
  assert.equal(first.defaultModel, 'claude-sonnet-4-6');
  assert.equal(first.defaultEffort, 'high');
  assert.deepEqual(first.models.map(m => m.model), ['default', 'opus', 'sonnet', 'haiku', 'claude-sonnet-4-6']);
  assert.deepEqual(first.models[0].supportedReasoningEfforts, [...CLAUDE_EFFORTS]);
  assert.equal(execCalls, 1);

  // Second call hits binary cache
  const cached = await detectClaudeBinary(deps);
  assert.equal(cached.version, '2.1.336');
  assert.equal(execCalls, 1);

  // Force bypasses cache
  await detectClaudeBinary({ ...deps, force: true });
  assert.equal(execCalls, 2);
  clearClaudeCaches();
});

test('ExternalAgentService strictly performs on-demand Claude discovery (0 Claude probes for non-Claude catalog calls)', async () => {
  const s = makeSandbox('agy-claude-ondemand-');
  try {
    createSettingsStore(s.dataDir).set({
      enabled: true,
      externalSubagents: true,
      externalWorkerTarget: '',
      externalPermission: 'workspace-write'
    });
    let claudeProbes = 0;
    let codexProbes = 0;
    const svc = createExternalAgentService({
      dataDir: s.dataDir,
      listCodexModelsFn: async () => {
        codexProbes += 1;
        return { available: true, version: '0.118.0', source: 'cli', path: '/bin/codex', defaultModel: 'gpt-5', defaultEffort: '', models: [] };
      },
      listClaudeModelsFn: async () => {
        claudeProbes += 1;
        return {
          available: true,
          version: '2.1.336',
          source: 'claude-cli',
          path: '/usr/local/bin/claude',
          fromPath: true,
          capabilities: { permissionPromptsNone: true },
          defaultModel: 'sonnet',
          defaultEffort: 'medium',
          models: [
            { model: 'default', isDefault: true, supportedReasoningEfforts: [...CLAUDE_EFFORTS] },
            { model: 'sonnet', isDefault: false, supportedReasoningEfforts: [...CLAUDE_EFFORTS] }
          ]
        };
      }
    });

    // 1. Default listWorkers() & forceCodexCatalog MUST NOT probe Claude CLI!
    const initial = await svc.listWorkers();
    assert.equal(initial.ok, true);
    assert.equal(codexProbes, 1);
    assert.equal(claudeProbes, 0, 'listWorkers() must NEVER probe Claude when target is not claude::*');
    assert.equal(initial.claude.probed, false);
    assert.equal(initial.claude.available, false);

    const codexRefresh = await svc.listWorkers({ forceCodexCatalog: true });
    assert.equal(codexRefresh.ok, true);
    assert.equal(claudeProbes, 0, 'forceCodexCatalog must NEVER probe Claude');
    assert.equal(codexRefresh.claude.probed, false);

    // 2. Explicit includeClaudeCatalog / forceClaudeCatalog / forceCatalog probes Claude on demand
    const inspected = await svc.listWorkers({ includeClaudeCatalog: true });
    assert.equal(claudeProbes, 1);
    assert.equal(inspected.claude.probed, true);
    assert.equal(inspected.claude.available, true);
    assert.equal(inspected.claude.version, '2.1.336');
    assert.equal(inspected.claude.capabilities.permissionPromptsNone, true);

    const forced = await svc.listWorkers({ forceCatalog: true });
    assert.equal(claudeProbes, 2);
    assert.equal(forced.claude.probed, true);

    // 3. When user selects a claude::* target in settings, listWorkers() probes Claude cleanly
    createSettingsStore(s.dataDir).set({ externalWorkerTarget: 'claude::sonnet' });
    const configuredClaude = await svc.listWorkers();
    assert.equal(claudeProbes, 3);
    assert.equal(configuredClaude.claude.probed, true);
    assert.equal(parseExternalTarget('claude::sonnet').kind, 'claude');

    // 4. ask() targeting claude::* passes read-only ceiling & ephemeral=true when requested
    const askCalls = [];
    const askSvc = createExternalAgentService({
      dataDir: s.dataDir,
      listClaudeModelsFn: async () => ({
        available: true,
        version: '2.1.336',
        source: 'claude-cli',
        path: '/usr/local/bin/claude',
        fromPath: true,
        capabilities: { permissionPromptsNone: true },
        defaultModel: 'sonnet',
        defaultEffort: '',
        models: [{ model: 'sonnet', isDefault: false, supportedReasoningEfforts: [...CLAUDE_EFFORTS] }]
      }),
      runClaudeExecFn: async opts => {
        askCalls.push(opts);
        return {
          text: 'claude ask answer',
          model: 'claude-sonnet-4-6',
          claudeSessionId: opts.ephemeral ? '' : 'sess_ask_1',
          usage: { inputTokens: 20, outputTokens: 10, totalTokens: 30 },
          durationMs: 80
        };
      }
    });
    const askRes = await askSvc.ask({ target: 'claude::sonnet', prompt: 'Explain this', ephemeral: true });
    assert.equal(askRes.ok, true);
    assert.equal(askRes.backend, 'claude');
    assert.equal(askRes.text, 'claude ask answer');
    assert.equal(askRes.ephemeral, true);
    assert.equal(askRes.claudeSessionId, '');
    assert.equal(askCalls[0].permission, 'read-only');
    assert.equal(askCalls[0].permissionCeiling, 'read-only');
    assert.equal(askCalls[0].ephemeral, true);
  } finally {
    s.clean();
  }
});

test('ExternalAgentService enforces consistent ephemeral:true contract on Claude CLI and Powertools local disk records', async () => {
  const s = makeSandbox('agy-claude-ephemeral-');
  try {
    createSettingsStore(s.dataDir).set({
      enabled: true,
      externalSubagents: true,
      externalWorkerTarget: 'claude::sonnet',
      externalPermission: 'workspace-write'
    });
    const execCalls = [];
    const svc = createExternalAgentService({
      dataDir: s.dataDir,
      listClaudeModelsFn: async () => ({
        available: true,
        version: '2.1.336',
        source: 'claude-cli',
        path: '/usr/local/bin/claude',
        fromPath: true,
        capabilities: { permissionPromptsNone: true },
        defaultModel: 'sonnet',
        defaultEffort: '',
        models: [{ model: 'sonnet', isDefault: false, supportedReasoningEfforts: [...CLAUDE_EFFORTS] }]
      }),
      runClaudeExecFn: async opts => {
        execCalls.push(opts);
        opts.onProgress?.({
          phase: 'answering',
          eventType: 'assistant',
          step: 1,
          steps: [{ index: 1, thinking: 'SECRET_THINKING_999', text: 'SECRET_ANSWER_888' }],
          text: 'SECRET_ANSWER_888',
          model: 'claude-sonnet-4-6',
          claudeSessionId: opts.ephemeral ? '' : 'claude_sess_real',
          usage: { inputTokens: 200, outputTokens: 50, cachedInputTokens: 0, totalTokens: 250 }
        });
        return {
          phase: 'completed',
          eventType: 'result',
          step: 1,
          steps: [{ index: 1, thinking: 'SECRET_THINKING_999', text: 'SECRET_ANSWER_888' }],
          text: 'SECRET_ANSWER_888',
          model: 'claude-sonnet-4-6',
          claudeSessionId: opts.ephemeral ? '' : 'claude_sess_real',
          resumeCommand: opts.ephemeral ? '' : 'claude --resume claude_sess_real',
          usage: { inputTokens: 200, outputTokens: 50, cachedInputTokens: 0, totalTokens: 250 },
          touchedFiles: [],
          durationMs: 420
        };
      }
    });

    const res = await svc.runWorker({
      target: 'claude::sonnet',
      cwd: s.workspace,
      prompt: 'TOP_SECRET_PROMPT_777',
      permission: 'read-only',
      ephemeral: true
    });
    assert.equal(res.ok, true);
    assert.equal(res.backend, 'claude');
    assert.equal(res.ephemeral, true);
    assert.equal(res.resumable, false);
    assert.equal(res.claudeSessionId, '');
    assert.equal(res.resumeCommand, '');
    assert.equal(res.text, 'SECRET_ANSWER_888');
    assert.equal(execCalls.length, 1);
    assert.equal(execCalls[0].ephemeral, true);

    // Verify persisted session & live JSON on disk contain ZERO prompt/steps/thinking/output body!
    const sessionRaw = readFileSync(join(s.dataDir, 'external-workers', 'sessions', `${res.sessionId}.json`), 'utf8');
    const liveRaw = readFileSync(join(s.dataDir, 'external-workers', 'live-status', `${res.sessionId}.json`), 'utf8');
    for (const [label, raw] of [['session', sessionRaw], ['live', liveRaw]]) {
      assert.equal(raw.includes('TOP_SECRET_PROMPT_777'), false, `${label} record must omit prompt when ephemeral=true`);
      assert.equal(raw.includes('SECRET_THINKING_999'), false, `${label} record must omit step thinking when ephemeral=true`);
      assert.equal(raw.includes('SECRET_ANSWER_888'), false, `${label} record must omit answer body when ephemeral=true`);
      assert.equal(raw.includes('claude_sess_real'), false, `${label} record must omit claudeSessionId when ephemeral=true`);
    }
    const sessionJson = JSON.parse(sessionRaw);
    const liveJson = JSON.parse(liveRaw);
    assert.equal(sessionJson.ephemeral, true);
    assert.equal(sessionJson.resumable, false);
    assert.deepEqual(sessionJson.turns, []);
    assert.equal(sessionJson.claudeSessionId, '');
    assert.equal(sessionJson.resumeCommand, '');
    assert.equal(liveJson.summary || '', '');

    // Attempting to resume an ephemeral session fails cleanly
    const resumed = await svc.continueWorker({
      sessionId: res.sessionId,
      prompt: 'Can we continue?'
    });
    assert.equal(resumed.ok, false);
    assert.equal(resumed.code, 'ephemeral-session-not-resumable');
  } finally {
    s.clean();
  }
});

test('ExternalAgentService enforces permission ceiling on initial run + resume and downgrades Claude full-access on resume unless explicitly re-requested', async () => {
  const s = makeSandbox('agy-claude-perm-');
  try {
    const store = createSettingsStore(s.dataDir);
    store.set({
      enabled: true,
      externalSubagents: true,
      externalWorkerTarget: 'claude::opus',
      externalPermission: 'full-access'
    });
    const execCalls = [];
    const svc = createExternalAgentService({
      dataDir: s.dataDir,
      listClaudeModelsFn: async () => ({
        available: true,
        version: '2.1.336',
        source: 'claude-cli',
        path: '/usr/local/bin/claude',
        fromPath: true,
        capabilities: { permissionPromptsNone: true },
        defaultModel: 'opus',
        defaultEffort: '',
        models: [{ model: 'opus', isDefault: false, supportedReasoningEfforts: [...CLAUDE_EFFORTS] }]
      }),
      runClaudeExecFn: async opts => {
        execCalls.push({ permission: opts.permission, permissionCeiling: opts.permissionCeiling, sessionId: opts.sessionId });
        return {
          phase: 'completed',
          eventType: 'result',
          step: 1,
          steps: [],
          text: 'done',
          model: 'claude-opus-4-6',
          claudeSessionId: 'claude_sess_perm_1',
          resumeCommand: 'claude --resume claude_sess_perm_1',
          usage: { inputTokens: 50, outputTokens: 10, totalTokens: 60 },
          touchedFiles: [],
          durationMs: 120
        };
      }
    });

    // 1. Omitted permission with full-access ceiling defaults down to workspace-write (explicit gating!)
    const implicitRun = await svc.runWorker({
      target: 'claude::opus',
      cwd: s.workspace,
      prompt: 'Check files'
    });
    assert.equal(implicitRun.ok, true);
    assert.equal(implicitRun.effectivePermission, 'workspace-write');
    assert.equal(execCalls.at(-1).permission, 'workspace-write');
    assert.equal(execCalls.at(-1).permissionCeiling, 'full-access');

    // 2. Explicit full-access succeeds when user ceiling is full-access
    const fullRun = await svc.runWorker({
      target: 'claude::opus',
      cwd: s.workspace,
      prompt: 'Run unrestricted task',
      permission: 'full-access'
    });
    assert.equal(fullRun.ok, true);
    assert.equal(fullRun.effectivePermission, 'full-access');
    assert.equal(fullRun.permissionClamped, false);
    assert.equal(execCalls.at(-1).permission, 'full-access');

    // 3. Resuming WITHOUT explicit permission automatically downgrades from full-access to workspace-write!
    const defaultResume = await svc.continueWorker({
      sessionId: fullRun.sessionId,
      prompt: 'Follow-up check'
    });
    assert.equal(defaultResume.ok, true);
    assert.equal(defaultResume.effectivePermission, 'workspace-write');
    assert.equal(defaultResume.permissionClamped, true);
    assert.equal(execCalls.at(-1).permission, 'workspace-write');
    assert.equal(execCalls.at(-1).sessionId, 'claude_sess_perm_1');

    // 4. Explicitly re-requesting full-access works while user ceiling is still full-access
    const explicitFullResume = await svc.continueWorker({
      sessionId: fullRun.sessionId,
      prompt: 'Explicit full-access follow-up',
      permission: 'full-access'
    });
    assert.equal(explicitFullResume.ok, true);
    assert.equal(explicitFullResume.effectivePermission, 'full-access');
    assert.equal(explicitFullResume.permissionClamped, false);
    assert.equal(execCalls.at(-1).permission, 'full-access');

    // 5. Lowering user externalPermission ceiling clamps even explicit full-access on resume
    store.set({ externalPermission: 'read-only' });
    const clampedResume = await svc.continueWorker({
      sessionId: fullRun.sessionId,
      prompt: 'Try escalating after ceiling lowered',
      permission: 'full-access'
    });
    assert.equal(clampedResume.ok, true);
    assert.equal(clampedResume.effectivePermission, 'read-only');
    assert.equal(clampedResume.permissionClamped, true);
    assert.equal(execCalls.at(-1).permission, 'read-only');
    assert.equal(execCalls.at(-1).permissionCeiling, 'read-only');
  } finally {
    s.clean();
  }
});

test('UnifiedModelPicker integrates Claude Code ONLY for External Subagents, probes on demand, shows honest MCP/hooks & version warnings, and renders 13 languages without middle dots', async () => {
  const listCalls = [];
  const changes = [];
  const providers = [{ id: 'prov-relay', name: 'OpenAI Relay', protocol: 'openai', models: ['gpt-5-mini'] }];
  const ui = createPanelsHarness(
    {
      language: 'zh-CN',
      externalSubagents: true,
      externalWorkerTarget: '',
      externalPermission: 'workspace-exec',
      betaThinkingTranslate: true,
      betaThinkingEngine: 'ai',
      betaComposerPredict: true,
      betaPromptEnhance: true
    },
    {
      providers,
      onChange: patch => changes.push(patch),
      listExternalWorkers: async opts => {
        listCalls.push({ ...(opts || {}) });
        const includeClaude = Boolean(opts?.includeClaudeCatalog || opts?.forceClaudeCatalog || opts?.forceCatalog);
        return {
          ok: true,
          enabled: true,
          codex: {
            available: true,
            version: '0.118.0',
            source: 'cli',
            defaultModel: 'gpt-5',
            defaultEffort: 'medium',
            models: [{ model: 'default', isDefault: true, supportedReasoningEfforts: ['low', 'medium', 'high'] }]
          },
          claude: includeClaude
            ? {
                available: true,
                probed: true,
                version: '2.1.250',
                source: 'claude-cli',
                capabilities: { permissionPromptsNone: false },
                defaultModel: 'sonnet',
                defaultEffort: 'medium',
                models: [
                  { model: 'default', isDefault: true, supportedReasoningEfforts: [...CLAUDE_EFFORTS] },
                  { model: 'opus', isDefault: false, supportedReasoningEfforts: [...CLAUDE_EFFORTS] },
                  { model: 'sonnet', isDefault: false, supportedReasoningEfforts: [...CLAUDE_EFFORTS] },
                  { model: 'haiku', isDefault: false, supportedReasoningEfforts: [...CLAUDE_EFFORTS] }
                ]
              }
            : { available: false, probed: false, version: '', source: '', capabilities: { permissionPromptsNone: false }, defaultModel: '', defaultEffort: '', models: [] },
          providers
        };
      }
    }
  );

  try {
    // 1. Open Advanced tab -> initial catalog load does NOT probe Claude when target is ''
    let tree = ui.renderSettings();
    ui.find(tree, 'agy-settings-cat-beta').props.onClick();
    tree = ui.renderSettings();
    await ui.flushEffects();
    tree = ui.renderSettings();
    assert.equal(listCalls.length, 1);
    assert.equal(Boolean(listCalls[0].includeClaudeCatalog), false);
    assert.equal(Boolean(listCalls[0].forceClaudeCatalog), false);

    // 2. API-only pickers (Translation / Predict / Enhance) MUST NEVER expose Claude Code rail!
    ui.find(tree, 'agy-model-assign-trigger-translate').props.onClick();
    tree = ui.renderSettings();
    const translatePicker = ui.find(tree, 'agy-model-assign-picker-translate');
    assert.ok(translatePicker);
    assert.equal(ui.find(translatePicker, 'agy-ext-picker-rail-claude'), null, 'Translation picker must stay API-only');
    assert.equal(ui.find(translatePicker, 'agy-ext-picker-rail-codex'), null, 'Translation picker must stay API-only');
    // Also check Predict and Enhance pickers stay API-only
    for (const slot of ['predict', 'enhance']) {
      ui.find(tree, `agy-model-assign-trigger-${slot}`).props.onClick();
      tree = ui.renderSettings();
      const slotPicker = ui.find(tree, `agy-model-assign-picker-${slot}`);
      assert.ok(slotPicker, `${slot} picker must open`);
      assert.equal(ui.find(slotPicker, 'agy-ext-picker-rail-claude'), null, `${slot} picker must stay API-only`);
      assert.equal(ui.find(slotPicker, 'agy-ext-picker-rail-codex'), null, `${slot} picker must stay API-only`);
    }

    // 3. External Subagents UnifiedModelPicker exposes Claude Code rail alongside Codex & Custom Providers
    const drawer = ui.find(tree, 'agy-setting-row-externalSubagentsOptions');
    ui.find(drawer, 'agy-setting-externalWorkerTarget').props.onClick();
    tree = ui.renderSettings();
    let picker = ui.find(tree, 'agy-external-target-picker');
    assert.ok(ui.find(picker, 'agy-ext-picker-rail-codex'));
    assert.ok(ui.find(picker, 'agy-ext-picker-rail-claude'));
    assert.equal(ui.find(picker, 'agy-ext-picker-rail-codex').props['data-pt-tip'], 'Codex CLI');
    assert.equal(ui.find(picker, 'agy-ext-picker-rail-claude').props['data-pt-tip'], 'Claude Code');

    // Clicking Refresh on Codex rail probes ONLY Codex (never Claude!)
    ui.find(picker, 'agy-ext-picker-rail-codex').props.onClick();
    tree = ui.renderSettings();
    picker = ui.find(tree, 'agy-external-target-picker');
    assert.equal(ui.collectText(ui.find(picker, 'agy-ext-picker-section-codex')).trim(), 'Codex CLI');
    ui.find(picker, 'agy-ext-catalog-refresh').props.onClick();
    await new Promise(r => setImmediate(r));
    assert.deepEqual(listCalls.at(-1), { forceCodexCatalog: true });

    // 4. Clicking Claude rail triggers on-demand Claude discovery
    ui.find(picker, 'agy-ext-picker-rail-claude').props.onClick();
    await new Promise(r => setImmediate(r));
    tree = ui.renderSettings();
    assert.equal(listCalls.at(-1).includeClaudeCatalog, true);
    picker = ui.find(tree, 'agy-external-target-picker');
    const claudeSec = ui.find(picker, 'agy-ext-picker-section-claude');
    assert.ok(claudeSec);
    assert.equal(ui.collectText(claudeSec).trim(), 'Claude Code');
    assert.equal(ui.find(picker, 'agy-ext-picker-rail-claude').props['data-pt-tip'], 'Claude Code');
    assert.ok(ui.find(picker, 'agy-setting-externalWorkerTarget-option-claude::default'));
    assert.ok(ui.find(picker, 'agy-setting-externalWorkerTarget-option-claude::sonnet'));
    // Honest disclosure about local MCP servers & hooks appears inside picker
    const pickerNote = ui.find(picker, 'agy-ext-picker-claude-notice');
    assert.ok(pickerNote, 'Honest local MCP/hooks disclosure must render in Claude picker');
    assert.match(ui.collectText(pickerNote), /MCP/);

    // 5. Selecting claude::sonnet updates target, reveals Claude efforts, honest permission note, and < 2.1.259 workspace-exec warning!
    ui.find(picker, 'agy-setting-externalWorkerTarget-option-claude::sonnet').props.onClick();
    assert.equal(changes.at(-1).externalWorkerTarget, 'claude::sonnet');
    tree = ui.renderSettings();
    await ui.flushEffects();
    tree = ui.renderSettings();
    const versionWarn = ui.find(tree, 'agy-setting-externalPermission-claude-version-warning');
    assert.ok(versionWarn, '< 2.1.259 warning must appear when permission is workspace-exec');
    assert.match(ui.collectText(versionWarn), /2\.1\.259/);
    const permNote = ui.find(tree, 'agy-setting-externalPermission-claude-note');
    assert.ok(permNote, 'Honest local MCP/hooks permission hint must render for claude::* targets');
    picker = ui.find(tree, 'agy-external-target-picker');
    for (const lvl of CLAUDE_EFFORTS) {
      assert.ok(ui.find(picker, `agy-setting-externalWorkerEffort-${lvl}`), `Claude effort ${lvl} must render`);
    }
    ui.find(picker, 'agy-setting-externalWorkerEffort-high').props.onClick();
    assert.deepEqual({ ...changes.at(-1) }, { externalWorkerEffort: 'high', externalClaudeEffort: 'high' });

    // 6. All 13 languages render Claude picker + version warning + MCP notice with ZERO forbidden middle dots!
    for (const lang of SUPPORTED_LANGUAGES) {
      ui.setLanguage(lang);
      const langTree = ui.renderSettings();
      const textOut = ui.collectText(langTree);
      assert.equal(FORBIDDEN_DOT_RE.test(textOut), false, `Forbidden middle dot found in External Subagents UI for locale ${lang}`);
      assert.ok(ui.find(langTree, 'agy-setting-externalPermission-claude-note'), `Claude MCP note missing for locale ${lang}`);
      assert.ok(ui.find(langTree, 'agy-setting-externalPermission-claude-version-warning'), `Claude version warning missing for locale ${lang}`);
    }
  } finally {
    ui.dispose();
  }
});

test('PR 1: Claude settings preferences, multi-model 1M window inference, compact env vars, compact_boundary, and input-only usedTokens', async () => {
  const openedPaths = [];
  const fakeSettings = JSON.stringify({
    model: 'claude-opus-5-5',
    effortLevel: 'high',
    autoCompactEnabled: true,
    modelSettings: {
      'claude-opus-5-5': { effortLevel: 'max', autoCompactWindow: 700_000 },
      'claude-sonnet-4-6': { autoCompactWindow: '500k' }
    }
  });
  const readFileFn = path => {
    openedPaths.push(String(path));
    if (String(path).endsWith('settings.json')) return fakeSettings;
    throw new Error('must not open ' + path);
  };

  const prefs = readClaudeSettingsPreferences({ home: '/fake/home', env: {}, readFileFn });
  assert.equal(prefs.defaultModel, 'claude-opus-5-5');
  assert.equal(prefs.autoCompactEnabled, true);
  assert.equal(prefs.modelSettings['claude-opus-5-5'].autoCompactWindow, 700_000);
  assert.equal(prefs.modelSettings['claude-sonnet-4-6'].autoCompactWindow, 500_000);
  assert.equal(openedPaths.every(p => p.endsWith('settings.json')), true);

  clearClaudeCaches();
  const catalog = await listClaudeModels({
    home: '/fake/home',
    env: {},
    readFileFn,
    isRunnableFn: () => true,
    execFileFn: async () => ({ stdout: '2.1.300 (Claude Code)\n', stderr: '' })
  });
  assert.equal(catalog.autoCompactEnabled, true);
  const opusEntry = catalog.models.find(m => m.model === 'claude-opus-5-5');
  assert.ok(opusEntry);
  assert.equal(opusEntry.defaultEffort, 'max');
  assert.equal(opusEntry.autoCompactWindow, 700_000);

  // Disabled auto-compact preference and env vars
  assert.deepEqual(
    resolveClaudeAutoCompactConfig({
      activeModel: 'claude-opus-5-5',
      maxTokens: 1_000_000,
      env: { DISABLE_AUTO_COMPACT: '1' },
      preferences: prefs
    }),
    { autoCompactTokens: null, autoCompactDisabled: true }
  );
  assert.deepEqual(
    resolveClaudeAutoCompactConfig({
      activeModel: 'claude-opus-5-5',
      maxTokens: 1_000_000,
      env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '650k' },
      preferences: prefs
    }),
    { autoCompactTokens: 650_000, configuredWindow: 650_000, autoCompactDisabled: false }
  );
  assert.deepEqual(
    resolveClaudeAutoCompactConfig({
      activeModel: 'unknown-model',
      maxTokens: 1_000_000,
      env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '80' },
      preferences: { defaultModel: '', defaultEffort: '', autoCompactEnabled: true, modelSettings: {} }
    }),
    { autoCompactTokens: 800_000, configuredWindow: null, autoCompactDisabled: false }
  );

  // Multi-model modelUsage selects main model (1M), not nested haiku (200k)
  assert.equal(
    resolveClaudeModelUsageWindow({
      'claude-opus-5-5[1m]': { contextWindow: 1_000_000, inputTokens: 120_000 },
      'claude-haiku-4-5': { contextWindow: 200_000, inputTokens: 5_000 }
    }, 'claude-opus-5-5', 'opus'),
    1_000_000
  );

  // Mid-run 1M inference from autoCompactWindow (700k > 200k estimate) + compact_boundary + compacting status + input-only usedTokens
  const runEvents = events => runClaudeExec({
    binPath: process.execPath,
    cliVersion: '2.1.300',
    prompt: 'check compact',
    model: 'claude-opus-5-5',
    home: '/fake/home',
    env: {},
    readFileFn,
    isRunnableFn: () => true,
    spawnFn: () => makeFakeChild({
      onStdinEnd: (_body, child) => {
        for (const ev of events) child.stdout.write(JSON.stringify(ev) + '\n');
        child.stdout.end();
        child.emit('close', 0);
      }
    })
  });

  const progressPhases = [];
  const resConfig = await runClaudeExec({
    binPath: process.execPath,
    cliVersion: '2.1.300',
    prompt: 'check config 1m',
    model: 'claude-opus-5-5',
    home: '/fake/home',
    env: {},
    readFileFn,
    isRunnableFn: () => true,
    onProgress: s => progressPhases.push(s.phase),
    spawnFn: () => makeFakeChild({
      onStdinEnd: (_body, child) => {
        child.stdout.write(JSON.stringify({ type: 'system', subtype: 'init', session_id: 's_cfg_1', model: 'claude-opus-5-5' }) + '\n');
        child.stdout.write(JSON.stringify({ type: 'system', subtype: 'status', status: 'compacting', session_id: 's_cfg_1' }) + '\n');
        child.stdout.write(JSON.stringify({ type: 'system', subtype: 'compact_boundary', session_id: 's_cfg_1' }) + '\n');
        child.stdout.write(JSON.stringify({
          type: 'assistant',
          session_id: 's_cfg_1',
          message: { id: 'm1', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 100_000, output_tokens: 10_000 } }
        }) + '\n');
        child.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', session_id: 's_cfg_1', result: 'ok', duration_ms: 100 }) + '\n');
        child.stdout.end();
        child.emit('close', 0);
      }
    })
  });
  assert.equal(progressPhases.includes('compacting'), true);
  assert.equal(resConfig.contextWindow.maxTokens, 1_000_000);
  assert.equal(resConfig.contextWindow.maxSource, 'estimate');
  assert.equal(resConfig.contextWindow.usedTokens, 100_000);
  assert.equal(resConfig.contextWindow.autoCompactTokens, 700_000);
  assert.equal(resConfig.contextWindow.compactionCount, 1);

  const resKnown = await runClaudeExec({
    binPath: process.execPath,
    cliVersion: '2.1.300',
    prompt: 'check known runtime',
    model: 'claude-sonnet-4-5',
    knownContextWindow: 1_000_000,
    knownContextWindowSource: 'runtime',
    home: '/fake/home',
    env: {},
    readFileFn: () => '{}',
    isRunnableFn: () => true,
    spawnFn: () => makeFakeChild({
      onStdinEnd: (_body, child) => {
        child.stdout.write(JSON.stringify({
          type: 'assistant',
          session_id: 's_known_1',
          message: { id: 'm1', model: 'claude-sonnet-4-5', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 50_000, output_tokens: 5_000 } }
        }) + '\n');
        child.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', session_id: 's_known_1', result: 'ok', duration_ms: 100 }) + '\n');
        child.stdout.end();
        child.emit('close', 0);
      }
    })
  });
  assert.equal(resKnown.contextWindow.maxTokens, 1_000_000);
  assert.equal(resKnown.contextWindow.maxSource, 'runtime');
  assert.equal(resKnown.contextWindow.usedTokens, 50_000);
  const resBracket = await runEvents([
    { type: 'system', subtype: 'init', session_id: 's_br_1', model: 'claude-opus-5-5[1m]' },
    { type: 'assistant', session_id: 's_br_1', message: { id: 'm1', model: 'claude-opus-5-5[1m]', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 80_000, output_tokens: 1_000 } } },
    { type: 'result', subtype: 'success', session_id: 's_br_1', result: 'ok', duration_ms: 100 }
  ]);
  assert.equal(resBracket.contextWindow.maxTokens, 1_000_000);
  assert.equal(resBracket.contextWindow.usedTokens, 80_000);

  // DISABLE_AUTO_COMPACT=0 explicitly overrides autoCompactEnabled: false in settings.json
  assert.deepEqual(
    resolveClaudeAutoCompactConfig({
      activeModel: 'claude-opus-5-5',
      maxTokens: 1_000_000,
      env: { DISABLE_AUTO_COMPACT: '0' },
      preferences: { ...prefs, autoCompactEnabled: false }
    }),
    { autoCompactTokens: 700_000, configuredWindow: 700_000, autoCompactDisabled: false }
  );

  // Rules from the Claude Code docs: the percentage applies to the compact window, 100K is the minimum,
  // a window for all models applies when the model has none, and DISABLE_COMPACT also stops auto-compact.
  const compact = (env, preferences, activeModel = 'claude-sonnet-5', maxTokens = 1_000_000) => resolveClaudeAutoCompactConfig({ activeModel, maxTokens, env, preferences });
  assert.equal(compact({ CLAUDE_CODE_AUTO_COMPACT_WINDOW: '500k', CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '50' }, prefs).autoCompactTokens, 250_000);
  assert.equal(compact({ CLAUDE_CODE_AUTO_COMPACT_WINDOW: '50000' }, prefs).autoCompactTokens, 100_000);
  assert.equal(compact({}, { ...prefs, autoCompactWindow: 300_000 }).autoCompactTokens, 300_000);
  assert.equal(compact({}, { ...prefs, autoCompactWindow: 300_000 }, 'claude-opus-5-5').autoCompactTokens, 700_000);
  assert.equal(compact({ DISABLE_COMPACT: '1' }, prefs).autoCompactDisabled, true);
  assert.equal(readClaudeSettingsPreferences({ home: '/fake/home', env: {}, readFileFn: () => '{"autoCompactWindow":300000}' }).autoCompactWindow, 300_000);

  // Newer models have a native 1M window; older ones and sessions with 1M turned off keep 200K.
  for (const [model, env, expected] of [
    ['claude-sonnet-5', {}, 1_000_000], ['claude-haiku-5-5', {}, 1_000_000], ['claude-fable-5-2', {}, 1_000_000], ['claude-opus-4-7', {}, 1_000_000],
    ['claude-opus-4-20250514', {}, 200_000], ['claude-sonnet-4-6', {}, 200_000], ['claude-sonnet-5', { CLAUDE_CODE_DISABLE_1M_CONTEXT: '1' }, 200_000]
  ]) {
    const res = await runClaudeExec({
      binPath: process.execPath, cliVersion: '2.1.300', prompt: 'window', model, home: '/fake/home', env, readFileFn: () => '{}', isRunnableFn: () => true,
      spawnFn: () => makeFakeChild({
        onStdinEnd: (_body, child) => {
          child.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', session_id: 's_native', result: 'ok', duration_ms: 100 }) + '\n');
          child.stdout.end();
          child.emit('close', 0);
        }
      })
    });
    assert.equal(res.contextWindow.maxTokens, expected, model);
  }

  // Global CLAUDE_CODE_AUTO_COMPACT_WINDOW=700k must NOT inflate haiku to 1M
  const resHaiku = await runClaudeExec({
    binPath: process.execPath,
    cliVersion: '2.1.300',
    prompt: 'check haiku',
    model: 'haiku',
    home: '/fake/home',
    env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '700k' },
    readFileFn: () => '{}',
    isRunnableFn: () => true,
    spawnFn: () => makeFakeChild({
      onStdinEnd: (_body, child) => {
        child.stdout.write(JSON.stringify({
          type: 'assistant',
          session_id: 's_haiku_1',
          message: { id: 'm1', model: 'claude-haiku-4-5', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 10_000, output_tokens: 200 } }
        }) + '\n');
        child.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', session_id: 's_haiku_1', result: 'ok', duration_ms: 50 }) + '\n');
        child.stdout.end();
        child.emit('close', 0);
      }
    })
  });
  assert.equal(resHaiku.contextWindow.maxTokens, 200_000);
  assert.equal(resHaiku.contextWindow.maxSource, 'estimate');
  assert.equal(resHaiku.contextWindow.autoCompactTokens, undefined);

  // Empty requested model ('default') inherits [1m] suffix from settings.json defaultModel before result.modelUsage
  const resDefault1M = await runClaudeExec({
    binPath: process.execPath,
    cliVersion: '2.1.300',
    prompt: 'check default 1m',
    model: '',
    home: '/fake/home',
    env: {},
    readFileFn: () => JSON.stringify({ model: 'claude-opus-4-6[1m]' }),
    isRunnableFn: () => true,
    spawnFn: () => makeFakeChild({
      onStdinEnd: (_body, child) => {
        child.stdout.write(JSON.stringify({
          type: 'assistant',
          session_id: 's_def_1m',
          message: { id: 'm1', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 40_000, output_tokens: 500 } }
        }) + '\n');
        child.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', session_id: 's_def_1m', result: 'ok', duration_ms: 50 }) + '\n');
        child.stdout.end();
        child.emit('close', 0);
      }
    })
  });
  assert.equal(resDefault1M.contextWindow.maxTokens, 1_000_000);
  assert.equal(resDefault1M.contextWindow.usedTokens, 40_000);
});

test('PR 1: SubagentWorkspaceView renders compact tick, Auto-compact row, compaction badge, alert ring color, #871 unknown compatibility, and compacting phase', () => {
  const runningCompactDetail = {
    sessionId: 'sub_compact_1',
    parentConversationId: 'conv-1',
    role: 'Claude 1M Worker',
    model: 'claude-opus-5-5',
    status: 'running',
    phase: 'compacting',
    usage: { inputTokens: 580_000, outputTokens: 2_000, totalTokens: 582_000 },
    contextWindow: {
      usedTokens: 580_000,
      maxTokens: 1_000_000,
      usedPercent: 58,
      cachedTokens: 400_000,
      newInputTokens: 180_000,
      autoCompactTokens: 700_000,
      compactionCount: 2,
      maxSource: 'runtime',
      usageSource: 'reported'
    },
    turns: [{ prompt: 'Refactor module', steps: [] }]
  };
  let activeDetail = runningCompactDetail;
  const ui = createPanelsHarness(
    { language: 'zh-CN', externalSubagents: true },
    {
      initialExternalWorkers: {
        active: [{ sessionId: 'sub_compact_1', role: 'Claude 1M Worker', status: 'running', phase: 'compacting', parentConversationId: 'conv-1', contextWindow: runningCompactDetail.contextWindow }],
        recent: [],
        totalActiveCount: 1,
        totalRecentCount: 0
      },
      externalWorkerDetail: id => (id === 'sub_compact_1' ? activeDetail : null),
      getExternalWorkerStatus: async () => ({ ok: true, active: [], recent: [] }),
      getExternalWorkerDetail: async id => ({ ok: true, session: id === 'sub_compact_1' ? activeDetail : null })
    }
  );
  try {
    const childText = node => {
      if (node == null || typeof node === 'boolean') return '';
      if (typeof node === 'string' || typeof node === 'number') return String(node);
      if (Array.isArray(node)) return node.map(childText).join('');
      return childText(node.children);
    };
    let wsTree = ui.renderSubagentWorkspace({ initialSessionId: 'sub_compact_1' });
    assert.equal(childText(ui.find(wsTree, 'agy-subws-live-status')).trim(), '正在压缩上下文…');
    // Alert color: 580k / 700k = 82.9% >= 80% -> var(--error), even though 58% < 60%!
    const trigger = ui.find(wsTree, 'agy-ext-subagent-ctx-trigger');
    assert.ok(trigger);
    assert.equal(trigger.props.style.color, 'var(--error)');

    trigger.props.onClick();
    wsTree = ui.renderSubagentWorkspace({ initialSessionId: 'sub_compact_1' });
    const popover = ui.find(wsTree, 'agy-ext-subagent-ctx-popover');
    assert.ok(popover);
    assert.ok(ui.find(popover, 'agy-ext-ctx-compact-tick'));
    assert.ok(ui.find(popover, 'agy-ext-ctx-row-compact'));
    const badge = ui.find(popover, 'agy-ext-compact-count-badge');
    assert.ok(badge);
    assert.equal(childText(badge).trim(), '已压缩 2 次');

    // English labels
    ui.setLanguage('en');
    wsTree = ui.renderSubagentWorkspace({ initialSessionId: 'sub_compact_1' });
    assert.equal(childText(ui.find(wsTree, 'agy-subws-live-status')).trim(), 'Compacting context…');
    assert.equal(childText(ui.find(wsTree, 'agy-ext-compact-count-badge')).trim(), 'Compacted 2x');

    // #871 unknown usage compatibility: preserves Auto-compact row & tick, omits used row
    activeDetail = {
      ...runningCompactDetail,
      contextWindow: {
        usedTokens: 0,
        maxTokens: 1_000_000,
        usedPercent: 0,
        usageSource: 'unavailable',
        autoCompactTokens: 700_000
      }
    };
    const unknownUi = createPanelsHarness(
      { language: 'en', externalSubagents: true },
      {
        initialExternalWorkers: {
          active: [{ sessionId: 'sub_compact_1', role: 'Claude 1M Worker', status: 'running', phase: 'thinking', parentConversationId: 'conv-1', contextWindow: activeDetail.contextWindow }],
          recent: [],
          totalActiveCount: 1,
          totalRecentCount: 0
        },
        externalWorkerDetail: id => (id === 'sub_compact_1' ? activeDetail : null),
        getExternalWorkerStatus: async () => ({ ok: true, active: [], recent: [] }),
        getExternalWorkerDetail: async id => ({ ok: true, session: id === 'sub_compact_1' ? activeDetail : null })
      }
    );
    try {
      let unknownTree = unknownUi.renderSubagentWorkspace({ initialSessionId: 'sub_compact_1' });
      unknownUi.find(unknownTree, 'agy-ext-subagent-ctx-trigger').props.onClick();
      unknownTree = unknownUi.renderSubagentWorkspace({ initialSessionId: 'sub_compact_1' });
      const unknownPopover = unknownUi.find(unknownTree, 'agy-ext-subagent-ctx-popover');
      assert.ok(unknownPopover);
      assert.equal(unknownUi.find(unknownPopover, 'agy-ext-ctx-row-used'), null);
      assert.ok(unknownUi.find(unknownPopover, 'agy-ext-ctx-row-compact'));
      assert.ok(unknownUi.find(unknownPopover, 'agy-ext-ctx-compact-tick'));
    } finally {
      unknownUi.dispose();
    }
  } finally {
    ui.dispose();
  }
});

test('PR 2: Claude live stream_event streams thinking/text/tool_use, reconciles in-place with zero duplicates, and captures rich tool previews & diffs', async () => {
  const snapshots = [];
  let clock = 1000;
  const res = await runClaudeExec({
    binPath: process.execPath,
    cliVersion: '2.1.300',
    prompt: 'inspect and patch',
    cwd: '/repo',
    now: () => clock,
    isRunnableFn: () => true,
    onProgress: s => snapshots.push(s),
    spawnFn: () => makeFakeChild({
      onStdinEnd: (_body, child) => {
        const send = obj => child.stdout.write(JSON.stringify(obj) + '\n');
        send({ type: 'system', subtype: 'init', session_id: 's_stream_pr2', model: 'claude-sonnet-4-5' });
        send({ type: 'stream_event', event: { type: 'message_start', message: { id: 'msg_1', model: 'claude-sonnet-4-5' } } });
        send({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } } });
        clock = 1500;
        send({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'Checking ' } } });
        clock = 2000;
        send({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'files.' } } });
        send({ type: 'stream_event', event: { type: 'content_block_stop', index: 0 } });
        clock = 2100;
        send({ type: 'stream_event', event: { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } } });
        clock = 2400;
        send({ type: 'stream_event', event: { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Let me check.' } } });
        // tool_use content_block_start must emit immediately even within the 250ms throttle window!
        clock = 2410;
        send({ type: 'stream_event', event: { type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 'tu_edit_1', name: 'Edit' } } });
        send({ type: 'stream_event', event: { type: 'content_block_start', index: 3, content_block: { type: 'tool_use', id: 'tu_bash_1', name: 'Bash' } } });
        send({ type: 'stream_event', event: { type: 'content_block_start', index: 4, content_block: { type: 'tool_use', id: 'tu_read_1', name: 'Read' } } });
        send({ type: 'stream_event', event: { type: 'content_block_start', index: 5, content_block: { type: 'tool_use', id: 'tu_grep_1', name: 'Grep' } } });
        send({ type: 'stream_event', event: { type: 'content_block_start', index: 6, content_block: { type: 'tool_use', id: 'tu_web_1', name: 'WebSearch' } } });
        send({ type: 'stream_event', event: { type: 'message_stop' } });
        clock = 2500;
        send({
          type: 'assistant',
          session_id: 's_stream_pr2',
          message: {
            id: 'msg_1',
            model: 'claude-sonnet-4-5',
            content: [
              { type: 'thinking', thinking: 'Checking files.' },
              { type: 'text', text: 'Let me check.' },
              { type: 'tool_use', id: 'tu_edit_1', name: 'Edit', input: { file_path: '/repo/src/a.js', old_string: 'const a = 1;\nconst b = 2;', new_string: 'const a = 1;\nconst b = 3;\nconst c = 4;' } },
              { type: 'tool_use', id: 'tu_bash_1', name: 'Bash', input: { command: 'npm test', description: 'Run unit tests' } },
              { type: 'tool_use', id: 'tu_read_1', name: 'Read', input: { file_path: '/repo/README.md', offset: 10, limit: 20 } },
              { type: 'tool_use', id: 'tu_grep_1', name: 'Grep', input: { pattern: 'foo', path: '/repo/src', glob: '*.js' } },
              { type: 'tool_use', id: 'tu_web_1', name: 'WebSearch', input: { query: 'node test runner' } }
            ]
          }
        });
        send({ type: 'tool_progress', tool_use_id: 'tu_bash_1', elapsed_time_seconds: 3.2 });
        send({
          type: 'user',
          session_id: 's_stream_pr2',
          message: {
            content: [
              { type: 'tool_result', tool_use_id: 'tu_edit_1', content: 'Updated src/a.js' },
              { type: 'tool_result', tool_use_id: 'tu_bash_1', is_error: true, content: [{ type: 'text', text: 'Test failed' }, { type: 'text', text: 'exit 1' }] },
              { type: 'tool_result', tool_use_id: 'tu_read_1', content: 'readme body' },
              { type: 'tool_result', tool_use_id: 'tu_grep_1', content: 'src/a.js:1' },
              { type: 'tool_result', tool_use_id: 'tu_web_1', content: 'results' }
            ]
          }
        });
        send({ type: 'result', subtype: 'success', session_id: 's_stream_pr2', result: 'Done!', duration_ms: 2000 });
        child.stdout.end();
        child.emit('close', 0);
      }
    })
  });

  // Live streaming emitted thinking/text/running tool BEFORE assistant finalized
  assert.equal(snapshots.some(s => s.steps.some(st => st.thinking === 'Checking files.')), true);
  assert.equal(snapshots.some(s => s.steps.some(st => st.toolCalls?.some(tc => tc.id === 'tu_edit_1' && tc.status === 'running'))), true);

  // Zero duplicate thinking/text/tool steps after assistant reconciliation
  const thinkingSteps = res.steps.filter(s => typeof s.thinking === 'string');
  const textSteps = res.steps.filter(s => typeof s.text === 'string');
  const editCalls = res.steps.flatMap(s => s.toolCalls || []).filter(tc => tc.id === 'tu_edit_1');
  assert.equal(thinkingSteps.length, 1);
  assert.equal(thinkingSteps[0].thinking, 'Checking files.');
  assert.ok(thinkingSteps[0].thinkingDurationMs >= 1000);
  assert.equal(textSteps.length, 1);
  assert.equal(textSteps[0].text, 'Let me check.');
  assert.equal(editCalls.length, 1);
  assert.equal(editCalls[0].added, 2);
  assert.equal(editCalls[0].removed, 1);
  assert.equal(editCalls[0].output, 'Updated src/a.js');
  assert.deepEqual(res.touchedFiles, [{ path: editCalls[0].path, added: 2, removed: 1 }]);

  const bashCall = res.steps.flatMap(s => s.toolCalls || []).find(tc => tc.id === 'tu_bash_1');
  assert.equal(bashCall.summary, 'Run unit tests');
  assert.equal(bashCall.ok, false);
  assert.equal(bashCall.output, 'Test failed\nexit 1');
  const progressSnap = snapshots.find(s => s.eventType === 'tool_progress');
  assert.equal(progressSnap.steps.flatMap(st => st.toolCalls || []).find(tc => tc.id === 'tu_bash_1').durationMs, 3200);

  const readCall = res.steps.flatMap(s => s.toolCalls || []).find(tc => tc.id === 'tu_read_1');
  assert.equal(readCall.args.offset, 10);
  assert.equal(readCall.args.limit, 20);
  const grepCall = res.steps.flatMap(s => s.toolCalls || []).find(tc => tc.id === 'tu_grep_1');
  assert.equal(grepCall.args.pattern, 'foo');
  assert.equal(grepCall.args.glob, '*.js');
  const webCall = res.steps.flatMap(s => s.toolCalls || []).find(tc => tc.id === 'tu_web_1');
  assert.equal(webCall.summary, 'node test runner');
});

test('PR 2: SubagentWorkspaceView isolates per-session drafts, fixes multi-turn elapsed timer, classifies tools, localizes phases, and preserves knownRev cache', async () => {
  const nowTs = Date.now();
  const detailCalls = [];
  let revResponse = {
    ok: true,
    rev: 'rev_a_1',
    session: {
      sessionId: 'sess_a',
      parentConversationId: 'conv-1',
      role: 'Worker A',
      status: 'running',
      phase: 'waiting_parent',
      runStartedAt: nowTs - 4_000,
      turns: [
        { prompt: 'turn 1', status: 'completed', startedAt: nowTs - 600_000, finishedAt: nowTs - 590_000, steps: [] },
        { prompt: 'turn 2', status: 'running', startedAt: nowTs - 4_000, steps: [] }
      ]
    }
  };
  const detailB = {
    sessionId: 'sess_b',
    parentConversationId: 'conv-1',
    role: 'Worker B',
    status: 'completed',
    phase: 'completed',
    turns: [{ prompt: 'done', status: 'completed', steps: [] }]
  };

  const liveStatusPayload = {
    ok: true,
    active: [{ sessionId: 'sess_a', role: 'Worker A', status: 'running', phase: 'waiting_parent', parentConversationId: 'conv-1', runStartedAt: nowTs - 4_000 }],
    recent: [{ sessionId: 'sess_b', role: 'Worker B', status: 'completed', phase: 'completed', parentConversationId: 'conv-1' }],
    totalActiveCount: 1,
    totalRecentCount: 1
  };
  const ui = createPanelsHarness(
    { language: 'zh-CN', externalSubagents: true },
    {
      initialExternalWorkers: liveStatusPayload,
      externalWorkerDetail: id => (id === 'sess_a' ? revResponse.session : (id === 'sess_b' ? detailB : null)),
      getExternalWorkerStatus: async () => liveStatusPayload,
      getExternalWorkerDetail: async (id, opts) => {
        detailCalls.push({ id, opts });
        if (id === 'sess_a' && opts?.knownRev === 'rev_a_1') return { ok: true, unchanged: true, rev: 'rev_a_1' };
        return id === 'sess_a' ? revResponse : { ok: true, session: detailB, rev: 'rev_b_1' };
      }
    }
  );
  try {
    const childText = node => {
      if (node == null || typeof node === 'boolean') return '';
      if (typeof node === 'string' || typeof node === 'number') return String(node);
      if (Array.isArray(node)) return node.map(childText).join('');
      return childText(node.children);
    };

    // 1. waiting_parent phase is localized (never raw 'waiting_parent'), and live elapsed uses Turn 2 (~4s, NOT Turn 1's 10m!)
    let tree = ui.renderSubagentWorkspace({ initialSessionId: 'sess_a' });
    await ui.flushEffects();
    tree = ui.renderSubagentWorkspace({ initialSessionId: 'sess_a' });
    assert.equal(childText(ui.find(tree, 'agy-subws-live-status')).includes('等待回复'), true);
    const elapsedText = childText(ui.find(tree, 'agy-subws-live-elapsed')).trim();
    assert.doesNotMatch(elapsedText, /m/);

    // 2. answering phase localizes to 正在回复… / Responding…
    liveStatusPayload.active[0].phase = 'answering';
    revResponse = { ...revResponse, session: { ...revResponse.session, phase: 'answering' } };
    tree = ui.renderSubagentWorkspace({ initialSessionId: 'sess_a' });
    assert.equal(childText(ui.find(tree, 'agy-subws-live-status')).includes('正在回复…'), true);
    ui.setLanguage('en');
    tree = ui.renderSubagentWorkspace({ initialSessionId: 'sess_a' });
    assert.equal(childText(ui.find(tree, 'agy-subws-live-status')).includes('Responding…'), true);

    // 3. Tool classification & MCP display formatting (WebSearch, NotebookEdit, mcp__github__search -> github/search)
    const toolDetail = {
      ...revResponse.session,
      turns: [
        revResponse.session.turns[0],
        {
          prompt: 'turn 2',
          status: 'running',
          startedAt: nowTs - 4_000,
          steps: [
            {
              toolCalls: [
                { id: 't1', name: 'WebSearch', args: { query: 'test' }, ok: true },
                { id: 't2', name: 'NotebookEdit', args: { notebook_path: 'nb/demo.ipynb' }, ok: true },
                { id: 't3', name: 'mcp__github__search', summary: 'mcp__github__search', ok: true }
              ]
            }
          ]
        }
      ]
    };
    const toolUi = createPanelsHarness(
      { language: 'zh-CN', externalSubagents: true },
      {
        initialExternalWorkers: liveStatusPayload,
        externalWorkerDetail: id => (id === 'sess_a' ? toolDetail : null),
        getExternalWorkerStatus: async () => liveStatusPayload,
        getExternalWorkerDetail: async () => ({ ok: true, session: toolDetail, rev: 'rev_a_2' })
      }
    );
    try {
      const toolTree = toolUi.renderSubagentWorkspace({ initialSessionId: 'sess_a' });
      const groupToggle = toolUi.find(toolTree, 'agy-subws-tool-group-toggle-1-tg-0');
      assert.ok(groupToggle);
      assert.match(childText(toolUi.find(toolTree, 'agy-subws-tool-1-0-2')), /github\/search/);
      assert.equal(childText(toolUi.find(toolTree, 'agy-subws-tool-1-0-2')).includes('mcp__github__search mcp__github__search'), false);
    } finally {
      toolUi.dispose();
    }

    // 4. Draft isolation across session switches (initialIdChanged)
    const textarea = ui.find(tree, 'agy-ext-subagent-input');
    assert.ok(textarea);
    textarea.props.onChange({ target: { value: 'Draft for A', style: {} } });
    tree = ui.renderSubagentWorkspace({ initialSessionId: 'sess_a' });
    assert.equal(ui.find(tree, 'agy-ext-subagent-input').props.value, 'Draft for A');

    tree = ui.renderSubagentWorkspace({ initialSessionId: 'sess_b' });
    assert.equal(ui.find(tree, 'agy-ext-subagent-input').props.value, '');

    tree = ui.renderSubagentWorkspace({ initialSessionId: 'sess_a' });
    assert.equal(ui.find(tree, 'agy-ext-subagent-input').props.value, 'Draft for A');

    // 4. knownRev unchanged poll keeps cached detail intact
    assert.ok(detailCalls.some(c => c.id === 'sess_a'));
  } finally {
    ui.dispose();
  }
});

test('Claude Code content blocks sent one assistant event at a time keep their own steps', async () => {
  const block = (send, index, start, delta, full) => {
    send({ type: 'stream_event', event: { type: 'content_block_start', index, content_block: start } });
    if (delta) send({ type: 'stream_event', event: { type: 'content_block_delta', index, delta } });
    send({ type: 'assistant', message: { id: 'msg_1', content: [full] } });
    send({ type: 'stream_event', event: { type: 'content_block_stop', index } });
  };
  const res = await runClaudeExec({
    binPath: process.execPath,
    cliVersion: '2.1.300',
    prompt: 'inspect',
    cwd: '/repo',
    isRunnableFn: () => true,
    spawnFn: () => makeFakeChild({
      onStdinEnd: (_body, child) => {
        const send = obj => child.stdout.write(JSON.stringify(obj) + '\n');
        send({ type: 'system', subtype: 'init', session_id: 's_blocks' });
        send({ type: 'stream_event', event: { type: 'message_start', message: { id: 'msg_1' } } });
        block(send, 0, { type: 'thinking', thinking: '' }, { type: 'thinking_delta', thinking: 'plan A' }, { type: 'thinking', thinking: 'plan A' });
        block(send, 1, { type: 'text', text: '' }, { type: 'text_delta', text: 'one' }, { type: 'text', text: 'one' });
        block(send, 2, { type: 'thinking', thinking: '' }, { type: 'thinking_delta', thinking: 'plan B' }, { type: 'thinking', thinking: 'plan B' });
        block(send, 3, { type: 'text', text: '' }, { type: 'text_delta', text: 'two' }, { type: 'text', text: 'two' });
        block(send, 4, { type: 'thinking', thinking: '' }, null, { type: 'thinking', thinking: '', signature: 'hidden' });
        block(send, 5, { type: 'tool_use', id: 'tu_w', name: 'Write' }, null, { type: 'tool_use', id: 'tu_w', name: 'Write', input: { file_path: '/repo/a.js', content: '1\n2\n3\n' } });
        send({ type: 'stream_event', event: { type: 'message_stop' } });
        // The same message sent again in full must not add or change steps.
        send({ type: 'assistant', message: { id: 'msg_1', content: [{ type: 'text', text: 'one' }, { type: 'text', text: 'two' }] } });
        send({
          type: 'user',
          message: { content: [{ type: 'tool_result', tool_use_id: 'tu_w', content: 'updated' }] },
          tool_use_result: { type: 'update', filePath: '/repo/a.js', structuredPatch: [{ oldStart: 1, lines: [' 1', '-x', '+2', ' 3'] }] }
        });
        child.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', result: 'two' }) + '\n');
        child.stdout.end();
        setImmediate(() => child.emit('close', 0));
      }
    })
  });
  assert.deepEqual(res.steps.map(step => step.thinking ?? step.text ?? step.toolCalls[0].name), ['plan A', 'one', 'plan B', 'two', 'Write']);
  assert.deepEqual(res.steps.map(step => step.index), [1, 2, 3, 4, 5]);
  assert.equal(res.touchedFiles.length, 1);
  assert.equal(res.touchedFiles[0].added, 1, 'the real patch replaces the estimate');
  assert.equal(res.touchedFiles[0].removed, 1);
});

test('Subagent workspace shares fresh details between panels, keeps drafts when opened from outside and never leaves stopped tools running', async () => {
  const session = (sessionId, status, note) => ({
    sessionId, parentConversationId: 'conv-1', role: sessionId, status, phase: status,
    turns: [{ prompt: 'go', status, startedAt: 1, steps: [{ toolCalls: [{ id: 'c1', name: 'run_command', args: { command: note }, status: 'running', ok: null }] }] }]
  });
  const status = {
    ok: true,
    active: [{ sessionId: 'sess_a', role: 'A', status: 'running', parentConversationId: 'conv-1' }],
    recent: [{ sessionId: 'sess_b', role: 'B', status: 'aborted', parentConversationId: 'conv-1' }],
    totalActiveCount: 1, totalRecentCount: 1
  };
  let current = { a: session('sess_a', 'running', 'npm run old') };
  let rev = 'r1';
  const requested = [];
  const polls = [];
  const ui = createPanelsHarness({ language: 'en', externalSubagents: true }, {
    initialExternalWorkers: status,
    setInterval: fn => polls.push(fn),
    externalWorkerDetail: id => (id === 'sess_a' ? current.a : null),
    getExternalWorkerStatus: async () => status,
    getExternalWorkerDetail: async (id, opts) => {
      requested.push(id);
      if (id === 'sess_b') return { ok: true, session: session('sess_b', 'aborted', 'npm run dev'), rev: 'b1' };
      return opts?.knownRev === rev ? { ok: true, unchanged: true, rev } : { ok: true, session: current.a, rev };
    }
  });
  try {
    const spins = node => {
      if (!node || typeof node !== 'object') return false;
      if (Array.isArray(node)) return node.some(spins);
      return /animate-spin/.test(String(node.props?.className || '')) || spins(node.children) || spins(node.props?.trigger?.(false));
    };
    const open = (id, root) => ui.renderSubagentWorkspace({ initialSessionId: id }, root);
    const tool = (tree, id = 'agy-subws-tool-0-0-0') => ui.find(tree, id);

    // The second panel starts from the old copy. The first panel then loads a new version.
    open('sess_a', 'second');
    open('sess_a', 'first');
    current = { a: session('sess_a', 'running', 'npm run new') };
    rev = 'r2';
    await ui.flushEffects();
    for (const poll of polls) poll();
    await ui.flushEffects();
    assert.match(JSON.stringify(tool(open('sess_a', 'first')) ?? null), /npm run new/);
    assert.match(JSON.stringify(tool(open('sess_a', 'second')) ?? null), /npm run new/);
    assert.equal(spins(tool(open('sess_a', 'first'))), true);

    // Opening another subagent from outside the panel loads it and keeps the unsent draft. Its stopped tool does not spin.
    const input = id => ui.find(open(id, 'first'), 'agy-ext-subagent-input').props;
    input('sess_a').onChange({ target: { value: 'Draft for A', style: {} } });
    requested.length = 0;
    open('sess_b', 'first');
    await ui.flushEffects();
    assert.ok(requested.includes('sess_b'));
    ui.find(open('sess_b', 'first'), 'agy-subws-tool-group-toggle-0-tg-0').props.onClick({ preventDefault() {} });
    const stopped = tool(open('sess_b', 'first'));
    assert.ok(stopped);
    assert.equal(spins(stopped), false);
    assert.equal(input('sess_b').value, '');
    await ui.flushEffects();
    open('sess_a', 'first');
    await ui.flushEffects();
    assert.equal(input('sess_a').value, 'Draft for A');
  } finally {
    ui.dispose();
  }
});

test('runClaudeExec open-stdin live steering delivers mid-turn guidance and drains before closing on result', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-claude-steer-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const dataDir = join(dir, 'data');
  const sessionId = 'claude_steer_exec_01';
  const runId = 'run_claude_steer_01';
  const stdinLines = [];
  let stdinEnded = false;
  let spawnedArgs = [];
  let turnCount = 0;

  const spawnFn = (_cmd, args) => {
    spawnedArgs = args;
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.stdin = new PassThrough();
    child.kill = () => {};
    let buf = '';
    child.stdin.on('data', chunk => {
      buf += String(chunk);
      let nl;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        stdinLines.push(JSON.parse(line));
        turnCount += 1;
        if (turnCount === 1) {
          // Enqueue a steering message right before the first result arrives so drainSteering keeps stdin open.
          setImmediate(() => {
            child.stdout.write(`${JSON.stringify({ type: 'system', subtype: 'init', session_id: 'cs_steer_1', model: 'claude-sonnet-4-6' })}\n`);
            const enq = enqueueSteeringMessage({
              dataDir,
              sessionId,
              runId,
              sender: 'user',
              body: 'Keep the diff minimal'
            });
            assert.equal(enq.ok, true);
            child.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'first pass', usage: { input_tokens: 10, output_tokens: 5 }, duration_ms: 50 })}\n`);
          });
        } else if (turnCount === 2) {
          setImmediate(() => {
            child.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'final steered pass', usage: { input_tokens: 20, output_tokens: 8 }, duration_ms: 90 })}\n`);
          });
        }
      }
    });
    child.stdin.on('finish', () => {
      stdinEnded = true;
      setImmediate(() => child.emit('close', 0));
    });
    return child;
  };

  const progressEvents = [];
  const res = await runClaudeExec({
    binPath: '/usr/local/bin/claude',
    cliVersion: '2.1.259',
    prompt: 'Initial task',
    cwd: dir,
    permission: 'read-only',
    permissionCeiling: 'read-only',
    commsDataDir: dataDir,
    workerSessionId: sessionId,
    workerRunId: runId,
    steeringPollMs: 30,
    spawnFn,
    isRunnableFn: () => true,
    onProgress: evt => progressEvents.push(evt)
  });

  assert.equal(spawnedArgs.includes('--input-format'), true);
  assert.equal(spawnedArgs[spawnedArgs.indexOf('--input-format') + 1], 'stream-json');
  assert.equal(stdinEnded, true, 'stdin must close cleanly once result arrives with no pending steering');
  assert.equal(stdinLines.length, 2);
  assert.equal(stdinLines[0].type, 'user');
  assert.equal(stdinLines[0].message.content[0].text, 'Initial task');
  assert.equal(stdinLines[1].type, 'user');
  assert.equal(stdinLines[1].message.content[0].text, '[User Guidance]\nKeep the diff minimal');
  assert.equal(res.text, 'final steered pass');
  const steerStep = res.steps.find(step => step.steering);
  assert.ok(steerStep, 'completed snapshot must preserve steering step');
  assert.equal(steerStep.steering.sender, 'user');
  assert.equal(steerStep.steering.body, 'Keep the diff minimal');
  assert.equal(progressEvents.some(evt => evt.eventType === 'steer'), true);
});

test('runClaudeExec closes stdin immediately on error result even when steering is pending', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-claude-steer-err-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const dataDir = join(dir, 'data');
  const sessionId = 'claude_steer_err_01';
  const runId = 'run_claude_steer_err_01';
  const stdinLines = [];
  let stdinEnded = false;

  const spawnFn = () => {
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.stdin = new PassThrough();
    child.kill = () => {};
    let buf = '';
    child.stdin.on('data', chunk => {
      buf += String(chunk);
      let nl;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        stdinLines.push(JSON.parse(line));
        setImmediate(() => {
          enqueueSteeringMessage({
            dataDir,
            sessionId,
            runId,
            sender: 'parent',
            body: 'Should not reopen error turn'
          });
          child.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['boom'] })}\n`);
        });
      }
    });
    child.stdin.on('finish', () => {
      stdinEnded = true;
      setImmediate(() => child.emit('close', 1));
    });
    return child;
  };

  await assert.rejects(() => runClaudeExec({
    binPath: '/usr/local/bin/claude',
    cliVersion: '2.1.259',
    prompt: 'Fail immediately',
    cwd: dir,
    permission: 'read-only',
    permissionCeiling: 'read-only',
    commsDataDir: dataDir,
    workerSessionId: sessionId,
    workerRunId: runId,
    steeringPollMs: 500,
    spawnFn,
    isRunnableFn: () => true
  }), /boom/);

  assert.equal(stdinEnded, true);
  assert.equal(stdinLines.length, 1);
});

test('runClaudeExec without steering params keeps raw stdin prompt without --input-format', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-claude-raw-stdin-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let rawInput = '';
  let spawnedArgs = [];

  const spawnFn = (_cmd, args) => {
    spawnedArgs = args;
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.stdin = new PassThrough();
    child.kill = () => {};
    child.stdin.on('data', chunk => { rawInput += String(chunk); });
    child.stdin.on('finish', () => {
      setImmediate(() => {
        child.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'ok', usage: { input_tokens: 1, output_tokens: 1 }, duration_ms: 10 })}\n`);
        child.emit('close', 0);
      });
    });
    return child;
  };

  const res = await runClaudeExec({
    binPath: '/usr/local/bin/claude',
    cliVersion: '2.1.259',
    prompt: 'Plain prompt',
    cwd: dir,
    permission: 'read-only',
    permissionCeiling: 'read-only',
    spawnFn,
    isRunnableFn: () => true
  });

  assert.equal(res.text, 'ok');
  assert.equal(spawnedArgs.includes('--input-format'), false);
  assert.equal(rawInput, 'Plain prompt');
});

test('Claude Code steering stays available when an earlier message runs as another turn', async () => {
  const sandbox = makeSandbox('agy-claude-steer-turn-');
  try {
    const ids = { dataDir: sandbox.dataDir, sessionId: 'sess_steer_turn', runId: 'run_steer_turn' };
    const steer = body => assert.equal(enqueueSteeringMessage({ ...ids, sender: 'user', body }).ok, true);
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const received = [];
    let endedAt = 0;
    let lastResultAt = 0;
    const res = await runClaudeExec({
      binPath: process.execPath,
      cliVersion: '2.1.300',
      prompt: 'start',
      cwd: sandbox.workspace,
      isRunnableFn: () => true,
      commsDataDir: ids.dataDir,
      workerSessionId: ids.sessionId,
      workerRunId: ids.runId,
      steeringPollMs: 25,
      spawnFn: () => {
        const child = makeFakeChild({ onStdinEnd: () => { endedAt = Date.now(); child.stdout.end(); setImmediate(() => child.emit('close', 0)); } });
        const send = obj => child.stdout.write(JSON.stringify(obj) + '\n');
        const result = text => { lastResultAt = Date.now(); send({ type: 'result', subtype: 'success', result: text }); };
        child.stdin.on('data', chunk => { for (const line of String(chunk).trim().split('\n')) received.push(JSON.parse(line).message.content[0].text); });
        void (async () => {
          send({ type: 'system', subtype: 'init', session_id: 's_steer' });
          steer('during turn one');
          await wait(150);
          result('first');
          await wait(100);
          // The earlier message now runs as its own turn, longer than the grace period.
          send({ type: 'assistant', message: { id: 'm2', content: [{ type: 'text', text: 'working' }] } });
          await wait(1700);
          steer('during turn two');
          await wait(150);
          result('second');
        })();
        return child;
      }
    });
    assert.deepEqual(received, ['start', '[User Guidance]\nduring turn one', '[User Guidance]\nduring turn two']);
    assert.equal(res.text, 'second');
    assert.deepEqual(res.steps.filter(step => step.steering).map(step => step.steering.body), ['during turn one', 'during turn two']);
    assert.ok(endedAt - lastResultAt < 5000, 'the input closes on its own when no further turn starts');
  } finally {
    sandbox.clean();
  }
});
