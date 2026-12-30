import { existsSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { atomicWriteJson } from './atomic-fs.mjs';
import { AI_PROTOCOLS, DEFAULT_BASE_URLS, normalizeAiHeaders, validateAiEndpoint } from './ai-provider.mjs';
import { parseContextWindowInput, sanitizeModelMeta, sanitizeModelMetaMap } from './model-context.mjs';

const CONTROL_RE = /[\x00-\x1f\x7f]/;
const PROVIDER_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const MAX_PROVIDERS = 50;
const MAX_MODELS = 500;
const MAX_NAME_LENGTH = 80;
export const MAX_API_KEY_LENGTH = 8192;
const MAX_MODEL_LENGTH = 160;

export function parseModelRef(ref) {
  const trimmed = typeof ref === 'string' ? ref.trim() : '';
  if (!trimmed) return { providerId: '', model: '' };
  const sep = trimmed.indexOf('::');
  if (sep === -1) return { providerId: '', model: trimmed };
  return {
    providerId: trimmed.slice(0, sep).trim(),
    model: trimmed.slice(sep + 2).trim()
  };
}

export function formatModelRef(providerId, model) {
  const p = typeof providerId === 'string' ? providerId.trim() : '';
  const m = typeof model === 'string' ? model.trim() : '';
  if (!p || !m) return '';
  return `${p}::${m}`;
}

function normalizeModelsList(raw) {
  if (raw === undefined || raw === null) return { ok: true, models: [] };
  let items;
  if (Array.isArray(raw)) {
    items = raw;
  } else if (typeof raw === 'string') {
    items = raw.split(/[\r\n,]+/);
  } else {
    return { ok: false, code: 'invalid-models', error: 'Models must be an array or string' };
  }

  const seen = new Set();
  const models = [];
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    if (!clean || clean.length > MAX_MODEL_LENGTH || CONTROL_RE.test(clean)) continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    models.push(clean);
    if (models.length >= MAX_MODELS) break;
  }
  return { ok: true, models };
}

function optionalModelMeta(raw, models) {
  const modelMeta = sanitizeModelMetaMap(raw, models);
  return Object.keys(modelMeta).length ? { modelMeta } : {};
}

function optionalAutoSyncModels(value) {
  return value === true ? { autoSyncModels: true } : {};
}

// Context lengths typed in by the user. They stay separate from fetched details, so refreshing models keeps them.
function optionalContextWindows(raw, models) {
  const out = Object.create(null);
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const model of models) {
      const parsed = Object.hasOwn(raw, model) ? parseContextWindowInput(raw[model]) : null;
      if (parsed?.mode === 'override') out[model] = parsed.tokens;
    }
  }
  return Object.keys(out).length ? { contextWindows: { ...out } } : {};
}

export function resolveProviderModelMeta(provider, modelId) {
  const model = typeof modelId === 'string' ? modelId.trim() : '';
  if (!model || !Array.isArray(provider?.models) || !provider.models.includes(model)) return null;
  const meta = provider.modelMeta;
  const clean = meta && Object.hasOwn(meta, model) ? sanitizeModelMeta(meta[model]) : null;
  const configuredContextWindow = provider.contextWindows && Object.hasOwn(provider.contextWindows, model) ? provider.contextWindows[model] : null;
  return configuredContextWindow ? { ...clean, configuredContextWindow } : clean;
}

function sameHeaders(a, b) {
  const aKeys = Object.keys(a || {}).sort();
  const bKeys = Object.keys(b || {}).sort();
  return aKeys.length === bKeys.length && aKeys.every((key, index) => key === bKeys[index] && a[key] === b[key]);
}

function toStoredRecord(entry) {
  return {
    id: entry.id,
    name: entry.name,
    protocol: entry.protocol,
    baseUrl: entry.baseUrl,
    apiKey: entry.apiKey,
    enableProviderWebSearch: entry.enableProviderWebSearch,
    ...(entry.headers && Object.keys(entry.headers).length ? { headers: { ...entry.headers } } : {}),
    models: [...entry.models],
    ...optionalModelMeta(entry.modelMeta, entry.models),
    ...optionalAutoSyncModels(entry.autoSyncModels),
    ...optionalContextWindows(entry.contextWindows, entry.models),
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt
  };
}

function truncateForWarn(value, maxLen = 40) {
  if (typeof value !== 'string') return '';
  const cleaned = value.replace(/[\x00-\x1f\x7f]/g, ' ').trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

function sanitizeStoredProviderWithReason(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { provider: null, reason: 'invalid-record' };
  }
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id || !PROVIDER_ID_RE.test(id)) {
    return { provider: null, reason: 'invalid-id' };
  }
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name || name.length > MAX_NAME_LENGTH || CONTROL_RE.test(name)) {
    return { provider: null, reason: 'invalid-name' };
  }
  const protocol = typeof raw.protocol === 'string' ? raw.protocol.trim().toLowerCase() : '';
  if (!AI_PROTOCOLS.includes(protocol)) {
    return { provider: null, reason: 'invalid-protocol' };
  }
  const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
  if (apiKey.length > MAX_API_KEY_LENGTH) {
    return { provider: null, reason: `api-key-too-long(${apiKey.length}>${MAX_API_KEY_LENGTH})` };
  }
  if (CONTROL_RE.test(apiKey)) {
    return { provider: null, reason: 'invalid-api-key' };
  }
  const normalizedHeaders = normalizeAiHeaders(Object.hasOwn(raw, 'headers') ? raw.headers : undefined);
  if (!normalizedHeaders.ok) {
    return { provider: null, reason: normalizedHeaders.code || 'invalid-headers' };
  }
  const headers = normalizedHeaders.headers;
  const endpoint = validateAiEndpoint({
    protocol,
    baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl : DEFAULT_BASE_URLS[protocol],
    apiKey,
    requireKeyForRemote: false
  });
  if (!endpoint.ok) {
    return { provider: null, reason: endpoint.code || 'invalid-endpoint' };
  }
  const normalizedModels = normalizeModelsList(raw.models);
  const models = normalizedModels.ok ? normalizedModels.models : [];
  const createdAt = Number.isFinite(raw.createdAt) ? Number(raw.createdAt) : 0;
  const updatedAt = Number.isFinite(raw.updatedAt) ? Number(raw.updatedAt) : createdAt;
  return {
    provider: {
      id,
      name,
      protocol,
      baseUrl: endpoint.baseUrl,
      apiKey,
      enableProviderWebSearch: raw.enableProviderWebSearch !== false,
      ...(Object.keys(headers).length ? { headers } : {}),
      models,
      ...optionalModelMeta(Object.hasOwn(raw, 'modelMeta') ? raw.modelMeta : undefined, models),
      ...optionalAutoSyncModels(raw.autoSyncModels),
      ...optionalContextWindows(Object.hasOwn(raw, 'contextWindows') ? raw.contextWindows : undefined, models),
      createdAt,
      updatedAt
    },
    reason: null
  };
}

export function createAiProvidersStore(
  dataDir = join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'agy-powertools')
) {
  const filePath = join(dataDir, 'ai-providers.json');
  const warnedInvalidEntries = new Set();

  function warnSkippedEntry(index, raw, reason) {
    const idLabel = raw && typeof raw === 'object' && !Array.isArray(raw) ? truncateForWarn(raw.id, 32) : '';
    const nameLabel = raw && typeof raw === 'object' && !Array.isArray(raw) ? truncateForWarn(raw.name, 40) : '';
    const dedupeKey = `${index}|${idLabel}|${nameLabel}|${reason}`;
    if (warnedInvalidEntries.has(dedupeKey)) return;
    if (warnedInvalidEntries.size >= 200) warnedInvalidEntries.clear();
    warnedInvalidEntries.add(dedupeKey);
    const metaParts = [`index=${index}`];
    if (idLabel) metaParts.push(`id=${idLabel}`);
    if (nameLabel) metaParts.push(`name=${nameLabel}`);
    metaParts.push(`reason=${reason}`);
    console.warn(`[agy-powertools] Skipped invalid AI provider entry (${metaParts.join(', ')})`);
  }

  function readAll() {
    if (!existsSync(filePath)) return [];
    try {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
      const rawList = Array.isArray(parsed)
        ? parsed
        : (Array.isArray(parsed?.providers) ? parsed.providers : []);
      const seen = new Set();
      const providers = [];
      for (let i = 0; i < rawList.length; i++) {
        const item = rawList[i];
        const { provider: clean, reason } = sanitizeStoredProviderWithReason(item);
        if (!clean) {
          warnSkippedEntry(i, item, reason);
          continue;
        }
        if (seen.has(clean.id)) continue;
        seen.add(clean.id);
        providers.push(clean);
        if (providers.length >= MAX_PROVIDERS) break;
      }
      return providers;
    } catch {
      return [];
    }
  }

  function writeAll(providers) {
    const cleanList = providers.map(toStoredRecord);
    atomicWriteJson(filePath, { version: 1, providers: cleanList }, { mode: 0o600, dirMode: 0o700 });
  }

  function list() {
    return readAll().map(toStoredRecord);
  }

  function get(id) {
    const cleanId = typeof id === 'string' ? id.trim() : '';
    if (!cleanId) return null;
    const found = readAll().find(p => p.id === cleanId);
    return found ? toStoredRecord(found) : null;
  }

  function upsert(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return { ok: false, code: 'invalid-input', error: 'Provider payload must be an object' };
    }

    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > MAX_NAME_LENGTH || CONTROL_RE.test(name)) {
      return { ok: false, code: 'invalid-name', error: 'Provider name must be 1 to 80 printable characters' };
    }

    const rawProtocol = (input.protocol !== undefined && input.protocol !== null && input.protocol !== '')
      ? input.protocol
      : input.provider;
    const protocol = typeof rawProtocol === 'string' ? rawProtocol.trim().toLowerCase() : '';
    if (!AI_PROTOCOLS.includes(protocol)) {
      return { ok: false, code: 'invalid-protocol', error: `Unsupported AI protocol: ${String(rawProtocol || '')}` };
    }

    const rawId = typeof input.id === 'string' ? input.id.trim() : '';
    if (rawId && !PROVIDER_ID_RE.test(rawId)) {
      return { ok: false, code: 'invalid-id', error: 'Provider ID contains invalid characters' };
    }

    const providers = readAll();
    const existingIdx = rawId ? providers.findIndex(p => p.id === rawId) : -1;
    const existing = existingIdx >= 0 ? providers[existingIdx] : null;

    if (!existing && providers.length >= MAX_PROVIDERS) {
      return { ok: false, code: 'max-providers', error: `Maximum of ${MAX_PROVIDERS} providers reached` };
    }

    const webSearch = input.enableProviderWebSearch;
    if (webSearch !== undefined && typeof webSearch !== 'boolean') {
      return { ok: false, code: 'invalid-provider-web-search', error: 'Provider web search must be a boolean' };
    }

    const autoSyncModels = input.autoSyncModels;
    if (autoSyncModels !== undefined && typeof autoSyncModels !== 'boolean') {
      return { ok: false, code: 'invalid-auto-sync-models', error: 'Provider model auto-sync must be a boolean' };
    }
    const nextAutoSyncModels = autoSyncModels === undefined ? existing?.autoSyncModels === true : autoSyncModels;

    let apiKey;
    if (input.apiKey === undefined) {
      apiKey = existing ? existing.apiKey : '';
    } else if (input.apiKey === null) {
      apiKey = '';
    } else if (typeof input.apiKey === 'string') {
      apiKey = input.apiKey.trim();
    } else {
      return { ok: false, code: 'invalid-api-key', error: 'API key must be a string' };
    }

    if (apiKey.length > MAX_API_KEY_LENGTH || CONTROL_RE.test(apiKey)) {
      return { ok: false, code: 'invalid-api-key', error: `API key is invalid or exceeds ${MAX_API_KEY_LENGTH} characters` };
    }

    let headers;
    if (input.headers === undefined) {
      headers = existing ? { ...(existing.headers || {}) } : {};
    } else {
      const normalizedHeaders = normalizeAiHeaders(input.headers);
      if (!normalizedHeaders.ok) {
        return { ok: false, code: normalizedHeaders.code, error: normalizedHeaders.error };
      }
      headers = normalizedHeaders.headers;
    }

    const rawBaseUrl = input.baseUrl === undefined
      ? (existing ? existing.baseUrl : DEFAULT_BASE_URLS[protocol])
      : input.baseUrl;
    const endpoint = validateAiEndpoint({
      protocol,
      baseUrl: rawBaseUrl,
      apiKey,
      requireKeyForRemote: false
    });
    if (!endpoint.ok) {
      return { ok: false, code: endpoint.code, error: endpoint.error };
    }

    let models;
    if (input.models === undefined && existing) {
      models = [...existing.models];
    } else {
      const normalizedModels = normalizeModelsList(input.models);
      if (!normalizedModels.ok) {
        return { ok: false, code: normalizedModels.code, error: normalizedModels.error };
      }
      models = normalizedModels.models;
    }

    const now = Date.now();
    let id = rawId;
    if (!id) {
      const existingIds = new Set(providers.map(p => p.id));
      do {
        id = `prov_${randomBytes(6).toString('hex')}`;
      } while (existingIds.has(id));
    }

    const sameEndpoint = existing?.protocol === protocol && existing.baseUrl === endpoint.baseUrl && existing.apiKey === apiKey && sameHeaders(existing?.headers, headers);
    const suppliedMeta = Object.hasOwn(input, 'modelMeta') ? input.modelMeta : undefined;
    const rawMeta = suppliedMeta === undefined && sameEndpoint ? existing.modelMeta : suppliedMeta;
    const record = {
      id,
      name,
      protocol,
      baseUrl: endpoint.baseUrl,
      apiKey,
      enableProviderWebSearch: webSearch ?? existing?.enableProviderWebSearch ?? true,
      ...(Object.keys(headers).length ? { headers } : {}),
      models,
      ...optionalModelMeta(rawMeta, models),
      ...optionalAutoSyncModels(nextAutoSyncModels),
      ...optionalContextWindows(Object.hasOwn(input, 'contextWindows') ? input.contextWindows : existing?.contextWindows, models),
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now
    };

    if (existingIdx >= 0) {
      providers[existingIdx] = record;
    } else {
      providers.push(record);
    }

    writeAll(providers);
    return {
      ok: true,
      provider: toStoredRecord(record),
      providers: providers.map(toStoredRecord)
    };
  }

  function applyWebSearchPreferences(preferences) {
    const providers = readAll();
    const applied = [];
    let changed = false;
    for (const provider of providers) {
      if (!Object.hasOwn(preferences, provider.id)) continue;
      const value = preferences[provider.id];
      if (typeof value !== 'boolean') continue;
      applied.push([provider.id, value]);
      if (provider.enableProviderWebSearch !== value) {
        provider.enableProviderWebSearch = value;
        provider.updatedAt = Date.now();
        changed = true;
      }
    }
    if (changed) writeAll(providers);
    return Object.fromEntries(applied);
  }

  function remove(id) {
    const cleanId = typeof id === 'string' ? id.trim() : '';
    const providers = readAll();
    const next = cleanId ? providers.filter(p => p.id !== cleanId) : providers;
    const removed = next.length !== providers.length;
    if (removed) {
      writeAll(next);
    }
    return {
      ok: true,
      removed,
      providers: next.map(toStoredRecord)
    };
  }

  function resolveModel(ref) {
    const { providerId, model } = parseModelRef(ref);
    if (!model) {
      return { ok: false, code: 'model-required', error: 'Model name is required' };
    }
    if (!providerId) {
      return { ok: false, code: 'provider-required', error: 'Model reference must include a provider ID' };
    }
    const found = get(providerId);
    if (!found) {
      return { ok: false, code: 'provider-not-found', error: `AI provider not found: ${providerId}` };
    }
    const modelMeta = resolveProviderModelMeta(found, model);
    return {
      ok: true,
      provider: found,
      protocol: found.protocol,
      baseUrl: found.baseUrl,
      apiKey: found.apiKey,
      headers: { ...(found.headers || {}) },
      model,
      ...(modelMeta ? { modelMeta } : {})
    };
  }

  async function resolveModelAsync(ref) {
    return resolveModel(ref);
  }

  return {
    list,
    get,
    upsert,
    applyWebSearchPreferences,
    remove,
    resolveModel,
    resolveModelAsync
  };
}
