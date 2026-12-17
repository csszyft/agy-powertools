import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync
} from 'node:fs';
import { join } from 'node:path';
import { atomicWriteJson } from './atomic-fs.mjs';
import { estimateModelContextWindow } from './model-context.mjs';
import {
  deleteWorkerComms,
  enqueueSteeringMessage,
  getWorkerCommsState,
  MAX_STEER_MESSAGE_CHARS,
  normalizeCommsSessionId,
  resolveAbandonedQuestions
} from './external-steering.mjs';

export const SAFE_SESSION_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{3,127}$/;
export const SAFE_CONVERSATION_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
export const MAX_RECENT_WORKERS = 40;
export const DEFAULT_MAX_STEPS = 0;
export const TERMINAL_WORKER_STATUSES = new Set(['completed', 'failed', 'aborted', 'timeout', 'stale']);

const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/;
const SAFE_SERVICE_TIER_RE = /^[a-zA-Z0-9_-]{0,32}$/;
const WORKTREE_STATUSES = Object.freeze(['active', 'merged', 'discarded', 'pruned']);
const RUNTIME_ENV_FILE = 'runtime-env.json';
const PROXY_URL_ENV_KEYS = Object.freeze([
  'http_proxy', 'https_proxy', 'all_proxy',
  'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY'
]);
const NO_PROXY_ENV_KEYS = Object.freeze(['no_proxy', 'NO_PROXY']);
const SAFE_PATH_ENV_KEYS = Object.freeze([
  'SSL_CERT_FILE', 'SSL_CERT_DIR', 'NODE_EXTRA_CA_CERTS', 'CODEX_HOME', 'CLAUDE_CONFIG_DIR'
]);
const ALLOWED_PROXY_PROTOCOLS = new Set(['http:', 'https:', 'socks5:', 'socks5h:']);
export const RUNTIME_ENV_ALLOWLIST = Object.freeze([
  'PATH',
  ...PROXY_URL_ENV_KEYS,
  ...NO_PROXY_ENV_KEYS,
  ...SAFE_PATH_ENV_KEYS
]);

function sanitizeRuntimeProxyUrl(raw) {
  if (typeof raw !== 'string') return '';
  const val = raw.trim();
  if (!val || val.length > 512 || CONTROL_CHARS_RE.test(val) || /\s/.test(val)) return '';
  if (/\/\/[^/?#\s]*@/.test(val)) return '';
  try {
    const parsed = new URL(val);
    if (!ALLOWED_PROXY_PROTOCOLS.has(parsed.protocol) || !parsed.hostname) return '';
    if (parsed.username || parsed.password) return '';
    if ((parsed.pathname && parsed.pathname !== '/') || parsed.search || parsed.hash) return '';
    return val;
  } catch {
    return '';
  }
}

export function sanitizeWorkerRuntimeEnv(rawEnv) {
  const src = rawEnv && typeof rawEnv === 'object' && !Array.isArray(rawEnv) ? rawEnv : {};
  const out = {};
  if (typeof src.PATH === 'string') {
    const cleanPath = src.PATH.trim();
    if (cleanPath && cleanPath.length <= 8192 && !CONTROL_CHARS_RE.test(cleanPath)) {
      out.PATH = cleanPath;
    }
  }
  for (const key of PROXY_URL_ENV_KEYS) {
    const safeUrl = sanitizeRuntimeProxyUrl(src[key]);
    if (safeUrl) out[key] = safeUrl;
  }
  for (const key of NO_PROXY_ENV_KEYS) {
    if (typeof src[key] !== 'string') continue;
    const val = src[key].trim();
    if (val && val.length <= 1024 && !CONTROL_CHARS_RE.test(val)) out[key] = val;
  }
  for (const key of SAFE_PATH_ENV_KEYS) {
    if (typeof src[key] !== 'string') continue;
    const val = src[key].trim();
    if (val && val.length <= 1024 && !CONTROL_CHARS_RE.test(val)) out[key] = val;
  }
  return out;
}

export function runtimeEnvFilePath(dataDir) {
  return join(dataDir, 'external-workers', RUNTIME_ENV_FILE);
}

export function saveWorkerRuntimeEnv(dataDir, env = process.env, { now = () => Date.now() } = {}) {
  if (typeof dataDir !== 'string' || !dataDir.trim()) return false;
  try {
    const sanitized = sanitizeWorkerRuntimeEnv(env);
    atomicWriteJson(runtimeEnvFilePath(dataDir), {
      format: 1,
      updatedAt: now(),
      pid: process.pid,
      env: sanitized
    }, { mode: 0o600, dirMode: 0o700 });
    return true;
  } catch {
    return false;
  }
}

export function readWorkerRuntimeEnv(dataDir) {
  if (typeof dataDir !== 'string' || !dataDir.trim()) return {};
  try {
    const filePath = runtimeEnvFilePath(dataDir);
    if (!existsSync(filePath)) return {};
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || parsed.format !== 1 || !parsed.env || typeof parsed.env !== 'object') {
      return {};
    }
    return sanitizeWorkerRuntimeEnv(parsed.env);
  } catch {
    return {};
  }
}

function normalizeCodexServiceTier(tier) {
  if (tier == null) return '';
  if (typeof tier !== 'string' || CONTROL_CHARS_RE.test(tier)) return '';
  const clean = tier.trim();
  return SAFE_SERVICE_TIER_RE.test(clean) ? clean : '';
}

export function isValidSessionId(id) {
  return typeof id === 'string' && SAFE_SESSION_ID_RE.test(id.trim());
}

export function normalizeConversationId(raw) {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim();
  return SAFE_CONVERSATION_ID_RE.test(clean) ? clean : '';
}

export function normalizeMaxSteps(raw) {
  const steps = Number(raw);
  return Number.isSafeInteger(steps) && steps > 0 ? steps : DEFAULT_MAX_STEPS;
}

export function normalizeUsage(raw) {
  if (!raw || typeof raw !== 'object') {
    return { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, totalTokens: 0 };
  }
  const rawInput = Math.max(0, Number(raw.inputTokens ?? raw.input_tokens ?? raw.prompt_tokens ?? 0) || 0);
  const outputTokens = Math.max(0, Number(raw.outputTokens ?? raw.output_tokens ?? raw.completion_tokens ?? 0) || 0);
  const cachedInputTokens = Math.max(0, Number(
    raw.cachedInputTokens
    ?? raw.cached_input_tokens
    ?? raw.cache_read_input_tokens
    ?? 0
  ) || 0);
  const cacheCreationTokens = Math.max(0, Number(
    raw.cacheCreationInputTokens
    ?? raw.cache_creation_input_tokens
    ?? 0
  ) || 0);
  const hasRawAnthropicCacheFields = (
    raw.cache_read_input_tokens !== undefined || raw.cache_creation_input_tokens !== undefined
  ) && raw.prompt_tokens === undefined && raw.inputTokens === undefined;
  const inputExcludesCache = hasRawAnthropicCacheFields || cachedInputTokens > rawInput;
  const inputTokens = inputExcludesCache
    ? (rawInput + cachedInputTokens + cacheCreationTokens)
    : (rawInput + (raw.inputTokens === undefined ? cacheCreationTokens : 0));
  const rawTotal = Math.max(0, Number(raw.totalTokens ?? raw.total_tokens ?? 0) || 0);
  const computedTotal = inputTokens + outputTokens;
  const totalTokens = rawTotal >= computedTotal ? rawTotal : computedTotal;
  return {
    inputTokens,
    outputTokens,
    cachedInputTokens,
    totalTokens,
    ...(raw.cacheCreationInputTokens > 0 ? { cacheCreationInputTokens: cacheCreationTokens } : {})
  };
}

export function computeTelemetrySnapshot({
  lastInputTokens = 0,
  lastCachedTokens = 0,
  maxTokens = 0,
  explicitContextWindow = null,
  effectiveWindow,
  usageSource = lastInputTokens > 0 ? 'measured' : 'unavailable',
  compactionRevision,
  model = '',
  outputTokens = 0,
  generationDurationMs = 0,
  explicitSpeedTps = null
} = {}) {
  const resolvedMax = effectiveWindow?.maxTokens ?? ((typeof explicitContextWindow === 'number' && Number.isFinite(explicitContextWindow) && explicitContextWindow > 0)
    ? Math.floor(explicitContextWindow)
    : ((typeof maxTokens === 'number' && Number.isFinite(maxTokens) && maxTokens > 0)
      ? Math.floor(maxTokens)
      : estimateModelContextWindow(model)));

  const usedTokens = Math.max(0, Math.round(Number(lastInputTokens) || 0));
  const rawCached = Math.max(0, Math.round(Number(lastCachedTokens) || 0));
  const cachedTokens = usedTokens > 0 ? Math.min(usedTokens, rawCached) : 0;
  const newInputTokens = Math.max(0, usedTokens - cachedTokens);
  const usedPercent = resolvedMax > 0 && usedTokens > 0
    ? Math.min(100, Math.round((usedTokens / resolvedMax) * 1000) / 10)
    : 0;
  const cacheHitPercent = usedTokens > 0 && cachedTokens > 0
    ? Math.min(100, Math.round((cachedTokens / usedTokens) * 1000) / 10)
    : 0;

  let speedTps = null;
  if (typeof explicitSpeedTps === 'number' && Number.isFinite(explicitSpeedTps) && explicitSpeedTps > 0) {
    speedTps = Math.round(explicitSpeedTps * 10) / 10;
  } else if (generationDurationMs > 0 && outputTokens > 0) {
    speedTps = Math.round((outputTokens / (generationDurationMs / 1000)) * 10) / 10;
  }

  return {
    contextWindow: {
      usedTokens,
      maxTokens: resolvedMax,
      usedPercent,
      cachedTokens,
      newInputTokens,
      cacheHitPercent: usageSource === 'estimated-after-compaction' ? null : cacheHitPercent,
      maxSource: effectiveWindow?.maxSource ?? (explicitContextWindow || maxTokens ? 'runtime' : 'estimate'),
      limitKind: effectiveWindow?.limitKind ?? 'total',
      usageSource,
      ...(compactionRevision ? { compactionRevision } : {})
    },
    speedTps
  };
}

export function normalizeContextWindow(raw, model = '') {
  if (!raw || typeof raw !== 'object') {
    return computeTelemetrySnapshot({ model }).contextWindow;
  }
  const explicitMax = (typeof raw.maxTokens === 'number' && Number.isFinite(raw.maxTokens) && raw.maxTokens > 0)
    ? Math.floor(raw.maxTokens)
    : null;
  return computeTelemetrySnapshot({
    lastInputTokens: Number(raw.usedTokens) || 0,
    lastCachedTokens: Number(raw.cachedTokens) || 0,
    effectiveWindow: explicitMax ? { maxTokens: explicitMax, maxSource: raw.maxSource ?? 'legacy', limitKind: raw.limitKind } : undefined,
    usageSource: raw.usageSource,
    compactionRevision: raw.compactionRevision,
    model
  }).contextWindow;
}

export function normalizeSpeedTps(raw) {
  return (typeof raw === 'number' && Number.isFinite(raw) && raw > 0)
    ? Math.round(raw * 10) / 10
    : null;
}

export function normalizeTouchedFilesList(rawList) {
  if (!Array.isArray(rawList)) return [];
  const map = new Map();
  for (const item of rawList) {
    if (typeof item === 'string') {
      const p = item.trim();
      if (!p) continue;
      if (!map.has(p)) map.set(p, { path: p, added: 0, removed: 0 });
    } else if (item && typeof item === 'object' && typeof item.path === 'string') {
      const p = item.path.trim();
      if (!p) continue;
      const prev = map.get(p) || { path: p, added: 0, removed: 0 };
      map.set(p, {
        path: p,
        added: prev.added + (Number(item.added ?? item.addedLines ?? 0) || 0),
        removed: prev.removed + (Number(item.removed ?? item.removedLines ?? 0) || 0)
      });
    }
  }
  return [...map.values()];
}

export function normalizeWorktreeMetadata(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const worktreePath = typeof raw.worktreePath === 'string' ? raw.worktreePath.trim() : '';
  const repoRoot = typeof raw.repoRoot === 'string' ? raw.repoRoot.trim() : '';
  if (!worktreePath || !repoRoot) return null;
  const status = WORKTREE_STATUSES.includes(raw.status) ? raw.status : 'active';
  const effectiveCwd = typeof raw.effectiveCwd === 'string' && raw.effectiveCwd.trim()
    ? raw.effectiveCwd.trim()
    : worktreePath;
  return {
    isolated: true,
    status,
    ...(raw.cleanupPending === true ? { cleanupPending: true } : {}),
    repoRoot,
    worktreePath,
    effectiveCwd,
    requestedCwd: typeof raw.requestedCwd === 'string' ? raw.requestedCwd.trim() : '',
    subdirRel: typeof raw.subdirRel === 'string' ? raw.subdirRel : '',
    branch: typeof raw.branch === 'string' ? raw.branch.trim() : '',
    baseSha: typeof raw.baseSha === 'string' ? raw.baseSha.trim() : '',
    baseBranch: typeof raw.baseBranch === 'string' ? raw.baseBranch : '',
    baseDirty: raw.baseDirty === true
  };
}

export function worktreeRecordFields(worktree, requestedCwd, isolationFallbackReason) {
  const fields = {};
  const cleanWorktree = normalizeWorktreeMetadata(worktree);
  if (cleanWorktree) fields.worktree = cleanWorktree;
  const cleanRequestedCwd = typeof requestedCwd === 'string' ? requestedCwd.trim() : '';
  if (cleanRequestedCwd) fields.requestedCwd = cleanRequestedCwd;
  const cleanReason = typeof isolationFallbackReason === 'string' ? isolationFallbackReason.trim() : '';
  if (cleanReason) fields.isolationFallbackReason = cleanReason;
  return fields;
}

export function sessionsDirPath(dataDir) {
  return join(dataDir, 'external-workers', 'sessions');
}

export function sessionFilePath(dataDir, sessionId) {
  return join(sessionsDirPath(dataDir), `${sessionId}.json`);
}

export function liveStatusDirPath(dataDir) {
  return join(dataDir, 'external-workers', 'live-status');
}

export function abortMarkerPath(dataDir, sessionId) {
  return join(dataDir, 'external-workers', 'abort', `${sessionId}.abort`);
}

export function isSameWorkerRun(worker, session) {
  if (!worker || !session || worker.sessionId !== session.sessionId) return false;
  if (worker.runId && session.runId) return worker.runId === session.runId;
  if (worker.status && worker.status !== 'running' && worker.status !== session.status) return false;
  const lastTurn = Array.isArray(session.turns) ? session.turns.at(-1) : null;
  const workerStartedAt = Number(worker.runStartedAt || worker.startedAt);
  const sessionStartedAt = Number(session.runStartedAt || lastTurn?.startedAt || session.startedAt);
  const finishedAt = Number(session.finishedAt || lastTurn?.finishedAt);
  if (!(workerStartedAt > 0) || workerStartedAt !== sessionStartedAt) return false;
  // Legacy live records can reuse the first turn's start time on resume. A finish
  // predating the last live update cannot identify the current running turn.
  if (worker.status === 'running' && !worker.runStartedAt) {
    const observedAt = Number(worker.updatedAt) || workerStartedAt;
    return finishedAt ? finishedAt > observedAt : Number(session.updatedAt) >= observedAt;
  }
  return !finishedAt || finishedAt >= workerStartedAt;
}

export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

export function readLegacyLiveStatus(dataDir) {
  try {
    const parsed = JSON.parse(readFileSync(join(dataDir, 'external-workers', 'live-status.json'), 'utf8'));
    const validRecords = entries => Array.isArray(entries)
      ? entries.filter(record => isValidSessionId(record?.sessionId) && record.sessionId === record.sessionId.trim())
      : [];
    return {
      version: 2,
      updatedAt: Number(parsed?.updatedAt) || 0,
      active: validRecords(parsed?.active),
      recent: validRecords(parsed?.recent)
    };
  } catch {
    return { version: 2, updatedAt: 0, active: [], recent: [] };
  }
}

export function readLiveStatusSnapshot(dataDir, { includeAllRecent = false } = {}) {
  const legacy = readLegacyLiveStatus(dataDir);
  const { active, recent } = legacy;
  const records = new Map([...recent, ...active].map(record => [record?.sessionId, record]));
  let updatedAt = legacy.updatedAt;
  const dir = liveStatusDirPath(dataDir);
  let names = [];
  try { names = readdirSync(dir); } catch {}
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const sessionId = name.slice(0, -5);
    if (!isValidSessionId(sessionId)) continue;
    try {
      const entry = JSON.parse(readFileSync(join(dir, name), 'utf8'));
      if (entry.record === null) records.delete(sessionId);
      else if (entry.record?.sessionId === sessionId) records.set(sessionId, entry.record);
      updatedAt = Math.max(updatedAt, Number(entry.updatedAt) || 0);
    } catch {}
  }
  const activeRecords = [];
  const recentRecords = [];
  for (const record of records.values()) {
    if (!record?.sessionId) continue;
    (record.status === 'running' ? activeRecords : recentRecords).push(record);
  }
  activeRecords.sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
  recentRecords.sort((a, b) => (b.finishedAt || b.updatedAt || 0) - (a.finishedAt || a.updatedAt || 0));
  return {
    version: 2,
    updatedAt,
    active: activeRecords,
    recent: includeAllRecent ? recentRecords : recentRecords.slice(0, MAX_RECENT_WORKERS)
  };
}

export function writeLiveStatusRecord(dataDir, sessionId, record) {
  if (!isValidSessionId(sessionId) || sessionId !== sessionId.trim()) return;
  atomicWriteJson(join(liveStatusDirPath(dataDir), `${sessionId}.json`), {
    updatedAt: Date.now(), record
  }, { mode: 0o600, dirMode: 0o700 });
}

export function removeLiveStatusRecords(dataDir, sessionIds) {
  if (!sessionIds.size) return;
  const legacy = readLegacyLiveStatus(dataDir);
  const legacyIds = new Set([...legacy.active, ...legacy.recent].map(record => record?.sessionId));
  for (const sessionId of sessionIds) {
    if (!isValidSessionId(sessionId)) continue;
    if (legacyIds.has(sessionId)) {
      // Mask the legacy entry without rewriting a file shared with older processes.
      writeLiveStatusRecord(dataDir, sessionId, null);
    } else {
      try { unlinkSync(join(liveStatusDirPath(dataDir), `${sessionId}.json`)); } catch {}
    }
  }
}

export function readSessionRecord(dataDir, sessionId) {
  if (!isValidSessionId(sessionId)) return null;
  const fp = sessionFilePath(dataDir, sessionId);
  if (!existsSync(fp)) return null;
  try {
    const parsed = JSON.parse(readFileSync(fp, 'utf8'));
    return (parsed && typeof parsed === 'object') ? parsed : null;
  } catch {
    return null;
  }
}

export function writeSessionRecord(dataDir, sessionId, record) {
  atomicWriteJson(sessionFilePath(dataDir, sessionId), record, { mode: 0o600, dirMode: 0o700 });
}

export function buildNormalizedSessionDetail(raw) {
  const touchedFiles = normalizeTouchedFilesList(raw.touchedFiles);
  let totalAdded = 0;
  let totalRemoved = 0;
  for (const tf of touchedFiles) {
    totalAdded += tf.added;
    totalRemoved += tf.removed;
  }
  const { messages: _ignoredMessages, ...rest } = raw;
  const model = raw.model || raw.resolvedModel || '';
  const target = String(raw.target || '');
  const backend = raw.backend === 'companion' || target.startsWith('mod:')
    ? 'companion'
    : (raw.backend === 'claude' || target.startsWith('claude::')
      ? 'claude'
      : (raw.backend === 'codex' || target.startsWith('codex::') ? 'codex' : 'api'));
  const serviceTier = backend === 'codex' ? normalizeCodexServiceTier(raw.serviceTier) : '';
  const turns = Array.isArray(raw.turns) ? raw.turns : [];
  const lastTurn = turns.length > 0 ? turns[turns.length - 1] : null;
  const resolvedError = (typeof rest.error === 'string' && rest.error)
    ? rest.error
    : ((typeof lastTurn?.error === 'string' && lastTurn.error) ? lastTurn.error : '');
  const parentConversationId = normalizeConversationId(raw.parentConversationId);
  return {
    version: 2,
    backend,
    sessionId: raw.sessionId || '',
    ...(raw.runId ? { runId: raw.runId } : {}),
    ...(parentConversationId ? { parentConversationId } : {}),
    role: raw.role || 'External Worker',
    target: raw.target || '',
    providerName: raw.providerName || (backend === 'claude' ? 'Claude Code' : (backend === 'codex' ? 'OpenAI Codex' : (backend === 'companion' ? (raw.adapterId || 'Companion Adapter') : ''))),
    model,
    ...(raw.adapterId ? { adapterId: raw.adapterId } : {}),
    ...(raw.adapterModId ? { adapterModId: raw.adapterModId } : {}),
    ...(raw.adapterSessionId && raw.ephemeral !== true ? { adapterSessionId: raw.adapterSessionId } : {}),
    ...(raw.codexSource ? { codexSource: raw.codexSource } : {}),
    ...(raw.claudeSessionId && raw.ephemeral !== true ? { claudeSessionId: raw.claudeSessionId } : {}),
    ...(raw.codexThreadId ? { codexThreadId: raw.codexThreadId } : {}),
    ...(raw.reasoningEffort ? { reasoningEffort: raw.reasoningEffort } : {}),
    ...(serviceTier ? { serviceTier } : {}),
    ...(raw.ephemeral === true ? { ephemeral: true, resumable: false } : {}),
    ...(raw.resumable === false ? { resumable: false } : {}),
    ...(raw.resumeCommand && raw.ephemeral !== true ? { resumeCommand: raw.resumeCommand } : {}),
    cwd: raw.cwd || '',
    ...worktreeRecordFields(raw.worktree, raw.requestedCwd, raw.isolationFallbackReason),
    permission: raw.permission || raw.effectivePermission || 'read-only',
    status: raw.status || 'completed',
    phase: raw.phase || raw.status || 'completed',
    step: Number(raw.step) || 0,
    maxSteps: backend === 'api' ? normalizeMaxSteps(raw.maxSteps) : 0,
    startedAt: Number(raw.startedAt) || Number(raw.updatedAt) || 0,
    updatedAt: Number(raw.updatedAt) || 0,
    finishedAt: raw.finishedAt ?? null,
    durationMs: Number(raw.durationMs) || 0,
    usage: normalizeUsage(raw.usage),
    contextWindow: normalizeContextWindow(raw.contextWindow, model),
    requestedContextWindow: raw.requestedContextWindow ?? null,
    observedWindow: raw.observedWindow ?? null,
    ...(raw.compactionUsage ? { compactionUsage: raw.compactionUsage, compactions: raw.compactions || [] } : {}),
    speedTps: normalizeSpeedTps(raw.speedTps),
    touchedFiles,
    totalAdded: Number.isFinite(raw.totalAdded) ? raw.totalAdded : totalAdded,
    totalRemoved: Number.isFinite(raw.totalRemoved) ? raw.totalRemoved : totalRemoved,
    turns: turns.map(turn => ({
      ...turn,
      ...(turn?.contextWindow ? { contextWindow: normalizeContextWindow(turn.contextWindow, model) } : {})
    })),
    ...(resolvedError ? { error: resolvedError } : ('error' in rest ? { error: rest.error } : {}))
  };
}

export function createExternalWorkerStore({
  dataDir,
  now = () => Date.now(),
  isInProcessActive = () => false,
  activeControllers = null,
  createAbortError = msg => Object.assign(new Error(msg), { name: 'AbortError', code: 'ABORT_ERR' }),
  checkEnabled = null,
  disabledErrorMessage = 'Powertools external subagents are disabled in Settings.'
} = {}) {
  function isFeatureEnabledDefault() {
    try {
      const parsed = JSON.parse(readFileSync(join(dataDir, 'settings.json'), 'utf8'));
      return parsed?.enabled !== false && parsed?.externalSubagents === true;
    } catch {
      return false;
    }
  }
  function persistLiveRecord(record) {
    writeLiveStatusRecord(dataDir, record.sessionId, record);
  }

  function cleanupAbortMarkers(ids) {
    for (const id of ids) {
      if (!id || !isValidSessionId(id)) continue;
      for (const candidate of [abortMarkerPath(dataDir, id), join(dataDir, 'external-workers', 'abort', id)]) {
        try {
          if (existsSync(candidate)) unlinkSync(candidate);
        } catch {}
      }
    }
  }

  function hasAbortMarker(ids) {
    for (const id of ids) {
      if (!id || !isValidSessionId(id)) continue;
      if (existsSync(abortMarkerPath(dataDir, id)) || existsSync(join(dataDir, 'external-workers', 'abort', id))) {
        return true;
      }
    }
    return false;
  }

  function isDeadProcessRecord(entry) {
    if (!entry || entry.status !== 'running') return false;
    if (isInProcessActive(entry)) return false;
    const pid = Number(entry.pid);
    if (!Number.isInteger(pid) || pid <= 0) return false;
    return pid === process.pid || !isPidAlive(pid);
  }

  function reconcileRunningSessionRecord(sessionId, rawSession, { nextStatus, ts, error }) {
    if (!rawSession || rawSession.status !== 'running') return rawSession;
    const sessionStartedAt = Number(rawSession.startedAt) || ts;
    const sessionLastAliveAt = Number(rawSession.updatedAt) > sessionStartedAt ? Number(rawSession.updatedAt) : ts;
    const resolvedError = (typeof error === 'string' && error.trim())
      ? error.trim()
      : ((typeof rawSession.error === 'string' && rawSession.error.trim())
        ? rawSession.error.trim()
        : (nextStatus === 'aborted' ? 'Aborted by user' : 'Worker host process exited unexpectedly'));
    const nextTurns = Array.isArray(rawSession.turns)
      ? rawSession.turns.map(turn => {
          if (!turn || typeof turn !== 'object' || turn.status !== 'running') return turn;
          const turnStartedAt = Number(turn.startedAt) || sessionStartedAt;
          const turnLastAliveAt = Number(turn.updatedAt) > turnStartedAt ? Number(turn.updatedAt) : sessionLastAliveAt;
          return {
            ...turn,
            status: nextStatus,
            finishedAt: ts,
            durationMs: Math.max(Number(turn.durationMs) || 0, Math.max(0, turnLastAliveAt - turnStartedAt)),
            error: (typeof turn.error === 'string' && turn.error.trim()) ? turn.error : resolvedError
          };
        })
      : rawSession.turns;
    const turnsDurationSum = Array.isArray(nextTurns) && nextTurns.length > 0
      ? nextTurns.reduce((sum, turn) => sum + (Number(turn?.durationMs) || 0), 0)
      : 0;
    const sessionDurationMs = (Array.isArray(nextTurns) && nextTurns.length > 0)
      ? Math.max(Number(rawSession.durationMs) || 0, turnsDurationSum)
      : Math.max(Number(rawSession.durationMs) || 0, Math.max(0, sessionLastAliveAt - sessionStartedAt));
    const updatedSession = {
      ...rawSession,
      status: nextStatus,
      phase: nextStatus,
      finishedAt: ts,
      updatedAt: ts,
      durationMs: sessionDurationMs,
      error: (typeof rawSession.error === 'string' && rawSession.error.trim()) ? rawSession.error.trim() : resolvedError,
      ...(Array.isArray(nextTurns) ? { turns: nextTurns } : {})
    };
    writeSessionRecord(dataDir, sessionId, updatedSession);
    if (rawSession.backend === 'api' && rawSession.runId) {
      try { resolveAbandonedQuestions({ dataDir, sessionId, runId: rawSession.runId, status: nextStatus === 'aborted' ? 'aborted' : 'failed', now }); } catch {}
    }
    return updatedSession;
  }

  function reconcileOrphanRunningSession(sessionId, rawSession, { forceStatus = '', error = '' } = {}) {
    if (!rawSession || rawSession.status !== 'running') return rawSession;
    const ids = [sessionId, rawSession.runId].filter(Boolean);
    const nextStatus = forceStatus || (hasAbortMarker(ids) ? 'aborted' : 'stale');
    const ts = now();
    const updated = reconcileRunningSessionRecord(sessionId, rawSession, { nextStatus, ts, error });
    cleanupAbortMarkers(ids);
    return updated;
  }

  function reconcileDeadWorkerRecord(entry, { forceStatus = '', error = '' } = {}) {
    const ids = [entry.sessionId, entry.runId].filter(Boolean);
    const ts = now();
    const rawSession = readSessionRecord(dataDir, entry.sessionId);
    const matchingSession = isSameWorkerRun(entry, rawSession);
    if (matchingSession && TERMINAL_WORKER_STATUSES.has(rawSession.status)) {
      const finishedAt = Number(rawSession.finishedAt) || Number(rawSession.updatedAt) || ts;
      const startedAt = Number(entry.startedAt) || Number(rawSession.startedAt) || finishedAt;
      const adoptedLive = {
        ...entry,
        status: rawSession.status,
        phase: rawSession.phase || rawSession.status,
        finishedAt,
        updatedAt: Math.max(finishedAt, Number(entry.updatedAt) || 0),
        durationMs: Math.max(Number(rawSession.durationMs) || 0, Number(entry.durationMs) || 0, Math.max(0, finishedAt - startedAt)),
        ...(typeof rawSession.error === 'string' ? { error: rawSession.error } : {})
      };
      persistLiveRecord(adoptedLive);
      cleanupAbortMarkers(ids);
      return adoptedLive;
    }

    const nextStatus = forceStatus || (hasAbortMarker(ids) ? 'aborted' : 'stale');
    const startedAt = Number(entry.startedAt) || ts;
    const lastAliveAt = Number(entry.updatedAt) > startedAt ? Number(entry.updatedAt) : ts;
    const resolvedError = (typeof error === 'string' && error.trim())
      ? error.trim()
      : ((typeof entry.error === 'string' && entry.error.trim())
        ? entry.error.trim()
        : (nextStatus === 'aborted' ? 'Aborted by user' : 'Worker host process exited unexpectedly'));
    let reconciledSession = null;
    if (matchingSession && rawSession.status === 'running') {
      reconciledSession = reconcileRunningSessionRecord(entry.sessionId, rawSession, { nextStatus, ts, error: resolvedError });
    }
    const durationMs = reconciledSession
      ? reconciledSession.durationMs
      : Math.max(Number(entry.durationMs) || 0, Math.max(0, lastAliveAt - startedAt));
    const reconciledLive = {
      ...entry,
      status: nextStatus,
      phase: nextStatus,
      finishedAt: ts,
      updatedAt: ts,
      durationMs,
      error: resolvedError
    };
    persistLiveRecord(reconciledLive);
    cleanupAbortMarkers(ids);
    return reconciledLive;
  }

  function readReconciledLiveStatusSnapshot({ includeAllRecent = false } = {}) {
    const snap = readLiveStatusSnapshot(dataDir, { includeAllRecent: true });
    const active = [];
    const reconciled = [];
    for (const entry of snap.active) {
      if (isDeadProcessRecord(entry)) {
        try {
          resolveAbandonedQuestions({ dataDir, sessionId: entry.sessionId, runId: entry.runId, status: 'failed', now });
        } catch {}
        reconciled.push(reconcileDeadWorkerRecord(entry));
      } else {
        active.push(entry);
      }
    }
    const recent = reconciled.length > 0
      ? [...reconciled, ...snap.recent].sort((a, b) => (b.finishedAt || b.updatedAt || 0) - (a.finishedAt || a.updatedAt || 0))
      : snap.recent;
    const updatedAt = reconciled.reduce((acc, rec) => Math.max(acc, Number(rec.updatedAt) || 0), snap.updatedAt);
    return {
      version: snap.version,
      updatedAt,
      active,
      recent: includeAllRecent ? recent : recent.slice(0, MAX_RECENT_WORKERS)
    };
  }

  function withCommsState(record) {
    if (record?.backend !== 'api' || record.status !== 'running' || !record.runId) return record;
    try {
      const comms = getWorkerCommsState({ dataDir, sessionId: record.sessionId, runId: record.runId, now, includeHistory: false });
      return { ...record, pendingQuestion: comms.pendingQuestion, pendingSteeringCount: comms.pendingSteeringCount };
    } catch {
      return record;
    }
  }

  function withCommsList(records) {
    return Array.isArray(records) ? records.map(withCommsState) : [];
  }

  function getWorkerStatus({ sessionId, conversationId = '', includeUnscoped = false } = {}) {
    const snap = readReconciledLiveStatusSnapshot({ includeAllRecent: Boolean(sessionId) });
    const active = withCommsList(snap.active);
    const recent = withCommsList(snap.recent.slice(0, MAX_RECENT_WORKERS));

    if (sessionId) {
      const cleanId = String(sessionId).trim();
      const foundActive = active.find(r => r.sessionId === cleanId || r.runId === cleanId);
      if (foundActive) {
        return { ok: true, found: true, worker: foundActive, active, recent };
      }
      const recentEntry = snap.recent.find(r => r.sessionId === cleanId || r.runId === cleanId);
      const foundRecent = recentEntry && withCommsState(recentEntry);
      if (foundRecent) {
        return { ok: true, found: true, worker: foundRecent, active, recent };
      }
      let persisted = readSessionRecord(dataDir, cleanId);
      if (persisted) {
        if (persisted.status === 'running' && !isInProcessActive({ sessionId: cleanId, runId: persisted.runId })) {
          persisted = reconcileOrphanRunningSession(cleanId, persisted);
        }
        const detail = buildNormalizedSessionDetail(persisted);
        return {
          ok: true,
          found: true,
          worker: withCommsState({
            backend: detail.backend,
            sessionId: detail.sessionId,
            ...(detail.runId ? { runId: detail.runId } : {}),
            ...(detail.parentConversationId ? { parentConversationId: detail.parentConversationId } : {}),
            role: detail.role,
            target: detail.target,
            providerName: detail.providerName,
            model: detail.model,
            ...(detail.codexSource ? { codexSource: detail.codexSource } : {}),
            ...(detail.adapterId ? { adapterId: detail.adapterId } : {}),
            ...(detail.adapterModId ? { adapterModId: detail.adapterModId } : {}),
            ...(detail.adapterSessionId && detail.ephemeral !== true ? { adapterSessionId: detail.adapterSessionId } : {}),
            ...(detail.claudeSessionId && detail.ephemeral !== true ? { claudeSessionId: detail.claudeSessionId } : {}),
            ...(detail.backend === 'claude' && detail.ephemeral ? { ephemeral: true, resumable: false } : {}),
            ...(detail.codexThreadId ? { codexThreadId: detail.codexThreadId } : {}),
            ...(detail.reasoningEffort ? { reasoningEffort: detail.reasoningEffort } : {}),
            ...(detail.serviceTier ? { serviceTier: detail.serviceTier } : {}),
            ...(detail.resumeCommand ? { resumeCommand: detail.resumeCommand } : {}),
            cwd: detail.cwd,
            ...(detail.worktree ? { worktree: detail.worktree } : {}),
            ...(detail.requestedCwd ? { requestedCwd: detail.requestedCwd } : {}),
            ...(detail.isolationFallbackReason ? { isolationFallbackReason: detail.isolationFallbackReason } : {}),
            permission: detail.permission,
            status: detail.status,
            phase: detail.phase,
            step: detail.step,
            maxSteps: detail.maxSteps,
            startedAt: detail.startedAt,
            updatedAt: detail.updatedAt,
            finishedAt: detail.finishedAt,
            durationMs: detail.durationMs,
            usage: detail.usage,
            contextWindow: detail.contextWindow,
            requestedContextWindow: detail.requestedContextWindow ?? null,
            observedWindow: detail.observedWindow ?? null,
            ...(detail.compactionUsage ? { compactionUsage: detail.compactionUsage } : {}),
            speedTps: detail.speedTps,
            touchedFiles: detail.touchedFiles,
            totalAdded: detail.totalAdded,
            totalRemoved: detail.totalRemoved
          }),
          active,
          recent
        };
      }
      return { ok: false, found: false, code: 'session-not-found', error: `Worker session not found: ${cleanId}` };
    }

    const filterConvId = normalizeConversationId(conversationId);
    if (filterConvId) {
      const matchesConv = entry => {
        const pid = normalizeConversationId(entry?.parentConversationId);
        if (pid) return pid === filterConvId;
        return includeUnscoped === true;
      };
      return {
        ok: true,
        updatedAt: snap.updatedAt,
        conversationId: filterConvId,
        active: active.filter(matchesConv),
        recent: recent.filter(matchesConv),
        totalActiveCount: active.length,
        totalRecentCount: recent.length
      };
    }

    return {
      ok: true,
      updatedAt: snap.updatedAt,
      active,
      recent,
      totalActiveCount: active.length,
      totalRecentCount: recent.length
    };
  }

  function getSessionDetail({ sessionId } = {}) {
    const cleanId = typeof sessionId === 'string' ? sessionId.trim() : '';
    if (!isValidSessionId(cleanId)) {
      return { ok: false, code: 'invalid-session-id', error: 'Invalid sessionId format' };
    }
    let raw = readSessionRecord(dataDir, cleanId);
    if (!raw) {
      return { ok: false, code: 'session-not-found', error: `Worker session not found: ${cleanId}` };
    }
    if (raw.status === 'running' && !isInProcessActive({ sessionId: cleanId, runId: raw.runId })) {
      const snap = readReconciledLiveStatusSnapshot({ includeAllRecent: true });
      if (!snap.active.some(r => r.sessionId === cleanId)) {
        const refreshed = readSessionRecord(dataDir, cleanId);
        if (refreshed) {
          raw = refreshed.status === 'running'
            ? reconcileOrphanRunningSession(cleanId, refreshed)
            : refreshed;
        }
      }
    }
    return {
      ok: true,
      session: withCommsState(buildNormalizedSessionDetail(raw))
    };
  }

  function clearRecentWorkers({ conversationId = '', unattributedOnly = false } = {}) {
    const snap = readReconciledLiveStatusSnapshot({ includeAllRecent: true });
    const onlyUnattributed = Boolean(unattributedOnly);
    const filterConvId = onlyUnattributed ? '' : normalizeConversationId(conversationId);
    const activeIds = new Set(snap.active.map(r => r.sessionId).filter(Boolean));
    const matchesTarget = record => (onlyUnattributed
      ? !normalizeConversationId(record?.parentConversationId)
      : (!filterConvId || normalizeConversationId(record?.parentConversationId) === filterConvId));
    const removedIds = new Set(snap.recent.filter(matchesTarget).map(r => r.sessionId));
    const clearedCount = snap.recent.slice(0, MAX_RECENT_WORKERS).filter(matchesTarget).length;
    removeLiveStatusRecords(dataDir, removedIds);
    cleanupAbortMarkers(removedIds);

    let deletedFiles = 0;
    const dir = sessionsDirPath(dataDir);
    if (existsSync(dir)) {
      try {
        for (const name of readdirSync(dir)) {
          if (!name.endsWith('.json')) continue;
          const sid = name.slice(0, -5);
          if (activeIds.has(sid)) continue;
          if ((filterConvId || onlyUnattributed) && !removedIds.has(sid) && !matchesTarget(readSessionRecord(dataDir, sid))) continue;
          try {
            unlinkSync(join(dir, name));
            deletedFiles += 1;
            cleanupAbortMarkers([sid]);
            deleteWorkerComms({ dataDir, sessionId: sid });
          } catch {}
        }
      } catch {}
    }

    return {
      ok: true,
      ...(filterConvId ? { conversationId: filterConvId } : {}),
      ...(onlyUnattributed ? { unattributedOnly: true } : {}),
      clearedCount,
      deletedFiles,
      active: snap.active.filter(matchesTarget),
      recent: []
    };
  }

  function deleteSession({ sessionId } = {}) {
    const cleanId = typeof sessionId === 'string' ? sessionId.trim() : '';
    if (!isValidSessionId(cleanId)) {
      return { ok: false, code: 'invalid-session-id', error: 'Invalid sessionId format' };
    }

    const snap = readReconciledLiveStatusSnapshot({ includeAllRecent: true });
    const activeEntry = snap.active.find(r => r.sessionId === cleanId);
    const isAliveActive = isInProcessActive({ sessionId: cleanId, runId: activeEntry?.runId }) || Boolean(activeEntry);
    if (isAliveActive) {
      return { ok: false, code: 'session-active', error: `Cannot delete running session: ${cleanId}` };
    }

    const nextActive = snap.active.filter(r => r.sessionId !== cleanId);
    const nextRecent = snap.recent.filter(r => r.sessionId !== cleanId);
    const removedFromLive = nextActive.length !== snap.active.length || nextRecent.length !== snap.recent.length;
    if (removedFromLive) {
      removeLiveStatusRecords(dataDir, new Set([cleanId]));
    }

    let removedFile = false;
    const fp = sessionFilePath(dataDir, cleanId);
    if (existsSync(fp)) {
      try {
        unlinkSync(fp);
        removedFile = true;
      } catch {}
    }
    try { deleteWorkerComms({ dataDir, sessionId: cleanId }); } catch {}
    cleanupAbortMarkers([cleanId]);

    return {
      ok: true,
      sessionId: cleanId,
      deleted: removedFromLive || removedFile,
      active: nextActive,
      recent: nextRecent.slice(0, MAX_RECENT_WORKERS)
    };
  }

  function abortWorker({ sessionId, expectedRunId, ownerConversationId } = {}) {
    const cleanId = typeof sessionId === 'string' ? sessionId.trim() : '';
    if (!isValidSessionId(cleanId)) {
      return { ok: false, code: 'invalid-session-id', error: 'Invalid sessionId format' };
    }

    if (expectedRunId !== undefined || ownerConversationId !== undefined) {
      const owner = normalizeConversationId(ownerConversationId);
      if (!owner || !isValidSessionId(expectedRunId)) {
        return { ok: false, code: 'invalid-stop-scope', error: 'Stopping a worker requires a verified conversation and run.' };
      }
      const getRunningEntry = () => readLiveStatusSnapshot(dataDir, { includeAllRecent: true }).active.find(entry => (
        entry.sessionId === cleanId && entry.runId === expectedRunId && entry.parentConversationId === owner
      ));
      const entry = getRunningEntry();
      if (!entry) return { ok: true, signaled: false };
      if (isDeadProcessRecord(entry)) {
        const reconciled = reconcileDeadWorkerRecord(entry);
        return { ok: true, signaled: false, status: reconciled.status };
      }
      const controller = activeControllers?.get(expectedRunId);
      if (controller) {
        if (controller.signal.aborted) return { ok: true, signaled: false, status: 'running' };
        controller.abort(createAbortError('Aborted by user'));
        return { ok: true, signaled: true, inProcess: true };
      }
      if (!Number.isInteger(Number(entry.pid)) || Number(entry.pid) <= 0) {
        return { ok: false, code: 'worker-host-unverified', error: 'This worker host could not be verified. Use Stop in the Powertools UI.' };
      }
      if (hasAbortMarker([expectedRunId, cleanId])) return { ok: true, signaled: false, status: 'running' };
      atomicWriteJson(abortMarkerPath(dataDir, expectedRunId), {
        sessionId: cleanId,
        runId: expectedRunId,
        abortedAt: now(),
        byPid: process.pid
      }, { mode: 0o600, dirMode: 0o700 });
      if (!getRunningEntry()) {
        cleanupAbortMarkers([expectedRunId]);
        return { ok: true, signaled: false };
      }
      return { ok: true, signaled: true, inProcess: false };
    }

    let inProcess = false;
    const controller = activeControllers?.get(cleanId);
    if (controller) {
      inProcess = true;
      controller.abort(createAbortError('Aborted by user'));
    }

    const inCurrentProcess = inProcess || isInProcessActive({ sessionId: cleanId });
    if (!inCurrentProcess) {
      const rawSnap = readLiveStatusSnapshot(dataDir, { includeAllRecent: true });
      const activeEntry = rawSnap.active.find(r => r.sessionId === cleanId || r.runId === cleanId);
      if (activeEntry) {
        if (!isInProcessActive(activeEntry) && isDeadProcessRecord(activeEntry)) {
          const reconciled = reconcileDeadWorkerRecord(activeEntry, {
            forceStatus: 'aborted',
            error: 'Aborted by user'
          });
          return { ok: true, sessionId: cleanId, signaled: true, inProcess: false, reconciled: true, status: reconciled.status };
        }
      } else {
        const rawSession = readSessionRecord(dataDir, cleanId);
        if (rawSession && rawSession.status === 'running' && !isInProcessActive({ sessionId: cleanId, runId: rawSession.runId })) {
          const reconciled = reconcileOrphanRunningSession(cleanId, rawSession, {
            forceStatus: 'aborted',
            error: 'Aborted by user'
          });
          return { ok: true, sessionId: cleanId, signaled: true, inProcess: false, reconciled: true, status: reconciled.status };
        }
        const recentEntry = rawSnap.recent.find(r => r.sessionId === cleanId || r.runId === cleanId);
        if (recentEntry && TERMINAL_WORKER_STATUSES.has(recentEntry.status)) {
          cleanupAbortMarkers([recentEntry.sessionId, recentEntry.runId, cleanId].filter(Boolean));
          return { ok: true, sessionId: cleanId, signaled: true, inProcess: false };
        }
      }
    }

    const markerDir = join(dataDir, 'external-workers', 'abort');
    mkdirSync(markerDir, { recursive: true, mode: 0o700 });
    atomicWriteJson(abortMarkerPath(dataDir, cleanId), {
      sessionId: cleanId,
      abortedAt: now(),
      byPid: process.pid
    }, { mode: 0o600, dirMode: 0o700 });

    return { ok: true, sessionId: cleanId, signaled: true, inProcess };
  }

  function steerWorker({ sessionId, expectedRunId, message, sender = 'parent', replyTo = '', ignoreDisabled = false, ownerConversationId } = {}) {
    const cleanId = typeof sessionId === 'string' ? sessionId.trim() : '';
    if (!isValidSessionId(cleanId) || !normalizeCommsSessionId(cleanId)) {
      return { ok: false, code: 'invalid-session-id', error: 'Invalid sessionId format' };
    }
    const text = typeof message === 'string' ? message.trim() : '';
    if (!text || text.length > MAX_STEER_MESSAGE_CHARS) {
      return {
        ok: false,
        code: 'invalid-message',
        error: `message must be a non-empty string of at most ${MAX_STEER_MESSAGE_CHARS} characters`
      };
    }
    const enabled = typeof checkEnabled === 'function' ? checkEnabled() : isFeatureEnabledDefault();
    if (!ignoreDisabled && !enabled) {
      return { ok: false, code: 'disabled', error: disabledErrorMessage };
    }

    const snap = readReconciledLiveStatusSnapshot({ includeAllRecent: true });
    const activeEntry = snap.active.find(entry => entry.sessionId === cleanId || entry.runId === cleanId) || null;
    const recentEntry = activeEntry
      ? null
      : (snap.recent.find(entry => entry.sessionId === cleanId || entry.runId === cleanId) || null);
    const persisted = (activeEntry || recentEntry) ? null : readSessionRecord(dataDir, cleanId);
    const target = activeEntry || recentEntry || persisted;
    if (!target || (ownerConversationId !== undefined && (
      target.sessionId !== cleanId || normalizeConversationId(target.parentConversationId) !== ownerConversationId
    ))) {
      return { ok: false, code: 'session-not-found', error: `Worker session not found: ${cleanId}` };
    }
    const detail = buildNormalizedSessionDetail(persisted || target);
    if (detail.backend !== 'api') {
      return {
        ok: false,
        code: 'steer-direct-api-only',
        error: 'Live steering is only supported for Direct-API workers.'
      };
    }
    const isRunning = Boolean(activeEntry)
      || (target.status === 'running' && isInProcessActive({ sessionId: cleanId, runId: target.runId }));
    if (!isRunning || (expectedRunId && target.runId !== expectedRunId)) {
      return {
        ok: false,
        code: 'worker-not-running',
        error: `Worker ${cleanId} is not currently running (status: ${detail.status}). Use external_worker_run with the sessionId and a new prompt to continue it.`
      };
    }

    const queued = enqueueSteeringMessage({
      dataDir,
      sessionId: target.sessionId,
      runId: target.runId,
      sender,
      body: text,
      replyTo,
      isCurrentRun: () => {
        const current = readSessionRecord(dataDir, target.sessionId);
        const hasExpectedOwner = entry => ownerConversationId === undefined
          || normalizeConversationId(entry?.parentConversationId) === ownerConversationId;
        if (current?.runId === target.runId) return current.status === 'running' && hasExpectedOwner(current);
        return readLiveStatusSnapshot(dataDir).active.some(entry => entry.sessionId === target.sessionId
          && entry.runId === target.runId && !isDeadProcessRecord(entry) && hasExpectedOwner(entry));
      },
      now
    });
    if (!queued.ok) return queued;
    return {
      ok: true,
      sessionId: target.sessionId,
      queued: true,
      messageId: queued.messageId,
      resolvedQuestionId: queued.resolvedQuestionId,
      pendingSteeringCount: queued.pendingSteeringCount,
      message: queued.message
    };
  }

  return {
    persistLiveRecord,
    cleanupAbortMarkers,
    hasAbortMarker,
    isDeadProcessRecord,
    reconcileRunningSessionRecord,
    reconcileOrphanRunningSession,
    reconcileDeadWorkerRecord,
    readReconciledLiveStatusSnapshot,
    withCommsState,
    withCommsList,
    getWorkerStatus,
    getSessionDetail,
    clearRecentWorkers,
    deleteSession,
    abortWorker,
    steerWorker
  };
}
