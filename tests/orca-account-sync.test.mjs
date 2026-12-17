import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import {
  resolveOrcaCliCandidates,
  syncOrcaAntigravitySelection,
  syncOrcaAntigravitySelectionAsync
} from '../lib/orca-account-sync.mjs';
import { createAccountsStore } from '../lib/accounts.mjs';
import { runRelaunchJob, verifiedSwitchProfileDir } from '../lib/relaunch-worker.mjs';

test('resolveOrcaCliCandidates honors ORCA_CLI_COMMAND and omits unsafe control chars', () => {
  assert.deepEqual(
    resolveOrcaCliCandidates({ env: { ORCA_CLI_COMMAND: 'C:\\custom\\orca.exe' }, platform: 'win32' }),
    ['C:\\custom\\orca.exe']
  );
  const fallback = resolveOrcaCliCandidates({ env: { ORCA_CLI_COMMAND: 'bad\ncmd', PATH: '.;C:/tools', LOCALAPPDATA: 'C:\\Users\\demo\\AppData\\Local' }, platform: 'win32' });
  assert.ok(fallback[0].endsWith(String.raw`Programs\orca\resources\bin\orca.exe`));
  assert.equal(fallback[1], String.raw`C:\tools\orca.exe`);
  assert.equal(fallback.length, 2);
});

test('syncOrcaAntigravitySelection skips select when target is already selected', () => {
  const calls = [];
  const spawnFn = (cmd, args) => {
    calls.push([cmd, args]);
    return {
      status: 0,
      stdout: JSON.stringify({
        ok: true,
        result: {
          antigravity: {
            selectedAccountId: 'id-b',
            accounts: [
              { id: 'id-a', email: 'a@example.com' },
              { id: 'id-b', email: 'b@example.com' }
            ]
          }
        }
      })
    };
  };
  const res = syncOrcaAntigravitySelection('B@example.com', { env: {}, spawnFn, platform: 'linux' });
  assert.deepEqual(res, { ok: true, status: 'already-selected', accountId: 'id-b' });
  assert.equal(calls.length, 1);
});

test('syncOrcaAntigravitySelection selects matching account when Orca selected another account', () => {
  const calls = [];
  const spawnFn = (cmd, args) => {
    calls.push([cmd, args]);
    if (args[1] === 'list') {
      return {
        status: 0,
        stdout: JSON.stringify({
          ok: true,
          result: {
            antigravity: {
              selectedAccountId: 'id-a',
              accounts: [
                { id: 'id-a', email: 'a@example.com' },
                { id: 'id-b', email: 'b@example.com' }
              ]
            }
          }
        })
      };
    }
    return { status: 0, stdout: JSON.stringify({ ok: true }) };
  };
  const res = syncOrcaAntigravitySelection('b@example.com', { env: {}, spawnFn, platform: 'linux' });
  assert.deepEqual(res, { ok: true, status: 'synced', accountId: 'id-b' });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1][1], ['account', 'select', '--agent', 'antigravity', '--account', 'id-b', '--json']);
});

test('syncOrcaAntigravitySelection skips safely when account is missing, duplicated, or Orca is unavailable', () => {
  const missingRes = syncOrcaAntigravitySelection('c@example.com', {
    platform: 'linux', env: {},
    spawnFn: () => ({
      status: 0,
      stdout: JSON.stringify({ ok: true, result: { antigravity: { selectedAccountId: 'id-a', accounts: [{ id: 'id-a', email: 'a@example.com' }] } } })
    })
  });
  assert.deepEqual(missingRes, { ok: true, status: 'not-in-orca' });

  const dupCalls = [];
  const dupRes = syncOrcaAntigravitySelection('a@example.com', {
    platform: 'linux', env: {},
    spawnFn: (cmd, args) => {
      dupCalls.push(args);
      return {
        status: 0,
        stdout: JSON.stringify({
          ok: true,
          result: {
            antigravity: {
              selectedAccountId: 'id-1',
              accounts: [
                { id: 'id-1', email: 'a@example.com' },
                { id: 'id-2', email: 'a@example.com' }
              ]
            }
          }
        })
      };
    }
  });
  assert.deepEqual(dupRes, { ok: false, status: 'ambiguous-email' });
  assert.equal(dupCalls.length, 1);

  const fallbackCalls = [];
  const fallbackRes = syncOrcaAntigravitySelection('b@example.com', {
    platform: 'win32',
    env: { PATH: '.;C:/tools', LOCALAPPDATA: 'C:\\Users\\demo\\AppData\\Local' },
    spawnFn: (cmd, args) => {
      fallbackCalls.push([cmd, args]);
      if (fallbackCalls.length === 1) return { status: 1, stdout: '', stderr: 'broken wrapper' };
      return {
        status: 0,
        stdout: JSON.stringify({
          ok: true,
          result: {
            antigravity: {
              selectedAccountId: 'id-b',
              accounts: [{ id: 'id-b', email: 'b@example.com' }]
            }
          }
        })
      };
    }
  });
  assert.deepEqual(fallbackRes, { ok: true, status: 'already-selected', accountId: 'id-b' });
  assert.equal(fallbackCalls.length, 2);
});

test('syncOrcaAntigravitySelectionAsync runs non-blocking list + select', async () => {
  const calls = [];
  const execFileFn = (cmd, args, _opts, cb) => {
    calls.push([cmd, args]);
    if (args[1] === 'list') {
      cb(null, JSON.stringify({
        ok: true,
        result: {
          antigravity: {
            selectedAccountId: 'id-a',
            accounts: [
              { id: 'id-a', email: 'a@example.com' },
              { id: 'id-b', email: 'b@example.com' }
            ]
          }
        }
      }));
      return;
    }
    cb(null, JSON.stringify({ ok: true }));
  };
  const res = await syncOrcaAntigravitySelectionAsync('b@example.com', { env: {}, execFileFn, platform: 'linux' });
  assert.deepEqual(res, { ok: true, status: 'synced', accountId: 'id-b' });
  assert.equal(calls.length, 2);
});

test('relaunch-worker calls syncOrcaSelection on credential switch and stays fail-open if sync throws', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-orca-sync-'));
  try {
    const targetExe = join(dir, 'Antigravity.exe');
    const jobPath = join(dir, 'relaunch-job.json');
    const ackPath = join(dir, 'relaunch-ack.json');
    const accountsPath = join(dir, 'accounts.json');
    const rawProfileDir = join(dir, 'profile');
    mkdirSync(rawProfileDir, { recursive: true });
    const profileDir = verifiedSwitchProfileDir(rawProfileDir);
    writeFileSync(targetExe, 'stub');

    const nonce = '0123456789abcdef0123456789abcdef';
    const switchId = '11111111-2222-4333-8444-555555555555';
    const expectedHash = 'abcdef012345';
    writeFileSync(accountsPath, JSON.stringify({
      activeId: 'acct-a',
      accounts: [
        { id: 'acct-b', email: 'b@example.com', hasCredential: true, credHash: expectedHash }
      ],
      pendingSwitch: {
        targetId: 'acct-b',
        targetEmail: 'b@example.com',
        atMs: Date.now(),
        switchId,
        profileDir
      }
    }));
    writeFileSync(jobPath, JSON.stringify({
      format: 1,
      nonce,
      requestedAt: Date.now(),
      target: targetExe,
      args: [],
      profileDir,
      ackPath,
      logPath: join(dir, 'worker.log'),
      credentialSwitch: {
        accountId: 'acct-b',
        expectedEmail: 'b@example.com',
        expectedHash,
        switchId
      }
    }));

    const syncedEmails = [];
    const result = await runRelaunchJob(jobPath, {
      env: {},
      allowAnyTargetForTest: true,
      listTargetPids: () => [],
      listLanguageServerPids: () => [],
      restoreCredential: async () => ({ ok: true }),
      vault: {
        backend: 'win32-credman',
        inspectActive: () => ({ exists: true, email: 'b@example.com', hash: expectedHash })
      },
      syncOrcaSelection: email => {
        syncedEmails.push(email);
        throw new Error('secret b@example.com');
      },
      spawnProcess: () => ({ pid: process.pid, unref() {} }),
      settleMs: 0,
      postExitSettleMs: 0,
      verifyDelayMs: 0,
      pollMs: 1
    });

    assert.equal(result.ok, true, `expected relaunch ok, got reason=${result.reason || 'unknown'}`);
    assert.equal(result.appliedSwitchId, switchId);
    const log = readFileSync(join(dir, 'worker.log'), 'utf8');
    assert.match(log, /orca-sync=error/);
    assert.doesNotMatch(log, /secret|b@example.com/);
    assert.deepEqual(syncedEmails, ['b@example.com']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createAccountsStore syncs Orca on non-deferred switch and confirmed external change only', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-store-orca-'));
  try {
    let activeCred = { email: 'a@example.com', hash: 'aaaa1111bbbb', refreshHash: 'r-a' };
    const saved = new Map([
      ['acct-a', { email: 'a@example.com', hash: 'aaaa1111bbbb', refreshHash: 'r-a' }],
      ['acct-b', { email: 'b@example.com', hash: 'cccc2222dddd', refreshHash: 'r-b' }]
    ]);
    const vault = {
      backend: 'linux-secret-service',
      probe: () => ({ supported: true, backend: 'linux-secret-service' }),
      targetFor: id => `target:${id}`,
      hasSaved: id => saved.has(id),
      inspectActive: () => ({ exists: true, ...activeCred }),
      inspectSaved: id => saved.has(id) ? { exists: true, ...saved.get(id) } : { exists: false },
      saveActiveTo: (id) => {
        saved.set(id, { ...activeCred });
        return { ok: true, ...activeCred };
      },
      restoreToActive: (id) => {
        const s = saved.get(id);
        activeCred = { ...s };
        return { ok: true, ...s };
      }
    };
    writeFileSync(join(dir, 'accounts.json'), JSON.stringify({
      activeId: 'acct-a',
      accounts: [
        { id: 'acct-a', email: 'a@example.com', hasCredential: true, credHash: 'aaaa1111bbbb', refreshHash: 'r-a' },
        { id: 'acct-b', email: 'b@example.com', hasCredential: true, credHash: 'cccc2222dddd', refreshHash: 'r-b' }
      ]
    }));

    const synced = [];
    const store = createAccountsStore(dir, {
      vault,
      platform: 'linux',
      env: {},
      syncOrcaSelection: email => synced.push(email)
    });

    const sw = store.switchAccount('acct-b', { triggerRelaunch: false });
    assert.equal(sw.ok, true);
    assert.deepEqual(synced, ['b@example.com']);

    // Polling the same active account does NOT re-trigger Orca sync.
    store.syncActive({ email: 'b@example.com', groups: [] });
    assert.deepEqual(synced, ['b@example.com']);

    // External login change back to A triggers edge-sync to Orca.
    activeCred = { email: 'a@example.com', hash: 'aaaa1111bbbb', refreshHash: 'r-a' };
    store.syncActive({ email: 'a@example.com', groups: [] });
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(synced, ['b@example.com', 'a@example.com']);

    activeCred = { email: 'c@example.com', hash: 'eeee3333ffff', refreshHash: 'r-c' };
    const adopted = store.adoptActiveAccount({ expectedEmail: activeCred.email, triggerRelaunch: false });
    assert.equal(adopted.adopted, true);
    assert.deepEqual(synced, ['b@example.com', 'a@example.com', 'c@example.com']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const accountList = JSON.stringify({ antigravity: { accounts: [
  { id: 'b', email: 'b@example.com' }, { id: 'c', email: 'c@example.com' }
] } });

test('a late B list cannot select B after C has already been selected', async () => {
  const lists = [];
  const selected = [];
  let latest;
  function start(email) {
    latest = email;
    return syncOrcaAntigravitySelectionAsync(email, {
      env: { ORCA_CLI_COMMAND: 'fixture' },
      isCurrent: () => latest === email,
      execFileFn(cmd, args, options, done) {
        if (args[1] === 'list') lists.push(done);
        else {
          selected.push(args[5]);
          done(null, '{}');
        }
      }
    });
  }
  const b = start('b@example.com');
  const c = start('c@example.com');
  lists[1](null, accountList);
  assert.equal((await c).status, 'synced');
  lists[0](null, accountList);
  assert.equal((await b).status, 'superseded');
  assert.deepEqual(selected, ['c']);
});

test('account store serializes requests and drains only the latest external change after failure', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-orca-queue-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const calls = [];
  let active;
  const store = createAccountsStore(dir, {
    platform: 'linux', env: {},
    vault: {
      backend: 'linux-secret-service',
      probe: () => ({ supported: true, backend: 'linux-secret-service' }),
      inspectActive: () => ({ exists: true, ...active }),
      saveActiveTo: () => ({ ok: true, ...active }),
      hasSaved: () => false
    },
    syncOrcaSelection(email, { isCurrent }) {
      return new Promise((resolve, reject) => calls.push({ email, isCurrent, resolve, reject }));
    }
  });
  for (const name of ['b', 'd', 'c']) {
    active = { email: name + '@example.com', hash: name.repeat(12), refreshHash: 'r-' + name };
    store.syncActive({ email: active.email, groups: [] });
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0].isCurrent(), false);
  calls[0].reject(new Error('offline'));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls.map(call => call.email), ['b@example.com', 'c@example.com']);
  assert.equal(calls[1].isCurrent(), true);
  calls[1].resolve();
});

for (const sync of [syncOrcaAntigravitySelection, syncOrcaAntigravitySelectionAsync]) {
  test(sync.name + ' shares a deadline across candidates and select, and filters the child environment', async () => {
    let elapsed = 0;
    const calls = [];
    const env = {
      HOME: '/home/test', PATH: '/bin', ANTIGRAVITY_CSRF_TOKEN: 'secret', ANTIGRAVITY_LS_ADDRESS: 'local',
      ANTIGRAVITY_AGENTAPI_EXE: 'private', GH_TOKEN: 'secret', GITHUB_TOKEN: 'secret', OPENAI_API_KEY: 'secret',
      ANTHROPIC_API_KEY: 'secret', GEMINI_API_KEY: 'secret', https_proxy: 'secret', NODE_OPTIONS: 'private'
    };
    function spawnFn(cmd, args, options) {
      calls.push(options);
      elapsed += 40;
      return { status: 0, stdout: calls.length === 1 ? 'invalid' : accountList };
    }
    const opts = {
      env, platform: 'linux', now: () => elapsed, totalTimeoutMs: 100, spawnFn,
      execFileFn(cmd, args, options, done) { done(null, spawnFn(cmd, args, options).stdout); }
    };
    assert.equal((await sync('b@example.com', opts)).status, 'synced');
    assert.deepEqual(calls.map(call => call.timeout), [100, 60, 20]);
    for (const call of calls) {
      assert.deepEqual(call.env, { HOME: env.HOME, PATH: env.PATH });
      assert.ok(!call.shell);
    }
    calls.length = 0;
    assert.equal((await sync('b@example.com', { ...opts, totalTimeoutMs: 80 })).status, 'timeout');
    assert.equal(calls.length, 2);
    for (const flag of ['AGY_DISABLE_ORCA_ACCOUNT_SYNC', 'SSH_CONNECTION']) {
      assert.equal((await sync('b@example.com', { ...opts, env: { [flag]: '1' } })).status, 'disabled');
    }
    assert.equal(calls.length, 2);
  });
}
