import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, unlinkSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { atomicWriteFile, atomicWriteJson } from './atomic-fs.mjs';
import {
  BUILTIN_CSS_THEME_IDS, CUSTOM_CSS_MAX_BYTES, customCssThemePath, customCssThemesDir,
  customCssThemesIndexPath, listCustomCssThemes, loadThemeCss, syncCustomCssThemes, THEME_INDEX_MAX_BYTES
} from './custom-css-themes.mjs';
import { DEFAULT_SETTINGS, SETTINGS_IMPORT_MAX_BYTES, WEBDAV_AUTO_SYNC_MODES, WEBDAV_DEFAULTS, WEBDAV_PROVIDERS } from './settings.mjs';
import { createS3Client, s3Endpoint } from './s3-client.mjs';
import { createWebdavClient, webdavEndpoint, webdavError } from './webdav-client.mjs';
import { readWebdavLocalFile } from './webdav-local.mjs';
import {
  decodeWebdavSnapshot, decodeWebdavUsageArchive, encodeWebdavSnapshot, encodeWebdavUsageArchive,
  hashWebdav, I18N_MAX_BYTES, portableSettings, sameWebdavValue, scanWebdavText, SECTIONS,
  validateWebdavAccounts, validateWebdavCss, validateWebdavI18n
} from './webdav-snapshot.mjs';

const CONFIG_KEYS = Object.keys(WEBDAV_DEFAULTS);
const SNAPSHOT_FILE_RE = /^agy-v1-([0-9a-f]{64})-([a-z0-9][a-z0-9-]{0,31})\.json\.gz$/;
const SAFE_ERROR_CODE_RE = /^webdav[A-Za-z0-9_-]{1,48}$/;
const STATE_DEFAULTS = Object.freeze({
  lastSyncAt: null,
  lastSyncTrigger: '',
  lastConfigUploadAt: null,
  lastUsageSyncAt: null,
  lastUsagePeers: 0,
  lastError: null,
  lastPruned: 0,
  lastUsageContentSig: '',
  remoteUsageStamps: {}
});
const PREVIEW_TTL = 5 * 60_000;
const defaultOwner = Symbol('webdavOwner');
const configOf = settings => Object.fromEntries(CONFIG_KEYS.map(key => [key, settings[key]]));
const enabled = settings => settings.enabled && settings.updateChannel === 'beta' && settings.webdavEnabled;
const isSafeWebdavErrorCode = value => typeof value === 'string' && SAFE_ERROR_CODE_RE.test(value);
const normalizeErrorCode = error => isSafeWebdavErrorCode(error?.code) ? error.code : 'webdavSyncFailed';
const normalizeStoredError = value => value == null || value === '' ? null : (isSafeWebdavErrorCode(value) ? value : 'webdavSyncFailed');
const changedKeys = (before, after) => [...new Set([...Object.keys(before), ...Object.keys(after)])]
  .filter(key => !sameWebdavValue(before[key], after[key])).sort();
const indexed = rows => Object.fromEntries(rows.map(row => [row.id, row]));

function mergeAccounts(before, incoming) {
  const remote = indexed(incoming);
  const local = indexed(before);
  const matched = incoming.filter(row => Object.hasOwn(local, row.id));
  let index = 0;
  return before.map(row => Object.hasOwn(remote, row.id) ? matched[index++] : row);
}

function planRestore(before, incoming, mode) {
  const after = {};
  const diff = {};
  const merge = mode === 'merge';
  if (incoming.settings) {
    const defaults = portableSettings(DEFAULT_SETTINGS);
    after.settings = { ...(merge ? before.settings : defaults), ...incoming.settings };
    if (before.localFont) after.settings.customFont = before.settings.customFont;
    if (before.localCodeFont) after.settings.customCodeFont = before.settings.customCodeFont;
  }
  if (incoming.css) {
    const themes = merge ? { ...indexed(before.css.themes), ...indexed(incoming.css.themes) } : indexed(incoming.css.themes);
    after.css = validateWebdavCss({ custom: merge && !incoming.css.custom ? before.css.custom : incoming.css.custom, themes: Object.values(themes) }, { scan: false });
    diff.css = { custom: before.css.custom !== after.css.custom, themes: changedKeys(indexed(before.css.themes), indexed(after.css.themes)) };
    const active = after.settings?.customCssTheme ?? before.activeTheme;
    if (!BUILTIN_CSS_THEME_IDS.includes(active) && !Object.hasOwn(themes, active)) {
      after.settings = { ...(after.settings ?? before.settings), customCssTheme: DEFAULT_SETTINGS.customCssTheme };
    }
  } else if (after.settings && !before.themeIds.includes(after.settings.customCssTheme)) {
    after.settings.customCssTheme = before.activeTheme;
  }
  if (after.settings) diff.settings = changedKeys(before.settings, after.settings);
  if (incoming.i18n) {
    const languageKeys = new Set([...Object.keys(before.i18n), ...Object.keys(incoming.i18n)]);
    const dictionary = Object.fromEntries([...languageKeys].map(language => [language, merge
      ? { ...before.i18n[language], ...incoming.i18n[language] }
      : incoming.i18n[language] ?? {}]));
    after.i18n = validateWebdavI18n(dictionary, { scan: false });
    diff.i18n = Object.fromEntries([...languageKeys].map(language => [language, changedKeys(before.i18n[language] ?? {}, after.i18n[language] ?? {})]).filter(([, keys]) => keys.length));
  }
  if (incoming.accounts) {
    after.accounts = mergeAccounts(before.accounts, incoming.accounts);
    const old = indexed(before.accounts);
    diff.accounts = after.accounts.flatMap((row, index) => {
      const fields = changedKeys(old[row.id], row);
      if (before.accounts[index].id !== row.id) fields.push('order');
      return fields.length ? [{ id: row.id, fields }] : [];
    });
  }
  return { after, diff };
}

export function createWebdavSync({
  dataDir, settings, accounts, keyring, fetchImpl, now = Date.now, device = hostname(),
  usageSync = null, getUsageExportContext = null, onUsageSynced = null
}) {
  const deviceName = device.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'device';
  const i18nPath = join(dataDir, 'custom-i18n.json');
  const statePath = join(dataDir, 'webdav-sync-state.json');
  const localUsagePeerDir = join(dataDir, 'sync-peers');
  let tail = Promise.resolve();
  let listing = new Map();
  let credentialStatus = null;
  let pendingStatus = null;
  let syncState = null;
  let stateLoaded = false;
  let autoStarted = false;
  let autoRunning = false;
  let autoOptions = null;
  let autoTimers = [];
  const previews = new Map();
  const serialize = action => {
    const result = tail.then(action);
    tail = result.catch(() => {});
    return result;
  };
  const peekSettings = () => typeof settings?.peek === 'function' ? settings.peek() : settings?.get?.() ?? {};
  const invalidate = () => { listing = new Map(); previews.clear(); };
  const gate = () => {
    const current = peekSettings();
    if (!enabled(current)) throw webdavError('webdavDisabled');
    return current;
  };

  function loadState() {
    if (stateLoaded) return syncState;
    stateLoaded = true;
    try {
      const parsed = JSON.parse(readFileSync(statePath, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        syncState = {
          ...STATE_DEFAULTS,
          ...parsed,
          lastError: normalizeStoredError(parsed.lastError),
          remoteUsageStamps: parsed.remoteUsageStamps && typeof parsed.remoteUsageStamps === 'object' ? parsed.remoteUsageStamps : {}
        };
      }
    } catch { /* A missing or unreadable state file is equivalent to no recorded sync. */ }
    return syncState;
  }

  function publicState() {
    if (!syncState) return null;
    const { lastUsageContentSig: _contentSig, remoteUsageStamps: _stamps, ...published } = syncState;
    return published;
  }

  function persistState() {
    syncState ??= { ...STATE_DEFAULTS, remoteUsageStamps: {} };
    atomicWriteJson(statePath, syncState, { mode: 0o600 });
  }

  function recordError(error) {
    syncState = { ...(loadState() ?? STATE_DEFAULTS), lastError: normalizeErrorCode(error) };
    try { persistState(); } catch { /* Preserve the original synchronization failure. */ }
  }

  function hasLocalUsagePeer(deviceId) {
    if (typeof deviceId !== 'string' || !deviceId || /[\\/]/.test(deviceId) || deviceId.includes('..')) return false;
    try {
      const stat = lstatSync(join(localUsagePeerDir, `webdav-${deviceId}.json`), { throwIfNoEntry: false });
      return Boolean(stat?.isFile() && !stat.isSymbolicLink() && stat.size > 0);
    } catch {
      return false;
    }
  }

  async function passwordOp(method, origin, value) {
    try { return await keyring[method](origin, value); } catch { throw webdavError('webdavKeyring'); }
  }

  async function deletePassword(origin) {
    credentialStatus = null;
    const existing = await passwordOp('read', origin);
    if (existing) await passwordOp('delete', origin);
    if (existing && await passwordOp('read', origin)) throw webdavError('webdavKeyring');
    return existing;
  }

  const isS3Provider = config => config.webdavProvider === 's3';
  const isConfigured = config => isS3Provider(config)
    ? Boolean(config.s3Endpoint && config.s3Bucket)
    : Boolean(config.webdavUrl);

  function parseS3Credentials(raw) {
    if (!raw) return { accessKeyId: '', secretAccessKey: '' };
    try {
      const parsed = JSON.parse(raw);
      const accessKeyId = typeof parsed?.accessKeyId === 'string' ? parsed.accessKeyId.trim() : '';
      const secretAccessKey = typeof parsed?.secretAccessKey === 'string' ? parsed.secretAccessKey : '';
      if (!accessKeyId || !secretAccessKey || /[\x00-\x1f\x7f]/.test(accessKeyId) || /[\x00-\x1f\x7f]/.test(secretAccessKey)) {
        throw new Error();
      }
      return { accessKeyId, secretAccessKey };
    } catch {
      throw webdavError('webdavAuth');
    }
  }

  function webdavKeyScope(config) {
    try { return config.webdavUrl ? webdavEndpoint(config.webdavUrl).origin : ''; }
    catch { return ''; }
  }

  function s3KeyScope(config) {
    try {
      if (!config.s3Endpoint || !config.s3Bucket) return '';
      return s3Endpoint({
        endpoint: config.s3Endpoint,
        bucket: config.s3Bucket,
        region: config.s3Region || 'auto',
        prefix: config.s3Prefix || '',
        pathStyle: typeof config.s3PathStyle === 'boolean' ? config.s3PathStyle : true
      }).keyScope;
    } catch {
      return '';
    }
  }

  function resolveTarget(config) {
    if (isS3Provider(config)) {
      return s3Endpoint({
        endpoint: config.s3Endpoint,
        bucket: config.s3Bucket,
        region: config.s3Region || 'auto',
        prefix: config.s3Prefix || '',
        pathStyle: config.s3PathStyle
      });
    }
    const ep = webdavEndpoint(config.webdavUrl, config.webdavRemoteDir);
    return { ...ep, keyScope: ep.origin };
  }

  function endpoint(config) {
    return resolveTarget(config);
  }

  async function pruneSnapshots(client, snapshots, keep, deleted = [], preserveFile = '') {
    if (!Number.isInteger(keep) || keep <= 0) return 0;
    const candidates = preserveFile ? snapshots.filter(row => row.file !== preserveFile) : snapshots;
    const targetKeep = preserveFile ? Math.max(0, keep - 1) : keep;
    if (candidates.length <= targetKeep) return 0;
    const ordered = [...candidates].sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0) || a.file.localeCompare(b.file));
    let pruned = 0;
    for (const row of ordered.slice(0, candidates.length - targetKeep)) {
      try { await client.delete(row.file); pruned += 1; deleted.push(row.file); } catch { /* Retention cleanup is best effort. */ }
    }
    return pruned;
  }

  function checkThemesDir() {
    const directory = lstatSync(customCssThemesDir(dataDir), { throwIfNoEntry: false });
    if (directory && !directory.isDirectory()) throw webdavError('webdavLocal');
  }

  function readLocal(sections, { scan = false } = {}) {
    const current = settings.get();
    const state = {};
    if (sections.settings || sections.css) {
      checkThemesDir();
      state.activeTheme = current.customCssTheme;
      state.themeIds = listCustomCssThemes(dataDir).map(theme => theme.id).sort();
      state.settings = portableSettings(current);
      state.localFont = !Object.hasOwn(state.settings, 'customFont');
      if (state.localFont) state.settings.customFont = current.customFont;
      state.localCodeFont = !Object.hasOwn(state.settings, 'customCodeFont');
      if (state.localCodeFont) state.settings.customCodeFont = current.customCodeFont;
    }
    if (sections.css) {
      const indexBytes = readWebdavLocalFile(customCssThemesIndexPath(dataDir), THEME_INDEX_MAX_BYTES);
      if (indexBytes && !Array.isArray(JSON.parse(indexBytes.toString('utf8'))?.themes)) throw webdavError('webdavLocal');
      const custom = readWebdavLocalFile(customCssThemePath(dataDir), CUSTOM_CSS_MAX_BYTES)?.toString('utf8') ?? '';
      const themes = listCustomCssThemes(dataDir).filter(theme => !theme.builtin).map(({ id, name }) => {
        readWebdavLocalFile(customCssThemePath(dataDir, id), CUSTOM_CSS_MAX_BYTES);
        return { id, name, css: loadThemeCss(dataDir, id).css };
      });
      state.css = validateWebdavCss({ custom, themes }, { scan });
    }
    if (sections.i18n) {
      const bytes = readWebdavLocalFile(i18nPath, I18N_MAX_BYTES);
      const raw = bytes?.toString('utf8').replace(/^\uFEFF/, '') || '{}';
      if (scan) scanWebdavText(raw);
      const parsed = JSON.parse(raw);
      // The native loader also accepts an unscoped Chinese dictionary.
      const legacy = Array.isArray(parsed) || (parsed && Object.values(parsed).every(value => typeof value === 'string'));
      state.i18n = validateWebdavI18n(legacy ? { 'zh-CN': parsed, 'zh-TW': parsed } : parsed, { scan });
    }
    if (sections.accounts) state.accounts = validateWebdavAccounts(accounts.readSyncMetadata(), { scan });
    return state;
  }

  function writeRestore(before, { after, diff }) {
    const journal = new Map();
    const remember = (path, limit) => journal.set(path, readWebdavLocalFile(path, limit));
    const cssChanged = diff.css && (diff.css.custom || diff.css.themes.length);
    const i18nChanged = diff.i18n && Object.keys(diff.i18n).length;
    if (cssChanged) {
      checkThemesDir();
      remember(customCssThemesIndexPath(dataDir), THEME_INDEX_MAX_BYTES);
      if (diff.css.custom) remember(customCssThemePath(dataDir), CUSTOM_CSS_MAX_BYTES);
      const previousIds = new Set(before.css.themes.map(theme => theme.id));
      for (const id of diff.css.themes) {
        const path = customCssThemePath(dataDir, id);
        remember(path, CUSTOM_CSS_MAX_BYTES);
        if (!previousIds.has(id) && journal.get(path) !== null) throw webdavError('webdavLocal');
      }
    }
    if (i18nChanged) remember(i18nPath, I18N_MAX_BYTES);
    if (diff.settings?.length) remember(join(dataDir, 'settings.json'), SETTINGS_IMPORT_MAX_BYTES);
    const backupPath = join(dataDir, 'webdav-backups', `${now()}-${randomUUID()}.json`);
    atomicWriteJson(backupPath, { schemaVersion: 1, before, files: Object.fromEntries([...journal].filter(([path]) => path !== join(dataDir, 'settings.json')).map(([path, bytes]) => [path, bytes?.toString('base64') ?? null])) }, { mode: 0o600, dirMode: 0o700 });
    try {
      if (cssChanged) syncCustomCssThemes(dataDir, before.css, after.css);
      if (i18nChanged) atomicWriteJson(i18nPath, after.i18n, { pretty: false, mode: 0o600 });
      if (diff.settings?.length) settings.set(Object.fromEntries(diff.settings.map(key => [key, after.settings[key]])));
      if (diff.accounts?.length) accounts.writeSyncMetadata(after.accounts);
    } catch {
      let rollbackFailed = false;
      for (const [path, bytes] of [...journal].reverse()) {
        try {
          if (bytes !== null) atomicWriteFile(path, bytes, { mode: 0o600 });
          else if (lstatSync(path, { throwIfNoEntry: false })) unlinkSync(path);
        } catch { rollbackFailed = true; }
      }
      settings.get();
      throw webdavError(rollbackFailed ? 'webdavRollback' : 'webdavLocal');
    }
    return backupPath;
  }

  async function uploadSnapshot(client, current, scope, assertScope, { trigger = 'manual', persist = true } = {}) {
    const selected = Object.fromEntries(Object.entries(SECTIONS).filter(([, key]) => current[key]));
    const local = readLocal(selected, { scan: true });
    const content = Object.fromEntries(Object.keys(selected).map(key => [key, key === 'settings' ? portableSettings(local.settings) : local[key]]));
    const { bytes, fingerprint } = encodeWebdavSnapshot(content);
    await client.ensureFolder();
    assertScope();
    const snapshots = await client.list();
    assertScope();
    const existing = snapshots.find(row => row.fingerprint === fingerprint);
    if (existing) {
      // An untrusted listing cannot make an unrelated or corrupt file count as a duplicate.
      decodeWebdavSnapshot(await client.download(existing.file), fingerprint);
      syncState = { ...(loadState() ?? STATE_DEFAULTS), lastSyncAt: now(), lastSyncTrigger: trigger, lastError: null };
      if (persist) persistState();
      return { duplicate: true };
    }
    const file = `agy-v1-${fingerprint}-${deviceName}.json.gz`;
    const result = await client.upload(file, bytes);
    if (result === 412) decodeWebdavSnapshot(await client.download(file), fingerprint);
    listing.clear();
    let pruned = 0;
    if (result !== 412 && current.webdavMaxSnapshots > 0) {
      pruned = await pruneSnapshots(client, snapshots, current.webdavMaxSnapshots, [], file);
    }
    syncState = {
      ...(loadState() ?? STATE_DEFAULTS),
      lastSyncAt: now(),
      lastSyncTrigger: trigger,
      ...(result === 412 ? {} : { lastConfigUploadAt: now() }),
      lastError: null,
      lastPruned: pruned
    };
    if (persist) persistState();
    return result === 412 ? { duplicate: true } : pruned > 0 ? { duplicate: false, pruned } : { duplicate: false };
  }

  async function syncUsageInternal(client, current, scope, assertScope, { force = false, persist = true } = {}) {
    if (!usageSync) throw webdavError('webdavSnapshot');
    if (!current.webdavSyncUsage) throw webdavError('webdavDisabled');
    await client.ensureUsageFolder();
    const rows = await client.listUsage();
    assertScope();
    const currentNow = now();
    const context = typeof getUsageExportContext === 'function' ? await getUsageExportContext() : {};
    const usageNow = Number.isFinite(context?.now) ? context.now : Date.now();
    const exported = await usageSync.exportWebdavSnapshot({ ...context, now: usageNow });
    const archive = encodeWebdavUsageArchive(exported.snapshot);
    const contentSig = exported.snapshot.contentSig || archive.fingerprint;
    const previous = loadState() ?? STATE_DEFAULTS;
    const localRow = rows.find(row => row.file === exported.file || row.deviceId === exported.deviceId);
    let uploaded = false;
    if (force || !localRow || previous.lastUsageContentSig !== contentSig) {
      await client.uploadUsage(exported.file, archive.bytes);
      uploaded = true;
    }
    const downloaded = [];
    const remoteUsageStamps = {};
    for (const row of rows) {
      const hasStamp = row.timestamp != null || row.bytes != null;
      const stamp = hasStamp ? `${row.timestamp ?? ''}:${row.bytes ?? ''}` : '';
      const needsDownload = row.deviceId !== exported.deviceId
        && (force || !hasStamp || previous.remoteUsageStamps[row.file] !== stamp || !hasLocalUsagePeer(row.deviceId));
      if (needsDownload) {
        try {
          const bytes = await client.downloadUsage(row.file);
          downloaded.push(decodeWebdavUsageArchive(bytes, row.deviceId));
        } catch {
          continue;
        }
      }
      if (hasStamp) remoteUsageStamps[row.file] = stamp;
    }
    const activeDeviceIds = new Set(rows.filter(row => row.deviceId !== exported.deviceId).map(row => row.deviceId));
    await usageSync.importWebdavPeers(downloaded, { activeDeviceIds, now: usageNow });
    onUsageSynced?.();
    syncState = {
      ...previous,
      lastUsageSyncAt: currentNow,
      lastUsagePeers: activeDeviceIds.size,
      lastError: null,
      lastUsageContentSig: contentSig,
      remoteUsageStamps
    };
    if (persist) persistState();
    return { uploaded, downloaded: downloaded.length, peers: activeDeviceIds.size, localRequestCount: exported.requestCount, syncState: publicState() };
  }

  async function run(action, args, owner) {
    const current = gate();
    if (action === 'status' && !isConfigured(current)) {
      const recorded = loadState();
      return { enabled: true, passwordSaved: false, ...(recorded ? { syncState: publicState() } : {}) };
    }
    const target = endpoint(current);
    const credScope = target.keyScope;
    if (action === 'status') {
      if (credentialStatus?.scope !== credScope) {
        credentialStatus = { scope: credScope, saved: Boolean(await passwordOp(typeof keyring.present === 'function' ? 'present' : 'read', credScope)) };
      }
      const recorded = loadState();
      return { enabled: true, passwordSaved: credentialStatus.saved, ...(recorded ? { syncState: publicState() } : {}) };
    }
    if (action === 'password') {
      if (args.clear === true) {
        await deletePassword(credScope);
        credentialStatus = { scope: credScope, saved: false };
        invalidate();
        return { passwordSaved: false };
      }
      let secret;
      if (isS3Provider(current)) {
        const accessKeyId = typeof args.accessKeyId === 'string' ? args.accessKeyId.trim() : '';
        const secretAccessKey = typeof args.secretAccessKey === 'string' ? args.secretAccessKey : '';
        if (
          !accessKeyId || accessKeyId.length > 1024 || /[\x00-\x1f\x7f]/.test(accessKeyId) ||
          !secretAccessKey || secretAccessKey.length > 1024 || /[\x00-\x1f\x7f]/.test(secretAccessKey)
        ) {
          throw webdavError('webdavPassword');
        }
        secret = JSON.stringify({ accessKeyId, secretAccessKey });
      } else {
        if (typeof args.password !== 'string' || !args.password.length || args.password.length > 1024 || /[\x00-\x1f\x7f]/.test(args.password)) throw webdavError('webdavPassword');
        secret = args.password;
      }
      credentialStatus = null;
      await passwordOp('write', credScope, secret);
      if (await passwordOp('read', credScope) !== secret) throw webdavError('webdavKeyring');
      invalidate();
      credentialStatus = { scope: credScope, saved: true };
      return { passwordSaved: true };
    }
    const storedSecret = await passwordOp('read', credScope);
    const client = isS3Provider(current)
      ? createS3Client(target, { ...parseS3Credentials(storedSecret), fetchImpl })
      : createWebdavClient(target, { username: current.webdavUsername, password: storedSecret, fetchImpl });
    const scope = JSON.stringify(configOf(current));
    const assertScope = () => {
      if (!enabled(peekSettings()) || JSON.stringify(configOf(peekSettings())) !== scope) throw webdavError('webdavStale');
    };
    if (action === 'test') {
      await client.test();
      return { connected: true };
    }
    if (action === 'upload') {
      return uploadSnapshot(client, current, scope, assertScope, { trigger: args.trigger ?? 'manual' });
    }
    if (action === 'delete') {
      if (typeof args.file !== 'string' || (!listing.has(args.file) && !SNAPSHOT_FILE_RE.test(args.file))) throw webdavError('webdavSnapshot');
      await client.delete(args.file);
      const snapshots = await client.list();
      assertScope();
      listing = new Map(snapshots.map(row => [row.file, { ...row, scope }]));
      previews.clear();
      return { deleted: true, file: args.file, snapshots };
    }
    if (action === 'prune') {
      const keep = args.keep ?? current.webdavMaxSnapshots;
      if (!Number.isInteger(keep) || keep < 0 || keep > 500) throw webdavError('webdavSnapshot');
      const snapshots = await client.list();
      assertScope();
      const deleted = [];
      const pruned = await pruneSnapshots(client, snapshots, keep, deleted);
      const deletedFiles = new Set(deleted);
      const remaining = snapshots.filter(row => !deletedFiles.has(row.file));
      listing = new Map(remaining.map(row => [row.file, { ...row, scope }]));
      previews.clear();
      return { pruned, remaining: remaining.length, snapshots: remaining };
    }
    if (action === 'syncUsage') {
      return syncUsageInternal(client, current, scope, assertScope, { force: args.force === true });
    }
    if (action === 'syncNow') {
      try {
        const hasConfig = Object.values(SECTIONS).some(key => current[key]);
        const upload = hasConfig ? await uploadSnapshot(client, current, scope, assertScope, { trigger: args.trigger ?? 'manual', persist: false }) : null;
        const usage = current.webdavSyncUsage ? await syncUsageInternal(client, current, scope, assertScope, { force: args.force === true, persist: false }) : null;
        if (upload || usage) {
          syncState = { ...(loadState() ?? STATE_DEFAULTS), lastSyncAt: now(), lastSyncTrigger: args.trigger ?? 'manual', lastError: null };
          persistState();
        }
        return { upload, usage, syncState: publicState() };
      } catch (error) {
        recordError(error);
        throw error;
      }
    }
    if (action === 'list') {
      const snapshots = await client.list();
      assertScope();
      listing = new Map(snapshots.map(row => [row.file, { ...row, scope }]));
      return { snapshots };
    }
    if (action === 'preview' || action === 'apply') {
      const entry = listing.get(args.file);
      const binding = action === 'apply' ? previews.get(args.previewToken) : null;
      if (action === 'apply') {
        if (!binding || binding.owner !== owner || binding.scope !== scope || binding.origin !== credScope || binding.file !== args.file || binding.expires <= now() || !binding.modes.includes(args.mode)) throw webdavError('webdavStale');
        previews.delete(args.previewToken);
      }
      if (!entry || entry.scope !== scope) throw webdavError('webdavStale');
      const compressed = await client.download(entry.file);
      assertScope();
      const digest = hashWebdav(compressed);
      if (binding && (binding.digest !== digest || binding.expires <= now())) throw webdavError('webdavStale');
      const content = decodeWebdavSnapshot(compressed, entry.fingerprint);
      const selected = Object.fromEntries(Object.entries(content).filter(([section]) => current[SECTIONS[section]]));
      if (!Object.keys(selected).length) throw webdavError('webdavSnapshot');
      const before = readLocal(selected);
      const revision = hashWebdav(JSON.stringify(before));
      assertScope();
      if (binding) {
        if (binding.revision !== revision) throw webdavError('webdavStale');
        const plan = planRestore(before, selected, args.mode);
        const backupPath = writeRestore(before, plan);
        previews.clear();
        return { restored: true, backupPath, diff: plan.diff, settings: peekSettings() };
      }
      const modes = {};
      for (const mode of ['merge', 'replace']) {
        try { modes[mode] = { diff: planRestore(before, selected, mode).diff }; }
        catch (error) { modes[mode] = { error: error.code || 'webdavSnapshot' }; }
      }
      const previewToken = randomUUID();
      const expires = now() + PREVIEW_TTL;
      for (const [token, preview] of previews) if (preview.expires <= now()) previews.delete(token);
      while (previews.size >= 20) previews.delete(previews.keys().next().value);
      previews.set(previewToken, { owner, origin: credScope, scope, file: args.file, digest, revision, expires, modes: Object.keys(modes).filter(mode => !modes[mode].error) });
      return { previewToken, expires, modes };
    }
    throw webdavError('webdavSnapshot');
  }

  function clearAutoTimers() {
    for (const timer of autoTimers) {
      clearTimeout(timer);
      clearInterval(timer);
    }
    autoTimers = [];
  }

  async function runAutoSync(trigger) {
    if (autoRunning) return;
    const current = peekSettings();
    const hasWork = Object.values(SECTIONS).some(key => current[key]) || current.webdavSyncUsage;
    if (!enabled(current) || !isConfigured(current) || !hasWork) return;
    autoRunning = true;
    try { await service.dispatch('syncNow', { trigger }); } catch { /* syncNow records the failure for status. */ }
    finally { autoRunning = false; }
  }

  function dailySyncDue() {
    const last = loadState()?.lastSyncAt;
    return !last || now() - last >= autoOptions.dailyIntervalMs;
  }

  function rescheduleAutoSync() {
    clearAutoTimers();
    if (!autoStarted) return;
    const current = peekSettings();
    if (!enabled(current) || !isConfigured(current) || current.webdavAutoSync === 'off') return;
    const startup = setTimeout(() => {
      autoTimers = autoTimers.filter(timer => timer !== startup);
      const latest = peekSettings();
      if (!enabled(latest) || !isConfigured(latest) || latest.webdavAutoSync === 'off') return;
      if (latest.webdavAutoSync === 'startup') {
        void runAutoSync('startup');
        return;
      }
      if (dailySyncDue()) void runAutoSync('daily');
      const check = setInterval(() => {
        if (dailySyncDue()) void runAutoSync('daily');
      }, autoOptions.checkIntervalMs);
      check.unref?.();
      autoTimers.push(check);
    }, autoOptions.startupDelayMs);
    startup.unref?.();
    autoTimers.push(startup);
  }

  const service = {
    invalidate,
    configure(patch, write = next => settings.set(next), { resetting = false } = {}) {
      pendingStatus = null;
      return serialize(async () => {
        const current = settings.get();
        if (!resetting && (!current.enabled || current.updateChannel !== 'beta')) throw webdavError('webdavDisabled');
        if (!patch || typeof patch !== 'object' || Array.isArray(patch) || Object.keys(patch).some(key => !CONFIG_KEYS.includes(key) || typeof patch[key] !== typeof WEBDAV_DEFAULTS[key])) throw webdavError('webdavEndpoint');
        const next = {
          ...configOf(current), ...patch
        };
        for (const key of ['webdavUrl', 'webdavUsername', 'webdavRemoteDir', 's3Endpoint', 's3Region', 's3Bucket', 's3Prefix']) {
          next[key] = next[key].trim();
          if (next[key].length > 1024 || /[\x00-\x1f\x7f]/.test(next[key])) throw webdavError('webdavEndpoint');
        }
        if (!next.s3Region) next.s3Region = 'auto';
        if (!WEBDAV_PROVIDERS.includes(next.webdavProvider) || typeof next.s3PathStyle !== 'boolean') throw webdavError('webdavEndpoint');
        if (next.webdavUsername.includes(':') || next.webdavRemoteDir.split('/').filter(Boolean).length > 8) throw webdavError('webdavEndpoint');
        if (typeof next.webdavSyncUsage !== 'boolean' || !WEBDAV_AUTO_SYNC_MODES.includes(next.webdavAutoSync) || !Number.isInteger(next.webdavMaxSnapshots) || next.webdavMaxSnapshots < 0 || next.webdavMaxSnapshots > 500) throw webdavError('webdavEndpoint');
        if (next.s3Prefix) {
          s3Endpoint({ endpoint: 'https://s3.example.com', bucket: 'valid-bucket', prefix: next.s3Prefix });
        }
        if (!resetting && isS3Provider(next)) {
          if (Boolean(next.s3Endpoint) !== Boolean(next.s3Bucket)) throw webdavError('webdavEndpoint');
          if (next.s3Endpoint && next.s3Bucket) resolveTarget(next);
        } else if (!resetting && next.webdavUrl) {
          webdavEndpoint(next.webdavUrl, next.webdavRemoteDir);
        }
        const prevWebdavScope = webdavKeyScope(current);
        const nextWebdavScope = webdavKeyScope(next);
        const prevS3Scope = s3KeyScope(current);
        const nextS3Scope = s3KeyScope(next);
        if (sameWebdavValue(configOf(current), next) && !resetting) {
          return current;
        }
        const scheduleChanged = current.webdavEnabled !== next.webdavEnabled
          || current.webdavProvider !== next.webdavProvider
          || current.webdavAutoSync !== next.webdavAutoSync
          || current.webdavUrl !== next.webdavUrl
          || current.webdavRemoteDir !== next.webdavRemoteDir
          || current.s3Endpoint !== next.s3Endpoint
          || current.s3Region !== next.s3Region
          || current.s3Bucket !== next.s3Bucket
          || current.s3Prefix !== next.s3Prefix
          || current.s3PathStyle !== next.s3PathStyle;
        const removedCreds = [];
        try {
          if (prevWebdavScope && prevWebdavScope !== nextWebdavScope) {
            const secret = await deletePassword(prevWebdavScope);
            if (secret) removedCreds.push({ scope: prevWebdavScope, secret });
          }
          if (prevS3Scope && prevS3Scope !== nextS3Scope) {
            const secret = await deletePassword(prevS3Scope);
            if (secret) removedCreds.push({ scope: prevS3Scope, secret });
          }
          const result = await write(next);
          invalidate();
          if (scheduleChanged || resetting) rescheduleAutoSync();
          return result;
        } catch (error) {
          invalidate();
          for (const { scope: oldScope, secret } of removedCreds.reverse()) {
            await passwordOp('write', oldScope, secret);
            if (await passwordOp('read', oldScope) !== secret) throw webdavError('webdavKeyring');
            credentialStatus = { scope: oldScope, saved: true };
          }
          throw error;
        }
      });
    },
    startAutoSync({ startupDelayMs = 15000, checkIntervalMs = 3600000, dailyIntervalMs = 86400000 } = {}) {
      autoOptions = { startupDelayMs, checkIntervalMs, dailyIntervalMs };
      autoStarted = true;
      rescheduleAutoSync();
    },
    rescheduleAutoSync() { rescheduleAutoSync(); },
    stopAutoSync() {
      autoStarted = false;
      clearAutoTimers();
    },
    delete(args = {}) { return service.dispatch('delete', args); },
    prune(args = {}) { return service.dispatch('prune', args); },
    syncUsage(args = {}) { return service.dispatch('syncUsage', args); },
    syncNow(args = {}) { return service.dispatch('syncNow', args); },
    dispatch(action, args = {}, owner) {
      if (!enabled(peekSettings())) {
        if (action === 'status') return Promise.resolve({ enabled: false, passwordSaved: false });
        return Promise.reject(webdavError('webdavDisabled'));
      }
      if (action === 'status' && pendingStatus) return pendingStatus;
      if (action !== 'status') pendingStatus = null;
      const result = serialize(async () => {
        try { return await run(action, args, owner ?? defaultOwner); }
        catch (error) { throw isSafeWebdavErrorCode(error?.code) ? error : webdavError('webdavLocal'); }
      });
      if (action === 'status') {
        pendingStatus = result;
        const clear = () => { if (pendingStatus === result) pendingStatus = null; };
        void result.then(clear, clear);
      }
      return result;
    }
  };
  return service;
}
