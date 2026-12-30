import test from 'node:test';
import assert from 'node:assert/strict';
import { fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createExternalAgentService } from '../lib/external-agent.mjs';
import { createOrUpdateBatch, evaluateBatchWakeup, readBatch, reconcileDeadWorkerBatches, recordOwnerClaim } from '../lib/external-wakeup.mjs';
import { appendMcpErrorLog, createExternalAgentMcpServer, MCP_ERROR_LOG_MAX_BYTES } from '../scripts/external-agent-mcp.mjs';

function isolatedChildEnv(dataDir) {
  const env = { ...process.env, PLUGIN_DATA: dataDir };
  for (const key of [
    'ANTIGRAVITY_CONVERSATION_ID',
    'ANTIGRAVITY_AGENTAPI_EXE',
    'ANTIGRAVITY_LS_ADDRESS',
    'ANTIGRAVITY_CSRF_TOKEN',
    'ANTIGRAVITY_TRAJECTORY_ID'
  ]) {
    delete env[key];
  }
  return env;
}

test('MCP stdio shutdown cancels an in-flight call and its worker without clobbering another process', { timeout: 10_000 }, async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-shutdown-'));
  const cwd = join(dataDir, 'workspace');
  mkdirSync(cwd);
  const children = [];
  const requests = [];
  const upstream = createServer((req, res) => {
    req.resume();
    requests.push(res);
    upstream.emit('worker-request');
  });
  t.after(async () => {
    for (const child of children) {
      child.stdin.destroy();
      if (child.exitCode === null && child.signalCode === null) {
        const closed = once(child, 'close');
        child.kill('SIGKILL');
        await closed;
      }
    }
    upstream.closeAllConnections();
    await new Promise(resolve => upstream.close(resolve));
    rmSync(dataDir, { recursive: true, force: true });
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');

  writeFileSync(join(dataDir, 'ai-providers.json'), JSON.stringify({
    providers: [{
      id: 'prov_local',
      name: 'Local fixture',
      protocol: 'openai',
      baseUrl: 'http://127.0.0.1:' + upstream.address().port + '/v1',
      apiKey: 'fixture',
      models: ['gpt-test']
    }]
  }));
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({
    enabled: true,
    externalSubagents: true,
    externalWorkerTarget: 'prov_local::gpt-test'
  }));

  const startWorker = waitMs => {
    const entry = fileURLToPath(new URL('../scripts/external-agent-mcp.mjs', import.meta.url));
    const child = spawn(process.execPath, [entry], {
      env: isolatedChildEnv(dataDir),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    });
    children.push(child);
    child.stdout.resume();
    child.stderr.resume();
    child.stdin.write(JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'external_worker_run', arguments: { prompt: 'Wait for provider', cwd, waitMs } }
    }) + '\n');
    return child;
  };
  const reader = createExternalAgentService({ dataDir });
  const waiting = startWorker(150_000);
  await once(upstream, 'worker-request');
  const background = startWorker(0);
  await once(upstream, 'worker-request');

  const active = reader.getWorkerStatus().active;
  assert.equal(active.length, 2);
  assert.deepEqual(new Set(active.map(worker => worker.pid)), new Set([waiting.pid, background.pid]));
  const waitingClosed = once(waiting, 'close');
  waiting.stdin.end();
  assert.deepEqual(await waitingClosed, [0, null]);
  const statusFiles = readdirSync(join(dataDir, 'external-workers', 'live-status'));
  assert.deepEqual(statusFiles.sort(), active.map(worker => worker.sessionId + '.json').sort());
  const afterClose = reader.getWorkerStatus();
  assert.deepEqual(afterClose.active.map(worker => worker.pid), [background.pid]);
  assert.deepEqual(afterClose.recent.map(worker => [worker.pid, worker.status]), [[waiting.pid, 'aborted']]);
  assert.equal(reader.getSessionDetail({ sessionId: afterClose.recent[0].sessionId }).session.status, 'aborted');

  const backgroundClosed = once(background, 'close');
  if (process.platform === 'win32') background.stdin.end();
  else background.kill('SIGTERM');
  assert.deepEqual(await backgroundClosed, [0, null]);
  const finished = reader.getWorkerStatus();
  assert.deepEqual(finished.active, []);
  assert.deepEqual(finished.recent.map(worker => worker.status), ['aborted', 'aborted']);
  assert.ok(requests.every(res => res.destroyed));
});

test('external_worker_run exposes and forwards Codex idleTimeoutMs for launches and follow-ups', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-idle-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({ enabled: true, externalSubagents: true }));
  const calls = [];
  const service = createExternalAgentService({
    dataDir,
    listCodexModelsFn: async () => ({ available: true, path: 'fake-codex', defaultModel: 'gpt-test', models: [] }),
    runCodexExecFn: async options => {
      calls.push(options);
      return { ok: true, text: 'Done', threadId: 'thread_idle_mcp', durationMs: 1 };
    }
  });
  const mcp = createExternalAgentMcpServer({ service, dataDir });
  const tool = mcp.tools.find(tool => tool.name === 'external_worker_run');
  assert.equal(tool.inputSchema.properties.idleTimeoutMs.type, 'integer');
  assert.match(tool.description, /15-minute.*idleTimeoutMs/);
  const run = async args => {
    const result = await mcp.handleToolCall({
      name: 'external_worker_run',
      arguments: { target: 'codex::default', prompt: 'Do work', cwd: dataDir, ...args }
    });
    const payload = JSON.parse(result.content[0].text);
    assert.equal(payload.ok, true, payload.error);
    return payload.sessionId;
  };

  const sessionId = await run({ idleTimeoutMs: 60_000 });
  await run({ sessionId, idleTimeoutMs: 1 });
  await run({ sessionId, idleTimeoutMs: 2_000_000, timeoutMs: 90_000 });
  await run({ idleTimeoutMs: 10_000, timeoutMs: 1000 });
  await run({});
  assert.deepEqual(calls.map(options => options.idleTimeoutMs), [60_000, 30_000, 90_000, 1000, undefined]);
  assert.deepEqual(calls.map(options => options.sessionId), ['', 'thread_idle_mcp', 'thread_idle_mcp', '', '']);
});

test('external_worker_run honors explicit Direct API step limits and renders unlimited progress without a total', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-steps-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const target = 'prov_test::gpt-test';
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({
    externalSubagents: true, externalWorkerTarget: target
  }));
  let modelTurns = 0;
  let toolSteps = 0;
  const service = createExternalAgentService({
    dataDir,
    providerStore: {
      resolveModel: () => ({
        ok: true, protocol: 'openai', model: 'gpt-test',
        provider: { name: 'Fixture' }, baseUrl: 'https://example.invalid/v1'
      })
    },
    completeAgentTurnFn: async () => ++modelTurns <= toolSteps
      ? { toolCalls: [{ name: 'list_dir', arguments: { path: '.', maxEntries: modelTurns } }] }
      : { text: 'Done' }
  });
  const messages = [];
  const mcp = createExternalAgentMcpServer({ service, dataDir, writeMessage: message => messages.push(message) });
  const schema = mcp.tools.find(tool => tool.name === 'external_worker_run').inputSchema.properties;
  assert.equal(schema.maxSteps.minimum, 0);
  assert.match(schema.maxSteps.description, /0 for unlimited steps \(default\)/);
  assert.match(schema.timeoutMs.description, /default 7200000.*up to 14400000/);

  for (const maxSteps of [3, 36, 0]) {
    modelTurns = 0;
    messages.length = 0;
    toolSteps = maxSteps || 1;
    const response = await mcp.handleToolCall({
      name: 'external_worker_run',
      arguments: { prompt: 'List the workspace', cwd: dataDir, maxSteps },
      _meta: { progressToken: 'steps' }
    });
    const result = JSON.parse(response.content[0].text);
    assert.equal(result.ok, true, result.error);
    assert.equal(result.steps, maxSteps || 2);
    assert.equal(modelTurns, result.steps);
    assert.equal(result.truncatedByMaxSteps, maxSteps > 0);

    const thinking = messages.find(message => message.params?.message?.includes('waiting for model')).params;
    assert.equal(thinking.total, maxSteps || undefined);
    assert.equal(thinking.message, `[thinking] Step 1${maxSteps ? `/${maxSteps}` : ''}: waiting for model`);
  }
});

test('Issue #307: MCP tools expose and forward Codex images & ephemeral, block resuming ephemeral sessions, and enforce explicit model imageInput metadata', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-307-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const imgPath = join(dataDir, 'ui.png');
  writeFileSync(imgPath, 'pngdata');
  const validPngPath = join(dataDir, 'valid.png');
  writeFileSync(validPngPath, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({ enabled: true, externalSubagents: true }));
  writeFileSync(join(dataDir, 'ai-providers.json'), JSON.stringify({
    providers: [{
      id: 'p1',
      name: 'Direct',
      protocol: 'openai',
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-test',
      models: ['gpt-test', 'text-only'],
      modelMeta: { 'text-only': { imageInput: false } }
    }]
  }));

  const calls = [];
  const directCalls = [];
  const service = createExternalAgentService({
    dataDir,
    listCodexModelsFn: async () => ({ available: true, path: 'fake-codex', defaultModel: 'gpt-test', models: [] }),
    runCodexExecFn: async options => {
      calls.push(options);
      return {
        ok: true,
        text: 'Analyzed image',
        threadId: 'thread_ephem_mcp',
        resumeCommand: options.ephemeral ? '' : 'codex resume thread_ephem_mcp',
        ...(options.ephemeral ? { ephemeral: true, resumable: false } : {}),
        durationMs: 1
      };
    },
    completeAgentTurnFn: async opts => {
      directCalls.push(opts);
      return { ok: true, text: 'Direct saw image', thinking: '', toolCalls: [], usage: { inputTokens: 12, outputTokens: 6 } };
    }
  });
  const mcp = createExternalAgentMcpServer({ service, dataDir });
  for (const name of ['external_ask', 'external_worker_run']) {
    const tool = mcp.tools.find(item => item.name === name);
    assert.equal(tool.inputSchema.properties.images.type, 'array');
    assert.equal(tool.inputSchema.properties.ephemeral.type, 'boolean');
  }

  // 1. external_ask forwards images & ephemeral to Codex
  const askRes = await mcp.handleToolCall({
    name: 'external_ask',
    arguments: { target: 'codex::default', prompt: 'check image', images: [imgPath], ephemeral: true }
  });
  const askPayload = JSON.parse(askRes.content[0].text);
  assert.equal(askPayload.ok, true);
  assert.equal(askPayload.ephemeral, true);
  assert.equal(askPayload.resumable, false);
  assert.equal(askPayload.resumeCommand, '');
  assert.deepEqual(calls[0].images, [imgPath]);
  assert.equal(calls[0].ephemeral, true);

  // 2. external_worker_run forwards images & ephemeral, and refuses resuming that ephemeral session
  const runRes = await mcp.handleToolCall({
    name: 'external_worker_run',
    arguments: { target: 'codex::default', prompt: 'check layout', cwd: dataDir, images: ['ui.png'], ephemeral: true }
  });
  const runPayload = JSON.parse(runRes.content[0].text);
  assert.equal(runPayload.ok, true);
  assert.equal(runPayload.ephemeral, true);
  assert.equal(runPayload.resumable, false);
  assert.equal(runPayload.resumeCommand, '');
  assert.deepEqual(calls[1].images, [imgPath]);
  assert.equal(calls[1].ephemeral, true);

  const resumeRes = await mcp.handleToolCall({
    name: 'external_worker_run',
    arguments: { sessionId: runPayload.sessionId, prompt: 'continue', cwd: dataDir }
  });
  const resumePayload = JSON.parse(resumeRes.content[0].text);
  assert.equal(resumePayload.ok, false);
  assert.equal(resumePayload.code, 'ephemeral-session-not-resumable');

  // 3. Direct-API target forwards valid PNG when vision metadata is unknown, rejects corrupt PNG, and rejects models explicitly marked imageInput: false
  const apiValidRes = await mcp.handleToolCall({
    name: 'external_ask',
    arguments: { target: 'p1::gpt-test', prompt: 'check', images: [validPngPath] }
  });
  const apiValidPayload = JSON.parse(apiValidRes.content[0].text);
  assert.equal(apiValidPayload.ok, true);
  assert.equal(directCalls.length, 1);
  assert.equal(directCalls[0].messages[0].images.length, 1);
  assert.equal(directCalls[0].messages[0].images[0].mimeType, 'image/png');

  const apiCorruptRes = await mcp.handleToolCall({
    name: 'external_ask',
    arguments: { target: 'p1::gpt-test', prompt: 'check', images: [imgPath] }
  });
  const apiCorruptPayload = JSON.parse(apiCorruptRes.content[0].text);
  assert.equal(apiCorruptPayload.ok, false);
  assert.equal(apiCorruptPayload.code, 'invalid-image');

  const apiTextOnlyRes = await mcp.handleToolCall({
    name: 'external_ask',
    arguments: { target: 'p1::text-only', prompt: 'check', images: [validPngPath] }
  });
  const apiTextOnlyPayload = JSON.parse(apiTextOnlyRes.content[0].text);
  assert.equal(apiTextOnlyPayload.ok, false);
  assert.equal(apiTextOnlyPayload.code, 'unsupported-images');
});

test('Issue #422: MCP server exposes lock guidance and enforces configured target and effort unless override is enabled', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-422-'));
  const cwd = join(dataDir, 'ws');
  mkdirSync(cwd, { recursive: true });
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));

  const settingsPath = join(dataDir, 'settings.json');
  writeFileSync(settingsPath, JSON.stringify({
    enabled: true,
    externalSubagents: true,
    externalWorkerTarget: 'p1::model-configured',
    externalWorkerEffort: 'high',
    externalPermission: 'read-only'
  }), 'utf8');

  const seenCalls = [];
  const providerStore = {
    list: () => [{ id: 'p1', name: 'Direct', protocol: 'openai', baseUrl: 'https://api.example.com/v1', apiKey: 'sk-test', models: ['model-configured', 'model-other'] }],
    resolveModel: ref => ({
      ok: true,
      provider: { id: 'p1', name: 'Direct', protocol: 'openai' },
      protocol: 'openai',
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-test',
      model: String(ref || '').split('::')[1]
    }),
    resolveModelAsync: async ref => providerStore.resolveModel(ref)
  };
  const service = createExternalAgentService({
    dataDir,
    providerStore,
    listCodexModelsFn: async () => ({ available: false, path: '', defaultModel: '', models: [] }),
    completeAgentTurnFn: async opts => {
      seenCalls.push({ model: opts.model, reasoningEffort: opts.reasoningEffort });
      return { ok: true, text: 'done', thinking: '', toolCalls: [], usage: { inputTokens: 10, outputTokens: 5 } };
    }
  });
  const mcp = createExternalAgentMcpServer({ service, dataDir });

  // Tool descriptions document lock and omit-by-default guidance
  const listTool = mcp.tools.find(item => item.name === 'external_list_workers');
  const askTool = mcp.tools.find(item => item.name === 'external_ask');
  const runTool = mcp.tools.find(item => item.name === 'external_worker_run');
  assert.match(listTool.description, /allowModelOverride/);
  assert.match(askTool.description, /Omit target and reasoningEffort/i);
  assert.match(runTool.description, /Omit target and reasoningEffort/i);
  assert.match(askTool.inputSchema.properties.target.description, /locked/i);
  assert.match(askTool.inputSchema.properties.reasoningEffort.description, /locked/i);
  assert.match(runTool.inputSchema.properties.target.description, /locked/i);
  assert.match(runTool.inputSchema.properties.reasoningEffort.description, /locked/i);

  const listPayload = JSON.parse((await mcp.handleToolCall({ name: 'external_list_workers', arguments: {} })).content[0].text);
  assert.equal(listPayload.configured.allowModelOverride, false);

  const askPayload = JSON.parse((await mcp.handleToolCall({
    name: 'external_ask',
    arguments: { target: 'p1::model-other', reasoningEffort: 'low', prompt: 'Hello' }
  })).content[0].text);
  assert.equal(askPayload.ok, true);
  assert.equal(askPayload.target, 'p1::model-configured');
  assert.equal(askPayload.reasoningEffort, 'high');
  assert.equal(askPayload.targetLocked, true);
  assert.equal(askPayload.effortLocked, true);

  const runPayload = JSON.parse((await mcp.handleToolCall({
    name: 'external_worker_run',
    arguments: { target: 'codex::other', reasoningEffort: 'low', prompt: 'Work', cwd }
  })).content[0].text);
  assert.equal(runPayload.ok, true);
  assert.ok(runPayload.sessionId.startsWith('ext_'));
  assert.equal(runPayload.target, 'p1::model-configured');
  assert.equal(runPayload.reasoningEffort, 'high');
  assert.equal(runPayload.targetLocked, true);
  assert.equal(runPayload.effortLocked, true);

  writeFileSync(settingsPath, JSON.stringify({
    enabled: true,
    externalSubagents: true,
    externalWorkerTarget: 'p1::model-configured',
    externalWorkerEffort: 'high',
    externalAllowModelOverride: true,
    externalPermission: 'read-only'
  }), 'utf8');

  const unlockedPayload = JSON.parse((await mcp.handleToolCall({
    name: 'external_ask',
    arguments: { target: 'p1::model-other', reasoningEffort: 'low', prompt: 'Hello override' }
  })).content[0].text);
  assert.equal(unlockedPayload.ok, true);
  assert.equal(unlockedPayload.target, 'p1::model-other');
  assert.equal(unlockedPayload.reasoningEffort, 'low');
  assert.equal(unlockedPayload.targetLocked, undefined);
  assert.equal(unlockedPayload.effortLocked, undefined);
  assert.deepEqual(seenCalls.at(-1), { model: 'model-other', reasoningEffort: 'low' });
});

test('external_stop_worker: schema, sessionId validation, real abort of a hanging worker, and idempotent repeat', { timeout: 30_000 }, async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-stop-'));
  const cwd = join(dataDir, 'ws');
  mkdirSync(cwd, { recursive: true });
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({
    enabled: true,
    externalSubagents: true,
    externalWorkerTarget: 'p1::gpt-test',
    externalPermission: 'workspace-write'
  }));
  writeFileSync(join(dataDir, 'ai-providers.json'), JSON.stringify({
    providers: [{ id: 'p1', name: 'Direct', protocol: 'openai', baseUrl: 'https://api.example.com/v1', apiKey: 'sk-test', models: ['gpt-test'] }]
  }));

  const providerStore = {
    list: () => [{ id: 'p1', name: 'Direct', protocol: 'openai', baseUrl: 'https://api.example.com/v1', apiKey: 'sk-test', models: ['gpt-test'] }],
    get: id => (id === 'p1' ? { id: 'p1', name: 'Direct', protocol: 'openai', baseUrl: 'https://api.example.com/v1', apiKey: 'sk-test', models: ['gpt-test'] } : null),
    resolveModel: ref => ({
      ok: true,
      provider: { id: 'p1', name: 'Direct', protocol: 'openai' },
      protocol: 'openai',
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-test',
      model: String(ref || '').split('::')[1]
    }),
    resolveModelAsync: async ref => providerStore.resolveModel(ref)
  };

  let observedSignal = null;
  let turnStarted = 0;
  const service = createExternalAgentService({
    dataDir,
    providerStore,
    listCodexModelsFn: async () => ({ available: false, path: '', defaultModel: '', models: [] }),
    completeAgentTurnFn: async ({ messages, signal }) => {
      turnStarted += 1;
      observedSignal = signal;
      if (String(messages?.[0]?.content || '') !== 'HANG_FOREVER') {
        return { ok: true, text: 'Quick task done.', thinking: '', toolCalls: [], usage: { inputTokens: 10, outputTokens: 5 } };
      }
      return await new Promise((resolveTurn, rejectTurn) => {
        // Keep a ref'd handle while the simulated network turn is in flight so Node's test
        // runner does not trigger beforeExit while waiting for the unref'd abort poller.
        const keepAlive = setTimeout(() => {
          resolveTurn({ ok: true, text: 'Hanging fallback', thinking: '', toolCalls: [] });
        }, 20_000);
        const onAbort = () => {
          clearTimeout(keepAlive);
          const err = new Error('Aborted by user');
          err.name = 'AbortError';
          err.code = 'ABORT_ERR';
          rejectTurn(err);
        };
        if (signal?.aborted) {
          onAbort();
          return;
        }
        signal?.addEventListener('abort', onAbort, { once: true });
      });
    }
  });

  const env = { ANTIGRAVITY_CONVERSATION_ID: 'conv-stop-owner' };
  const mcp = createExternalAgentMcpServer({ service, dataDir, env });
  t.after(async () => { await mcp.shutdown({ abortActive: true, graceMs: 0, settleTimeoutMs: 500 }); });

  const callTool = async (name, args) => {
    const res = await mcp.handleToolCall({ name, arguments: args });
    return { isError: res.isError, payload: JSON.parse(res.content[0].text) };
  };

  // 1. tools/list advertises external_stop_worker with the documented schema
  const stopTool = mcp.tools.find(item => item.name === 'external_stop_worker');
  assert.ok(stopTool, 'external_stop_worker must be exported in TOOLS');
  assert.deepEqual(stopTool.inputSchema.required, ['sessionId']);
  assert.equal(stopTool.inputSchema.properties.sessionId.type, 'string');
  assert.equal(stopTool.inputSchema.properties.reason.type, 'string');
  assert.equal(stopTool.inputSchema.additionalProperties, false);
  assert.match(stopTool.description, /idempotent/i);
  assert.match(stopTool.description, /sessionId/);

  // 2. Missing / invalid sessionId is rejected with a coded error
  const missing = await callTool('external_stop_worker', {});
  assert.equal(missing.isError, true);
  assert.equal(missing.payload.ok, false);
  assert.equal(missing.payload.code, 'invalid-session-id');

  const blank = await callTool('external_stop_worker', { sessionId: '   ' });
  assert.equal(blank.payload.ok, false);
  assert.equal(blank.payload.code, 'invalid-session-id');

  const malformed = await callTool('external_stop_worker', { sessionId: 'bad id!!/../x' });
  assert.equal(malformed.payload.ok, false);
  assert.equal(malformed.payload.code, 'invalid-session-id');

  // 3. Unknown-but-valid sessionId is a non-fatal no-op (status: not-running)
  const unknown = await callTool('external_stop_worker', { sessionId: 'ext_not_a_real_session' });
  assert.equal(unknown.isError, false);
  assert.equal(unknown.payload.ok, true);
  assert.equal(unknown.payload.aborted, false);
  assert.equal(unknown.payload.status, 'not-running');

  // 4. Launch a hanging background worker, then stop it by sessionId
  const launch = await callTool('external_worker_run', {
    prompt: 'HANG_FOREVER',
    cwd,
    role: 'Hanging Worker',
    async: true
  });
  assert.equal(launch.isError, false);
  assert.equal(launch.payload.stillRunning, true);
  const sessionId = launch.payload.sessionId;
  assert.ok(sessionId);
  assert.equal(turnStarted, 1);
  assert.equal(observedSignal?.aborted, false);
  assert.equal(mcp.backgroundJobs.get(sessionId)?.done, false);

  const other = createExternalAgentMcpServer({
    service, dataDir, env: { ANTIGRAVITY_CONVERSATION_ID: 'conv-stop-other' }
  });
  const attempted = await other.handleToolCall({
    name: 'external_stop_worker', arguments: { sessionId }, _meta: { conversationId: 'conv-stop-owner' }
  });
  assert.equal(JSON.parse(attempted.content[0].text).status, 'not-running');
  assert.equal(observedSignal.aborted, false);

  const settingsPath = join(dataDir, 'settings.json');
  const originalSettings = readFileSync(settingsPath, 'utf8');
  writeFileSync(settingsPath, JSON.stringify({ enabled: true, externalSubagents: false }));
  const disabled = await callTool('external_stop_worker', { sessionId });
  assert.equal(disabled.payload.code, 'disabled');
  assert.equal(observedSignal.aborted, false);
  writeFileSync(settingsPath, originalSettings);

  const stop = await callTool('external_stop_worker', { sessionId, reason: 'no longer needed' });
  assert.equal(stop.isError, false, stop.payload.error);
  assert.equal(stop.payload.ok, true);
  assert.equal(stop.payload.sessionId, sessionId);
  assert.equal(stop.payload.aborted, true);
  assert.equal(stop.payload.status, 'aborted');
  assert.equal(stop.payload.reason, 'no longer needed');
  assert.match(stop.payload.message, /aborted/i);
  assert.equal(observedSignal?.aborted, true, 'abort controller must be signalled');
  assert.equal(mcp.backgroundJobs.get(sessionId)?.done, true);

  // Worker transitions to aborted both on disk and through the wait tool
  assert.equal(service.getSessionDetail({ sessionId }).session.status, 'aborted');
  const waited = await callTool('external_wait_workers', { members: [{ sessionId }], waitMs: 0 });
  assert.equal(waited.payload.ready, true);
  assert.equal(waited.payload.results.length, 1);
  assert.equal(waited.payload.results[0].status, 'aborted');
  assert.equal(waited.payload.results[0].ok, false);

  // 5. A second stop call is idempotent: ok: true, aborted: false, current status reported
  const stopAgain = await callTool('external_stop_worker', { sessionId });
  assert.equal(stopAgain.isError, false);
  assert.equal(stopAgain.payload.ok, true);
  assert.equal(stopAgain.payload.sessionId, sessionId);
  assert.equal(stopAgain.payload.aborted, false);
  assert.equal(stopAgain.payload.status, 'aborted');
  assert.equal(stopAgain.payload.reason, undefined);

  // 6. Stopping an already-completed worker is also a clean no-op
  const quick = await callTool('external_worker_run', { prompt: 'QUICK', cwd, waitMs: 5000 });
  assert.equal(quick.payload.ok, true);
  assert.equal(quick.payload.status, 'completed');
  const stopCompleted = await callTool('external_stop_worker', { sessionId: quick.payload.sessionId });
  assert.equal(stopCompleted.isError, false);
  assert.equal(stopCompleted.payload.ok, true);
  assert.equal(stopCompleted.payload.aborted, false);
  assert.equal(stopCompleted.payload.status, 'completed');

  const cross = await callTool('external_worker_run', { prompt: 'HANG_FOREVER', cwd, async: true });
  const crossSessionId = cross.payload.sessionId;
  const reader = createExternalAgentService({ dataDir });
  const wrongRun = reader.abortWorker({
    sessionId: crossSessionId, expectedRunId: 'run_previous',
    ownerConversationId: 'conv-stop-owner'
  });
  assert.equal(wrongRun.signaled, false);
  assert.equal(observedSignal.aborted, false);
  const crossMcp = createExternalAgentMcpServer({ service: reader, dataDir, env });
  const crossStop = await crossMcp.handleToolCall({
    name: 'external_stop_worker', arguments: { sessionId: crossSessionId }
  });
  const crossPayload = JSON.parse(crossStop.content[0].text);
  assert.equal(crossPayload.aborted, true);
  assert.equal(crossPayload.status, 'aborted');
  assert.deepEqual(readdirSync(join(dataDir, 'external-workers', 'abort')), []);
});

test('external_stop_worker acknowledges only the stopped member so single-worker wakes are suppressed but batch wakes stay armed', { timeout: 20_000 }, async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-stop-wake-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({ enabled: true, externalSubagents: true }));

  const soloSid = 'ext_stop_solo';
  const peerSid = 'ext_stop_peer';
  const pending = new Map();
  const live = new Map();
  const service = {
    allocateSessionId: () => soloSid,
    listWorkers: async () => ({ ok: true, enabled: true, activeWorkers: [], recentWorkers: [] }),
    getWorkerStatus: ({ sessionId } = {}) => (sessionId === peerSid
      ? { ok: true, found: true, worker: { sessionId, runId: 'run_stop_peer', status: 'running', phase: 'running', role: 'Peer' } }
      : { ok: true, found: live.has(sessionId), worker: live.get(sessionId) }),
    getSessionDetail: () => ({ ok: false }),
    runWorker({ initialSessionId, parentConversationId, onProgress }) {
      const runId = 'run_stop_solo';
      live.set(initialSessionId, { sessionId: initialSessionId, runId, parentConversationId, status: 'running' });
      onProgress({ runId });
      return new Promise(resolveJob => {
        pending.set(initialSessionId, () => resolveJob({
          ok: false,
          status: 'aborted',
          sessionId: initialSessionId,
          code: 'ABORT_ERR',
          error: 'Aborted by user'
        }));
      });
    },
    abortWorker({ sessionId, expectedRunId, ownerConversationId }) {
      const worker = live.get(sessionId);
      assert.equal(expectedRunId, worker.runId);
      assert.equal(ownerConversationId, worker.parentConversationId);
      const release = pending.get(sessionId);
      if (!release) return { ok: true, sessionId, signaled: false, inProcess: false };
      pending.delete(sessionId);
      worker.status = 'aborted';
      release();
      return { ok: true, sessionId, signaled: true, inProcess: true };
    }
  };

  const mcp = createExternalAgentMcpServer({ service, dataDir, env: {} });
  recordOwnerClaim({ dataDir, toolName: 'external_worker_run', prompt: 'WORKER_TO_STOP', conversationId: 'conv-stop-owner' });
  const callTool = async (name, args) => {
    const res = await mcp.handleToolCall({ name, arguments: args });
    return { isError: res.isError, payload: JSON.parse(res.content[0].text) };
  };

  const launch = await callTool('external_worker_run', {
    prompt: 'WORKER_TO_STOP',
    cwd: dataDir,
    role: 'Solo',
    async: true,
    notifyOnComplete: false
  });
  assert.equal(launch.isError, false, launch.payload.error);
  assert.equal(launch.payload.stillRunning, true);
  const runningSid = launch.payload.sessionId;
  const runId = launch.payload.runId || '';
  assert.equal(runningSid, soloSid);

  // Single-worker (auto) batch: stopping the only member must suppress the pending wake entirely.
  const soloBatchId = 'batch_stop_solo';
  const soloBatch = createOrUpdateBatch({
    dataDir,
    batchId: soloBatchId,
    members: [{ sessionId: runningSid, runId, role: 'Solo' }],
    until: 'all',
    ownerConversationId: 'conv-stop-owner',
    ownerVerified: true,
    notifyOnComplete: true
  });
  assert.equal(soloBatch.state, 'armed');

  // Multi-worker batch: the sibling worker must keep the batch armed after the stop.
  const multiBatchId = 'batch_stop_multi';
  const multiBatch = createOrUpdateBatch({
    dataDir,
    batchId: multiBatchId,
    members: [
      { sessionId: runningSid, runId, role: 'Solo' },
      { sessionId: peerSid, runId: 'run_stop_peer', role: 'Peer' }
    ],
    until: 'all',
    ownerConversationId: 'conv-stop-owner',
    ownerVerified: true,
    notifyOnComplete: true
  });
  assert.equal(multiBatch.state, 'armed');

  const otherBatchId = 'batch_other_owner';
  createOrUpdateBatch({
    dataDir, batchId: otherBatchId, members: [{ sessionId: runningSid, runId }],
    ownerConversationId: 'conv-other-owner', ownerVerified: true, notifyOnComplete: true
  });
  const newerBatchId = 'batch_newer_run';
  createOrUpdateBatch({
    dataDir, batchId: newerBatchId, members: [{ sessionId: runningSid, runId: 'run_newer' }],
    ownerConversationId: 'conv-stop-owner', ownerVerified: true, notifyOnComplete: true
  });
  const unverified = await callTool('external_stop_worker', { sessionId: runningSid, conversationId: 'conv-stop-owner' });
  assert.equal(unverified.payload.code, 'worker-owner-unverified');
  recordOwnerClaim({
    dataDir, toolName: 'external_stop_worker', toolCallId: 'tc_stop_owner',
    sessionId: runningSid, conversationId: 'conv-stop-owner'
  });
  const wrongCall = await mcp.handleToolCall({
    name: 'external_stop_worker', arguments: { sessionId: runningSid }, _meta: { toolCallId: 'tc_other' }
  });
  assert.equal(JSON.parse(wrongCall.content[0].text).code, 'worker-owner-unverified');
  const stopResponse = await mcp.handleToolCall({
    name: 'external_stop_worker', arguments: { sessionId: runningSid, reason: 'cancelled by user' },
    _meta: { toolCallId: 'tc_stop_owner' }
  });
  const stop = { isError: stopResponse.isError, payload: JSON.parse(stopResponse.content[0].text) };
  assert.equal(stop.isError, false, stop.payload.error);
  assert.equal(stop.payload.aborted, true);
  assert.equal(stop.payload.status, 'aborted');
  assert.equal(stop.payload.reason, 'cancelled by user');
  assert.equal(readBatch({ dataDir, batchId: otherBatchId }).state, 'armed');
  assert.equal(readBatch({ dataDir, batchId: newerBatchId }).state, 'armed');

  const soloAfter = readBatch({ dataDir, batchId: soloBatchId });
  assert.equal(soloAfter.state, 'acked', 'Single-worker wake must be acknowledged, not dispatched');

  // Antigravity stdio MCP calls omit _meta.toolCallId; unique PreToolUse claim by sessionId must still verify,
  // while ambiguous claims from two conversations must be rejected.
  recordOwnerClaim({ dataDir, toolName: 'external_stop_worker', sessionId: peerSid, conversationId: 'conv-stop-owner' });
  recordOwnerClaim({ dataDir, toolName: 'external_stop_worker', sessionId: peerSid, conversationId: 'conv-stop-other' });
  const ambiguousStop = await callTool('external_stop_worker', { sessionId: peerSid });
  assert.equal(ambiguousStop.payload.code, 'worker-owner-unverified');
  // Clear claims and record a single unambiguous Antigravity-style PreToolUse claim without _meta.toolCallId
  const peerSid2 = 'ext_stop_peer_single';
  live.set(peerSid2, { sessionId: peerSid2, runId: 'run_peer_2', parentConversationId: 'conv-stop-owner', status: 'running' });
  pending.set(peerSid2, () => {});
  recordOwnerClaim({ dataDir, toolName: 'external_stop_worker', sessionId: peerSid2, conversationId: 'conv-stop-owner' });
  const directHookStop = await callTool('external_stop_worker', { sessionId: peerSid2 });
  assert.equal(directHookStop.isError, false, directHookStop.payload.error);
  assert.equal(directHookStop.payload.ok, true);
  assert.equal(directHookStop.payload.aborted, true);
  assert.equal(directHookStop.payload.status, 'aborted');
  const soloEval = evaluateBatchWakeup({
    dataDir,
    batchId: soloBatchId,
    memberStatuses: { [runningSid]: { status: 'aborted', runId } }
  });
  assert.equal(soloEval.shouldDispatch, false);

  const multiAfter = readBatch({ dataDir, batchId: multiBatchId });
  assert.equal(multiAfter.state, 'armed', 'Sibling workers must keep the multi-worker batch armed');
  assert.deepEqual(multiAfter.ackedSessionIds, [runningSid]);
  const peerPendingEval = evaluateBatchWakeup({
    dataDir,
    batchId: multiBatchId,
    memberStatuses: {
      [runningSid]: { status: 'aborted', runId },
      [peerSid]: { status: 'running', runId: 'run_stop_peer' }
    }
  });
  assert.equal(peerPendingEval.shouldDispatch, false, 'No wake while the peer is still running');

  // Once the peer finishes, exactly one coalesced wake still fires with both members terminal.
  const peerDoneEval = evaluateBatchWakeup({
    dataDir,
    batchId: multiBatchId,
    memberStatuses: {
      [runningSid]: { status: 'aborted', runId },
      [peerSid]: { status: 'completed', runId: 'run_stop_peer' }
    }
  });
  assert.equal(peerDoneEval.shouldDispatch, true);
  assert.equal(peerDoneEval.ready.length, 2);
  assert.deepEqual(peerDoneEval.ready.map(r => r.status).sort(), ['aborted', 'completed']);

  await mcp.shutdown({ abortActive: true, graceMs: 0, settleTimeoutMs: 500 });
});

test('external_worker_run exposes and forwards contextWindow overrides and reset on launch and resume', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-ctx-window-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({ enabled: true, externalSubagents: true }));
  writeFileSync(join(dataDir, 'ai-providers.json'), JSON.stringify({
    providers: [{
      id: 'p1',
      name: 'Direct',
      protocol: 'openai',
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-test',
      models: ['gpt-test'],
      modelMeta: { 'gpt-test': { contextWindow: 1_000_000 } }
    }]
  }));

  const service = createExternalAgentService({
    dataDir,
    completeAgentTurnFn: async () => ({
      ok: true,
      text: 'Completed turn',
      finishReason: 'stop',
      toolCalls: [],
      usage: { inputTokens: 1200, outputTokens: 80, cachedInputTokens: 0, totalTokens: 1280 }
    })
  });
  const mcp = createExternalAgentMcpServer({ service, dataDir });
  const tool = mcp.tools.find(item => item.name === 'external_worker_run');
  assert.deepEqual(tool.inputSchema.properties.contextWindow.anyOf, [
    { type: 'integer', minimum: 0 },
    { type: 'string' }
  ]);

  const launchRes = await mcp.handleToolCall({
    name: 'external_worker_run',
    arguments: { target: 'p1::gpt-test', prompt: 'First turn', cwd: dataDir, contextWindow: '512k' }
  });
  const launchPayload = JSON.parse(launchRes.content[0].text);
  assert.equal(launchPayload.ok, true, launchPayload.error);
  assert.equal(launchPayload.contextWindow?.maxTokens, 512_000);

  const inheritRes = await mcp.handleToolCall({
    name: 'external_worker_run',
    arguments: { sessionId: launchPayload.sessionId, prompt: 'Second turn inherits override', cwd: dataDir }
  });
  const inheritPayload = JSON.parse(inheritRes.content[0].text);
  assert.equal(inheritPayload.ok, true, inheritPayload.error);
  assert.equal(inheritPayload.contextWindow?.maxTokens, 512_000);

  const resetRes = await mcp.handleToolCall({
    name: 'external_worker_run',
    arguments: { sessionId: launchPayload.sessionId, prompt: 'Third turn resets to model default', cwd: dataDir, contextWindow: 0 }
  });
  const resetPayload = JSON.parse(resetRes.content[0].text);
  assert.equal(resetPayload.ok, true, resetPayload.error);
  assert.equal(resetPayload.contextWindow?.maxTokens, 1_000_000);

  const invalidRes = await mcp.handleToolCall({
    name: 'external_worker_run',
    arguments: { target: 'p1::gpt-test', prompt: 'Invalid window', cwd: dataDir, contextWindow: 'not-a-window' }
  });
  const invalidPayload = JSON.parse(invalidRes.content[0].text);
  assert.equal(invalidRes.isError, true);
  assert.equal(invalidPayload.ok, false);
  assert.equal(invalidPayload.code, 'INVALID_CONTEXT_WINDOW');
});

test('Issue #496: MCP external_worker_run waitOnly and external_list_workers report dead-host sessions as stale instead of running', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-dead-host-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({ enabled: true, externalSubagents: true }));

  const liveDir = join(dataDir, 'external-workers', 'live-status');
  const sessionsDir = join(dataDir, 'external-workers', 'sessions');
  mkdirSync(liveDir, { recursive: true });
  mkdirSync(sessionsDir, { recursive: true });

  const deadSid = 'codex_mcp_dead_496';
  const startedAt = Date.now() - 30_000;
  writeFileSync(join(liveDir, `${deadSid}.json`), JSON.stringify({
    updatedAt: startedAt + 1000,
    record: {
      sessionId: deadSid,
      runId: 'run_mcp_dead_496',
      pid: 999_991,
      backend: 'codex',
      role: 'Dead MCP Worker',
      target: 'codex::gpt-test',
      cwd: dataDir,
      permission: 'read-only',
      status: 'running',
      phase: 'running',
      step: 1,
      startedAt,
      updatedAt: startedAt + 1000,
      finishedAt: null,
      durationMs: 0
    }
  }));
  writeFileSync(join(sessionsDir, `${deadSid}.json`), JSON.stringify({
    version: 2,
    backend: 'codex',
    sessionId: deadSid,
    runId: 'run_mcp_dead_496',
    role: 'Dead MCP Worker',
    target: 'codex::gpt-test',
    cwd: dataDir,
    permission: 'read-only',
    status: 'running',
    phase: 'running',
    step: 1,
    startedAt,
    updatedAt: startedAt + 1000,
    finishedAt: null,
    durationMs: 0,
    turns: [{ status: 'running', prompt: 'Inspect repo', startedAt, finishedAt: null, durationMs: 0 }]
  }));

  const service = createExternalAgentService({ dataDir });
  const mcp = createExternalAgentMcpServer({ service, dataDir });

  const waitRes = await mcp.handleToolCall({
    name: 'external_worker_run',
    arguments: { sessionId: deadSid, waitOnly: true, waitMs: 0 }
  });
  const waitPayload = JSON.parse(waitRes.content[0].text);
  assert.equal(waitRes.isError, true);
  assert.equal(waitPayload.ok, false);
  assert.equal(waitPayload.status, 'stale');
  assert.equal(waitPayload.code, 'worker-stale');

  const listRes = await mcp.handleToolCall({ name: 'external_list_workers', arguments: {} });
  const listPayload = JSON.parse(listRes.content[0].text);
  assert.equal(listPayload.ok, true);
  assert.deepEqual(listPayload.activeWorkers, []);
  assert.equal(listPayload.recentWorkers.some(w => w.sessionId === deadSid && w.status === 'stale'), true);
});

test('appendMcpErrorLog keeps a bounded journal containing only known fault metadata', t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-error-log-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const logPath = join(dataDir, 'external-workers', 'mcp-error.log');
  mkdirSync(join(dataDir, 'external-workers'));
  const old = '2000-01-01T00:00:00.000Z stdout [EPIPE]\n';
  writeFileSync(logPath, '界'.repeat(200_000) + '\n' + old.repeat(5_000) + 'private legacy detail\n');
  const credential = 'fixture-opaque-credential';
  const error = Object.assign(new Error(credential), { code: credential });
  const timestamp = Date.UTC(2030, 0, 1);
  assert.equal(appendMcpErrorLog(dataDir, credential, error, { now: timestamp }), true);
  assert.ok(statSync(logPath).size <= MCP_ERROR_LOG_MAX_BYTES);
  const log = readFileSync(logPath, 'utf8');
  assert.ok(log.startsWith(old));
  assert.ok(log.endsWith('2030-01-01T00:00:00.000Z error\n'));
  assert.doesNotMatch(log, /fixture-opaque-credential|private legacy detail|\uFFFD/);
});

test('MCP stdio host survives transport faults and keeps armed batches recoverable after a fatal fault', { timeout: 20_000 }, async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-crash-hardening-'));
  const cwd = join(dataDir, 'workspace');
  mkdirSync(cwd);
  const upstream = createServer(req => { req.resume(); });
  let child;
  let closed;
  t.after(async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'close');
      child.kill('SIGKILL');
      await exited;
    }
    await closed;
    upstream.closeAllConnections();
    await new Promise(resolvePromise => upstream.close(resolvePromise));
    rmSync(dataDir, { recursive: true, force: true });
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');

  writeFileSync(join(dataDir, 'ai-providers.json'), JSON.stringify({
    providers: [{
      id: 'prov_crash',
      name: 'Crash fixture',
      protocol: 'openai',
      baseUrl: 'http://127.0.0.1:' + upstream.address().port + '/v1',
      apiKey: 'fixture',
      models: ['gpt-test']
    }]
  }));
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({
    enabled: true,
    externalSubagents: true,
    externalWorkerTarget: 'prov_crash::gpt-test'
  }));

  const entry = fileURLToPath(new URL('../scripts/external-agent-mcp.mjs', import.meta.url));
  // Inject a broken output stream and an unhandled application fault.
  const preload = 'data:text/javascript,' + encodeURIComponent(`
    process.on('message', kind => {
      if (kind === 'fatal') {
        Promise.reject(new Error('fatal host fault'));
        return;
      }
      process.stdout.emit('error', Object.assign(new Error('closed stdout'), { code: 'EPIPE' }));
      setImmediate(() => process.send('faults delivered'));
    });
  `);
  child = fork(entry, {
    execArgv: ['--import', preload],
    env: isolatedChildEnv(dataDir),
    silent: true
  });
  closed = once(child, 'close');
  child.stderr.resume();
  const stdout = createInterface({ input: child.stdout });
  const ping = async id => {
    const output = once(stdout, 'line');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method: 'ping' }) + '\n');
    assert.deepEqual(JSON.parse((await output)[0]), { jsonrpc: '2.0', id, result: {} });
  };

  await ping(1);

  // Recoverable faults must not kill the host: it keeps answering JSON-RPC.
  const faultsDelivered = once(child, 'message');
  child.send('recoverable');
  assert.equal((await faultsDelivered)[0], 'faults delivered');
  await ping(2);

  // Start a background worker so a completion batch is genuinely pending.
  const upstreamRequest = once(upstream, 'request');
  child.stdin.write(JSON.stringify({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'external_worker_run', arguments: { prompt: 'Wait for provider', cwd, waitMs: 0 } }
  }) + '\n');
  await upstreamRequest;
  const [worker] = createExternalAgentService({ dataDir }).getWorkerStatus().active;
  assert.equal(worker.pid, child.pid);
  const batchId = 'batch_mcp_crash_hardening';
  const batch = createOrUpdateBatch({
    dataDir,
    batchId,
    members: [{ sessionId: worker.sessionId, runId: worker.runId }],
    ownerConversationId: 'conv-crash-hardening',
    ownerVerified: true,
    notifyOnComplete: true
  });
  assert.equal(batch.state, 'armed');

  // A fatal fault exits non-zero without running the graceful shutdown, so the Sidecar
  // still owns an armed batch it can recover and deliver.
  child.send('fatal');
  assert.deepEqual(await closed, [1, null]);
  assert.equal(readBatch({ dataDir, batchId }).state, 'armed', 'the pending recovery batch must survive the crash');

  const log = readFileSync(join(dataDir, 'external-workers', 'mcp-error.log'), 'utf8');
  assert.match(log, /stdout \[EPIPE\]/);
  assert.match(log, /unhandledRejection/);
  assert.doesNotMatch(log, /fatal host fault|closed stdout/);
  const recovered = await reconcileDeadWorkerBatches({ dataDir, env: {} });
  assert.deepEqual(recovered.recorded, [{ batchId, sessionId: worker.sessionId, status: 'stale' }]);
});

test('MCP waitOnly reports the resumed run duration instead of the whole session age', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-run-duration-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const sessionId = 'ext_resumed_round';
  const now = Date.now();
  const service = {
    getWorkerStatus: () => ({ ok: true, found: true, worker: {
      sessionId, runId: 'run_round_7', status: 'running', phase: 'starting', step: 0,
      startedAt: now - 9_000_000, runStartedAt: now - 100, durationMs: 9_000_000
    } })
  };
  const mcp = createExternalAgentMcpServer({ service, dataDir, env: {} });
  const waitRes = await mcp.handleToolCall({
    name: 'external_worker_run', arguments: { sessionId, waitOnly: true, waitMs: 0 }
  });
  const result = JSON.parse(waitRes.content[0].text);
  assert.equal(result.stillRunning, true);
  assert.equal(result.runId, 'run_round_7');
  assert.ok(result.durationMs < 60_000, `durationMs ${result.durationMs}`);
});

test('MCP waitOnly reports the dead second run without using the first run result', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-resumed-dead-host-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({ enabled: true, externalSubagents: true }));
  const liveDir = join(dataDir, 'external-workers', 'live-status');
  const sessionsDir = join(dataDir, 'external-workers', 'sessions');
  mkdirSync(liveDir, { recursive: true });
  mkdirSync(sessionsDir);
  const sessionId = 'codex_resumed_dead';
  const startedAt = Date.now() - 10_000;
  const oldResult = {
    sessionId, runId: 'run_completed_first', status: 'completed', backend: 'codex',
    startedAt, finishedAt: startedAt + 1000, updatedAt: startedAt + 1000,
    turns: [{ status: 'completed', startedAt, finishedAt: startedAt + 1000, finalText: 'First run output' }]
  };
  writeFileSync(join(sessionsDir, `${sessionId}.json`), JSON.stringify(oldResult));
  writeFileSync(join(liveDir, `${sessionId}.json`), JSON.stringify({ record: {
    sessionId, runId: 'run_crashed_second', status: 'running', backend: 'codex', pid: process.pid,
    startedAt, updatedAt: startedAt + 2000
  } }));
  const service = createExternalAgentService({ dataDir });
  const mcp = createExternalAgentMcpServer({ service, dataDir });
  const waitRes = await mcp.handleToolCall({
    name: 'external_worker_run', arguments: { sessionId, waitOnly: true, waitMs: 0 }
  });
  const result = JSON.parse(waitRes.content[0].text);
  assert.equal(waitRes.isError, true);
  assert.equal(result.status, 'stale');
  assert.equal(result.runId, 'run_crashed_second');
  assert.equal(result.code, 'worker-stale');
  assert.match(result.error, /host process exited/);
  assert.doesNotMatch(waitRes.content[0].text, /First run output/);
  assert.equal(service.getSessionDetail({ sessionId }).session.runId, 'run_completed_first');
});

test('MCP waitOnly and external_wait_workers evict completed backgroundJobs cache when a newer runId supersedes the session', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-superseded-job-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const sessionId = 'ext_superseded_session';
  let liveWorker = null;
  let diskDetail = null;

  const service = {
    runWorker: async () => {
      diskDetail = {
        sessionId,
        runId: 'run_round_1',
        status: 'completed',
        backend: 'codex',
        turns: [{ status: 'completed', finalText: 'Round 1 output' }]
      };
      return {
        ok: true,
        sessionId,
        runId: 'run_round_1',
        status: 'completed',
        text: 'Round 1 output'
      };
    },
    getWorkerStatus: () => (liveWorker
      ? { ok: true, found: true, worker: liveWorker }
      : { ok: true, found: false }),
    getSessionDetail: () => (diskDetail
      ? { ok: true, found: true, session: diskDetail }
      : { ok: true, found: false })
  };

  const mcp = createExternalAgentMcpServer({ service, dataDir, env: {} });

  // Round 1 finishes in-process and populates backgroundJobs cache.
  const firstRes = await mcp.handleToolCall({
    name: 'external_worker_run',
    arguments: { prompt: 'Round 1', cwd: dataDir, sessionId, waitMs: 5000 }
  });
  const firstPayload = JSON.parse(firstRes.content[0].text);
  assert.equal(firstPayload.runId, 'run_round_1');
  assert.equal(firstPayload.text, 'Round 1 output');

  // External continuation starts Round 2 (running) for the same sessionId.
  liveWorker = {
    sessionId,
    runId: 'run_round_2',
    status: 'running',
    phase: 'thinking',
    step: 1,
    startedAt: Date.now() - 1000,
    runStartedAt: Date.now() - 200
  };
  const runningWaitRes = await mcp.handleToolCall({
    name: 'external_worker_run',
    arguments: { sessionId, waitOnly: true, waitMs: 0 }
  });
  const runningWaitPayload = JSON.parse(runningWaitRes.content[0].text);
  assert.equal(runningWaitPayload.stillRunning, true);
  assert.equal(runningWaitPayload.runId, 'run_round_2');

  // Now simulate Round 1 cached again and Round 2 already completed on disk.
  liveWorker = null;
  const mcp2 = createExternalAgentMcpServer({ service, dataDir, env: {} });
  await mcp2.handleToolCall({
    name: 'external_worker_run',
    arguments: { prompt: 'Round 1 again', cwd: dataDir, sessionId, waitMs: 5000 }
  });
  diskDetail = {
    sessionId,
    runId: 'run_round_2',
    status: 'completed',
    backend: 'codex',
    turns: [{ status: 'completed', finalText: 'Round 2 final output' }]
  };
  const batchWaitRes = await mcp2.handleToolCall({
    name: 'external_wait_workers',
    arguments: { members: [{ sessionId }], waitMs: 0 }
  });
  const batchPayload = JSON.parse(batchWaitRes.content[0].text);
  assert.equal(batchPayload.results.length, 1);
  assert.equal(batchPayload.results[0].runId, 'run_round_2');
  assert.equal(batchPayload.results[0].text, 'Round 2 final output');
});

test('MCP waitOnly does not evict a newer failed background job when disk only holds an older completed runId', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-older-disk-run-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const sessionId = 'ext_older_disk_session';
  let clock = 10_000;
  const diskDetail = {
    sessionId,
    runId: 'run_round_1',
    status: 'completed',
    backend: 'codex',
    updatedAt: 5_000,
    turns: [{ status: 'completed', finalText: 'Round 1 stale output' }]
  };

  const service = {
    runWorker: async () => {
      throw Object.assign(new Error('Validation failed before disk write'), { code: 'worker-precheck-failed' });
    },
    getWorkerStatus: () => ({ ok: true, found: false }),
    getSessionDetail: () => ({ ok: true, found: true, session: diskDetail })
  };

  const mcp = createExternalAgentMcpServer({ service, dataDir, env: {}, now: () => clock });
  const runRes = await mcp.handleToolCall({
    name: 'external_worker_run',
    arguments: { prompt: 'Round 2 fails before disk write', cwd: dataDir, sessionId, waitMs: 5000 }
  });
  const runPayload = JSON.parse(runRes.content[0].text);
  assert.equal(runPayload.ok, false);
  assert.equal(runPayload.code, 'worker-precheck-failed');

  clock += 100;
  const waitRes = await mcp.handleToolCall({
    name: 'external_worker_run',
    arguments: { sessionId, waitOnly: true, waitMs: 0 }
  });
  const waitPayload = JSON.parse(waitRes.content[0].text);
  assert.equal(waitPayload.ok, false);
  assert.equal(waitPayload.code, 'worker-precheck-failed');
  assert.doesNotMatch(waitRes.content[0].text, /Round 1 stale output/);
});
