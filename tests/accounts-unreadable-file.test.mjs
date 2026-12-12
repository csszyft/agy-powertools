import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAccountsStore } from '../lib/accounts.mjs';
import { createQuotaTracker } from '../lib/quota.mjs';

const alpha = { id: 'alpha', email: 'alpha@example.com', note: 'A' };
const beta = { id: 'beta', email: 'beta@example.com', note: '备注 B' };
const twoAccounts = { version: 2, activeId: alpha.id, accounts: [alpha, beta] };
const valid = JSON.stringify(twoAccounts);
const truncated = '{"version":2,"accounts":[{"id":"alpha","email":"alp';
const invalidBytes = Buffer.from(valid);
invalidBytes[invalidBytes.indexOf('备注')] = 0xff;
const unreadable = { code: 'ACCOUNTS_UNREADABLE', message: /accounts\.json.*重试/ };

function fixture(context, vault = { supported: false }) {
  const dir = mkdtempSync(join(tmpdir(), 'agy-accounts-file-'));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  const store = createAccountsStore(dir, { home: dir, userDataDir: dir, env: {}, vault, appStoragePath: null });
  return { dir, path: join(dir, 'accounts.json'), store };
}

test('plain and BOM-prefixed accounts keep their original ids and notes through both sync paths', async context => {
  const { store, path } = fixture(context);
  for (const prefix of ['', '\uFEFF']) {
    for (const sync of [store.syncActive, store.syncActiveAsync]) {
      writeFileSync(path, prefix + valid);
      const result = await sync({ email: alpha.email });
      assert.equal(result.activeId, alpha.id);
      assert.equal(result.accounts.length, 2);
      const saved = JSON.parse(readFileSync(path, 'utf8'));
      assert.deepEqual(saved.accounts.map(({ id, note }) => [id, note]), [['alpha', 'A'], ['beta', beta.note]]);
    }
  }
});

for (const [name, content, reason] of [
  ['truncated JSON', truncated, /JSON/],
  ['empty file', '', /JSON/],
  ['invalid UTF-8 inside a note', invalidBytes, /UTF-8/],
  ['invalid list', '{"accounts":{}}', /列表/],
  ['missing id', { email: beta.email }, /第 2 条/],
  ['missing email', { id: beta.id }, /第 2 条/],
  ['empty id', { ...beta, id: ' ' }, /第 2 条/],
  ['invalid email', { ...beta, email: 123 }, /第 2 条/],
  ['duplicate id', { ...beta, id: alpha.id }, /重复/],
  ['duplicate email', { ...beta, email: alpha.email.toUpperCase() }, /重复/]
]) {
  test(`${name} blocks account and credential changes without blocking startup or recovery`, async context => {
    const calls = [];
    const vault = { supported: true, targetFor: id => id };
    for (const method of ['inspectManyAsync', 'saveActiveTo', 'saveActiveToAsync', 'removeSaved', 'restoreToActive', 'copy']) {
      vault[method] = () => { calls.push(method); };
    }
    const { store, path, dir } = fixture(context, vault);
    const before = Buffer.isBuffer(content) ? content : Buffer.from(typeof content === 'string'
      ? content : JSON.stringify({ ...twoAccounts, accounts: [alpha, content] }));
    writeFileSync(path, before);
    assert.doesNotThrow(() => createQuotaTracker(dir));
    assert.equal(store.count(), 0);
    const warning = store.list();
    assert.equal(warning.vaultSupported, false);
    assert.equal(warning.canRecordQuota, false);
    assert.match(warning.vaultReason, reason);
    assert.doesNotMatch(warning.vaultReason, /@example|备注/);
    assert.deepEqual(await store.listAsync(), warning);
    assert.equal(store.previousWorkingAccount(), null);
    for (const action of [
      () => store.syncActive(alpha), () => store.refreshCredentials(), () => store.prepareAdd(),
      () => store.completeAdd(beta), () => store.removeAccount(alpha.id), () => store.switchAccount(alpha.id),
      () => store.restorePreviousAccount(alpha.id), () => store.reorderAccounts([]), () => store.setAccountNote(alpha.id, 'new'),
      () => store.refreshLocalQuotas(), () => store.recordQuotaSnapshot(alpha.email, [{ displayName: 'quota' }]),
      () => store.readSyncMetadata(), () => store.writeSyncMetadata([])
    ]) assert.throws(action, unreadable);
    await assert.rejects(store.syncActiveAsync(alpha), unreadable);
    await assert.rejects(store.refreshCredentialsAsync(), unreadable);
    assert.deepEqual(calls, []);
    assert.deepEqual(readFileSync(path), before);
    vault.supported = false;
    writeFileSync(path, valid);
    assert.equal(store.count(), 2);
    assert.equal((await store.syncActiveAsync(alpha)).accounts.length, 2);
    assert.equal(store.canRecordQuota(alpha.email), true);
    writeFileSync(path, before);
    await assert.rejects(store.syncActiveAsync(alpha), unreadable);
    assert.equal(store.canRecordQuota(alpha.email), false);
  });
}

test('only an absent file may initialize a new account list', context => {
  const { store, path } = fixture(context);
  mkdirSync(path);
  assert.throws(() => store.syncActive(alpha), unreadable);
  rmSync(path, { recursive: true });
  assert.equal(store.syncActive(alpha).accounts.length, 1);
});

test('a file damaged during an asynchronous vault read stops the backup even for an initially empty list', async context => {
  const calls = [];
  const { store, path } = fixture(context, {
    supported: true, targetFor: id => id,
    async inspectManyAsync() {
      writeFileSync(path, truncated);
      return new Map();
    },
    saveActiveTo() { calls.push('sync'); },
    saveActiveToAsync() { calls.push('async'); }
  });
  await assert.rejects(store.syncActiveAsync(alpha), unreadable);
  assert.deepEqual(calls, []);
  assert.equal(readFileSync(path, 'utf8'), truncated);
});
