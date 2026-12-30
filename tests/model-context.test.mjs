import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateModelContextWindow,
  extractModelMetaFromEntry,
  parseContextWindowInput,
  resolveEffectiveContextWindow,
  sanitizeModelMeta,
  sanitizeModelMetaMap
} from '../lib/model-context.mjs';

test('extract model metadata from every whitelisted field, preserving limit semantics', () => {
  for (const [key, limitKind, fields] of [
    ['contextWindow', 'total', ['context_length', 'context_window', 'contextWindow', 'model_context_window', 'max_context_window', 'max_context_tokens']],
    ['inputTokenLimit', 'input', ['input_token_limit', 'inputTokenLimit', 'max_input_tokens']],
    ['outputTokenLimit', null, ['output_token_limit', 'outputTokenLimit', 'max_output_tokens', 'max_completion_tokens']]
  ]) {
    for (const field of fields) {
      assert.deepEqual(extractModelMetaFromEntry({ [field]: '1000000' }, { now: 42 }), {
        [key]: 1_000_000, ...(limitKind ? { limitKind } : {}), sourceField: field, fetchedAt: 42
      });
    }
  }
  assert.deepEqual(extractModelMetaFromEntry({
    context_length: '1e6', context_window: 100_000, contextWindow: 999_999,
    inputTokenLimit: 90_000, max_output_tokens: 20_000, max_tokens: 5_000_000
  }, { now: 42 }), {
    contextWindow: 100_000, inputTokenLimit: 90_000, outputTokenLimit: 20_000,
    limitKind: 'total', sourceField: 'context_window', fetchedAt: 42
  });
  for (const value of [-1, 0, 1.25, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1,
    '9007199254740992', '', '1e6', '-1024', '0', '1.25', '1024\n', ' 1024', '1024 ', '+1024', '5k', '0x1000', null, [], {}]) {
    assert.equal(extractModelMetaFromEntry({ context_length: value }), null);
  }
  assert.equal(extractModelMetaFromEntry({ max_tokens: 999_999, nested: { context_length: 20_000 }, arbitrary: 5_000_000 }), null);
  assert.equal(extractModelMetaFromEntry(Object.create({ context_length: 100_000 })), null);
  assert.equal(extractModelMetaFromEntry('model-id'), null);
});

test('sanitize metadata using only own keys and the normalized schema', () => {
  const input = JSON.parse(`{
    "__proto__": {"contextWindow": "100000", "sourceField": "context_length", "fetchedAt": 42, "secret": "ignore"},
    "constructor": {"outputTokenLimit": 8192, "limitKind": "total", "sourceField": "max_tokens"},
    "prototype": {"inputTokenLimit": 100000, "sourceField": "input_token_limit"},
    "unlisted": {"contextWindow": 100000}, "malformed": {"contextWindow": "1e5"}
  }`);
  Object.setPrototypeOf(input, { inherited: { contextWindow: 100_000 } });
  const clean = sanitizeModelMetaMap(input, ['__proto__', 'constructor', 'prototype', 'malformed', 'inherited']);
  assert.equal(Object.getPrototypeOf(clean), Object.prototype);
  assert.deepEqual(Object.keys(clean), ['__proto__', 'constructor', 'prototype']);
  assert.deepEqual(clean.__proto__, { contextWindow: 100_000, limitKind: 'total', sourceField: 'context_length', fetchedAt: 42 });
  assert.deepEqual(clean.constructor, { outputTokenLimit: 8192, sourceField: 'outputTokenLimit', fetchedAt: 0 });
  assert.equal(clean.prototype.limitKind, 'input');
  assert.equal(Object.prototype.contextWindow, undefined);
});

test('parse context overrides as inherit, reset, or a strict token count', () => {
  assert.deepEqual(parseContextWindowInput(undefined), { mode: 'inherit', tokens: null });
  for (const raw of [0, '0']) assert.deepEqual(parseContextWindowInput(raw), { mode: 'reset', tokens: null });
  for (const [raw, tokens] of [[1024, 1024], ['1024', 1024], ['512k', 512_000], ['512K', 512_000], ['1m', 1_000_000], ['1M', 1_000_000], [String(Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER]]) {
    assert.deepEqual(parseContextWindowInput(raw), { mode: 'override', tokens });
  }
  for (const raw of [null, true, false, 1n, Symbol('tokens'), [], [1024], {}, NaN, Infinity, -1, 1023, 1024.5,
    Number.MAX_SAFE_INTEGER + 1, '', ' ', '-1024', '+1024', '1.5k', '1e5', '1k', '0k', '1023', '00',
    '512k tokens', '512k\n', ' 512k', '512 k', '1024\n', '2g', '9007199254740992', '9007199255m']) {
    const result = parseContextWindowInput(raw);
    assert.equal(result.ok, false, String(raw));
    assert.equal(result.code, 'INVALID_CONTEXT_WINDOW');
    assert.ok(result.error);
  }
});

test('estimate context by bounded model family, not route provider name or substring', () => {
  for (const [tokens, models] of [
    [1_000_000, ['gpt-6', 'ar/gpt-6.2-sol', 'chatflowsai/gpt-6.2-astra', 'codex::cpa/GPT-6.2-Astra', 'gpt-5.4-mini', 'openai/gpt-4.1-nano', 'google/Gemini-2.5-Pro', 'deepseek-v4', 'deepseek/deepseek-v4-chat', 'vendor::deepseek-v4:latest']],
    [400_000, ['gpt-5', 'gpt-5-codex', 'gpt-5.3-codex', 'gpt-5.40', 'vendor/gpt-5-mini']],
    [200_000, ['o3', 'o4-mini', 'anthropic/claude-sonnet-4', 'glm-5', 'qwen3.5-35b', 'kimi-k2', 'unknown', '', 'gpt-60', 'gpt-5codex', 'gpt-4.10', 'gpt-4omni', 'my-gemini-2.5', 'gemini/unknown', 'deepseekv4']],
    [128_000, ['gpt-4o-mini', 'deepseek/deepseek-r1', 'deepseek-v3', 'deepseek-v40', 'glm-4.5', 'qwen2.5-72b', 'qwen-2.5', 'minimax-m2']]
  ]) {
    for (const model of models) assert.equal(estimateModelContextWindow(model), tokens, model);
  }
  assert.equal(estimateModelContextWindow(), 200_000);
});

test('resolve override, runtime, provider catalog, Codex catalog, and estimate in order', () => {
  const catalogMeta = { contextWindow: 300_000, inputTokenLimit: 295_000, outputTokenLimit: 8192 };
  const inputs = { runtimeObservedWindow: '280000', catalogMeta, codexContextWindow: 320_000, model: 'gpt-5' };
  const expected = (maxTokens, maxSource, hardLimit, limitKind = 'total', inputTokenLimit = null) => ({ ok: true, maxTokens, maxSource, limitKind, hardLimit, inputTokenLimit });
  assert.deepEqual(resolveEffectiveContextWindow({ ...inputs, requestedContextWindow: '256k' }), expected(256_000, 'override', 280_000, 'total', 295_000));
  assert.deepEqual(resolveEffectiveContextWindow({ ...inputs, requestedContextWindow: '0' }), expected(280_000, 'runtime', 280_000, 'total', 295_000));
  assert.deepEqual(resolveEffectiveContextWindow({ ...inputs, runtimeObservedWindow: '2.8e5' }), expected(300_000, 'catalog', 300_000, 'total', 295_000));
  assert.deepEqual(resolveEffectiveContextWindow({ ...inputs, runtimeObservedWindow: undefined, catalogMeta: { outputTokenLimit: 8192 } }), expected(320_000, 'catalog', 320_000));
  assert.deepEqual(resolveEffectiveContextWindow({ catalogMeta: { inputTokenLimit: 245_000, outputTokenLimit: 8192 } }), expected(245_000, 'catalog', 245_000, 'input', 245_000));
  assert.deepEqual(resolveEffectiveContextWindow({ model: 'gpt-5', catalogMeta: { outputTokenLimit: 8192 } }), expected(400_000, 'estimate', null));
  assert.deepEqual(resolveEffectiveContextWindow({ model: 'gpt-5', requestedContextWindow: '1m' }), expected(1_000_000, 'override', null));
});

test('reject an override above a real model limit, including input-only and conflicting reports', () => {
  for (const [sources, limitKind] of [
    [{ runtimeObservedWindow: 128_000 }, 'total'],
    [{ catalogMeta: { contextWindow: 128_000 } }, 'total'],
    [{ codexContextWindow: 128_000 }, 'total'],
    [{ catalogMeta: { inputTokenLimit: 128_000 } }, 'input']
  ]) {
    assert.deepEqual(resolveEffectiveContextWindow({ ...sources, requestedContextWindow: '129k' }), {
      ok: false, code: 'CONTEXT_WINDOW_EXCEEDS_MODEL_LIMIT', requested: 129_000, hardLimit: 128_000, limitKind
    });
    assert.deepEqual(resolveEffectiveContextWindow({ ...sources, requestedContextWindow: '128k' }), {
      ok: true, maxTokens: 128_000, maxSource: 'override', hardLimit: 128_000, limitKind, inputTokenLimit: sources.catalogMeta?.inputTokenLimit ?? null
    });
  }
  assert.equal(resolveEffectiveContextWindow({ requestedContextWindow: '1e5' }).code, 'INVALID_CONTEXT_WINDOW');
  const options = { catalogMeta: { contextWindow: 1_000_000, inputTokenLimit: 128_000 }, codexDefaultContextWindow: 128_000 };
  assert.equal(resolveEffectiveContextWindow(options).maxSource, 'config');
  const override = resolveEffectiveContextWindow({ ...options, requestedContextWindow: '512k' });
  assert.equal(override.maxTokens, 512_000);
  assert.equal(override.inputTokenLimit, 128_000);
  assert.equal(override.hardLimit, 1_000_000);
  assert.equal(resolveEffectiveContextWindow({ ...options, runtimeWindowIsBudget: true, runtimeObservedWindow: 128_000, requestedContextWindow: '512k' }).ok, true);
});

test('extract and sanitize model imageInput metadata without guessing unknown models', () => {
  assert.equal(extractModelMetaFromEntry({ architecture: { input_modalities: ['text', 'image'] } })?.imageInput, true);
  assert.equal(extractModelMetaFromEntry({ architecture: { input_modalities: ['text'] } })?.imageInput, false);
  assert.equal(extractModelMetaFromEntry({ modalities: { input: ['text', 'vision'] } })?.imageInput, true);
  assert.equal(extractModelMetaFromEntry({ input_modalities: ['text'] })?.imageInput, false);
  assert.equal(extractModelMetaFromEntry({ supports_vision: true })?.imageInput, true);
  assert.equal(extractModelMetaFromEntry({ supports_vision: false })?.imageInput, false);
  assert.equal(extractModelMetaFromEntry({ capabilities: { vision: true } })?.imageInput, true);
  assert.equal(extractModelMetaFromEntry({ capabilities: { vision: false } })?.imageInput, false);
  assert.equal(extractModelMetaFromEntry({ capabilities: ['completion', 'vision'] })?.imageInput, true);
  assert.equal(extractModelMetaFromEntry({ capabilities: ['completion', 'tools'] }), null);
  assert.equal(extractModelMetaFromEntry({ context_length: 128_000 })?.imageInput, undefined);
  assert.equal(sanitizeModelMeta({ imageInput: false })?.imageInput, false);
  assert.equal(sanitizeModelMeta({ imageInput: true, contextWindow: 200_000 })?.imageInput, true);
  assert.equal(sanitizeModelMeta({ imageInput: 'yes' }), null);
});

test('a context length set by the user replaces estimates and reported limits', async t => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createAiProvidersStore } = await import('../lib/ai-providers-store.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'agy-context-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const store = createAiProvidersStore(dir);
  const base = { name: 'Relay', protocol: 'openai', baseUrl: 'https://relay.example/v1', apiKey: 'k', models: ['my-model', 'other'] };
  const saved = store.upsert({ ...base, modelMeta: { 'my-model': { contextWindow: 128000 } }, contextWindows: { 'my-model': 1000000, other: 'bad', removed: 5000 } });
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.provider.contextWindows, { 'my-model': 1000000 });

  const windowOf = (model, requestedContextWindow) => resolveEffectiveContextWindow({
    model, requestedContextWindow, runtimeObservedWindow: 64000,
    catalogMeta: createAiProvidersStore(dir).resolveModel(`${saved.provider.id}::${model}`).modelMeta
  });
  assert.equal(windowOf('my-model').maxTokens, 1000000);
  assert.equal(windowOf('other').maxTokens, 64000);
  assert.equal(windowOf('my-model', 300000).maxTokens, 300000);
  assert.equal(windowOf('my-model', 2000000).code, 'CONTEXT_WINDOW_EXCEEDS_MODEL_LIMIT');

  // Saving without the field keeps it, for example when the model list is refreshed. An empty map clears it.
  assert.deepEqual(store.upsert({ ...base, id: saved.provider.id, modelMeta: {} }).provider.contextWindows, { 'my-model': 1000000 });
  assert.equal(store.upsert({ ...base, id: saved.provider.id, contextWindows: {} }).provider.contextWindows, undefined);
});

test('estimateModelContextWindow parses bracketed [k|m] suffixes without disturbing plain family estimates', () => {
  assert.equal(estimateModelContextWindow('claude-opus-4-6[1m]'), 1_000_000);
  assert.equal(estimateModelContextWindow('claude::claude-sonnet-4-6[1m]'), 1_000_000);
  assert.equal(estimateModelContextWindow('anthropic/claude-sonnet-4-6[512k]'), 512_000);
  assert.equal(estimateModelContextWindow('claude-opus-4-6[200K]'), 200_000);
  assert.equal(estimateModelContextWindow('anthropic/claude-sonnet-4'), 200_000);
  assert.equal(estimateModelContextWindow('claude-sonnet-4-6[500]'), 200_000);
  assert.equal(estimateModelContextWindow('claude-sonnet-4-6[999m]'), 200_000);
});
