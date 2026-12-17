import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createAccountsStore } from '../lib/accounts.mjs';
import { ACTIVE_TARGET, createCredentialVault, extractCredentialMeta } from '../lib/credential-vault.mjs';
import { ACCOUNT_IMPORT_MAX_CHARS, maskRefreshToken, parseAccountImport } from '../lib/account-transfer.mjs';

const tokenA = '1//FAKE-test-only-refresh-AAAA';
const tokenB = '1//FAKE-test-only-refresh-BBBB';
const tokenC = '1//FAKE-test-only-refresh-CCCC';
const alpha = 'alpha@example.test';
const beta = 'beta@example.test';
const gamma = 'gamma@example.test';

function credentialFor(email, refreshToken) {
  const payload = {
    writer_id: 'fixture-with-Unicode-测试',
    extra_field: { future: ['✓', 1] },
    token: {
      access_token: 'FAKE-test-only-access', token_type: 'Bearer', refresh_token: refreshToken,
      expiry: '2026-12-21T23:59:59Z', expires_in: 3600
    },
    auth_method: 'consumer',
    id_token_email: email
  };
  return ` \r\n${JSON.stringify(payload, null, 4).replaceAll('\n', '\r\n')}\r\n `;
}

function transferFile(accounts, version = 1) {
  return JSON.stringify({ format: 'agy-powertools-accounts', version, exportedAt: '2026-12-11T00:00:00Z', accounts });
}

test('account import parser accepts versioned JSON and preserves every character of a credential', () => {
  const credential = credentialFor(alpha, tokenA);
  const parsed = parseAccountImport('\uFEFF' + transferFile([{ email: ` ${alpha.toUpperCase()} `, credential }]));
  assert.deepEqual(parsed.entries, [{
    email: alpha, credential, maskedToken: maskRefreshToken(tokenA), refreshHash: extractCredentialMeta(credential).refreshHash
  }]);
});

test('account import parser rejects malformed, mismatched, duplicate and unsupported data without exposing secrets', () => {
  const credential = credentialFor(alpha, tokenA);
  const truncated = `{"token":{"access_token":"${tokenB}","refresh_token":"${tokenA}"`;
  const entries = [
    null, { email: alpha, credential: truncated }, { email: alpha, credential: JSON.parse(credential) },
    { email: beta, credential }, { email: alpha, credential: credential.replace('FAKE-test-only-access', '') },
    { email: alpha, credential }, { email: alpha.toUpperCase(), credential },
    { email: beta, credential: credentialFor(beta, tokenA) }, { email: beta, credential: credentialFor(beta, tokenB) },
    { email: gamma, refresh_token: tokenC }
  ];
  const results = parseAccountImport(transferFile(entries)).entries;
  assert.deepEqual(results.map(e => e.status || e.email), [
    'invalid-format', 'invalid-format', 'invalid-format', 'invalid-format', 'invalid-format',
    alpha, 'duplicate', 'duplicate', beta, 'refresh-token-only'
  ]);
  assert.equal(JSON.stringify(results.slice(0, 5)).includes(tokenA), false);
  assert.equal(JSON.stringify(results.slice(0, 5)).includes(tokenB), false);
  assert.deepEqual(parseAccountImport(transferFile(entries, 2)), { error: 'invalid-format' });
  assert.deepEqual(parseAccountImport(transferFile([])), { error: 'invalid-format' });
  assert.deepEqual(parseAccountImport(truncated), { error: 'invalid-format' });
  assert.deepEqual(parseAccountImport(' '.repeat(ACCOUNT_IMPORT_MAX_CHARS + 1)), { error: 'input-too-large' });
});

test('token masks show the first six and last four characters without exposing short tokens', () => {
  assert.equal(maskRefreshToken(tokenA), '1//FAK…AAAA');
  assert.equal(maskRefreshToken('1//FAKE'), '***');
  assert.equal(maskRefreshToken(''), '');
});

test('account transfer is unavailable to non-Windows vaults and WSL', () => {
  for (const backend of ['darwin-keychain', 'linux-secret-service', 'wsl-wincred', 'win32-credman']) {
    const store = createAccountsStore(undefined, { wsl: backend === 'win32-credman', vault: {
      backend, supported: true, readTargetEnvelope: () => assert.fail(), writeTargetEnvelope: () => assert.fail()
    } });
    assert.equal(store.importAccounts(tokenA).importError, 'unavailable');
    assert.equal(store.exportAccounts().exportError, 'unavailable');
  }
});

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'agy-account-transfer-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const saved = new Map();
  let active = credentialFor(alpha, tokenA);
  let clock = 1_796_000_000_000;
  let launch;
  let launchCount = 0;
  let blockedRelaunch = false;
  const info = envelope => envelope ? {
    exists: true,
    ...extractCredentialMeta(envelope),
    hash: createHash('sha256').update(envelope).digest('hex').slice(0, 12).toUpperCase()
  } : { exists: false };
  const vault = {
    supported: true,
    backend: 'win32-credman',
    targetFor: id => id,
    inspectSaved: id => info(saved.get(id)),
    inspectActive: () => info(active),
    saveActiveTo(id) {
      saved.set(id, active);
      return { ok: true, ...info(active) };
    },
    readTargetEnvelope(id) { return { ok: true, ...info(saved.get(id)), envelope: saved.get(id) }; },
    writeTargetEnvelope(id, envelope) {
      saved.set(id, envelope);
      return { ok: true, ...info(envelope) };
    },
    copy(from, to, { expectedEmail, expectedHash }) {
      const entry = info(saved.get(from));
      if (entry.email !== expectedEmail || entry.hash !== expectedHash) return { ok: false };
      saved.set(to, saved.get(from));
      return { ok: true, ...entry };
    },
    removeSaved: id => saved.delete(id),
    restoreToActive() { assert.fail('Only the worker may restore the live credential'); }
  };
  const store = createAccountsStore(dir, { vault, userDataDir: dir, now: () => clock, relaunch: opts => {
    launch = opts.credentialSwitch;
    launchCount++;
    return blockedRelaunch ? { scheduled: false, reason: tokenC } : { scheduled: true };
  } });
  const alphaId = store.syncActive({ email: alpha }).activeId;
  const importCredential = (email, token) => store.importAccounts(transferFile([{ email, credential: credentialFor(email, token) }]));
  const account = email => store.list().accounts.find(a => a.email === email);
  const ack = (failed = false) => {
    if (!failed) active = saved.get(launch.accountId);
    writeFileSync(join(dir, 'relaunch-ack.json'), JSON.stringify(failed
      ? { failedSwitchId: launch.switchId, ok: false, reason: 'credential-switch-failed', at: clock }
      : { appliedSwitchId: launch.switchId, state: 'launched', ok: true, at: clock }));
    clock += 21_000;
  };
  return { dir, store, vault, alphaId, importCredential, account, ack, saved,
    active: () => active, launch: () => launch, launchCount: () => launchCount, blockRelaunch: () => { blockedRelaunch = true; } };
}

test('an unreadable account list prevents imports from creating or replacing saved credentials', context => {
  const { dir, saved, importCredential, active } = fixture(context);
  const path = join(dir, 'accounts.json');
  const before = new Map(saved);
  const login = active();
  const truncated = '{"accounts":[';
  writeFileSync(path, truncated);
  for (const email of [alpha, beta]) {
    assert.throws(() => importCredential(email, tokenB), { code: 'ACCOUNTS_UNREADABLE' });
  }
  assert.deepEqual(saved, before);
  assert.equal(active(), login);
  assert.equal(readFileSync(path, 'utf8'), truncated);
});

test('import adds or updates the same vault account and leaves the live login untouched', t => {
  const f = fixture(t);
  const before = f.active();
  const added = f.importCredential(beta, tokenB);
  assert.equal(added.accountTransferAvailable, true);
  assert.deepEqual(added.results, [{ status: 'added', email: beta, maskedToken: maskRefreshToken(tokenB) }]);
  const id = f.account(beta).id;
  f.store.renameAccount(id, 'Backup');
  assert.deepEqual(f.importCredential(beta.toUpperCase(), tokenC).results, [
    { status: 'updated', email: beta, maskedToken: maskRefreshToken(tokenC) }
  ]);
  assert.equal(f.account(beta).id, id);
  assert.equal(f.account(beta).alias, 'Backup');
  assert.equal(f.account(beta).unverified, true);
  assert.equal(f.saved.get(id), credentialFor(beta.toUpperCase(), tokenC));
  assert.deepEqual(f.importCredential(gamma, tokenC).results, [{ status: 'duplicate', maskedToken: maskRefreshToken(tokenC) }]);
  assert.equal(f.active(), before);
  assert.equal(f.launchCount(), 0);
  assert.equal(readFileSync(join(f.dir, 'accounts.json'), 'utf8').includes(tokenC), false);
});

test('export keeps vault order, omits missing credentials and round trips complete envelopes', t => {
  const f = fixture(t);
  f.importCredential(beta, tokenB);
  f.importCredential(gamma, tokenC);
  f.saved.delete(f.account(gamma).id);
  const betaId = f.account(beta).id;
  const result = f.store.exportAccounts();
  const exported = JSON.parse(result.content);
  assert.deepEqual(exported, {
    format: 'agy-powertools-accounts', version: 1, exportedAt: new Date(1_796_000_000_000).toISOString(),
    accounts: [{ email: alpha, credential: f.active() }, { email: beta, credential: f.saved.get(betaId) }]
  });
  assert.equal(result.filename, `agy-powertools-accounts-${exported.exportedAt.slice(0, 10)}.json`);
  assert.equal(result.content.includes(tokenC), false);
  const subset = f.store.exportAccounts([betaId, betaId, 'unlisted-id']);
  assert.deepEqual(JSON.parse(subset.content).accounts, exported.accounts.slice(1));
  assert.deepEqual(f.store.exportAccounts([f.account(gamma).id]), { exportError: 'no-credentials' });
  f.store.removeAccount(betaId);
  assert.equal(f.saved.has(betaId), false);
  assert.deepEqual(f.store.importAccounts(subset.content).results, [{ status: 'added', email: beta, maskedToken: maskRefreshToken(tokenB) }]);
  assert.equal(f.saved.get(f.account(beta).id), exported.accounts[1].credential);
  assert.equal(f.account(beta).unverified, true);
  assert.equal(f.launchCount(), 0);
});

test('import with selected emails writes only the chosen accounts and keeps the default import-all path', t => {
  const f = fixture(t);
  const file = transferFile([
    { email: beta, credential: credentialFor(beta, tokenB) },
    { email: gamma, credential: credentialFor(gamma, tokenC) }
  ]);
  const writes = [];
  const write = f.vault.writeTargetEnvelope;
  f.vault.writeTargetEnvelope = (id, envelope, opts) => { writes.push(opts?.expectedEmail); return write(id, envelope, opts); };

  const picked = f.store.importAccounts(file, [` ${gamma.toUpperCase()} `]);
  assert.deepEqual(picked.results, [{ status: 'added', email: gamma, maskedToken: maskRefreshToken(tokenC) }]);
  assert.deepEqual(writes, [gamma]);
  assert.equal(f.account(beta), undefined);
  assert.ok(f.account(gamma));

  assert.deepEqual(f.store.importAccounts(file, []).results, []);
  assert.deepEqual(writes, [gamma]);
  assert.deepEqual(f.store.importAccounts(file, 'beta'), { importError: 'invalid-format' });
  assert.deepEqual(writes, [gamma]);

  assert.deepEqual(f.store.importAccounts(file).results.map(result => [result.status, result.email]), [
    ['added', beta], ['updated', gamma]
  ]);
  assert.deepEqual(writes, [gamma, beta, gamma]);
  assert.equal(f.launchCount(), 0);
});

test('export drops legacy incomplete slots and returns generic errors for unsafe reads', t => {
  const f = fixture(t);
  f.importCredential(beta, tokenB);
  f.saved.set(f.account(beta).id, credentialFor(beta, tokenB).replace('FAKE-test-only-access', ''));
  assert.deepEqual(JSON.parse(f.store.exportAccounts().content).accounts.map(entry => entry.email), [alpha]);
  f.vault.readTargetEnvelope = () => ({ ok: false, error: tokenB });
  assert.deepEqual(f.store.exportAccounts(), { exportError: 'export-failed' });
  f.vault.readTargetEnvelope = () => { throw new Error(tokenB); };
  assert.deepEqual(f.store.exportAccounts(), { exportError: 'export-failed' });
  f.vault.readTargetEnvelope = () => ({ ok: true, exists: true, envelope: f.active(), hash: '000000000000' });
  assert.deepEqual(f.store.exportAccounts(), { exportError: 'export-failed' });
});

test('Refresh Token only files and pasted tokens never write to the vault or touch the live account', t => {
  const f = fixture(t);
  let writes = 0;
  f.vault.writeTargetEnvelope = () => { writes++; throw new Error('unexpected write'); };
  const legacy = { email: beta, refresh_token: tokenB };
  for (const input of [tokenB, JSON.stringify(legacy), JSON.stringify([legacy]), transferFile([legacy]),
    JSON.stringify({ accounts: [{ email: beta, token: { refresh_token: tokenB } }] })]) {
    assert.deepEqual(f.store.importAccounts(input), { importError: 'refresh-token-only' });
  }
  assert.equal(writes, 0);
  assert.equal(f.launchCount(), 0);
  assert.equal(f.store.list().activeId, f.alphaId);
  assert.deepEqual(f.store.list().accounts.map(account => account.email), [alpha]);
  assert.equal(f.active(), credentialFor(alpha, tokenA));
});

test('Windows target envelope I/O sends the exact UTF-8 credential bytes to Credential Manager', () => {
  const credential = credentialFor(alpha, tokenA);
  const buffer = Buffer.from(credential, 'utf8');
  let saved;
  const vault = createCredentialVault({ platform: 'win32', wsl: false, runSpawn(command, args, opts) {
    if (opts.env.AGY_CRED_OP === 'read') {
      return { status: 0, stdout: JSON.stringify({ ok: true, exists: true, data: saved.toString('base64') }) };
    }
    assert.equal(opts.env.AGY_CRED_OP, 'write');
    saved = Buffer.from(opts.input, 'base64');
    assert.deepEqual(saved, buffer);
    assert.equal(JSON.stringify([command, args, opts.env]).includes(tokenA), false);
    assert.equal(opts.shell, undefined);
    return { status: 0, stdout: '{"ok":true}' };
  } });
  const target = vault.targetFor('acct-fixture');
  assert.equal(vault.writeTargetEnvelope(target, credential, { expectedEmail: alpha }).ok, true);
  assert.equal(vault.readTargetEnvelope(target, { expectedEmail: alpha }).envelope, credential);
});

test('a first switch clears the unverified mark only after the desktop confirms the email', t => {
  const f = fixture(t);
  f.importCredential(beta, tokenB);
  const id = f.account(beta).id;
  assert.throws(() => f.store.switchAccount(id, { auto: true }), /手动切换/);
  assert.equal(f.store.switchAccount(id).switchPending, true);
  assert.equal(f.launch().expectedHash, f.vault.inspectSaved(id).hash);
  assert.equal(f.store.syncActive({ email: beta }).pendingSwitchIgnored, true);
  assert.equal(f.account(beta).unverified, true);
  f.ack();
  const confirmed = f.store.syncActive({ email: beta.toUpperCase() });
  assert.equal(confirmed.manualSwitchConfirmed, true);
  assert.equal(confirmed.activeId, id);
  assert.equal(f.account(beta).unverified, undefined);
});

test('wrong email uses existing mismatch handling, retains the unverified mark and does not roll back', t => {
  const f = fixture(t);
  f.importCredential(beta, tokenB);
  const id = f.account(beta).id;
  f.store.switchAccount(id);
  f.ack();
  const result = f.store.syncActive({ email: gamma });
  assert.equal(result.switchMismatch.reason, 'desktop-chimera-credential');
  assert.equal(result.refreshTokenSwitchFailure, 'wrong-email');
  assert.equal(f.account(beta).unverified, true);
  assert.equal(f.launchCount(), 1);
});

test('failed worker and signed-out desktop preserve the mark and allow explicit recovery', t => {
  const f = fixture(t);
  f.importCredential(beta, tokenB);
  const id = f.account(beta).id;
  f.store.switchAccount(id);
  f.ack(true);
  assert.equal(f.store.syncActive({ email: alpha }).refreshTokenSwitchFailure, 'invalid-token');
  f.store.switchAccount(id);
  f.ack();
  const signedOut = f.store.syncActive({ signedOut: true });
  assert.equal(signedOut.switchMismatch.reason, 'desktop-signed-out');
  assert.equal(signedOut.refreshTokenSwitchFailure, 'invalid-token');
  assert.equal(f.account(beta).unverified, true);
  assert.equal(f.store.previousWorkingAccount().id, f.alphaId);
  assert.equal(f.launchCount(), 2);
  assert.equal(f.store.restorePreviousAccount(f.alphaId).switchPending, true);
  f.ack();
  assert.equal(f.store.syncActive({ email: alpha }).activeId, f.alphaId);
  assert.equal(f.account(beta).unverified, true);
});

test('replacing the active account survives background sync and preserves an explicit recovery path', t => {
  const f = fixture(t);
  const previous = f.active();
  assert.equal(f.importCredential(alpha, tokenC).results[0].status, 'updated');
  f.store.syncActive({ email: alpha });
  f.store.refreshCredentials();
  assert.equal(f.active(), previous);
  const imported = f.saved.get(f.alphaId);
  assert.equal(JSON.parse(imported).token.refresh_token, tokenC);
  assert.equal(f.store.switchAccount(f.alphaId).switchPending, true);
  f.ack();
  assert.equal(f.active(), imported);
  assert.equal(f.store.syncActive({ signedOut: true }).refreshTokenSwitchFailure, 'invalid-token');
  assert.equal(f.account(alpha).unverified, true);
  assert.equal(f.store.restorePreviousAccount(f.alphaId).switchPending, true);
  f.ack();
  assert.equal(f.active(), previous);
  assert.equal(f.store.syncActive({ email: alpha }).activeId, f.alphaId);
});

test('raw refresh tokens stay out of RPC results, relaunch errors and credential vault logs', t => {
  const f = fixture(t);
  f.vault.writeTargetEnvelope = () => { throw new Error(tokenB); };
  const failed = f.importCredential(beta, tokenB);
  assert.deepEqual(failed.results, [{ status: 'save-failed', maskedToken: maskRefreshToken(tokenB) }]);
  assert.equal(JSON.stringify(failed).includes(tokenB), false);
  f.vault.writeTargetEnvelope = (id, envelope) => {
    f.saved.set(id, envelope);
    return { ok: true, ...f.vault.inspectSaved(id) };
  };
  f.importCredential(beta, tokenB);
  f.blockRelaunch();
  assert.throws(() => f.store.switchAccount(f.account(beta).id), {
    code: 'REFRESH_TOKEN_SWITCH_FAILED', message: 'Token 无效或已失效，可在登录页恢复上一个账号'
  });
  const logs = [];
  const windowsVault = createCredentialVault({ platform: 'win32', wsl: false, logError: msg => logs.push(msg),
    runSpawn(command, args, opts) {
      assert.equal(JSON.stringify([command, args, opts.env]).includes(tokenC), false);
      assert.equal(Buffer.from(opts.input, 'base64').toString('utf8').includes(tokenC), true);
      return { status: 1, stderr: tokenC, stdout: JSON.stringify({ ok: false, error: tokenC }) };
    }
  });
  const result = windowsVault.writeTargetEnvelope(windowsVault.targetFor('acct-test'),
    credentialFor(gamma, tokenC), { expectedEmail: gamma });
  assert.equal(result.ok, false);
  assert.equal(JSON.stringify([result, logs]).includes(tokenC), false);
  assert.equal(f.vault.inspectActive().email, alpha);
  assert.notEqual(windowsVault.targetFor('acct-test'), ACTIVE_TARGET);
});

test('account import and export support unified 2.40+ envelopes without expires_in or writer_id', t => {
  const f = fixture(t);
  const unifiedNoExpiryIn = JSON.stringify({
    auth_method: 'consumer',
    unified: true,
    id_token_email: beta,
    token: {
      access_token: 'FAKE-test-only-access',
      token_type: 'Bearer',
      refresh_token: tokenB,
      expiry: '2026-12-21T23:59:59Z'
    }
  });
  const imported = f.store.importAccounts(transferFile([{ email: beta, credential: unifiedNoExpiryIn }]));
  assert.deepEqual(imported.results, [{ status: 'added', email: beta, maskedToken: maskRefreshToken(tokenB) }]);
  const exported = JSON.parse(f.store.exportAccounts([f.account(beta).id]).content);
  assert.equal(exported.accounts.length, 1);
  assert.equal(exported.accounts[0].email, beta);

  const badExpires = JSON.stringify({
    auth_method: 'consumer',
    id_token_email: gamma,
    token: {
      access_token: 'FAKE-test-only-access',
      token_type: 'Bearer',
      refresh_token: tokenC,
      expiry: '2026-12-21T23:59:59Z',
      expires_in: '3600'
    }
  });
  assert.equal(parseAccountImport(transferFile([{ email: gamma, credential: badExpires }])).entries[0].status, 'invalid-format');
});
