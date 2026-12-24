import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { detectLocalAiProviders, MAX_RESPONSE_BYTES, parseLoopbackHostPort, probeLocalProvider, readBoundedJson } from '../lib/ai-provider-detect.mjs';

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
