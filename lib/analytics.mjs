import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, promises as fsp, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import {
  canonicalPathIdentity,
  discoverExternalAcpSources,
  isExternalAcpSource,
  isKettuAcpEnabled,
  isOrcaAcpEnabled,
  isT3AcpEnabled,
  usageDirKey
} from './acp-discovery.mjs';
import { atomicRenameAsync, atomicWriteFile } from './atomic-fs.mjs';
import {
  SQLITE_ASYNC_CHUNK_ROWS,
  archiveRecordKey,
  cancelAllAnalyticsSqliteWrites,
  cancelAnalyticsSqliteWrite,
  getDbEventsJsonPath,
  getDbEventsSqlitePath,
  getUsageArchiveJsonPath,
  getUsageArchiveSqlitePath,
  hasAnalyticsSqlite,
  readDbEventsSqlite,
  readUsageArchiveSqlite,
  backupLegacyJson,
  sameCachedEvent,
  writeDbEventsSqliteAsync,
  writeDbEventsSqliteSync,
  writeUsageArchiveSqliteAsync,
  writeUsageArchiveSqliteSync
} from './analytics-cache-store.mjs';
import { DEFAULT_MAX_STAGE_SNAPSHOT_BYTES, readDatabase, walFileStamp } from './database.mjs';
import { distributionProjects, isBufferedTailFlush, projectIdentity, requestRetryErrors, resolveRequestSpeed, summarizeProjects } from './dashboard.mjs';

export { discoverExternalAcpSources, distributionProjects, isExternalAcpSource, projectIdentity, summarizeProjects };

const DASHBOARD_CACHE_TTL_MS = 30000;
const ACTIVE_DB_AGE_MS = 24 * 60 * 60 * 1000;
const CLI_APP_DIR_NAME = 'antigravity-cli';
const DESKTOP_APP_DIR_NAME = 'antigravity';
const DEFAULT_MAX_SCAN_STAGE_BYTES = 128 * 1024 * 1024;
const AMBIGUOUS_DISPLAY_MODEL_ENUMS = new Set([1525, 1528, 1530, 1531]);

/**
 * Resolve display project name and path for Orca workspaces and external ACP sessions.
 */
function resolveProjectAttribution(workspace, source = '', sourceLabel = '') {
  if (workspace?.path || workspace?.name) {
    const rawPath = String(workspace.path || '').trim().replace(/\\/g, '/');
    const botMatch = rawPath.match(/(?:^|\/)\.orca\/bots\/([^/]+)(?:\/|$)/i);
    if (botMatch) {
      return { projectName: `Orca (${botMatch[1]})`, projectPath: rawPath };
    }
    const acpMatch = rawPath.match(/^(.*\/orca\/acp-tool-free)(?:\/.*)?$/i);
    if (acpMatch) {
      return { projectName: 'Orca (ACP)', projectPath: acpMatch[1] };
    }
    return { projectName: workspace.name || '', projectPath: workspace.path || '' };
  }
  if (source === 'orca') {
    return { projectName: 'Orca (agy)', projectPath: '' };
  }
  if (source === 'kettu') {
    return { projectName: sourceLabel || 'Kettu', projectPath: '' };
  }
  if (source === 'acp' && sourceLabel) {
    return { projectName: sourceLabel, projectPath: '' };
  }
  return { projectName: '', projectPath: '' };
}

export function requestEvents(database, conversationId, generationOwners, generationSpeeds, options = {}) {
  const { projectName, projectPath } = resolveProjectAttribution(database?.workspace, options?.source, options?.sourceLabel);
  const generations = (database?.generations || []).filter(g =>
    g.modelName || g.error || g.outputTokens > 0 || g.inputTokens > 0 || g.cacheReadTokens > 0);
  const knownExecutionEnum = generations.find(g => g.executionModelEnum)?.executionModelEnum || null;
  const genEvents = generations.map(g => {
    const times = g.stepIndices.map(index => database.times.get(index)).filter(Boolean);
    const created = times.map(t => t.createdMs).filter(Number.isFinite);
    const timestampMs = created.length ? Math.min(...created) : null;
    const role = g.role || (knownExecutionEnum && g.modelEnum ? (g.modelEnum === knownExecutionEnum ? 'execution' : 'planner') : '');
    // Exclude TTFT for genuine streamed responses so slow prefill/queueing doesn't distort decode speed,
    // while keeping whole-request fallback for buffered providers and extreme short-tail buffered flushes.
    const timing = g.stepIndices.length === 1 && (g.ttftMs == null || g.streamingMs == null) ? times[0] : null;
    const positiveElapsed = (start, end) => Number.isFinite(start) && Number.isFinite(end) && end > start ? end - start : null;
    const start = timing?.createdMs ?? timing?.startedMs;
    const end = timing?.finishedMs ?? timing?.completedMs;
    const ttftMs = g.ttftMs ?? positiveElapsed(start, timing?.viewableMs);
    const streamingMs = g.streamingMs ?? positiveElapsed(timing?.viewableMs, end);
    const stepDurationMs = positiveElapsed(start, end);
    const { isStreamed, ...speed } = resolveRequestSpeed({ outputTokens: g.outputTokens, ttftMs, streamingMs, durationMs: stepDurationMs });
    generationSpeeds?.set(g, { ...speed, ttftMs, streamingMs, stepDurationMs });
    const stepIndex = g.stepIndices.reduce((first, index) => Number.isInteger(index) && (first == null || index < first) ? index : first, null);
    return { stepIndex, ...(generationOwners && { turnStepIndexStart: generationOwners.get(g) ?? null }),
      id: g.requestId || `${conversationId}:${g.executionId}:${g.index}:${timestampMs}:${g.modelName}`, conversationId, projectName, projectPath, timestampMs,
      model: g.modelName,
      ...(g.responseModel ? { responseModel: g.responseModel } : {}),
      ...(g.responseModelFull ? { responseModelFull: g.responseModelFull } : {}),
      ...(g.apiProvider && g.apiProvider !== 24 ? { apiProvider: g.apiProvider } : {}),
      ...(g.serviceTier ? { serviceTier: g.serviceTier } : {}),
      ...(g.modelEnum && AMBIGUOUS_DISPLAY_MODEL_ENUMS.has(g.modelEnum) ? { modelEnum: g.modelEnum } : {}),
      role, inputTokens: g.inputTokens, cacheReadTokens: g.cacheReadTokens, outputTokens: g.outputTokens,
      cacheHitPercent: g.inputTokens + g.cacheReadTokens > 0 ? Number((g.cacheReadTokens / (g.inputTokens + g.cacheReadTokens) * 100).toFixed(1)) : null,
      thinkingTokens: g.thinkingTokens, responseTokens: g.responseTokens, ttftMs, streamingMs,
      ...speed,
      error: g.error || '', status: g.error ? 'error' : g.outputTokens > 0 ? 'success' : 'recorded', retries: g.retries, retryErrors:g.retryErrors||[] };
  });
  const checkpointEvents = (database?.checkpointRequests || []).map(cp => {
    const isCompaction = cp.isCompaction !== false;
    const { durationMs, tpsDurationMs, tps, wholeTps, tpsMode } = resolveRequestSpeed({
      outputTokens: cp.outputTokens,
      ttftMs: null,
      streamingMs: null,
      durationMs: cp.durationMs
    });
    const inputTokens = cp.inputTokens || 0;
    const cacheReadTokens = cp.cacheReadTokens || 0;
    const outputTokens = cp.outputTokens || 0;
    const totalIn = inputTokens + cacheReadTokens;
    return {
      stepIndex: cp.stepIndex,
      id: cp.requestId || `checkpoint:${conversationId}:${cp.stepIndex}:${cp.timestampMs || 0}`,
      conversationId,
      projectName,
      projectPath,
      timestampMs: cp.timestampMs ?? null,
      model: cp.modelName,
      role: isCompaction ? 'compaction' : 'checkpoint',
      kind: isCompaction ? 'compaction' : 'checkpoint',
      inputTokens,
      cacheReadTokens,
      outputTokens,
      cacheHitPercent: totalIn > 0 ? Number((cacheReadTokens / totalIn * 100).toFixed(1)) : null,
      thinkingTokens: cp.thinkingTokens || 0,
      responseTokens: cp.responseTokens || 0,
      ttftMs: null,
      streamingMs: null,
      durationMs,
      tpsDurationMs,
      tps,
      wholeTps,
      tpsMode,
      error: '',
      status: outputTokens > 0 ? 'success' : 'recorded',
      retries: 0,
      retryErrors: []
    };
  });
  if (!checkpointEvents.length) return genEvents;
  return genEvents.concat(checkpointEvents).sort((a, b) => (a.timestampMs || 0) - (b.timestampMs || 0) || (a.stepIndex ?? 0) - (b.stepIndex ?? 0));
}

function externalCacheDirForCanon(primaryDir, canonKey) {
  const keyHash = createHash('sha256').update(canonKey).digest('hex').slice(0, 16);
  return join(primaryDir, 'plugin_data', 'agy-powertools', 'external', keyHash);
}

function resolveUsageDataSourcesWithMeta(appDataDir, options = {}) {
  const resolvedPrimaryDir = typeof appDataDir === 'string' && appDataDir.trim() ? resolve(appDataDir.trim()) : '';
  if (!resolvedPrimaryDir) return { sources: [], disabledExternalCacheDirs: new Set() };
  const env = options?.env || process.env;
  const configuredCliDir = typeof options?.cliDataDir === 'string' ? options.cliDataDir : env.ANTIGRAVITY_CLI_DATA_DIR;
  const cliDir = typeof configuredCliDir === 'string'
    ? (configuredCliDir.trim() ? resolve(configuredCliDir.trim()) : '')
    : (basename(resolvedPrimaryDir).toLowerCase() === DESKTOP_APP_DIR_NAME
        ? join(dirname(resolvedPrimaryDir), CLI_APP_DIR_NAME)
        : '');
  const cliKey = usageDirKey(cliDir);
  const includeCli = options?.includeCli !== false;
  const candidates = [];
  if (cliDir && includeCli) candidates.push({ dataDir: cliDir, source: 'cli', readOnly: false });

  const discoveredExternal = discoverExternalAcpSources(resolvedPrimaryDir, options);
  const disabledExternalCacheDirs = new Set();
  for (const ext of discoveredExternal) {
    const childSessions = Array.isArray(ext.sessionDirs) && ext.sessionDirs.length > 0 ? ext.sessionDirs : null;
    if (!ext.enabled) {
      if (childSessions) {
        for (const sess of childSessions) {
          const extCache = externalCacheDirForCanon(resolvedPrimaryDir, sess.canonPath || usageDirKey(sess.dataDir));
          disabledExternalCacheDirs.add(usageDirKey(extCache));
        }
      } else {
        const extCache = externalCacheDirForCanon(resolvedPrimaryDir, ext.canonPath || usageDirKey(ext.dataDir));
        disabledExternalCacheDirs.add(usageDirKey(extCache));
      }
      continue;
    }
    if (childSessions) {
      for (const sess of childSessions) {
        candidates.push({
          dataDir: sess.dataDir,
          source: ext.source,
          readOnly: true,
          detectedEmail: sess.detectedEmail || '',
          quotaOverride: sess.quotaOverride || ext.quotaOverride || '',
          sourceId: sess.id || ext.id,
          sourceLabel: ext.label
        });
      }
      continue;
    }
    candidates.push({
      dataDir: ext.dataDir,
      source: ext.source,
      readOnly: true,
      detectedEmail: ext.detectedEmail || '',
      quotaOverride: ext.quotaOverride || '',
      sourceId: ext.id,
      sourceLabel: ext.label
    });
  }

  if (Array.isArray(options?.extraDirs)) {
    for (const extraDir of options.extraDirs) {
      if (typeof extraDir === 'string' && extraDir.trim()) {
        const resolvedExtra = resolve(extraDir.trim());
        const key = usageDirKey(resolvedExtra);
        if (!includeCli && key === cliKey) continue;
        candidates.push({ dataDir: resolvedExtra, source: key === cliKey ? 'cli' : 'app', readOnly: false });
      }
    }
  }
  const primaryId = canonicalPathIdentity(resolvedPrimaryDir);
  const byKey = new Map();
  const byCanon = new Map();
  const byDevIno = new Map();
  const primaryEntry = { dataDir: resolvedPrimaryDir, source: 'app', readOnly: false, canonKey: primaryId.canonPath };
  const sources = [primaryEntry];
  byKey.set(usageDirKey(resolvedPrimaryDir), primaryEntry);
  byCanon.set(primaryId.canonPath, primaryEntry);
  if (primaryId.devIno) byDevIno.set(primaryId.devIno, primaryEntry);

  for (const candidate of candidates) {
    const key = usageDirKey(candidate.dataDir);
    if (!includeCli && key === cliKey) continue;
    const ident = canonicalPathIdentity(candidate.dataDir);
    const existing = byKey.get(key) || byCanon.get(ident.canonPath) || (ident.devIno ? byDevIno.get(ident.devIno) : null);
    if (existing) {
      if (candidate.readOnly) existing.readOnly = true;
      continue;
    }
    const entry = {
      dataDir: candidate.dataDir,
      source: candidate.source,
      readOnly: candidate.readOnly,
      canonKey: ident.canonPath,
      ...(isExternalAcpSource(candidate.source)
        ? {
            detectedEmail: candidate.detectedEmail || '',
            quotaOverride: candidate.quotaOverride || '',
            sourceId: candidate.sourceId || '',
            sourceLabel: candidate.sourceLabel || ''
          }
        : {})
    };
    sources.push(entry);
    byKey.set(key, entry);
    byCanon.set(ident.canonPath, entry);
    if (ident.devIno) byDevIno.set(ident.devIno, entry);
  }
  return { sources, disabledExternalCacheDirs };
}

function resolveUsageDataSources(appDataDir, options = {}) {
  return resolveUsageDataSourcesWithMeta(appDataDir, options).sources;
}

export function resolveUsageDataDirs(appDataDir, options = {}) {
  return resolveUsageDataSources(appDataDir, options).map(({ dataDir }) => dataDir);
}

const DB_FILE_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_~-]{0,127}\.db$/;
const DB_CACHE_VERSION = 4;
const DB_CACHE_FLUSH_INTERVAL_MS = 300000;
const ARCHIVE_MEM_TTL_MS = 300000;
const ARCHIVE_FLUSH_INTERVAL_MS = 300000;
const DB_WRITE_CHUNK_FILES = 40;
const ARCHIVE_WRITE_CHUNK_RECORDS = 1000;

let cache;
const fileEventsCache = new Map();
let fileCacheKey = '';
const loadedDiskDirs = new Map();
const staleDiskCacheDirs = new Set();
const diskDirtyDirs = new Set();
const deferredFlushes = new Map();
const dbDirtySeq = new Map();
const diskFlushAt = new Map();
const lastSavedDbCache = new Map();
const persistedDbCache = new Map();
const persistedArchiveCache = new Map();
const archiveMemCache = new Map();
const dbWriteGen = new Map();
const dbWriteInFlight = new Map();
const dbWritePending = new Map();
const dbPostSyncReconcile = new Map();
const archiveWriteGen = new Map();
const archiveWriteInFlight = new Map();
const archiveWritePending = new Map();
const archivePostSyncReconcile = new Map();

function bumpGen(map, key) {
  const next = (map.get(key) || 0) + 1;
  map.set(key, next);
  return next;
}

function invalidateAllAsyncWrites() {
  cancelAllAnalyticsSqliteWrites();
  for (const dir of dbWriteGen.keys()) {
    if (dbWriteInFlight.has(dir)) bumpGen(dbWriteGen, dir);
    else dbWriteGen.delete(dir);
  }
  dbWritePending.clear();

  for (const dir of archiveWriteGen.keys()) {
    if (archiveWriteInFlight.has(dir)) bumpGen(archiveWriteGen, dir);
    else archiveWriteGen.delete(dir);
  }
  archiveWritePending.clear();
}

function markDbCacheDirty(dataDir) {
  diskDirtyDirs.add(dataDir);
  bumpGen(dbDirtySeq, dataDir);
}

function retryDbCacheWrite(dataDir) {
  // A competing commit can change the revision without changing mtime or size.
  loadedDiskDirs.delete(dataDir);
  markDbCacheDirty(dataDir);
}

function snapshotDbFiles(convDir, activeFileNames) {
  const snapshot = [];
  for (const name of activeFileNames) {
    const entry = fileEventsCache.get(join(convDir, name));
    if (entry) snapshot.push([name, entry]);
  }
  return snapshot;
}

function fileStamp(filePath) {
  try {
    const s = statSync(filePath);
    return `${s.mtimeMs}:${s.size}`;
  } catch {
    return '';
  }
}

function usageCacheDir(entry, primaryDir) {
  if (!entry.readOnly) {
    return join(entry.dataDir, 'plugin_data', 'agy-powertools');
  }
  const keyHash = createHash('sha256').update(entry.canonKey || usageDirKey(entry.dataDir)).digest('hex').slice(0, 16);
  return join(primaryDir, 'plugin_data', 'agy-powertools', 'external', keyHash);
}

function hydrateDbEventsEntries(entriesIterable, dataDir, convDir, source) {
  let needsRewrite = false;
  for (const [name, entry] of entriesIterable) {
    if (!DB_FILE_NAME_RE.test(name)) {
      needsRewrite = true;
      continue;
    }
    if (typeof entry?.stamp !== 'string' || !Array.isArray(entry?.events)) {
      needsRewrite = true;
      continue;
    }
    let valid = true;
    const events = [];
    for (const r of entry.events) {
      if (!r || typeof r !== 'object' || typeof r.id !== 'string' || r.conversationId !== name.slice(0, -3) || !Array.isArray(r.retryErrors)) {
        valid = false;
        break;
      }
      events.push(normalizeArchivedEvent(r, source));
    }
    if (!valid) {
      needsRewrite = true;
      continue;
    }
    if (entry.events.some(event => event.source !== source)) {
      if (!hasAnalyticsSqlite) staleDiskCacheDirs.add(dataDir);
      needsRewrite = true;
    }
    const normalizedStamp = entry.stamp.replace(/^(\d+(?:\.\d+)?:\d+\|)\d+(?:\.\d+)?:0$/, '$1');
    if (normalizedStamp !== entry.stamp || !sameCachedEvents(entry.events, events)) {
      needsRewrite = true;
    }
    fileEventsCache.set(join(convDir, name), { stamp: normalizedStamp, events });
  }
  return needsRewrite;
}

function fallbackJsonPath(path, useBackup = !hasAnalyticsSqlite) {
  const backup = path + '.migrated.bak';
  return useBackup && !existsSync(path) && existsSync(backup) ? backup : path;
}

function retainMigratedJson(path, stamp) {
  // A still-running older plugin may have published a newer file during a batch.
  if (stamp && fileStamp(path) === stamp) backupLegacyJson(path);
}

function loadDbEventsCache(dataDir, convDir, source, cacheDir) {
  const known = loadedDiskDirs.get(dataDir);
  if (known && (!hasAnalyticsSqlite || dbWriteInFlight.has(dataDir))) return true;
  const legacyPath = getDbEventsJsonPath(cacheDir);
  const legacyStamp = fileStamp(legacyPath);
  const sqlitePath = getDbEventsSqlitePath(cacheDir);
  const sqliteStamp = fileStamp(sqlitePath);
  if (known && known.sqliteStamp === sqliteStamp && known.legacyStamp === legacyStamp) return true;
  const loaded = readDbEventsSqlite(sqlitePath, DB_CACHE_VERSION);
  if (loaded.status === 'unavailable' || loaded.status === 'unsupported') return false;
  if (loaded.committedMap && loaded.status !== 'ok') staleDiskCacheDirs.add(dataDir);
  const readPath = fallbackJsonPath(legacyPath);
  if (legacyStamp || readPath !== legacyPath) {
    try {
      if (!lstatSync(readPath).isFile()) return false;
      const parsed = JSON.parse(readFileSync(readPath, 'utf8'));
      if (parsed?.version === DB_CACHE_VERSION && parsed.files && typeof parsed.files === 'object') {
        hydrateDbEventsEntries(Object.entries(parsed.files), dataDir, convDir, source);
      } else if (!hasAnalyticsSqlite) staleDiskCacheDirs.add(dataDir);
    } catch (err) {
      if (!(err instanceof SyntaxError)) return false;
      if (!hasAnalyticsSqlite) staleDiskCacheDirs.add(dataDir);
    }
    if (hasAnalyticsSqlite) markDbCacheDirty(dataDir);
  }
  if (loaded.status === 'ok') {
    staleDiskCacheDirs.delete(dataDir);
    persistedDbCache.set(sqlitePath, loaded.committedMap);
    if (hydrateDbEventsEntries(loaded.files, dataDir, convDir, source)) markDbCacheDirty(dataDir);
  } else {
    if (loaded.committedMap) persistedDbCache.set(sqlitePath, loaded.committedMap);
    else persistedDbCache.delete(sqlitePath);
  }
  loadedDiskDirs.set(dataDir, { sqliteStamp, legacyStamp });
  return true;
}

function dbWriteCommitted(dataDir, sqlitePath, legacyJsonPath, committedMap) {
  persistedDbCache.set(sqlitePath, committedMap);
  const known = loadedDiskDirs.get(dataDir);
  if (known) {
    retainMigratedJson(legacyJsonPath, known.legacyStamp);
    if (!existsSync(legacyJsonPath)) known.legacyStamp = '';
    known.sqliteStamp = fileStamp(sqlitePath);
  }
  staleDiskCacheDirs.delete(dataDir);
  diskFlushAt.set(dataDir, Date.now());
}

function saveDbEventsCache(dataDir, convDir, activeFileNames, cacheDir = join(dataDir, 'plugin_data', 'agy-powertools'), { allowWrite = true } = {}) {
  if (!allowWrite) return;
  const gen = bumpGen(dbWriteGen, dataDir);
  dbWritePending.delete(dataDir);
  const directory = cacheDir;
  if (hasAnalyticsSqlite) {
    const sqlitePath = getDbEventsSqlitePath(directory);
    const legacyJsonPath = getDbEventsJsonPath(directory);
    const snapshot = snapshotDbFiles(convDir, activeFileNames);
    const prevPersisted = persistedDbCache.get(sqlitePath) || null;
    const fullReplace = staleDiskCacheDirs.has(dataDir);
    try {
      const res = writeDbEventsSqliteSync(sqlitePath, DB_CACHE_VERSION, snapshot, prevPersisted, { fullReplace });
      dbWriteCommitted(dataDir, sqlitePath, legacyJsonPath, res.committedMap);
      diskDirtyDirs.delete(dataDir);
    } catch { retryDbCacheWrite(dataDir); }
    return;
  }
  const cachePath = getDbEventsJsonPath(directory);
  const files = {};
  for (const name of activeFileNames) {
    const entry = fileEventsCache.get(join(convDir, name));
    if (entry) files[name] = entry;
  }
  const serialized = JSON.stringify({ version: DB_CACHE_VERSION, files });
  if (existsSync(cachePath) && lastSavedDbCache.get(cachePath) === serialized) {
    diskDirtyDirs.delete(dataDir);
    staleDiskCacheDirs.delete(dataDir);
    diskFlushAt.set(dataDir, Date.now());
    if (dbWriteInFlight.has(dataDir)) {
      dbPostSyncReconcile.set(dataDir, { cachePath, serialized, gen });
    } else {
      dbPostSyncReconcile.delete(dataDir);
    }
    return;
  }
  try {
    atomicWriteFile(cachePath, serialized, { mode: 0o600, dirMode: 0o700 });
    lastSavedDbCache.set(cachePath, serialized);
    diskDirtyDirs.delete(dataDir);
    staleDiskCacheDirs.delete(dataDir);
    diskFlushAt.set(dataDir, Date.now());
    if (dbWriteInFlight.has(dataDir)) {
      dbPostSyncReconcile.set(dataDir, { cachePath, serialized, gen });
    } else {
      dbPostSyncReconcile.delete(dataDir);
    }
  } catch { /* Read-only profiles keep using in-memory cache. */ }
}

function scheduleDbEventsCacheWriteAsync(dataDir, snapshot, capturedDirtySeq = dbDirtySeq.get(dataDir), cacheDir = join(dataDir, 'plugin_data', 'agy-powertools')) {
  if (dbWriteInFlight.has(dataDir)) {
    dbWritePending.set(dataDir, { snapshot, capturedDirtySeq, cacheDir, expectedGen: dbWriteGen.get(dataDir) || 0 });
    return;
  }
  const gen = bumpGen(dbWriteGen, dataDir);
  if (hasAnalyticsSqlite) {
    const sqlitePath = getDbEventsSqlitePath(cacheDir);
    const legacyJsonPath = getDbEventsJsonPath(cacheDir);
    const task = (async () => {
      try {
        const prevPersisted = persistedDbCache.get(sqlitePath) || null;
        const fullReplace = staleDiskCacheDirs.has(dataDir);
        const res = await writeDbEventsSqliteAsync(sqlitePath, DB_CACHE_VERSION, snapshot, prevPersisted, {
          fullReplace,
          shouldAbort: () => dbWriteGen.get(dataDir) !== gen
        });
        if (!res.aborted && dbWriteGen.get(dataDir) === gen) {
          dbWriteCommitted(dataDir, sqlitePath, legacyJsonPath, res.committedMap);
          if (dbDirtySeq.get(dataDir) === capturedDirtySeq) diskDirtyDirs.delete(dataDir);
        }
      } catch {
        if (dbWriteGen.get(dataDir) === gen) retryDbCacheWrite(dataDir);
      } finally {
        if (dbWriteInFlight.get(dataDir) === task) dbWriteInFlight.delete(dataDir);
        const pending = dbWritePending.get(dataDir);
        if (pending) {
          dbWritePending.delete(dataDir);
          if (dbWriteGen.get(dataDir) === pending.expectedGen) {
            scheduleDbEventsCacheWriteAsync(dataDir, pending.snapshot, pending.capturedDirtySeq, pending.cacheDir);
          }
        }
      }
    })();
    dbWriteInFlight.set(dataDir, task);
    return;
  }
  const task = (async () => {
    let fh = null;
    let temp = '';
    let renamed = false;
    try {
      await new Promise(resolveImmediate => setImmediate(resolveImmediate));
      if (dbWriteGen.get(dataDir) !== gen) return;
      const directory = cacheDir;
      const cachePath = getDbEventsJsonPath(directory);
      temp = join(directory, `db-events-cache.${process.pid}.${randomUUID()}.tmp`);
      await fsp.mkdir(directory, { recursive: true, mode: 0o700 });
      if (dbWriteGen.get(dataDir) !== gen) return;
      fh = await fsp.open(temp, 'wx', 0o600);
      await fh.writeFile(`{"version":${DB_CACHE_VERSION},"files":{`);
      for (let i = 0; i < snapshot.length; i += DB_WRITE_CHUNK_FILES) {
        if (dbWriteGen.get(dataDir) !== gen) return;
        const end = Math.min(snapshot.length, i + DB_WRITE_CHUNK_FILES);
        let chunk = '';
        for (let j = i; j < end; j++) {
          const [name, entry] = snapshot[j];
          chunk += `${j > 0 ? ',' : ''}${JSON.stringify(name)}:${JSON.stringify(entry)}`;
        }
        if (chunk) await fh.writeFile(chunk);
        if (end < snapshot.length) {
          await new Promise(resolveImmediate => setImmediate(resolveImmediate));
        }
      }
      if (dbWriteGen.get(dataDir) !== gen) return;
      await fh.writeFile('}}');
      await fh.close();
      fh = null;
      if (dbWriteGen.get(dataDir) !== gen) return;
      const res = await atomicRenameAsync(temp, cachePath, {
        mode: 0o600,
        shouldAbort: () => dbWriteGen.get(dataDir) !== gen
      });
      renamed = res.renamed;
      if (renamed && dbWriteGen.get(dataDir) === gen) {
        lastSavedDbCache.delete(cachePath);
        if (dbDirtySeq.get(dataDir) === capturedDirtySeq) diskDirtyDirs.delete(dataDir);
        staleDiskCacheDirs.delete(dataDir);
        diskFlushAt.set(dataDir, Date.now());
      }
    } catch { /* Read-only profiles or deleted temp dirs keep using in-memory cache. */ }
    finally {
      if (fh) { try { await fh.close(); } catch {} }
      if (temp && !renamed) { try { await fsp.rm(temp, { force: true }); } catch {} }
      if (dbWriteInFlight.get(dataDir) === task) {
        dbWriteInFlight.delete(dataDir);
      }
      const reconcile = dbPostSyncReconcile.get(dataDir);
      if (reconcile) {
        dbPostSyncReconcile.delete(dataDir);
        if (renamed && reconcile.gen > gen && reconcile.cachePath) {
          try { atomicWriteFile(reconcile.cachePath, reconcile.serialized, { mode: 0o600, dirMode: 0o700 }); } catch {}
        }
      }
      const pending = dbWritePending.get(dataDir);
      if (pending) {
        dbWritePending.delete(dataDir);
        if (dbWriteGen.get(dataDir) === pending.expectedGen) {
          scheduleDbEventsCacheWriteAsync(dataDir, pending.snapshot, pending.capturedDirtySeq, pending.cacheDir);
        }
      }
    }
  })();
  dbWriteInFlight.set(dataDir, task);
}

function resolveArchiveStorage(cacheDir) {
  const sqlitePath = getUsageArchiveSqlitePath(cacheDir);
  const jsonPath = getUsageArchiveJsonPath(cacheDir);
  if (hasAnalyticsSqlite) {
    const sqliteStamp = fileStamp(sqlitePath);
    const jsonStamp = fileStamp(jsonPath);
    if (sqliteStamp) {
      const stamp = `sqlite:${sqliteStamp}` + (jsonStamp ? `|json:${jsonStamp}` : '');
      return { kind: 'sqlite', path: sqlitePath, stamp, sqlitePath, jsonPath, jsonStamp };
    }
    if (jsonStamp) {
      return { kind: 'legacy-json', path: jsonPath, stamp: `json:${jsonStamp}`, sqlitePath, jsonPath, jsonStamp };
    }
    return { kind: 'missing', path: sqlitePath, stamp: '', sqlitePath, jsonPath };
  }
  const path = fallbackJsonPath(jsonPath);
  return { kind: 'json', path, stamp: fileStamp(path), sqlitePath, jsonPath };
}

function scheduleUsageArchiveWriteAsync(dataDir, memKey, archivePath, records, legacyStamp = '') {
  if (archiveWriteInFlight.has(dataDir)) {
    archiveWritePending.set(dataDir, { memKey, archivePath, records, legacyStamp, expectedGen: archiveWriteGen.get(dataDir) || 0 });
    return;
  }
  const gen = bumpGen(archiveWriteGen, dataDir);
  if (hasAnalyticsSqlite && archivePath.endsWith('.sqlite')) {
    const task = (async () => {
      try {
        const prevMap = persistedArchiveCache.get(archivePath) || null;
        const res = await writeUsageArchiveSqliteAsync(archivePath, records, prevMap, {
          shouldAbort: () => archiveWriteGen.get(dataDir) !== gen
        });
        if (!res.aborted && archiveWriteGen.get(dataDir) === gen) {
          if (res.committedMap) persistedArchiveCache.set(archivePath, res.committedMap);
          const directory = dirname(archivePath);
          retainMigratedJson(getUsageArchiveJsonPath(directory), legacyStamp);
          const mem = archiveMemCache.get(memKey);
          if (mem) {
            const current = resolveArchiveStorage(directory);
            mem.stamp = current.stamp;
            // A later poll can replace the snapshot without scheduling another write yet.
            if (mem.allArchived === records) {
              mem.dirty = false;
              mem.lastFlushAt = Date.now();
            }
            if (current.jsonStamp && current.jsonStamp !== legacyStamp) mem.retryRead = true;
          }
        }
      } catch {
        const mem = archiveMemCache.get(memKey);
        if (mem && archiveWriteGen.get(dataDir) === gen) {
          mem.dirty = true;
          mem.retryRead = true;
        }
      } finally {
        if (archiveWriteInFlight.get(dataDir) === task) archiveWriteInFlight.delete(dataDir);
        const pending = archiveWritePending.get(dataDir);
        if (pending) {
          archiveWritePending.delete(dataDir);
          if (archiveWriteGen.get(dataDir) === pending.expectedGen) {
            scheduleUsageArchiveWriteAsync(dataDir, pending.memKey, pending.archivePath, pending.records, pending.legacyStamp);
          }
        }
      }
    })();
    archiveWriteInFlight.set(dataDir, task);
    return;
  }
  const directory = dirname(archivePath);
  const task = (async () => {
    let fh = null;
    let temp = '';
    let renamed = false;
    try {
      await new Promise(resolveImmediate => setImmediate(resolveImmediate));
      if (archiveWriteGen.get(dataDir) !== gen) return;
      temp = join(directory, `usage-history.${process.pid}.${randomUUID()}.tmp`);
      await fsp.mkdir(directory, { recursive: true, mode: 0o700 });
      if (archiveWriteGen.get(dataDir) !== gen) return;
      fh = await fsp.open(temp, 'wx', 0o600);
      await fh.writeFile('[');
      for (let i = 0; i < records.length; i += ARCHIVE_WRITE_CHUNK_RECORDS) {
        if (archiveWriteGen.get(dataDir) !== gen) return;
        const end = Math.min(records.length, i + ARCHIVE_WRITE_CHUNK_RECORDS);
        let chunk = '';
        for (let j = i; j < end; j++) {
          chunk += `${j > 0 ? ',' : ''}${JSON.stringify(records[j])}`;
        }
        if (chunk) await fh.writeFile(chunk);
        if (end < records.length) {
          await new Promise(resolveImmediate => setImmediate(resolveImmediate));
        }
      }
      if (archiveWriteGen.get(dataDir) !== gen) return;
      await fh.writeFile(']');
      await fh.close();
      fh = null;
      if (archiveWriteGen.get(dataDir) !== gen) return;
      const res = await atomicRenameAsync(temp, archivePath, {
        mode: 0o600,
        shouldAbort: () => archiveWriteGen.get(dataDir) !== gen
      });
      renamed = res.renamed;
      const mem = archiveMemCache.get(memKey);
      if (renamed && mem && archiveWriteGen.get(dataDir) === gen) {
        mem.stamp = fileStamp(archivePath);
      }
    } catch { /* Live statistics remain available on read-only profiles. */ }
    finally {
      if (fh) { try { await fh.close(); } catch {} }
      if (temp && !renamed) { try { await fsp.rm(temp, { force: true }); } catch {} }
      if (archiveWriteInFlight.get(dataDir) === task) {
        archiveWriteInFlight.delete(dataDir);
      }
      const reconcile = archivePostSyncReconcile.get(dataDir);
      if (reconcile) {
        archivePostSyncReconcile.delete(dataDir);
        if (renamed && reconcile.gen > gen && reconcile.archivePath) {
          try {
            atomicWriteFile(reconcile.archivePath, reconcile.serialized, { mode: 0o600, dirMode: 0o700 });
            const mem = archiveMemCache.get(reconcile.memKey);
            if (mem && archiveWriteGen.get(dataDir) === reconcile.gen) {
              mem.stamp = fileStamp(reconcile.archivePath);
            }
          } catch {}
        }
      }
      const pending = archiveWritePending.get(dataDir);
      if (pending) {
        archiveWritePending.delete(dataDir);
        if (archiveWriteGen.get(dataDir) === pending.expectedGen) {
          scheduleUsageArchiveWriteAsync(dataDir, pending.memKey, pending.archivePath, pending.records, pending.legacyStamp);
        }
      }
    }
  })();
  archiveWriteInFlight.set(dataDir, task);
}

export async function flushPendingAnalyticsWrites({ timeoutMs = 2000, flushDirty = false } = {}) {
  // At shutdown, also enqueue changes still inside the five-minute throttle window.
  if (flushDirty) {
    for (const [dataDir, { cacheDir, memKey, convDir, files }] of deferredFlushes) {
      const mem = archiveMemCache.get(memKey);
      if (mem?.dirty && !mem.retryRead) {
        scheduleUsageArchiveWriteAsync(dataDir, memKey, getUsageArchiveSqlitePath(cacheDir), mem.allArchived);
      }
      if (files && diskDirtyDirs.has(dataDir)) {
        scheduleDbEventsCacheWriteAsync(dataDir, snapshotDbFiles(convDir, files), dbDirtySeq.get(dataDir), cacheDir);
      }
    }
    deferredFlushes.clear();
  }
  const drain = async () => {
    while (dbWriteInFlight.size > 0 || archiveWriteInFlight.size > 0) {
      await Promise.allSettled([...dbWriteInFlight.values(), ...archiveWriteInFlight.values()]);
    }
  };
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    await drain();
    return;
  }
  let timer = null;
  let timedOut = false;
  try {
    await Promise.race([
      drain(),
      new Promise(resolve => {
        timer = setTimeout(() => { timedOut = true; resolve(); }, timeoutMs);
        timer.unref?.();
      })
    ]);
    if (timedOut && hasAnalyticsSqlite) {
      // Cancel queued snapshots too, or the old writer's finally block will restart them.
      invalidateAllAsyncWrites();
      for (const mem of archiveMemCache.values()) {
        if (archiveWriteInFlight.has(mem.dataDir)) {
          mem.dirty = true;
          mem.retryRead = true;
        }
      }
    }
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const ARCHIVE_RETENTION_MS = 90 * 86400000;
const ARCHIVE_MAX_REQUESTS = 20000;

function recordedExternalEmail(event) {
  return event?.externalEmailOverridden !== true && typeof event?.accountEmail === 'string'
    ? event.accountEmail.trim().toLowerCase()
    : '';
}

function withExternalEmail(event, email, overridden = false) {
  const next = { ...event };
  delete next.externalEmailOverridden;
  if (email) {
    next.accountEmail = email;
    delete next.unattributedExternal;
    if (overridden) next.externalEmailOverridden = true;
  } else {
    delete next.accountEmail;
    next.unattributedExternal = true;
  }
  return next;
}

function applyExternalEventAttribution(event, entry, previousEmail = '') {
  const email = recordedExternalEmail(event) || previousEmail || (entry.quotaOverride === '__none__' ? '' : entry.detectedEmail);
  const next = withExternalEmail({ ...event, source: entry.source }, email);
  const acpLabel = entry.source === 'acp' ? (entry.sourceLabel || event.acpLabel) : '';
  if (acpLabel) next.acpLabel = acpLabel;
  return next;
}

function externalEventForQuota(event, { quotaOverride } = {}, allowEmail) {
  if (!allowEmail || quotaOverride === '__none__') return withExternalEmail(event, '');
  if (quotaOverride) return withExternalEmail(event, quotaOverride, true);
  return event.externalEmailOverridden ? withExternalEmail(event, '') : event;
}

function normalizeArchivedEvent(record, source) {
  if (record.source !== source) record = { ...record, source };
  if (isExternalAcpSource(source)) {
    if (record.accountEmail && record.unattributedExternal) {
      const { unattributedExternal: _drop, ...clean } = record;
      record = clean;
    } else if (!record.accountEmail && record.unattributedExternal !== true) {
      record = { ...record, unattributedExternal: true };
    }
  }
  const isStreamTimed = record.tpsMode === 'stream' || (
    record.tpsMode == null &&
    record.tpsDurationMs != null &&
    record.streamingMs != null &&
    record.tpsDurationMs === record.streamingMs
  );
  if (!isStreamTimed) return record;
  const durationMs = record.durationMs != null
    ? record.durationMs
    : (record.ttftMs != null && record.streamingMs != null ? record.ttftMs + record.streamingMs : null);
  if (!isBufferedTailFlush(record.outputTokens, record.streamingMs, durationMs)) return record;
  const speed = resolveRequestSpeed({
    outputTokens: record.outputTokens,
    ttftMs: record.ttftMs,
    streamingMs: record.streamingMs,
    durationMs
  });
  return {
    ...record,
    durationMs: speed.durationMs,
    tpsDurationMs: speed.tpsDurationMs,
    tps: speed.tps,
    wholeTps: record.wholeTps ?? speed.wholeTps,
    tpsMode: speed.tpsMode
  };
}

function appendEvents(target, items) {
  for (const item of items) target.push(item);
}

function sameCachedEvents(prev, next) {
  if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) return false;
  for (let i = 0; i < next.length; i++) {
    if (!sameCachedEvent(prev[i], next[i])) return false;
  }
  return true;
}

function readArchivedEventsFile(archivePath, cutoff, source = 't3') {
  try {
    if (hasAnalyticsSqlite && archivePath.endsWith('.sqlite')) {
      const loaded = readUsageArchiveSqlite(archivePath);
      if (loaded.status !== 'ok') return [];
      return loaded.records
        .filter(r => r && typeof r.id === 'string' && typeof r.conversationId === 'string' && Array.isArray(r.retryErrors))
        .map(r => normalizeArchivedEvent(r, isExternalAcpSource(r.source) ? r.source : source))
        .filter(r => r.timestampMs >= cutoff);
    }
    if (!lstatSync(archivePath).isFile()) return [];
    const records = JSON.parse(readFileSync(archivePath, 'utf8'));
    if (!Array.isArray(records)) return [];
    return records
      .filter(r => r && typeof r.id === 'string' && typeof r.conversationId === 'string' && Array.isArray(r.retryErrors))
      .map(r => normalizeArchivedEvent(r, isExternalAcpSource(r.source) ? r.source : source))
      .filter(r => r.timestampMs >= cutoff);
  } catch {
    return [];
  }
}

function loadOrphanedExternalArchives(
  primaryDir,
  activeExternalCacheDirs,
  nowMs,
  force,
  {
    includeT3Acp = false,
    includeOrcaAcp = false,
    includeKettuAcp = false,
    includeExternalAcp = false,
    disabledExternalCacheDirs = new Set()
  } = {}
) {
  if (!primaryDir || (!includeT3Acp && !includeOrcaAcp && !includeKettuAcp && !includeExternalAcp)) return [];
  const externalRoot = join(primaryDir, 'plugin_data', 'agy-powertools', 'external');
  let entries = [];
  try {
    entries = readdirSync(externalRoot, { withFileTypes: true });
  } catch {
    return [];
  }
  const cutoff = nowMs - ARCHIVE_RETENTION_MS;
  const orphaned = [];
  for (const entry of entries.filter(e => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const extCacheDir = join(externalRoot, entry.name);
    const extCacheKey = usageDirKey(extCacheDir);
    if (activeExternalCacheDirs.has(extCacheKey) || disabledExternalCacheDirs.has(extCacheKey)) continue;
    const storage = resolveArchiveStorage(extCacheDir);
    const archivePath = storage.path;
    const archiveStamp = storage.stamp;
    if (!archiveStamp) continue;
    const memKey = `orphan:${extCacheDir}`;
    const memArchive = archiveMemCache.get(memKey);
    let events;
    if (!force && memArchive && memArchive.stamp === archiveStamp && nowMs - memArchive.at < ARCHIVE_MEM_TTL_MS) {
      events = memArchive.events.filter(r => r.timestampMs >= cutoff);
    } else {
      events = readArchivedEventsFile(archivePath, cutoff, 't3');
      if (storage.kind === 'sqlite' && storage.jsonStamp) {
        appendEvents(events, readArchivedEventsFile(storage.jsonPath, cutoff, 't3'));
      }
      archiveMemCache.set(memKey, { at: nowMs, stamp: archiveStamp, events });
    }
    for (const event of events) {
      if (
        (event.source === 't3' && (includeT3Acp || includeExternalAcp)) ||
        (event.source === 'orca' && (includeOrcaAcp || includeExternalAcp)) ||
        (event.source === 'kettu' && (includeKettuAcp || includeExternalAcp)) ||
        (event.source === 'acp' && includeExternalAcp)
      ) {
        orphaned.push(event);
      }
    }
  }
  return orphaned;
}

function mergeUsageArchive(dataDir, source, parsedIds, liveEvents, now, {
  force = false,
  dirChanged = false,
  dirDeleted = false,
  removedEvents = [],
  archiveDir,
  archiveStorage,
  memArchive,
  memKey,
  allowWrite = true,
  attributeExternalEvent
} = {}) {
  const directory = archiveDir || join(dataDir, 'plugin_data', 'agy-powertools');
  const storage = archiveStorage || resolveArchiveStorage(directory);
  const sqlitePath = storage.sqlitePath;
  const legacyJsonPath = storage.jsonPath;
  const resolvedMemKey = memKey || `${dataDir}\0${source}`;
  const currentStamp = storage.stamp;
  const cutoff = now - ARCHIVE_RETENTION_MS;
  const canReuseMem = !force && memArchive && !memArchive.retryRead &&
    (memArchive.stamp === currentStamp || archiveWriteInFlight.has(dataDir));
  let previous = '', archived = [], retryRead = false, needsRebuild = false;
  if (canReuseMem) {
    archived = memArchive.allArchived;
  } else {
    let readPath = storage.path;
    if (hasAnalyticsSqlite) {
      if (force) cancelAnalyticsSqliteWrite(sqlitePath);
      const loaded = readUsageArchiveSqlite(sqlitePath);
      needsRebuild = loaded.status !== 'ok';
      readPath = fallbackJsonPath(legacyJsonPath, needsRebuild);
      if (loaded.status === 'ok') {
        persistedArchiveCache.set(sqlitePath, loaded.committedMap);
        archived = loaded.records;
      } else {
        if (loaded.committedMap) persistedArchiveCache.set(sqlitePath, loaded.committedMap);
        else persistedArchiveCache.delete(sqlitePath);
        retryRead = loaded.status === 'unavailable' || loaded.status === 'unsupported';
        if (loaded.committedMap && !storage.jsonStamp && memArchive) archived = memArchive.allArchived;
      }
    }
    // A failed upgrade can leave both files, including an incomplete version-0 DB.
    // Keep history unique to either format, preferring committed SQLite values.
    if (storage.jsonStamp || storage.kind === 'json' || readPath !== legacyJsonPath) {
      try {
        if (!lstatSync(readPath).isFile()) throw new Error('Invalid archive path');
        previous = readFileSync(readPath, 'utf8');
        const records = JSON.parse(previous);
        if (Array.isArray(records)) archived = archived.concat(records);
      } catch (err) {
        if (err.code !== 'ENOENT' && !(err instanceof SyntaxError)) retryRead = true;
      }
    }
    if (memArchive && (retryRead || memArchive.dirty)) archived = archived.concat(memArchive.allArchived);
    archived = archived.filter(r => r && typeof r.id === 'string' && typeof r.conversationId === 'string' &&
      Array.isArray(r.retryErrors)).map(r => normalizeArchivedEvent(r, source));
  }
  // Forked conversations share request IDs. Deduplicate globally only in the dashboard.
  const seen = new Set();
  const records = [];
  let archiveAttributionChanged = false;
  for (const group of [liveEvents, removedEvents, archived]) {
    for (const r of group) {
      if (!Number.isFinite(r.timestampMs) || r.timestampMs < cutoff ||
          (group !== liveEvents && parsedIds.has(r.conversationId))) continue;
      const key = archiveRecordKey(r);
      if (seen.has(key)) continue;
      seen.add(key);
      const attributed = group !== liveEvents && attributeExternalEvent ? attributeExternalEvent(r) : r;
      if (attributed.accountEmail !== r.accountEmail || attributed.externalEmailOverridden !== r.externalEmailOverridden) {
        archiveAttributionChanged = true;
      }
      records.push(attributed);
    }
  }
  records.sort((a, b) => b.timestampMs - a.timestampMs);
  if (records.length > ARCHIVE_MAX_REQUESTS) records.length = ARCHIVE_MAX_REQUESTS;
  const retainedOut = records.filter(r => !parsedIds.has(r.conversationId));

  const mustSyncWrite = force || !currentStamp || dirDeleted || !canReuseMem || archiveAttributionChanged;
  const recordsChanged = !canReuseMem || dirChanged || dirDeleted || removedEvents.length > 0 ||
    archiveAttributionChanged || !sameCachedEvents(memArchive.allArchived, records);
  const archiveDirty = Boolean(memArchive?.dirty) || recordsChanged;
  let nextStamp = currentStamp;
  let nextFlushAt = memArchive?.lastFlushAt || 0;
  let nextDirty = false;
  if (hasAnalyticsSqlite) {
    const largeBuild = !force && !dirDeleted && (needsRebuild || !persistedArchiveCache.has(sqlitePath)) &&
      records.length > SQLITE_ASYNC_CHUNK_ROWS;
    if (retryRead || !allowWrite) {
      nextDirty = archiveDirty;
    } else if (mustSyncWrite && !largeBuild) {
      bumpGen(archiveWriteGen, dataDir);
      archiveWritePending.delete(dataDir);
      if (currentStamp || records.length) {
        try {
          const prevMap = persistedArchiveCache.get(sqlitePath) || null;
          const res = writeUsageArchiveSqliteSync(sqlitePath, records, prevMap, { mergeOnConflict: true });
          if (res.merged) retryRead = true;
          persistedArchiveCache.set(sqlitePath, res.committedMap);
          retainMigratedJson(legacyJsonPath, storage.jsonStamp);
          const current = resolveArchiveStorage(directory);
          nextStamp = current.stamp;
          if (current.jsonStamp && current.jsonStamp !== storage.jsonStamp) retryRead = true;
        } catch {
          nextDirty = true;
          retryRead = true;
        }
      }
      nextFlushAt = now;
    } else if (archiveDirty && (largeBuild || now - nextFlushAt >= ARCHIVE_FLUSH_INTERVAL_MS)) {
      nextFlushAt = now;
      scheduleUsageArchiveWriteAsync(dataDir, resolvedMemKey, sqlitePath, records, storage.jsonStamp);
    } else {
      nextDirty = archiveDirty;
    }
  } else if (allowWrite && mustSyncWrite) {
    const gen = bumpGen(archiveWriteGen, dataDir);
    archiveWritePending.delete(dataDir);
    const serialized = JSON.stringify(records);
    if ((previous || records.length) && previous !== serialized) {
      try {
        atomicWriteFile(legacyJsonPath, serialized, { mode: 0o600, dirMode: 0o700 });
        nextStamp = fileStamp(legacyJsonPath);
        nextFlushAt = now;
        if (archiveWriteInFlight.has(dataDir)) {
          archivePostSyncReconcile.set(dataDir, { archivePath: legacyJsonPath, serialized, gen, memKey: resolvedMemKey });
        } else {
          archivePostSyncReconcile.delete(dataDir);
        }
      } catch { /* Live statistics remain available on read-only profiles. */ }
    } else {
      nextFlushAt = now;
      if (previous && archiveWriteInFlight.has(dataDir)) {
        // An older rename may already be running even if the disk matches this snapshot now.
        archivePostSyncReconcile.set(dataDir, { archivePath: legacyJsonPath, serialized, gen, memKey: resolvedMemKey });
      }
    }
  } else if (allowWrite && archiveDirty && records.length > 0 && now - nextFlushAt >= ARCHIVE_FLUSH_INTERVAL_MS) {
    nextFlushAt = now;
    scheduleUsageArchiveWriteAsync(dataDir, resolvedMemKey, legacyJsonPath, records);
  } else {
    nextDirty = archiveDirty;
  }

  archiveMemCache.set(resolvedMemKey, {
    dataDir,
    at: now,
    stamp: nextStamp,
    events: retainedOut,
    allArchived: records,
    lastFlushAt: nextFlushAt,
    retryRead,
    dirty: nextDirty
  });
  return retainedOut;
}

// The installed sidecar may start before a renderer connects, or without one.
// Skip the scan on subsequent boots and leave empty profiles untouched.
export function warmAnalyticsCaches(appDataDir, settings = {}) {
  if (!hasAnalyticsSqlite || settings.enabled === false) return;
  const options = {
    includeCli: settings.includeCliUsage !== false,
    includeT3Acp: settings.includeT3Acp === true,
    includeOrcaAcp: settings.includeOrcaAcp === true,
    includeKettuAcp: settings.includeKettuAcp === true,
    includeExternalAcp: settings.includeExternalAcp === true,
    extraAcpDirs: settings.extraAcpDirs || [],
    disabledAcpSourceIds: settings.disabledAcpSourceIds || []
  };
  const sources = resolveUsageDataSources(appDataDir, options);
  if (!sources.length || sources[0].readOnly) return;
  const needsBuild = sources.some(entry => {
    const dir = usageCacheDir(entry, sources[0].dataDir);
    if (existsSync(getDbEventsJsonPath(dir)) || existsSync(getUsageArchiveJsonPath(dir))) return true;
    // SQLite may spill pages before committing a large first build.
    const ready = path => {
      try {
        const stat = lstatSync(path);
        return stat.isFile() && stat.size > 0 && !existsSync(path + '-journal');
      } catch { return false; }
    };
    if (ready(getDbEventsSqlitePath(dir)) && ready(getUsageArchiveSqlitePath(dir))) return false;
    try { return readdirSync(join(entry.dataDir, 'conversations')).some(name => DB_FILE_NAME_RE.test(name)); }
    catch { return false; }
  });
  if (needsBuild) usageDashboard(appDataDir, options);
}

export function usageDashboard(appDataDir, options = {}) {
  const force = options?.force === true;
  const refreshActive = options?.refreshActive === true;
  const cloudRequests = options?.cloudRequests;
  const ttlMs = Number.isFinite(options?.maxAgeMs) && options.maxAgeMs >= 0 ? options.maxAgeMs : DASHBOARD_CACHE_TTL_MS;
  const includeExternalAcp = options?.includeExternalAcp === true;
  const includeT3Acp = isT3AcpEnabled(options);
  const includeOrcaAcp = isOrcaAcpEnabled(options);
  const includeKettuAcp = isKettuAcpEnabled(options);
  const allowExternalEmail = options?.readExternalAcpEmail !== false;
  const { sources: dataSources, disabledExternalCacheDirs } = resolveUsageDataSourcesWithMeta(appDataDir, options);
  const primaryDir = dataSources[0]?.dataDir || '';
  const allowPrimaryDiskWrite = Boolean(primaryDir && !dataSources[0]?.readOnly);
  const cacheKey = JSON.stringify([
    dataSources,
    includeT3Acp,
    includeOrcaAcp,
    includeKettuAcp,
    includeExternalAcp,
    Array.isArray(options?.extraAcpDirs) ? options.extraAcpDirs : [],
    Array.isArray(options?.disabledAcpSourceIds) ? options.disabledAcpSourceIds : [],
    options?.externalAcpQuotaEmails && typeof options.externalAcpQuotaEmails === 'object' && !Array.isArray(options.externalAcpQuotaEmails)
      ? options.externalAcpQuotaEmails
      : {},
    allowExternalEmail
  ]);
  if (!force && !refreshActive && ttlMs > 0 && cache?.dir === cacheKey && cache.cloudRequests === cloudRequests && Date.now() - cache.at < ttlMs) return cache.value;
  const activeCutoff = Date.now() - ACTIVE_DB_AGE_MS;
  const sourceFilesKey = JSON.stringify(dataSources.map(({ dataDir, source, readOnly, canonKey }) => [dataDir, source, readOnly, canonKey]));
  if (fileCacheKey !== sourceFilesKey) {
    invalidateAllAsyncWrites();
    fileEventsCache.clear();
    loadedDiskDirs.clear();
    staleDiskCacheDirs.clear();
    diskDirtyDirs.clear();
    deferredFlushes.clear();
    dbDirtySeq.clear();
    diskFlushAt.clear();
    lastSavedDbCache.clear();
    persistedDbCache.clear();
    persistedArchiveCache.clear();
    archiveMemCache.clear();
    fileCacheKey = sourceFilesKey;
  }
  const activeFiles = new Set();
  const activeExternalCacheDirs = new Set();
  const seenDbCanonPaths = new Set();
  const seenDbDevInos = new Set();
  const unique = new Map();
  const archivedEvents = [];
  const parsedConversations = { app: new Set(), cli: new Set(), t3: new Set(), orca: new Set(), kettu: new Set(), acp: new Set() };
  const maxStageBytes = Number.isFinite(options?.maxStageBytes) && options.maxStageBytes >= 0
    ? options.maxStageBytes
    : DEFAULT_MAX_STAGE_SNAPSHOT_BYTES;
  const stageBudget = {
    remainingBytes: Number.isFinite(options?.maxTotalStageBytes) && options.maxTotalStageBytes >= 0
      ? options.maxTotalStageBytes
      : DEFAULT_MAX_SCAN_STAGE_BYTES
  };

  for (const entry of dataSources) {
    const { dataDir, source, readOnly } = entry;
    const isExternal = isExternalAcpSource(source);
    const preserveRecordedEmail = source === 'orca';
    const parsedIds = new Set();
    const liveEvents = [];
    const convDir = join(dataDir, 'conversations');
    const cacheDir = usageCacheDir(entry, primaryDir);
    const archiveStorage = resolveArchiveStorage(cacheDir);
    const archivePath = archiveStorage.path;
    const archiveStamp = archiveStorage.stamp;
    const archiveMemKey = `${dataDir}\0${source}`;
    const memArchive = archiveMemCache.get(archiveMemKey);
    let archivedEmails;
    const archivedEmail = event => {
      if (!archivedEmails) {
        const records = memArchive?.stamp === archiveStamp
          ? memArchive.allArchived
          : readArchivedEventsFile(archivePath, Date.now() - ARCHIVE_RETENTION_MS, source);
        archivedEmails = new Map(records.map(record => [`${record.conversationId}\0${record.id}`, recordedExternalEmail(record)]));
      }
      return archivedEmails.get(`${event.conversationId}\0${event.id}`);
    };
    let allowWrite = readOnly ? allowPrimaryDiskWrite : true;
    if (readOnly) {
      activeExternalCacheDirs.add(usageDirKey(cacheDir));
    }
    const dbCacheReady = loadDbEventsCache(dataDir, convDir, source, cacheDir);
    let entries = [];
    try { entries = readdirSync(convDir); } catch (err) {
      // Access denied is not evidence that every conversation has been deleted.
      if (err.code !== 'ENOENT') {
        allowWrite = false;
        loadedDiskDirs.delete(dataDir);
      }
    }
    const files = entries.filter(name => DB_FILE_NAME_RE.test(name));
    const cacheableFiles = [];
    let dirChanged = false, dirParsedCount = 0;
    const dirActiveFiles = new Set();
    for (const file of files) {
      const databasePath = join(convDir, file);
      const dbId = canonicalPathIdentity(databasePath);
      if (!dbId.isFile) continue;
      if (seenDbCanonPaths.has(dbId.canonPath) || (dbId.devIno && seenDbDevInos.has(dbId.devIno))) {
        continue;
      }
      seenDbCanonPaths.add(dbId.canonPath);
      if (dbId.devIno) seenDbDevInos.add(dbId.devIno);

      activeFiles.add(databasePath);
      dirActiveFiles.add(databasePath);
      const id = file.slice(0, -3);
      const mainStamp = fileStamp(databasePath);
      const walStamp = walFileStamp(`${databasePath}-wal`);
      const stamp = walStamp === null ? null : `${mainStamp}|${walStamp}`;
      const refreshDb = refreshActive && (Boolean(walStamp) || Number.parseFloat(mainStamp) >= activeCutoff);
      const cached = fileEventsCache.get(databasePath);
      const cacheMiss = stamp === null || cached?.stamp !== stamp;
      let events = cached?.events;
      let effectiveStamp = stamp;
      if (force || cacheMiss || refreshDb) {
        const db = readDatabase(dataDir, id, {
          force: force || refreshDb || stamp === null,
          walStamp,
          noSidecarWrites: readOnly,
          ...(readOnly ? { maxStageBytes, stageBudget } : {})
        });
        if (db) {
          const previousEmails = preserveRecordedEmail ? new Map(cached?.events.map(event => [event.id, recordedExternalEmail(event)])) : null;
          events = requestEvents(db, id, undefined, undefined, { source, sourceLabel: entry.sourceLabel || '' }).map(event => (
            isExternal
              ? applyExternalEventAttribution(event, entry, previousEmails && (previousEmails.get(event.id) || archivedEmail(event)))
              : { ...event, source }
          ));
          effectiveStamp = 'snapshotStamp' in db ? db.snapshotStamp : stamp;
          const unchangedEvents = !force && sameCachedEvents(cached?.events, events);
          if (unchangedEvents) events = cached.events;
          if (effectiveStamp !== null) {
            if (!unchangedEvents) {
              fileEventsCache.set(databasePath, { stamp: effectiveStamp, events });
              dirChanged = true;
              dirParsedCount++;
            } else if (cached?.stamp !== effectiveStamp) {
              // Keep the latest WAL stamp in memory so idle polls skip re-parsing without dirtying disk cache.
              fileEventsCache.set(databasePath, { stamp: effectiveStamp, events });
            }
          }
        } else if (force || cacheMiss) continue;
      }
      if (effectiveStamp !== null) cacheableFiles.push(file);
      parsedIds.add(id);
      (parsedConversations[source] || (parsedConversations[source] = new Set())).add(id);
      const attributedEvents = isExternal
        ? events.map(event => applyExternalEventAttribution(event, entry, preserveRecordedEmail && !recordedExternalEmail(event) && archivedEmail(event)))
        : events;
      if (isExternal && effectiveStamp !== null && !sameCachedEvents(events, attributedEvents)) {
        fileEventsCache.set(databasePath, { stamp: effectiveStamp, events: attributedEvents });
        dirChanged = true;
      }
      for (const normalizedEvent of attributedEvents) {
        liveEvents.push(normalizedEvent);
        if (!unique.has(normalizedEvent.id)) {
          unique.set(normalizedEvent.id, isExternal ? externalEventForQuota(normalizedEvent, entry, allowExternalEmail) : normalizedEvent);
        }
      }
    }
    const dirPrefix = convDir.endsWith(sep) ? convDir : convDir + sep;
    let dirDeleted = false;
    const removedEvents = [];
    for (const cachedPath of fileEventsCache.keys()) {
      if (cachedPath.startsWith(dirPrefix) && !dirActiveFiles.has(cachedPath)) {
        const dropped = fileEventsCache.get(cachedPath);
        if (dropped?.events?.length) appendEvents(removedEvents, dropped.events);
        fileEventsCache.delete(cachedPath);
        dirChanged = true;
        dirDeleted = true;
      }
    }
    if (dirChanged) markDbCacheDirty(dataDir);
    const nowMs = Date.now();
    let dirArchived;
    const detectedEmail = entry.quotaOverride === '__none__' ? '' : entry.detectedEmail;
    const detectionChanged = isExternal && memArchive?.detectedEmail !== detectedEmail;
    const archiveHasExpired = Boolean(
      memArchive?.allArchived?.length &&
      memArchive.allArchived[memArchive.allArchived.length - 1].timestampMs < nowMs - ARCHIVE_RETENTION_MS
    );
    const archiveFlushDue = Boolean(
      allowWrite && memArchive?.dirty && nowMs - (memArchive.lastFlushAt || 0) >= ARCHIVE_FLUSH_INTERVAL_MS
    );
    if (!force && !dirChanged && !detectionChanged && !archiveHasExpired && !archiveFlushDue && memArchive && !memArchive.retryRead &&
        (memArchive.stamp === archiveStamp || archiveWriteInFlight.has(dataDir))) {
      memArchive.at = nowMs;
      dirArchived = memArchive.events;
    } else {
      dirArchived = mergeUsageArchive(dataDir, source, parsedIds, liveEvents, nowMs, {
        force,
        dirChanged,
        dirDeleted,
        removedEvents,
        archiveDir: cacheDir,
        archiveStorage,
        memArchive,
        memKey: archiveMemKey,
        allowWrite,
        attributeExternalEvent: isExternal ? event => applyExternalEventAttribution(event, entry) : undefined
      });
      if (isExternal) archiveMemCache.get(archiveMemKey).detectedEmail = detectedEmail;
    }
    const normalizedDirArchived = isExternal
      ? dirArchived.map(event => externalEventForQuota(event, entry, allowExternalEmail))
      : dirArchived;
    appendEvents(archivedEvents, normalizedDirArchived);
    const dbCachePath = hasAnalyticsSqlite ? getDbEventsSqlitePath(cacheDir) : getDbEventsJsonPath(cacheDir);
    const legacyDbJsonPath = hasAnalyticsSqlite ? getDbEventsJsonPath(cacheDir) : '';
    const dbCacheExists = existsSync(dbCachePath);
    const legacyDbJsonExists = Boolean(legacyDbJsonPath && existsSync(legacyDbJsonPath));
    const mustSyncDbCache = force || files.length === 0 || !dbCacheExists || legacyDbJsonExists || staleDiskCacheDirs.has(dataDir);
    const flushDue = dirParsedCount >= 10 || nowMs - (diskFlushAt.get(dataDir) || 0) >= DB_CACHE_FLUSH_INTERVAL_MS;
    const needsDbWrite = diskDirtyDirs.has(dataDir) || (!dbCacheExists && files.length > 0) || legacyDbJsonExists || staleDiskCacheDirs.has(dataDir);
    const archive = archiveMemCache.get(archiveMemKey);
    const canSaveDb = allowWrite && dbCacheReady && !archive?.retryRead && needsDbWrite &&
      (files.length > 0 || dbCacheExists || legacyDbJsonExists);
    const writeNow = canSaveDb && (mustSyncDbCache || flushDue);
    if (writeNow) {
      const largeBuild = hasAnalyticsSqlite && !force && !dirDeleted && mustSyncDbCache &&
        cacheableFiles.reduce((n, name) => n + fileEventsCache.get(join(convDir, name)).events.length, 0) > SQLITE_ASYNC_CHUNK_ROWS;
      if (mustSyncDbCache && !largeBuild) {
        saveDbEventsCache(dataDir, convDir, cacheableFiles, cacheDir, { allowWrite });
      } else {
        scheduleDbEventsCacheWriteAsync(dataDir, snapshotDbFiles(convDir, cacheableFiles), dbDirtySeq.get(dataDir), cacheDir);
      }
    }
    if (hasAnalyticsSqlite && allowWrite && (archive?.dirty || (canSaveDb && !writeNow))) {
      deferredFlushes.set(dataDir, { cacheDir, memKey: archiveMemKey, convDir, files: canSaveDb && !writeNow ? cacheableFiles : null });
    } else {
      deferredFlushes.delete(dataDir);
    }
  }
  if (includeT3Acp || includeOrcaAcp || includeKettuAcp || includeExternalAcp) {
    const orphaned = loadOrphanedExternalArchives(primaryDir, activeExternalCacheDirs, Date.now(), force, {
      includeT3Acp,
      includeOrcaAcp,
      includeKettuAcp,
      includeExternalAcp,
      disabledExternalCacheDirs
    });
    appendEvents(archivedEvents, orphaned.map(event => externalEventForQuota(event, undefined, allowExternalEmail)));
  }
  for (const event of archivedEvents) {
    const sourceSet = parsedConversations[event.source || 'app'];
    if ((!sourceSet || !sourceSet.has(event.conversationId)) && !unique.has(event.id)) unique.set(event.id, event);
  }
  for (const event of cloudRequests || []) unique.set(event.id, event);
  for (const cachedPath of fileEventsCache.keys()) {
    if (!activeFiles.has(cachedPath)) fileEventsCache.delete(cachedPath);
  }
  // Compare after maintenance, in insertion order so timestamp ties stay stable.
  const sequence = [...unique.values()];
  if (!force && !refreshActive && cache?.dir === cacheKey && sameCachedEvents(cache.sequence, sequence)) {
    cache.at = Date.now();
    cache.cloudRequests = cloudRequests;
    return cache.value;
  }
  const requests = sequence.slice().sort((a,b) => (b.timestampMs || 0) - (a.timestampMs || 0));
  const days = new Map();
  for (const r of requests) {
    if (!r.timestampMs) continue;
    const date = new Date(r.timestampMs);
    const key = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
    if (!days.has(key)) days.set(key, { date: key, requests: 0, tokens: 0 });
    const day = days.get(key); day.requests++; day.tokens += r.inputTokens + r.cacheReadTokens + r.outputTokens;
  }
  const errors=requests.flatMap(r=>[...(r.error?[r]:[]),...requestRetryErrors(r).map((error,index)=>({...r,id:`${r.id}:retry:${index}`,status:'error',error}))]);
  const value = { requests, totalRequests: requests.length, errors, totalErrors:errors.length, days:[...days.values()], updatedAtMs:Date.now() };
  cache = { dir: cacheKey, cloudRequests, sequence, at: Date.now(), value }; return value;
}
