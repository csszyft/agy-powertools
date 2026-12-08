import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createExternalAgentService } from '../lib/external-agent.mjs';
import { createExternalAgentMcpServer } from '../scripts/external-agent-mcp.mjs';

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
      env: { ...process.env, PLUGIN_DATA: dataDir },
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

test('Issue #307: MCP tools expose and forward Codex images & ephemeral, block resuming ephemeral sessions, and reject images on Direct-API targets', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mcp-307-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const imgPath = join(dataDir, 'ui.png');
  writeFileSync(imgPath, 'pngdata');
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({ enabled: true, externalSubagents: true }));
  writeFileSync(join(dataDir, 'ai-providers.json'), JSON.stringify({
    providers: [{ id: 'p1', name: 'Direct', protocol: 'openai', baseUrl: 'https://api.example.com/v1', apiKey: 'sk-test', models: ['gpt-test'] }]
  }));

  const calls = [];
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

  // 3. Direct-API target rejects images with a clear coded error
  const apiImgRes = await mcp.handleToolCall({
    name: 'external_ask',
    arguments: { target: 'p1::gpt-test', prompt: 'check', images: [imgPath] }
  });
  const apiImgPayload = JSON.parse(apiImgRes.content[0].text);
  assert.equal(apiImgPayload.ok, false);
  assert.equal(apiImgPayload.code, 'unsupported-images');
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
