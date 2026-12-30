import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs, { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { handleSidecarExternalWake, isAgentApiWakeAvailable, readBatch } from '../lib/external-wakeup.mjs';
import { createExternalAgentService, PARENT_COMMS_PROTOCOL_RULES } from '../lib/external-agent.mjs';
import { createExternalAgentMcpServer, TOOLS } from '../scripts/external-agent-mcp.mjs';
import {
  armAndDispatchQuestionWake,
  batchesDir,
  createOrUpdateBatch,
  listArmedBatchesForSession,
  steeringClaimPrompt
} from '../lib/external-wakeup.mjs';
import {
  commsFilePath,
  commsLockPath,
  consumePendingSteeringMessages,
  createWorkerQuestion,
  deleteWorkerComms,
  DEFAULT_ASK_PARENT_WAIT_MS,
  enqueueSteeringMessage,
  getWorkerCommsState,
  MAX_ASK_PARENT_WAIT_MS,
  MAX_QUESTION_CHARS,
  MAX_QUESTION_OPTION_CHARS,
  MAX_QUESTION_OPTIONS,
  MAX_QUESTIONS_PER_RUN,
  MAX_STEER_MESSAGE_CHARS,
  MAX_STEER_MESSAGES_PER_SESSION,
  resolveAbandonedQuestions,
  STEER_WAIT_POLL_MS,
  waitForQuestionAnswer
} from '../lib/external-steering.mjs';
import { serveRuntime } from '../lib/runtime-control.mjs';

const PLUGIN_ROOT = fileURLToPath(new URL('../', import.meta.url));
const FORBIDDEN_DOT_RE = /[\u00b7\u2022\u2027\u30fb]/;

function makeTempDir(prefix = 'agy-steering-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  return { dir, clean: () => rmSync(dir, { recursive: true, force: true }) };
}

function makeProviderStore(providerId = 'prov_steer') {
  const provider = {
    id: providerId,
    name: 'Steer Fixture',
    protocol: 'openai',
    baseUrl: 'https://api.example.invalid/v1',
    apiKey: 'sk-steer',
    models: ['gpt-steer']
  };
  const store = {
    list: () => [provider],
    get: id => (id === provider.id ? provider : null),
    resolveModel: ref => {
      const [id, model] = String(ref).split('::');
      if (id !== provider.id) return { ok: false, code: 'provider-not-found', error: 'Not found' };
      return { ok: true, provider: { id, name: provider.name, protocol: 'openai' }, protocol: 'openai', baseUrl: provider.baseUrl, apiKey: provider.apiKey, model };
    },
    resolveModelAsync: async ref => store.resolveModel(ref)
  };
  return store;
}

function enableSettings(dataDir, providerId = 'prov_steer') {
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({
    enabled: true,
    externalSubagents: true,
    externalWorkerTarget: `${providerId}::gpt-steer`,
    externalPermission: 'workspace-write'
  }), 'utf8');
  writeFileSync(join(dataDir, 'ai-providers.json'), JSON.stringify({
    providers: [{
      id: providerId,
      name: 'Steer Fixture',
      protocol: 'openai',
      baseUrl: 'https://api.example.invalid/v1',
      apiKey: 'sk-steer',
      models: ['gpt-steer']
    }]
  }), 'utf8');
}

async function callTool(mcp, name, args = {}) {
  const res = await mcp.handleToolCall({ name, arguments: args });
  return { isError: res.isError, payload: JSON.parse(res.content[0].text) };
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function isProcessDead(pid) {
  try {
    process.kill(pid, 0);
    return false;
  } catch (err) {
    return err.code === 'ESRCH';
  }
}

// ---------------------------------------------------------------- unit tests

test('steering constants stay in sync with the published contract', () => {
  assert.equal(MAX_STEER_MESSAGE_CHARS, 8000);
  assert.equal(MAX_STEER_MESSAGES_PER_SESSION, 64);
  assert.equal(MAX_QUESTION_CHARS, 2000);
  assert.equal(MAX_QUESTION_OPTIONS, 6);
  assert.equal(MAX_QUESTION_OPTION_CHARS, 160);
  assert.equal(MAX_QUESTIONS_PER_RUN, 5);
  assert.equal(DEFAULT_ASK_PARENT_WAIT_MS, 180_000);
  assert.equal(MAX_ASK_PARENT_WAIT_MS, 600_000);
  assert.equal(STEER_WAIT_POLL_MS, 200);
});

test('enqueueSteeringMessage validates ids and body, appends sequenced messages, and enforces the 8000/64 caps', t => {
  const tmp = makeTempDir();
  t.after(tmp.clean);
  const dataDir = join(tmp.dir, 'data');

  // Id validation guards path traversal and Windows reserved device names.
  for (const bad of ['', '   ', '../escape', 'a/b', 'a\\b', 'CON', 'nul', 'COM1', '-leading']) {
    const res = enqueueSteeringMessage({ dataDir, sessionId: bad, body: 'hello' });
    assert.equal(res.ok, false, `sessionId ${JSON.stringify(bad)} must be rejected`);
    assert.equal(res.code, 'invalid-session-id');
  }
  assert.equal(enqueueSteeringMessage({ dataDir, sessionId: 'ext_abc123', body: '   ' }).code, 'invalid-message');
  assert.equal(
    enqueueSteeringMessage({ dataDir, sessionId: 'ext_abc123', body: 'x'.repeat(MAX_STEER_MESSAGE_CHARS + 1) }).code,
    'invalid-message'
  );

  const first = enqueueSteeringMessage({ dataDir, sessionId: 'ext_abc123', body: '  Tighten the retry loop  ' });
  assert.equal(first.ok, true, first.error);
  assert.equal(first.messageId, 'steer_1');
  assert.equal(first.resolvedQuestionId, '');
  assert.equal(first.pendingSteeringCount, 1);
  assert.deepEqual(
    { sender: first.message.sender, body: first.message.body, replyTo: first.message.replyTo, deliveredAt: first.message.deliveredAt },
    { sender: 'parent', body: 'Tighten the retry loop', replyTo: '', deliveredAt: null }
  );

  const asUser = enqueueSteeringMessage({ dataDir, sessionId: 'ext_abc123', sender: 'user', body: 'Stop after tests' });
  assert.equal(asUser.message.id, 'steer_2');
  assert.equal(asUser.message.sender, 'user');
  // Anything other than 'user' normalizes to 'parent'.
  const oddSender = enqueueSteeringMessage({ dataDir, sessionId: 'ext_abc123', sender: 'system', body: 'third' });
  assert.equal(oddSender.message.sender, 'parent');

  // Full-size message bodies survive untouched.
  const fullSized = 'y'.repeat(MAX_STEER_MESSAGE_CHARS);
  assert.equal(enqueueSteeringMessage({ dataDir, sessionId: 'ext_abc123', body: fullSized }).ok, true);

  // Fill to the cap, then one more is rejected.
  const filled = Number(getWorkerCommsState({ dataDir, sessionId: 'ext_abc123' }).pendingSteeringCount);
  assert.equal(filled, 4);
  let last;
  for (let index = filled + 1; index <= MAX_STEER_MESSAGES_PER_SESSION; index++) {
    last = enqueueSteeringMessage({ dataDir, sessionId: 'ext_abc123', body: `note ${index}` });
    assert.equal(last.ok, true, last.error);
  }
  assert.equal(last.message.id, `steer_${MAX_STEER_MESSAGES_PER_SESSION}`);
  const overflow = enqueueSteeringMessage({ dataDir, sessionId: 'ext_abc123', body: 'one too many' });
  assert.equal(overflow.ok, false);
  assert.equal(overflow.code, 'steer-message-limit');

  // Files are private to the owner and contain no leaked session data.
  const filePath = commsFilePath(dataDir, 'ext_abc123');
  assert.equal(existsSync(filePath), true);
  assert.equal(existsSync(`${filePath}.lock`), false, 'the lock must be released');
  assert.equal(FORBIDDEN_DOT_RE.test(readFileSync(filePath, 'utf8')), false);
});

test('consumePendingSteeringMessages delivers each message exactly once under concurrency', async t => {
  const tmp = makeTempDir();
  t.after(tmp.clean);
  const dataDir = join(tmp.dir, 'data');

  assert.deepEqual(consumePendingSteeringMessages({ dataDir, sessionId: 'ext_none1' }).messages, []);
  assert.equal(consumePendingSteeringMessages({ dataDir, sessionId: '../bad' }).code, 'invalid-session-id');

  for (let index = 1; index <= 3; index++) {
    enqueueSteeringMessage({ dataDir, sessionId: 'ext_conc1', body: `msg ${index}` });
  }
  // Real filesystem contention: synchronous callbacks on one thread cannot race.
  const moduleUrl = new URL('../lib/external-steering.mjs', import.meta.url).href;
  const code = `
    import { parentPort, workerData } from 'node:worker_threads';
    import { consumePendingSteeringMessages } from ${JSON.stringify(moduleUrl)};
    parentPort.on('message', () => {
      parentPort.postMessage(consumePendingSteeringMessages(workerData));
      parentPort.close();
    });
  `;
  const workerUrl = new URL('data:text/javascript,' + encodeURIComponent(code));
  const workers = Array.from({ length: 4 }, () => new Worker(workerUrl, { workerData: { dataDir, sessionId: 'ext_conc1' } }));
  const outcomes = await Promise.all(workers.map(worker => new Promise((resolve, reject) => {
    worker.once('error', reject);
    worker.once('message', resolve);
    worker.postMessage('consume');
  })));
  assert.ok(outcomes.every(outcome => outcome.ok));
  const deliveredIds = outcomes.flatMap(outcome => (outcome.messages || []).map(msg => msg.id));
  assert.deepEqual([...deliveredIds].sort(), ['steer_1', 'steer_2', 'steer_3']);
  assert.equal(new Set(deliveredIds).size, 3, 'no steering message may be delivered twice');
  assert.deepEqual(consumePendingSteeringMessages({ dataDir, sessionId: 'ext_conc1' }).messages, []);
  assert.equal(getWorkerCommsState({ dataDir, sessionId: 'ext_conc1' }).pendingSteeringCount, 0);
});

test('createWorkerQuestion enforces one pending question at a time and 5 questions per run', t => {
  const tmp = makeTempDir();
  t.after(tmp.clean);
  const dataDir = join(tmp.dir, 'data');

  assert.equal(createWorkerQuestion({ dataDir, sessionId: 'ext_q1', runId: 'run_a', question: '  ' }).code, 'invalid-question');
  assert.equal(
    createWorkerQuestion({ dataDir, sessionId: 'ext_q1', runId: 'run_a', question: 'x'.repeat(MAX_QUESTION_CHARS + 1) }).code,
    'invalid-question'
  );

  const first = createWorkerQuestion({
    dataDir,
    sessionId: 'ext_q1',
    runId: 'run_a',
    question: '  Which schema should the migration use?  ',
    options: ['additive', 'destructive', 'additive', '  ', 5]
  });
  assert.equal(first.ok, true, first.error);
  assert.equal(first.question.id, 'q_1');
  assert.equal(first.question.status, 'pending');
  assert.equal(first.question.question, 'Which schema should the migration use?');
  // Options are trimmed, de-duplicated, and capped at 6.
  assert.deepEqual(first.question.options, ['additive', 'destructive']);

  const longOptions = createWorkerQuestion({
    dataDir,
    sessionId: 'ext_q2',
    runId: 'run_a',
    question: 'Pick',
    options: Array.from({ length: 9 }, (_, index) => `${index}${'o'.repeat(MAX_QUESTION_OPTION_CHARS)}`)
  });
  assert.equal(longOptions.question.options.length, MAX_QUESTION_OPTIONS);
  for (const option of longOptions.question.options) assert.equal(option.length, MAX_QUESTION_OPTION_CHARS);

  // A second pending question is rejected until the first resolves.
  const secondPending = createWorkerQuestion({ dataDir, sessionId: 'ext_q1', runId: 'run_a', question: 'Second?' });
  assert.equal(secondPending.ok, false);
  assert.equal(secondPending.code, 'question-already-pending');

  // Resolving q_1 opens the queue again; the per-run cap then bites at 5.
  assert.equal(enqueueSteeringMessage({ dataDir, sessionId: 'ext_q1', body: 'use additive', replyTo: 'q_1' }).ok, true);
  for (let index = 2; index <= MAX_QUESTIONS_PER_RUN; index++) {
    const asked = createWorkerQuestion({ dataDir, sessionId: 'ext_q1', runId: 'run_a', question: `Question ${index}` });
    assert.equal(asked.ok, true, asked.error);
    assert.equal(asked.question.id, `q_${index}`);
    assert.equal(enqueueSteeringMessage({ dataDir, sessionId: 'ext_q1', body: `answer ${index}` }).resolvedQuestionId, `q_${index}`);
  }
  const capped = createWorkerQuestion({ dataDir, sessionId: 'ext_q1', runId: 'run_a', question: 'One more?' });
  assert.equal(capped.ok, false);
  assert.equal(capped.code, 'question-limit-reached');
  // A different run starts with its own budget.
  assert.equal(createWorkerQuestion({ dataDir, sessionId: 'ext_q1', runId: 'run_b', question: 'Fresh run' }).ok, true);
});

test('getWorkerCommsState and resolveAbandonedQuestions expose and clear pending state', t => {
  const tmp = makeTempDir();
  t.after(tmp.clean);
  const dataDir = join(tmp.dir, 'data');

  assert.deepEqual(getWorkerCommsState({ dataDir, sessionId: 'ext_state1' }), {
    pendingQuestion: null, pendingSteeringCount: 0, questions: [], messages: []
  });
  assert.deepEqual(getWorkerCommsState({ dataDir, sessionId: '../escape' }), {
    pendingQuestion: null, pendingSteeringCount: 0, questions: [], messages: []
  });

  const created = createWorkerQuestion({
    dataDir, sessionId: 'ext_state1', runId: 'run_x', question: 'Deploy now?', options: ['yes', 'no'], now: () => 1000
  });
  const withQuestion = getWorkerCommsState({ dataDir, sessionId: 'ext_state1' });
  assert.deepEqual(withQuestion.pendingQuestion, {
    id: created.question.id,
    question: 'Deploy now?',
    options: ['yes', 'no'],
    createdAt: 1000
  });
  assert.equal(withQuestion.pendingSteeringCount, 0);
  assert.equal(withQuestion.questions.length, 1);
  assert.equal(withQuestion.messages.length, 0);

  // An unlabeled steering message is bound to the single active question, so the
  // question stops being pending and its answer is reserved for the waiting tool.
  enqueueSteeringMessage({ dataDir, sessionId: 'ext_state1', body: 'queued guidance', now: () => 1200 });
  const afterSteer = getWorkerCommsState({ dataDir, sessionId: 'ext_state1' });
  assert.equal(afterSteer.pendingQuestion, null);
  assert.equal(afterSteer.pendingSteeringCount, 0);
  assert.equal(afterSteer.questions[0].status, 'answered');
  assert.equal(afterSteer.questions[0].answer, 'queued guidance');
  assert.equal(afterSteer.messages.length, 1);

  // resolveAbandonedQuestions has nothing pending to clear here, so verify it on a
  // fresh session that still has an open question.
  const abandoned = createWorkerQuestion({
    dataDir, sessionId: 'ext_state2', runId: 'run_x', question: 'Still blocked?', now: () => 1500
  });
  const resolved = resolveAbandonedQuestions({
    dataDir, sessionId: 'ext_state2', runId: 'run_x', status: 'aborted', now: () => 2000
  });
  assert.equal(resolved.ok, true);
  assert.deepEqual(resolved.resolvedQuestionIds, [abandoned.question.id]);
  assert.equal(getWorkerCommsState({ dataDir, sessionId: 'ext_state2' }).pendingQuestion, null);
  // Idempotent on a second call.
  assert.deepEqual(resolveAbandonedQuestions({ dataDir, sessionId: 'ext_state2' }).resolvedQuestionIds, []);
  assert.equal(resolveAbandonedQuestions({ dataDir, sessionId: '../bad' }).code, 'invalid-session-id');

  assert.equal(deleteWorkerComms({ dataDir, sessionId: 'ext_state1' }).deleted, true);
  assert.equal(existsSync(commsFilePath(dataDir, 'ext_state1')), false);
  assert.deepEqual(deleteWorkerComms({ dataDir, sessionId: 'ext_state1' }), {
    ok: true, sessionId: 'ext_state1', deleted: false
  });
});

test('waitForQuestionAnswer answers via replyTo, binds unlabeled guidance without double injection, and times out cleanly', async t => {
  const tmp = makeTempDir();
  t.after(tmp.clean);
  const dataDir = join(tmp.dir, 'data');

  // 1. Explicit replyTo answer.
  const q1 = createWorkerQuestion({ dataDir, sessionId: 'ext_wait1', runId: 'run_w', question: 'Use Postgres?' }).question;
  const waiting1 = waitForQuestionAnswer({
    dataDir, sessionId: 'ext_wait1', questionId: q1.id, waitMs: 5_000, pollMs: 20
  });
  await sleep(30);
  const steered = enqueueSteeringMessage({
    dataDir, sessionId: 'ext_wait1', body: 'Yes, Postgres 16.', replyTo: q1.id
  });
  assert.equal(steered.resolvedQuestionId, q1.id);
  const answered = await waiting1;
  assert.deepEqual(
    { ok: answered.ok, answered: answered.answered, status: answered.status, answer: answered.answer, sender: answered.sender },
    { ok: true, answered: true, status: 'answered', answer: 'Yes, Postgres 16.', sender: 'parent' }
  );
  assert.equal(answered.questionId, q1.id);

  // 2. Unlabeled steering while a question is pending is bound as the answer and is
  //    never injected again on the next turn.
  const q2 = createWorkerQuestion({ dataDir, sessionId: 'ext_wait2', runId: 'run_w', question: 'Which branch?' }).question;
  const waiting2 = waitForQuestionAnswer({
    dataDir, sessionId: 'ext_wait2', questionId: q2.id, waitMs: 5_000, pollMs: 20
  });
  await sleep(30);
  enqueueSteeringMessage({ dataDir, sessionId: 'ext_wait2', body: 'Use feat/next.', replyTo: '' });
  const bound = await waiting2;
  assert.equal(bound.answered, true);
  assert.equal(bound.answer, 'Use feat/next.');
  assert.deepEqual(
    consumePendingSteeringMessages({ dataDir, sessionId: 'ext_wait2' }).messages,
    [],
    'the bound answer must not be injected a second time'
  );

  // 3. Timeout.
  const q3 = createWorkerQuestion({ dataDir, sessionId: 'ext_wait3', runId: 'run_w', question: 'Anything?' }).question;
  const timedOut = await waitForQuestionAnswer({
    dataDir, sessionId: 'ext_wait3', questionId: q3.id, waitMs: 120, pollMs: 20
  });
  assert.equal(timedOut.ok, true);
  assert.equal(timedOut.answered, false);
  assert.equal(timedOut.status, 'timed_out');
  assert.match(timedOut.message, /wait budget expired/);
  assert.equal(getWorkerCommsState({ dataDir, sessionId: 'ext_wait3' }).pendingQuestion, null);

  // 4. Abort via AbortSignal.
  const q4 = createWorkerQuestion({ dataDir, sessionId: 'ext_wait4', runId: 'run_w', question: 'Still there?' }).question;
  const controller = new AbortController();
  const waiting4 = waitForQuestionAnswer({
    dataDir, sessionId: 'ext_wait4', questionId: q4.id, waitMs: 10_000, pollMs: 20, signal: controller.signal
  });
  await sleep(40);
  controller.abort();
  const aborted = await waiting4;
  assert.equal(aborted.ok, true);
  assert.equal(aborted.answered, false);
  assert.equal(aborted.status, 'aborted');
  const stateAfterAbort = getWorkerCommsState({ dataDir, sessionId: 'ext_wait4' });
  assert.equal(stateAfterAbort.pendingQuestion, null);
  assert.equal(stateAfterAbort.questions[0].status, 'aborted');

  // 5. Unknown question id fails cleanly instead of hanging.
  const missing = await waitForQuestionAnswer({
    dataDir, sessionId: 'ext_wait4', questionId: 'q_missing', waitMs: 500, pollMs: 20
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.code, 'question-not-found');
});

// --------------------------------------------------------------- E2E: live steer

test('steering queued for a previous run is not injected into a resumed run', t => {
  const tmp = makeTempDir();
  t.after(tmp.clean);
  const dataDir = tmp.dir;
  const sessionId = 'ext_run_isolated';
  enqueueSteeringMessage({ dataDir, sessionId, runId: 'run_old', body: 'Old guidance' });
  enqueueSteeringMessage({ dataDir, sessionId, runId: 'run_new', body: 'Current guidance' });
  assert.deepEqual(consumePendingSteeringMessages({ dataDir, sessionId, runId: 'run_new' }).messages.map(message => message.body), ['Current guidance']);
});

test('the queue recovers a dead writer, expires stale replies and keeps only the current run questions', async t => {
  const { dir: dataDir, clean } = makeTempDir();
  t.after(clean);
  const sessionId = 'ext_recover';
  const runId = 'run_first';
  const lockPath = commsLockPath(dataDir, sessionId);
  mkdirSync(join(dataDir, 'external-workers', 'comms'), { recursive: true });
  const lockOwner = spawnSync(process.execPath, ['-e', `require('node:fs').writeFileSync(process.argv[1], process.pid + '.11111111-1111-1111-1111-111111111111')`, lockPath], {
    timeout: 5000, windowsHide: true, encoding: 'utf8'
  });
  assert.equal(lockOwner.status, 0, lockOwner.stderr);
  const deadOwnerDeadline = Date.now() + 5000;
  while (!isProcessDead(lockOwner.pid) && Date.now() < deadOwnerDeadline) await sleep(10);
  assert.equal(isProcessDead(lockOwner.pid), true, 'the spawned lock writer must exit before recovery is checked');

  const createdAt = 1000;
  const expiresAt = createdAt + 5000;
  const first = createWorkerQuestion({ dataDir, sessionId, runId, question: 'Proceed?', now: createdAt, expiresAt });
  assert.equal(first.ok, true, first.error);
  assert.equal(getWorkerCommsState({ dataDir, sessionId, runId, now: expiresAt }).pendingQuestion, null);
  assert.equal(enqueueSteeringMessage({ dataDir, sessionId, runId, replyTo: first.question.id, body: 'Yes', now: expiresAt }).code, 'question-not-pending');

  writeFileSync(lockPath, `${process.pid}.22222222-2222-2222-2222-222222222222`);
  const timeout = await waitForQuestionAnswer({ dataDir, sessionId, questionId: first.question.id, waitMs: 0 });
  assert.equal(timeout.status, 'timed_out');
  assert.ok(existsSync(lockPath), 'a live writer keeps its lock');
  rmSync(lockPath);

  assert.equal(enqueueSteeringMessage({ dataDir, sessionId, runId, body: 'Try again later', now: expiresAt }).ok, true);
  resolveAbandonedQuestions({ dataDir, sessionId, runId, status: 'failed' });
  assert.equal(getWorkerCommsState({ dataDir, sessionId, runId }).pendingSteeringCount, 0);
  const resumed = createWorkerQuestion({ dataDir, sessionId, runId: 'run_resume', question: 'Try again?' });
  assert.notEqual(resumed.question.id, first.question.id);
  assert.deepEqual(getWorkerCommsState({ dataDir, sessionId }).questions.map(q => q.id), [resumed.question.id]);
});

test('Direct-API workers launched without a question wake can still receive UI guidance', async t => {
  const tmp = makeTempDir();
  t.after(tmp.clean);
  const dataDir = tmp.dir;
  enableSettings(dataDir);
  const entered = Promise.withResolvers();
  const proceed = Promise.withResolvers();
  let nextTurn;
  const service = createExternalAgentService({
    dataDir,
    providerStore: makeProviderStore(),
    completeAgentTurnFn: async opts => {
      if (!opts.messages.some(message => message.role === 'assistant')) {
        entered.resolve();
        await proceed.promise;
        return { ok: true, text: '', toolCalls: [{ id: 'list', name: 'list_dir', arguments: { path: '.' } }] };
      }
      nextTurn = opts;
      return { ok: true, text: 'Finished.', toolCalls: [] };
    }
  });
  const run = service.runWorker({ prompt: 'Inspect the workspace.', cwd: tmp.dir, initialSessionId: 'ext_ui_steering' });
  await Promise.race([entered.promise, run]);
  const queued = service.steerWorker({ sessionId: 'ext_ui_steering', message: 'Only inspect the top level.', sender: 'user' });
  proceed.resolve();
  assert.equal((await run).ok, true);
  assert.equal(queued.ok, true);
  assert.equal(nextTurn.tools.some(tool => tool.name === 'ask_parent'), false);
  assert.ok(nextTurn.messages.some(message => message.role === 'user' && message.content === '[User Guidance]\nOnly inspect the top level.'));
});

test('steering queued while the model writes its final answer still gets a model step', async t => {
  const { dir: dataDir, clean } = makeTempDir();
  t.after(clean);
  const cwd = join(dataDir, 'workspace');
  mkdirSync(cwd);
  enableSettings(dataDir);
  const { promise: started, resolve: start } = Promise.withResolvers();
  const { promise: response, resolve: finishResponse } = Promise.withResolvers();
  const service = createExternalAgentService({
    dataDir,
    providerStore: makeProviderStore(),
    completeAgentTurnFn: async ({ messages }) => {
      if (!messages.some(message => message.role === 'assistant')) {
        start();
        await response;
        return { ok: true, text: 'First answer.' };
      }
      assert.ok(messages.some(message => message.content === '[User Guidance]\nTry another approach.'));
      return { ok: true, text: 'Revised answer.' };
    }
  });
  const sessionId = service.allocateSessionId();
  const worker = service.runWorker({ cwd, prompt: 'Work', initialSessionId: sessionId });
  try {
    await started;
    assert.equal(service.steerWorker({ sessionId, sender: 'user', message: 'Try another approach.' }).ok, true);
  } finally {
    finishResponse();
  }
  assert.equal((await worker).text, 'Revised answer.');
});

test('only a current reply answers a question, and the normal guidance drain cannot consume it', async t => {
  const tmp = makeTempDir();
  t.after(tmp.clean);
  const dataDir = tmp.dir;
  const sessionId = 'ext_question_isolated';
  enqueueSteeringMessage({ dataDir, sessionId, body: 'Earlier course correction' });
  const { question } = createWorkerQuestion({ dataDir, sessionId, runId: 'run_one', question: 'Which option?' });
  const wait = waitForQuestionAnswer({ dataDir, sessionId, questionId: question.id, waitMs: 1000, pollMs: 20 });
  const reply = enqueueSteeringMessage({ dataDir, sessionId, body: 'Option A', replyTo: question.id });
  const messages = consumePendingSteeringMessages({ dataDir, sessionId }).messages;
  assert.equal(reply.resolvedQuestionId, question.id);
  assert.deepEqual(messages.map(message => message.body), ['Earlier course correction']);
  assert.equal((await wait).answer, 'Option A');
  assert.equal(enqueueSteeringMessage({ dataDir, sessionId, body: 'Duplicate', replyTo: question.id }).code, 'question-not-pending');
  assert.deepEqual(consumePendingSteeringMessages({ dataDir, sessionId }).messages, []);
});

test('a running Direct-API worker receives [Parent Guidance] before turn 2 and ask_parent resumes after external_steer_worker', { timeout: 120_000 }, async t => {
  const tmp = makeTempDir('agy-steer-e2e-');
  t.after(tmp.clean);
  const dataDir = join(tmp.dir, 'data');
  const ws = join(tmp.dir, 'ws');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(ws, { recursive: true });
  writeFileSync(join(ws, 'notes.txt'), 'alpha\n', 'utf8');
  enableSettings(dataDir);

  const seenSystems = [];
  const seenGuidance = [];
  const seenAskResults = [];
  let releaseFirstTurn;
  let firstTurnSeen;
  const firstTurnGate = new Promise(resolve => { firstTurnSeen = resolve; });
  const secondTurnGate = new Promise(resolve => { releaseFirstTurn = resolve; });

  const service = createExternalAgentService({
    dataDir,
    providerStore: makeProviderStore(),
    completeAgentTurnFn: async callOpts => {
      seenSystems.push(String(callOpts.system || ''));
      const toolNames = callOpts.tools.map(tool => tool.name);
      const turn = callOpts.messages.filter(message => message.role === 'assistant').length;
      const guidance = callOpts.messages
        .filter(message => message.role === 'user' && /^\[(Parent|User) Guidance\]/.test(String(message.content)))
        .map(message => String(message.content));
      if (guidance.length) seenGuidance.push({ turn, guidance, toolNames });

      if (turn === 0) {
        // Hold turn 1 open long enough for the parent to steer mid-flight.
        firstTurnSeen();
        await secondTurnGate;
        return {
          ok: true,
          thinking: 'Reading notes.',
          text: 'Reading notes first.',
          toolCalls: [{ id: 'r1', name: 'read_file', arguments: { path: 'notes.txt' } }],
          usage: { inputTokens: 100, outputTokens: 10, cachedInputTokens: 0 }
        };
      }
      if (turn === 1) {
        return {
          ok: true,
          thinking: 'Blocked on schema choice.',
          text: 'I need a decision.',
          toolCalls: [{
            id: 'q1',
            name: 'ask_parent',
            arguments: {
              question: 'Which schema should the migration target?',
              options: ['additive-only', 'destructive'],
              waitMs: 30_000
            }
          }],
          usage: { inputTokens: 200, outputTokens: 20, cachedInputTokens: 0 }
        };
      }
      if (turn === 2) {
        const askMessage = callOpts.messages.filter(message => message.role === 'tool').at(-1);
        seenAskResults.push(askMessage ? JSON.parse(askMessage.content) : null);
        return {
          ok: true,
          thinking: 'Applying parent answer.',
          text: 'Applied additive-only schema per parent guidance.',
          toolCalls: [],
          usage: { inputTokens: 300, outputTokens: 30, cachedInputTokens: 0 }
        };
      }
      return { ok: true, text: 'Done.', toolCalls: [], usage: { inputTokens: 10, outputTokens: 1, cachedInputTokens: 0 } };
    }
  });

  const questionEvents = [];
  const guidanceEvents = [];
  const runPromise = service.runWorker({
    prompt: 'Plan the migration.',
    role: 'Migration Planner',
    cwd: ws,
    permission: 'workspace-write',
    maxSteps: 3,
    onProgress: evt => {
      if (evt?.detail === 'Live guidance received') guidanceEvents.push(evt);
    },
    onParentQuestion: event => { questionEvents.push(event); }
  });

  await firstTurnGate;
  const sessionId = service.getWorkerStatus().active[0].sessionId;

  // The worker advertises ask_parent and the protocol that disciplines it.
  assert.equal(seenSystems.length >= 1, true);
  assert.match(seenSystems[0], /ask_parent/);
  for (const rule of PARENT_COMMS_PROTOCOL_RULES) assert.ok(seenSystems[0].includes(rule));
  for (const phrase of [
    'genuine',
    'architectural fork',
    'irreversible high-risk action',
    '[Parent Guidance]',
    '[User Guidance]'
  ]) {
    assert.match(seenSystems[0], new RegExp(phrase.replace(/[[\]]/g, '\\$&')));
  }
  assert.equal(FORBIDDEN_DOT_RE.test(seenSystems[0]), false);

  // Mid-flight steering while turn 1 is still in progress.
  const steered = service.steerWorker({ sessionId, message: 'Keep the schema additive-only.', sender: 'parent' });
  assert.equal(steered.ok, true, steered.error);
  assert.equal(steered.queued, true);
  assert.equal(steered.pendingSteeringCount, 1);
  assert.match(steered.messageId, /^steer_/);
  assert.equal(steered.resolvedQuestionId, '');

  const userSteer = service.steerWorker({ sessionId, message: 'Also add a rollback note.', sender: 'user' });
  assert.equal(userSteer.ok, true, userSteer.error);
  assert.equal(userSteer.pendingSteeringCount, 2);

  // Live status/status surfaces carry the queue depth and the schema fields.
  const liveSteer = service.getWorkerStatus({ sessionId });
  assert.equal(liveSteer.worker.pendingSteeringCount, 2);
  assert.equal(liveSteer.worker.pendingQuestion, null);

  releaseFirstTurn();

  // Wait for the worker to block on ask_parent.
  for (let attempt = 0; attempt < 400 && questionEvents.length === 0; attempt += 1) await sleep(20);
  assert.equal(questionEvents.length, 1, 'ask_parent must invoke onParentQuestion exactly once');
  const event = questionEvents[0];
  assert.equal(event.sessionId, sessionId);
  assert.match(event.questionId, /^q_/);
  assert.equal(event.question, 'Which schema should the migration target?');
  assert.deepEqual(event.options, ['additive-only', 'destructive']);

  const blockedStatus = service.getWorkerStatus({ sessionId });
  assert.equal(blockedStatus.worker.phase, 'waiting_parent');
  assert.deepEqual(blockedStatus.worker.pendingQuestion, {
    id: event.questionId,
    question: event.question,
    options: event.options,
    createdAt: blockedStatus.worker.pendingQuestion.createdAt
  });
  const blockedDetail = service.getSessionDetail({ sessionId }).session;
  assert.equal(blockedDetail.pendingQuestion.id, event.questionId);

  // Answer the blocked question through the same public steering entry point.
  const answered = service.steerWorker({
    sessionId,
    message: 'Use additive-only.',
    replyTo: event.questionId
  });
  assert.equal(answered.ok, true, answered.error);
  assert.equal(answered.resolvedQuestionId, event.questionId);

  const result = await runPromise;
  assert.equal(result.ok, true, result.error);
  assert.equal(result.text, 'Applied additive-only schema per parent guidance.');

  // Guidance was injected exactly once and reached the model as one labelled turn
  // per message, labelled by sender, and never duplicated in later history.
  assert.equal(seenGuidance.length >= 1, true, 'the worker must receive the queued guidance');
  assert.deepEqual(seenGuidance[0].guidance, [
    '[Parent Guidance]\nKeep the schema additive-only.',
    '[User Guidance]\nAlso add a rollback note.'
  ]);
  assert.equal(seenGuidance[0].toolNames.includes('ask_parent'), true);
  const lastGuidance = seenGuidance.at(-1).guidance;
  assert.equal(lastGuidance.filter(line => line.startsWith('[Parent Guidance]')).length, 1);
  assert.equal(lastGuidance.filter(line => line.startsWith('[User Guidance]')).length, 1);
  assert.equal(guidanceEvents.length, 1, 'Live guidance received must be recorded once');

  const detailAfter = service.getSessionDetail({ sessionId });
  assert.equal(detailAfter.ok, true);
  const steerSteps = (detailAfter.session.turns[0]?.steps || []).filter(step => step.steering);
  assert.equal(steerSteps.length, 2, 'Direct-API steering messages must be recorded as timeline steps');
  assert.deepEqual(
    steerSteps.map(step => ({ sender: step.steering.sender, body: step.steering.body })),
    [
      { sender: 'parent', body: 'Keep the schema additive-only.' },
      { sender: 'user', body: 'Also add a rollback note.' }
    ]
  );

  assert.equal(seenAskResults.length, 1);
  assert.deepEqual(
    {
      ok: seenAskResults[0].ok,
      answered: seenAskResults[0].answered,
      answer: seenAskResults[0].answer,
      sender: seenAskResults[0].sender,
      status: seenAskResults[0].status
    },
    { ok: true, answered: true, answer: 'Use additive-only.', sender: 'parent', status: 'answered' }
  );

  // The channel is drained and no question is left pending after completion.
  const finalComms = getWorkerCommsState({ dataDir, sessionId });
  assert.equal(finalComms.pendingQuestion, null);
  assert.equal(finalComms.pendingSteeringCount, 0);
  assert.equal(finalComms.questions.every(question => question.status !== 'pending'), true);

  // deleteSession cleans the comms channel up.
  assert.equal(service.deleteSession({ sessionId }).ok, true);
  assert.equal(existsSync(commsFilePath(dataDir, sessionId)), false);
});

test('ask_parent timing out resumes the worker with a timed_out status instead of hanging', { timeout: 120_000 }, async t => {
  const tmp = makeTempDir('agy-steer-timeout-');
  t.after(tmp.clean);
  const dataDir = join(tmp.dir, 'data');
  const ws = join(tmp.dir, 'ws');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(ws, { recursive: true });
  enableSettings(dataDir);

  let turn = 0;
  let askResult = null;
  const phases = [];
  const service = createExternalAgentService({
    dataDir,
    providerStore: makeProviderStore(),
    completeAgentTurnFn: async callOpts => {
      turn += 1;
      if (turn === 1) {
        return {
          ok: true,
          text: 'Asking the parent.',
          toolCalls: [{
            id: 'q_slow',
            name: 'ask_parent',
            arguments: { question: 'Proceed?', waitMs: 500 }
          }],
          usage: { inputTokens: 50, outputTokens: 5, cachedInputTokens: 0 }
        };
      }
      askResult = JSON.parse(callOpts.messages.filter(message => message.role === 'tool').at(-1).content);
      return { ok: true, text: 'Proceeding with the documented assumption.', toolCalls: [], usage: { inputTokens: 60, outputTokens: 6, cachedInputTokens: 0 } };
    }
  });

  const result = await service.runWorker({
    prompt: 'Need a decision.',
    cwd: ws,
    permission: 'workspace-write',
    maxSteps: 2,
    onProgress: evt => { if (evt?.phase) phases.push(evt.phase); },
    // The host opts into ask_parent by supplying the parent-wake callback; without
    // it the worker keeps the plain workspace tool list.
    onParentQuestion: () => {}
  });
  assert.equal(result.ok, true, result.error);
  assert.equal(askResult.ok, true);
  assert.equal(askResult.answered, false);
  assert.equal(askResult.status, 'timed_out');
  assert.ok(phases.includes('waiting_parent'), 'live status must expose the waiting_parent phase');
  assert.equal(getWorkerCommsState({ dataDir, sessionId: result.sessionId }).pendingQuestion, null);
});

// ------------------------------------------- E2E: verified question wake + steer

test('ask_parent wakes the verified Sidecar POST /external-worker/wake, external_steer_worker resumes the worker, and the completion batch stays armed', { timeout: 120_000 }, async t => {
  const tmp = makeTempDir('agy-steer-sidecar-');
  t.after(tmp.clean);
  const dataDir = join(tmp.dir, 'data');
  const runtimeDir = join(dataDir, 'runtime');
  const ws = join(tmp.dir, 'ws');
  mkdirSync(runtimeDir, { recursive: true });
  mkdirSync(ws, { recursive: true });
  enableSettings(dataDir);

  const sidecarEnv = {
    ANTIGRAVITY_AGENTAPI_EXE: '/mock/bin/antigravity',
    ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:41777'
  };
  const agentApiCalls = [];
  const mockExecFile = async (exe, args, opts) => {
    agentApiCalls.push({ exe, args, opts });
    return { stdout: 'ok', stderr: '' };
  };

  const closeRuntime = await serveRuntime({
    directory: runtimeDir,
    version: '2.21.0',
    stop: async () => {},
    health: async () => ({ healthy: true, externalWakeCapable: isAgentApiWakeAvailable(sidecarEnv) }),
    onExternalWake: ({ batchId, generation, wakeToken }) => handleSidecarExternalWake({
      dataDir,
      batchId,
      generation,
      wakeToken,
      env: sidecarEnv,
      execFileFn: mockExecFile
    })
  });
  t.after(async () => { await closeRuntime(); });

  let releaseFirstTurn;
  let firstTurnSeen;
  const firstTurnGate = new Promise(resolve => { firstTurnSeen = resolve; });
  const secondTurnGate = new Promise(resolve => { releaseFirstTurn = resolve; });
  let askAnswer = null;

  const service = createExternalAgentService({
    dataDir,
    providerStore: makeProviderStore(),
    completeAgentTurnFn: async callOpts => {
      const turn = callOpts.messages.filter(message => message.role === 'assistant').length;
      if (turn === 0) {
        firstTurnSeen();
        await secondTurnGate;
        return {
          ok: true,
          text: 'Working.',
          toolCalls: [{ id: 'w1', name: 'list_dir', arguments: { path: '.' } }],
          usage: { inputTokens: 80, outputTokens: 8, cachedInputTokens: 0 }
        };
      }
      if (turn === 1) {
        return {
          ok: true,
          text: 'Need the parent decision.',
          toolCalls: [{
            id: 'q_side',
            name: 'ask_parent',
            arguments: { question: 'Delete the legacy table?', options: ['yes', 'no'], waitMs: 60_000 }
          }],
          usage: { inputTokens: 90, outputTokens: 9, cachedInputTokens: 0 }
        };
      }
      askAnswer = JSON.parse(callOpts.messages.filter(message => message.role === 'tool').at(-1).content);
      return { ok: true, text: 'Legacy table kept, per parent decision.', toolCalls: [], usage: { inputTokens: 95, outputTokens: 9, cachedInputTokens: 0 } };
    }
  });

  const mcp = createExternalAgentMcpServer({
    service,
    dataDir,
    runtimeDir,
    env: {},
    execFileFn: mockExecFile,
    pluginRoot: PLUGIN_ROOT
  });

  // 1. A verified pre-tool-hook claim supplies the owner conversation.
  const { recordOwnerClaim } = await import('../lib/external-wakeup.mjs');
  recordOwnerClaim({
    dataDir,
    conversationId: 'conv-parent-side',
    toolCallId: 'tc_launch_side',
    toolName: 'external_worker_run',
    prompt: 'Inspect the legacy schema',
    cwd: ws,
    role: 'Schema Auditor'
  });

  const launch = await callTool(mcp, 'external_worker_run', {
    prompt: 'Inspect the legacy schema',
    cwd: ws,
    role: 'Schema Auditor',
    async: true
  });
  assert.equal(launch.payload.ok, true, launch.payload.error);
  assert.equal(launch.payload.wakeArmed, true);
  assert.equal(launch.payload.wakeMode, 'push');
  const sessionId = launch.payload.sessionId;
  const completionBatchId = launch.payload.batchId;
  assert.equal(readBatch({ dataDir, batchId: completionBatchId }).state, 'armed');

  await firstTurnGate;
  releaseFirstTurn();

  // 2. The blocked ask_parent dispatches a one-shot question wake to the owner.
  const wakeDeadline = Date.now() + 20_000;
  while (Date.now() < wakeDeadline && agentApiCalls.length === 0) await sleep(25);
  assert.equal(agentApiCalls.length, 1, 'ask_parent must dispatch exactly one question wake');
  const wakeCall = agentApiCalls[0];
  assert.equal(wakeCall.exe, '/mock/bin/antigravity');
  assert.equal(wakeCall.args[0], 'agentapi');
  assert.equal(wakeCall.args[1], 'send-message');
  assert.equal(wakeCall.args[2], '--title');
  assert.equal(wakeCall.args[3], 'External Worker Question');
  assert.equal(wakeCall.args[4], 'conv-parent-side', 'the wake must target the verified owner only');
  const envelope = wakeCall.args[5];
  assert.match(envelope, /^\[agy-powertools external-worker question\]/);
  assert.doesNotMatch(envelope, /<\/?SYSTEM_MESSAGE>/);
  const metadata = JSON.parse(envelope.split('\n').find(line => line.startsWith('{')));
  assert.equal(metadata.v, 1);
  assert.equal(metadata.event, 'external_worker_question');
  assert.equal(metadata.sessionId, sessionId);
  assert.equal(metadata.role, 'Schema Auditor');
  assert.equal(metadata.question, 'Delete the legacy table?');
  assert.deepEqual(metadata.options, ['yes', 'no']);
  assert.match(metadata.questionId, /^q_/);
  assert.match(envelope, /external_steer_worker/);
  assert.equal(envelope.includes(ws), false, 'the question envelope must not leak local paths');

  const questionBatchId = metadata.batchId;
  assert.notEqual(questionBatchId, completionBatchId, 'question wake must use its own one-shot batch');
  const questionBatch = readBatch({ dataDir, batchId: questionBatchId });
  assert.equal(questionBatch.kind, 'question');
  assert.equal(questionBatch.state === 'sent' || questionBatch.state === 'dispatching', true);

  // 3. The worker's completion batch is still armed and was never superseded.
  const completionBatchMid = readBatch({ dataDir, batchId: completionBatchId });
  assert.equal(completionBatchMid.state, 'armed', 'the question wake must not disturb the completion batch');
  assert.equal(completionBatchMid.generation, 1);
  assert.equal(completionBatchMid.kind, undefined);

  const blockedWorker = service.getWorkerStatus({ sessionId }).worker;
  assert.equal(blockedWorker.pendingQuestion.id, metadata.questionId);
  const list = await callTool(mcp, 'external_list_workers');
  assert.equal(list.payload.activeWorkers.find(worker => worker.sessionId === sessionId)?.pendingQuestion, undefined);
  const asCompletion = await callTool(mcp, 'external_wait_workers', { batchId: questionBatchId });
  assert.equal(asCompletion.payload.code, 'question-batch');

  // 4. external_steer_worker answers with replyTo and resumes the blocked worker.
  const reply = 'No, keep the legacy table for one more release.';
  recordOwnerClaim({ dataDir, conversationId: 'conv-parent-side', toolName: 'external_steer_worker', sessionId, prompt: steeringClaimPrompt(reply, metadata.questionId) });
  const steerPayload = await callTool(mcp, 'external_steer_worker', {
    sessionId,
    message: reply,
    replyTo: metadata.questionId
  });
  assert.equal(steerPayload.isError, false);
  assert.equal(steerPayload.payload.ok, true, steerPayload.payload.error);
  assert.equal(steerPayload.payload.queued, true);
  assert.equal(steerPayload.payload.resolvedQuestionId, metadata.questionId);
  assert.match(steerPayload.payload.messageId, /^steer_/);
  assert.equal(steerPayload.payload.message.sender, 'parent');

  // 5. The worker resumes and finishes; the completion batch still dispatches.
  const finishDeadline = Date.now() + 20_000;
  let completionBatch = null;
  while (Date.now() < finishDeadline) {
    completionBatch = readBatch({ dataDir, batchId: completionBatchId });
    if (completionBatch?.state === 'sent') break;
    await sleep(25);
  }
  assert.equal(completionBatch?.state, 'sent', 'completion wake must still fire after the question round trip');
  const completionWake = agentApiCalls.find(call => String(call.args[5] || '').includes('external_worker_ready'));
  assert.ok(completionWake, 'the completion wakeup must still be delivered');
  const completionMeta = JSON.parse(String(completionWake.args[5]).split('\n').find(line => line.startsWith('{')));
  assert.equal(completionMeta.event, 'external_worker_ready');
  assert.equal(completionMeta.batchId, completionBatchId);
  assert.equal(completionMeta.ready[0].sessionId, sessionId);
  assert.equal(completionMeta.ready[0].status, 'completed');

  assert.equal(askAnswer.ok, true);
  assert.equal(askAnswer.answered, true);
  assert.equal(askAnswer.answer, 'No, keep the legacy table for one more release.');
  assert.equal(askAnswer.status, 'answered');

  const collected = await callTool(mcp, 'external_wait_workers', { batchId: completionBatchId });
  assert.equal(collected.payload.ready, true);
  assert.equal(collected.payload.results[0].text, 'Legacy table kept, per parent decision.');
  assert.equal(readBatch({ dataDir, batchId: completionBatchId }).state, 'acked');
});

test('question wakes require the verified launcher, deduplicate by question and skip stale delivery', async t => {
  const tmp = makeTempDir('agy-steer-owner-');
  t.after(tmp.clean);
  const dataDir = join(tmp.dir, 'data');
  mkdirSync(dataDir, { recursive: true });

  // No verified owner anywhere: clean refusal, no throw, no batch written.
  const orphan = await armAndDispatchQuestionWake({
    dataDir,
    sessionId: 'ext_owner1',
    runId: 'run_1',
    role: 'Worker',
    questionId: 'q_1',
    question: 'Go?',
    ownerConversationId: 'conv-untrusted',
    ownerVerified: false,
    env: {},
    fetchFn: async () => { throw new Error('must not dispatch'); },
    execFileFn: async () => { throw new Error('must not dispatch'); }
  });
  assert.deepEqual(orphan, { ok: false, wakeDispatched: false, reason: 'owner-unverified' });
  const strayFiles = existsSync(batchesDir(dataDir))
    ? readFileSync(join(tmp.dir, 'never'), 'utf8')
    : '';
  assert.equal(strayFiles, '');

  // An unverified batch that merely mentions the session never grants an owner.
  createOrUpdateBatch({
    dataDir,
    batchId: 'batch_unverified1',
    members: [{ sessionId: 'ext_owner1', runId: 'run_1' }],
    ownerConversationId: 'conv-guessed',
    ownerVerified: false,
    notifyOnComplete: true
  });
  const stillUnverified = await armAndDispatchQuestionWake({
    dataDir,
    sessionId: 'ext_owner1',
    runId: 'run_1',
    questionId: 'q_2',
    question: 'Go?',
    env: {},
    fetchFn: async () => { throw new Error('must not dispatch'); }
  });
  assert.equal(stillUnverified.reason, 'owner-unverified');

  // Waiting on a worker does not grant the waiter access to its questions.
  createOrUpdateBatch({
    dataDir,
    batchId: 'batch_verified1',
    members: [{ sessionId: 'ext_owner1', runId: 'run_1', role: 'Worker' }],
    ownerConversationId: 'conv-trusted',
    ownerVerified: true,
    notifyOnComplete: true
  });
  assert.equal(listArmedBatchesForSession({ dataDir, sessionId: 'ext_owner1' }).length >= 1, true);

  const created = createWorkerQuestion({ dataDir, sessionId: 'ext_owner1', runId: 'run_1', question: 'Proceed?' });
  assert.equal(created.ok, true);
  const wakeArgs = {
    dataDir,
    sessionId: 'ext_owner1',
    runId: 'run_1',
    role: 'Worker',
    questionId: created.question.id,
    question: 'Proceed?',
    options: ['yes'],
    env: {
      ANTIGRAVITY_AGENTAPI_EXE: '/mock/bin/antigravity',
      ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:41999'
    },
    fetchFn: async () => { throw new Error('no sidecar here'); },
    execFileFn: async () => ({ stdout: 'ok', stderr: '' })
  };
  assert.equal((await armAndDispatchQuestionWake(wakeArgs)).reason, 'owner-unverified');
  const verifiedArgs = { ...wakeArgs, ownerVerified: true, ownerConversationId: 'conv-launcher' };
  const dispatched = await armAndDispatchQuestionWake(verifiedArgs);
  assert.equal(dispatched.ok, true, dispatched.error);
  assert.equal(dispatched.wakeDispatched, true);
  assert.equal(dispatched.ownerConversationId, 'conv-launcher');
  assert.equal(dispatched.via, 'local-agentapi');
  const questionBatch = readBatch({ dataDir, batchId: dispatched.batchId });
  assert.equal(questionBatch.kind, 'question');
  assert.equal(questionBatch.question.questionId, created.question.id);
  assert.equal(questionBatch.ownerVerified, true);
  assert.equal((await armAndDispatchQuestionWake(verifiedArgs)).reason, 'question-wake-already-created');
  enqueueSteeringMessage({ dataDir, sessionId: wakeArgs.sessionId, runId: wakeArgs.runId, body: 'Yes' });
  assert.equal((await armAndDispatchQuestionWake(verifiedArgs)).reason, 'question-no-longer-pending');
});

test('a verified synchronous MCP call yields to ask_parent before the wait expires', async t => {
  const { dir: dataDir, clean } = makeTempDir();
  t.after(clean);
  const cwd = join(dataDir, 'workspace');
  mkdirSync(cwd);
  enableSettings(dataDir);
  let firstTurn = true;
  const service = createExternalAgentService({
    dataDir,
    providerStore: makeProviderStore(),
    completeAgentTurnFn: async () => {
      if (firstTurn) {
        firstTurn = false;
        return { ok: true, toolCalls: [{ id: 'ask_sync', name: 'ask_parent', arguments: { question: 'Proceed?', waitMs: 5000 } }] };
      }
      return { ok: true, text: 'Completed.' };
    }
  });
  const env = { ANTIGRAVITY_CONVERSATION_ID: 'conv-owner', ANTIGRAVITY_AGENTAPI_EXE: '/mock/bin/antigravity', ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:41999' };
  const wakes = [];
  const mcp = createExternalAgentMcpServer({ service, dataDir, env, execFileFn: async (...args) => { wakes.push(args); } });
  const launched = (await callTool(mcp, 'external_worker_run', { prompt: 'Work', cwd, waitMs: 8000 })).payload;
  assert.equal(launched.stillRunning, true);
  assert.equal(launched.pendingQuestion?.question, 'Proceed?');
  assert.deepEqual(wakes, []);
  const other = createExternalAgentMcpServer({ service, dataDir, env: { ANTIGRAVITY_CONVERSATION_ID: 'conv-other' } });
  const sessionId = launched.sessionId;
  const readFromOther = (await callTool(other, 'external_worker_run', { sessionId, waitOnly: true, waitMs: 0 })).payload;
  assert.equal(readFromOther.pendingQuestion, undefined);
  const batch = (await callTool(mcp, 'external_wait_workers', { members: [{ sessionId }], waitMs: 8000 })).payload;
  assert.equal(batch.pending?.[0]?.pendingQuestion?.id, launched.pendingQuestion.id);
  assert.equal(service.steerWorker({ sessionId, expectedRunId: 'run_old', message: 'Stale send' }).code, 'worker-not-running');
  const reply = (await callTool(mcp, 'external_steer_worker', { sessionId, message: 'Yes', replyTo: launched.pendingQuestion.id })).payload;
  assert.equal(reply.ok, true, reply.error);
  const completed = (await callTool(mcp, 'external_worker_run', { sessionId, waitOnly: true, waitMs: 5000 })).payload;
  assert.equal(completed.text, 'Completed.');
});

// ------------------------------------------------------------- MCP validation

test('MCP publishes 7 tools and external_steer_worker validates input, disabled state, and unknown workers', async t => {
  const tmp = makeTempDir('agy-steer-mcp-');
  t.after(tmp.clean);
  const dataDir = join(tmp.dir, 'data');
  const ws = join(tmp.dir, 'ws');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(ws, { recursive: true });

  assert.deepEqual(TOOLS.map(tool => tool.name), [
    'external_list_workers',
    'external_ask',
    'external_worker_run',
    'external_wait_workers',
    'external_stop_worker',
    'external_worktree_action',
    'external_steer_worker'
  ]);

  const steerTool = TOOLS.find(tool => tool.name === 'external_steer_worker');
  assert.deepEqual(steerTool.inputSchema.required, ['sessionId', 'message']);
  assert.equal(steerTool.inputSchema.additionalProperties, false);
  assert.deepEqual(Object.keys(steerTool.inputSchema.properties).sort(), ['message', 'replyTo', 'sessionId']);
  assert.match(steerTool.inputSchema.properties.message.description, /8000/);
  assert.match(steerTool.inputSchema.properties.replyTo.description, /questionId/);
  assert.equal(FORBIDDEN_DOT_RE.test(steerTool.description), false);

  // Disabled setting short-circuits before anything is inspected.
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({ enabled: true, externalSubagents: false }), 'utf8');
  let mcp = createExternalAgentMcpServer({ service: createExternalAgentService({ dataDir }), dataDir, env: {} });
  const disabled = await callTool(mcp, 'external_steer_worker', { sessionId: 'ext_a1', message: 'Go' });
  assert.equal(disabled.payload.code, 'disabled');

  enableSettings(dataDir);
  const verifiedEnv = { ANTIGRAVITY_CONVERSATION_ID: 'conv-steer-owner' };
  mcp = createExternalAgentMcpServer({ service: createExternalAgentService({ dataDir }), dataDir, env: verifiedEnv });

  for (const bad of [undefined, '', '  ', '../escape']) {
    const res = await callTool(mcp, 'external_steer_worker', { sessionId: bad, message: 'Go' });
    assert.equal(res.payload.code, 'invalid-session-id');
  }
  const missingMessage = await callTool(mcp, 'external_steer_worker', { sessionId: 'ext_missing1' });
  assert.equal(missingMessage.payload.code, 'invalid-message');
  const tooLong = await callTool(mcp, 'external_steer_worker', {
    sessionId: 'ext_missing1', message: 'x'.repeat(MAX_STEER_MESSAGE_CHARS + 1)
  });
  assert.equal(tooLong.payload.code, 'invalid-message');
  for (const replyTo of [null, false, [], ' ', '../question']) {
    const invalidReply = await callTool(mcp, 'external_steer_worker', { sessionId: 'ext_missing1', message: 'Go', replyTo });
    assert.equal(invalidReply.payload.code, 'invalid-question-id');
  }
  const extra = await callTool(mcp, 'external_steer_worker', { sessionId: 'ext_missing1', message: 'Go', sender: 'user' });
  assert.equal(extra.payload.code, 'invalid-arguments');

  const unknown = await callTool(mcp, 'external_steer_worker', { sessionId: 'ext_missing1', message: 'Go' });
  assert.equal(unknown.payload.code, 'session-not-found');

  // A finished Direct-API worker is not steerable: the parent must continue it.
  const service = createExternalAgentService({
    dataDir,
    providerStore: makeProviderStore(),
    completeAgentTurnFn: async () => ({ ok: true, text: 'Finished.', toolCalls: [], usage: { inputTokens: 5, outputTokens: 1, cachedInputTokens: 0 } })
  });
  const finished = await service.runWorker({ prompt: 'Do it.', cwd: ws, permission: 'workspace-write', parentConversationId: 'conv-steer-owner' });
  assert.equal(finished.ok, true, finished.error);
  const unverified = await callTool(createExternalAgentMcpServer({ service, dataDir, env: {} }), 'external_steer_worker', {
    sessionId: finished.sessionId, message: 'Change of plan'
  });
  assert.equal(unverified.payload.code, 'worker-owner-unverified');
  const notRunning = await callTool(createExternalAgentMcpServer({ service, dataDir, env: verifiedEnv }), 'external_steer_worker', {
    sessionId: finished.sessionId, message: 'Change of plan'
  });
  assert.equal(notRunning.payload.code, 'worker-not-running');
  assert.match(notRunning.payload.error, /not currently running/);
});

test('steerWorker rejects non Direct-API backends with steer-direct-api-only', async t => {
  const tmp = makeTempDir('agy-steer-native-');
  t.after(tmp.clean);
  const dataDir = join(tmp.dir, 'data');
  mkdirSync(join(dataDir, 'external-workers', 'sessions'), { recursive: true });
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({
    enabled: true,
    externalSubagents: true,
    externalWorkerTarget: 'codex::default',
    externalPermission: 'workspace-write'
  }), 'utf8');
  writeFileSync(join(dataDir, 'external-workers', 'sessions', 'codex_done1.json'), JSON.stringify({
    version: 2,
    backend: 'codex',
    sessionId: 'codex_done1',
    target: 'codex::default',
    role: 'Worker',
    status: 'completed',
    phase: 'completed',
    startedAt: 1,
    updatedAt: 2,
    finishedAt: 2,
    turns: [],
    messages: []
  }), 'utf8');

  const service = createExternalAgentService({ dataDir });
  // Record a live 'running' entry so the running gate is what would otherwise pass.
  mkdirSync(join(dataDir, 'external-workers', 'live-status'), { recursive: true });
  writeFileSync(join(dataDir, 'external-workers', 'live-status', 'codex_done1.json'), JSON.stringify({
    updatedAt: Date.now(),
    record: {
      sessionId: 'codex_done1',
      runId: 'run_codex1',
      backend: 'codex',
      target: 'codex::default',
      role: 'Worker',
      status: 'running',
      phase: 'running',
      pid: process.pid,
      startedAt: Date.now(),
      updatedAt: Date.now()
    }
  }), 'utf8');

  const res = service.steerWorker({ sessionId: 'codex_done1', message: 'Redirect' });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'steer-direct-api-only');
  assert.equal(FORBIDDEN_DOT_RE.test(JSON.stringify(res)), false);
});

test('steering module and helper surfaces never use forbidden middle dots or personal paths', () => {
  for (const relative of [
    'lib/external-steering.mjs',
    'lib/external-wakeup.mjs',
    'lib/external-agent.mjs',
    'scripts/external-agent-mcp.mjs',
    'scripts/external-worker-hook.mjs',
    'skills/external-subagent/SKILL.md',
    'hooks.json',
    'tests/external-steering.test.mjs'
  ]) {
    const content = readFileSync(new URL(`../${relative}`, import.meta.url), 'utf8');
    assert.equal(FORBIDDEN_DOT_RE.test(content), false, `Forbidden middle dot found in ${relative}`);
    assert.equal(new RegExp('node' + ':sqlite').test(content), false, `SQLite usage is forbidden in ${relative}`);
  }
});

test('steering works on file systems without hard links and still respects a held lock (#843)', t => {
  const tmp = makeTempDir();
  t.mock.method(fs, 'linkSync', () => { throw Object.assign(new Error('EISDIR: illegal operation on a directory, link'), { code: 'EISDIR' }); });
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); tmp.clean(); });
  const dataDir = join(tmp.dir, 'data');
  const target = { dataDir, sessionId: 'ext_exfat1' };
  assert.equal(enqueueSteeringMessage({ ...target, body: 'first' }).ok, true);

  const comms = join(dataDir, 'external-workers', 'comms');
  assert.deepEqual(readdirSync(comms), ['ext_exfat1.json']);
  const lock = join(comms, 'ext_exfat1.lock');
  writeFileSync(lock, `${process.pid}.${'a'.repeat(8)}-${'b'.repeat(27)}`);
  assert.equal(enqueueSteeringMessage({ ...target, body: 'blocked' }).code, 'steer-lock-busy');
  rmSync(lock);
  assert.deepEqual(consumePendingSteeringMessages(target).messages.map(message => message.body), ['first']);
});

test('steerWorker accepts running Claude workers that declare supportsSteering and records steering steps', async t => {
  const tmp = makeTempDir('agy-steer-claude-');
  t.after(tmp.clean);
  const dataDir = join(tmp.dir, 'data');
  const ws = join(tmp.dir, 'ws');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(ws, { recursive: true });
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({
    externalSubagents: true,
    externalPermission: 'full-access',
    externalWorkerTarget: 'claude::default'
  }), 'utf8');
  const service = createExternalAgentService({
    dataDir,
    listClaudeModelsFn: async () => ({
      available: true,
      path: '/usr/local/bin/claude',
      fromPath: true,
      version: '2.1.259',
      defaultModel: 'claude-sonnet-4-6',
      defaultEffort: '',
      models: []
    }),
    runClaudeExecFn: async ({ commsDataDir, workerSessionId, workerRunId, onProgress }) => {
      assert.equal(commsDataDir, dataDir);
      assert.ok(workerSessionId && workerRunId);
      const liveStatus = service.getWorkerStatus({ sessionId: workerSessionId });
      assert.equal(liveStatus.active[0]?.supportsSteering, true);
      const steered = service.steerWorker({
        sessionId: workerSessionId,
        expectedRunId: workerRunId,
        sender: 'user',
        message: 'Focus on tests first'
      });
      assert.equal(steered.ok, true);
      assert.equal(steered.queued, true);
      const consumed = consumePendingSteeringMessages({ dataDir: commsDataDir, sessionId: workerSessionId, runId: workerRunId });
      assert.equal(consumed.messages.length, 1);
      const step = {
        index: 1,
        startedAt: Date.now(),
        steering: {
          id: consumed.messages[0].id,
          sender: consumed.messages[0].sender,
          body: consumed.messages[0].body,
          createdAt: consumed.messages[0].createdAt
        }
      };
      onProgress?.({ phase: 'thinking', eventType: 'steer', step: 1, steps: [step], text: '' });
      return {
        phase: 'completed',
        eventType: 'result',
        step: 1,
        steps: [step],
        text: 'done',
        model: 'claude-sonnet-4-6',
        sessionId: 'cs_live_1',
        claudeSessionId: 'cs_live_1',
        usage: { inputTokens: 10, outputTokens: 5, cachedInputTokens: 0, totalTokens: 15 },
        durationMs: 25
      };
    }
  });

  const runRes = await service.runWorker({
    target: 'claude::default',
    prompt: 'Refactor helper',
    cwd: ws,
    permission: 'read-only'
  });
  assert.equal(runRes.ok, true);
  assert.equal(runRes.status, 'completed');
  const detail = service.getSessionDetail({ sessionId: runRes.sessionId });
  assert.equal(detail.ok, true);
  assert.equal(detail.session.supportsSteering, true);
  const steerStep = (detail.session.turns[0]?.steps || []).find(s => s.steering);
  assert.ok(steerStep, 'Claude session detail must persist steering timeline step');
  assert.equal(steerStep.steering.sender, 'user');
  assert.equal(steerStep.steering.body, 'Focus on tests first');
});

test('steerWorker accepts running Codex app-server workers, persists steering steps, and disables steering on codex exec fallback', async t => {
  const tmp = makeTempDir('agy-steer-codex-');
  t.after(tmp.clean);
  const dataDir = join(tmp.dir, 'data');
  const ws = join(tmp.dir, 'ws');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(ws, { recursive: true });
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({
    externalSubagents: true,
    externalPermission: 'full-access',
    externalWorkerTarget: 'codex::default'
  }), 'utf8');

  const listCodexModelsFn = async () => ({
    available: true,
    path: '/usr/local/bin/codex',
    fromPath: true,
    source: 'codex-cli',
    defaultModel: 'gpt-5.4',
    models: []
  });

  // 1. Codex app-server path advertises supportsSteering, accepts live steerWorker, and persists steering step.
  const service = createExternalAgentService({
    dataDir,
    listCodexModelsFn,
    runCodexAppServerFn: async ({ commsDataDir, workerSessionId, workerRunId, onStepUpdate }) => {
      assert.equal(commsDataDir, dataDir);
      assert.ok(workerSessionId && workerRunId);
      const liveStatus = service.getWorkerStatus({ sessionId: workerSessionId });
      assert.equal(liveStatus.active[0]?.supportsSteering, true);
      const steered = service.steerWorker({
        sessionId: workerSessionId,
        expectedRunId: workerRunId,
        sender: 'parent',
        message: 'Check error handling first'
      });
      assert.equal(steered.ok, true);
      assert.equal(steered.queued, true);
      const consumed = consumePendingSteeringMessages({ dataDir: commsDataDir, sessionId: workerSessionId, runId: workerRunId });
      assert.equal(consumed.messages.length, 1);
      const steerStep = {
        index: 1,
        startedAt: Date.now(),
        thinking: '',
        thinkingDurationMs: 0,
        text: '',
        toolCalls: [],
        steering: {
          id: consumed.messages[0].id,
          sender: consumed.messages[0].sender,
          body: consumed.messages[0].body,
          createdAt: consumed.messages[0].createdAt
        }
      };
      onStepUpdate?.({ phase: 'thinking', eventType: 'steer', threadId: 'thread_codex_live_1', steps: [steerStep], finalText: '' });
      return {
        ok: true,
        threadId: 'thread_codex_live_1',
        steps: [steerStep],
        text: 'Checked error handling',
        usage: { inputTokens: 20, outputTokens: 10, cachedInputTokens: 0, totalTokens: 30 },
        durationMs: 30
      };
    }
  });

  const runRes = await service.runWorker({
    target: 'codex::default',
    prompt: 'Audit handler',
    cwd: ws,
    permission: 'read-only'
  });
  assert.equal(runRes.ok, true);
  assert.equal(runRes.supportsSteering, true);
  const detail = service.getSessionDetail({ sessionId: runRes.sessionId });
  assert.equal(detail.ok, true);
  assert.equal(detail.session.supportsSteering, true);
  const savedSteer = (detail.session.turns[0]?.steps || []).find(s => s.steering);
  assert.ok(savedSteer, 'Codex session detail must persist steering timeline step');
  assert.equal(savedSteer.steering.sender, 'parent');
  assert.equal(savedSteer.steering.body, 'Check error handling first');

  // 2. When app-server falls back to codex exec, onFallbackToExec clears supportsSteering and steerWorker rejects.
  const fallbackService = createExternalAgentService({
    dataDir,
    listCodexModelsFn,
    runCodexAppServerFn: async ({ workerSessionId, onFallbackToExec }) => {
      onFallbackToExec?.(new Error('app-server unavailable'));
      const liveStatus = fallbackService.getWorkerStatus({ sessionId: workerSessionId });
      assert.notEqual(liveStatus.active[0]?.supportsSteering, true);
      const rejected = fallbackService.steerWorker({ sessionId: workerSessionId, message: 'Too late' });
      assert.equal(rejected.ok, false);
      assert.equal(rejected.code, 'steer-direct-api-only');
      return {
        ok: true,
        threadId: 'thread_codex_fallback_1',
        steps: [],
        text: 'Exec fallback complete',
        durationMs: 20
      };
    }
  });

  const fbRes = await fallbackService.runWorker({
    target: 'codex::default',
    prompt: 'Fallback audit',
    cwd: ws,
    permission: 'read-only'
  });
  assert.equal(fbRes.ok, true);
  assert.notEqual(fbRes.supportsSteering, true);
});
