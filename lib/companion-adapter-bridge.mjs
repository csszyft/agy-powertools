import { spawn } from 'node:child_process';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import {
  COMPANION_ADAPTER_EFFORTS,
  COMPANION_ADAPTER_PERMISSIONS,
  isValidCompanionAdapterId
} from './companion-mods.mjs';
import {
  consumePendingSteeringMessages,
  createWorkerQuestion,
  DEFAULT_ASK_PARENT_WAIT_MS,
  MAX_ASK_PARENT_WAIT_MS,
  resolveAbandonedQuestions,
  STEER_WAIT_POLL_MS,
  waitForQuestionAnswer
} from './external-steering.mjs';
import { estimateModelContextWindow } from './model-context.mjs';
import { resolveChildProxyEnv } from './proxy.mjs';
import { manageWorkerTermination } from './worker-process.mjs';

export const COMPANION_PROTOCOL_VERSION = 1;
export const COMPANION_PROBE_CACHE_TTL_MS = 60_000;
export const COMPANION_PROBE_TIMEOUT_MS = 10_000;
export const COMPANION_CLEANUP_TIMEOUT_MS = 6_000;
export const COMPANION_MAX_CLEANUP_SESSIONS = 64;
export const COMPANION_DEFAULT_IDLE_TIMEOUT_MS = 300_000;
export const COMPANION_MAX_NDJSON_LINE = 4 * 1024 * 1024;
export const COMPANION_MAX_PROBE_STDOUT = 512 * 1024;
export const COMPANION_QUOTA_CACHE_TTL_MS = 60_000;
export const COMPANION_QUOTA_TIMEOUT_MS = 4_000;
export const COMPANION_MAX_QUOTA_STDOUT = 128 * 1024;
const COMPANION_MAX_QUOTA_PILLS = 4;
const COMPANION_QUOTA_TONES = new Set(['ok', 'warning', 'critical']);
export const COMPANION_MAX_MODELS = 128;
export const COMPANION_MAX_THINKING_CHARS = 24 * 1024;
export const COMPANION_MAX_DIAGNOSTIC = 4000;

const DELTA_EMIT_THROTTLE_MS = 250;
const THINKING_EMIT_THROTTLE_MS = 250;

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;
const FORBIDDEN_DOT_RE = /\s*[\u00b7\u2022\u2027\u30fb]\s*/g;
const STRIPPED_ENV_RE = /^(?:ANTIGRAVITY_|AGY_POWERTOOLS_|AGY_SWITCH_|AGY_UPDATE_|AGY_RELAUNCH_|ELECTRON_)/i;
const SESSION_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/;
const ALLOWED_PHASES = new Set(['starting', 'thinking', 'tool', 'answering', 'compacting', 'finishing', 'waiting_parent']);
const PERMISSION_RANK = Object.freeze({
  'read-only': 0,
  'workspace-write': 1,
  'workspace-exec': 2,
  'full-access': 3
});

const probeCache = new Map();
const quotaCache = new Map();

function makeAdapterError(code, message, extra = {}) {
  const err = new Error(message);
  err.code = code;
  Object.assign(err, extra);
  return err;
}

function createAbortError(reason) {
  if (reason instanceof Error && reason.code === 'ABORT_ERR') return reason;
  const message = reason instanceof Error ? reason.message : reason;
  return makeAdapterError('ABORT_ERR', typeof message === 'string' && message ? message : 'Operation aborted', { name: 'AbortError' });
}

function createTimeoutError(message) {
  return makeAdapterError('TIMEOUT', message, { name: 'TimeoutError' });
}

function sanitizeLabel(raw, maxLen = 160) {
  if (typeof raw !== 'string') return '';
  const clean = raw
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/gu, ' ')
    .replace(FORBIDDEN_DOT_RE, ' - ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > maxLen ? clean.slice(0, maxLen).trimEnd() : clean;
}

export function isValidCompanionModel(model) {
  if (typeof model !== 'string') return false;
  const trimmed = model.trim();
  return Boolean(trimmed)
    && trimmed.length <= 160
    && !trimmed.startsWith('-')
    && !CONTROL_CHARS_RE.test(model);
}

export function isValidCompanionEffort(effort) {
  return typeof effort === 'string' && COMPANION_ADAPTER_EFFORTS.includes(effort.trim());
}

export function isValidCompanionSessionId(sessionId) {
  return typeof sessionId === 'string'
    && SESSION_ID_RE.test(sessionId)
    && !CONTROL_CHARS_RE.test(sessionId);
}

export function buildCompanionAdapterEnv(baseEnv = process.env) {
  const env = {};
  for (const [key, value] of Object.entries(baseEnv || {})) {
    if (value === undefined || value === null) continue;
    const upper = key.toUpperCase();
    if (upper === 'NODE_OPTIONS' || upper === 'NO_COLOR' || STRIPPED_ENV_RE.test(key)) continue;
    env[key] = String(value);
  }
  env.ELECTRON_RUN_AS_NODE = '1';
  env.NO_COLOR = '1';
  return env;
}

export function clampCompanionPermission(requested, ceiling = 'read-only', allowedPermissions = null) {
  const safeCeiling = Object.hasOwn(PERMISSION_RANK, ceiling) ? ceiling : 'read-only';
  const safeRequested = Object.hasOwn(PERMISSION_RANK, requested) ? requested : 'read-only';
  const targetRank = Math.min(PERMISSION_RANK[safeRequested], PERMISSION_RANK[safeCeiling]);
  const ceilingClamped = COMPANION_ADAPTER_PERMISSIONS.find(p => PERMISSION_RANK[p] === targetRank) || 'read-only';

  if (!Array.isArray(allowedPermissions) || allowedPermissions.length === 0) {
    return ceilingClamped;
  }

  const validAllowed = allowedPermissions
    .filter(p => Object.hasOwn(PERMISSION_RANK, p))
    .sort((a, b) => PERMISSION_RANK[b] - PERMISSION_RANK[a]);
  const chosen = validAllowed.find(p => PERMISSION_RANK[p] <= targetRank);
  if (!chosen) {
    throw makeAdapterError(
      'unsupported-permission',
      `Companion adapter requires higher permissions than the configured ceiling (${safeCeiling}).`
    );
  }
  return chosen;
}

export function clearCompanionAdapterCaches() {
  probeCache.clear();
  quotaCache.clear();
}

const COMPANION_SAFE_TOOL_ARG_KEYS = Object.freeze([
  'command', 'pattern', 'query', 'url', 'description', 'toolSummary', 'path'
]);

function sanitizeCompanionToolArgs(rawArgs, relPath = '') {
  const out = {};
  if (rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)) {
    for (const key of COMPANION_SAFE_TOOL_ARG_KEYS) {
      if (!Object.hasOwn(rawArgs, key)) continue;
      const val = rawArgs[key];
      if (typeof val === 'string' && val) {
        out[key] = val.slice(0, 4096);
      } else if (typeof val === 'number' && Number.isFinite(val)) {
        out[key] = val;
      } else if (typeof val === 'boolean') {
        out[key] = val;
      }
    }
  }
  if (relPath && !out.path) out.path = relPath;
  return Object.keys(out).length > 0 ? out : null;
}

function normalizeProbedModels(rawModels, fallbackEfforts = []) {
  if (!Array.isArray(rawModels)) return [];
  const out = [];
  const seen = new Set();
  for (const item of rawModels) {
    if (out.length >= COMPANION_MAX_MODELS) break;
    let slug = '';
    let displayName = '';
    let description = '';
    let contextWindow = null;
    let supportedEfforts = [];
    let defaultEffort = '';

    if (typeof item === 'string') {
      slug = item.trim();
    } else if (item && typeof item === 'object' && !Array.isArray(item)) {
      slug = typeof item.model === 'string'
        ? item.model.trim()
        : (typeof item.id === 'string' ? item.id.trim() : '');
      displayName = sanitizeLabel(item.displayName || item.name || '', 80);
      description = sanitizeLabel(item.description || '', 240);
      const cw = Number(item.contextWindow);
      if (Number.isFinite(cw) && cw >= 1024 && cw <= 100_000_000) {
        contextWindow = Math.floor(cw);
      }
      if (Array.isArray(item.supportedEfforts)) {
        supportedEfforts = [...new Set(
          item.supportedEfforts
            .map(e => (typeof e === 'string' ? e.trim() : (typeof e?.reasoningEffort === 'string' ? e.reasoningEffort.trim() : '')))
            .filter(e => COMPANION_ADAPTER_EFFORTS.includes(e))
        )];
      }
      const rawDefEffort = typeof item.defaultEffort === 'string'
        ? item.defaultEffort.trim()
        : (typeof item.defaultReasoningEffort === 'string' ? item.defaultReasoningEffort.trim() : '');
      if (COMPANION_ADAPTER_EFFORTS.includes(rawDefEffort)) {
        defaultEffort = rawDefEffort;
      }
    }

    if (!isValidCompanionModel(slug) || slug === 'default' || seen.has(slug)) continue;
    seen.add(slug);
    const efforts = supportedEfforts.length > 0 ? supportedEfforts : fallbackEfforts;
    out.push({
      model: slug,
      ...(displayName && displayName !== slug ? { displayName } : {}),
      ...(description ? { description } : {}),
      ...(contextWindow ? { contextWindow } : {}),
      ...(efforts.length > 0 ? { supportedReasoningLevels: efforts.map(e => ({ reasoningEffort: e, description: '' })) } : {}),
      ...(defaultEffort ? { defaultReasoningEffort: defaultEffort } : {})
    });
  }
  return out;
}

function makeProbeFallback(adapter, error = '') {
  return {
    available: false,
    probed: true,
    version: '',
    defaultModel: adapter?.defaultModel || '',
    defaultEffort: '',
    models: [],
    ...(error ? { error: sanitizeLabel(error, 300) } : {})
  };
}

function parseProbePayload(stdoutText) {
  const trimmed = String(stdoutText || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch {}
  const lines = trimmed.split(/\r?\n/).reverse();
  for (const line of lines) {
    const clean = line.trim();
    if (!clean || !clean.startsWith('{')) continue;
    try {
      const parsed = JSON.parse(clean);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {}
  }
  return null;
}

export async function probeCompanionAdapter(adapter, {
  env = process.env,
  timeoutMs = COMPANION_PROBE_TIMEOUT_MS,
  force = false,
  spawnFn = spawn,
  now = () => Date.now(),
  platform = process.platform
} = {}) {
  if (!adapter || !isValidCompanionAdapterId(adapter.id) || typeof adapter.entryPath !== 'string' || !adapter.entryPath) {
    return makeProbeFallback(adapter, 'Invalid companion adapter descriptor');
  }
  const cacheKey = `${adapter.modId || ''}\0${adapter.id}\0${adapter.entryPath}`;
  if (!force) {
    const hit = probeCache.get(cacheKey);
    if (hit && now() < hit.expiresAt) {
      const cached = await hit.promise;
      return {
        ...cached,
        models: Array.isArray(cached.models) ? cached.models.map(m => ({ ...m })) : []
      };
    }
  }

  const runProbe = async () => {
    const childEnv = buildCompanionAdapterEnv(env);
    const probeTimeout = Math.min(15_000, Math.max(500, Number(timeoutMs) || COMPANION_PROBE_TIMEOUT_MS));
    let child;
    try {
      child = spawnFn(process.execPath, [adapter.entryPath, 'probe'], {
        cwd: dirname(adapter.entryPath),
        env: childEnv,
        shell: false,
        windowsHide: true,
        detached: platform !== 'win32',
        stdio: ['pipe', 'pipe', 'pipe']
      });
    } catch (err) {
      return makeProbeFallback(adapter, `Failed to start adapter: ${err?.message || err}`);
    }

    return await new Promise(resolveProbe => {
      let stdout = '';
      let stderr = '';
      let finished = false;
      let timedOut = false;
      let spawnErr = null;
      let stdoutTooLarge = false;

      const finish = code => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        termination.dispose();
        if (spawnErr) {
          resolveProbe(makeProbeFallback(adapter, `Adapter spawn error: ${spawnErr.message || spawnErr}`));
          return;
        }
        if (timedOut) {
          resolveProbe(makeProbeFallback(adapter, `Adapter probe timed out after ${probeTimeout}ms`));
          return;
        }
        if (stdoutTooLarge) {
          resolveProbe(makeProbeFallback(adapter, 'Adapter probe output exceeded size limit'));
          return;
        }
        const payload = parseProbePayload(stdout);
        if (!payload) {
          resolveProbe(makeProbeFallback(adapter, stderr.trim() || `Adapter probe exited with code ${code} without valid JSON`));
          return;
        }
        const available = payload.available === true && code === 0;
        const version = sanitizeLabel(typeof payload.version === 'string' ? payload.version : '', 48);
        const rawDefaultModel = typeof payload.defaultModel === 'string' ? payload.defaultModel.trim() : '';
        const defaultModel = isValidCompanionModel(rawDefaultModel) && rawDefaultModel !== 'default'
          ? rawDefaultModel
          : (adapter.defaultModel || '');
        const rawDefaultEffort = typeof payload.defaultEffort === 'string' ? payload.defaultEffort.trim() : '';
        const defaultEffort = COMPANION_ADAPTER_EFFORTS.includes(rawDefaultEffort) ? rawDefaultEffort : '';
        const fallbackEfforts = Array.isArray(adapter.capabilities?.efforts) ? adapter.capabilities.efforts : [];
        const models = normalizeProbedModels(payload.models, fallbackEfforts);
        const errorText = !available
          ? sanitizeLabel(typeof payload.error === 'string' ? payload.error : (stderr.trim() || ''), 300)
          : '';
        resolveProbe({
          available,
          probed: true,
          version,
          defaultModel,
          defaultEffort,
          models,
          ...(errorText ? { error: errorText } : {})
        });
      };

      const termination = manageWorkerTermination(child, finish);
      const timer = setTimeout(() => {
        timedOut = true;
        termination.terminate();
      }, probeTimeout);
      if (typeof timer.unref === 'function') timer.unref();

      child.once('error', err => {
        spawnErr = err;
        finish(-1);
      });
      child.once('close', finish);
      child.stdout?.setEncoding('utf8').on('data', chunk => {
        if (stdoutTooLarge) return;
        stdout += chunk;
        if (Buffer.byteLength(stdout, 'utf8') > COMPANION_MAX_PROBE_STDOUT) {
          stdoutTooLarge = true;
          termination.terminate();
        }
      });
      child.stderr?.setEncoding('utf8').on('data', chunk => {
        stderr = (stderr + chunk).slice(-COMPANION_MAX_DIAGNOSTIC);
      });
      child.stdin?.once('error', () => {});
      try {
        child.stdin?.end(JSON.stringify({
          protocolVersion: COMPANION_PROTOCOL_VERSION,
          action: 'probe',
          adapterId: adapter.id,
          modId: adapter.modId || ''
        }) + '\n', 'utf8');
      } catch {}
    });
  };

  const entry = {
    expiresAt: now() + COMPANION_PROBE_CACHE_TTL_MS,
    promise: runProbe()
  };
  probeCache.set(cacheKey, entry);
  const result = await entry.promise;
  return {
    ...result,
    models: Array.isArray(result.models) ? result.models.map(m => ({ ...m })) : []
  };
}

function quotaText(raw, maxLen) {
  return typeof raw === 'string' && !CONTROL_CHARS_RE.test(raw) ? raw.trim().slice(0, maxLen) : '';
}

function quotaNumber(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function normalizeQuotaPill(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = quotaText(raw.id, 48);
  const rawFraction = raw.remainingFraction;
  const remainingFraction = (rawFraction === null || rawFraction === undefined || rawFraction === '' || typeof rawFraction === 'boolean')
    ? Number.NaN
    : Number(rawFraction);
  if (!id || !Number.isFinite(remainingFraction)) return null;
  const resetsAt = typeof raw.resetsAt === 'string' ? Date.parse(raw.resetsAt) : Number(quotaNumber(raw.resetsAt)) * 1000;
  const tone = quotaText(raw.tone, 16);
  return {
    id,
    window: quotaText(raw.window, 16),
    label: quotaText(raw.label, 24),
    labelEn: quotaText(raw.labelEn, 24),
    remainingFraction: Math.min(1, Math.max(0, remainingFraction)),
    usedCredits: quotaNumber(raw.usedCredits),
    totalCredits: quotaNumber(raw.totalCredits),
    resetsAt: Number.isFinite(resetsAt) && resetsAt > 0 ? Math.floor(resetsAt / 1000) : null,
    detail: quotaText(raw.detail, 240),
    tone: COMPANION_QUOTA_TONES.has(tone) ? tone : ''
  };
}

function parseQuotaPayload(stdoutText) {
  const payload = parseProbePayload(stdoutText);
  if (!payload || payload.available !== true) return null;
  const pills = Array.isArray(payload.pills)
    ? payload.pills.map(normalizeQuotaPill).filter(Boolean).slice(0, COMPANION_MAX_QUOTA_PILLS)
    : [];
  if (!pills.length) return null;
  return { label: quotaText(payload.label, 40), pills };
}

export async function readCompanionAdapterQuota(adapter, {
  force = false,
  timeoutMs = COMPANION_QUOTA_TIMEOUT_MS,
  env = process.env,
  spawnFn = spawn,
  now = Date.now
} = {}) {
  if (adapter?.capabilities?.quota !== true || !isValidCompanionAdapterId(adapter.id)
    || typeof adapter.entryPath !== 'string' || !adapter.entryPath) {
    return null;
  }
  const cacheKey = `${adapter.entryPath}\0${adapter.id}`;
  if (!force) {
    const hit = quotaCache.get(cacheKey);
    if (hit && now() < hit.expiresAt) return hit.promise;
  }
  const entry = {
    expiresAt: now() + COMPANION_QUOTA_CACHE_TTL_MS,
    promise: new Promise(resolveQuota => {
      const quotaTimeout = Math.min(15_000, Math.max(50, Number(timeoutMs) || COMPANION_QUOTA_TIMEOUT_MS));
      let child;
      try {
        child = spawnFn(process.execPath, [adapter.entryPath, 'quota'], {
          cwd: dirname(adapter.entryPath),
          env: buildCompanionAdapterEnv(env),
          shell: false,
          windowsHide: true,
          detached: process.platform !== 'win32',
          stdio: ['pipe', 'pipe', 'pipe']
        });
      } catch {
        return resolveQuota(null);
      }
      let stdout = '';
      let failed = false;
      let finished = false;
      const finish = code => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        termination.dispose();
        resolveQuota(failed || code !== 0 ? null : parseQuotaPayload(stdout));
      };
      const termination = manageWorkerTermination(child, finish);
      const timer = setTimeout(() => {
        failed = true;
        termination.terminate();
      }, quotaTimeout);
      child.once('error', () => {
        failed = true;
        finish(-1);
      });
      child.once('close', finish);
      child.stderr?.on?.('data', () => {});
      child.stdout?.setEncoding('utf8').on('data', chunk => {
        if (failed) return;
        stdout += chunk;
        if (Buffer.byteLength(stdout, 'utf8') > COMPANION_MAX_QUOTA_STDOUT) {
          failed = true;
          termination.terminate();
        }
      });
      child.stdin?.once('error', () => {});
      try {
        child.stdin?.end(`${JSON.stringify({
          protocolVersion: COMPANION_PROTOCOL_VERSION,
          action: 'quota',
          adapterId: adapter.id,
          modId: adapter.modId || ''
        })}\n`, 'utf8');
      } catch {
        failed = true;
        termination.terminate();
      }
    }).catch(() => null)
  };
  quotaCache.set(cacheKey, entry);
  return entry.promise;
}

export async function readTrustedCompanionQuotas(adapters, opts = {}) {
  const trusted = (Array.isArray(adapters) ? adapters : [])
    .filter(adapter => adapter?.trusted === true && adapter.capabilities?.quota === true);
  const results = await Promise.allSettled(trusted.map(adapter => readCompanionAdapterQuota(adapter, opts)));
  return results.flatMap((result, index) => {
    const quota = result.status === 'fulfilled' ? result.value : null;
    if (!quota) return [];
    const { id: adapterId, modId } = trusted[index];
    return [{ adapterId, modId: modId || '', ...quota, fetchedAt: Date.now() }];
  });
}

function normalizeUsageFields(raw) {
  const inputTokens = Math.max(0, Math.floor(Number(raw?.inputTokens ?? raw?.input_tokens ?? 0) || 0));
  const outputTokens = Math.max(0, Math.floor(Number(raw?.outputTokens ?? raw?.output_tokens ?? 0) || 0));
  const cachedInputTokens = Math.max(0, Math.floor(Number(raw?.cachedInputTokens ?? raw?.cached_input_tokens ?? 0) || 0));
  const explicitTotal = Math.max(0, Math.floor(Number(raw?.totalTokens ?? raw?.total_tokens ?? 0) || 0));
  const totalTokens = Math.max(explicitTotal, inputTokens + outputTokens);
  return { inputTokens, outputTokens, cachedInputTokens, totalTokens };
}

function hasNonZeroUsage(usage) {
  return Boolean(
    usage && (usage.inputTokens > 0 || usage.outputTokens > 0 || usage.cachedInputTokens > 0 || usage.totalTokens > 0)
  );
}

function extractContextUsage(event) {
  for (const candidate of [event?.lastUsage, event?.contextUsage]) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) continue;
    const normalized = normalizeUsageFields(candidate);
    if (hasNonZeroUsage(normalized)) return normalized;
  }
  return null;
}

function normalizeRelativeWorkspacePath(cwd, rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.trim() || CONTROL_CHARS_RE.test(rawPath)) return '';
  const abs = resolve(cwd, rawPath.trim());
  const rel = relative(cwd, abs).replaceAll('\\', '/');
  if (!rel || rel === '.' || rel.startsWith('..') || isAbsolute(rel)) return '';
  return rel;
}

export async function runCompanionAdapterExec({
  adapter,
  prompt,
  systemPrompt = '',
  images = [],
  cwd = process.cwd(),
  permission = 'read-only',
  permissionCeiling = 'read-only',
  model = '',
  reasoningEffort = '',
  sessionId = '',
  ephemeral = false,
  timeoutMs = 1_800_000,
  idleTimeoutMs = COMPANION_DEFAULT_IDLE_TIMEOUT_MS,
  env = process.env,
  proxySettings,
  readSystemProxies,
  now = () => Date.now(),
  signal,
  onProgress,
  onQuestion,
  commsDataDir = '',
  workerSessionId = '',
  workerRunId = '',
  priorCompactionCount = 0,
  steeringPollMs = STEER_WAIT_POLL_MS,
  spawnFn = spawn,
  platform = process.platform,
  maxLineBytes = COMPANION_MAX_NDJSON_LINE
} = {}) {
  if (!adapter || !isValidCompanionAdapterId(adapter.id) || typeof adapter.entryPath !== 'string' || !adapter.entryPath) {
    throw makeAdapterError('invalid-adapter', 'Invalid companion subagent adapter descriptor');
  }
  if (typeof prompt !== 'string' || !prompt.trim()) {
    throw makeAdapterError('prompt-required', 'Prompt must be a non-empty string');
  }
  const cleanModel = typeof model === 'string' ? model.trim() : '';
  if (cleanModel && !isValidCompanionModel(cleanModel)) {
    throw makeAdapterError('invalid-model', `Invalid companion model: ${cleanModel}`);
  }
  const cleanEffort = typeof reasoningEffort === 'string' ? reasoningEffort.trim() : '';
  if (cleanEffort && !isValidCompanionEffort(cleanEffort)) {
    throw makeAdapterError('invalid-reasoning-effort', `Invalid reasoning effort: ${cleanEffort}`);
  }
  const cleanSessionId = typeof sessionId === 'string' ? sessionId.trim() : '';
  if (cleanSessionId && !isValidCompanionSessionId(cleanSessionId)) {
    throw makeAdapterError('invalid-session-id', 'Invalid companion adapter sessionId');
  }
  if (signal?.aborted) {
    throw createAbortError(signal.reason);
  }
  const cleanImages = [];
  if (images !== undefined && images !== null) {
    if (!Array.isArray(images)) {
      throw makeAdapterError('invalid-image', 'images must be an array of local file paths');
    }
    for (const item of images) {
      if (typeof item !== 'string' || !item.trim() || CONTROL_CHARS_RE.test(item)) {
        throw makeAdapterError('invalid-image', 'Each image entry must be a valid local file path');
      }
      cleanImages.push(item.trim());
    }
  }
  if (cleanImages.length > 0 && adapter.capabilities?.images !== true) {
    throw makeAdapterError(
      'unsupported-images',
      `Companion adapter "${adapter.displayName}" does not support image attachments.`
    );
  }

  const effectivePermission = clampCompanionPermission(
    permission,
    permissionCeiling,
    adapter.capabilities?.permissions
  );
  const effectiveTimeoutMs = Math.min(3_600_000, Math.max(50, Math.floor(Number(timeoutMs) || 1_800_000)));
  const effectiveIdleTimeoutMs = Math.min(3_600_000, Math.max(50, Math.floor(Number(idleTimeoutMs) || COMPANION_DEFAULT_IDLE_TIMEOUT_MS)));
  const lineCap = Math.max(4096, Math.floor(Number(maxLineBytes) || COMPANION_MAX_NDJSON_LINE));
  const childEnv = buildCompanionAdapterEnv(proxySettings?.proxyExternalSubagents === false
    ? await resolveChildProxyEnv(env, { proxySettings, readSystemProxies })
    : env);
  if (signal?.aborted) throw createAbortError(signal.reason);
  const startedAt = now();

  const child = spawnFn(process.execPath, [adapter.entryPath, 'run'], {
    cwd,
    env: childEnv,
    shell: false,
    windowsHide: true,
    detached: platform !== 'win32',
    stdio: ['pipe', 'pipe', 'pipe']
  });

  const steeringEnabled = Boolean(
    adapter.capabilities?.steering === true
    && typeof commsDataDir === 'string' && commsDataDir
    && typeof workerSessionId === 'string' && workerSessionId
    && typeof workerRunId === 'string' && workerRunId
  );
  const effectiveSteeringPollMs = Math.min(2000, Math.max(20, Math.floor(Number(steeringPollMs) || STEER_WAIT_POLL_MS)));

  const payload = {
    protocolVersion: COMPANION_PROTOCOL_VERSION,
    action: 'run',
    adapterId: adapter.id,
    modId: adapter.modId || '',
    prompt,
    ...(typeof systemPrompt === 'string' && systemPrompt.trim() ? { systemPrompt: systemPrompt.trim() } : {}),
    ...(cleanImages.length > 0 ? { images: cleanImages } : {}),
    cwd,
    permission: effectivePermission,
    ...(cleanModel ? { model: cleanModel } : {}),
    ...(cleanEffort ? { reasoningEffort: cleanEffort } : {}),
    ...(!ephemeral && cleanSessionId ? { sessionId: cleanSessionId } : {}),
    ephemeral: Boolean(ephemeral),
    ...(steeringEnabled ? { steering: true } : {})
  };

  return await new Promise((resolveExec, rejectExec) => {
    let buffer = '';
    let stderr = '';
    let failure = null;
    let finished = false;
    let doneEvent = null;
    let errorEvent = null;
    let activeModel = cleanModel || adapter.defaultModel || adapter.displayName;
    let adapterSessionId = ephemeral ? '' : cleanSessionId;
    let resumeCommand = '';
    let text = '';
    let streamedChars = 0;
    let firstOutputAt = null;
    let nextDeltaEmitAt = startedAt;
    let nextThinkingEmitAt = startedAt;
    let usage = { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, totalTokens: 0 };
    let lastUsage = null;
    let runtimeContextWindow = null;
    let autoCompactTokens = null;
    let autoCompactDisabled = false;
    let compactionCount = Math.max(0, Math.floor(Number(priorCompactionCount) || 0));
    const steps = [];
    const tools = new Map();
    let steeringPollTimer = null;
    let waitingQuestion = false;

    const writeStdinLine = obj => {
      if (finished || failure || !child.stdin || child.stdin.destroyed || !child.stdin.writable) return false;
      try {
        child.stdin.write(JSON.stringify(obj) + '\n', 'utf8');
        return true;
      } catch {
        return false;
      }
    };

    const drainSteering = () => {
      if (!steeringEnabled || finished || failure || waitingQuestion) return;
      let consumed;
      try {
        consumed = consumePendingSteeringMessages({
          dataDir: commsDataDir,
          sessionId: workerSessionId,
          runId: workerRunId,
          now
        });
      } catch {
        return;
      }
      if (!consumed?.ok || !Array.isArray(consumed.messages) || consumed.messages.length === 0) return;
      let sent = 0;
      for (const msg of consumed.messages) {
        if (writeStdinLine({
          type: 'steer',
          id: msg.id,
          source: msg.sender || 'parent',
          message: msg.body,
          createdAt: msg.createdAt
        })) {
          sent += 1;
          appendStep({
            steering: {
              id: msg.id,
              sender: msg.sender || 'parent',
              body: msg.body,
              createdAt: msg.createdAt || now()
            }
          });
          resetIdleTimer();
        }
      }
      if (sent > 0) {
        onProgress?.(snapshot('thinking', 'steer'));
      }
    };

    const handleQuestionEvent = event => {
      if (!steeringEnabled || finished || failure) return;
      const reqId = typeof event.requestId === 'string' ? event.requestId.trim().slice(0, 64) : '';
      if (waitingQuestion) {
        writeStdinLine({
          type: 'question_reply',
          ...(reqId ? { requestId: reqId } : {}),
          ok: false,
          answered: false,
          status: 'error',
          code: 'question-already-pending',
          error: 'Another worker question is already pending'
        });
        return;
      }
      const rawQuestion = typeof event.question === 'string' ? event.question.trim() : '';
      const rawOptions = Array.isArray(event.options)
        ? event.options.filter(o => typeof o === 'string' && o.trim()).map(o => o.trim())
        : [];
      const requestedWaitMs = Number.isFinite(Number(event.waitMs)) && Number(event.waitMs) > 0
        ? Math.min(MAX_ASK_PARENT_WAIT_MS, Math.max(1000, Math.floor(Number(event.waitMs))))
        : DEFAULT_ASK_PARENT_WAIT_MS;
      const remainingMs = Math.max(0, (startedAt + effectiveTimeoutMs) - now() - 1000);
      const boundedWaitMs = Math.min(requestedWaitMs, remainingMs);
      if (boundedWaitMs <= 0) {
        writeStdinLine({
          type: 'question_reply',
          ...(reqId ? { requestId: reqId } : {}),
          ok: true,
          answered: false,
          status: 'timed_out',
          answer: ''
        });
        return;
      }
      const expiresAt = now() + boundedWaitMs;
      const created = createWorkerQuestion({
        dataDir: commsDataDir,
        sessionId: workerSessionId,
        runId: workerRunId,
        question: rawQuestion,
        options: rawOptions,
        expiresAt,
        now
      });
      if (!created.ok) {
        writeStdinLine({
          type: 'question_reply',
          ...(reqId ? { requestId: reqId } : {}),
          ok: false,
          answered: false,
          status: 'error',
          code: created.code || 'invalid-question',
          error: created.error || 'Could not create worker question'
        });
        return;
      }
      const q = created.question;
      waitingQuestion = true;
      clearTimeout(idleTimer);
      onProgress?.(snapshot('waiting_parent', 'question'));
      try {
        onQuestion?.({
          id: q.id,
          question: q.question,
          options: q.options,
          createdAt: q.createdAt
        });
      } catch {}
      void waitForQuestionAnswer({
        dataDir: commsDataDir,
        sessionId: workerSessionId,
        questionId: q.id,
        waitMs: Math.max(0, expiresAt - now()),
        signal,
        pollMs: effectiveSteeringPollMs,
        now
      }).then(res => {
        waitingQuestion = false;
        if (finished || failure) return;
        resetIdleTimer();
        writeStdinLine({
          type: 'question_reply',
          ...(reqId ? { requestId: reqId } : {}),
          questionId: q.id,
          ok: true,
          answered: Boolean(res?.answered),
          status: res?.status || 'timed_out',
          answer: typeof res?.answer === 'string' ? res.answer : ''
        });
        onProgress?.(snapshot('thinking', 'question_reply'));
        drainSteering();
      }).catch(() => {
        waitingQuestion = false;
        if (!finished && !failure) resetIdleTimer();
      });
    };
    const touched = new Map();
    let idleTimer = null;

    const snapshot = (phase, eventType) => {
      const maxTokens = runtimeContextWindow || estimateModelContextWindow(activeModel);
      const contextUsage = lastUsage || usage;
      const usedTokens = contextUsage.inputTokens > 0 ? contextUsage.inputTokens : contextUsage.totalTokens;
      const cachedTokens = usedTokens > 0 ? Math.min(usedTokens, contextUsage.cachedInputTokens) : 0;
      const durationMs = Math.max(0, now() - startedAt);
      const outputDuration = Math.max(0, now() - (firstOutputAt ?? startedAt));
      const speedDuration = outputDuration || durationMs;
      const speedTokens = Math.max(usage.outputTokens, Math.ceil(streamedChars / 4));
      const effectiveSid = ephemeral ? '' : adapterSessionId;
      return {
        phase,
        eventType,
        step: steps.length,
        steps: steps.map(step => ({
          ...step,
          ...(step.toolCalls ? { toolCalls: step.toolCalls.map(call => ({ ...call })) } : {}),
          ...(step.steering ? { steering: { ...step.steering } } : {})
        })),
        text,
        model: activeModel,
        sessionId: effectiveSid,
        adapterSessionId: effectiveSid,
        ...(ephemeral ? { ephemeral: true, resumable: false } : {}),
        resumeCommand: ephemeral ? '' : resumeCommand,
        usage: { ...usage },
        ...(lastUsage ? { lastUsage: { ...lastUsage } } : {}),
        durationMs,
        touchedFiles: [...touched.values()].map(item => ({ ...item })),
        contextWindow: {
          usedTokens,
          maxTokens,
          cachedTokens,
          usedPercent: maxTokens > 0 ? Math.min(100, Math.round(usedTokens / maxTokens * 1000) / 10) : 0,
          maxSource: runtimeContextWindow ? 'runtime' : 'estimate',
          usageSource: usedTokens > 0 ? 'reported' : 'estimate',
          ...(autoCompactTokens !== null && autoCompactTokens < maxTokens ? { autoCompactTokens } : {}),
          ...(autoCompactDisabled ? { autoCompactDisabled: true } : {}),
          ...(compactionCount > 0 ? { compactionCount } : {})
        },
        speedTps: speedDuration > 0 && speedTokens > 0 ? Math.round(speedTokens * 10_000 / speedDuration) / 10 : null
      };
    };

    const appendStep = step => {
      steps.push({ index: steps.length + 1, startedAt: now(), ...step });
    };

    const readEvent = line => {
      const cleanLine = line.trim();
      if (!cleanLine) return;
      let event;
      try {
        event = JSON.parse(cleanLine);
      } catch {
        return; // Ignore non-JSON diagnostic lines on stdout.
      }
      if (!event || typeof event !== 'object' || Array.isArray(event)) return;
      const type = typeof event.type === 'string' ? event.type.trim() : '';
      if (!type) return;

      if (!ephemeral && isValidCompanionSessionId(event.sessionId)) {
        adapterSessionId = event.sessionId;
      }
      if (isValidCompanionModel(event.model) && event.model !== 'default') {
        activeModel = event.model.trim();
      }
      const cwCandidate = Number(event.contextWindow);
      if (Number.isFinite(cwCandidate) && cwCandidate >= 1024 && cwCandidate <= 100_000_000) {
        runtimeContextWindow = Math.floor(cwCandidate);
      }
      const acCandidate = Number(event.autoCompactTokens ?? event.compactThresholdTokens);
      if (Number.isFinite(acCandidate) && acCandidate >= 1024 && acCandidate <= 100_000_000) {
        autoCompactTokens = Math.floor(acCandidate);
      }
      if (event.autoCompactDisabled === true) {
        autoCompactDisabled = true;
      }

      let phase = 'thinking';
      if (type === 'init') {
        phase = 'starting';
      } else if (type === 'compact') {
        compactionCount += 1;
        phase = 'compacting';
      } else if (type === 'phase') {
        const requestedPhase = typeof event.phase === 'string' ? event.phase.trim() : '';
        phase = ALLOWED_PHASES.has(requestedPhase) ? requestedPhase : 'thinking';
      } else if (type === 'delta') {
        const chunk = typeof event.text === 'string' ? event.text : '';
        if (!chunk) return;
        firstOutputAt ??= now();
        text += chunk;
        streamedChars += chunk.length;
        phase = 'answering';
        const ts = now();
        if (ts < nextDeltaEmitAt) return;
        nextDeltaEmitAt = ts + DELTA_EMIT_THROTTLE_MS;
      } else if (type === 'thinking') {
        phase = 'thinking';
        const thought = typeof event.text === 'string' ? event.text : '';
        if (thought) {
          const ts = now();
          firstOutputAt ??= ts;
          streamedChars += thought.length;
          const prev = steps[steps.length - 1];
          const isPureThinking = prev
            && typeof prev.thinking === 'string'
            && !prev.text
            && (!Array.isArray(prev.toolCalls) || prev.toolCalls.length === 0);
          if (isPureThinking) {
            if (prev.thinking.length < COMPANION_MAX_THINKING_CHARS) {
              prev.thinking = (prev.thinking + thought).slice(0, COMPANION_MAX_THINKING_CHARS);
            }
            prev.thinkingDurationMs = Math.max(0, ts - prev.startedAt);
            if (ts < nextThinkingEmitAt) return;
            nextThinkingEmitAt = ts + THINKING_EMIT_THROTTLE_MS;
          } else {
            appendStep({
              thinking: thought.slice(0, COMPANION_MAX_THINKING_CHARS),
              thinkingDurationMs: 0,
              startedAt: ts
            });
            nextThinkingEmitAt = ts + THINKING_EMIT_THROTTLE_MS;
          }
        }
      } else if (type === 'tool_start') {
        phase = 'tool';
        const toolId = typeof event.id === 'string' && event.id.trim()
          ? event.id.trim().slice(0, 64)
          : `tool_${steps.length + 1}`;
        const toolName = sanitizeLabel(event.name || 'tool', 64) || 'tool';
        const relPath = normalizeRelativeWorkspacePath(cwd, event.path);
        const safeArgs = sanitizeCompanionToolArgs(event.args, relPath);
        const safeSummary = typeof event.summary === 'string' && event.summary.trim()
          ? sanitizeLabel(event.summary, 200)
          : '';
        const tool = {
          id: toolId,
          name: toolName,
          startedAt: now(),
          status: 'running',
          ...(relPath ? { path: relPath } : {}),
          ...(safeArgs ? { args: safeArgs } : {}),
          ...(safeSummary ? { summary: safeSummary } : {})
        };
        tools.set(toolId, tool);
        appendStep({ toolCalls: [tool] });
      } else if (type === 'tool_end') {
        phase = 'tool';
        const toolId = typeof event.id === 'string' && event.id.trim() ? event.id.trim().slice(0, 64) : '';
        const existing = toolId ? tools.get(toolId) : null;
        const ok = event.ok !== false;
        const relPath = normalizeRelativeWorkspacePath(cwd, event.path || existing?.path || '');
        const safeArgs = sanitizeCompanionToolArgs(event.args, relPath);
        const safeSummary = typeof event.summary === 'string' && event.summary.trim()
          ? sanitizeLabel(event.summary, 200)
          : '';
        const added = Math.max(0, Math.floor(Number(event.added) || 0));
        const removed = Math.max(0, Math.floor(Number(event.removed) || 0));
        if (existing) {
          existing.status = ok ? 'completed' : 'failed';
          existing.ok = ok;
          existing.durationMs = Math.max(0, now() - existing.startedAt);
          if (typeof event.output === 'string' && event.output) {
            existing.output = event.output.slice(0, COMPANION_MAX_DIAGNOSTIC);
          }
          if (relPath && !existing.path) existing.path = relPath;
          if (safeArgs) existing.args = existing.args ? { ...existing.args, ...safeArgs } : safeArgs;
          if (safeSummary) existing.summary = safeSummary;
        } else {
          const tool = {
            id: toolId || `tool_${steps.length + 1}`,
            name: sanitizeLabel(event.name || 'tool', 64) || 'tool',
            startedAt: now(),
            status: ok ? 'completed' : 'failed',
            ok,
            ...(relPath ? { path: relPath } : {}),
            ...(safeArgs ? { args: safeArgs } : {}),
            ...(safeSummary ? { summary: safeSummary } : {}),
            ...(typeof event.output === 'string' && event.output ? { output: event.output.slice(0, COMPANION_MAX_DIAGNOSTIC) } : {})
          };
          appendStep({ toolCalls: [tool] });
        }
        if (ok && relPath) {
          const prev = touched.get(relPath) || { path: relPath, added: 0, removed: 0 };
          prev.added += added;
          prev.removed += removed;
          touched.set(relPath, prev);
        }
      } else if (type === 'usage') {
        const aggregateSource = event.usage && typeof event.usage === 'object' && !Array.isArray(event.usage)
          ? event.usage
          : event;
        const nextUsage = normalizeUsageFields(aggregateSource);
        if (hasNonZeroUsage(nextUsage)) {
          usage = nextUsage;
        }
        const nextContextUsage = extractContextUsage(event);
        if (nextContextUsage) {
          lastUsage = nextContextUsage;
        }
        phase = 'thinking';
      } else if (type === 'done') {
        doneEvent = event;
        if (typeof event.text === 'string' && event.text) {
          text = event.text;
        }
        if (event.usage && typeof event.usage === 'object' && !Array.isArray(event.usage)) {
          const nextUsage = normalizeUsageFields(event.usage);
          if (hasNonZeroUsage(nextUsage)) {
            usage = nextUsage;
          }
        }
        const nextContextUsage = extractContextUsage(event);
        if (nextContextUsage) {
          lastUsage = nextContextUsage;
        }
        if (!ephemeral && typeof event.resumeCommand === 'string' && !CONTROL_CHARS_RE.test(event.resumeCommand)) {
          resumeCommand = event.resumeCommand.trim().slice(0, 300);
        }
        if (text && !steps.some(s => s.text === text)) {
          appendStep({ text: text.slice(0, 64 * 1024) });
        }
        phase = 'finishing';
      } else if (type === 'question') {
        handleQuestionEvent(event);
        return;
      } else if (type === 'error') {
        errorEvent = event;
        return;
      } else {
        return;
      }

      onProgress?.(snapshot(phase, type));
    };

    const completeChild = code => {
      if (finished) return;
      if (!failure && buffer.trim()) {
        if (Buffer.byteLength(buffer, 'utf8') > lineCap) {
          failure = makeAdapterError('companion-output-too-large', 'Companion adapter output line exceeded size limit');
        } else {
          try { readEvent(buffer); } catch (err) { failure = err; }
        }
      }
      finished = true;
      clearTimeout(timeoutTimer);
      clearTimeout(idleTimer);
      if (steeringPollTimer) {
        clearInterval(steeringPollTimer);
        steeringPollTimer = null;
      }
      waitingQuestion = false;
      try { child.stdin?.end(); } catch {}
      signal?.removeEventListener('abort', onAbort);
      termination.dispose();
      if (steeringEnabled) {
        const finalStatus = failure
          ? (failure.code === 'ABORT_ERR' ? 'aborted' : (failure.code === 'TIMEOUT' ? 'timed_out' : 'failed'))
          : ((errorEvent || code !== 0 || !doneEvent) ? 'failed' : 'completed');
        try {
          resolveAbandonedQuestions({
            dataDir: commsDataDir,
            sessionId: workerSessionId,
            runId: workerRunId,
            status: finalStatus,
            now
          });
        } catch {}
      }

      if (failure) return rejectExec(failure);
      if (errorEvent) {
        const errCode = typeof errorEvent.code === 'string' && /^[a-z0-9_-]{1,48}$/i.test(errorEvent.code)
          ? errorEvent.code
          : 'companion-adapter-error';
        const msg = sanitizeLabel(errorEvent.message || errorEvent.error || 'Companion adapter failed', COMPANION_MAX_DIAGNOSTIC)
          || 'Companion adapter failed';
        return rejectExec(makeAdapterError(errCode, msg));
      }
      if (code !== 0 || !doneEvent) {
        const detail = stderr.trim() || `Companion adapter exited with code ${code} without a done event`;
        return rejectExec(makeAdapterError('companion-adapter-exit', detail.slice(0, COMPANION_MAX_DIAGNOSTIC)));
      }
      resolveExec(snapshot('completed', 'done'));
    };

    const termination = manageWorkerTermination(child, completeChild, { settleAfterExit: true });
    const fail = err => {
      if (failure || finished) return;
      failure = err;
      termination.terminate();
    };
    const onAbort = () => fail(createAbortError(signal?.reason));
    const timeoutTimer = setTimeout(() => fail(createTimeoutError('Companion adapter execution timed out')), effectiveTimeoutMs);
    if (typeof timeoutTimer.unref === 'function') timeoutTimer.unref();
    const resetIdleTimer = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => fail(createTimeoutError('Companion adapter stopped producing output')), effectiveIdleTimeoutMs);
      if (typeof idleTimer.unref === 'function') idleTimer.unref();
    };
    resetIdleTimer();
    signal?.addEventListener('abort', onAbort, { once: true });

    child.once('error', fail);
    child.once('close', completeChild);
    child.stdout?.setEncoding('utf8').on('data', chunk => {
      if (failure) return;
      resetIdleTimer();
      buffer += chunk;
      let newline;
      try {
        while (!failure && (newline = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, newline);
          buffer = buffer.slice(newline + 1);
          if (Buffer.byteLength(line, 'utf8') > lineCap) {
            throw makeAdapterError('companion-output-too-large', 'Companion adapter output line exceeded size limit');
          }
          readEvent(line);
        }
        if (Buffer.byteLength(buffer, 'utf8') > lineCap) {
          throw makeAdapterError('companion-output-too-large', 'Companion adapter output line exceeded size limit');
        }
      } catch (err) {
        fail(err);
      }
    });
    child.stderr?.setEncoding('utf8').on('data', chunk => {
      if (!failure) resetIdleTimer();
      stderr = (stderr + chunk).slice(-COMPANION_MAX_DIAGNOSTIC);
    });
    child.stdin?.once('error', err => {
      if (err.code !== 'EPIPE') fail(err);
    });
    if (steeringEnabled) {
      writeStdinLine(payload);
      steeringPollTimer = setInterval(drainSteering, effectiveSteeringPollMs);
      if (typeof steeringPollTimer.unref === 'function') steeringPollTimer.unref();
      drainSteering();
    } else {
      child.stdin?.end(JSON.stringify(payload) + '\n', 'utf8');
    }
    if (signal?.aborted) onAbort();
  });
}

export async function deleteCompanionAdapterSessions(adapter, {
  sessionIds = [],
  env = process.env,
  timeoutMs = COMPANION_CLEANUP_TIMEOUT_MS,
  spawnFn = spawn,
  platform = process.platform
} = {}) {
  if (!adapter || !isValidCompanionAdapterId(adapter.id) || typeof adapter.entryPath !== 'string' || !adapter.entryPath) {
    return { ok: false, deleted: [], notFound: [], failed: [], error: 'Invalid companion adapter descriptor' };
  }
  if (adapter.capabilities?.cleanup !== true) {
    return { ok: true, skipped: true, reason: 'cleanup-unsupported', deleted: [], notFound: [], failed: [] };
  }
  const cleanIds = [...new Set(
    (Array.isArray(sessionIds) ? sessionIds : [])
      .map(id => (typeof id === 'string' ? id.trim() : ''))
      .filter(id => isValidCompanionSessionId(id))
  )].slice(0, COMPANION_MAX_CLEANUP_SESSIONS);
  if (cleanIds.length === 0) {
    return { ok: true, deleted: [], notFound: [], failed: [] };
  }

  const childEnv = buildCompanionAdapterEnv(env);
  const cleanupTimeout = Math.min(15_000, Math.max(500, Math.floor(Number(timeoutMs) || COMPANION_CLEANUP_TIMEOUT_MS)));
  let child;
  try {
    child = spawnFn(process.execPath, [adapter.entryPath, 'delete'], {
      cwd: dirname(adapter.entryPath),
      env: childEnv,
      shell: false,
      windowsHide: true,
      detached: platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe']
    });
  } catch (err) {
    return {
      ok: false,
      deleted: [],
      notFound: [],
      failed: cleanIds,
      error: sanitizeLabel(`Failed to start adapter cleanup: ${err?.message || err}`, 300)
    };
  }

  return await new Promise(resolveCleanup => {
    let stdout = '';
    let stderr = '';
    let finished = false;
    let timedOut = false;
    let spawnErr = null;
    let stdoutTooLarge = false;

    const finish = code => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      termination.dispose();
      if (spawnErr) {
        resolveCleanup({
          ok: false,
          deleted: [],
          notFound: [],
          failed: cleanIds,
          error: sanitizeLabel(`Adapter cleanup spawn error: ${spawnErr.message || spawnErr}`, 300)
        });
        return;
      }
      if (timedOut) {
        resolveCleanup({
          ok: false,
          deleted: [],
          notFound: [],
          failed: cleanIds,
          error: `Adapter cleanup timed out after ${cleanupTimeout}ms`
        });
        return;
      }
      if (stdoutTooLarge) {
        resolveCleanup({
          ok: false,
          deleted: [],
          notFound: [],
          failed: cleanIds,
          error: 'Adapter cleanup output exceeded size limit'
        });
        return;
      }
      const parsed = parseProbePayload(stdout);
      const idSet = new Set(cleanIds);
      const pickIds = list => Array.isArray(list)
        ? [...new Set(list.map(v => (typeof v === 'string' ? v.trim() : '')).filter(v => idSet.has(v)))]
        : [];
      if (!parsed) {
        resolveCleanup({
          ok: code === 0,
          deleted: code === 0 ? cleanIds : [],
          notFound: [],
          failed: code === 0 ? [] : cleanIds,
          ...(code !== 0 ? { error: sanitizeLabel(stderr.trim() || `Adapter cleanup exited with code ${code}`, 300) } : {})
        });
        return;
      }
      const deleted = pickIds(parsed.deleted);
      const notFound = pickIds(parsed.notFound);
      const failed = pickIds(parsed.failed);
      const ok = parsed.ok !== false && code === 0 && failed.length === 0;
      const errText = !ok
        ? sanitizeLabel(typeof parsed.error === 'string' ? parsed.error : (stderr.trim() || `Adapter cleanup exited with code ${code}`), 300)
        : '';
      resolveCleanup({
        ok,
        deleted,
        notFound,
        failed,
        ...(errText ? { error: errText } : {})
      });
    };

    const termination = manageWorkerTermination(child, finish);
    const timer = setTimeout(() => {
      timedOut = true;
      termination.terminate();
    }, cleanupTimeout);
    if (typeof timer.unref === 'function') timer.unref();

    child.once('error', err => {
      spawnErr = err;
      finish(-1);
    });
    child.once('close', finish);
    child.stdout?.setEncoding('utf8').on('data', chunk => {
      if (stdoutTooLarge) return;
      stdout += chunk;
      if (Buffer.byteLength(stdout, 'utf8') > COMPANION_MAX_PROBE_STDOUT) {
        stdoutTooLarge = true;
        termination.terminate();
      }
    });
    child.stderr?.setEncoding('utf8').on('data', chunk => {
      stderr = (stderr + chunk).slice(-COMPANION_MAX_DIAGNOSTIC);
    });
    child.stdin?.once('error', () => {});
    try {
      child.stdin?.end(JSON.stringify({
        protocolVersion: COMPANION_PROTOCOL_VERSION,
        action: 'delete',
        adapterId: adapter.id,
        modId: adapter.modId || '',
        sessionIds: cleanIds
      }) + '\n', 'utf8');
    } catch {}
  });
}
