import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createAccountsStore } from '../lib/accounts.mjs';
import { createCustomCssTheme, listCustomCssThemes, saveThemeCss } from '../lib/custom-css-themes.mjs';
import { getWebdavMessages, SUPPORTED_LANGUAGES } from '../lib/locales/index.mjs';
import { createSettingsStore, DEFAULT_SETTINGS, exportSettingsPayload, NON_PORTABLE_SETTING_KEYS, WEBDAV_DEFAULTS } from '../lib/settings.mjs';
import { SNAPSHOT_MAX_BYTES, USAGE_ARCHIVE_MAX_BYTES } from '../lib/webdav-client.mjs';
import { createWebdavKeyring } from '../lib/webdav-keyring.mjs';
import { decodeWebdavSnapshot, decodeWebdavUsageArchive, encodeWebdavSnapshot, encodeWebdavUsageArchive, portableSettings, scanWebdavText } from '../lib/webdav-snapshot.mjs';
import { createWebdavSync } from '../lib/webdav-sync.mjs';
import { buildPeerSnapshot, createUsageSyncCoordinator, preparePeerRequests } from '../lib/usage-sync.mjs';
import { toZhTw } from '../lib/zh-tw.mjs';

const origin = 'http://localhost:8080';
const nextOrigin = 'https://next.example';
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const store = (path, value) => writeFileSync(path, JSON.stringify(value));

function seedConversationDb(baseDir, convId, { requestId, model = 'Gemini 4 Flash', inTok, cacheTok, outTok, sec, error = '', retryError = '' }) {
  const varint = value => {
    const bytes = [];
    let n = BigInt(value);
    do {
      let b = Number(n & 127n);
      n >>= 7n;
      if (n) b |= 128;
      bytes.push(b);
    } while (n);
    return Buffer.from(bytes);
  };
  const integer = (n, value) => Buffer.concat([varint(n * 8), varint(value)]);
  const bytesField = (n, value) => {
    const buf = Buffer.from(value);
    return Buffer.concat([varint(n * 8 + 2), varint(buf.length), buf]);
  };
  const concat = (...parts) => Buffer.concat(parts);
  const convDir = join(baseDir, 'conversations');
  mkdirSync(convDir, { recursive: true });
  const db = new DatabaseSync(join(convDir, `${convId}.db`));
  try {
    db.exec('CREATE TABLE IF NOT EXISTS gen_metadata(idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE IF NOT EXISTS steps(idx INTEGER PRIMARY KEY, step_type INTEGER, metadata BLOB);');
    const reqMeta = concat(bytesField(1, 'request_id'), bytesField(2, requestId));
    const retryMeta = retryError ? bytesField(17, bytesField(3, retryError)) : Buffer.alloc(0);
    const chat = concat(
      bytesField(4, concat(integer(2, inTok), integer(3, outTok), integer(5, cacheTok))),
      bytesField(11, integer(1, 1)),
      bytesField(12, integer(1, 2)),
      retryMeta,
      bytesField(20, reqMeta),
      bytesField(21, model)
    );
    const gen = concat(bytesField(1, chat), integer(2, 1), bytesField(4, convId), ...(error ? [bytesField(5, error)] : []));
    db.prepare('INSERT OR REPLACE INTO gen_metadata(idx, data) VALUES (0, ?)').run(gen);
    const stepMeta = concat(bytesField(1, integer(1, sec)), bytesField(8, integer(1, sec + 3)));
    db.prepare('INSERT OR REPLACE INTO steps(idx, step_type, metadata) VALUES (1, 2, ?)').run(stepMeta);
  } finally {
    db.close();
  }
}

function fixture(t, { prefs = {}, accountWrite, usage = false } = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-webdav-test-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const appDataDir = join(dataDir, 'app-data');
  const settings = createSettingsStore(dataDir);
  settings.set({ updateChannel: 'beta', webdavEnabled: true, webdavUrl: origin, webdavUsername: 'webdav-user', ...prefs });
  const accounts = createAccountsStore(dataDir, { vault: {} });
  if (accountWrite) accounts.writeSyncMetadata = accountWrite;
  const calls = [];
  const passwords = new Map();
  const failures = new Set();
  const keyring = {};
  for (const op of ['read', 'write', 'delete']) keyring[op] = (address, value) => {
    calls.push([op, address]);
    if (failures.has(op)) throw new Error(`secret store ${op} failure`);
    if (op === 'read') return passwords.get(address) || '';
    if (op === 'write') passwords.set(address, value);
    if (op === 'delete' && !failures.has('silent-delete')) passwords.delete(address);
  };
  const puts = new Map();
  const timestamps = new Map();
  let serverTime = Date.now();
  let networkFailure = false;
  const network = [];
  const fetchImpl = async (url, init) => {
    network.push([url.href, init.method]);
    if (networkFailure) throw Object.assign(new Error('network unavailable'), { code: 'ECONNRESET' });
    if (init.method === 'MKCOL') return new Response(null, { status: 405 });
    const basename = url.pathname.split('/').at(-1);
    const usageFile = basename.startsWith('agy-usage-v1-');
    if (init.method === 'PUT') {
      if (usageFile) assert.equal(init.headers['If-None-Match'], undefined);
      else {
        assert.equal(init.headers['If-None-Match'], '*');
        if (puts.has(basename)) return new Response(null, { status: 412 });
      }
      puts.set(basename, init.body);
      timestamps.set(basename, serverTime);
      return new Response(null, { status: usageFile ? 204 : 201 });
    }
    if (init.method === 'DELETE') {
      const existed = puts.delete(basename);
      timestamps.delete(basename);
      return new Response(null, { status: existed ? 204 : 404 });
    }
    if (init.method === 'GET') return new Response(puts.get(basename) || '', { status: puts.has(basename) ? 200 : 404 });
    const rows = [...puts].map(([file, body]) => `<d:response><d:href>${url.pathname}${file}</d:href><d:propstat><d:prop><d:getcontentlength>${body.length}</d:getcontentlength><d:getlastmodified>${new Date(timestamps.get(file) ?? 0).toUTCString()}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`);
    return new Response(`<d:multistatus xmlns:d="DAV:">${rows.join('')}</d:multistatus>`, { status: 207 });
  };
  let time = 100;
  let usageNow = Date.now();
  let usageSyncedCount = 0;
  const usageSync = createUsageSyncCoordinator({
    dataDir,
    appDataDirGetter: () => appDataDir,
    settingsGetter: () => settings.get(),
    env: {},
    home: dataDir
  });
  const service = createWebdavSync({
    dataDir, settings, accounts, keyring, device: 'Office PC', fetchImpl, now: () => time,
    usageSync,
    getUsageExportContext: () => ({ activeEmail: 'user@example.com', knownAccountCount: 1, now: usageNow }),
    onUsageSynced: () => { usageSyncedCount += 1; }
  });
  const publish = (content, timestamp = serverTime) => {
    const { bytes, fingerprint } = encodeWebdavSnapshot(content);
    const file = `agy-v1-${fingerprint}-other.json.gz`;
    puts.set(file, bytes);
    timestamps.set(file, timestamp);
    return file;
  };
  const preview = async (file, owner) => {
    await service.dispatch('list');
    return service.dispatch('preview', { file }, owner);
  };
  return {
    dataDir, appDataDir, settings, accounts, service, calls, failures, passwords, puts, timestamps, network,
    publish, preview, advance: ms => { time += ms; }, usageSync,
    setUsageNow: value => { usageNow = value; },
    getUsageNow: () => usageNow,
    setServerTime: value => { serverTime = value; },
    failNetwork: () => { networkFailure = true; },
    restoreNetwork: () => { networkFailure = false; },
    usageSynced: () => usageSyncedCount
  };
}

const remoteSettings = { settings: { compact: false } };
const reject = (promise, code) => assert.rejects(promise, { code });

test('disabled and stable status and operations perform zero local, credential and network I/O', async () => {
  for (const [webdavEnabled, updateChannel] of [[false, 'beta'], [true, 'stable']]) {
    const unexpected = () => { throw new Error('I/O attempted'); };
    const service = createWebdavSync({
      dataDir: 'unused', device: 'test',
      settings: { peek: () => ({ enabled: true, webdavEnabled, updateChannel }), get: unexpected },
      keyring: { read: unexpected }, accounts: { readSyncMetadata: unexpected }, fetchImpl: unexpected
    });
    assert.deepEqual(await service.dispatch('status'), { enabled: false, passwordSaved: false });
    for (const action of ['list', 'test', 'upload', 'preview', 'apply', 'password']) await reject(service.dispatch(action), 'webdavDisabled');
  }
  assert.equal(DEFAULT_SETTINGS.webdavEnabled, false);
});

test('credential presence coalesces and survives same-origin configuration saves', async t => {
  const { service, calls, passwords } = fixture(t);
  passwords.set(origin, 'local-password');
  const first = service.dispatch('status');
  const second = service.dispatch('status');
  assert.equal(second, first);
  assert.deepEqual(await first, { enabled: true, passwordSaved: true });
  await service.configure({ webdavUrl: origin + '/dav', webdavUsername: 'updated', webdavRemoteDir: 'snapshots', webdavSyncThemes: false });
  assert.deepEqual(await service.dispatch('status'), { enabled: true, passwordSaved: true });
  assert.deepEqual(calls, [['read', origin]]);
  await service.configure({ webdavUrl: nextOrigin });
  assert.deepEqual(await service.dispatch('status'), { enabled: true, passwordSaved: false });
  assert.equal(passwords.has(origin), false);
});

test('keyring write, delete and verification failures surface with unchanged origin and no leaked credentials', async t => {
  const { service, settings, calls, failures, passwords, publish, preview } = fixture(t);
  failures.add('write');
  await reject(service.dispatch('password', { password: 'local-password' }), 'webdavKeyring');
  failures.delete('write');
  assert.deepEqual(await service.dispatch('password', { password: 'local-password' }), { passwordSaved: true });
  assert.deepEqual(await service.dispatch('status'), { enabled: true, passwordSaved: true });
  assert(!JSON.stringify(settings.get()).includes('local-password'));
  const file = publish(remoteSettings);
  const { previewToken } = await preview(file);
  failures.add('delete');
  await reject(service.dispatch('password', { clear: true }), 'webdavKeyring');
  await reject(service.configure({ webdavUrl: nextOrigin }), 'webdavKeyring');
  assert.equal(settings.get().webdavUrl, origin);
  failures.delete('delete');
  failures.add('silent-delete');
  await reject(service.configure({ webdavUrl: nextOrigin }), 'webdavKeyring');
  failures.delete('silent-delete');
  await service.configure({ webdavUrl: 'http://LOCALHOST:8080/dav' });
  assert.equal(calls.filter(([op]) => op === 'delete').length, 3);
  const fresh = await preview(file);
  await service.configure({ webdavUrl: nextOrigin });
  assert.equal(passwords.has(origin), false);
  assert.deepEqual(await service.dispatch('status'), { enabled: true, passwordSaved: false });
  for (const token of [previewToken, fresh.previewToken]) await reject(service.dispatch('apply', { file, mode: 'merge', previewToken: token }), 'webdavStale');
  assert(calls.every(([, address]) => [origin, nextOrigin].includes(address)));
});

test('keyring adapter propagates native secret-tool errors and uses a separate service namespace', async () => {
  const calls = [];
  const keyring = createWebdavKeyring('unused', {
    platform: 'linux', env: { DBUS_SESSION_BUS_ADDRESS: 'test' },
    runSpawn(command, args) {
      calls.push([command, ...args]);
      return { status: 1, stderr: 'native failure' };
    }
  });
  await assert.rejects(() => keyring.write(origin, 'password'), { code: 'webdavKeyring' });
  await assert.rejects(() => keyring.delete(origin), { code: 'webdavKeyring' });
  assert(calls.every(call => call[0] === 'secret-tool' && call.includes('agy-powertools-webdav')));
  assert(!JSON.stringify(calls).includes('password'));
});

test('WebDAV uploads and restores the portable Prompt Library toggle', async t => {
  assert.deepEqual(portableSettings({ promptManager: false }, { strict: true }), { promptManager: false });
  assert.equal(portableSettings(DEFAULT_SETTINGS).promptManager, true);
  assert.throws(() => portableSettings({ promptManager: 'false' }, { strict: true }), { code: 'webdavSnapshot' });

  const { service, settings, puts, preview } = fixture(t);
  settings.set({ promptManager: false });
  assert.deepEqual(await service.dispatch('upload'), { duplicate: false });
  const [[file]] = puts;
  settings.set({ promptManager: true });
  const review = await preview(file);
  assert.ok(review.modes.merge.diff.settings.includes('promptManager'));
  const result = await service.dispatch('apply', { file, previewToken: review.previewToken, mode: 'merge' });
  assert.equal(result.restored, true);
  assert.equal(settings.get().promptManager, false);
});

test('portable allowlist rejects nested values and never exports WebDAV, proxy, paths or AI keys', () => {
  const raw = { ...DEFAULT_SETTINGS, webdavUrl: origin, customFont: '/local/fonts', customCodeFont: '/local/code-fonts', proxyUrl: 'http://account:private@proxy:8000', syncDir: '/private/data', apiKey: 'sk-super-secret', nested: { password: 'secret' }, updateChannel: 'beta' };
  const portable = portableSettings(raw);
  for (const key of ['customFont', 'customCodeFont', 'proxyUrl', 'proxyExternalSubagents', 'syncDir', 'apiKey', 'nested', 'updateChannel', ...Object.keys(WEBDAV_DEFAULTS)]) assert(!Object.hasOwn(portable, key), key);
  for (const key of Object.keys(WEBDAV_DEFAULTS)) {
    assert(NON_PORTABLE_SETTING_KEYS.has(key));
    assert(!Object.hasOwn(exportSettingsPayload(raw).settings, key));
  }
  assert.throws(() => portableSettings({ compact: { value: true } }, { strict: true }), { code: 'webdavSnapshot' });
  assert.throws(() => portableSettings({ proxyEnabled: true }, { strict: true }), { code: 'webdavSnapshot' });
  assert.throws(() => portableSettings({ proxyExternalSubagents: false }, { strict: true }), { code: 'webdavSnapshot' });
  assert.throws(() => portableSettings({ composerWorkingBeamThickness: 10 }, { strict: true }), { code: 'webdavSnapshot' });
  assert.equal(portableSettings({ composerWorkingBeamThickness: 60 }, { strict: true }).composerWorkingBeamThickness, 60);
  assert.equal(portable.compact, DEFAULT_SETTINGS.compact);
  for (const font of ['', 'Maple Mono']) {
    const { bytes, fingerprint } = encodeWebdavSnapshot({ settings: { customCodeFont: font } });
    assert.equal(decodeWebdavSnapshot(bytes, fingerprint).settings.customCodeFont, font);
  }
  assert.throws(() => portableSettings({ customCodeFont: 'Inter;serif' }, { strict: true }), { code: 'webdavSnapshot' });
  for (const pricingMode of ['promo', 'standard']) {
    const { bytes, fingerprint } = encodeWebdavSnapshot({ settings: { pricingMode } });
    assert.equal(decodeWebdavSnapshot(bytes, fingerprint).settings.pricingMode, pricingMode);
  }
});

test('possible leaked credentials abort snapshot upload before contacting the server', async t => {
  const { service, dataDir, network } = fixture(t, { prefs: { webdavSyncAccountMeta: true } });
  for (const token of ['sk-proj-abcd1234', 'AIza123456789012', 'ya29.abcdefghi', 'ghp_abcdefgh1234', 'Bearer abcdefg', '-----BEGIN OPENSSH PRIVATE KEY-----']) {
    assert.throws(() => scanWebdavText(token), { code: 'webdavSecret' });
  }
  saveThemeCss(dataDir, 'default', '/* sk-proj-abcd1234 */');
  await reject(service.dispatch('upload'), 'webdavSecret');
  saveThemeCss(dataDir, 'default', '');
  store(join(dataDir, 'custom-i18n.json'), { en: { Hint: 'Bearer abcd12345' } });
  await reject(service.dispatch('upload'), 'webdavSecret');
  store(join(dataDir, 'custom-i18n.json'), {});
  store(join(dataDir, 'accounts.json'), { accounts: [{ id: 'a', email: 'a@example.com', note: 'ya29.0123456789' }] });
  await reject(service.dispatch('upload'), 'webdavSecret');
  assert.deepEqual(network, []);
});

test('WebDAV rejects partial local account lists before uploading any metadata', async context => {
  const { service, dataDir, network } = fixture(context, { prefs: { webdavSyncAccountMeta: true } });
  const path = join(dataDir, 'accounts.json');
  const content = JSON.stringify({ accounts: [{ id: 'alpha', email: 'alpha@example.com' }, { id: 'beta' }] });
  writeFileSync(path, content);
  await reject(service.dispatch('upload'), 'webdavLocal');
  assert.deepEqual(network, []);
  assert.equal(readFileSync(path, 'utf8'), content);
});

test('settings, CSS themes, translations and account metadata round-trip with exact mode diffs and a backup', async t => {
  const { service, dataDir, settings, accounts, puts, preview } = fixture(t, { prefs: { webdavSyncAccountMeta: true } });
  const accountPath = join(dataDir, 'accounts.json');
  const dictPath = join(dataDir, 'custom-i18n.json');
  const a = { id: 'a', email: 'A@example.com', alias: 'Label A', note: 'Note A', group: 'Team', tags: ['Group A'], avatarUrl: 'https://avatar.example/?token=private', oauth: { refreshToken: 'secret-a' } };
  const b = { id: 'b', email: 'b@example.com', alias: 'Label B', note: '', tags: [], authBlob: 'secret-b' };
  const c = { id: 'c', email: 'c@example.com', alias: 'Label C', oauth: { accessToken: 'local-secret-c' } };
  writeFileSync(accountPath, '\uFEFF' + JSON.stringify({ activeId: 'a', accounts: [b, a] }));
  store(dictPath, { en: { Hello: 'Custom text' } });
  saveThemeCss(dataDir, 'default', 'body { color: blue; }');
  createCustomCssTheme(dataDir, { id: 'custom-work', name: 'Work', css: 'body { color: red; }' });
  settings.set({ compact: false, customCssTheme: 'custom-work', proxyUrl: 'http://name:secret@proxy:7890' });
  assert.deepEqual(await service.dispatch('upload'), { duplicate: false });
  assert.deepEqual(await service.dispatch('upload'), { duplicate: true });
  assert.equal(puts.size, 1);
  const [[file, bytes]] = puts;
  const serialized = gunzipSync(bytes).toString();
  for (const text of ['secret-a', 'secret-b', 'name:secret', 'avatar.example', 'A@example.com', 'webdavUrl', 'oauth', 'authBlob']) assert(!serialized.includes(text), text);
  assert.equal(JSON.parse(serialized).containsSecrets, false);

  writeFileSync(accountPath, '\uFEFF' + JSON.stringify({ activeId: 'a', accounts: [{ ...a, alias: '', group: '', note: '', tags: [] }, c, b] }));
  store(dictPath, { en: { Hello: 'Old', Local: 'Keep when merging' } });
  saveThemeCss(dataDir, 'default', 'body { color: green; }');
  saveThemeCss(dataDir, 'warm-paper', 'body { margin: 0; }');
  createCustomCssTheme(dataDir, { id: 'only-local', name: 'Local only', css: '' });
  settings.set({ compact: true, customFont: '/machine/font', customCssTheme: 'only-local' });
  const result = await preview(file);
  assert.deepEqual(result.modes.merge.diff.settings, ['compact', 'customCssTheme']);
  assert.deepEqual(result.modes.merge.diff.i18n, { en: ['Hello'] });
  assert.deepEqual(result.modes.replace.diff.i18n, { en: ['Hello', 'Local'] });
  assert.deepEqual(result.modes.replace.diff.css, { custom: true, themes: ['only-local'] });
  assert.equal(result.modes.merge.diff.accounts.length, 2);
  assert(result.modes.merge.diff.accounts.some(row => row.fields.includes('order') && row.fields.includes('group')));
  const applied = await service.dispatch('apply', { file, previewToken: result.previewToken, mode: 'replace' });
  assert.equal(applied.restored, true);
  const backup = json(applied.backupPath);
  assert.equal(backup.before.settings.compact, true);
  assert.deepEqual(backup.before.accounts.map(row => row.alias), ['', 'Label C', 'Label B']);
  assert(!JSON.stringify(backup).includes('name:secret'));
  assert.equal(settings.get().compact, false);
  assert.equal(settings.get().webdavUrl, origin);
  assert.equal(settings.get().customFont, '/machine/font');
  assert.equal(settings.get().customCssTheme, 'custom-work');
  assert(!listCustomCssThemes(dataDir).some(theme => theme.id === 'only-local'));
  assert.equal(readFileSync(join(dataDir, 'custom.css'), 'utf8'), 'body { color: blue; }');
  assert.equal(readFileSync(listCustomCssThemes(dataDir).find(theme => theme.id === 'warm-paper').path, 'utf8'), 'body { margin: 0; }');
  assert.deepEqual(json(dictPath), { en: { Hello: 'Custom text' } });
  assert.deepEqual(json(accountPath), { activeId: 'a', accounts: [b, c, a] });
  assert.deepEqual(accounts.readSyncMetadata().map(row => row.alias), ['Label B', 'Label C', 'Label A']);
});

test('preview tokens are bound to caller, file, mode, uploaded bytes and current local revision', async t => {
  const { service, dataDir, puts, settings, publish, preview, advance } = fixture(t);
  const file = publish(remoteSettings);
  const otherFile = publish({ settings: { compact: true } });
  const apply = (token, extra = {}, owner = 'owner') => service.dispatch('apply', { file, previewToken: token, mode: 'merge', ...extra }, owner);
  await reject(apply(undefined), 'webdavStale');
  const { previewToken } = await preview(file, 'owner');
  await reject(apply(previewToken, { file: otherFile }), 'webdavStale');
  await reject(apply(previewToken, { mode: 'unreviewed' }), 'webdavStale');
  await reject(apply(previewToken, {}, 'other-window'), 'webdavStale');
  settings.set({ compact: false });
  await reject(apply(previewToken), 'webdavStale');
  settings.set({ compact: true });
  const expired = await preview(file, 'owner');
  advance(300001);
  await reject(apply(expired.previewToken), 'webdavStale');
  const mutated = await preview(file, 'owner');
  const bytes = puts.get(file);
  puts.set(file, gzipSync(gunzipSync(bytes), { level: 1 }));
  await reject(apply(mutated.previewToken), 'webdavStale');
  puts.set(file, bytes);
  assert.equal(existsSync(join(dataDir, 'webdav-backups')), false);
  const fresh = await preview(file, 'owner');
  const outcomes = await Promise.allSettled([apply(fresh.previewToken), apply(fresh.previewToken)]);
  assert.equal(outcomes[0].status, 'fulfilled');
  assert.equal(outcomes[1].reason.code, 'webdavStale');
  assert.equal(readdirSync(join(dataDir, 'webdav-backups')).length, 1);
});

test('failed late restore rolls back prior settings and CSS writes and retains the local backup', async t => {
  const { service, dataDir, settings, accounts, publish, preview } = fixture(t, {
    prefs: { webdavSyncAccountMeta: true }, accountWrite: () => { throw new Error('disk failure'); }
  });
  store(join(dataDir, 'accounts.json'), { accounts: [{ id: 'a', email: 'a@example.com', alias: 'Original' }] });
  const [account] = accounts.readSyncMetadata();
  const file = publish({ settings: { compact: false }, css: { custom: 'body {}', themes: [] }, accounts: [{ ...account, alias: 'Changed' }] });
  const { previewToken } = await preview(file);
  await reject(service.dispatch('apply', { file, previewToken, mode: 'merge' }), 'webdavLocal');
  assert.equal(settings.get().compact, true);
  assert.equal(existsSync(join(dataDir, 'custom.css')), false);
  assert.equal(readdirSync(join(dataDir, 'webdav-backups')).length, 1);
});

test('restore validates phase, size and non-secret schema before preview', () => {
  const { fingerprint } = encodeWebdavSnapshot(remoteSettings);
  const decode = body => decodeWebdavSnapshot(gzipSync(JSON.stringify(body)), fingerprint);
  const base = { schemaVersion: 1, phase: 1, containsSecrets: false, content: remoteSettings };
  assert.deepEqual(decode(base), remoteSettings);
  assert.throws(() => decode({ ...base, phase: 2 }), { code: 'webdavSnapshot' });
  assert.throws(() => decode({ ...base, containsSecrets: true }), { code: 'webdavSnapshot' });
  assert.throws(() => decode({ ...base, content: { settings: { proxyUrl: 'http://u:p@proxy' } } }), { code: 'webdavSnapshot' });
  assert.throws(() => decode({ ...base, content: { css: { custom: '/* ghp_abcdefghijkl */', themes: [] } } }), { code: 'webdavSecret' });
  assert.throws(() => decodeWebdavSnapshot(gzipSync(Buffer.alloc(SNAPSHOT_MAX_BYTES + 1)), fingerprint), { code: 'webdavLimit' });
});

test('all supported locales cover every WebDAV label and error without forbidden dots', () => {
  const keys = Object.keys(getWebdavMessages('en')).sort();
  assert.equal(SUPPORTED_LANGUAGES.length, 13);
  assert(keys.includes('confirmDelete'));
  assert(keys.includes('webdavSyncFailed'));
  for (const language of SUPPORTED_LANGUAGES) {
    const messages = getWebdavMessages(language);
    assert.deepEqual(Object.keys(messages).sort(), keys, language);
    for (const [key, value] of Object.entries(messages)) assert(typeof value === 'string' && value.length && !/[\u00B7\u2022\u2027\u30FB]/u.test(value), `${language}/${key}`);
    if (language !== 'en') {
      assert.notEqual(messages.upload, getWebdavMessages('en').upload, language);
      assert.notEqual(messages.confirmDelete, getWebdavMessages('en').confirmDelete, language);
      assert.notEqual(messages.webdavSyncFailed, getWebdavMessages('en').webdavSyncFailed, language);
    }
  }
});

test('Issue #470: localizeHostUi round-trips through WebDAV portable settings, strict snapshots, merge/replace, and legacy snapshots', async t => {
  const portable = portableSettings({ ...DEFAULT_SETTINGS, language: 'fr', localizeHostUi: false });
  assert.equal(portable.language, 'fr');
  assert.equal(portable.localizeHostUi, false);
  assert.deepEqual(portableSettings({ language: 'fr', localizeHostUi: false }, { strict: true }), { language: 'fr', localizeHostUi: false });
  assert.throws(() => portableSettings({ localizeHostUi: 'false' }, { strict: true }), { code: 'webdavSnapshot' });

  const { service, settings, puts, publish, preview } = fixture(t);
  settings.set({ language: 'fr', localizeHostUi: false });
  assert.deepEqual(await service.dispatch('upload'), { duplicate: false });
  const [[uploadedFile]] = puts;

  settings.set({ language: 'zh-CN', localizeHostUi: true });
  const review = await preview(uploadedFile);
  assert(review.modes.merge.diff.settings.includes('localizeHostUi'));
  assert(review.modes.replace.diff.settings.includes('localizeHostUi'));
  const applied = await service.dispatch('apply', { file: uploadedFile, previewToken: review.previewToken, mode: 'merge' });
  assert.equal(applied.restored, true);
  assert.equal(settings.get().language, 'fr');
  assert.equal(settings.get().localizeHostUi, false);

  // Legacy snapshot omitting localizeHostUi remains valid and merges without failing
  const legacyFile = publish({ settings: { compact: false } });
  const legacyPreview = await preview(legacyFile);
  const legacyApplied = await service.dispatch('apply', { file: legacyFile, previewToken: legacyPreview.previewToken, mode: 'merge' });
  assert.equal(legacyApplied.restored, true);
  assert.equal(settings.get().compact, false);
  assert.equal(settings.get().localizeHostUi, false);
});

test('compact sidebar monitor setting syncs through WebDAV and survives snapshots that omit it', async t => {
  const key = 'sidebarRunningGroupCompact';
  assert.throws(() => portableSettings({ [key]: 'true' }, { strict: true }), { code: 'webdavSnapshot' });
  const { service, settings, puts, publish, preview } = fixture(t);
  settings.set({ [key]: true });
  assert.deepEqual(await service.dispatch('upload'), { duplicate: false });
  const [[file]] = puts;

  settings.set({ [key]: false });
  const review = await preview(file);
  assert.ok(review.modes.merge.diff.settings.includes(key));
  const applied = await service.dispatch('apply', { file, previewToken: review.previewToken, mode: 'merge' });
  assert.equal(applied.restored, true);
  assert.equal(settings.get()[key], true);

  const legacyFile = publish({ settings: { compact: false } });
  const legacy = await preview(legacyFile);
  await service.dispatch('apply', { file: legacyFile, previewToken: legacy.previewToken, mode: 'merge' });
  assert.equal(settings.get().compact, false);
  assert.equal(settings.get()[key], true);
});

test('fileRevealClickModifier round-trips through WebDAV portable settings and strict validation', () => {
  const portable = portableSettings({ ...DEFAULT_SETTINGS, fileRevealClickModifier: 'alt' });
  assert.equal(portable.fileRevealClickModifier, 'alt');
  assert.deepEqual(portableSettings({ fileRevealClickModifier: 'mod+shift' }, { strict: true }), { fileRevealClickModifier: 'mod+shift' });
  assert.throws(() => portableSettings({ fileRevealClickModifier: 'ctrl' }, { strict: true }), { code: 'webdavSnapshot' });
  assert.throws(() => portableSettings({ fileRevealClickModifier: true }, { strict: true }), { code: 'webdavSnapshot' });
});

test('WebDAV cross-device sync excludes machine-local sshBin on push and pull', async t => {
  assert.equal(NON_PORTABLE_SETTING_KEYS.has('sshBin'), true);
  assert.deepEqual(portableSettings({ sshBin: '/usr/bin/ssh' }), {});
  assert.throws(() => portableSettings({ sshBin: '/usr/bin/ssh' }, { strict: true }), { code: 'webdavSnapshot' });

  const { service, settings, puts, publish, preview } = fixture(t);
  settings.set({ sshBin: 'C:\\Program Files\\OpenSSH\\ssh.exe', compact: false });
  assert.deepEqual(await service.dispatch('upload'), { duplicate: false });
  const [[file, bytes]] = puts;
  const serialized = gunzipSync(Buffer.from(bytes)).toString('utf8');
  assert.equal(serialized.includes('sshBin'), false);
  assert.equal(serialized.includes('OpenSSH'), false);

  // A snapshot from another device cannot insert or overwrite the local sshBin path
  const remoteWithSshBin = `agy-v1-${'0'.repeat(64)}-other-device.json.gz`;
  puts.set(remoteWithSshBin, gzipSync(JSON.stringify({
    schemaVersion: 1,
    phase: 1,
    containsSecrets: false,
    content: { settings: { compact: true, sshBin: '/usr/bin/ssh' } }
  })));
  await assert.rejects(() => preview(remoteWithSshBin), { code: 'webdavSnapshot' });
  const remotePortable = publish({ settings: { compact: true, promptManager: false } });
  const review = await preview(remotePortable);
  assert.equal(review.modes.merge.diff.settings.includes('sshBin'), false);
  await service.dispatch('apply', { file: remotePortable, previewToken: review.previewToken, mode: 'merge' });
  assert.equal(settings.get().compact, true);
  assert.equal(settings.get().promptManager, false);
  assert.equal(settings.get().sshBin, 'C:\\Program Files\\OpenSSH\\ssh.exe');

  // Changing only sshBin locally does not make the uploaded snapshot stale or patchable
  settings.set({ sshBin: '/usr/local/bin/ssh' });
  const pulled = await preview(file);
  assert.equal(pulled.modes.merge.diff.settings.includes('sshBin'), false);
  await service.dispatch('apply', { file, previewToken: pulled.previewToken, mode: 'merge' });
  assert.equal(settings.get().sshBin, '/usr/local/bin/ssh');
});

test('sidebarPinnedProject round-trips through WebDAV portable settings and strict validation', async t => {
  const portable = portableSettings({ ...DEFAULT_SETTINGS, sidebarPinnedProject: true });
  assert.equal(portable.sidebarPinnedProject, true);
  assert.deepEqual(portableSettings({ sidebarPinnedProject: true }, { strict: true }), { sidebarPinnedProject: true });
  assert.deepEqual(portableSettings({ sidebarPinnedProject: false }, { strict: true }), { sidebarPinnedProject: false });
  assert.throws(() => portableSettings({ sidebarPinnedProject: 'true' }, { strict: true }), { code: 'webdavSnapshot' });

  const { service, settings, puts, publish, preview } = fixture(t);
  settings.set({ sidebarPinnedProject: true });
  assert.deepEqual(await service.dispatch('upload'), { duplicate: false });
  const [[file]] = puts;

  settings.set({ sidebarPinnedProject: false });
  const review = await preview(file);
  assert.ok(review.modes.merge.diff.settings.includes('sidebarPinnedProject'));
  const applied = await service.dispatch('apply', { file, previewToken: review.previewToken, mode: 'merge' });
  assert.equal(applied.restored, true);
  assert.equal(settings.get().sidebarPinnedProject, true);

  const legacyFile = publish({ settings: { compact: false } });
  const legacy = await preview(legacyFile);
  await service.dispatch('apply', { file: legacyFile, previewToken: legacy.previewToken, mode: 'merge' });
  assert.equal(settings.get().compact, false);
  assert.equal(settings.get().sidebarPinnedProject, true);
});

test('sidebarQuotaPanel round-trips through WebDAV portable settings and strict validation', async t => {
  const portable = portableSettings({ ...DEFAULT_SETTINGS, sidebarQuotaPanel: true });
  assert.equal(portable.sidebarQuotaPanel, true);
  assert.deepEqual(portableSettings({ sidebarQuotaPanel: true }, { strict: true }), { sidebarQuotaPanel: true });
  assert.deepEqual(portableSettings({ sidebarQuotaPanel: false }, { strict: true }), { sidebarQuotaPanel: false });
  assert.throws(() => portableSettings({ sidebarQuotaPanel: 'true' }, { strict: true }), { code: 'webdavSnapshot' });

  const { service, settings, puts, publish, preview } = fixture(t);
  settings.set({ sidebarQuotaPanel: true });
  assert.deepEqual(await service.dispatch('upload'), { duplicate: false });
  const [[file]] = puts;

  settings.set({ sidebarQuotaPanel: false });
  const review = await preview(file);
  assert.ok(review.modes.merge.diff.settings.includes('sidebarQuotaPanel'));
  const applied = await service.dispatch('apply', { file, previewToken: review.previewToken, mode: 'merge' });
  assert.equal(applied.restored, true);
  assert.equal(settings.get().sidebarQuotaPanel, true);

  const legacyFile = publish({ settings: { compact: false } });
  const legacy = await preview(legacyFile);
  await service.dispatch('apply', { file: legacyFile, previewToken: legacy.previewToken, mode: 'merge' });
  assert.equal(settings.get().compact, false);
  assert.equal(settings.get().sidebarQuotaPanel, true);
});

test('usage, automatic sync and retention settings validate and never migrate through WebDAV', async t => {
  const { service, settings } = fixture(t);
  assert.equal(DEFAULT_SETTINGS.webdavSyncUsage, false);
  assert.equal(DEFAULT_SETTINGS.webdavAutoSync, 'off');
  assert.equal(DEFAULT_SETTINGS.webdavMaxSnapshots, 20);
  await service.configure({ webdavSyncUsage: true, webdavAutoSync: 'startup', webdavMaxSnapshots: 0 });
  assert.equal(settings.get().webdavSyncUsage, true);
  assert.equal(settings.get().webdavAutoSync, 'startup');
  assert.equal(settings.get().webdavMaxSnapshots, 0);
  await service.configure({ webdavAutoSync: 'daily', webdavMaxSnapshots: 500 });
  assert.equal(settings.get().webdavAutoSync, 'daily');
  assert.equal(settings.get().webdavMaxSnapshots, 500);
  await service.configure({ webdavSyncUsage: false, webdavAutoSync: 'off' });
  assert.equal(settings.get().webdavSyncUsage, false);
  assert.equal(settings.get().webdavAutoSync, 'off');

  for (const patch of [
    { webdavSyncUsage: 'true' }, { webdavSyncUsage: 1 },
    { webdavAutoSync: 'weekly' }, { webdavAutoSync: true },
    { webdavMaxSnapshots: -1 }, { webdavMaxSnapshots: 501 },
    { webdavMaxSnapshots: 1.5 }, { webdavMaxSnapshots: '20' }
  ]) await reject(service.configure(patch), 'webdavEndpoint');
  assert.equal(settings.get().webdavMaxSnapshots, 500);
  assert.equal(settings.get().webdavAutoSync, 'off');

  const raw = { ...DEFAULT_SETTINGS, webdavSyncUsage: true, webdavAutoSync: 'daily', webdavMaxSnapshots: 500 };
  for (const key of ['webdavSyncUsage', 'webdavAutoSync', 'webdavMaxSnapshots']) {
    assert(NON_PORTABLE_SETTING_KEYS.has(key), key);
    assert(!Object.hasOwn(portableSettings(raw), key), key);
    assert(!Object.hasOwn(exportSettingsPayload(raw).settings, key), key);
    assert.throws(() => portableSettings({ [key]: raw[key] }, { strict: true }), { code: 'webdavSnapshot' });
  }
});

test('usage archives gzip round-trip and reject mismatched devices and oversized input', () => {
  const now = Date.now();
  const snapshot = buildPeerSnapshot({
    deviceId: 'office-pc', deviceName: 'Office PC', kind: 'webdav',
    requests: [{ id: 'req-archive', timestampMs: now - 1000, model: 'Gemini 4 Flash', inputTokens: 10 }], now
  });
  const archive = encodeWebdavUsageArchive(snapshot);
  assert.deepEqual(decodeWebdavUsageArchive(archive.bytes, 'office-pc'), snapshot);
  assert.deepEqual(JSON.parse(gunzipSync(archive.bytes)), snapshot);
  assert.throws(() => decodeWebdavUsageArchive(archive.bytes, 'other-pc'), { code: 'webdavSnapshot' });
  assert.throws(() => decodeWebdavUsageArchive(gzipSync('not json'), 'office-pc'), { code: 'webdavSnapshot' });
  assert.throws(() => decodeWebdavUsageArchive(Buffer.alloc(USAGE_ARCHIVE_MAX_BYTES + 1), 'office-pc'), { code: 'webdavLimit' });
});

test('snapshot retention removes the oldest remote files, preserves a new upload and invalidates previews', async t => {
  const { service, settings, puts, publish, preview } = fixture(t, { prefs: { webdavMaxSnapshots: 2 } });
  const oldest = publish({ settings: { compact: false } }, 1000);
  const middle = publish({ settings: { compact: true } }, 2000);
  settings.set({ compact: false });
  const { previewToken } = await preview(oldest);
  const uploaded = await service.dispatch('upload');
  assert.deepEqual(uploaded, { duplicate: false, pruned: 1 });
  assert.equal(puts.has(oldest), false);
  assert.equal(puts.has(middle), true);
  assert.equal([...puts.keys()].filter(file => file.startsWith('agy-v1-')).length, 2);
  await reject(service.dispatch('apply', { file: oldest, mode: 'merge', previewToken }), 'webdavStale');

  const newest = publish({ settings: { compact: true, language: 'fr' } }, Date.now() + 86_400_000);
  const before = [...puts.keys()];
  const noOp = await service.prune({ keep: 0 });
  assert.equal(noOp.pruned, 0);
  assert.deepEqual([...puts.keys()], before);
  assert.deepEqual(noOp.snapshots.map(row => row.file).sort(), [...before].sort());
  for (const keep of [-1, 501, 1.5]) await reject(service.prune({ keep }), 'webdavSnapshot');
  assert.deepEqual([...puts.keys()], before);

  const doomed = await preview(newest);
  const pruned = await service.prune({ keep: 2 });
  assert.equal(pruned.pruned, 1);
  assert.equal(pruned.remaining, 2);
  assert.equal(pruned.snapshots.length, 2);
  assert(pruned.snapshots.every(row => puts.has(row.file)));
  assert(!pruned.snapshots.some(row => row.file === oldest));
  await reject(service.dispatch('apply', { file: newest, mode: 'merge', previewToken: doomed.previewToken }), 'webdavStale');

  const deletedReview = await preview(pruned.snapshots[0].file);
  const deleted = await service.dispatch('delete', { file: pruned.snapshots[0].file });
  assert.equal(deleted.deleted, true);
  assert(Array.isArray(deleted.snapshots), 'delete must return the latest remaining snapshots');
  assert.equal(deleted.snapshots.length, 1);
  assert.equal(deleted.snapshots[0].file, pruned.snapshots[1].file);
  assert.equal(puts.has(pruned.snapshots[0].file), false);
  await reject(service.dispatch('apply', { file: pruned.snapshots[0].file, mode: 'merge', previewToken: deletedReview.previewToken }), 'webdavStale');
});

test('usage archives sync both ways without no-op transfers and keep merged peers accurate', async t => {
  const { service, settings, dataDir, appDataDir, puts, timestamps, network, usageSync, getUsageNow } = fixture(t, {
    prefs: { webdavSyncUsage: true, syncEnabled: false }
  });
  const now = getUsageNow();
  seedConversationDb(appDataDir, 'conv-local', { requestId: 'req-shared', model: 'Gemini 4 Flash', inTok: 100, cacheTok: 20, outTok: 30, sec: Math.floor(now / 1000) - 10 });
  const usagePuts = () => network.filter(([, method]) => method === 'PUT');
  const usageGets = () => network.filter(([url, method]) => method === 'GET' && url.includes('/usage/agy-usage-v1-'));
  const first = await service.syncUsage();
  assert.equal(first.uploaded, true);
  assert.equal(first.downloaded, 0);
  assert.equal(first.localRequestCount, 1);
  assert.equal(first.peers, 0);
  assert.equal(usagePuts().length, 1);

  const unchanged = await service.syncUsage();
  assert.equal(unchanged.uploaded, false);
  assert.equal(unchanged.downloaded, 0);
  assert.equal(usagePuts().length, 1);
  seedConversationDb(appDataDir, 'conv-local-2', { requestId: 'req-local-new', model: 'Gemini 4 Flash', inTok: 200, cacheTok: 0, outTok: 40, sec: Math.floor(now / 1000) - 5 });
  assert.equal((await service.syncUsage()).uploaded, true);
  assert.equal(usagePuts().length, 2);
  assert.equal((await service.syncUsage({ force: true })).uploaded, true);
  assert.equal(usagePuts().length, 3);

  const publishUsage = (deviceId, requests, timestamp = now) => {
    const snapshot = buildPeerSnapshot({
      deviceId, deviceName: `Remote ${deviceId}`, kind: 'webdav',
      requests: preparePeerRequests(requests, { deviceId, deviceName: `Remote ${deviceId}`, now }), now
    });
    const file = `agy-usage-v1-${deviceId}.json.gz`;
    puts.set(file, encodeWebdavUsageArchive(snapshot).bytes);
    timestamps.set(file, timestamp);
    return file;
  };
  const peerA = publishUsage('peer-a', [
    { id: 'req-shared', timestampMs: now - 1000, model: 'Gemini 4 Flash', inputTokens: 9999 },
    { id: 'req-peer-a', timestampMs: now - 7000, model: 'Gemini 4 Flash', inputTokens: 50 }
  ]);
  const peerB = publishUsage('peer-b', [{ id: 'req-peer-b', timestampMs: now - 12000, model: 'Gemini 4 Flash', inputTokens: 75 }]);
  const pulled = await service.syncUsage();
  assert.equal(pulled.downloaded, 2);
  assert.equal(pulled.peers, 2);
  assert.equal(pulled.syncState.lastUsagePeers, 2);
  assert.equal(usageGets().length, 2);
  const dashboard = usageSync.mergedDashboard();
  assert.deepEqual(dashboard.requests.map(row => row.id), ['req-local-new', 'req-peer-a', 'req-shared', 'req-peer-b']);
  assert.equal(dashboard.requests.find(row => row.id === 'req-shared').deviceId, dashboard.localDevice.deviceId);
  assert.deepEqual(dashboard.devices.map(row => row.deviceId).sort(), [dashboard.localDevice.deviceId, 'peer-a', 'peer-b'].sort());

  const secondPull = await service.syncUsage();
  assert.equal(secondPull.uploaded, false);
  assert.equal(secondPull.downloaded, 0);
  assert.equal(secondPull.peers, 2);
  assert.equal(secondPull.syncState.lastUsagePeers, 2);
  assert.equal(usageGets().length, 2);
  assert.equal(usageSync.mergedDashboard().devices.length, 3);

  const combined = await service.syncNow();
  assert.equal(combined.upload.duplicate, false);
  assert.equal(combined.usage.peers, 2);
  assert.equal(combined.syncState.lastUsagePeers, 2);
  assert.equal((await service.syncNow()).upload.duplicate, true);
  puts.delete(peerB);
  timestamps.delete(peerB);
  const removed = await service.syncUsage();
  assert.equal(removed.peers, 1);
  assert.equal(removed.syncState.lastUsagePeers, 1);
  assert.equal(puts.has(peerA), true);
  assert.equal(existsSync(join(dataDir, 'sync-peers', 'webdav-peer-b.json')), false);
  assert.equal(usageSync.mergedDashboard().devices.length, 2);
  assert.equal(settings.get().compact, DEFAULT_SETTINGS.compact);
});

test('WebDAV usage exports honor privacy mode', async t => {
  const { service, appDataDir, puts, getUsageNow, settings } = fixture(t, { prefs: { webdavSyncUsage: true, syncPrivacyMode: true } });
  const now = getUsageNow();
  seedConversationDb(appDataDir, 'conv-private', {
    requestId: 'req-private', model: 'Gemini 4 Flash', inTok: 10, cacheTok: 0, outTok: 5,
    sec: Math.floor(now / 1000) - 10, error: 'private failure text', retryError: 'private retry text'
  });
  await service.syncUsage();
  const file = [...puts.keys()].find(name => name.startsWith('agy-usage-v1-'));
  const snapshot = decodeWebdavUsageArchive(puts.get(file));
  assert.equal(snapshot.privacyMode, true);
  assert.match(snapshot.requests[0].conversationId, /^anon-[0-9a-f]{16}$/);
  assert.equal(snapshot.requests[0].error, '');
  assert.deepEqual(snapshot.requests[0].retryErrors, []);
  assert(!JSON.stringify(snapshot).includes('private failure text'));
  assert(!JSON.stringify(snapshot).includes('private retry text'));
  assert.equal(settings.get().syncPrivacyMode, true);
});

const waitForAutoSync = async predicate => {
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    const value = await predicate();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.fail('timed out waiting for automatic WebDAV sync');
};

test('automatic sync is silent when off, stable or unconfigured and startup never overwrites local settings', async t => {
  for (const prefs of [{ webdavAutoSync: 'off' }, { webdavAutoSync: 'startup', updateChannel: 'stable' }, { webdavAutoSync: 'daily', webdavUrl: '' }]) {
    const { service, network } = fixture(t, { prefs });
    service.startAutoSync({ startupDelayMs: 0, checkIntervalMs: 1, dailyIntervalMs: 1 });
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(network, []);
    service.stopAutoSync();
  }

  const { service, settings, puts, publish, network } = fixture(t, { prefs: { webdavAutoSync: 'startup', webdavSyncUsage: true } });
  const remote = publish({ settings: { compact: true } });
  const remoteBytes = puts.get(remote);
  settings.set({ compact: false });
  service.startAutoSync({ startupDelayMs: 0, checkIntervalMs: 5 });
  t.after(() => service.stopAutoSync());
  await waitForAutoSync(async () => {
    const status = await service.dispatch('status');
    return status.syncState?.lastSyncTrigger === 'startup' ? status : null;
  });
  const status = await service.dispatch('status');
  assert.equal(status.syncState.lastSyncTrigger, 'startup');
  assert.equal(status.syncState.lastConfigUploadAt !== null, true);
  assert.equal(status.syncState.lastUsageSyncAt !== null, true);
  assert.equal(settings.get().compact, false);
  assert.deepEqual(puts.get(remote), remoteBytes);
  assert([...puts.keys()].some(file => file.startsWith('agy-usage-v1-')));
  assert([...puts.keys()].some(file => file.startsWith('agy-v1-')));
  service.stopAutoSync();
  const requestCount = network.length;
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(network.length, requestCount);
});

test('daily automatic sync waits 24 hours, reschedules and silently records failures', async t => {
  const { service, settings, advance, failNetwork } = fixture(t, { prefs: { webdavAutoSync: 'daily', webdavSyncUsage: true } });
  service.startAutoSync({ startupDelayMs: 0, checkIntervalMs: 5, dailyIntervalMs: 86_400_000 });
  t.after(() => service.stopAutoSync());
  const first = await waitForAutoSync(async () => {
    const status = await service.dispatch('status');
    return status.syncState?.lastSyncTrigger === 'daily' ? status : null;
  });
  assert.equal(first.syncState.lastError, null);
  advance(86_399_999);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal((await service.dispatch('status')).syncState.lastSyncAt, first.syncState.lastSyncAt);
  advance(1);
  const second = await waitForAutoSync(async () => {
    const status = await service.dispatch('status');
    return status.syncState?.lastSyncAt !== first.syncState.lastSyncAt ? status : null;
  });
  assert.equal(second.syncState.lastSyncTrigger, 'daily');

  settings.set({ webdavAutoSync: 'startup' });
  service.rescheduleAutoSync();
  const restarted = await waitForAutoSync(async () => {
    const status = await service.dispatch('status');
    return status.syncState?.lastSyncTrigger === 'startup' ? status : null;
  });
  assert.equal(restarted.syncState.lastSyncTrigger, 'startup');

  const afterRestart = (await service.dispatch('status')).syncState.lastSyncAt;
  failNetwork();
  service.rescheduleAutoSync();
  const failed = await waitForAutoSync(async () => {
    const status = await service.dispatch('status');
    return status.syncState?.lastError ? status : null;
  });
  assert.equal(failed.syncState.lastError, 'webdavNetwork');
  assert.equal(failed.syncState.lastSyncAt, afterRestart);
  service.stopAutoSync();
});

test('usage sync isolates corrupt remote peer archives and re-downloads peers without timestamp/size metadata', async t => {
  const { service, puts, usageSync, getUsageNow } = fixture(t, { prefs: { webdavSyncUsage: true } });
  const now = getUsageNow();
  const healthyId = 'device-healthy-0001';
  const corruptId = 'device-corrupt-0002';
  const healthyArchive = encodeWebdavUsageArchive({
    format: 'agy-powertools-usage-sync',
    schemaVersion: 1,
    kind: 'webdav',
    deviceId: healthyId,
    deviceName: 'Healthy',
    privacyMode: false,
    updatedAtMs: now - 1000,
    contentSig: 'sig-healthy-1',
    requests: [{
      id: 'req-h1', conversationId: 'conv-h1', model: 'Gemini 4 Flash',
      inTok: 12, cacheTok: 0, outTok: 6, ts: now - 5000, source: 'antigravity',
      deviceId: healthyId, deviceName: 'Healthy'
    }]
  });
  puts.set(`agy-usage-v1-${healthyId}.json.gz`, healthyArchive.bytes);
  puts.set(`agy-usage-v1-${corruptId}.json.gz`, Buffer.from('not-valid-gzip'));

  const res = await service.syncUsage();
  assert.equal(res.downloaded, 1);
  assert.equal(res.peers, 2);
  const status = await usageSync.status();
  assert.ok(status.peers.some(p => p.deviceId === healthyId));
});

test('startup auto-sync does not re-trigger when unrelated WebDAV settings change', async t => {
  const { service, network } = fixture(t, { prefs: { webdavAutoSync: 'startup', webdavSyncUsage: false } });
  service.startAutoSync({ startupDelayMs: 0, checkIntervalMs: 5 });
  t.after(() => service.stopAutoSync());
  await waitForAutoSync(async () => {
    const status = await service.dispatch('status');
    return status.syncState?.lastSyncTrigger === 'startup' ? status : null;
  });
  const countAfterStartup = network.length;
  await service.configure({ webdavMaxSnapshots: 10 });
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal(network.length, countAfterStartup);
});

test('WebDAV usage sync exports and merges quota cycle history (plan quota history) across devices', async t => {
  const { service, puts, getUsageNow, dataDir } = fixture(t, { prefs: { webdavSyncUsage: true } });
  const now = getUsageNow();
  const { createQuotaTracker } = await import('../lib/quota.mjs');
  const { hashAccountKey } = await import('../lib/quota-cycle-history.mjs');
  const accountKey = hashAccountKey('user@example.com');
  const remoteCycle = {
    accountKey,
    poolKey: 'gemini-pro',
    bucketId: 'gemini-pro-weekly',
    window: 'weekly',
    resetTimeMs: now - 3600_000,
    cycleStartMs: now - 7 * 86400_000,
    capturedAtMs: now - 1000,
    usedFraction: 0.42,
    flags: [],
    observedRequests: 24,
    observedUsd: 18.5,
    observedTokens: 500_000,
    quality: { usd: 'ok', tokens: 'ok' },
    estimate100Usd: 44.05,
    estimate100Tokens: 1_190_476
  };
  const remoteId = 'device-cycle-peer-01';
  const archive = encodeWebdavUsageArchive({
    format: 'agy-powertools-usage-sync',
    schemaVersion: 1,
    kind: 'webdav',
    deviceId: remoteId,
    deviceName: 'MacBook',
    privacyMode: false,
    updatedAtMs: now - 500,
    contentSig: 'sig-cycle-1',
    requests: [],
    quotaCycles: [remoteCycle]
  });
  puts.set(`agy-usage-v1-${remoteId}.json.gz`, archive.bytes);

  const tracker = createQuotaTracker(dataDir);
  const { createUsageSyncCoordinator } = await import('../lib/usage-sync.mjs');
  const { createSettingsStore } = await import('../lib/settings.mjs');
  const syncWithQuota = createUsageSyncCoordinator({
    dataDir,
    settingsGetter: () => createSettingsStore(dataDir).get(),
    quotaTracker: tracker
  });
  await syncWithQuota.importWebdavPeers([decodeWebdavUsageArchive(archive.bytes, remoteId)], {
    activeDeviceIds: new Set([remoteId]),
    now
  });
  const exported = syncWithQuota.exportWebdavSnapshot({ now });
  assert.equal(exported.snapshot.quotaCycles?.length, 1);
  assert.equal(exported.snapshot.quotaCycles[0].poolKey, 'gemini-pro');
  assert.equal(exported.snapshot.quotaCycles[0].estimate100Usd, 44.05);

  const reloaded = createQuotaTracker(dataDir);
  assert.equal(reloaded.exportCycleHistory().length, 1);
  assert.equal(reloaded.exportCycleHistory()[0].bucketId, 'gemini-pro-weekly');
});

test('syncNow error persistence sanitizes non-webdav errors and legacy state files', async t => {
  const { service, dataDir, settings, usageSync } = fixture(t, { prefs: { webdavSyncUsage: true } });
  const statePath = join(dataDir, 'webdav-sync-state.json');

  // 1. Non-webdav filesystem error containing a local path must never be persisted verbatim
  usageSync.exportWebdavSnapshot = () => {
    const err = new Error('EACCES: permission denied, open /private/local/user/secret-usage.json');
    err.code = 'EACCES';
    throw err;
  };
  await reject(service.syncNow(), 'webdavLocal');
  const persistedFs = json(statePath);
  assert.equal(persistedFs.lastError, 'webdavSyncFailed');
  assert.equal(JSON.stringify(persistedFs).includes('secret-usage.json'), false);
  assert.equal((await service.dispatch('status')).syncState.lastError, 'webdavSyncFailed');

  // 2. Malformed webdav-prefixed code with unsafe characters must also collapse to webdavSyncFailed
  usageSync.exportWebdavSnapshot = () => {
    const err = new Error('malformed code');
    err.code = 'webdav/../../evil';
    throw err;
  };
  await reject(service.syncNow(), 'webdavLocal');
  assert.equal(json(statePath).lastError, 'webdavSyncFailed');
  assert.equal((await service.dispatch('status')).syncState.lastError, 'webdavSyncFailed');

  // 3. Recognized safe webdav error codes are preserved
  usageSync.exportWebdavSnapshot = () => {
    const err = new Error('auth failed');
    err.code = 'webdavAuth';
    throw err;
  };
  await reject(service.syncNow(), 'webdavAuth');
  assert.equal(json(statePath).lastError, 'webdavAuth');
  assert.equal((await service.dispatch('status')).syncState.lastError, 'webdavAuth');

  // 4. Legacy or corrupted webdav-sync-state.json with raw path in lastError is normalized on load
  store(statePath, {
    lastSyncAt: 100,
    lastSyncTrigger: 'manual',
    lastError: 'ENOENT: no such file or directory /var/private/internal.json',
    remoteUsageStamps: {}
  });
  const reloadedService = createWebdavSync({
    dataDir,
    settings,
    accounts: createAccountsStore(dataDir, { vault: {} }),
    keyring: { read: () => '', write: () => {}, delete: () => {} },
    fetchImpl: async () => new Response(null, { status: 200 }),
    usageSync
  });
  const reloadedStatus = await reloadedService.dispatch('status');
  assert.equal(reloadedStatus.syncState.lastError, 'webdavSyncFailed');
});

test('WebDAV usage sync self-heals when local peer cache file is missing despite matching remote stamp', async t => {
  const { service, dataDir, puts, timestamps, network, usageSync, getUsageNow } = fixture(t, {
    prefs: { webdavSyncUsage: true, syncEnabled: false }
  });
  const now = getUsageNow();
  const peerId = 'peer-self-heal';
  const peerSnapshot = buildPeerSnapshot({
    deviceId: peerId,
    deviceName: 'Self Heal Peer',
    kind: 'webdav',
    requests: preparePeerRequests([
      { id: 'req-heal-1', timestampMs: now - 5000, model: 'Gemini 4 Flash', inputTokens: 80 }
    ], { deviceId: peerId, deviceName: 'Self Heal Peer', now }),
    now
  });
  const remoteFile = `agy-usage-v1-${peerId}.json.gz`;
  puts.set(remoteFile, encodeWebdavUsageArchive(peerSnapshot).bytes);
  timestamps.set(remoteFile, now);

  const usageGets = () => network.filter(([url, method]) => method === 'GET' && url.includes(`/usage/${remoteFile}`));
  const localPeerPath = join(dataDir, 'sync-peers', `webdav-${peerId}.json`);

  // Initial sync downloads peer and populates remoteUsageStamps + local cache file
  const first = await service.syncUsage();
  assert.equal(first.downloaded, 1);
  assert.equal(usageGets().length, 1);
  assert.equal(existsSync(localPeerPath), true);

  // Second sync with intact local file skips downloading (stamp matches)
  const second = await service.syncUsage();
  assert.equal(second.downloaded, 0);
  assert.equal(usageGets().length, 1);

  // Delete the local peer cache file on disk; next non-forced sync must detect missing file and re-download
  rmSync(localPeerPath);
  assert.equal(existsSync(localPeerPath), false);

  const healed = await service.syncUsage();
  assert.equal(healed.downloaded, 1);
  assert.equal(usageGets().length, 2);
  assert.equal(existsSync(localPeerPath), true);
  const dashboard = usageSync.mergedDashboard();
  assert.ok(dashboard.devices.some(device => device.deviceId === peerId));
  assert.ok(dashboard.requests.some(request => request.id === 'req-heal-1'));
});

test('WebdavSyncSection enforces two-step delete confirmation, force syncNow, and safe localized error fallback', async () => {
  for (const lang of SUPPORTED_LANGUAGES) {
    const pack = getWebdavMessages(lang);
    assert.ok(pack.confirmDelete && pack.cancel && pack.webdavSyncFailed, lang);
    for (const key of ['confirmDelete', 'cancel', 'webdavSyncFailed']) {
      assert.doesNotMatch(pack[key], /[\u00b7\u2022\u2027\u30fb]/u, `${lang}/${key}`);
    }
  }

  const panelsCode = readFileSync(new URL('../lib/native-panels.js', import.meta.url), 'utf8');
  const i18nCode = readFileSync(new URL('../lib/native-i18n.js', import.meta.url), 'utf8');
  const hookStore = new Map();
  let curHooks = null;
  let stateIdx = 0;
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children: children.flat() }),
    Fragment: 'fragment',
    useId: () => 'id-webdav',
    useState: init => {
      const i = stateIdx++;
      if (!(i in curHooks)) curHooks[i] = typeof init === 'function' ? init() : init;
      const bag = curHooks;
      return [bag[i], val => { bag[i] = typeof val === 'function' ? val(bag[i]) : val; }];
    },
    useMemo: (fn, deps) => {
      const i = stateIdx++;
      const prev = curHooks[i];
      const changed = !prev || !deps || deps.length !== prev.deps.length || deps.some((d, idx) => d !== prev.deps[idx]);
      if (changed) curHooks[i] = { value: fn(), deps: deps ? [...deps] : null };
      return curHooks[i].value;
    },
    useEffect: (fn, deps) => {
      const i = stateIdx++;
      const prev = curHooks[i];
      const changed = !prev || !deps || deps.length !== prev.length || deps.some((d, idx) => d !== prev[idx]);
      if (changed) { curHooks[i] = deps ? [...deps] : null; fn(); }
    },
    useLayoutEffect: () => {},
    useRef: v => {
      const i = stateIdx++;
      if (!(i in curHooks)) curHooks[i] = { current: v };
      return curHooks[i];
    },
    useSyncExternalStore: (_, getSnap) => getSnap()
  };

  let opts = {
    enabled: true,
    language: 'en',
    updateChannel: 'beta',
    webdavEnabled: true,
    webdavUrl: 'https://dav.example/agy',
    webdavUsername: 'alice',
    webdavRemoteDir: 'agy-powertools',
    webdavSyncSettings: true,
    webdavSyncThemes: false,
    webdavSyncI18n: false,
    webdavSyncAccountMeta: false,
    webdavSyncUsage: true,
    webdavAutoSync: 'off',
    webdavMaxSnapshots: 20
  };
  const snapshots = [
    { file: 'agy-v1-a.json.gz', device: 'laptop', bytes: 2048, timestamp: 1_700_000_000_000 },
    { file: 'agy-v1-b.json.gz', device: 'desktop', bytes: 4096, timestamp: 1_700_000_100_000 }
  ];
  let statusError = 'ENOENT: /private/local/secret/webdav.json';
  let nextSyncNowError = 'toString';
  const webdavCalls = [];
  const messages = getWebdavMessages('en');

  const ctx = vm.createContext({
    React,
    Intl,
    URL,
    document: {
      createElement: () => ({ dataset: {}, textContent: '', remove() {} }),
      head: { append() {} },
      body: {},
      documentElement: { style: { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' } },
      createTreeWalker: () => ({ nextNode: () => null }),
      querySelectorAll: () => []
    },
    NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class { observe() {} disconnect() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    __agyToZhTw: toZhTw,
    __agyWebdavStrings: messages,
    __agyDashboard: {
      dateRange: () => ({ preset: 'weeklyQuota', start: 0, end: 1 }),
      summarizeRequests: () => ({ requests: [], success: 0, errors: 0, tokens: 0, inputTokens: 0, cacheReadTokens: 0, outputTokens: 0, cost: 0, priced: 0, points: [], models: [] }),
      distributionModels: () => [],
      subscriptionIdentity: () => ({ family: 'pro', style: 'pro', label: 'Pro' }),
      annotateCacheAnomalies: () => new Map()
    },
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
    Uy: props => ({ type: 'button', props, children: props.children || [] }),
    Sy: 'tooltip',
    dq: ({ name }) => ({ type: 'icon', props: { name }, children: [] }),
    HC: ({ children }) => ({ type: 'popover', props: {}, children }),
    IC: ({ children }) => ({ type: 'popover-trigger', props: {}, children }),
    JC: props => ({ type: 'popover-content', props, children: props.children || [] }),
    kT: ({ children }) => ({ type: 'select', props: {}, children }),
    lT: ({ children }) => ({ type: 'select-trigger', props: {}, children }),
    mT: ({ children }) => ({ type: 'select-menu', props: {}, children }),
    nT: props => ({ type: 'select-item', props, children: props.children || [] }),
    VP: props => ({ type: 'section', props, children: props.children || [] }),
    TP: props => ({ type: 'card', props, children: props.children || [] }),
    UP: props => ({ type: 'row', props, children: [props.label, props.description, props.rightElement, props.extraContent] }),
    XP: props => ({ type: 'switch', props, children: [] })
  });
  vm.runInContext(i18nCode, ctx);
  vm.runInContext(panelsCode, ctx);

  const panels = ctx.__agyPanels({
    t: s => s,
    state: () => null,
    options: () => opts,
    revision: () => 1,
    subscribe: () => () => {},
    fxRate: () => 6.7,
    capabilities: () => ({}),
    settingsError: () => '',
    customFontError: () => '',
    customFontNotice: () => '',
    fontInfo: () => ({}),
    proxyStatus: () => null,
    updateNotice: () => null,
    macDirectLauncher: () => null,
    change: async patch => { opts = { ...opts, ...patch }; },
    webdav: async (action, payload) => {
      webdavCalls.push(JSON.parse(JSON.stringify({ action, payload })));
      if (action === 'status') {
        return { enabled: true, passwordSaved: true, syncState: { lastSyncAt: 1_700_000_000_000, lastError: statusError } };
      }
      if (action === 'list') return { snapshots };
      if (action === 'syncNow') {
        return { syncState: { lastSyncAt: 1_700_000_200_000, lastError: nextSyncNowError } };
      }
      if (action === 'delete') return { deleted: true, file: payload.file };
      if (action === 'preview') {
        return { previewToken: 'tok-1', expires: Date.now() + 60_000, modes: { merge: { diff: {} }, replace: { diff: {} } } };
      }
      return {};
    }
  });

  const renderTree = (node, path = 'root') => {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map((child, idx) => renderTree(child, `${path}.${idx}`));
    if (typeof node.type === 'function') {
      const key = `${path}:${node.type.name || 'fn'}`;
      if (!hookStore.has(key)) hookStore.set(key, []);
      const prevHooks = curHooks, prevIdx = stateIdx;
      curHooks = hookStore.get(key);
      stateIdx = 0;
      let out;
      try { out = node.type({ ...node.props, children: node.children }); }
      finally { curHooks = prevHooks; stateIdx = prevIdx; }
      return renderTree(out, key);
    }
    return { ...node, children: (Array.isArray(node.children) ? node.children : [node.children]).map((child, idx) => renderTree(child, `${path}/${idx}`)) };
  };
  const findAll = (node, pred, out = []) => {
    if (!node || typeof node !== 'object') return out;
    if (Array.isArray(node)) { for (const x of node) findAll(x, pred, out); return out; }
    if (pred(node)) out.push(node);
    findAll(node.children, pred, out);
    return out;
  };
  const findById = (node, id) => findAll(node, n => n.props?.['data-testid'] === id)[0] || null;
  const collectText = node => {
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (!node || typeof node !== 'object') return '';
    if (Array.isArray(node)) return node.map(collectText).join(' ');
    return collectText(node.children);
  };

  let tree = renderTree(React.createElement(panels.Settings));
  findById(tree, 'agy-settings-cat-system').props.onClick();
  tree = renderTree(React.createElement(panels.Settings));
  await new Promise(r => setImmediate(r));
  tree = renderTree(React.createElement(panels.Settings));

  // 1. Raw unrecognized lastError never leaks raw path/text and falls back to localized webdavSyncFailed
  const errEl = findById(tree, 'agy-webdav-sync-error');
  assert.ok(errEl, 'sync error element must render');
  const errText = collectText(errEl).trim();
  assert.equal(errText, messages.webdavSyncFailed);
  assert.equal(errText.includes('ENOENT'), false);
  assert.equal(errText.includes('/private/local/secret'), false);

  // 2. Manual Sync now passes { force: true }, guards prototype keys, and renders known localized code (webdavAuth)
  findById(tree, 'agy-webdav-sync-now').props.onClick();
  await new Promise(r => setImmediate(r));
  tree = renderTree(React.createElement(panels.Settings));
  assert.deepEqual(webdavCalls.find(call => call.action === 'syncNow'), { action: 'syncNow', payload: { force: true } });
  assert.equal(collectText(findById(tree, 'agy-webdav-sync-error')).trim(), messages.webdavSyncFailed);

  nextSyncNowError = 'webdavAuth';
  findById(tree, 'agy-webdav-sync-now').props.onClick();
  await new Promise(r => setImmediate(r));
  tree = renderTree(React.createElement(panels.Settings));
  assert.equal(collectText(findById(tree, 'agy-webdav-sync-error')).trim(), messages.webdavAuth);

  // 3. Load snapshots and verify two-step delete confirmation
  findById(tree, 'agy-webdav-list').props.onClick();
  await new Promise(r => setImmediate(r));
  tree = renderTree(React.createElement(panels.Settings));
  assert.ok(findById(tree, 'agy-webdav-delete-agy-v1-a.json.gz'));
  assert.equal(findById(tree, 'agy-webdav-delete-confirm-agy-v1-a.json.gz'), null);

  // Clicking "Delete snapshot" toggles inline confirmation without calling delete
  findById(tree, 'agy-webdav-delete-agy-v1-a.json.gz').props.onClick();
  tree = renderTree(React.createElement(panels.Settings));
  assert.equal(webdavCalls.filter(call => call.action === 'delete').length, 0);
  const confirmBtn = findById(tree, 'agy-webdav-delete-confirm-agy-v1-a.json.gz');
  const cancelBtn = findById(tree, 'agy-webdav-delete-cancel-agy-v1-a.json.gz');
  assert.ok(confirmBtn && cancelBtn, 'confirm and cancel buttons must render');
  assert.equal(collectText(confirmBtn).trim(), messages.confirmDelete);
  assert.equal(collectText(cancelBtn).trim(), messages.cancel);

  // Clicking Cancel resets confirmation without calling delete
  cancelBtn.props.onClick();
  tree = renderTree(React.createElement(panels.Settings));
  assert.equal(webdavCalls.filter(call => call.action === 'delete').length, 0);
  assert.equal(findById(tree, 'agy-webdav-delete-confirm-agy-v1-a.json.gz'), null);
  assert.ok(findById(tree, 'agy-webdav-delete-agy-v1-a.json.gz'));

  // Triggering another action (Refresh) resets pending confirmation without calling delete
  findById(tree, 'agy-webdav-delete-agy-v1-a.json.gz').props.onClick();
  tree = renderTree(React.createElement(panels.Settings));
  assert.ok(findById(tree, 'agy-webdav-delete-confirm-agy-v1-a.json.gz'));
  findById(tree, 'agy-webdav-list').props.onClick();
  await new Promise(r => setImmediate(r));
  tree = renderTree(React.createElement(panels.Settings));
  assert.equal(webdavCalls.filter(call => call.action === 'delete').length, 0);
  assert.equal(findById(tree, 'agy-webdav-delete-confirm-agy-v1-a.json.gz'), null);

  // Confirming delete executes delete exactly once and removes the row
  findById(tree, 'agy-webdav-delete-agy-v1-a.json.gz').props.onClick();
  tree = renderTree(React.createElement(panels.Settings));
  findById(tree, 'agy-webdav-delete-confirm-agy-v1-a.json.gz').props.onClick();
  await new Promise(r => setImmediate(r));
  tree = renderTree(React.createElement(panels.Settings));
  assert.deepEqual(webdavCalls.filter(call => call.action === 'delete'), [{ action: 'delete', payload: { file: 'agy-v1-a.json.gz' } }]);
  assert.equal(findById(tree, 'agy-webdav-delete-agy-v1-a.json.gz'), null);
  assert.ok(findById(tree, 'agy-webdav-delete-agy-v1-b.json.gz'));

  panels.dispose();
});

test('Issue #383: S3 backend syncs snapshots and usage end-to-end, keeps credentials in keyring only, and cleans/rolls back on config change', async t => {
  const objects = new Map();
  const s3ListXml = items => `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><IsTruncated>false</IsTruncated>${items.map(({ key, size, modified }) => `<Contents><Key>${key}</Key><LastModified>${modified}</LastModified><Size>${size}</Size></Contents>`).join('')}</ListBucketResult>`;
  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const url = new URL(req.url, endpointUrl);
      if (!String(req.headers.authorization || '').startsWith('AWS4-HMAC-SHA256 ')) {
        res.writeHead(403).end('<Error><Code>AccessDenied</Code></Error>');
        return;
      }
      if (req.method === 'GET' && url.searchParams.get('list-type') === '2') {
        const prefix = url.searchParams.get('prefix') || '';
        const items = [...objects.entries()]
          .filter(([key]) => key.startsWith(prefix) && !key.slice(prefix.length).includes('/'))
          .map(([key, value]) => ({ key, size: value.bytes.length, modified: new Date(value.timestamp).toISOString() }));
        res.writeHead(200, { 'Content-Type': 'application/xml' }).end(s3ListXml(items));
        return;
      }
      const key = decodeURIComponent(url.pathname.replace(/^\/[^/]+\//, ''));
      if (req.method === 'PUT') {
        if (req.headers['if-none-match'] === '*' && objects.has(key)) { res.writeHead(412).end(); return; }
        objects.set(key, { bytes: body, timestamp: Date.now() });
        res.writeHead(200).end();
        return;
      }
      if (req.method === 'GET') {
        const item = objects.get(key);
        if (!item) { res.writeHead(404).end(); return; }
        res.writeHead(200, { 'Content-Type': 'application/gzip' }).end(item.bytes);
        return;
      }
      if (req.method === 'DELETE') {
        res.writeHead(objects.delete(key) ? 204 : 404).end();
        return;
      }
      res.writeHead(400).end();
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const endpointUrl = `http://127.0.0.1:${server.address().port}`;

  const dataDir = mkdtempSync(join(tmpdir(), 'agy-s3-sync-test-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const appDataDir = join(dataDir, 'app-data');
  seedConversationDb(appDataDir, 'conv-s3-1', { requestId: 'req-s3-1', inTok: 120, cacheTok: 10, outTok: 60, sec: 1730000000 });
  const settings = createSettingsStore(dataDir);
  settings.set({
    updateChannel: 'beta',
    webdavEnabled: true,
    webdavProvider: 's3',
    s3Endpoint: endpointUrl,
    s3Region: 'auto',
    s3Bucket: 'my-bucket',
    s3Prefix: 'sync',
    s3PathStyle: true,
    webdavSyncSettings: true,
    webdavSyncThemes: false,
    webdavSyncI18n: false,
    webdavSyncAccountMeta: false,
    webdavSyncUsage: true,
    webdavMaxSnapshots: 1
  });
  const accounts = createAccountsStore(dataDir, { vault: {} });
  const secrets = new Map();
  const keyring = {
    present: key => secrets.has(key),
    read: key => secrets.get(key) || '',
    write: (key, val) => { secrets.set(key, val); },
    delete: key => { secrets.delete(key); }
  };
  const usageSync = createUsageSyncCoordinator({
    dataDir,
    appDataDirGetter: () => appDataDir,
    settingsGetter: () => settings.get(),
    env: {},
    home: dataDir
  });
  const sync = createWebdavSync({
    dataDir, settings, accounts, keyring, device: 'Office PC',
    usageSync,
    getUsageExportContext: () => ({ activeEmail: 'user@example.com', knownAccountCount: 1, now: Date.now() })
  });
  const ak = 'AKIA-TEST-KEY-123';
  const sk = 'SECRET-TEST-KEY-456';

  assert.deepEqual(await sync.dispatch('status'), { enabled: true, passwordSaved: false });
  await assert.rejects(() => sync.dispatch('test'), { code: 'webdavAuth' });

  // Save S3 credentials into keyring and confirm settings.json never stores them
  assert.deepEqual(await sync.dispatch('password', { accessKeyId: ak, secretAccessKey: sk }), { passwordSaved: true });
  assert.equal((await sync.dispatch('status')).passwordSaved, true);
  const rawSettings = readFileSync(join(dataDir, 'settings.json'), 'utf8');
  assert.equal(rawSettings.includes(ak), false);
  assert.equal(rawSettings.includes(sk), false);

  assert.deepEqual(await sync.dispatch('test'), { connected: true });
  const firstUpload = await sync.dispatch('upload');
  assert.equal(firstUpload.duplicate, false);
  assert.equal((await sync.dispatch('upload')).duplicate, true);

  const listResult = await sync.dispatch('list');
  assert.equal(listResult.snapshots.length, 1);
  const snapshotFile = listResult.snapshots[0].file;

  // Modify a portable setting, then preview + apply restore to revert it
  settings.set({ tokenUnit: 'zh' });
  const preview = await sync.dispatch('preview', { file: snapshotFile });
  assert.ok(preview.previewToken);
  const applied = await sync.dispatch('apply', { file: snapshotFile, previewToken: preview.previewToken, mode: 'merge' });
  assert.equal(applied.restored, true);
  assert.equal(settings.get().tokenUnit, DEFAULT_SETTINGS.tokenUnit);

  // Sync usage + config via syncNow
  const synced = await sync.syncNow({ force: true });
  assert.ok(synced.usage?.uploaded);
  assert.ok([...objects.keys()].some(key => key.startsWith('sync/usage/agy-usage-v1-')));

  // Delete snapshot
  const deleted = await sync.delete({ file: snapshotFile });
  assert.equal(deleted.deleted, true);
  assert.equal(deleted.snapshots.length, 0);

  // Failed configure write rolls back removed S3 credentials
  const s3Scope = `s3|${endpointUrl}|my-bucket`;
  await assert.rejects(
    () => sync.configure({ s3Bucket: 'next-bucket' }, () => { throw new Error('disk-full'); }),
    /disk-full/
  );
  assert.equal(await keyring.present(s3Scope), true);

  // Changing bucket deletes old credentials and invalidates saved status
  await sync.configure({ s3Bucket: 'next-bucket' });
  assert.equal(await keyring.present(s3Scope), false);
  assert.equal((await sync.dispatch('status')).passwordSaved, false);

  // Resetting clears newly saved S3 credentials
  const nextScope = `s3|${endpointUrl}|next-bucket`;
  await sync.dispatch('password', { accessKeyId: ak, secretAccessKey: sk });
  assert.equal(await keyring.present(nextScope), true);
  await sync.configure(WEBDAV_DEFAULTS, () => settings.reset(), { resetting: true });
  assert.equal(await keyring.present(nextScope), false);
});

test('Issue #383: WebdavSyncSection switches to S3 provider, saves config and AK/SK credentials, and tests connection', async () => {
  const panelsCode = readFileSync(new URL('../lib/native-panels.js', import.meta.url), 'utf8');
  const i18nCode = readFileSync(new URL('../lib/native-i18n.js', import.meta.url), 'utf8');
  const hookStore = new Map();
  let curHooks = null;
  let stateIdx = 0;
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children: children.flat() }),
    Fragment: 'fragment',
    useId: () => 'id-s3',
    useState: init => {
      const i = stateIdx++;
      if (!(i in curHooks)) curHooks[i] = typeof init === 'function' ? init() : init;
      const bag = curHooks;
      return [bag[i], val => { bag[i] = typeof val === 'function' ? val(bag[i]) : val; }];
    },
    useMemo: (fn, deps) => {
      const i = stateIdx++;
      const prev = curHooks[i];
      const changed = !prev || !deps || deps.length !== prev.deps.length || deps.some((d, idx) => d !== prev.deps[idx]);
      if (changed) curHooks[i] = { value: fn(), deps: deps ? [...deps] : null };
      return curHooks[i].value;
    },
    useEffect: (fn, deps) => {
      const i = stateIdx++;
      const prev = curHooks[i];
      const changed = !prev || !deps || deps.length !== prev.length || deps.some((d, idx) => d !== prev[idx]);
      if (changed) { curHooks[i] = deps ? [...deps] : null; fn(); }
    },
    useLayoutEffect: () => {},
    useRef: v => {
      const i = stateIdx++;
      if (!(i in curHooks)) curHooks[i] = { current: v };
      return curHooks[i];
    },
    useSyncExternalStore: (_, getSnap) => getSnap()
  };

  let opts = {
    enabled: true,
    language: 'en',
    updateChannel: 'beta',
    ...WEBDAV_DEFAULTS,
    webdavEnabled: true,
    webdavProvider: 's3'
  };
  let credsSaved = false;
  const calls = [];
  const messages = getWebdavMessages('en');

  const ctx = vm.createContext({
    React,
    Intl,
    URL,
    document: {
      createElement: () => ({ dataset: {}, textContent: '', remove() {} }),
      head: { append() {} },
      body: {},
      documentElement: { style: { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' } },
      createTreeWalker: () => ({ nextNode: () => null }),
      querySelectorAll: () => []
    },
    NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class { observe() {} disconnect() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    __agyToZhTw: toZhTw,
    __agyWebdavStrings: messages,
    __agyDashboard: {
      dateRange: () => ({ preset: 'weeklyQuota', start: 0, end: 1 }),
      summarizeRequests: () => ({ requests: [], success: 0, errors: 0, tokens: 0, inputTokens: 0, cacheReadTokens: 0, outputTokens: 0, cost: 0, priced: 0, points: [], models: [] }),
      distributionModels: () => [],
      subscriptionIdentity: () => ({ family: 'pro', style: 'pro', label: 'Pro' }),
      annotateCacheAnomalies: () => new Map()
    },
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
    Uy: props => ({ type: 'button', props, children: props.children || [] }),
    Sy: 'tooltip',
    dq: ({ name }) => ({ type: 'icon', props: { name }, children: [] }),
    HC: ({ children }) => ({ type: 'popover', props: {}, children }),
    IC: ({ children }) => ({ type: 'popover-trigger', props: {}, children }),
    JC: props => ({ type: 'popover-content', props, children: props.children || [] }),
    kT: ({ children }) => ({ type: 'select', props: {}, children }),
    lT: ({ children }) => ({ type: 'select-trigger', props: {}, children }),
    mT: ({ children }) => ({ type: 'select-menu', props: {}, children }),
    nT: props => ({ type: 'select-item', props, children: props.children || [] }),
    VP: props => ({ type: 'section', props, children: props.children || [] }),
    TP: props => ({ type: 'card', props, children: props.children || [] }),
    UP: props => ({ type: 'row', props, children: [props.rightElement, props.extraContent].filter(Boolean) }),
    XP: props => ({ type: 'switch', props, children: [] }),
    Wz: props => ({ type: 'modal', props, children: props.children || [] }),
    pT: props => ({ type: 'div', props, children: props.children || [] }),
    vP: props => ({ type: 'div', props, children: props.children || [] })
  });
  vm.runInContext(i18nCode, ctx);
  vm.runInContext(panelsCode, ctx);

  const panels = ctx.__agyPanels({
    t: s => s,
    state: () => null,
    options: () => opts,
    revision: () => 1,
    subscribe: () => () => {},
    fxRate: () => 6.7,
    capabilities: () => ({}),
    settingsError: () => '',
    customFontError: () => '',
    customFontNotice: () => '',
    fontInfo: () => ({}),
    proxyStatus: () => null,
    updateNotice: () => null,
    macDirectLauncher: () => null,
    change: async patch => { opts = { ...opts, ...patch }; },
    webdav: async (action, payload) => {
      calls.push(JSON.parse(JSON.stringify({ action, payload })));
      if (action === 'status') return { enabled: true, passwordSaved: credsSaved };
      if (action === 'configure') {
        opts = { ...opts, ...payload.settings };
        return { settings: { ...opts } };
      }
      if (action === 'password') {
        credsSaved = payload.clear !== true;
        return { passwordSaved: credsSaved };
      }
      if (action === 'test') return { connected: true };
      return {};
    }
  });

  const renderNode = (node, path = 'root') => {
    if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') return node;
    if (Array.isArray(node)) return node.map((child, i) => renderNode(child, `${path}[${i}]`));
    if (typeof node.type === 'function') {
      const key = `${path}:${node.props?.key ?? node.type.name}`;
      if (!hookStore.has(key)) hookStore.set(key, []);
      const prevHooks = curHooks, prevIdx = stateIdx;
      curHooks = hookStore.get(key);
      stateIdx = 0;
      let out;
      try { out = node.type({ ...node.props, children: node.children }); }
      finally { curHooks = prevHooks; stateIdx = prevIdx; }
      return renderNode(out, key);
    }
    return { ...node, children: (Array.isArray(node.children) ? node.children : [node.children]).map((child, i) => renderNode(child, `${path}.${node.type}[${i}]`)) };
  };
  const findById = (node, id) => {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) { for (const c of node) { const h = findById(c, id); if (h) return h; } return null; }
    if (node.props?.['data-testid'] === id) return node;
    return findById(node.children, id);
  };

  let tree = renderNode(React.createElement(panels.Settings));
  findById(tree, 'agy-settings-cat-system').props.onClick();
  tree = renderNode(React.createElement(panels.Settings));

  assert.ok(findById(tree, 'agy-webdav-provider'));
  findById(tree, 'agy-s3-endpoint').props.onChange({ target: { value: 'https://r2.example.com' } });
  findById(tree, 'agy-s3-region').props.onChange({ target: { value: 'auto' } });
  findById(tree, 'agy-s3-bucket').props.onChange({ target: { value: 'my-bucket' } });
  findById(tree, 'agy-s3-prefix').props.onChange({ target: { value: 'team/sync' } });
  findById(tree, 'agy-s3-path-style').props.onCheckedChange(false);
  tree = renderNode(React.createElement(panels.Settings));

  findById(tree, 'agy-s3-save-config').props.onClick();
  await new Promise(r => setImmediate(r));
  tree = renderNode(React.createElement(panels.Settings));

  assert.deepEqual(
    calls.find(c => c.action === 'configure'),
    {
      action: 'configure',
      payload: {
        settings: {
          webdavProvider: 's3',
          s3Endpoint: 'https://r2.example.com',
          s3Region: 'auto',
          s3Bucket: 'my-bucket',
          s3Prefix: 'team/sync',
          s3PathStyle: false
        }
      }
    }
  );

  findById(tree, 'agy-s3-access-key').props.onChange({ target: { value: 'AKIA123' } });
  findById(tree, 'agy-s3-secret-key').props.onChange({ target: { value: 'SECRET456' } });
  tree = renderNode(React.createElement(panels.Settings));
  findById(tree, 'agy-s3-save-credentials').props.onClick();
  await new Promise(r => setImmediate(r));
  tree = renderNode(React.createElement(panels.Settings));

  assert.deepEqual(
    calls.find(c => c.action === 'password'),
    { action: 'password', payload: { accessKeyId: 'AKIA123', secretAccessKey: 'SECRET456' } }
  );
  assert.ok(findById(tree, 'agy-s3-clear-credentials'));

  findById(tree, 'agy-webdav-test').props.onClick();
  await new Promise(r => setImmediate(r));
  assert.ok(calls.some(c => c.action === 'test'));

  findById(tree, 'agy-s3-clear-credentials').props.onClick();
  await new Promise(r => setImmediate(r));
  assert.ok(calls.some(c => c.action === 'password' && c.payload.clear === true));

  panels.dispose();
});
