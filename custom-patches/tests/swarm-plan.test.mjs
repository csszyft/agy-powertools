import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { apply as patchSwarm } from '../patches/12-external-swarm-fusion.mjs';
import { apply as patchPlan } from '../patches/23-i18n-plan-context-fix.mjs';

// Set AGY_TEST_DIR to exercise an already patched release or upstream baseline.
const root = fileURLToPath(new URL('../../', import.meta.url));
const tmp = mkdtempSync(join(root, '.swarm-plan-'));
after(() => rmSync(tmp, { recursive: true, force: true }));
const dir = process.env.AGY_TEST_DIR ? resolve(process.env.AGY_TEST_DIR) : join(tmp, 'stage');
if (!process.env.AGY_TEST_DIR) {
  for (const item of ['lib', 'scripts/external-agent-mcp.mjs', 'skills/external-subagent/SKILL.md']) {
    cpSync(join(root, item), join(dir, item), { recursive: true });
  }
  for (const patch of [patchSwarm, patchPlan]) {
    const report = patch(dir);
    assert.ok(['applied', 'already-present'].includes(report.status), JSON.stringify(report.files));
  }
}
const load = name => import(pathToFileURL(join(dir, 'lib', name)).href);
const { createExternalSwarmService } = await load('external-swarm.mjs');
const { createExternalAgentService } = await load('external-agent.mjs');
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const save = (path, data) => writeFileSync(path, JSON.stringify(data));
const swarmId = 'example-board';
function setup(t, options = {}) {
  const dataDir = mkdtempSync(join(tmp, 'data-'));
  const board = join(dataDir, 'brain', swarmId, '.system_generated', 'swarm');
  const wakes = [];
  const start = () => {
    const service = createExternalSwarmService({ dataDir, appDataDir: dataDir, home: dataDir, env: {},
      externalAgent: {}, providerStore: {}, onWakeCoordinator: wake => wakes.push(wake), ...options });
    t.after(() => service.dispose());
    return service;
  };
  const service = start();
  const action = params => service.handleAction({ swarmId, ...params });
  return { dataDir, board, wakes, service, action, start };
}

test('native board posts preserve the wire format, avoid a second wake, and still wake peers', async t => {
  const calls = [];
  const { board, wakes, action, service } = setup(t, { externalAgent: {
    runWorker: async opts => { calls.push(opts.swarmMeta.memberName); return { ok: true, text: 'done' }; },
    continueWorker: async opts => { calls.push(opts.swarmMeta.memberName); return { ok: true, text: '@coordinator finished' }; }
  } });
  mkdirSync(board, { recursive: true });
  save(join(board, 'members.json'), { members: { coordinator: { conversation_id: swarmId, role: 'coordinator' } } });
  const added = await action({ action: 'add', name: 'peer', target: 'test::one', brief: 'task' });
  assert.equal(added.ok, true);
  await service.tick({ waitForTurns: true });
  const text = '@peer @coordinator next';
  await action({ action: 'post', agent: 'worker', text });
  await service.tick({ waitForTurns: true });
  assert.deepEqual(calls, ['peer', 'peer']);
  const records = readFileSync(join(board, 'board.jsonl'), 'utf8').trim().split('\n').map(s => JSON.parse(s));
  assert.deepEqual(records.map(m => m.seq), [1, 2, 3, 4]);
  assert.equal(records[2].text, text);
  assert.deepEqual(Object.keys(records[2]).sort(), ['agent', 'request_id', 'seq', 'text', 'time']);
  assert.deepEqual(wakes, []);
  assert.doesNotMatch(readFileSync(join(dir, 'lib/native-host.mjs'), 'utf8'), /wakeCoordinatorInWindow|\[swarm\] 外部蜂群成员/);
});

test('standalone coordinator notifications are claimed before send and deduplicated across restarts', async t => {
  const { board, wakes, service, action, start } = setup(t);
  const post = { action: 'post', agent: 'worker', text: '@coordinator ready' };
  await action(post);
  assert.deepEqual(wakes.map(w => w.seq), [1]);
  service.dispose();
  const next = start();
  writeFileSync(join(board, 'board.jsonl'), ''); // Replay seq 1 with a fresh process-local cache.
  await next.handleAction({ swarmId, ...post });
  await next.handleAction({ swarmId, ...post, text: '@peer only' });
  await next.handleAction({ swarmId, ...post, text: '@all done' });
  assert.deepEqual(wakes.map(w => w.seq), [1, 3]);
  const members = join(board, 'members.json');
  const roster = json(members);
  roster.members.native = { conversation_id: 'native-worker' };
  save(members, roster);
  await next.handleAction({ swarmId, ...post });
  assert.equal(wakes.length, 2);
});

test('standalone uses upstream Agent API, with no message body or composer fallback on failure', async t => {
  const calls = [];
  const original = childProcess.execFile;
  t.after(() => { childProcess.execFile = original; syncBuiltinESMExports(); });
  childProcess.execFile = (exe, args, options, callback) => {
    calls.push({ exe, args, options });
    callback(new Error('unknown delivery'));
  };
  syncBuiltinESMExports();
  const env = { ANTIGRAVITY_AGENTAPI_EXE: 'fake-agentapi', ANTIGRAVITY_LS_ADDRESS: 'test' };
  const { action } = setup(t, { env, onWakeCoordinator: undefined });
  const post = { action: 'post', agent: 'worker', text: '@coordinator private content' };
  await action(post);
  delete env.ANTIGRAVITY_LS_ADDRESS;
  await action(post);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].exe, 'fake-agentapi');
  assert.deepEqual(calls[0].args.slice(0, 5), ['agentapi', 'send-message', '--title', 'Swarm board', swarmId]);
  assert.match(calls[0].args[5], /new board message #1/);
  assert.doesNotMatch(calls[0].args[5], /private content/);
  assert.equal(calls[0].options.windowsHide, true);
});

test('model changes reach the real continued API worker, including a change during a turn', async t => {
  const calls = [];
  const providerStore = {
    list: () => [{ id: 'test', name: 'Test', models: ['one', 'two', 'three'] }],
    resolveModel: ref => {
      calls.push(ref);
      return { ok: true, protocol: 'openai', provider: { name: 'Test', id: 'test' },
        model: ref.split('::')[1], baseUrl: 'https://example.invalid' };
    }
  };
  const agent = {};
  const { action, dataDir, service } = setup(t, { providerStore, externalAgent: agent });
  const settings = { externalWorkerTarget: 'test::one', externalSubagents: true, externalAllowModelOverride: true };
  const settingsPath = join(dataDir, 'settings.json');
  save(settingsPath, settings);
  const change = target => action({ action: 'model', name: 'peer', target });
  let inFlight;
  Object.assign(agent, createExternalAgentService({ dataDir, providerStore, home: dataDir, env: {},
    completeAgentTurnFn: async () => {
      if (calls.at(-1) === 'test::two') inFlight = await change('test::three');
      return { ok: true, text: 'done', toolCalls: [], usage: { inputTokens: 1, outputTokens: 1 } };
    }
  }));
  const added = await action({ action: 'add', name: 'peer', brief: 'task', cwd: dataDir });
  const session = join(dataDir, 'external-workers/sessions', added.members[0].sessionId + '.json');
  const run = async () => {
    const { triggered } = await service.tick({ waitForTurns: true });
    assert.equal(triggered, 1);
    const peer = service.getUiSnapshot(swarmId).members.peer;
    assert.equal(peer.status, 'waiting', JSON.stringify(peer));
  };
  await run();
  assert.equal(json(session).target, 'test::one');
  assert.equal((await change('test::two')).ok, true);
  assert.equal(json(session).target, 'test::two');
  await action({ action: 'post', text: '@peer second' });
  await run();
  assert.equal(inFlight?.ok, true);
  assert.equal(json(session).target, 'test::three');
  await action({ action: 'post', text: '@peer third' });
  await run();
  assert.deepEqual(calls, ['test::one', 'test::two', 'test::three']);
  assert.equal(json(session).turns.length, 3);
  save(settingsPath, { ...settings, externalAllowModelOverride: false });
  assert.equal((await change('test::two')).code, 'target-locked');
  assert.equal(json(session).target, 'test::three');
});

test('Plan is contextual, cache-safe, reversible and preserves compound labels and custom translations', t => {
  const dom = new JSDOM(`<main><div data-testid="conversation-view"><span>Ultra</span><button>&lt;/&gt; <span id="card">Plan</span></button></div>
    <div data-testid="settings-dialog"><h2>Account</h2><span id="account">Plan</span><span data-testid="plan-mode" id="mode">Plan</span></div>
    <section><span>Plan</span><b>Google AI Pro</b></section><button id="general"> Plan </button>
    <div id="phrases"><span>Your Plan:</span><span>See Plans</span><span>View plans</span></div></main>`, { runScripts: 'outside-only' });
  const { window } = dom;
  t.after(() => window.close());
  window.eval(readFileSync(join(dir, 'lib/native-i18n.js'), 'utf8'));
  const label = selector => window.document.querySelector(selector).textContent;
  assert.equal(label('#card'), '计划');
  assert.equal(label('#account'), '套餐');
  assert.equal(label('#mode'), '计划');
  assert.equal(label('section span'), '套餐');
  assert.equal(label('#general'), ' 计划 ');
  assert.equal(label('#phrases'), '当前套餐：查看套餐查看套餐');
  window.__agyLocalization.apply('en', false);
  assert.equal(label('#card'), 'Plan');
  assert.equal(label('#account'), 'Plan');
  window.__agyCustomI18n = { Plan: '自定义' };
  window.__agyLocalization.apply('zh-CN', false);
  assert.equal(label('#account'), '自定义');
  assert.equal(label('#card'), '自定义');
});
