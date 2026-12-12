import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createThinkingTranslator } from '../lib/translator.mjs';

const aiConfig = { provider: 'openai', baseUrl: 'https://example.invalid/v1', model: 'test', apiKey: 'dummy' };
const source = 'Checking the current task.';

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
