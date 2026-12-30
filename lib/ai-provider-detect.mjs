import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { isLoopbackHost } from './ai-provider.mjs';
import { extractModelMetaFromEntries } from './model-context.mjs';
import { isTcpPortOpen } from './proxy-detect.mjs';

export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const SOURCE_RANK = Object.freeze({
  'magpie-config': 0,
  env: 1,
  'well-known': 2
});

function formatHostForUrl(host) {
  return host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
}

export function parseLoopbackHostPort(rawAddr, { defaultPort } = {}) {
  if (typeof rawAddr !== 'string') return null;
  let value = rawAddr.trim();
  if (!value || value.length > 512 || /[\x00-\x1f\x7f\s?#]/.test(value)) return null;

  let hasScheme = false;
  if (!value.includes('://')) {
    if (value.startsWith(':')) {
      value = `127.0.0.1${value}`;
    } else if (value.startsWith('0.0.0.0:')) {
      value = `127.0.0.1${value.slice(7)}`;
    } else if (value.startsWith('[::]:')) {
      value = `127.0.0.1${value.slice(4)}`;
    }
    value = `http://${value}`;
  } else {
    hasScheme = true;
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (!hasScheme && parsed.protocol !== 'http:') return null;
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;

  let host = parsed.hostname.replace(/^\[|\]$/g, '').trim().toLowerCase();
  if (host === '0.0.0.0' || host === '::') host = '127.0.0.1';
  if (!isLoopbackHost(host)) return null;

  const port = parsed.port ? Number(parsed.port) : Number(defaultPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;

  const origin = `${parsed.protocol}//${formatHostForUrl(host)}:${port}`;
  return {
    host,
    port,
    protocol: parsed.protocol,
    origin
  };
}

function normalizeCandidateBaseUrl(origin) {
  return `${origin}/v1`;
}

export async function readMagpieCandidate({ home = homedir(), readFileFn = readFile } = {}) {
  const gatewayPath = join(home, '.config', 'magpie', 'gateway.json');
  let raw;
  try {
    raw = await readFileFn(gatewayPath, 'utf8');
  } catch {
    return null;
  }
  let parsed;
  try {
    parsed = JSON.parse(String(raw || '').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  const addr = parseLoopbackHostPort(parsed?.addr);
  if (!addr) return null;
  return {
    id: 'magpie',
    name: 'Magpie',
    protocol: 'openai',
    baseUrl: normalizeCandidateBaseUrl(addr.origin),
    host: addr.host,
    port: addr.port,
    source: 'magpie-config',
    allowAuthSignal: true
  };
}

function readOllamaEnvCandidate(env = process.env) {
  const raw = env?.OLLAMA_HOST;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const addr = parseLoopbackHostPort(raw, { defaultPort: 11434 });
  if (!addr) return null;
  return {
    id: 'ollama',
    name: 'Ollama',
    protocol: 'openai',
    baseUrl: normalizeCandidateBaseUrl(addr.origin),
    host: addr.host,
    port: addr.port,
    source: 'env',
    fallbackTagsUrl: `${addr.origin}/api/tags`,
    allowAuthSignal: true
  };
}

function buildWellKnownCandidates() {
  return [
    {
      id: 'ollama',
      name: 'Ollama',
      protocol: 'openai',
      baseUrl: 'http://127.0.0.1:11434/v1',
      host: '127.0.0.1',
      port: 11434,
      source: 'well-known',
      fallbackTagsUrl: 'http://127.0.0.1:11434/api/tags',
      allowAuthSignal: true
    },
    {
      id: 'lm-studio',
      name: 'LM Studio',
      protocol: 'openai',
      baseUrl: 'http://127.0.0.1:1234/v1',
      host: '127.0.0.1',
      port: 1234,
      source: 'well-known',
      allowAuthSignal: true
    },
    {
      id: 'jan',
      name: 'Jan',
      protocol: 'openai',
      baseUrl: 'http://127.0.0.1:1337/v1',
      host: '127.0.0.1',
      port: 1337,
      source: 'well-known',
      allowAuthSignal: true
    },
    {
      id: 'local-openai',
      name: 'Local OpenAI (8080)',
      protocol: 'openai',
      baseUrl: 'http://127.0.0.1:8080/v1',
      host: '127.0.0.1',
      port: 8080,
      source: 'well-known',
      allowAuthSignal: false
    }
  ];
}

function dedupeCandidates(candidates) {
  const seen = new Set();
  const out = [];
  for (const cand of candidates) {
    if (!cand?.baseUrl) continue;
    const key = `${cand.protocol}|${cand.baseUrl.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cand);
  }
  return out;
}

function readHeader(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === 'function') {
    return headers.get(name);
  }
  if (typeof headers === 'object') {
    const lower = name.toLowerCase();
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === lower) return v;
    }
  }
  return null;
}

export async function readBoundedJson(res, maxBytes = MAX_RESPONSE_BYTES) {
  if (!res) return null;
  const limit = Number.isFinite(maxBytes) && maxBytes > 0 ? Math.floor(maxBytes) : MAX_RESPONSE_BYTES;
  const rawLength = readHeader(res.headers, 'content-length');
  if (rawLength != null && String(rawLength).trim() !== '') {
    const declaredBytes = Number(String(rawLength).trim());
    if (Number.isFinite(declaredBytes) && declaredBytes > limit) {
      try { await res.body?.cancel?.(); } catch {}
      return null;
    }
  }

  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    let exceeded = false;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        const bytes = value instanceof Uint8Array
          ? value
          : (typeof value === 'string'
            ? Buffer.from(value, 'utf8')
            : (ArrayBuffer.isView(value)
              ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
              : (value instanceof ArrayBuffer ? new Uint8Array(value) : null)));
        if (!bytes) continue;
        totalBytes += bytes.byteLength;
        if (totalBytes > limit) {
          exceeded = true;
          await reader.cancel('response_too_large').catch(() => {});
          return null;
        }
        chunks.push(bytes);
      }
    } catch {
      if (!exceeded) {
        await reader.cancel().catch(() => {});
      }
      return null;
    } finally {
      try { reader.releaseLock?.(); } catch {}
    }
    const combined = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, totalBytes);
    const raw = new TextDecoder('utf-8').decode(combined);
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  if (typeof res.text === 'function') {
    const raw = await res.text();
    if (typeof raw !== 'string' || Buffer.byteLength(raw, 'utf8') > limit) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (typeof res.json === 'function') {
    try {
      return await res.json();
    } catch {
      return null;
    }
  }
  return null;
}

function extractOpenAiModels(data, { allowModelsArray = false } = {}) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const items = Array.isArray(data.data)
    ? data.data
    : (allowModelsArray && Array.isArray(data.models) ? data.models : null);
  if (!items) return null;

  const entriesById = new Map();
  for (const item of items) {
    const id = typeof item === 'string'
      ? item.trim()
      : (typeof item?.id === 'string' ? item.id.trim() : '');
    if (!id) continue;
    if (!entriesById.has(id)) entriesById.set(id, []);
    entriesById.get(id).push(item);
  }
  const models = [...entriesById.keys()].sort((a, b) => a.localeCompare(b));
  const modelMeta = Object.create(null);
  const now = Date.now();
  for (const id of models) {
    const meta = extractModelMetaFromEntries(entriesById.get(id), { now });
    if (meta) modelMeta[id] = meta;
  }
  return { models, modelMeta: { ...modelMeta } };
}

function extractOllamaTagModels(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.models)) return null;
  const seen = new Set();
  const models = [];
  for (const item of data.models) {
    const id = typeof item === 'string'
      ? item.trim()
      : (typeof item?.name === 'string' ? item.name.trim() : (typeof item?.model === 'string' ? item.model.trim() : ''));
    if (!id || seen.has(id)) continue;
    seen.add(id);
    models.push(id);
  }
  models.sort((a, b) => a.localeCompare(b));
  return { models, modelMeta: {} };
}

function isJsonAuthResponse(data) {
  return Boolean(data && typeof data === 'object' && !Array.isArray(data));
}

async function fetchJsonWithTimeout(fetchFn, url, timeoutMs, parentSignal) {
  const controller = new AbortController();
  let timer = null;
  const onAbort = () => controller.abort(parentSignal?.reason || new Error('aborted'));
  if (parentSignal?.aborted) {
    onAbort();
  } else {
    parentSignal?.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(() => controller.abort(new Error('timeout')), Math.max(1, timeoutMs));
    timer.unref?.();
  }
  try {
    return await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      redirect: 'manual',
      signal: controller.signal
    });
  } finally {
    if (timer) clearTimeout(timer);
    parentSignal?.removeEventListener('abort', onAbort);
  }
}

export async function probeLocalProvider(candidate, {
  fetcher = globalThis.fetch,
  checkTcpPort,
  tcpTimeoutMs = 200,
  probeTimeoutMs = 1200,
  signal
} = {}) {
  if (!candidate || signal?.aborted || typeof fetcher !== 'function') return null;

  if (typeof checkTcpPort === 'function') {
    const open = await checkTcpPort(candidate.host, candidate.port, {
      timeoutMs: tcpTimeoutMs,
      signal
    }).catch(() => false);
    if (!open || signal?.aborted) return null;
  }

  const startedAt = Date.now();
  const modelsUrl = `${candidate.baseUrl}/models`;

  try {
    const res = await fetchJsonWithTimeout(fetcher, modelsUrl, probeTimeoutMs, signal);
    const status = Number(res?.status) || 0;
    if (status === 200 || res?.ok) {
      const data = await readBoundedJson(res);
      const parsed = extractOpenAiModels(data, { allowModelsArray: candidate.allowAuthSignal === true });
      if (parsed) {
        return {
          id: candidate.id,
          name: candidate.name,
          protocol: candidate.protocol,
          baseUrl: candidate.baseUrl,
          source: candidate.source,
          models: parsed.models,
          modelMeta: parsed.modelMeta,
          needsAuth: false,
          latencyMs: Math.max(0, Date.now() - startedAt)
        };
      }
    } else if ((status === 401 || status === 403) && candidate.allowAuthSignal === true) {
      const data = await readBoundedJson(res);
      if (isJsonAuthResponse(data)) {
        return {
          id: candidate.id,
          name: candidate.name,
          protocol: candidate.protocol,
          baseUrl: candidate.baseUrl,
          source: candidate.source,
          models: [],
          modelMeta: {},
          needsAuth: true,
          latencyMs: Math.max(0, Date.now() - startedAt)
        };
      }
    }
  } catch {
    // Fall through to Ollama native tags check if configured.
  }

  if (candidate.fallbackTagsUrl && !signal?.aborted) {
    try {
      const res = await fetchJsonWithTimeout(fetcher, candidate.fallbackTagsUrl, probeTimeoutMs, signal);
      const status = Number(res?.status) || 0;
      if (status === 200 || res?.ok) {
        const data = await readBoundedJson(res);
        const parsed = extractOllamaTagModels(data);
        if (parsed) {
          return {
            id: candidate.id,
            name: candidate.name,
            protocol: candidate.protocol,
            baseUrl: candidate.baseUrl,
            source: candidate.source,
            models: parsed.models,
            modelMeta: parsed.modelMeta,
            needsAuth: false,
            latencyMs: Math.max(0, Date.now() - startedAt)
          };
        }
      }
    } catch {
      return null;
    }
  }

  return null;
}

function compareDetectedProviders(a, b) {
  const aReady = !a.needsAuth && a.models.length > 0;
  const bReady = !b.needsAuth && b.models.length > 0;
  if (aReady !== bReady) return aReady ? -1 : 1;
  const rankDiff = (SOURCE_RANK[a.source] ?? 9) - (SOURCE_RANK[b.source] ?? 9);
  if (rankDiff !== 0) return rankDiff;
  if (a.latencyMs !== b.latencyMs) return a.latencyMs - b.latencyMs;
  return a.name.localeCompare(b.name);
}

export async function detectLocalAiProviders({
  home = homedir(),
  env = process.env,
  timeoutMs = 3000,
  tcpTimeoutMs = 200,
  probeTimeoutMs = 1200,
  signal,
  readFile: readFileFn = readFile,
  checkTcpPort,
  fetcher
} = {}) {
  const controller = new AbortController();
  let budgetTimer = null;
  const onOuterAbort = () => controller.abort(signal?.reason || new Error('aborted'));
  if (signal?.aborted) {
    onOuterAbort();
  } else {
    signal?.addEventListener('abort', onOuterAbort, { once: true });
    budgetTimer = setTimeout(() => controller.abort(new Error('timeout')), Math.max(1, timeoutMs));
    budgetTimer.unref?.();
  }

  try {
    if (controller.signal.aborted) return { ok: true, providers: [] };

    const [magpieCand, ollamaEnvCand] = await Promise.all([
      readMagpieCandidate({ home, readFileFn }),
      Promise.resolve(readOllamaEnvCandidate(env))
    ]);

    const candidates = dedupeCandidates([
      magpieCand,
      ollamaEnvCand,
      ...buildWellKnownCandidates()
    ]);

    const effectiveFetcher = typeof fetcher === 'function' ? fetcher : globalThis.fetch;
    const effectiveTcpCheck = typeof checkTcpPort === 'function'
      ? checkTcpPort
      : (typeof fetcher === 'function' ? null : isTcpPortOpen);

    const results = await Promise.all(candidates.map(cand => probeLocalProvider(cand, {
      fetcher: effectiveFetcher,
      checkTcpPort: effectiveTcpCheck,
      tcpTimeoutMs,
      probeTimeoutMs,
      signal: controller.signal
    })));

    const providers = results.filter(Boolean).sort(compareDetectedProviders);
    return { ok: true, providers };
  } finally {
    if (budgetTimer) clearTimeout(budgetTimer);
    signal?.removeEventListener('abort', onOuterAbort);
  }
}

function normalizeProviderBaseUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '').toLowerCase();
}

export function isMagpieStoredProvider(provider, magpieCandidate) {
  if (!provider || typeof provider !== 'object') return false;
  if (provider.protocol !== 'openai' && provider.protocol !== 'openai-responses') return false;
  const provUrl = normalizeProviderBaseUrl(provider.baseUrl);
  const candUrl = normalizeProviderBaseUrl(magpieCandidate?.baseUrl);
  if (candUrl && provUrl && provUrl === candUrl) return true;
  if (String(provider.name || '').trim().toLowerCase() !== 'magpie') return false;
  if (!provUrl) return false;
  try {
    const parsed = new URL(provUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.replace(/^\[|\]$/g, '').trim().toLowerCase();
    return isLoopbackHost(host);
  } catch {
    return false;
  }
}

export function stripModelMetaFetchedAt(metaMap) {
  if (!metaMap || typeof metaMap !== 'object' || Array.isArray(metaMap)) return {};
  const out = {};
  for (const key of Object.keys(metaMap).sort()) {
    const entry = metaMap[key];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const clean = {};
    for (const field of Object.keys(entry).sort()) {
      if (field === 'fetchedAt') continue;
      clean[field] = entry[field];
    }
    out[key] = clean;
  }
  return out;
}

function sameStringArray(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export async function syncMagpieProvidersLive({
  aiProviders,
  listModelsFn,
  home = homedir(),
  env = process.env,
  readFileFn = readFile,
  timeoutMs = 2500
} = {}) {
  if (!aiProviders || typeof aiProviders.list !== 'function' || typeof aiProviders.upsert !== 'function') {
    return { ok: false, updated: false, providers: [] };
  }
  const current = aiProviders.list();
  const magpieCand = await readMagpieCandidate({ home, readFileFn });
  if (!magpieCand || typeof listModelsFn !== 'function') {
    return { ok: true, updated: false, providers: current };
  }
  const matched = current.filter(p => isMagpieStoredProvider(p, magpieCand) && p.autoSyncModels === true);
  if (!matched.length) {
    return { ok: true, updated: false, providers: current };
  }

  let listed = null;
  try {
    const probe = matched[0];
    listed = await listModelsFn({
      protocol: probe.protocol,
      provider: probe.protocol,
      baseUrl: magpieCand.baseUrl,
      apiKey: probe.apiKey || '',
      headers: probe.headers || {},
      home,
      env,
      timeoutMs
    });
  } catch {
    return { ok: true, updated: false, providers: aiProviders.list() };
  }

  // The request can take seconds. Read the list again so edits, opt-outs and removals made meanwhile are kept.
  const latest = aiProviders.list();
  if (!listed?.ok || !Array.isArray(listed.models) || listed.models.length === 0) {
    return { ok: true, updated: false, providers: latest };
  }
  const matchedIds = new Set(matched.map(p => p.id));
  const targets = latest.filter(p => matchedIds.has(p.id) && p.autoSyncModels === true && isMagpieStoredProvider(p, magpieCand));

  const nextModels = listed.models;
  const nextMeta = listed.modelMeta && typeof listed.modelMeta === 'object' ? listed.modelMeta : {};
  const nextMetaNorm = JSON.stringify(stripModelMetaFetchedAt(nextMeta));
  const targetBaseUrl = normalizeProviderBaseUrl(magpieCand.baseUrl);
  let updated = false;
  let latestProviders = latest;

  for (const prov of targets) {
    const sameUrl = normalizeProviderBaseUrl(prov.baseUrl) === targetBaseUrl;
    const sameModels = sameStringArray(prov.models, nextModels);
    const sameMeta = JSON.stringify(stripModelMetaFetchedAt(prov.modelMeta)) === nextMetaNorm;
    if (sameUrl && sameModels && sameMeta) continue;
    const saved = aiProviders.upsert({
      id: prov.id,
      name: prov.name,
      protocol: prov.protocol,
      baseUrl: magpieCand.baseUrl,
      apiKey: prov.apiKey,
      headers: prov.headers || {},
      enableProviderWebSearch: prov.enableProviderWebSearch,
      autoSyncModels: true,
      models: nextModels,
      modelMeta: nextMeta
    });
    if (saved?.ok) {
      updated = true;
      if (Array.isArray(saved.providers)) latestProviders = saved.providers;
    }
  }

  return { ok: true, updated, providers: latestProviders };
}
