import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { atomicWriteJson } from './atomic-fs.mjs';

export const COMPOSER_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const COMPOSER_DRAFT_MAX_ENTRIES = 30;
export const COMPOSER_DRAFT_MAX_CHARS = 65536;
const COMPOSER_DRAFT_SCOPE_RE = /^(?:conv:[a-zA-Z0-9_~-]{1,128}|path:\/[^\s\0]{0,160}|root)$/;
const READ_ERROR = Object.freeze({ ok: false, code: 'read-failed', error: '无法读取草稿缓存' });
const WRITE_ERROR = Object.freeze({ ok: false, code: 'write-failed', error: '无法写入草稿缓存' });

export function normalizeDraftScopeKey(raw) {
  const clean = typeof raw === 'string' ? raw.trim() : '';
  return COMPOSER_DRAFT_SCOPE_RE.test(clean) ? clean : '';
}

export function normalizeDraftText(raw) {
  if (typeof raw !== 'string') return '';
  const normalized = raw.replace(/\r\n?/g, '\n');
  return normalized.trim() ? normalized : '';
}

export function pruneComposerDrafts(
  raw,
  {
    nowMs = Date.now(),
    ttlMs = COMPOSER_DRAFT_TTL_MS,
    maxEntries = COMPOSER_DRAFT_MAX_ENTRIES,
    maxChars = COMPOSER_DRAFT_MAX_CHARS
  } = {}
) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const source = raw.drafts && typeof raw.drafts === 'object' && !Array.isArray(raw.drafts) ? raw.drafts : raw;
  const entries = [];
  for (const [rawKey, item] of Object.entries(source)) {
    const scopeKey = normalizeDraftScopeKey(rawKey);
    if (!scopeKey || !item || typeof item !== 'object') continue;
    const text = normalizeDraftText(item.text);
    if (!text || text.length > maxChars) continue;
    const atMs = Number(item.atMs);
    if (!Number.isFinite(atMs) || atMs <= 0) continue;
    if (nowMs - atMs > ttlMs) continue;
    entries.push([scopeKey, { text, atMs, ...(item.unconfirmed === true && { unconfirmed: true }) }]);
  }
  entries.sort((a, b) => b[1].atMs - a[1].atMs);
  const limited = entries.slice(0, Math.max(1, maxEntries));
  return Object.fromEntries(limited);
}

export function createComposerDraftsStore(
  dataDir = join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'agy-powertools'),
  {
    now = () => Date.now(),
    ttlMs = COMPOSER_DRAFT_TTL_MS,
    maxEntries = COMPOSER_DRAFT_MAX_ENTRIES,
    maxChars = COMPOSER_DRAFT_MAX_CHARS
  } = {}
) {
  const draftsFile = join(dataDir, 'composer-drafts.json');

  function readState() {
    try {
      const parsed = JSON.parse(readFileSync(draftsFile, 'utf8'));
      const nowMs = now();
      const drafts = pruneComposerDrafts(parsed, { nowMs, ttlMs, maxEntries, maxChars });
      const tombstones = {};
      for (const [key, atMs] of Object.entries(parsed?.tombstones || {})) {
        if (!normalizeDraftScopeKey(key) || !Number.isFinite(atMs) || atMs <= 0 || nowMs - atMs > ttlMs) continue;
        tombstones[key] = atMs;
        if (drafts[key]?.atMs <= atMs) delete drafts[key];
      }
      return { drafts, tombstones };
    } catch (error) {
      if (error.code === 'ENOENT' || error instanceof SyntaxError) return { drafts: {}, tombstones: {} };
      return null;
    }
  }

  function writeState(state) {
    try {
      atomicWriteJson(draftsFile, { version: 2, ...state }, { mode: 0o600, dirMode: 0o700 });
      return { ok: true, ...state };
    } catch {
      return WRITE_ERROR;
    }
  }

  function snapshot() {
    return readState() ?? { drafts: {}, tombstones: {} };
  }

  function operationTime(rawAtMs, nowMs, latest) {
    const candidate = Number(rawAtMs);
    return Number.isFinite(candidate) && candidate > 0 ? Math.min(candidate, nowMs + 60_000) : Math.max(nowMs, latest + 1);
  }

  function remove(rawScopeKey, rawAtMs) {
    const scopeKey = normalizeDraftScopeKey(rawScopeKey);
    if (!scopeKey) return { ok: false, code: 'invalid-scope', error: '草稿作用域无效' };
    const state = readState();
    if (!state) return READ_ERROR;
    const { drafts, tombstones } = state;
    const atMs = operationTime(rawAtMs, now(), Math.max(drafts[scopeKey]?.atMs || 0, tombstones[scopeKey] || 0));
    if (drafts[scopeKey]?.atMs > atMs || tombstones[scopeKey] >= atMs) {
      return { ok: true, unchanged: true, removed: false, ...state };
    }
    const removed = Object.hasOwn(drafts, scopeKey);
    delete drafts[scopeKey];
    tombstones[scopeKey] = atMs;
    const saved = writeState(state);
    return saved.ok ? { ...saved, removed } : saved;
  }

  function set(rawScopeKey, rawText, rawAtMs, unconfirmed = false) {
    const scopeKey = normalizeDraftScopeKey(rawScopeKey);
    if (!scopeKey) return { ok: false, code: 'invalid-scope', error: '草稿作用域无效' };
    const text = normalizeDraftText(rawText);
    if (!text) return remove(scopeKey, rawAtMs);
    if (text.length > maxChars) {
      return { ok: false, code: 'too-large', error: `草稿长度超过上限（${maxChars} 字符）` };
    }
    const state = readState();
    if (!state) return READ_ERROR;
    const { drafts, tombstones } = state;
    const nowMs = now();
    const existing = drafts[scopeKey];
    const atMs = operationTime(rawAtMs, nowMs, Math.max(existing?.atMs || 0, tombstones[scopeKey] || 0));
    const markUnconfirmed = unconfirmed === true && existing?.text === text && !existing.unconfirmed;
    if (tombstones[scopeKey] >= atMs || existing?.atMs > atMs || (existing?.atMs === atMs && !markUnconfirmed)) {
      return { ok: true, unchanged: true, ...state };
    }
    drafts[scopeKey] = { text, atMs, unconfirmed };
    state.drafts = pruneComposerDrafts(drafts, { nowMs, ttlMs, maxEntries, maxChars });
    const saved = writeState(state);
    return saved.ok ? { ...saved, scopeKey, entry: state.drafts[scopeKey] || null } : saved;
  }

  return {
    filePath: draftsFile,
    snapshot,
    list: () => snapshot().drafts,
    set,
    remove
  };
}
