import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createThinkingTranslator } from '../lib/translator.mjs';

const aiConfig = { provider: 'openai', baseUrl: 'https://example.invalid/v1', model: 'test', apiKey: 'dummy' };
const source = 'Checking the current task.';

function makeSseResponse(chunks) {
  const encoder = new TextEncoder();
  let index = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (index >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(chunks[index++]));
    }
  });
  return {
    ok: true,
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
    body
  };
}

test('single-provider translation never crosses providers after a failure or a cached auto result', async context => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-tr-isolation-'));
  context.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const hosts = [];
  let online = true;
  const translator = createThinkingTranslator({ dataDir, fetcher: async (url, init) => {
    const host = new URL(url).hostname;
    hosts.push(host);
    if (online && host === 'edge.microsoft.com') return Response.json(JSON.parse(init.body).map(() => '检查当前任务。'));
    throw new Error('offline');
  } });
  assert.equal((await translator.translate({ text: source, engine: 'auto' })).transport, 'edge');
  online = false;
  for (const engine of ['google', 'free', undefined, 'microsoft']) {
    for (const method of ['translate', 'translateBatch']) {
      hosts.length = 0;
      await assert.rejects(translator[method]({ engine, text: source, items: [source, 'Preparing the test suite.'] }));
      assert.ok(hosts.length);
      for (const host of hosts) {
        if (engine === 'microsoft') assert.equal(host, 'edge.microsoft.com');
        else assert.ok(['translate-pa.googleapis.com', 'translate.googleapis.com'].includes(host), host);
      }
    }
  }
});

function fixture(t, engine, pauseAt = 1) {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-tr-purge-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const started = Promise.withResolvers();
  const resume = Promise.withResolvers();
  let calls = 0;
  const translator = createThinkingTranslator({
    dataDir,
    fetcher: async (_url, init) => {
      const n = ++calls;
      if (n === pauseAt) {
        started.resolve();
        await resume.promise;
      }
      const text = n <= pauseAt ? '旧译文' : '新译文';
      return Response.json(engine === 'ai'
        ? { choices: [{ message: { content: text } }] }
        : [JSON.parse(init.body)[0][0].map(() => text)]);
    }
  });
  return { translator, started: started.promise, resume: resume.resolve };
}

for (const engine of ['free', 'ai']) {
  const label = engine === 'ai' ? 'AI' : 'free';
  test(`${label} translation cannot overwrite a newer result after clearCache`, async t => {
    const { translator, started, resume } = fixture(t, engine);
    const run = () => translator.translate({ text: source, engine, aiConfig, stream: false });
    const old = run();
    await started;
    translator.clearCache();
    assert.equal((await run()).text, '新译文');
    resume();
    assert.equal((await old).text, '旧译文');
    const hit = await run();
    assert.equal(hit.cached, true);
    assert.equal(hit.text, '新译文');
    const { entries } = JSON.parse(readFileSync(translator.cachePath, 'utf8'));
    assert.deepEqual(entries.map(([, entry]) => entry.value), ['新译文']);
  });

  test(`purging a partially completed ${label} batch leaves memory and disk empty`, async t => {
    const { translator, started, resume } = fixture(t, engine, 2);
    // Free requests are chunked at 16 items. AI workers process one item at a time.
    const count = engine === 'free' ? 17 : 3;
    const items = Array.from({ length: count }, (_, i) => `Checking task number ${i + 1}.`);
    const old = translator.translateBatch({ items, engine, aiConfig, maxConcurrency: 1 });
    await started;
    assert.ok(translator.cacheSize() > 0);
    translator.purgeCache();
    resume();
    const { results } = await old;
    assert.equal(results.length, count);
    assert.ok(results.every(result => result.ok !== false && !result.skipped));
    translator.flushCache();
    assert.equal(translator.cacheSize(), 0);
    assert.equal(existsSync(translator.cachePath), false);
  });
}

test('an old batch cannot flush a newer batch before it finishes', async t => {
  const { translator, started, resume } = fixture(t, 'ai', 2);
  const options = { engine: 'ai', maxConcurrency: 1, items: [source, 'Checking another task.'] };
  const old = translator.translateBatch({ ...options, aiConfig });
  await started;
  translator.purgeCache();

  const secondStarted = Promise.withResolvers();
  const finish = Promise.withResolvers();
  let calls = 0;
  const fetcher = async () => {
    if (++calls === 2) {
      secondStarted.resolve();
      await finish.promise;
    }
    return Response.json({ choices: [{ message: { content: '新译文' } }] });
  };
  const fresh = translator.translateBatch({ ...options, aiConfig: { ...aiConfig, fetcher } });
  await secondStarted.promise;
  resume();
  await old;
  const flushedEarly = existsSync(translator.cachePath);
  finish.resolve();
  await fresh;
  assert.equal(flushedEarly, false);
  const { entries } = JSON.parse(readFileSync(translator.cachePath, 'utf8'));
  assert.deepEqual(entries.map(([, entry]) => entry.value), ['新译文', '新译文']);
});

test('AI translateBatch aborts sibling workers immediately when one concurrent request fails', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-tr-ai-batch-abort-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const unhandled = [];
  const onUnhandled = reason => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));

  const dispatchSignals = [];
  let calls = 0;
  const translator = createThinkingTranslator({
    dataDir,
    fetcher: async (_url, init) => {
      const index = ++calls;
      dispatchSignals.push(init.signal);
      if (index === 1) {
        return Response.json({ error: { message: 'Rate limit exceeded' } }, { status: 429 });
      }
      // Sibling request stays in flight until the batch aborts its signal.
      return await new Promise((_resolve, reject) => {
        const onAbort = () => reject(init.signal.reason || new Error('aborted'));
        if (init.signal.aborted) onAbort();
        else init.signal.addEventListener('abort', onAbort, { once: true });
      });
    }
  });

  const items = Array.from({ length: 6 }, (_, i) => `Pending AI batch item ${i + 1}`);
  await assert.rejects(
    () => translator.translateBatch({
      items,
      targetLang: 'zh-CN',
      engine: 'ai',
      maxConcurrency: 2,
      aiConfig: { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: 'sk-batch-failure' }
    }),
    err => err?.code === 'http-error' && err?.status === 429
  );

  // Give any leaked worker microtasks/timers a chance to dispatch further items.
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(calls, 2, `Expected no AI requests after the first failure, got ${calls}`);
  assert.equal(dispatchSignals.length, 2);
  assert.equal(dispatchSignals[1].aborted, true, 'sibling worker signal must be aborted');
  assert.equal(translator.cacheSize(), 0);
  assert.deepEqual(unhandled, []);
});

test('AI translateBatch does not cache a late sibling result after batch abort', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-tr-ai-batch-late-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const lateReturned = Promise.withResolvers();
  let calls = 0;
  let siblingSignal = null;
  const translator = createThinkingTranslator({
    dataDir,
    fetcher: async (_url, init) => {
      const index = ++calls;
      if (index === 1) {
        return Response.json({ error: { message: 'Upstream 500' } }, { status: 500 });
      }
      siblingSignal = init.signal;
      // Ignore the abort signal and resolve successfully well after the batch failed.
      await new Promise(resolve => setTimeout(resolve, 30));
      lateReturned.resolve();
      return Response.json({ choices: [{ message: { content: '不应写入缓存的迟到结果' } }] });
    }
  });

  const items = Array.from({ length: 6 }, (_, i) => `Late result batch item ${i + 1}`);
  await assert.rejects(
    () => translator.translateBatch({
      items,
      targetLang: 'zh-CN',
      engine: 'ai',
      maxConcurrency: 2,
      aiConfig: { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: 'sk-batch-late' }
    }),
    err => err?.code === 'http-error' && err?.status === 500
  );
  assert.equal(siblingSignal?.aborted, true);
  await lateReturned.promise;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 2);
  assert.equal(translator.cacheSize(), 0);
});

test('AI translateBatch still aborts cleanly on external AbortSignal', async t => {
  const unhandled = [];
  const onUnhandled = reason => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));

  const controller = new AbortController();
  const started = Promise.withResolvers();
  const signals = [];
  let calls = 0;
  const translator = createThinkingTranslator({
    dataDir: null,
    fetcher: async (_url, init) => {
      calls += 1;
      signals.push(init.signal);
      if (calls === 2) started.resolve();
      return await new Promise((_resolve, reject) => {
        const onAbort = () => reject(init.signal.reason || new Error('aborted'));
        if (init.signal.aborted) onAbort();
        else init.signal.addEventListener('abort', onAbort, { once: true });
      });
    }
  });
  const aiConfig = { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: 'sk-ext-abort' };
  const items = Array.from({ length: 6 }, (_, i) => `External abort batch item ${i + 1}`);

  const preAborted = new AbortController();
  preAborted.abort();
  await assert.rejects(
    () => translator.translateBatch({ items, targetLang: 'zh-CN', engine: 'ai', maxConcurrency: 2, aiConfig, signal: preAborted.signal }),
    err => err?.name === 'AbortError'
  );
  assert.equal(calls, 0, 'pre-aborted signal must reject before any AI request');

  const run = translator.translateBatch({ items, targetLang: 'zh-CN', engine: 'ai', maxConcurrency: 2, aiConfig, signal: controller.signal });
  await started.promise;
  controller.abort(new Error('caller cancelled'));
  await assert.rejects(run, err => err?.name === 'AbortError');
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(calls, 2, 'external abort must stop further AI requests');
  assert.equal(signals.length, 2);
  assert.equal(signals.every(sig => sig.aborted), true);
  assert.deepEqual(unhandled, []);
});

test('Issue #725: AI translation never caches or persists truncated SSE streams', async t => {
  const scenarios = [
    {
      name: 'openai premature EOF',
      protocol: 'openai',
      expectedCode: 'stream-truncated',
      truncated: ['data: {"choices":[{"delta":{"content":"部分译文"}}]}\n\n'],
      complete: ['data: {"choices":[{"delta":{"content":"完整译文"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n']
    },
    {
      name: 'openai-responses response.incomplete',
      protocol: 'openai-responses',
      expectedCode: 'stream-incomplete',
      truncated: ['event: response.incomplete\ndata: {"type":"response.incomplete","response":{"status":"incomplete","incomplete_details":{"reason":"max_output_tokens"}}}\n\n'],
      complete: [
        'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"完整译文"}\n\n',
        'event: response.completed\ndata: {"type":"response.completed","response":{"status":"completed","output_text":"完整译文"}}\n\n'
      ]
    },
    {
      name: 'anthropic premature EOF',
      protocol: 'anthropic',
      expectedCode: 'stream-truncated',
      truncated: ['event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"部分译文"}}\n\n'],
      complete: [
        'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"完整译文"}}\n\n',
        'event: message_stop\ndata: {"type":"message_stop"}\n\n'
      ]
    },
    {
      name: 'gemini premature EOF',
      protocol: 'gemini',
      expectedCode: 'stream-truncated',
      truncated: ['data: {"candidates":[{"content":{"parts":[{"text":"部分译文"}]}}]}\n\n'],
      complete: ['data: {"candidates":[{"content":{"parts":[{"text":"完整译文"}]},"finishReason":"STOP"}]}\n\n']
    }
  ];

  for (const scenario of scenarios) {
    await t.test(scenario.name, async sub => {
      const dataDir = mkdtempSync(join(tmpdir(), 'agy-tr-stream-'));
      sub.after(() => rmSync(dataDir, { recursive: true, force: true }));
      let complete = false;
      const config = {
        provider: scenario.protocol,
        protocol: scenario.protocol,
        baseUrl: 'https://example.invalid/v1',
        model: 'test-model',
        apiKey: 'sk-test-key',
        fetcher: async () => makeSseResponse(complete ? scenario.complete : scenario.truncated)
      };
      const translator = createThinkingTranslator({ dataDir });
      const options = { text: source, engine: 'ai', aiConfig: config, stream: true };

      await assert.rejects(
        translator.translate(options),
        err => err?.code === scenario.expectedCode
      );
      assert.equal(translator.cacheSize(), 0);
      assert.equal(existsSync(translator.cachePath), false);

      complete = true;
      const result = await translator.translate(options);
      assert.equal(result.ok, true);
      assert.equal(result.text, '完整译文');
      assert.equal(result.cached, false);
      assert.equal(translator.cacheSize(), 1);
      const persisted = JSON.parse(readFileSync(translator.cachePath, 'utf8'));
      assert.deepEqual(persisted.entries.map(([, entry]) => entry.value), ['完整译文']);

      const cached = await translator.translate(options);
      assert.equal(cached.cached, true);
      assert.equal(cached.text, '完整译文');
    });
  }
});
