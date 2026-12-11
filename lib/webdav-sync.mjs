import { randomUUID } from 'node:crypto';
import { lstatSync, unlinkSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { atomicWriteFile, atomicWriteJson } from './atomic-fs.mjs';
import {
  BUILTIN_CSS_THEME_IDS, CUSTOM_CSS_MAX_BYTES, customCssThemePath, customCssThemesDir,
  customCssThemesIndexPath, listCustomCssThemes, loadThemeCss, syncCustomCssThemes, THEME_INDEX_MAX_BYTES
} from './custom-css-themes.mjs';
import { DEFAULT_SETTINGS, SETTINGS_IMPORT_MAX_BYTES, WEBDAV_DEFAULTS } from './settings.mjs';
import { createWebdavClient, webdavEndpoint, webdavError } from './webdav-client.mjs';
import { readWebdavLocalFile } from './webdav-local.mjs';
import {
  decodeWebdavSnapshot, encodeWebdavSnapshot, hashWebdav, I18N_MAX_BYTES, portableSettings,
  sameWebdavValue, scanWebdavText, SECTIONS, validateWebdavAccounts, validateWebdavCss, validateWebdavI18n
} from './webdav-snapshot.mjs';

const CONFIG_KEYS = Object.keys(WEBDAV_DEFAULTS);
const PREVIEW_TTL = 5 * 60_000;
const defaultOwner = Symbol('webdavOwner');
const configOf = settings => Object.fromEntries(CONFIG_KEYS.map(key => [key, settings[key]]));
const enabled = settings => settings.enabled && settings.updateChannel === 'beta' && settings.webdavEnabled;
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

export function createWebdavSync({ dataDir, settings, accounts, keyring, fetchImpl, now = Date.now, device = hostname() }) {
  const deviceName = device.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'device';
  const i18nPath = join(dataDir, 'custom-i18n.json');
  let tail = Promise.resolve();
  let listing = new Map();
  let credentialStatus = null;
  let pendingStatus = null;
  const previews = new Map();
  const serialize = action => {
    const result = tail.then(action);
    tail = result.catch(() => {});
    return result;
  };
  const invalidate = () => { listing = new Map(); previews.clear(); };
  const gate = () => {
    const current = settings.peek();
    if (!enabled(current)) throw webdavError('webdavDisabled');
    return current;
  };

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

  function endpoint(config) {
    return webdavEndpoint(config.webdavUrl, config.webdavRemoteDir);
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

  async function run(action, args, owner) {
    const current = gate();
    if (action === 'status' && !current.webdavUrl) return { enabled: true, passwordSaved: false };
    const target = endpoint(current);
    if (action === 'status') {
      if (credentialStatus?.origin !== target.origin) {
        credentialStatus = { origin: target.origin, saved: Boolean(await passwordOp(typeof keyring.present === 'function' ? 'present' : 'read', target.origin)) };
      }
      return { enabled: true, passwordSaved: credentialStatus.saved };
    }
    if (action === 'password') {
      if (args.clear === true) {
        await deletePassword(target.origin);
        credentialStatus = { origin: target.origin, saved: false };
        invalidate();
        return { passwordSaved: false };
      }
      if (typeof args.password !== 'string' || !args.password.length || args.password.length > 1024 || /[\x00-\x1f\x7f]/.test(args.password)) throw webdavError('webdavPassword');
      credentialStatus = null;
      await passwordOp('write', target.origin, args.password);
      if (await passwordOp('read', target.origin) !== args.password) throw webdavError('webdavKeyring');
      invalidate();
      credentialStatus = { origin: target.origin, saved: true };
      return { passwordSaved: true };
    }
    const password = await passwordOp('read', target.origin);
    const client = createWebdavClient(target, { username: current.webdavUsername, password, fetchImpl });
    const scope = JSON.stringify(configOf(current));
    const assertScope = () => {
      if (!enabled(settings.peek()) || JSON.stringify(configOf(settings.peek())) !== scope) throw webdavError('webdavStale');
    };
    if (action === 'test') {
      await client.test();
      return { connected: true };
    }
    if (action === 'upload') {
      const selected = Object.fromEntries(Object.entries(SECTIONS).filter(([, key]) => current[key]));
      const local = readLocal(selected, { scan: true });
      const content = Object.fromEntries(Object.keys(selected).map(key => [key, key === 'settings' ? portableSettings(local.settings) : local[key]]));
      const { bytes, fingerprint } = encodeWebdavSnapshot(content);
      await client.ensureFolder();
      assertScope();
      const existing = (await client.list()).find(row => row.fingerprint === fingerprint);
      assertScope();
      if (existing) {
        // An untrusted listing cannot make an unrelated or corrupt file count as a duplicate.
        decodeWebdavSnapshot(await client.download(existing.file), fingerprint);
        return { duplicate: true };
      }
      const file = `agy-v1-${fingerprint}-${deviceName}.json.gz`;
      const result = await client.upload(file, bytes);
      if (result === 412) decodeWebdavSnapshot(await client.download(file), fingerprint);
      listing.clear();
      return { duplicate: result === 412 };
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
        if (!binding || binding.owner !== owner || binding.scope !== scope || binding.origin !== target.origin || binding.file !== args.file || binding.expires <= now() || !binding.modes.includes(args.mode)) throw webdavError('webdavStale');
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
        return { restored: true, backupPath, diff: plan.diff, settings: settings.peek() };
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
      previews.set(previewToken, { owner, origin: target.origin, scope, file: args.file, digest, revision, expires, modes: Object.keys(modes).filter(mode => !modes[mode].error) });
      return { previewToken, expires, modes };
    }
    throw webdavError('webdavSnapshot');
  }

  return {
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
        for (const key of ['webdavUrl', 'webdavUsername', 'webdavRemoteDir']) {
          next[key] = next[key].trim();
          if (next[key].length > 1024 || /[\x00-\x1f\x7f]/.test(next[key])) throw webdavError('webdavEndpoint');
        }
        if (next.webdavUsername.includes(':') || next.webdavRemoteDir.split('/').filter(Boolean).length > 8) throw webdavError('webdavEndpoint');
        let previousOrigin = '';
        try { previousOrigin = current.webdavUrl ? webdavEndpoint(current.webdavUrl).origin : ''; } catch { /* Invalid manual settings have no stored origin. */ }
        const nextOrigin = next.webdavUrl ? endpoint(next).origin : '';
        if (sameWebdavValue(configOf(current), next) && !resetting) return current;
        const removed = previousOrigin && previousOrigin !== nextOrigin ? await deletePassword(previousOrigin) : '';
        try {
          const result = await write(next);
          invalidate();
          return result;
        } catch (error) {
          invalidate();
          if (removed) {
            await passwordOp('write', previousOrigin, removed);
            if (await passwordOp('read', previousOrigin) !== removed) throw webdavError('webdavKeyring');
            credentialStatus = { origin: previousOrigin, saved: true };
          }
          throw error;
        }
      });
    },
    dispatch(action, args = {}, owner) {
      if (!enabled(settings.peek())) {
        if (action === 'status') return Promise.resolve({ enabled: false, passwordSaved: false });
        return Promise.reject(webdavError('webdavDisabled'));
      }
      if (action === 'status' && pendingStatus) return pendingStatus;
      if (action !== 'status') pendingStatus = null;
      const result = serialize(async () => {
        try { return await run(action, args, owner ?? defaultOwner); }
        catch (error) { throw String(error?.code).startsWith('webdav') ? error : webdavError('webdavLocal'); }
      });
      if (action === 'status') {
        pendingStatus = result;
        const clear = () => { if (pendingStatus === result) pendingStatus = null; };
        void result.then(clear, clear);
      }
      return result;
    }
  };
}
