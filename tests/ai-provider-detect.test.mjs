import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAiProvidersStore } from '../lib/ai-providers-store.mjs';
import { detectLocalAiProviders, isMagpieStoredProvider, MAX_RESPONSE_BYTES, parseLoopbackHostPort, probeLocalProvider, readBoundedJson, stripModelMetaFetchedAt, syncMagpieProvidersLive } from '../lib/ai-provider-detect.mjs';

function makeJsonResponse(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    async text() {
      return JSON.stringify(body);
    }
  };
}

function makeTextResponse(status, rawText) {
  return {
    status,
    ok: status >= 200 && status < 300,
    async text() {
      return rawText;
    }
  };
}

test('parseLoopbackHostPort accepts loopback addresses and rejects remote or malformed endpoints', () => {
  assert.deepEqual(parseLoopbackHostPort('127.0.0.1:3425'), {
    host: '127.0.0.1',
    port: 3425,
    protocol: 'http:',
    origin: 'http://127.0.0.1:3425'
  });
  assert.deepEqual(parseLoopbackHostPort('localhost:11434'), {
    host: 'localhost',
    port: 11434,
    protocol: 'http:',
    origin: 'http://localhost:11434'
  });
  assert.deepEqual(parseLoopbackHostPort('[::1]:1234'), {
    host: '::1',
    port: 1234,
    protocol: 'http:',
    origin: 'http://[::1]:1234'
  });
  assert.deepEqual(parseLoopbackHostPort('0.0.0.0:3425'), {
    host: '127.0.0.1',
    port: 3425,
    protocol: 'http:',
    origin: 'http://127.0.0.1:3425'
  });
  assert.deepEqual(parseLoopbackHostPort('127.0.0.1', { defaultPort: 11434 }), {
    host: '127.0.0.1',
    port: 11434,
    protocol: 'http:',
    origin: 'http://127.0.0.1:11434'
  });

  for (const bad of [
    '',
    '192.168.1.10:3425',
    'example.com:443',
    'https://api.openai.com/v1',
    'http://user:pass@127.0.0.1:3425',
    'http://127.0.0.1:3425?token=1',
    'ftp://127.0.0.1:3425',
    '127.0.0.1:99999'
  ]) {
    assert.equal(parseLoopbackHostPort(bad), null, `Expected rejection for ${bad}`);
  }
});

test('detectLocalAiProviders discovers Magpie gateway, Ollama fallback tags, auth-gated endpoints, and ignores remote/HTML endpoints', async () => {
  const home = 'C:\\Users\\tester';
  const gatewayPath = join(home, '.config', 'magpie', 'gateway.json');
  const seenUrls = [];

  const result = await detectLocalAiProviders({
    home,
    env: { OLLAMA_HOST: 'http://127.0.0.1:11435' },
    readFile: async filePath => {
      if (filePath === gatewayPath) {
        return JSON.stringify({ addr: '127.0.0.1:3425', version: '0.1.0' });
      }
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    },
    checkTcpPort: async (_host, port) => [3425, 11435, 1234, 8080].includes(port),
    fetcher: async url => {
      seenUrls.push(url);
      if (url === 'http://127.0.0.1:3425/v1/models') {
        return makeJsonResponse(200, {
          data: [
            { id: 'workbuddy-ai/deepseek-v4.1-flash', context_window: 1000000, max_output_tokens: 16384 },
            { id: 'auto/deepseek-v4.1-flash' }
          ]
        });
      }
      if (url === 'http://127.0.0.1:11435/v1/models') {
        return makeTextResponse(404, 'not found');
      }
      if (url === 'http://127.0.0.1:11435/api/tags') {
        return makeJsonResponse(200, {
          models: [{ name: 'qwen2.5-coder:7b' }, { name: 'llama3.2:latest' }]
        });
      }
      if (url === 'http://127.0.0.1:1234/v1/models') {
        return makeJsonResponse(401, { error: { message: 'Missing bearer token' } });
      }
      if (url === 'http://127.0.0.1:8080/v1/models') {
        return makeTextResponse(200, '<html><body>Dashboard</body></html>');
      }
      throw new Error(`Unexpected url ${url}`);
    }
  });

  assert.equal(result.ok, true);
  assert.deepEqual(
    result.providers.map(p => ({ id: p.id, baseUrl: p.baseUrl, needsAuth: p.needsAuth, models: p.models })),
    [
      {
        id: 'magpie',
        baseUrl: 'http://127.0.0.1:3425/v1',
        needsAuth: false,
        models: ['auto/deepseek-v4.1-flash', 'workbuddy-ai/deepseek-v4.1-flash']
      },
      {
        id: 'ollama',
        baseUrl: 'http://127.0.0.1:11435/v1',
        needsAuth: false,
        models: ['llama3.2:latest', 'qwen2.5-coder:7b']
      },
      {
        id: 'lm-studio',
        baseUrl: 'http://127.0.0.1:1234/v1',
        needsAuth: true,
        models: []
      }
    ]
  );
  assert.equal(result.providers[0].modelMeta['workbuddy-ai/deepseek-v4.1-flash']?.contextWindow, 1000000);
  assert.equal(seenUrls.some(u => u.includes(':11434')), false, 'Closed TCP ports must skip HTTP fetch');
});

test('detectLocalAiProviders deduplicates matching endpoints and ignores non-loopback OLLAMA_HOST', async () => {
  const result = await detectLocalAiProviders({
    home: 'C:\\nonexistent',
    env: { OLLAMA_HOST: 'https://remote.example.com:11434' },
    readFile: async () => JSON.stringify({ addr: '10.0.0.2:3425' }),
    fetcher: async url => {
      if (url === 'http://127.0.0.1:11434/v1/models') {
        return makeJsonResponse(200, { data: [{ id: 'gemma3:4b' }] });
      }
      return makeTextResponse(404, '');
    }
  });

  assert.equal(result.ok, true);
  assert.equal(result.providers.length, 1);
  assert.equal(result.providers[0].id, 'ollama');
  assert.equal(result.providers[0].baseUrl, 'http://127.0.0.1:11434/v1');
});

test('probeLocalProvider ignores 401/403 when allowAuthSignal is false or body is non-JSON', async () => {
  const generic401 = await probeLocalProvider(
    { id: 'local-openai', name: 'Local OpenAI', protocol: 'openai', baseUrl: 'http://127.0.0.1:8080/v1', host: '127.0.0.1', port: 8080, source: 'well-known', allowAuthSignal: false },
    { fetcher: async () => makeJsonResponse(401, { error: 'unauthorized' }) }
  );
  assert.equal(generic401, null);

  const html401 = await probeLocalProvider(
    { id: 'lm-studio', name: 'LM Studio', protocol: 'openai', baseUrl: 'http://127.0.0.1:1234/v1', host: '127.0.0.1', port: 1234, source: 'well-known', allowAuthSignal: true },
    { fetcher: async () => makeTextResponse(401, '<html>Login</html>') }
  );
  assert.equal(html401, null);
});

test('readBoundedJson rejects oversized Content-Length upfront and cancels oversized streaming bodies early', async () => {
  // 1. Upfront Content-Length rejection cancels body without pulling chunks
  let clPulled = 0;
  let clCancelled = false;
  const clStream = new ReadableStream({
    pull(controller) {
      clPulled++;
      controller.enqueue(new Uint8Array(1024));
    },
    cancel() {
      clCancelled = true;
    }
  });
  const clResult = await readBoundedJson({
    headers: new Headers({ 'content-length': String(MAX_RESPONSE_BYTES + 1) }),
    body: clStream,
    async text() { throw new Error('must not call res.text()'); }
  });
  assert.equal(clResult, null);
  assert.equal(clCancelled, true);
  assert.equal(clPulled, 0);

  // 2. Streaming response without Content-Length aborts as soon as bytes exceed limit
  let chunksPulled = 0;
  let streamCancelled = false;
  const chunkSize = 512 * 1024; // 512 KiB per chunk; 5th chunk pushes past 2 MiB
  const hugeStream = new ReadableStream({
    pull(controller) {
      chunksPulled++;
      if (chunksPulled > 20) {
        controller.close();
        return;
      }
      controller.enqueue(new Uint8Array(chunkSize).fill(0x61));
    },
    cancel() {
      streamCancelled = true;
    }
  });
  const streamResult = await readBoundedJson({
    headers: new Headers(),
    body: hugeStream,
    async text() { throw new Error('must not buffer entire body via res.text()'); }
  });
  assert.equal(streamResult, null);
  assert.equal(streamCancelled, true);
  assert.ok(chunksPulled <= 6, `Expected early cancel around 5 chunks, pulled ${chunksPulled}`);

  // 3. Valid multi-chunk UTF-8 JSON stream within limit parses cleanly
  const payload = Buffer.from(JSON.stringify({ data: [{ id: '中文-model' }] }), 'utf8');
  const splitAt = Math.floor(payload.length / 2);
  let idx = 0;
  const parts = [payload.subarray(0, splitAt), payload.subarray(splitAt)];
  const validStream = new ReadableStream({
    pull(controller) {
      if (idx < parts.length) controller.enqueue(parts[idx++]);
      else controller.close();
    }
  });
  const validResult = await readBoundedJson({
    headers: new Headers({ 'content-length': String(payload.length) }),
    body: validStream
  });
  assert.deepEqual(validResult, { data: [{ id: '中文-model' }] });
});

function makeMemoryProvidersStore(initialProviders) {
  let providers = structuredClone(initialProviders);
  let upsertCalls = 0;
  return {
    get upsertCalls() { return upsertCalls; },
    list() { return structuredClone(providers); },
    upsert(input) {
      upsertCalls += 1;
      const idx = providers.findIndex(p => p.id === input.id);
      const record = {
        ...input,
        createdAt: idx >= 0 ? providers[idx].createdAt : 1,
        updatedAt: Date.now()
      };
      if (idx >= 0) providers[idx] = record;
      else providers.push(record);
      return { ok: true, provider: structuredClone(record), providers: structuredClone(providers) };
    }
  };
}

test('syncMagpieProvidersLive updates stale models and changed loopback port while preserving unrelated providers', async () => {
  const store = makeMemoryProvidersStore([
    {
      id: 'prov_magpie',
      name: 'Magpie',
      protocol: 'openai',
      baseUrl: 'http://127.0.0.1:3425/v1',
      apiKey: '',
      enableProviderWebSearch: true,
      headers: {},
      models: ['old/model-a', 'old/model-b'],
      autoSyncModels: true,
      modelMeta: { 'old/model-a': { contextWindow: 8192, fetchedAt: 100 } },
      createdAt: 1,
      updatedAt: 1
    },
    {
      id: 'prov_other',
      name: 'Other',
      protocol: 'openai',
      baseUrl: 'http://127.0.0.1:9999/v1',
      apiKey: '',
      enableProviderWebSearch: true,
      headers: {},
      models: ['keep/me'],
      createdAt: 1,
      updatedAt: 1
    }
  ]);

  let queriedUrl = '';
  const res = await syncMagpieProvidersLive({
    aiProviders: store,
    readFileFn: async () => JSON.stringify({ addr: '127.0.0.1:4567' }),
    listModelsFn: async ({ baseUrl }) => {
      queriedUrl = baseUrl;
      return {
        ok: true,
        models: ['live/model-1', 'live/model-2'],
        modelMeta: { 'live/model-1': { contextWindow: 128000, fetchedAt: 999 } }
      };
    }
  });

  assert.equal(res.ok, true);
  assert.equal(res.updated, true);
  assert.equal(queriedUrl, 'http://127.0.0.1:4567/v1');
  assert.equal(store.upsertCalls, 1);

  const magpie = res.providers.find(p => p.id === 'prov_magpie');
  assert.equal(magpie.baseUrl, 'http://127.0.0.1:4567/v1');
  assert.deepEqual(magpie.models, ['live/model-1', 'live/model-2']);

  const other = res.providers.find(p => p.id === 'prov_other');
  assert.equal(other.baseUrl, 'http://127.0.0.1:9999/v1');
  assert.deepEqual(other.models, ['keep/me']);
});

test('syncMagpieProvidersLive skips writes when only fetchedAt changes and preserves cache on offline errors', async () => {
  const store = makeMemoryProvidersStore([
    {
      id: 'prov_magpie',
      name: 'Magpie',
      protocol: 'openai',
      baseUrl: 'http://127.0.0.1:3425/v1',
      apiKey: '',
      enableProviderWebSearch: true,
      headers: {},
      models: ['live/model-1'],
      autoSyncModels: true,
      modelMeta: { 'live/model-1': { contextWindow: 128000, fetchedAt: 100 } },
      createdAt: 1,
      updatedAt: 1
    }
  ]);

  const sameRes = await syncMagpieProvidersLive({
    aiProviders: store,
    readFileFn: async () => JSON.stringify({ addr: '127.0.0.1:3425' }),
    listModelsFn: async () => ({
      ok: true,
      models: ['live/model-1'],
      modelMeta: { 'live/model-1': { contextWindow: 128000, fetchedAt: 999999 } }
    })
  });
  assert.equal(sameRes.ok, true);
  assert.equal(sameRes.updated, false);
  assert.equal(store.upsertCalls, 0);
  assert.deepEqual(stripModelMetaFetchedAt({ a: { fetchedAt: 1, x: 2 } }), { a: { x: 2 } });

  const errRes = await syncMagpieProvidersLive({
    aiProviders: store,
    readFileFn: async () => JSON.stringify({ addr: '127.0.0.1:3425' }),
    listModelsFn: async () => { throw new Error('ECONNREFUSED'); }
  });
  assert.equal(errRes.ok, true);
  assert.equal(errRes.updated, false);
  assert.equal(store.upsertCalls, 0);
  assert.deepEqual(errRes.providers[0].models, ['live/model-1']);
});

test('syncMagpieProvidersLive preserves manually curated models unless the provider opted into auto-sync', async () => {
  const store = makeMemoryProvidersStore([
    {
      id: 'prov_manual',
      name: 'Magpie',
      protocol: 'openai',
      baseUrl: 'http://127.0.0.1:3425/v1',
      apiKey: '',
      enableProviderWebSearch: true,
      headers: {},
      models: ['picked/model-a', 'picked/model-b'],
      createdAt: 1,
      updatedAt: 1
    }
  ]);
  let listCalls = 0;

  const res = await syncMagpieProvidersLive({
    aiProviders: store,
    readFileFn: async () => JSON.stringify({ addr: '127.0.0.1:3425' }),
    listModelsFn: async () => {
      listCalls += 1;
      return { ok: true, models: ['full/model-a', 'full/model-b', 'full/model-c'] };
    }
  });

  assert.equal(res.ok, true);
  assert.equal(res.updated, false);
  assert.equal(listCalls, 0);
  assert.equal(store.upsertCalls, 0);
  assert.deepEqual(res.providers[0].models, ['picked/model-a', 'picked/model-b']);
});

test('syncMagpieProvidersLive treats an empty live model list as a failed sync and preserves saved models', async () => {
  const store = makeMemoryProvidersStore([
    {
      id: 'prov_magpie',
      name: 'Magpie',
      protocol: 'openai',
      baseUrl: 'http://127.0.0.1:3425/v1',
      apiKey: '',
      enableProviderWebSearch: true,
      headers: {},
      models: ['saved/model'],
      autoSyncModels: true,
      createdAt: 1,
      updatedAt: 1
    }
  ]);

  const res = await syncMagpieProvidersLive({
    aiProviders: store,
    readFileFn: async () => JSON.stringify({ addr: '127.0.0.1:3425' }),
    listModelsFn: async () => ({ ok: true, models: [], modelMeta: {} })
  });

  assert.equal(res.ok, true);
  assert.equal(res.updated, false);
  assert.equal(store.upsertCalls, 0);
  assert.deepEqual(res.providers[0].models, ['saved/model']);
});

test('syncMagpieProvidersLive keeps edits, opt-outs and removals made while the model list is loading', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-magpie-race-'));
  try {
    const store = createAiProvidersStore(join(dir, 'ai-providers.json'));
    const add = apiKey => {
      const saved = store.upsert({ name: 'Magpie', protocol: 'openai', baseUrl: 'http://127.0.0.1:3425/v1', apiKey, models: ['old/model'], autoSyncModels: true });
      assert.equal(saved.ok, true);
      return store.list().find(p => p.apiKey === apiKey).id;
    };
    const edited = add('old-key');
    const optedOut = add('opt-out');
    const removed = add('removed');
    const save = (id, patch) => {
      const { name, protocol, baseUrl, apiKey, models } = store.list().find(p => p.id === id);
      assert.equal(store.upsert({ id, name, protocol, baseUrl, apiKey, models, ...patch }).ok, true);
    };
    const res = await syncMagpieProvidersLive({
      aiProviders: store,
      readFileFn: async () => JSON.stringify({ addr: '127.0.0.1:3425' }),
      listModelsFn: async () => {
        save(edited, { name: 'My Magpie', apiKey: 'new-key' });
        save(optedOut, { autoSyncModels: false, models: ['picked/model'] });
        assert.equal(store.remove(removed).ok, true);
        return { ok: true, models: ['new/model'], modelMeta: {} };
      }
    });
    assert.equal(res.updated, true);
    const after = store.list();
    assert.deepEqual(res.providers, after);
    assert.equal(after.length, 2);
    const kept = after.find(p => p.id === edited);
    assert.equal(kept.name, 'My Magpie');
    assert.equal(kept.apiKey, 'new-key');
    assert.deepEqual(kept.models, ['new/model']);
    const manual = after.find(p => p.id === optedOut);
    assert.notEqual(manual.autoSyncModels, true);
    assert.deepEqual(manual.models, ['picked/model']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('isMagpieStoredProvider excludes non-loopback and non-OpenAI providers', () => {
  const cand = { baseUrl: 'http://127.0.0.1:3425/v1' };
  assert.equal(isMagpieStoredProvider({ name: 'Magpie', protocol: 'anthropic', baseUrl: 'http://127.0.0.1:3425/v1' }, cand), false);
  assert.equal(isMagpieStoredProvider({ name: 'Magpie', protocol: 'openai', baseUrl: 'https://api.example.com/v1' }, cand), false);
  assert.equal(isMagpieStoredProvider({ name: 'Custom Local', protocol: 'openai', baseUrl: 'http://127.0.0.1:3425/v1' }, cand), true);
  assert.equal(isMagpieStoredProvider({ name: 'Magpie', protocol: 'openai', baseUrl: 'http://127.0.0.1:9999/v1' }, cand), true);
});
