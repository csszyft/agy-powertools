import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, constants, existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync } from 'node:zlib';
import {
  MAX_DECOMPRESSED_DASHBOARD_BYTES,
  validateSshDestination,
  validateSshBinary,
  resolveSshBinary,
  parseSshWindowTitle,
  resolveSshWindowConfig,
  resolveRemotePosixPath,
  buildRemoteWorkerCode,
  buildShellBootstrap,
  createRemoteTelemetryBridge
} from '../lib/ssh-remote.mjs';
import { parseSessionData } from '../lib/session-parser.mjs';
import { startNativeIntegration, isHubTarget, nativeBundleHash } from '../lib/native-host.mjs';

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
const duration = seconds => concat(integer(1, seconds));
const timestamp = seconds => concat(integer(1, seconds));

function seedConversationFixture(appDataDir, id, promptText) {
  const logsDir = join(appDataDir, 'brain', id, '.system_generated', 'logs');
  mkdirSync(logsDir, { recursive: true });
  mkdirSync(join(appDataDir, 'conversations'), { recursive: true });

  const steps = [
    { step_index: 0, type: 'USER_INPUT', created_at: '2026-11-22T01:00:00Z', content: `<USER_REQUEST>${promptText}</USER_REQUEST>` },
    { step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-11-22T01:00:01Z', input_tokens: 400, cache_read_tokens: 1600, output_tokens: 120, content: 'Done inspecting.' }
  ];
  writeFileSync(join(logsDir, 'transcript.jsonl'), steps.map(s => JSON.stringify(s)).join('\n') + '\n', 'utf8');
  writeFileSync(join(appDataDir, 'brain', id, 'task.md'), '- [x] Inspect remote telemetry\n- [ ] Verify panel\n', 'utf8');

  const db = new DatabaseSync(join(appDataDir, 'conversations', `${id}.db`));
  try {
    db.exec('CREATE TABLE gen_metadata(idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE steps(idx INTEGER PRIMARY KEY, step_type INTEGER, metadata BLOB);');
    const context = concat(integer(1, 2000), integer(4, 200000), bytesField(3, bytesField(1, concat(bytesField(1, 'Chat Messages'), integer(4, 2000)))));
    const generation = bytesField(1, concat(
      bytesField(4, concat(integer(2, 400), integer(3, 120), integer(5, 1600))),
      bytesField(9, bytesField(10, context)),
      bytesField(11, duration(1)),
      bytesField(12, duration(3)),
      bytesField(19, 'gemini-hydrogen')
    ));
    const genWithSteps = concat(generation, integer(2, 1), bytesField(4, id));
    db.prepare('INSERT INTO gen_metadata(idx, data) VALUES (?, ?)').run(0, genWithSteps);
    const t0 = concat(bytesField(1, timestamp(1795309200)), bytesField(8, timestamp(1795309200)));
    const t1 = concat(bytesField(1, timestamp(1795309201)), bytesField(6, timestamp(1795309202)), bytesField(7, timestamp(1795309205)), bytesField(8, timestamp(1795309205)));
    db.prepare('INSERT INTO steps(idx, step_type, metadata) VALUES (?, ?, ?)').run(0, 1, t0);
    db.prepare('INSERT INTO steps(idx, step_type, metadata) VALUES (?, ?, ?)').run(1, 2, t1);
  } finally {
    db.close();
  }
}

test('validateSshDestination and parseSshWindowTitle accept safe hosts and reject unsafe inputs', () => {
  assert.equal(validateSshDestination('  homelab  '), 'homelab');
  assert.equal(validateSshDestination('alice@203.0.113.10'), 'alice@203.0.113.10');
  assert.equal(validateSshDestination('alice@[::1]:2222'), 'alice@[::1]:2222');
  assert.equal(validateSshDestination('ssh://bob@devbox:2222'), 'ssh://bob@devbox:2222');

  for (const bad of ['', '   ', '-oProxyCommand=calc', 'host name', 'host\nwhoami', 'host;id', 'host`id`', null, undefined]) {
    assert.throws(() => validateSshDestination(bad), /SSH/);
  }

  assert.equal(parseSshWindowTitle('grave-arsenal - Antigravity (SSH: homelab)'), 'homelab');
  assert.equal(parseSshWindowTitle('(2) Title - Antigravity (SSH: homelab)'), 'homelab');
  assert.equal(parseSshWindowTitle('proj - Antigravity [SSH: alice@devbox:2222]'), 'alice@devbox:2222');
  assert.equal(parseSshWindowTitle('Local - Antigravity'), '');
  assert.equal(parseSshWindowTitle('Evil - Antigravity (SSH: -oProxyCommand=calc)'), '');

  assert.equal(isHubTarget({ type: 'page', title: 'Grave Arsenal Development... (SSH: homelab)', url: 'https://127.0.0.1:37743/c/abc' }), true);
  assert.equal(isHubTarget({ type: 'page', title: '(1) Grave Arsenal Develop... (SSH: homelab)', url: 'https://127.0.0.1:37743/c/abc' }), true);
  assert.equal(isHubTarget({ type: 'page', title: 'Long Conversation Title... (WSL: Ubuntu)', url: 'https://127.0.0.1:37743/c/abc' }), true);
  assert.equal(isHubTarget({ type: 'page', title: '先阅读项目根目录的 `README.md`', url: 'https://127.0.0.1:37743/c/3f88b06e-1234-5678-9abc-def012345678' }), true);
  assert.equal(isHubTarget({ type: 'page', title: '(1) 重构远程会话统计模块', url: 'https://127.0.0.1:37743/c/7a4c798f-1234-5678-9abc-def012345678' }), true);
  assert.equal(isHubTarget({ type: 'page', title: 'Antigravity Docs', url: 'https://127.0.0.1:1234/' }), false);
  assert.equal(isHubTarget({ type: 'page', title: 'Local Dev App', url: 'https://127.0.0.1:3000/' }), false);
});

test('validateSshBinary and resolveSshBinary enforce syntax, file checks, and env > setting > default precedence', t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-bin-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const sshFile = join(dir, 'ssh');
  const spacedDir = join(dir, 'Program Files', 'OpenSSH');
  mkdirSync(spacedDir, { recursive: true });
  const spacedFile = join(spacedDir, 'ssh.exe');
  writeFileSync(sshFile, '#!/bin/sh\n');
  writeFileSync(spacedFile, 'x');
  if (process.platform !== 'win32') {
    chmodSync(sshFile, 0o644);
    assert.throws(() => validateSshBinary(sshFile), { code: 'SSH_BIN_NOT_EXECUTABLE' });
    chmodSync(sshFile, 0o755);
    chmodSync(spacedFile, 0o755);
  }
  for (const value of ['.', '..', 'C:ssh.exe', 'ssh:name', 'ssh+tool']) {
    assert.throws(() => validateSshBinary(value), { code: 'SSH_BIN_INVALID' });
  }

  assert.equal(validateSshBinary(''), '');
  assert.equal(validateSshBinary('   '), '');
  assert.equal(validateSshBinary('  ssh.exe  '), 'ssh.exe');
  assert.equal(validateSshBinary(`  ${sshFile}  `), sshFile);
  assert.equal(validateSshBinary(`  ${spacedFile}  `), spacedFile);
  assert.equal(validateSshBinary('C:\\Program Files\\OpenSSH\\ssh.exe', { platform: 'win32', stat: () => ({ isFile: () => true }) }), 'C:\\Program Files\\OpenSSH\\ssh.exe');
  assert.throws(() => validateSshBinary('ssh -o ProxyCommand=calc'), /SSH 客户端路径无效/);
  assert.throws(() => validateSshBinary('-oProxyCommand=calc'), /SSH 客户端路径无效/);
  assert.throws(() => validateSshBinary('relative/ssh'), /SSH 客户端路径无效/);
  assert.throws(() => validateSshBinary(join(dir, 'missing-ssh')), /指定的 SSH 客户端程序不存在或不是可执行文件/);
  assert.throws(() => validateSshBinary(dir), /指定的 SSH 客户端程序不存在或不是可执行文件/);
  assert.throws(() => validateSshBinary(sshFile, { stat: () => ({ isFile: () => false }) }), /不存在或不是可执行文件/);
  assert.throws(() => validateSshBinary(sshFile, { stat: () => ({}) }), /不存在或不是可执行文件/);

  const passingStat = () => ({ isFile: () => true });
  const wslPath = '/mnt/c/Program Files/OpenSSH/ssh.exe';
  const checks = [];
  assert.equal(validateSshBinary(wslPath, { platform: 'linux', stat: passingStat, access: (...args) => checks.push(args) }), wslPath);
  assert.deepEqual(checks, [[wslPath, constants.X_OK]]);
  assert.throws(() => validateSshBinary(wslPath, {
    platform: 'linux', stat: passingStat, access: path => { throw new Error(path); }
  }), error => error.code === 'SSH_BIN_NOT_EXECUTABLE' && !error.message.includes(wslPath));
  assert.throws(() => validateSshBinary(wslPath, { platform: 'win32', stat: passingStat }), { code: 'SSH_BIN_INVALID' });
  assert.throws(() => validateSshBinary('C:/ssh.exe', { platform: 'linux', stat: passingStat }), { code: 'SSH_BIN_INVALID' });
  assert.equal(resolveSshBinary({ env: { ANTIGRAVITY_SSH_BIN: '  /opt/env/ssh  ' }, platform: 'linux', access: () => {}, sshBin: '/opt/setting/ssh', stat: passingStat }), '/opt/env/ssh');
  assert.equal(resolveSshBinary({ env: { ANTIGRAVITY_SSH_BIN: '   ' }, platform: 'linux', access: () => {}, sshBin: '  /opt/setting/ssh  ', stat: passingStat }), '/opt/setting/ssh');
  assert.equal(resolveSshBinary({ env: {}, platform: 'win32', sshBin: '', stat: passingStat }), 'ssh.exe');
  assert.equal(resolveSshBinary({ env: {}, platform: 'linux', sshBin: '  ', stat: passingStat }), 'ssh');
  assert.equal(resolveSshBinary({ env: null, platform: 'darwin', sshBin: '', stat: passingStat }), 'ssh');
  assert.equal(resolveSshBinary({ env: { ANTIGRAVITY_SSH_BIN: 'ssh.exe' }, platform: 'linux', sshBin: 'bad/rel', stat: passingStat }), 'ssh.exe');
  assert.equal(resolveSshBinary({ env: {}, sshBin: sshFile }), sshFile);
  assert.throws(() => resolveSshBinary({ env: { ANTIGRAVITY_SSH_BIN: 'ssh -o x' }, platform: 'linux', sshBin: '/opt/setting/ssh', stat: passingStat }), /SSH 客户端路径无效/);
  assert.throws(() => resolveSshBinary({ env: {}, platform: 'linux', sshBin: '/opt/missing/ssh', stat: () => { throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); } }), /指定的 SSH 客户端程序不存在或不是可执行文件/);
});

test('resolveSshWindowConfig and resolveRemotePosixPath resolve metadata and POSIX file URIs safely', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-cfg-'));
  try {
    const customCfgA = join(dir, 'ssh_a.conf');
    const customCfgB = join(dir, 'ssh_b.conf');
    writeFileSync(customCfgA, 'Host homelab\n');
    writeFileSync(customCfgB, 'Host backup\n');
    writeFileSync(join(dir, 'ssh_windows.json'), JSON.stringify({
      version: 1,
      windows: [
        { host: 'homelab', configFile: customCfgA },
        { host: 'missing-cfg', configFile: join(dir, 'does-not-exist.conf') }
      ]
    }));
    writeFileSync(join(dir, 'app_storage.json'), JSON.stringify({
      'ssh.recentConnections': JSON.stringify([
        { host: 'backup', configFile: customCfgB },
        { host: 'evil', configFile: '-oBad' }
      ])
    }));

    assert.deepEqual(resolveSshWindowConfig('homelab', { userDataDir: dir }), { host: 'homelab', configFile: customCfgA });
    assert.deepEqual(resolveSshWindowConfig('backup', { userDataDir: dir }), { host: 'backup', configFile: customCfgB });
    assert.throws(() => resolveSshWindowConfig('backup', { userDataDir: dir, liveWindow: true }), /尚未确认/);
    assert.throws(() => resolveSshWindowConfig('missing-cfg', { userDataDir: dir }), /配置文件/);
    assert.throws(() => resolveSshWindowConfig('evil', { userDataDir: dir }), /配置文件/);
    writeFileSync(join(dir, 'ssh_windows.json'), JSON.stringify({ windows: [
      { host: 'shared', configFile: customCfgA }, { host: 'shared', configFile: customCfgB }
    ] }));
    assert.throws(() => resolveSshWindowConfig('shared', { userDataDir: dir }), /相同主机别名/);
    assert.deepEqual(resolveSshWindowConfig({ host: 'shared', configFile: customCfgB }, { userDataDir: dir }), { host: 'shared', configFile: customCfgB });

    assert.equal(resolveRemotePosixPath('file:///data/projects/a%20b.gd#L10'), '/data/projects/a b.gd');
    assert.equal(resolveRemotePosixPath('file:///data/project-C#/src/app.cs#L10-L20'), '/data/project-C#/src/app.cs');
    assert.equal(resolveRemotePosixPath('file:///data/project-C#%2Fsrc%2Fapp.cs%23L10-L20'), '/data/project-C#/src/app.cs');
    assert.equal(resolveRemotePosixPath('file:///data/project-C#/README.md#overview'), '/data/project-C#/README.md');
    assert.equal(resolveRemotePosixPath('file://localhost/fixtures/user/test.txt?foo=bar'), '/fixtures/user/test.txt');
    // PR #98 parity: trailing :line[:col] / range / %3A-encoded suffixes, skipping :0, handling # dirs, and preserving #L10 precedence
    assert.equal(resolveRemotePosixPath('file:///data/projects/get_search_suggest.go:371'), '/data/projects/get_search_suggest.go');
    assert.equal(resolveRemotePosixPath('file:///data/projects/get_search_suggest.go:371:12'), '/data/projects/get_search_suggest.go');
    assert.equal(resolveRemotePosixPath('file:///data/projects/get_search_suggest.go:2386-2446'), '/data/projects/get_search_suggest.go');
    assert.equal(resolveRemotePosixPath('file:///data/projects/get_search_suggest.go:371:12-380:4'), '/data/projects/get_search_suggest.go');
    assert.equal(resolveRemotePosixPath('file:///data/projects/get_search_suggest.go%3A371'), '/data/projects/get_search_suggest.go');
    assert.equal(resolveRemotePosixPath('file:///data/projects/get_search_suggest.go%3a371%3A12-380%3a4'), '/data/projects/get_search_suggest.go');
    assert.equal(resolveRemotePosixPath('file:///data/projects/app.go:42?foo=bar'), '/data/projects/app.go');
    assert.equal(resolveRemotePosixPath('file:///data/project-C#/src/app.cs:42:5'), '/data/project-C#/src/app.cs');
    assert.equal(resolveRemotePosixPath('file:///data/project-C#%2Fsrc%2Fapp.cs:42'), '/data/project-C#/src/app.cs');
    assert.equal(resolveRemotePosixPath('file:///data/projects/file:0'), '/data/projects/file:0');
    assert.equal(resolveRemotePosixPath('file:///data/projects/file:0:12'), '/data/projects/file:0:12');
    assert.equal(resolveRemotePosixPath('file:///data/projects/file:12:0'), '/data/projects/file:12:0');
    assert.equal(resolveRemotePosixPath('file:///data/projects/log:12:00'), '/data/projects/log:12:00');
    assert.equal(resolveRemotePosixPath('file:///data/projects/file:12-0'), '/data/projects/file:12-0');
    assert.equal(resolveRemotePosixPath('file:///data/projects/:42'), '/data/projects/:42');
    assert.equal(resolveRemotePosixPath('file:///data/dir:42/app.go'), '/data/dir:42/app.go');
    assert.equal(resolveRemotePosixPath('file:///data/projects/server:8080#L10'), '/data/projects/server:8080');
    assert.equal(resolveRemotePosixPath('file:///data/project-C#/src/server:8080#L10'), '/data/project-C#/src/server:8080');
    assert.equal(resolveRemotePosixPath('file:///data/projects/README.md:10#heading'), '/data/projects/README.md');
    assert.equal(resolveRemotePosixPath('file:///data/project-C#/README.md:10#heading'), '/data/project-C#/README.md');
    assert.throws(() => resolveRemotePosixPath('file://remote-host/etc/passwd'));
    assert.throws(() => resolveRemotePosixPath('https://example.com/a'));
    assert.throws(() => resolveRemotePosixPath('file:///a%00b'));
    assert.throws(() => resolveRemotePosixPath(''));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createRemoteTelemetryBridge runs in-memory worker over child stdio, tolerates MOTD noise, multiplexes requests, and backs off on failure', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-worker-'));
  const userDataDir = join(dir, 'userdata');
  const appDataDir = join(dir, 'remote-appdata');
  mkdirSync(userDataDir, { recursive: true });
  seedConversationFixture(appDataDir, 'conv-main', 'Analyze homelab performance');
  seedConversationFixture(appDataDir, 'sub-1', 'Subagent inspect');

  const cfgPath = join(userDataDir, 'custom.ssh');
  writeFileSync(cfgPath, 'Host homelab\n');
  writeFileSync(join(userDataDir, 'ssh_windows.json'), JSON.stringify({
    version: 1,
    windows: [{ host: 'homelab', configFile: cfgPath }]
  }));

  const spawnCalls = [];
  const childRefs = [];
  const harnessScript = `
    process.stdout.write("Welcome to Ubuntu 24.04 MOTD\\n");
    let buf = "";
    process.stdin.setEncoding("utf8");
    const onBoot = chunk => {
      buf += chunk;
      const idx = buf.indexOf("\\n");
      if (idx < 0) return;
      process.stdin.removeListener("data", onBoot);
      process.stdin.pause();
      const line = buf.slice(0, idx);
      const m = line.match(/exec "\\$NODE" --no-warnings -e '([^']+)'/);
      if (!m) { console.error("bad bootstrap:", line); process.exit(2); }
      new Function("require", m[1])(require);
    };
    process.stdin.on("data", onBoot);
    process.stdin.resume();
  `;

  const bridge = createRemoteTelemetryBridge({
    userDataDir,
    connectTimeoutMs: 5000,
    requestTimeoutMs: 5000,
    backoffMs: 60000,
    spawnProcess: (command, args, opts) => {
      spawnCalls.push({ command, args });
      const child = spawn(process.execPath, ['--no-warnings', '-e', harnessScript], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...opts.env, ANTIGRAVITY_APP_DATA_DIR: appDataDir }
      });
      childRefs.push(child);
      return child;
    }
  });

  try {
    const [remoteState, remoteSubagents, remoteDash] = await Promise.all([
      bridge.state('homelab', { conversationId: 'conv-main' }),
      bridge.subagents('homelab', { conversationIds: ['sub-1', 'missing-sub'] }),
      bridge.dashboard('homelab', { force: true })
    ]);

    assert.equal(spawnCalls.length, 1);
    const args = spawnCalls[0].args;
    assert.ok(args.includes('-T'));
    assert.ok(args.includes('BatchMode=yes'));
    assert.ok(args.includes('Compression=yes'));
    assert.ok(args.includes('ForwardAgent=no'));
    assert.ok(args.includes('-F'));
    assert.ok(args.includes(cfgPath));
    assert.deepEqual(args.slice(-3), ['homelab', 'sh', '-s']);

    const expected = parseSessionData('conv-main', { includeSessions: false, strict: true, appDataDir });
    assert.equal(remoteState.sqlite, true);
    assert.deepEqual(remoteState.contextWindow, expected.contextWindow);
    assert.deepEqual(remoteState.telemetry, expected.telemetry);
    assert.deepEqual(remoteState.turns, expected.turns);
    assert.deepEqual(remoteState.requests, expected.requests);
    assert.deepEqual(remoteState.progress, expected.progress);

    const subagent = remoteSubagents.sessions['sub-1'];
    const expectedSubagent = parseSessionData('sub-1', { includeSessions: false, strict: true, appDataDir });
    assert.equal(subagent.conversationId, 'sub-1');
    assert.ok(expectedSubagent.requests[0].tps > 0);
    for (const field of ['ttftMs', 'streamingMs', 'durationMs', 'tpsDurationMs', 'tps', 'wholeTps', 'tpsMode']) {
      assert.equal(subagent.requests[0][field], expectedSubagent.requests[0][field], field);
    }
    assert.equal(remoteSubagents.sessions['missing-sub'].conversationId, '');
    assert.equal(remoteDash.totalRequests, 2);

    const stateParams = { conversationId: 'conv-main', knownRev: remoteState.rev };
    assert.deepEqual(await bridge.state('homelab', stateParams), { unchanged: true, rev: remoteState.rev });
    const subagentParams = { conversationIds: ['sub-1', 'missing-sub'] };
    assert.deepEqual(await bridge.subagents('homelab', { ...subagentParams, knownRev: remoteSubagents.rev }),
      { unchanged: true, rev: remoteSubagents.rev });
    assert.equal(await bridge.subagents('homelab', subagentParams), remoteSubagents);
    assert.equal(remoteSubagents.sessions['sub-1'].turns, undefined);
    assert.deepEqual(await bridge.dashboard('homelab', { force: true, knownRev: remoteDash.rev }),
      { unchanged: true, rev: remoteDash.rev });
    assert.equal(await bridge.dashboard('homelab'), remoteDash);
    const execution = { status: 'running', isRunning: true };
    const running = await bridge.state('homelab', { ...stateParams, execution });
    assert.notEqual(running.rev, remoteState.rev);
    assert.deepEqual(await bridge.state('homelab', { ...stateParams, execution, knownRev: running.rev }),
      { unchanged: true, rev: running.rev });

    const logsPath = id => join(appDataDir, 'brain', id, '.system_generated', 'logs', 'transcript.jsonl');
    for (const id of ['conv-main', 'sub-1']) {
      const path = logsPath(id);
      writeFileSync(path, readFileSync(path, 'utf8') + JSON.stringify({
        step_index: 2, type: 'USER_INPUT', created_at: '2026-11-22T01:00:09Z', content: '<USER_REQUEST>Follow up</USER_REQUEST>'
      }) + '\n');
    }
    assert.notEqual((await bridge.state('homelab', stateParams)).rev, remoteState.rev);
    assert.notEqual((await bridge.subagents('homelab', subagentParams)).rev, remoteSubagents.rev);
    const timelineDir = join(appDataDir, 'plugin_data', 'agy-powertools');
    writeFileSync(join(timelineDir, 'account-timeline.json'), JSON.stringify([{ email: 'ssh@example.test', sinceMs: Date.now() - 1000 }]));
    const withAccount = await bridge.dashboard('homelab', { force: true, knownRev: remoteDash.rev });
    assert.notEqual(withAccount.rev, remoteDash.rev);
    assert.equal(withAccount.remoteAccountTimeline.at(-1).email, 'ssh@example.test');

  } finally {
    await bridge.close();
  }

  // Verify remote worker also merges ~/.gemini/antigravity-cli when ANTIGRAVITY_APP_DATA_DIR points to ~/.gemini/antigravity
  const remoteGeminiAppDir = join(dir, '.gemini', 'antigravity');
  const remoteGeminiCliDir = join(dir, '.gemini', 'antigravity-cli');
  seedConversationFixture(remoteGeminiAppDir, 'remote-app-conv', 'Remote desktop prompt');
  seedConversationFixture(remoteGeminiCliDir, 'remote-cli-conv', 'Remote CLI prompt');
  const cliBridge = createRemoteTelemetryBridge({
    userDataDir,
    connectTimeoutMs: 5000,
    requestTimeoutMs: 5000,
    spawnProcess: (_command, _args, opts) => {
      const child = spawn(process.execPath, ['--no-warnings', '-e', harnessScript], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...opts.env, ANTIGRAVITY_APP_DATA_DIR: remoteGeminiAppDir }
      });
      childRefs.push(child);
      return child;
    }
  });
  try {
    const mergedDash = await cliBridge.dashboard('homelab', { force: true });
    assert.equal(mergedDash.totalRequests, 2);
    assert.deepEqual(Object.fromEntries(mergedDash.requests.map(r => [r.conversationId, r.source])), {
      'remote-app-conv': 'app',
      'remote-cli-conv': 'cli'
    });
    for (const appDir of [remoteGeminiAppDir, remoteGeminiCliDir]) {
      const cache = join(appDir, 'plugin_data', 'agy-powertools', 'db-events-cache.sqlite');
      const db = new DatabaseSync(cache, { readOnly: true });
      try {
        assert.equal(db.prepare('SELECT count(*) AS n FROM cached_events').get().n, 1);
      } finally { db.close(); }
    }
    const desktopOnly = await cliBridge.dashboard('homelab', { includeCli: false });
    assert.deepEqual(desktopOnly.requests.map(r => [r.conversationId, r.source]), [['remote-app-conv', 'app']]);
    assert.equal((await cliBridge.dashboard('homelab')).totalRequests, 2);
  } finally {
    await cliBridge.close();
  }

  for (const child of childRefs) {
    assert.ok(child.exitCode !== null || child.signalCode !== null, 'worker child should exit cleanly on close()');
  }

  let failSpawns = 0;
  const failingBridge = createRemoteTelemetryBridge({
    userDataDir,
    backoffMs: 60000,
    spawnProcess: () => {
      failSpawns++;
      return spawn(process.execPath, ['-e', 'process.stderr.write("Permission denied\\n"); process.exit(255);'], {
        stdio: ['pipe', 'pipe', 'pipe']
      });
    }
  });
  try {
    await assert.rejects(() => failingBridge.state('homelab', { conversationId: 'conv-main' }), /Permission denied|exit 255/);
    assert.equal(failSpawns, 1);
    await assert.rejects(() => failingBridge.state('homelab', { conversationId: 'conv-main' }), /Permission denied|exit 255/);
    assert.equal(failSpawns, 1, 'non-forced call within backoff must not spawn another ssh');
    await assert.rejects(() => failingBridge.dashboard('homelab', { force: true }), /Permission denied|exit 255/);
    assert.equal(failSpawns, 2, 'forced call should bypass backoff');
  } finally {
    await failingBridge.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('remote worker reports missing SQLite and still reads transcript statistics', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-no-sqlite-'));
  try {
    const conversationId = 'conv-transcript';
    seedConversationFixture(dir, conversationId, 'Inspect fallback statistics');
    const cacheDir = join(dir, 'plugin_data', 'agy-powertools');
    mkdirSync(cacheDir, { recursive: true });
    const legacy = join(cacheDir, 'usage-history-cache.json');
    writeFileSync(legacy, JSON.stringify([{ id: 'historic', conversationId: 'past', source: 'app', timestampMs: Date.now(), retryErrors: [] }]));
    const workerPath = join(dir, 'worker.cjs');
    writeFileSync(workerPath, buildRemoteWorkerCode());
    const output = execFileSync(process.execPath, [
      '--no-experimental-sqlite', '-e',
      'new Function("require", require("node:fs").readFileSync(process.argv[1], "utf8"))(require)',
      workerPath
    ], {
      env: { ...process.env, ANTIGRAVITY_APP_DATA_DIR: dir },
      input: JSON.stringify({ id: 1, method: 'state', params: { conversationId } }) + '\n' +
        JSON.stringify({ id: 2, method: 'dashboard', params: { includeCli: false } }) + '\n',
      encoding: 'utf8'
    });
    const prefix = '__AGY_PT__:';
    const [ready, ...responses] = output.trim().split('\n').map(line => JSON.parse(line.slice(prefix.length)));
    const reply = responses.find(r => r.id === 1);
    const dashboard = responses.find(r => r.id === 2);
    assert.equal(dashboard.result.requests[0]?.id, 'historic');
    assert.ok(existsSync(legacy));
    assert.equal(existsSync(join(cacheDir, 'usage-history-cache.sqlite')), false);
    assert.equal(ready.type, 'ready');
    assert.equal(ready.sqlite, false);
    assert.equal(reply.type, 'res');
    assert.equal(reply.error, undefined);
    assert.equal(reply.result.sqlite, false);
    assert.equal(reply.result.conversationId, conversationId);
    assert.equal(reply.result.telemetry.outputTokens, 120);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('startNativeIntegration routes SSH windows to remoteTelemetry, isolates discovery cache, and reports per-window health', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-native-ssh-'));
  const portFile = join(dir, 'port');
  writeFileSync(portFile, '12345\n');

  const originalFetch = globalThis.fetch;
  const targets = [
    { id: 'local-1', type: 'page', title: 'Local - Antigravity', url: 'https://127.0.0.1:5001/c/c-local', webSocketDebuggerUrl: 'ws://127.0.0.1:12345/devtools/page/local' },
    { id: 'ssh-1', type: 'page', title: 'Proj - Antigravity (SSH: homelab)', url: 'https://127.0.0.1:5002/c/c-remote', webSocketDebuggerUrl: 'ws://127.0.0.1:12345/devtools/page/ssh' }
  ];
  globalThis.fetch = async () => ({ json: async () => targets });

  const localCalls = [];
  const remoteCalls = [];
  const discoverCalls = [];
  const clientsByEndpoint = new Map();

  let stop;
  try {
    stop = startNativeIntegration({
      portFile,
      dataDir: join(dir, 'plugin-data'),
      home: dir,
      onStatus: () => {},
      parseSessionData: (id, opts) => {
        localCalls.push({ id, opts });
        return {
          conversationId: id,
          modelName: 'local-model',
          contextWindow: { usedTokens: 100, maxTokens: 1000, models: [] },
          telemetry: { stepCount: 1, requestCount: 1, totalTokens: 100, inputTokens: 100, cacheReadTokens: 0, outputTokens: 10 },
          turns: [],
          requests: [],
          errors: [],
          progress: { status: 'complete', tasks: [] }
        };
      },
      remoteTelemetry: {
        async state(host, params) {
          remoteCalls.push({ method: 'state', host, params });
          return {
            conversationId: params.conversationId,
            sqlite: false,
            modelName: 'remote-model',
            contextWindow: { usedTokens: 2000, maxTokens: 100000, models: [] },
            telemetry: { stepCount: 3, requestCount: 2, totalTokens: 2000, inputTokens: 500, cacheReadTokens: 1500, outputTokens: 200 },
            turns: [],
            requests: [],
            errors: [],
            progress: { status: 'running', tasks: [] }
          };
        },
        async subagents(host, params) {
          remoteCalls.push({ method: 'subagents', host, params });
          return {
            sessions: {
              'sub-r1': {
                conversationId: 'sub-r1',
                modelName: 'gemini-hydrogen',
                contextWindow: { usedTokens: 500, maxTokens: 100000, models: [] },
                telemetry: { stepCount: 2, requestCount: 1, totalTokens: 500, inputTokens: 100, cacheReadTokens: 400, outputTokens: 50 },
                requests: []
              }
            }
          };
        },
        async dashboard(host, params) {
          remoteCalls.push({ method: 'dashboard', host, params });
          return { requests: [{ id: 'r1', model: 'gemini-hydrogen', inputTokens: 100, cacheReadTokens: 0, outputTokens: 20, timestampMs: 1 }], totalRequests: 1, errors: [], totalErrors: 0, days: [], updatedAtMs: 1 };
        },
        async close() {
          remoteCalls.push({ method: 'close' });
        }
      },
      discover: async (origin, opts) => {
        discoverCalls.push({ origin, cacheScope: opts.cacheScope, preferFallback: opts.preferFallback });
        return ['sampleNativeName'];
      },
      connect: async endpoint => {
        const isSsh = endpoint.endsWith('/ssh');
        const listeners = new Set();
        const replies = [];
        const client = {
          endpoint,
          listeners,
          replies,
          onEvent(fn) { listeners.add(fn); },
          emit(event) { return Promise.all([...listeners].map(fn => fn(event))); },
          socket: { addEventListener() {}, close() {} },
          async send(method, params = {}) {
            if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'main-frame' } } };
            if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'script-1' };
            if (method === 'Runtime.evaluate') {
              const expr = String(params.expression || '');
              if (expr.includes('compatibilityError')) {
                return {
                  result: {
                    value: {
                      version: JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version,
                      bundleHash: nativeBundleHash(),
                      healthy: true,
                      mounted: isSsh ? 2 : 1,
                      conversationId: isSsh ? 'c-remote' : 'c-local',
                      compatibilityError: '',
                      clientVersion: '2.34.0'
                    }
                  }
                };
              }
              if (expr.includes('navigator.userAgent')) {
                return {
                  result: {
                    value: {
                      ua: 'Mozilla/5.0 Antigravity/2.34.0', isHub: true,
                      sshKind: isSsh ? 'ssh' : '',
                      sshHost: isSsh ? 'homelab' : '',
                      title: isSsh ? 'Proj - Antigravity (SSH: homelab)' : 'Local - Antigravity'
                    }
                  }
                };
              }
              if (expr.includes('globalThis.__agyPowertoolsReceive')) {
                const match = expr.match(/globalThis\.__agyPowertoolsReceive\?\.\((\d+),([\s\S]+)\)$/);
                if (match) replies.push({ id: Number(match[1]), payload: JSON.parse(match[2]) });
                return { result: { value: true } };
              }
              return { result: { value: false } };
            }
            return {};
          }
        };
        clientsByEndpoint.set(endpoint, client);
        return client;
      }
    });

    await stop.ready;
    assert.equal(discoverCalls.length, 2);
    const localDiscover = discoverCalls.find(d => d.origin === 'https://127.0.0.1:5001');
    const sshDiscover = discoverCalls.find(d => d.origin === 'https://127.0.0.1:5002');
    assert.equal(localDiscover.preferFallback, undefined);
    assert.equal(sshDiscover.cacheScope, 'ssh');
    assert.equal(sshDiscover.preferFallback, true);

    const localClient = clientsByEndpoint.get('ws://127.0.0.1:12345/devtools/page/local');
    const sshClient = clientsByEndpoint.get('ws://127.0.0.1:12345/devtools/page/ssh');
    for (const [c, orig] of [[localClient, 'https://127.0.0.1:5001'], [sshClient, 'https://127.0.0.1:5002']]) {
      await c.emit({ method: 'Runtime.executionContextCreated', params: { context: { id: 10, origin: orig, auxData: { isDefault: true, frameId: 'main-frame' } } } });
    }

    const sendRpc = (client, id, body) => client.emit({
      method: 'Runtime.bindingCalled',
      params: { name: '__agyPowertoolsHost', executionContextId: 10, payload: JSON.stringify({ id, ...body }) }
    });

    await sendRpc(localClient, 1, { method: 'state', conversationId: 'c-local' });
    await sendRpc(sshClient, 2, { method: 'state', conversationId: 'c-remote' });
    await sendRpc(sshClient, 3, { method: 'subagents.stats', conversationIds: ['sub-r1'] });
    await sendRpc(sshClient, 4, { method: 'dashboard', force: true });
    await sendRpc(sshClient, 5, { method: 'file.path', uri: 'file:///data/projects/foo%20bar.gd' });
    await sendRpc(sshClient, 6, { method: 'file.open', uri: 'file:///data/projects/foo.gd' });

    assert.equal(localCalls.length, 1);
    assert.equal(localCalls[0].id, 'c-local');
    assert.equal(localClient.replies.find(r => r.id === 1).payload.modelName, 'local-model');
    assert.equal(Object.hasOwn(localClient.replies.find(r => r.id === 1).payload, 'sqlite'), false);

    assert.equal(sshClient.replies.find(r => r.id === 2).payload.modelName, 'remote-model');
    assert.equal(sshClient.replies.find(r => r.id === 2).payload.sqlite, false);
    assert.equal(sshClient.replies.find(r => r.id === 3).payload.items['sub-r1'].shortModel, 'Hydrogen');
    assert.equal(sshClient.replies.find(r => r.id === 4).payload.totalRequests, 1);
    assert.equal(sshClient.replies.find(r => r.id === 5).payload.path, '/data/projects/foo bar.gd');
    assert.match(sshClient.replies.find(r => r.id === 6).payload.error, /SSH/);

    assert.deepEqual(remoteCalls.map(c => c.method), ['state', 'subagents', 'dashboard']);
    assert.deepEqual(remoteCalls[2].params, { force: true, includeCli: true });
    await sendRpc(sshClient, 7, { method: 'settings.set', settings: { includeCliUsage: false } });
    await sendRpc(sshClient, 8, { method: 'dashboard' });
    assert.deepEqual(remoteCalls[3].params, { force: false, includeCli: false });

    const health = await stop.health();
    assert.equal(health.healthy, true);
    assert.equal(health.connected, true);
    assert.equal(health.bundleHash, nativeBundleHash());
    assert.deepEqual(health.windows, [
      { sshHost: null, healthy: true, bundleHash: nativeBundleHash(), mounted: 1, conversationId: 'c-local' },
      { sshHost: 'homelab', healthy: true, bundleHash: nativeBundleHash(), mounted: 2, conversationId: 'c-remote' }
    ]);

    targets[1].title = 'Bare Title On Settings';
    targets[1].url = 'https://127.0.0.1:5002/settings';
    await stop.check();
    const persistedHealth = await stop.health();
    assert.equal(persistedHealth.connected, true);
    assert.deepEqual(persistedHealth.windows, health.windows);
  } finally {
    await stop?.();
    globalThis.fetch = originalFetch;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('local state cache invalidates on task.md edits, execution.live/subagent title changes, and single-rate pricing edits, and settings.reset restores backend defaults', async () => {
  const { DEFAULT_SETTINGS } = await import('../lib/settings.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'agy-cache-inv-'));
  const appDataDir = join(dir, 'app');
  const dataDir = join(dir, 'data');
  mkdirSync(dataDir, { recursive: true });
  const cid = 'conv-cache-62';
  seedConversationFixture(appDataDir, cid, 'Verify cache invalidation');

  const portFile = join(dir, 'DevToolsActivePort');
  writeFileSync(portFile, '12346\n/devtools/browser/test\n');
  const originalFetch = globalThis.fetch;
  const originalAppData = process.env.ANTIGRAVITY_APP_DATA_DIR;
  process.env.ANTIGRAVITY_APP_DATA_DIR = appDataDir;

  const target = { id: 'local-cache', type: 'page', title: 'Local - Antigravity', url: 'https://127.0.0.1:5011/c/conv-cache-62', webSocketDebuggerUrl: 'ws://127.0.0.1:12346/devtools/page/local-cache' };
  globalThis.fetch = async () => ({ ok: true, json: async () => [target] });

  let parseCalls = 0;
  let capturedClient = null;
  let stop;
  try {
    stop = startNativeIntegration({
      portFile,
      dataDir,
      wsl: false,
      onStatus() {},
      parseSessionData: (id, opts) => {
        parseCalls++;
        return parseSessionData(id, { ...opts, appDataDir });
      },
      discover: async () => ['sampleNativeName'],
      connect: async () => {
        const listeners = new Set();
        const replies = [];
        const client = {
          listeners,
          replies,
          onEvent(fn) { listeners.add(fn); },
          emit(event) { return Promise.all([...listeners].map(fn => fn(event))); },
          socket: { addEventListener() {}, close() {} },
          async send(method, params = {}) {
            if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'main-frame' } } };
            if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'script-1' };
            if (method === 'Runtime.evaluate') {
              const expr = String(params.expression || '');
              if (expr.includes('navigator.userAgent')) return { result: { value: { ua: 'Antigravity/2.35.2', isHub: true, sshKind: '', sshHost: '', title: target.title } } };
              if (expr.includes('globalThis.__agyPowertoolsReceive')) {
                const match = expr.match(/globalThis\.__agyPowertoolsReceive\?\.\((\d+),([\s\S]+)\)$/);
                if (match) replies.push({ id: Number(match[1]), payload: JSON.parse(match[2]) });
                return { result: { value: true } };
              }
              return { result: { value: false } };
            }
            return {};
          }
        };
        capturedClient = client;
        return client;
      }
    });

    await stop.ready;
    await capturedClient.emit({ method: 'Runtime.executionContextCreated', params: { context: { id: 10, origin: 'https://127.0.0.1:5011', auxData: { isDefault: true, frameId: 'main-frame' } } } });
    const rpc = async (id, body) => {
      await capturedClient.emit({
        method: 'Runtime.bindingCalled',
        params: { name: '__agyPowertoolsHost', executionContextId: 10, payload: JSON.stringify({ id, ...body }) }
      });
      return capturedClient.replies.find(r => r.id === id)?.payload;
    };

    // 1. Initial idle poll caches payload; second poll with matching knownRev returns unchanged without re-parsing
    const r1 = await rpc(1, { method: 'state', conversationId: cid });
    assert.equal(parseCalls, 1);
    assert.equal(r1.unchanged, undefined);
    assert.equal(r1.progress.completed, 1);
    const rev1 = r1.stateRev;

    const r2 = await rpc(2, { method: 'state', conversationId: cid, knownRev: rev1 });
    assert.equal(parseCalls, 1);
    assert.equal(r2.unchanged, true);
    assert.equal(r2.stateRev, rev1);

    // 2. Updating ONLY brain/<id>/task.md MUST invalidate cache even when transcript/db/telemetry are untouched
    writeFileSync(join(appDataDir, 'brain', cid, 'task.md'), '- [x] Inspect remote telemetry\n- [x] Verify panel completely\n', 'utf8');
    const r3 = await rpc(3, { method: 'state', conversationId: cid, knownRev: rev1 });
    assert.equal(parseCalls, 2);
    assert.equal(r3.unchanged, undefined);
    assert.equal(r3.progress.completed, 2);
    assert.notEqual(r3.stateRev, rev1);

    // 3. Updating ONLY pricing.json single model price (same rates length, same checkedAt) MUST invalidate cache and recompute costUsd
    const baseCost = r3.costUsd;
    writeFileSync(join(dataDir, 'pricing.json'), JSON.stringify({
      checkedAt: '2026-11-26T00:00:00.000Z',
      source: 'test',
      status: 'live',
      rates: [{ model: 'gemini-hydrogen', input: 100, output: 200, cache: 50 }]
    }), 'utf8');
    const r4 = await rpc(4, { method: 'state', conversationId: cid, knownRev: r3.stateRev });
    assert.equal(parseCalls, 3);
    assert.equal(r4.unchanged, undefined);
    assert.ok(r4.costUsd > baseCost, `expected higher cost after rate increase (${r4.costUsd} vs ${baseCost})`);

    writeFileSync(join(dataDir, 'pricing.json'), JSON.stringify({
      checkedAt: '2026-11-26T00:00:00.000Z',
      source: 'test',
      status: 'live',
      rates: [{ model: 'gemini-hydrogen', input: 500, output: 1000, cache: 250 }]
    }), 'utf8');
    const r5 = await rpc(5, { method: 'state', conversationId: cid, knownRev: r4.stateRev });
    assert.equal(parseCalls, 4);
    assert.equal(r5.unchanged, undefined);
    assert.ok(r5.costUsd > r4.costUsd, 'editing single model price with same checkedAt and rates.length must invalidate cache');

    // 4. Keeping all files fixed, toggling ONLY execution.live.waiting MUST invalidate cache and update progress.phase
    const baseExec = {
      conversationId: cid,
      status: 2,
      turnStartStepIndex: 0,
      userTurnStartStepIndex: 0,
      isSystemTurn: false,
      notFullyIdle: false,
      activeSubagents: [],
      live: { waiting: false, lastCase: 'plannerResponse', lastStatus: 2, hasThinking: true, hasResponse: false, toolCallCount: 0, toolName: '' }
    };
    const r6 = await rpc(6, { method: 'state', conversationId: cid, execution: baseExec, knownRev: r5.stateRev });
    assert.equal(parseCalls, 5);
    assert.equal(r6.progress.phase, 'thinking');

    const waitingExec = { ...baseExec, live: { ...baseExec.live, waiting: true, toolName: 'run_command' } };
    const r7 = await rpc(7, { method: 'state', conversationId: cid, execution: waitingExec, knownRev: r6.stateRev });
    assert.equal(parseCalls, 6);
    assert.equal(r7.unchanged, undefined);
    assert.equal(r7.progress.phase, 'waiting');
    assert.equal(r7.progress.phaseDetail, 'run_command');

    assert.ok(Number.isFinite(r7.progress.phaseStartedAtMs));
    const steady = await rpc(70, { method: 'state', conversationId: cid, execution: waitingExec, knownRev: r7.stateRev });
    assert.deepEqual(steady, { unchanged: true, conversationId: cid, stateRev: r7.stateRev });
    assert.ok(Buffer.byteLength(JSON.stringify(steady)) < 128);
    assert.equal(parseCalls, 6);
    const freshWindow = await rpc(71, { method: 'state', conversationId: cid, execution: waitingExec });
    assert.deepEqual(freshWindow, r7);

    // 5. Keeping activeSubagents.length identical (1) while changing subagent title MUST invalidate cache
    const subA = { ...baseExec, status: 1, notFullyIdle: true, activeSubagents: [{ id: 's1', title: 'Researcher A' }], live: null };
    const r8 = await rpc(8, { method: 'state', conversationId: cid, execution: subA, knownRev: r7.stateRev });
    assert.equal(r8.progress.phase, 'subagent');
    assert.equal(r8.progress.phaseDetail, 'Researcher A');
    const subB = { ...subA, activeSubagents: [{ id: 's1', title: 'Debugger B' }] };
    const r9 = await rpc(9, { method: 'state', conversationId: cid, execution: subB, knownRev: r8.stateRev });
    assert.equal(r9.unchanged, undefined);
    assert.equal(r9.progress.phaseDetail, 'Debugger B');

    // 6. settings.reset restores backend DEFAULT_SETTINGS (including OS-detected language)
    const flippedLang = DEFAULT_SETTINGS.language === 'en' ? 'zh-CN' : 'en';
    const setRes = await rpc(10, { method: 'settings.set', settings: { language: flippedLang, compact: false } });
    assert.equal(setRes.language, flippedLang);
    assert.equal(setRes.compact, false);
    const resetRes = await rpc(11, { method: 'settings.reset' });
    assert.deepEqual(resetRes, DEFAULT_SETTINGS);
  } finally {
    await stop?.();
    globalThis.fetch = originalFetch;
    if (originalAppData === undefined) delete process.env.ANTIGRAVITY_APP_DATA_DIR;
    else process.env.ANTIGRAVITY_APP_DATA_DIR = originalAppData;
    rmSync(dir, { recursive: true, force: true });
  }
});

function resolvePosixShell() {
  if (process.platform !== 'win32') {
    return existsSync('/bin/sh') ? { sh: '/bin/sh', toPosix: p => p } : null;
  }
  const roots = [
    process.env.ProgramFiles && join(process.env.ProgramFiles, 'Git', 'usr', 'bin'),
    process.env['ProgramFiles(x86)'] && join(process.env['ProgramFiles(x86)'], 'Git', 'usr', 'bin'),
    'C:\\Program Files\\Git\\usr\\bin'
  ].filter(Boolean);
  for (const binDir of roots) {
    const sh = join(binDir, 'sh.exe');
    const cygpath = join(binDir, 'cygpath.exe');
    if (existsSync(sh) && existsSync(cygpath)) {
      return {
        sh,
        toPosix: p => execFileSync(cygpath, ['-u', p], { encoding: 'utf8' }).trim()
      };
    }
  }
  return null;
}

const POSIX_SHELL = resolvePosixShell();

test('buildShellBootstrap emits a single-line hardened POSIX script without duplicate agy-node probes', () => {
  const bootstrap = buildShellBootstrap();
  assert.equal(bootstrap.trim().includes('\n'), false, 'bootstrap must remain a single line');
  assert.match(bootstrap, /exec "\$NODE" --no-warnings -e '[^']+'/);
  assert.equal(bootstrap.split('.gemini/antigravity/bin/agy-node').length - 1, 1, 'agy-node must only be probed in loop 1');
  assert.equal(bootstrap.split('.antigravity-hub-server/bin/agy-node').length - 1, 1, 'hub-server agy-node must only be probed in loop 1');
  assert.ok(bootstrap.includes('"$HOME"/.antigravity-server/bin/*/node'));
  assert.ok(bootstrap.includes('"$HOME"/.antigravity-hub-server/bin/*/node'));
  assert.ok(bootstrap.includes('"$HOME"/.antigravity-hub-server/bin/node'));
  assert.match(bootstrap, /\[ -f "\$p" \] && \[ -x "\$p" \]/);
  assert.match(bootstrap, /if \[ -z "\$FALLBACK" \]; then FALLBACK="\$p"; fi/);
  assert.doesNotMatch(bootstrap, /\[ -z "\$FALLBACK" \] && FALLBACK="\$p"/);
});

test('buildShellBootstrap prefers highest node:sqlite-capable Node over older PATH node, handles /v2.dev/ HOME, guards dirs, and falls back cleanly', { skip: !POSIX_SHELL }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-boot-'));
  const home = join(dir, "user's home");
  const sysBin = join(dir, 'usr-bin');
  const probeLog = join(dir, 'probes.log');
  mkdirSync(sysBin, { recursive: true });

  const makeMockNode = (targetPath, { label, sqlite, rank, logProbes = false }) => {
    mkdirSync(join(targetPath, '..'), { recursive: true });
    const logLine = logProbes
      ? `printf '%s\\n' '${label}' >> '${POSIX_SHELL.toPosix(probeLog)}'`
      : '';
    const script = [
      '#!/bin/sh',
      'for arg in "$@"; do',
      '  case "$arg" in',
      '    *1000000*)',
      logLine ? `      ${logLine}` : '',
      sqlite ? `      printf '%s' '${rank}'; exit 0 ;;` : '      exit 1 ;;',
      '    *node:sqlite*)',
      logLine ? `      ${logLine}` : '',
      sqlite ? '      exit 0 ;;' : '      exit 1 ;;',
      '    *__AGY_PT__*)',
      `      printf 'SELECTED:%s\\n' '${label}'; exit 0 ;;`,
      '  esac',
      'done',
      'exit 1',
      ''
    ].filter(Boolean).join('\n');
    writeFileSync(targetPath, script, { mode: 0o755 });
  };

  const runBootstrap = ({ homeDir = home, pathBin = sysBin, setE = true } = {}) => new Promise((resolve, reject) => {
    const args = setE ? ['-e', '-s'] : ['-s'];
    const child = spawn(POSIX_SHELL.sh, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        HOME: POSIX_SHELL.toPosix(homeDir),
        PATH: `${POSIX_SHELL.toPosix(pathBin)}:/usr/bin:/bin`
      }
    });
    let out = '', err = '';
    child.stdout.on('data', c => { out += String(c); });
    child.stderr.on('data', c => { err += String(c); });
    child.on('error', reject);
    child.on('close', code => resolve({ code, out, err }));
    child.stdin.end(buildShellBootstrap({ systemCandidates: [] }));
  });

  try {
    // 1. Only legacy Node v18 in PATH + executable directory at ~/.local/bin/node -> ignores directory and falls back cleanly to legacy PATH node
    mkdirSync(join(home, '.local/bin/node'), { recursive: true, mode: 0o755 });
    makeMockNode(join(sysBin, 'node'), { label: 'path-v18', sqlite: false, rank: 18020008 });
    const fallbackRes = await runBootstrap();
    assert.equal(fallbackRes.code, 0, fallbackRes.err);
    assert.match(fallbackRes.out, /SELECTED:path-v18/);

    // 2. Legacy v18 in PATH + non-sqlite agy-node binaries + nvm v8 (lexicographically > v22), v16, v22.22.0, v22.23.3
    //    -> probes each agy-node only once, skips pre-v22 nvm versions, and picks highest sqlite-capable v22.23.3
    makeMockNode(join(home, '.gemini/antigravity/bin/agy-node'), { label: 'agy-legacy', sqlite: false, rank: 20018000, logProbes: true });
    makeMockNode(join(home, '.antigravity-hub-server/bin/agy-node'), { label: 'hub-legacy', sqlite: false, rank: 20018000, logProbes: true });
    makeMockNode(join(home, '.nvm/versions/node/v8.17.0/bin/node'), { label: 'nvm-v8', sqlite: false, rank: 8017000, logProbes: true });
    makeMockNode(join(home, '.nvm/versions/node/v16.20.2/bin/node'), { label: 'nvm-v16', sqlite: false, rank: 16020002, logProbes: true });
    makeMockNode(join(home, '.nvm/versions/node/v22.22.0/bin/node'), { label: 'nvm-v22.22.0', sqlite: true, rank: 22022000 });
    makeMockNode(join(home, '.nvm/versions/node/v22.23.3/bin/node'), { label: 'nvm-v22.23.3', sqlite: true, rank: 22023003 });
    const upgradedRes = await runBootstrap();
    assert.equal(upgradedRes.code, 0, upgradedRes.err);
    assert.match(upgradedRes.out, /SELECTED:nvm-v22\.23\.3/);
    const probed = readFileSync(probeLog, 'utf8').trim().split(/\r?\n/);
    assert.deepEqual(probed, ['agy-legacy', 'hub-legacy'], 'agy-node candidates must be probed once and pre-v22 nvm dirs skipped');

    // 3. $HOME containing /v2.dev/ (and /16.04/) must NOT skip valid Node 22 binaries under nvm or fnm
    const devHome = join(dir, 'v2.dev', '16.04', 'home');
    makeMockNode(join(devHome, '.nvm/versions/node/v22.14.0/bin/node'), { label: 'dev-nvm-v22.14.0', sqlite: true, rank: 22014000 });
    makeMockNode(join(devHome, '.local/share/fnm/node-versions/v22.23.3/installation/bin/node'), { label: 'dev-fnm-v22.23.3', sqlite: true, rank: 22023003 });
    makeMockNode(join(devHome, '.local/share/fnm/node-versions/v20.11.0/installation/bin/node'), { label: 'dev-fnm-v20', sqlite: false, rank: 20011000 });
    const devHomeRes = await runBootstrap({ homeDir: devHome });
    assert.equal(devHomeRes.code, 0, devHomeRes.err);
    assert.match(devHomeRes.out, /SELECTED:dev-fnm-v22\.23\.3/);

    // Server releases can use commit directory names or put node next to language_server in bin.
    makeMockNode(join(home, '.antigravity-server/bin/abc/node'), { label: 'server-v24', sqlite: true, rank: 24001000 });
    makeMockNode(join(home, '.antigravity-hub-server/bin/def/node'), { label: 'hub-v25', sqlite: true, rank: 25001000 });
    makeMockNode(join(home, '.antigravity-hub-server/bin/node'), { label: 'hub-v23', sqlite: true, rank: 23001000 });
    const bundledRes = await runBootstrap();
    assert.equal(bundledRes.code, 0, bundledRes.err);
    assert.match(bundledRes.out, /SELECTED:hub-v25/);
    rmSync(join(home, '.antigravity-hub-server/bin/def/node'));
    const serverRes = await runBootstrap();
    assert.equal(serverRes.code, 0, serverRes.err);
    assert.match(serverRes.out, /SELECTED:server-v24/);
    rmSync(join(home, '.antigravity-server/bin/abc/node'));
    const flatRes = await runBootstrap();
    assert.equal(flatRes.code, 0, flatRes.err);
    assert.match(flatRes.out, /SELECTED:hub-v23/);

    // A compatible PATH node skips the ranked candidates.
    makeMockNode(join(home, '.antigravity-server/bin/abc/node'), { label: 'server-v24', sqlite: true, rank: 24001000 });
    rmSync(join(home, '.gemini'), { recursive: true, force: true });
    rmSync(join(home, '.antigravity-hub-server'), { recursive: true, force: true });
    makeMockNode(join(sysBin, 'node'), { label: 'path-v22', sqlite: true, rank: 22014000 });
    const fastRes = await runBootstrap();
    assert.equal(fastRes.code, 0, fastRes.err);
    assert.match(fastRes.out, /SELECTED:path-v22/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createRemoteTelemetryBridge drops session cleanly when stdout exceeds maxStdoutBufferBytes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-overflow-'));
  const userDataDir = join(dir, 'user-data');
  mkdirSync(userDataDir, { recursive: true });
  const childRefs = [];
  const bridge = createRemoteTelemetryBridge({
    userDataDir,
    connectTimeoutMs: 5000,
    requestTimeoutMs: 5000,
    maxStdoutBufferBytes: 1024,
    spawnProcess: () => {
      const child = spawn(process.execPath, ['-e', 'process.stdout.write("A".repeat(4096)); setInterval(() => {}, 1000);'], {
        stdio: ['pipe', 'pipe', 'pipe']
      });
      childRefs.push(child);
      return child;
    }
  });
  try {
    await assert.rejects(() => bridge.dashboard('homelab'), /输出缓冲区超限/);
  } finally {
    await bridge.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Issue #398: remote worker stabilizes streaming state knownRev, caches unchanged files, and serves windowed minimal quotaRequests', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-398-'));
  const userDataDir = join(dir, 'userdata');
  const appDataDir = join(dir, 'remote-appdata');
  mkdirSync(userDataDir, { recursive: true });
  seedConversationFixture(appDataDir, 'conv-stream', 'Long streaming conversation');
  // Seed an old (30d ago) conversation and a recent (2h ago) conversation into SQLite for quotaRequests windowing
  const seedTimedConv = (id, epochSec) => {
    const logsDir = join(appDataDir, 'brain', id, '.system_generated', 'logs');
    mkdirSync(logsDir, { recursive: true });
    writeFileSync(join(logsDir, 'transcript.jsonl'),
      JSON.stringify({ step_index: 0, type: 'USER_INPUT', created_at: new Date(epochSec * 1000).toISOString(), content: `<USER_REQUEST>Prompt ${id}</USER_REQUEST>` }) + '\n' +
      JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', created_at: new Date((epochSec + 1) * 1000).toISOString(), input_tokens: 1000, cache_read_tokens: 500, output_tokens: 250, content: `Reply ${id}` }) + '\n'
    );
    const db = new DatabaseSync(join(appDataDir, 'conversations', `${id}.db`));
    try {
      db.exec('CREATE TABLE gen_metadata(idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE steps(idx INTEGER PRIMARY KEY, step_type INTEGER, metadata BLOB);');
      const context = concat(integer(1, 1500), integer(4, 200000), bytesField(3, bytesField(1, concat(bytesField(1, 'Chat Messages'), integer(4, 1500)))));
      const generation = bytesField(1, concat(
        bytesField(4, concat(integer(2, 1000), integer(3, 250), integer(5, 500))),
        bytesField(9, bytesField(10, context)),
        bytesField(11, duration(1)),
        bytesField(12, duration(3)),
        bytesField(19, 'gemini-neon')
      ));
      const genWithSteps = concat(generation, integer(2, 1), bytesField(4, `req-${id}`));
      db.prepare('INSERT INTO gen_metadata(idx, data) VALUES (?, ?)').run(0, genWithSteps);
      const t0 = concat(bytesField(1, timestamp(epochSec)), bytesField(8, timestamp(epochSec)));
      const t1 = concat(bytesField(1, timestamp(epochSec + 1)), bytesField(6, timestamp(epochSec + 2)), bytesField(7, timestamp(epochSec + 4)), bytesField(8, timestamp(epochSec + 4)));
      db.prepare('INSERT INTO steps(idx, step_type, metadata) VALUES (?, ?, ?)').run(0, 1, t0);
      db.prepare('INSERT INTO steps(idx, step_type, metadata) VALUES (?, ?, ?)').run(1, 2, t1);
    } finally {
      db.close();
    }
  };
  const nowSec = Math.floor(Date.now() / 1000);
  seedTimedConv('conv-old', nowSec - 30 * 86400);
  seedTimedConv('conv-recent', nowSec - 7200);

  const cfgPath = join(userDataDir, 'custom.ssh');
  writeFileSync(cfgPath, 'Host homelab\n');
  writeFileSync(join(userDataDir, 'ssh_windows.json'), JSON.stringify({
    version: 1,
    windows: [{ host: 'homelab', configFile: cfgPath }]
  }));

  const harnessScript = `
    let buf = "";
    process.stdin.setEncoding("utf8");
    const onBoot = chunk => {
      buf += chunk;
      const idx = buf.indexOf("\\n");
      if (idx < 0) return;
      process.stdin.removeListener("data", onBoot);
      process.stdin.pause();
      const line = buf.slice(0, idx);
      const m = line.match(/exec "\\$NODE" --no-warnings -e '([^']+)'/);
      if (!m) process.exit(2);
      new Function("require", m[1])(require);
    };
    process.stdin.on("data", onBoot);
    process.stdin.resume();
  `;

  const bridge = createRemoteTelemetryBridge({
    userDataDir,
    connectTimeoutMs: 5000,
    requestTimeoutMs: 5000,
    spawnProcess: (_cmd, _args, opts) => spawn(process.execPath, ['--no-warnings', '-e', harnessScript], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...opts.env, ANTIGRAVITY_APP_DATA_DIR: appDataDir }
    })
  });

  try {
    const t0 = Date.now() - 4000;
    const baseExec = {
      conversationId: 'conv-stream',
      status: 2,
      turnStartStepIndex: 0,
      userTurnStartStepIndex: 0,
      isSystemTurn: false,
      notFullyIdle: false,
      activeSubagents: [],
      live: { waiting: false, lastCase: 'plannerResponse', lastStatus: 2, hasThinking: false, hasResponse: true, toolCallCount: 0, toolName: '', lastActivityAtMs: t0 }
    };
    const r1 = await bridge.state('homelab', { conversationId: 'conv-stream', execution: baseExec });
    assert.ok(r1.rev);
    assert.equal(r1.progress.status, 'running');
    assert.equal(r1.progress.phase, 'streaming');

    // Advancing ONLY live.lastActivityAtMs across polls MUST hit unchanged:true with the exact same rev
    const r2 = await bridge.state('homelab', {
      conversationId: 'conv-stream',
      execution: { ...baseExec, live: { ...baseExec.live, lastActivityAtMs: t0 + 2000 } },
      knownRev: r1.rev
    });
    assert.deepEqual(r2, { unchanged: true, rev: r1.rev });

    const r3 = await bridge.state('homelab', {
      conversationId: 'conv-stream',
      execution: { ...baseExec, live: { ...baseExec.live, lastActivityAtMs: t0 + 60000 } },
      knownRev: r1.rev
    });
    assert.deepEqual(r3, { unchanged: true, rev: r1.rev });

    // Toggling hasLastActivity (finite -> undefined) MUST invalidate rev
    const { lastActivityAtMs: _drop, ...liveNoAct } = baseExec.live;
    const rNoAct = await bridge.state('homelab', {
      conversationId: 'conv-stream',
      execution: { ...baseExec, live: liveNoAct },
      knownRev: r1.rev
    });
    assert.equal(rNoAct.unchanged, undefined);
    assert.notEqual(rNoAct.rev, r1.rev);

    // Changing execution phase (streaming -> thinking) MUST invalidate rev
    const rThink = await bridge.state('homelab', {
      conversationId: 'conv-stream',
      execution: { ...baseExec, live: { ...baseExec.live, hasResponse: false, hasThinking: true } },
      knownRev: r1.rev
    });
    assert.equal(rThink.unchanged, undefined);
    assert.equal(rThink.progress.phase, 'thinking');

    // Modifying task.md on disk MUST invalidate the file-stamp stateCache
    writeFileSync(join(appDataDir, 'brain', 'conv-stream', 'task.md'), '- [x] Step 1\n- [ ] Step 2\n');
    const rDisk = await bridge.state('homelab', {
      conversationId: 'conv-stream',
      execution: baseExec,
      knownRev: r1.rev
    });
    assert.equal(rDisk.unchanged, undefined);
    assert.equal(rDisk.progress.total, 2);
    assert.equal(rDisk.progress.completed, 1);

    // quotaRequests filters old rows (> sinceMs), omits errors/days, and strips non-quota fields
    const sinceMs = Date.now() - 6 * 3600_000;
    const q1 = await bridge.quotaRequests('homelab', { force: true, sinceMs });
    assert.equal(q1.errors, undefined);
    assert.equal(q1.days, undefined);
    assert.ok(Array.isArray(q1.requests));
    const ids = q1.requests.map(r => r.id);
    assert.ok(ids.some(id => id.includes('conv-recent')), `recent request within window must be included; got ${JSON.stringify(ids)}`);
    assert.equal(ids.some(id => id.includes('conv-old')), false, '30d old request must be excluded by sinceMs');
    const recentRow = q1.requests.find(r => r.id.includes('conv-recent'));
    assert.equal(recentRow.projectPath, undefined);
    assert.equal(recentRow.retryErrors, undefined);
    assert.equal(recentRow.inputTokens, 1000);
    assert.equal(recentRow.outputTokens, 250);

    // Second quotaRequests call hits unchanged:true snapshot cache on bridge
    const q2 = await bridge.quotaRequests('homelab', { sinceMs });
    assert.deepEqual(q2.requests, q1.requests);
  } finally {
    await bridge.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Issue #398: host anchors SSH silentSinceMs in local clock, keeps local/SSH streaming unchanged, and routes quota.observe to quotaRequests', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-host-398-'));
  const portFile = join(dir, 'DevToolsActivePort');
  writeFileSync(portFile, '19222\n/devtools/browser/test\n');
  const originalFetch = globalThis.fetch;
  const originalAppData = process.env.ANTIGRAVITY_APP_DATA_DIR;
  process.env.ANTIGRAVITY_APP_DATA_DIR = dir;
  seedConversationFixture(dir, 'local-stream', 'Local streaming test');

  const clientsByEndpoint = new Map();
  let sshQuotaCalls = [];
  let sshDashboardCalls = 0;
  const remoteTelemetry = {
    resolveConnection: () => ({ host: 'homelab', configFile: '' }),
    state: async (_host, params) => {
      if (params.knownRev === 'rev-ssh-1') return { unchanged: true, rev: 'rev-ssh-1' };
      return {
        rev: 'rev-ssh-1',
        conversationId: params.conversationId,
        modelName: 'Gemini 4 Neon',
        requests: [],
        turns: [],
        telemetry: {},
        contextWindow: {},
        progress: {
          status: 'running',
          phase: 'streaming',
          elapsedMs: 12000,
          phaseElapsedMs: 8000,
          // Simulate remote clock +180s ahead (would falsely fire #297 stall without local clock anchoring!)
          silentMs: 180000,
          silentSinceMs: Date.now() - 180000
        }
      };
    },
    quotaRequests: async (_host, params) => {
      sshQuotaCalls.push(params);
      return { requests: [] };
    },
    dashboard: async () => {
      sshDashboardCalls++;
      return { requests: [], errors: [], days: [] };
    },
    close: async () => {}
  };

  let stop;
  try {
    globalThis.fetch = async () => ({
      json: async () => [
        { id: 'ssh-page', type: 'page', title: 'app - Antigravity (SSH: homelab)', url: 'https://127.0.0.1:4200/c/ssh-1', webSocketDebuggerUrl: 'ws://127.0.0.1:19222/devtools/page/ssh-1' },
        { id: 'local-page', type: 'page', title: 'app - Antigravity', url: 'https://127.0.0.1:4200/c/local-1', webSocketDebuggerUrl: 'ws://127.0.0.1:19222/devtools/page/local-1' }
      ]
    });
    stop = startNativeIntegration({
      portFile,
      dataDir: join(dir, 'plugin-data'),
      home: dir,
      wsl: false,
      remoteTelemetry,
      onStatus: () => {},
      discover: async () => ['sampleNativeName'],
      connect: async endpoint => {
        const isSsh = endpoint.endsWith('/ssh-1');
        const listeners = new Set();
        const replies = new Map();
        const waiters = new Map();
        const client = {
          endpoint,
          onEvent(fn) { listeners.add(fn); },
          emit(event) { return Promise.all([...listeners].map(fn => fn(event))); },
          socket: { addEventListener() {}, close() {} },
          waitReply(id) {
            if (replies.has(id)) return Promise.resolve(replies.get(id));
            return new Promise((res, rej) => {
              const t = setTimeout(() => rej(new Error(`RPC ${id} timed out`)), 4000);
              waiters.set(id, payload => { clearTimeout(t); res(payload); });
            });
          },
          async send(method, params = {}) {
            if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'main-frame' } } };
            if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'script-1' };
            if (method === 'Runtime.evaluate') {
              const expr = String(params.expression || '');
              if (expr.includes('compatibilityError')) {
                return {
                  result: {
                    value: {
                      version: JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version,
                      bundleHash: nativeBundleHash(),
                      healthy: true,
                      mounted: 1,
                      conversationId: isSsh ? 'ssh-conv' : 'local-stream',
                      compatibilityError: '',
                      clientVersion: '2.38.0'
                    }
                  }
                };
              }
              if (expr.includes('navigator.userAgent')) {
                return {
                  result: {
                    value: {
                      ua: 'Mozilla/5.0 Antigravity/2.38.0', isHub: true,
                      sshKind: isSsh ? 'ssh' : '',
                      sshHost: isSsh ? 'homelab' : '',
                      title: isSsh ? 'app - Antigravity (SSH: homelab)' : 'app - Antigravity'
                    }
                  }
                };
              }
              if (expr.includes('globalThis.__agyPowertoolsReceive')) {
                const match = expr.match(/globalThis\.__agyPowertoolsReceive\?\.\((\d+),([\s\S]+)\)$/);
                if (match) {
                  const id = Number(match[1]);
                  const payload = JSON.parse(match[2]);
                  replies.set(id, payload);
                  const w = waiters.get(id);
                  if (w) { waiters.delete(id); w(payload); }
                }
                return { result: { value: true } };
              }
              return { result: { value: false } };
            }
            return {};
          }
        };
        clientsByEndpoint.set(endpoint, client);
        return client;
      }
    });
    await stop.ready;
    const sshClient = clientsByEndpoint.get('ws://127.0.0.1:19222/devtools/page/ssh-1');
    const localClient = clientsByEndpoint.get('ws://127.0.0.1:19222/devtools/page/local-1');
    assert.ok(sshClient && localClient, 'both SSH and local CDP clients must connect');
    for (const c of [sshClient, localClient]) {
      await c.emit({ method: 'Runtime.executionContextCreated', params: { context: { id: 10, origin: 'https://127.0.0.1:4200', auxData: { isDefault: true, frameId: 'main-frame' } } } });
    }
    const rpc = async (client, id, payload) => {
      const p = client.waitReply(id);
      await client.emit({
        method: 'Runtime.bindingCalled',
        params: { name: '__agyPowertoolsHost', executionContextId: 10, payload: JSON.stringify({ id, ...payload }) }
      });
      return await p;
    };

    const act1 = Date.now() - 1000;
    const sshExec1 = { status: 2, live: { hasResponse: true, hasThinking: false, waiting: false, lastActivityAtMs: act1 } };
    const sr1 = await rpc(sshClient, 1, { method: 'state', conversationId: 'ssh-conv', execution: sshExec1 });
    assert.equal(sr1.progress.silentSinceMs, act1, 'must anchor silentSinceMs in local clock domain despite +180s remote skew');
    assert.ok(sr1.progress.silentMs < 5000, 'silentMs must reflect local clock (<5s), not +180s skew');

    // Second SSH poll with advancing lastActivityAtMs returns tiny unchanged:true without bumping stateRev
    const act2 = Date.now();
    const sr2 = await rpc(sshClient, 2, {
      method: 'state', conversationId: 'ssh-conv',
      execution: { ...sshExec1, live: { ...sshExec1.live, lastActivityAtMs: act2 } },
      knownRev: sr1.stateRev
    });
    assert.deepEqual(sr2, { unchanged: true, conversationId: 'ssh-conv', stateRev: sr1.stateRev });

    // A fresh window without knownRev sees the updated local silentSinceMs
    const srFresh = await rpc(sshClient, 3, {
      method: 'state', conversationId: 'ssh-conv',
      execution: { ...sshExec1, live: { ...sshExec1.live, lastActivityAtMs: act2 } }
    });
    assert.equal(srFresh.progress.silentSinceMs, act2);

    // Future bogus lastActivityAtMs must NOT overwrite silentSinceMs and mask #297 stall warnings
    const srBogus = await rpc(sshClient, 10, {
      method: 'state', conversationId: 'conv-ssh',
      execution: { ...sshExec1, live: { ...sshExec1.live, lastActivityAtMs: Date.now() + 60_000 } }
    });
    assert.notEqual(srBogus.progress.silentSinceMs, Date.now() + 60_000);
    assert.ok(srBogus.progress.silentSinceMs <= Date.now());

    // Local streaming state also keeps unchanged:true as lastActivityAtMs advances
    const locExec1 = { conversationId: 'local-stream', status: 2, turnStartStepIndex: 0, userTurnStartStepIndex: 0, live: { hasResponse: true, hasThinking: false, waiting: false, lastActivityAtMs: act1 } };
    const lr1 = await rpc(localClient, 4, { method: 'state', conversationId: 'local-stream', execution: locExec1 });
    const lr2 = await rpc(localClient, 5, {
      method: 'state', conversationId: 'local-stream',
      execution: { ...locExec1, live: { ...locExec1.live, lastActivityAtMs: act2 } },
      knownRev: lr1.stateRev
    });
    assert.deepEqual(lr2, { unchanged: true, conversationId: 'local-stream', stateRev: lr1.stateRev });

    // SSH quota.observe uses remote.quotaRequests with windowed sinceMs for REAL nested group.buckets shape
    const now = Date.now();
    await rpc(sshClient, 6, {
      method: 'quota.observe',
      accountKey: '',
      groups: [{
        displayName: 'Gemini',
        buckets: [{ bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.7, resetTimeMs: now + 3 * 3600_000 }]
      }]
    });
    assert.equal(sshDashboardCalls, 0, 'quota.observe must not pull full dashboard when quotaRequests is available');
    assert.equal(sshQuotaCalls.length, 1);
    const fiveHExpected = now - 5 * 3600_000;
    assert.ok(sshQuotaCalls[0].sinceMs <= fiveHExpected && sshQuotaCalls[0].sinceMs >= now - 36 * 3600_000, `unexpected 5h sinceMs: ${now - sshQuotaCalls[0].sinceMs}ms ago`);

    await rpc(sshClient, 7, {
      method: 'quota.observe',
      accountKey: '',
      groups: [{
        displayName: 'Gemini',
        buckets: [{ bucketId: 'gemini-weekly', window: 'weekly', remainingFraction: 0.5, resetTimeMs: now + 4 * 86400_000 }]
      }]
    });
    assert.equal(sshQuotaCalls.length, 2);
    assert.ok(sshQuotaCalls[1].sinceMs <= now - 7 * 86400_000 && sshQuotaCalls[1].sinceMs >= now - 10 * 86400_000, `unexpected weekly sinceMs: ${now - sshQuotaCalls[1].sinceMs}ms ago`);
  } finally {
    await stop?.();
    globalThis.fetch = originalFetch;
    if (originalAppData === undefined) delete process.env.ANTIGRAVITY_APP_DATA_DIR;
    else process.env.ANTIGRAVITY_APP_DATA_DIR = originalAppData;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('SSH remote worker supports includeToolDetails:false on state and serves turn.toolDetails on demand', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-turn-tools-'));
  const appDataDir = join(dir, 'appdata');
  const logs = join(appDataDir, 'brain', 'conv-ssh-tools', '.system_generated', 'logs');
  mkdirSync(logs, { recursive: true });
  writeFileSync(join(logs, 'transcript.jsonl'), [
    JSON.stringify({ step_index: 0, type: 'USER_INPUT', created_at: '2026-12-06T10:00:00Z', content: 'Run check' }),
    JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-06T10:00:01Z', content: '', tool_calls: [{ name: 'run_command', args: { CommandLine: 'ls -la', toolSummary: 'List files' } }] }),
    JSON.stringify({ step_index: 2, type: 'GENERIC', content: 'Created At: 2026-12-06T10:00:01Z\nCompleted At: 2026-12-06T10:00:02Z\ntotal 42' }),
    JSON.stringify({ step_index: 3, type: 'PLANNER_RESPONSE', created_at: '2026-12-06T10:00:03Z', content: 'Listed' })
  ].join('\n') + '\n');

  const harnessScript = `
    process.stdin.setEncoding("utf8");
    let buf = "";
    const onBoot = chunk => {
      buf += chunk;
      const idx = buf.indexOf("\\n");
      if (idx < 0) return;
      process.stdin.removeListener("data", onBoot);
      process.stdin.pause();
      const line = buf.slice(0, idx);
      const m = line.match(/exec "\\$NODE" --no-warnings -e '([^']+)'/);
      if (!m) { console.error("bad bootstrap:", line); process.exit(2); }
      new Function("require", m[1])(require);
    };
    process.stdin.on("data", onBoot);
    process.stdin.resume();
  `;
  const bridge = createRemoteTelemetryBridge({
    userDataDir: dir,
    connectTimeoutMs: 5000,
    requestTimeoutMs: 5000,
    backoffMs: 60000,
    spawnProcess: (_command, _args, opts) => spawn(process.execPath, ['--no-warnings', '-e', harnessScript], {
      env: { ...opts.env, ANTIGRAVITY_APP_DATA_DIR: appDataDir },
      stdio: ['pipe', 'pipe', 'pipe']
    })
  });
  try {
    const slimState = await bridge.state('toolbox', { conversationId: 'conv-ssh-tools', includeToolDetails: false });
    assert.equal(slimState.turns[0].toolCallCount, 1);
    assert.deepEqual(slimState.turns[0].toolCalls, []);
    assert.deepEqual(slimState.turns[0].toolGroups, []);

    const fullState = await bridge.state('toolbox', { conversationId: 'conv-ssh-tools', includeToolDetails: true });
    assert.equal(fullState.turns[0].toolCalls.length, 1);
    assert.equal(fullState.turns[0].toolGroups.length, 1);

    const details = await bridge.turnToolDetails('toolbox', { conversationId: 'conv-ssh-tools', stepIndexStart: 0 });
    assert.equal(details.ok, true);
    assert.equal(details.toolCount, 1);
    assert.deepEqual(details.toolGroups, fullState.turns[0].toolGroups);

    await assert.rejects(() => bridge.turnToolDetails('toolbox', { conversationId: 'conv-ssh-tools', stepIndexStart: null }), /无效的轮次起始索引/);
    await assert.rejects(() => bridge.turnToolDetails('toolbox', { conversationId: 'conv-ssh-tools', stepIndexStart: '' }), /无效的轮次起始索引/);
    await assert.rejects(() => bridge.turnToolDetails('toolbox', { conversationId: '../bad', stepIndexStart: 0 }), /无效的会话 ID/);
  } finally {
    await bridge.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Issue #463: SSH non-interactive auth failures surface actionable ssh-agent guidance and back off longer than transient disconnects', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-463-'));
  let authSpawns = 0;
  let transientSpawns = 0;

  const authBridge = createRemoteTelemetryBridge({
    userDataDir: dir,
    backoffMs: 25,
    authBackoffMs: 60000,
    spawnProcess: () => {
      authSpawns++;
      return spawn(process.execPath, ['-e', 'process.stderr.write("root@example.com: Permission denied (publickey).\\n"); process.exit(255);'], {
        stdio: ['pipe', 'pipe', 'pipe']
      });
    }
  });
  const transientBridge = createRemoteTelemetryBridge({
    userDataDir: dir,
    backoffMs: 25,
    authBackoffMs: 60000,
    spawnProcess: () => {
      transientSpawns++;
      return spawn(process.execPath, ['-e', 'process.stderr.write("ssh: connect to host example.com: Connection reset\\n"); process.exit(255);'], {
        stdio: ['pipe', 'pipe', 'pipe']
      });
    }
  });

  try {
    await assert.rejects(
      () => authBridge.state('box-auth', { conversationId: 'conv-1' }),
      err => {
        assert.match(err.message, /SSH 远端免密认证失败/);
        assert.match(err.message, /Permission denied \(publickey\)\./);
        assert.match(err.message, /ssh-agent|ssh-add/);
        assert.doesNotMatch(err.message, /[\u00b7\u2022\u2027\u30fb]/u);
        return true;
      }
    );
    await assert.rejects(() => transientBridge.state('box-net', { conversationId: 'conv-1' }), /SSH 远端会话已断开.*Connection reset/);

    await new Promise(r => setTimeout(r, 45));

    // Transient failure backoff (25ms) has expired and retries; auth failure backoff (60s) still suppresses automatic retries
    await assert.rejects(() => authBridge.state('box-auth', { conversationId: 'conv-1' }), /SSH 远端免密认证失败/);
    assert.equal(authSpawns, 1, 'auth failure must stay in extended authBackoffMs to avoid fail2ban retry storms');
    await assert.rejects(() => transientBridge.state('box-net', { conversationId: 'conv-1' }), /SSH 远端会话已断开/);
    assert.equal(transientSpawns, 2, 'transient disconnect retries after short backoffMs');

    // Manual forced refresh still bypasses authBackoffMs immediately
    await assert.rejects(() => authBridge.dashboard('box-auth', { force: true }), /SSH 远端免密认证失败/);
    assert.equal(authSpawns, 2, 'force:true must bypass extended authBackoffMs');
  } finally {
    await authBridge.close();
    await transientBridge.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createRemoteTelemetryBridge preserves concurrent reconnects and new failures across resetSessions and re-resolves sshBin without a shell', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-bin-bridge-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const spawnCalls = [];
  const statuses = [];
  const env = {};
  let currentBin = 'ssh';
  const stat = p => {
    if (p.includes('missing')) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    return { isFile: () => true };
  };
  const bridge = createRemoteTelemetryBridge({
    userDataDir: dir,
    env,
    platform: 'linux',
    backoffMs: 60000,
    connectTimeoutMs: 1000,
    requestTimeoutMs: 1000,
    stat,
    access: () => {},
    getSshBin: () => currentBin,
    onStatus: message => statuses.push(message),
    spawnProcess(command, args, opts) {
      const child = new EventEmitter();
      child.exitCode = null;
      child.signalCode = null;
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.ended = false;
      child.stdin = {
        end() {
          if (child.ended) return;
          child.ended = true;
          child.emit('close', 0);
        },
        write(line) {
          if (!line.startsWith('{')) return;
          const req = JSON.parse(line);
          const result = req.method === 'state' ? { conversationId: 'conv', stateRev: 1 } : { ok: true };
          queueMicrotask(() => child.stdout.emit('data', `__AGY_PT__:${JSON.stringify({ type: 'res', id: req.id, result })}\n`));
        }
      };
      spawnCalls.push({ command, args, opts, child });
      queueMicrotask(() => child.stdout.emit('data', `__AGY_PT__:${JSON.stringify({ type: 'ready' })}\n`));
      return child;
    }
  });
  try {
    assert.deepEqual(await bridge.state('box', { conversationId: 'c' }), { conversationId: 'conv', stateRev: 1 });
    assert.equal(spawnCalls.length, 1);
    assert.equal(spawnCalls[0].command, 'ssh');
    assert.equal(spawnCalls[0].opts.shell, false);
    assert.equal(spawnCalls[0].opts.windowsHide, true);
    assert.deepEqual(spawnCalls[0].opts.stdio, ['pipe', 'pipe', 'pipe']);

    // Hold the old child open until the replacement is ready and another host has failed.
    const old = spawnCalls[0].child;
    old.stdin.end = () => { old.ended = true; };
    const resetting = bridge.resetSessions();
    currentBin = '/missing/ssh';
    await assert.rejects(bridge.state('other'), { code: 'SSH_BIN_NOT_EXECUTABLE' });
    assert.ok(statuses.some(message => message.includes('SSH_BIN_NOT_EXECUTABLE')));
    assert.ok(statuses.every(message => !message.includes(currentBin)));
    currentBin = '/custom/ssh';
    await bridge.state('box', { conversationId: 'c' });
    old.emit('close', 0);
    await resetting;
    await assert.rejects(bridge.state('other'), { code: 'SSH_BIN_NOT_EXECUTABLE' });
    assert.equal(spawnCalls[0].child.ended, true, 'resetSessions must terminate active sessions');
    assert.deepEqual(await bridge.state('box', { conversationId: 'c' }), { conversationId: 'conv', stateRev: 1 });
    assert.equal(spawnCalls.length, 2);
    assert.equal(spawnCalls[1].command, '/custom/ssh');

    currentBin = '/missing/ssh';
    await bridge.resetSessions();
    assert.equal(spawnCalls[1].child.ended, true, 'the replacement must remain tracked for cleanup');
    await assert.rejects(() => bridge.state('box', { conversationId: 'c' }), /指定的 SSH 客户端程序不存在或不是可执行文件/);
    assert.equal(spawnCalls.length, 2);
    assert.ok(statuses.some(message => message.includes('[ssh:box]') && message.includes('指定的 SSH 客户端程序不存在或不是可执行文件')));
    await assert.rejects(() => bridge.state('box', { conversationId: 'c' }), /指定的 SSH 客户端程序不存在或不是可执行文件/);
    assert.equal(spawnCalls.length, 2, 'resolve failures must honor the short backoff until reset or force');

    currentBin = 'ssh -o ProxyCommand=calc';
    await bridge.resetSessions();
    await assert.rejects(() => bridge.state('box', { conversationId: 'c' }), /SSH 客户端路径无效/);
    assert.equal(spawnCalls.length, 2);
    assert.ok(statuses.some(message => message.includes('SSH 客户端路径无效')));

    currentBin = '/recovered/ssh';
    await bridge.resetSessions();
    assert.deepEqual(await bridge.state('box', { conversationId: 'c' }), { conversationId: 'conv', stateRev: 1 });
    assert.equal(spawnCalls.length, 3, 'resetSessions must clear failure backoff and keep the bridge open');
    assert.equal(spawnCalls[2].command, '/recovered/ssh');

    env.ANTIGRAVITY_SSH_BIN = '/env/ssh';
    currentBin = '/ignored/ssh';
    await bridge.resetSessions();
    assert.deepEqual(await bridge.state('box', { conversationId: 'c' }), { conversationId: 'conv', stateRev: 1 });
    assert.equal(spawnCalls.length, 4);
    assert.equal(spawnCalls[3].command, '/env/ssh');
  } finally {
    await bridge.close();
  }
});

function dashboardHarness(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const requests = [];
  const children = [];
  const bridge = createRemoteTelemetryBridge({
    maxStdoutBufferBytes: 1024,
    spawnProcess() {
      const child = new EventEmitter();
      children.push(child);
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.send = msg => child.stdout.emit('data', `__AGY_PT__:${JSON.stringify(msg)}\n`);
      child.stdin = { write(line) {
        if (!line.startsWith('{')) return;
        const req = JSON.parse(line);
        requests.push({ ...req, reply: result => child.send({ type: 'res', id: req.id, result }) });
      } };
      queueMicrotask(() => child.send({ type: 'ready' }));
      return child;
    }
  });
  t.after(() => bridge.close());
  return { bridge, requests, children, flush: () => new Promise(resolve => setImmediate(resolve)) };
}

test('SSH dashboard succeeds after 12s while state still times out at 8s', async t => {
  const { bridge, requests, flush } = dashboardHarness(t);
  const host = { host: 'box' };
  const dashboard = bridge.dashboard(host);
  const state = assert.rejects(bridge.state(host), /state 超时/);
  await flush();
  t.mock.timers.tick(8000);
  await state;
  t.mock.timers.tick(4000);
  requests[0].reply({ rev: 'slow' });
  assert.deepEqual(await dashboard, { rev: 'slow' });
});

test('SSH dashboard coalesces per connection and options, keeping force separate and the newest revision', async t => {
  const { bridge, requests, flush } = dashboardHarness(t);
  const host = { host: 'box' };
  const options = { includeCli: true, includeT3Acp: true };
  const normal = bridge.dashboard(host, options);
  const duplicate = bridge.dashboard(host, { includeT3Acp: true, includeCli: true, force: false });
  const force = bridge.dashboard(host, { ...options, force: true });
  const others = [bridge.dashboard(host, { includeCli: false }), bridge.dashboard({ host: 'other' }, options),
    bridge.dashboard({ ...host, configFile: process.execPath }, options), bridge.dashboard(host, { ...options, knownRev: 'v1' })];
  await flush();
  assert.equal(requests.length, 6);
  assert.equal(requests[1].params.force, true);
  requests[1].reply({ rev: 'new' });
  await force;
  requests[0].reply({ rev: 'old' });
  assert.equal(await normal, await duplicate);
  for (const req of requests.slice(2)) req.reply({ rev: 'other' });
  await Promise.all(others);
  const next = bridge.dashboard(host, options);
  await flush();
  assert.equal(requests.at(-1).params.knownRev, 'new');
  requests.at(-1).reply({ unchanged: true, rev: 'new' });
  assert.deepEqual(await next, { rev: 'new' });
});

test('SSH dashboard timeout suppresses immediate retries and discards late responses', async t => {
  const { bridge, requests, flush } = dashboardHarness(t);
  const host = { host: 'box' };
  const expired = assert.rejects(bridge.dashboard(host), /dashboard 超时/);
  await flush();
  t.mock.timers.tick(23000);
  await expired;
  await assert.rejects(bridge.dashboard(host), /dashboard 超时/);
  assert.equal(requests.length, 1);
  t.mock.timers.tick(5000);
  const retry = bridge.dashboard(host);
  await flush();
  requests[1].reply({ rev: 'fresh' });
  await retry;
  requests[0].reply({ rev: 'stale' });
  const next = bridge.dashboard(host);
  await flush();
  assert.equal(requests[2].params.knownRev, 'fresh');
  requests[2].reply({ unchanged: true, rev: 'fresh' });
  assert.deepEqual(await next, { rev: 'fresh' });
});

for (const [failure, pattern] of [['crash', /exit 42/], ['auth', /免密认证失败.*Permission denied/], ['overflow', /输出缓冲区超限/]]) {
  test(`SSH dashboard reports ${failure} to every waiting caller`, async t => {
    const { bridge, children, requests, flush } = dashboardHarness(t);
    const replies = [1, 2].map(() => assert.rejects(bridge.dashboard({ host: 'box' }), pattern));
    await flush();
    assert.equal(requests.length, 1);
    if (failure === 'auth') children[0].stderr.emit('data', 'Permission denied (publickey)');
    if (failure === 'overflow') children[0].stdout.emit('data', 'x'.repeat(1025));
    else children[0].emit('close', 42);
    await Promise.all(replies);
  });
}

test('SSH remote worker serves external.workers status, detail, send, abort, delete, and clear with remote PID reconciliation', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-ext-workers-'));
  const appDataDir = join(dir, 'app');
  const dataDir = join(appDataDir, 'plugin_data', 'agy-powertools');
  const extRoot = join(dataDir, 'external-workers');
  const liveDir = join(extRoot, 'live-status');
  const sessionsDir = join(extRoot, 'sessions');
  const fakePluginDir = join(dir, 'remote-plugin');
  mkdirSync(liveDir, { recursive: true });
  mkdirSync(sessionsDir, { recursive: true });
  mkdirSync(join(fakePluginDir, 'lib'), { recursive: true });
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({
    enabled: true,
    externalSubagents: true,
    externalPermission: 'full-access'
  }));
  writeFileSync(join(fakePluginDir, 'package.json'), JSON.stringify({ name: 'agy-powertools', version: '2.21.0-beta.8' }));
  const sendLogPath = join(dir, 'remote-send-log.json');
  writeFileSync(join(fakePluginDir, 'lib', 'external-agent.mjs'), `
    import { writeFileSync } from 'node:fs';
    export function createExternalAgentService({ dataDir }) {
      let active = [];
      return {
        getWorkerStatus() { return { active }; },
        markSessionError(result) { writeFileSync(dataDir + '/' + result.runId, JSON.stringify(result)); },
        async continueWorker(args) {
          if (args.prompt === 'trigger-fast-error') {
            return { ok: false, code: 'disabled', error: 'Remote subagents disabled' };
          }
          if (args.prompt.startsWith('late_')) {
            const record = { sessionId: args.sessionId, runId: args.prompt, pid: process.pid, status: 'running' };
            active = [record];
            args.onRunStarted(record);
            await new Promise(r => setTimeout(r, 220));
            if (args.prompt === 'late_rejection') throw new Error('Rejected');
            return { ok: false, error: 'Failed' };
          }
          active = [{ sessionId: args.sessionId, pid: process.ppid, runId: 'run_other', status: 'running' }];
          if (args.prompt === 'winner') args.onRunStarted({ sessionId: args.sessionId, runId: 'run_winner' });
          await new Promise(r => setTimeout(r, 220));
          if (args.prompt === 'winner') return { ok: true };
          if (args.prompt === 'loser') return { ok: false, code: 'session-busy', error: 'Busy' };
          if (args.prompt === 'reject') throw new Error('Delayed rejection');
          writeFileSync(${JSON.stringify(sendLogPath)}, JSON.stringify({
            dataDir,
            ...args,
            envHttpProxy: process.env.http_proxy || '',
            envHttpsProxy: process.env.https_proxy || '',
            envNoProxy: process.env.no_proxy || '',
            envPath: process.env.PATH || ''
          }));
          return { ok: true, sessionId: args.sessionId };
        }
      };
    }
  `);
  const { saveWorkerRuntimeEnv } = await import('../lib/external-worker-store.mjs');
  saveWorkerRuntimeEnv(dataDir, {
    http_proxy: 'http://127.0.0.1:9999',
    https_proxy: 'http://127.0.0.1:9999',
    no_proxy: 'localhost,127.0.0.1',
    PATH: '/opt/custom-toolchain/bin',
    OPENAI_API_KEY: 'sk-must-not-persist'
  });

  const now = Date.now();
  // Active worker hosted by a real alive PID (this test process)
  const activeRecord = {
    backend: 'codex',
    sessionId: 'codex_live0001',
    runId: 'run_live0001',
    parentConversationId: 'conv-ssh-ext',
    role: 'Codex Reviewer',
    target: 'codex::gpt-6.3-astra',
    providerName: 'OpenAI Codex',
    model: 'gpt-6.3-astra',
    cwd: '/srv/project',
    permission: 'full-access',
    status: 'running',
    phase: 'running',
    step: 2,
    startedAt: now - 5000,
    updatedAt: now - 1000,
    pid: process.pid
  };
  writeFileSync(join(liveDir, 'codex_live0001.json'), JSON.stringify({ updatedAt: now - 1000, record: activeRecord }));
  writeFileSync(join(sessionsDir, 'codex_live0001.json'), JSON.stringify({ ...activeRecord, turns: [] }));

  // Dead-host worker that must be reconciled to stale on the remote host
  const deadRecord = {
    backend: 'codex',
    sessionId: 'codex_dead0001',
    runId: 'run_dead0001',
    parentConversationId: 'conv-ssh-ext',
    role: 'Stale Worker',
    target: 'codex::gpt-6.3-astra',
    model: 'gpt-6.3-astra',
    cwd: '/srv/project',
    permission: 'read-only',
    status: 'running',
    phase: 'running',
    step: 1,
    startedAt: now - 20000,
    updatedAt: now - 15000,
    pid: 99999999
  };
  writeFileSync(join(liveDir, 'codex_dead0001.json'), JSON.stringify({ updatedAt: now - 15000, record: deadRecord }));
  writeFileSync(join(sessionsDir, 'codex_dead0001.json'), JSON.stringify({ ...deadRecord, turns: [] }));

  // Active Direct-API worker for remote live steering
  const apiLiveRecord = {
    backend: 'api',
    sessionId: 'api_live0001',
    runId: 'run_api0001',
    parentConversationId: 'conv-ssh-ext',
    role: 'API Helper',
    target: 'custom::gpt-5',
    providerName: 'Custom API',
    model: 'gpt-5',
    cwd: '/srv/project',
    permission: 'read-only',
    status: 'running',
    phase: 'running',
    step: 1,
    startedAt: now - 3000,
    updatedAt: now - 500,
    pid: process.pid
  };
  writeFileSync(join(liveDir, 'api_live0001.json'), JSON.stringify({ updatedAt: now - 500, record: apiLiveRecord }));
  writeFileSync(join(sessionsDir, 'api_live0001.json'), JSON.stringify({ ...apiLiveRecord, turns: [] }));

  // Completed worker with full timeline detail
  const doneRecord = {
    backend: 'codex',
    sessionId: 'codex_done0001',
    runId: 'run_done0001',
    parentConversationId: 'conv-ssh-ext',
    role: 'Codex Probe',
    target: 'codex::gpt-6.3-astra',
    providerName: 'OpenAI Codex',
    model: 'gpt-6.3-astra',
    serviceTier: 'priority',
    cwd: '/srv/project',
    permission: 'full-access',
    status: 'completed',
    phase: 'completed',
    step: 3,
    startedAt: now - 30000,
    updatedAt: now - 25000,
    finishedAt: now - 25000,
    durationMs: 5000,
    usage: { inputTokens: 1200, outputTokens: 300, cachedInputTokens: 400, totalTokens: 1500 },
    speedTps: 42.6,
    touchedFiles: [{ path: 'src/app.js', added: 5, removed: 2 }],
    turns: [{
      index: 0,
      status: 'completed',
      prompt: 'Audit src/app.js',
      answer: 'Looks clean.',
      steps: [{ type: 'thinking', text: 'Checking exports' }]
    }]
  };
  writeFileSync(join(liveDir, 'codex_done0001.json'), JSON.stringify({ updatedAt: now - 25000, record: doneRecord }));
  writeFileSync(join(sessionsDir, 'codex_done0001.json'), JSON.stringify(doneRecord));

  const harnessScript = `
    process.stdin.setEncoding("utf8");
    let buf = "";
    const onBoot = chunk => {
      buf += chunk;
      const idx = buf.indexOf("\\n");
      if (idx < 0) return;
      process.stdin.removeListener("data", onBoot);
      process.stdin.pause();
      const line = buf.slice(0, idx);
      const m = line.match(/exec "\\$NODE" --no-warnings -e '([^']+)'/);
      if (!m) { console.error("bad bootstrap:", line); process.exit(2); }
      new Function("require", m[1])(require);
    };
    process.stdin.on("data", onBoot);
    process.stdin.resume();
  `;
  const bridge = createRemoteTelemetryBridge({
    userDataDir: dir,
    connectTimeoutMs: 5000,
    requestTimeoutMs: 5000,
    backoffMs: 60000,
    spawnProcess: (_command, _args, opts) => {
      const cleanEnv = { ...opts.env };
      for (const k of ['http_proxy', 'https_proxy', 'all_proxy', 'no_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY']) {
        delete cleanEnv[k];
      }
      return spawn(process.execPath, ['--no-warnings', '-e', harnessScript], {
        env: { ...cleanEnv, ANTIGRAVITY_APP_DATA_DIR: appDataDir, AGY_POWERTOOLS_DATA_DIR: dataDir, AGY_POWERTOOLS_PLUGIN_DIR: fakePluginDir },
        stdio: ['pipe', 'pipe', 'pipe']
      });
    }
  });

  try {
    const status = await bridge.externalWorkersStatus('toolbox', {
      conversationId: 'conv-ssh-ext',
      includeUnscoped: true
    });
    assert.equal(status.ok, true);
    assert.equal(status.configuredPermission, 'full-access');
    assert.deepEqual(status.active.map(w => w.sessionId).sort(), ['api_live0001', 'codex_live0001']);
    assert.equal(status.recent.some(w => w.sessionId === 'codex_done0001' && w.status === 'completed'), true);
    assert.equal(status.recent.some(w => w.sessionId === 'codex_dead0001' && w.status === 'stale'), true);

    const steerRes = await bridge.externalWorkersSteer('toolbox', {
      sessionId: 'api_live0001',
      message: 'focus on security boundary'
    });
    assert.equal(steerRes.ok, true);
    assert.equal(steerRes.queued, true);
    assert.equal(steerRes.sessionId, 'api_live0001');
    assert.equal(steerRes.pendingSteeringCount, 1);

    const steerCodex = await bridge.externalWorkersSteer('toolbox', {
      sessionId: 'codex_live0001',
      message: 'codex steer rejected'
    });
    assert.equal(steerCodex.ok, false);
    assert.equal(steerCodex.code, 'steer-direct-api-only');

    const fastErr = await bridge.externalWorkersSend('toolbox', {
      sessionId: 'codex_done0001',
      prompt: 'trigger-fast-error'
    });
    assert.equal(fastErr.ok, false);
    assert.equal(fastErr.code, 'disabled');

    const [winner, loser, rejected] = await Promise.all(['winner', 'loser', 'reject'].map(prompt =>
      bridge.externalWorkersSend('toolbox', { sessionId: 'codex_done0001', prompt })));
    assert.equal(winner.runId, 'run_winner');
    assert.equal(winner.started, true);
    assert.equal(loser.ok, false);
    assert.equal(loser.code, 'session-busy');
    assert.equal(rejected.ok, false);
    assert.equal(rejected.error, 'Delayed rejection');

    for (const [runId, error] of [['late_failure', 'Failed'], ['late_rejection', 'Rejected']]) {
      const sessionId = 'codex_done0001';
      const started = await bridge.externalWorkersSend('toolbox', { sessionId, prompt: runId });
      assert.equal(started.runId, runId);
      const marker = join(dataDir, runId);
      const deadline = Date.now() + 3000;
      while (!existsSync(marker) && Date.now() < deadline) await new Promise(r => setTimeout(r, 25));
      assert.deepEqual(JSON.parse(readFileSync(marker)), { sessionId, runId, error });
    }

    const sendRes = await bridge.externalWorkersSend('toolbox', {
      sessionId: 'codex_done0001',
      prompt: 'continue audit',
      permission: 'full-access'
    });
    assert.equal(sendRes.ok, true);
    assert.equal(sendRes.started, true);
    assert.equal(sendRes.sessionId, 'codex_done0001');
    const waitSendEnd = Date.now() + 3000;
    while (!existsSync(sendLogPath) && Date.now() < waitSendEnd) {
      await new Promise(r => setTimeout(r, 25));
    }
    assert.equal(existsSync(sendLogPath), true);
    const loggedSend = JSON.parse(readFileSync(sendLogPath, 'utf8'));
    assert.equal(loggedSend.sessionId, 'codex_done0001');
    assert.equal(loggedSend.prompt, 'continue audit');
    assert.equal(loggedSend.permission, 'full-access');
    assert.equal(loggedSend.dataDir, dataDir);
    assert.equal(loggedSend.envHttpProxy, 'http://127.0.0.1:9999');
    assert.equal(loggedSend.envHttpsProxy, 'http://127.0.0.1:9999');
    assert.equal(loggedSend.envNoProxy, 'localhost,127.0.0.1');
    assert.equal(loggedSend.envPath.includes('/opt/custom-toolchain/bin'), true);

    const detail = await bridge.externalWorkersDetail('toolbox', { sessionId: 'codex_done0001' });
    assert.equal(detail.ok, true);
    assert.equal(detail.session.sessionId, 'codex_done0001');
    assert.equal(detail.session.backend, 'codex');
    assert.equal(detail.session.serviceTier, 'priority');
    assert.equal(detail.session.speedTps, 42.6);
    assert.equal(detail.session.totalAdded, 5);
    assert.equal(detail.session.totalRemoved, 2);
    assert.equal(detail.session.turns.length, 1);

    const abortRes = await bridge.externalWorkersAbort('toolbox', { sessionId: 'codex_live0001' });
    assert.equal(abortRes.ok, true);
    assert.equal(abortRes.signaled, true);
    assert.equal(existsSync(join(extRoot, 'abort', 'codex_live0001.abort')), true);

    const activeDel = await bridge.externalWorkersDelete('toolbox', { sessionId: 'codex_live0001' });
    assert.equal(activeDel.ok, false);
    assert.equal(activeDel.code, 'session-active');

    const doneDel = await bridge.externalWorkersDelete('toolbox', { sessionId: 'codex_done0001' });
    assert.equal(doneDel.ok, true);
    assert.equal(doneDel.deleted, true);
    assert.equal(existsSync(join(sessionsDir, 'codex_done0001.json')), false);

    const clearRes = await bridge.externalWorkersClear('toolbox', { conversationId: 'conv-ssh-ext' });
    assert.equal(clearRes.ok, true);
    assert.equal(clearRes.clearedCount, 1);
    assert.deepEqual(clearRes.active.map(w => w.sessionId).sort(), ['api_live0001', 'codex_live0001']);
  } finally {
    await bridge.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('startNativeIntegration routes SSH external.workers RPCs including send to remoteTelemetry without local fallback', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-native-ssh-ext-'));
  const portFile = join(dir, 'port');
  writeFileSync(portFile, '12345\n');

  const originalFetch = globalThis.fetch;
  const targets = [
    { id: 'local-1', type: 'page', title: 'Local - Antigravity', url: 'https://127.0.0.1:5001/c/c-local', webSocketDebuggerUrl: 'ws://127.0.0.1:12345/devtools/page/local' },
    { id: 'ssh-1', type: 'page', title: 'Proj - Antigravity (SSH: homelab)', url: 'https://127.0.0.1:5002/c/c-remote', webSocketDebuggerUrl: 'ws://127.0.0.1:12345/devtools/page/ssh' },
    { id: 'ssh-pending', type: 'page', title: 'Antigravity', url: 'https://127.0.0.1:5003/c/c-pending', webSocketDebuggerUrl: 'ws://127.0.0.1:12345/devtools/page/ssh-pending' }
  ];
  globalThis.fetch = async () => ({ json: async () => targets });

  const localCalls = [];
  const remoteCalls = [];
  const clientsByEndpoint = new Map();

  let stop;
  try {
    stop = startNativeIntegration({
      portFile,
      dataDir: join(dir, 'plugin-data'),
      home: dir,
      onStatus: () => {},
      externalAgent: {
        getWorkerStatus(opts) {
          localCalls.push({ method: 'status', opts });
          return { ok: true, updatedAt: 1, active: [{ sessionId: 'codex_local01', status: 'running' }], recent: [], totalActiveCount: 1, totalRecentCount: 0 };
        },
        getSessionDetail(opts) {
          localCalls.push({ method: 'detail', opts });
          return { ok: true, session: { sessionId: opts.sessionId, backend: 'codex', cwd: 'C:\\local' } };
        },
        continueWorker(opts) {
          localCalls.push({ method: 'continue', opts });
          return { ok: true };
        },
        abortWorker(opts) {
          localCalls.push({ method: 'abort', opts });
          return { ok: true, signaled: true };
        },
        clearRecentWorkers(opts) {
          localCalls.push({ method: 'clear', opts });
          return { ok: true, clearedCount: 1, deletedFiles: 1, active: [], recent: [] };
        },
        deleteSession(opts) {
          localCalls.push({ method: 'delete', opts });
          return { ok: true, deleted: true };
        },
        steerWorker(opts) {
          localCalls.push({ method: 'steer', opts });
          return { ok: true, queued: true };
        }
      },
      remoteTelemetry: {
        async externalWorkersStatus(host, params) {
          remoteCalls.push({ method: 'status', host, params });
          return { ok: true, updatedAt: 2, active: [{ sessionId: 'codex_remote01', status: 'running' }], recent: [], totalActiveCount: 1, totalRecentCount: 0 };
        },
        async externalWorkersDetail(host, params) {
          remoteCalls.push({ method: 'detail', host, params });
          return { ok: true, session: { sessionId: params.sessionId, backend: 'codex', cwd: '/srv/remote' } };
        },
        async externalWorkersSend(host, params) {
          remoteCalls.push({ method: 'send', host, params });
          return { ok: true, started: true, sessionId: params.sessionId };
        },
        async externalWorkersAbort(host, params) {
          remoteCalls.push({ method: 'abort', host, params });
          return { ok: true, sessionId: params.sessionId, signaled: true };
        },
        async externalWorkersClear(host, params) {
          remoteCalls.push({ method: 'clear', host, params });
          return { ok: true, clearedCount: 2, deletedFiles: 2, active: [], recent: [] };
        },
        async externalWorkersDelete(host, params) {
          remoteCalls.push({ method: 'delete', host, params });
          return { ok: true, sessionId: params.sessionId, deleted: true };
        },
        async externalWorkersSteer(host, params) {
          remoteCalls.push({ method: 'steer', host, params });
          return { ok: true, sessionId: params.sessionId, queued: true, messageId: 'msg_r1', resolvedQuestionId: params.replyTo || '', pendingSteeringCount: 1, message: params.message };
        },
        async close() {}
      },
      discover: async () => ['sampleNativeName'],
      connect: async endpoint => {
        const isSsh = endpoint.endsWith('/ssh');
        const isSshPending = endpoint.endsWith('/ssh-pending');
        const listeners = new Set();
        const replies = [];
        const client = {
          endpoint,
          listeners,
          replies,
          onEvent(fn) { listeners.add(fn); },
          emit(event) { return Promise.all([...listeners].map(fn => fn(event))); },
          socket: { addEventListener() {}, close() {} },
          async send(method, params = {}) {
            if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'main-frame' } } };
            if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'script-1' };
            if (method === 'Runtime.evaluate') {
              const expr = String(params.expression || '');
              if (expr.includes('navigator.userAgent')) {
                return {
                  result: {
                    value: {
                      ua: 'Mozilla/5.0 Antigravity/2.40.0',
                      isHub: true,
                      sshKind: (isSsh || isSshPending) ? 'ssh' : '',
                      sshHost: isSsh ? 'homelab' : '',
                      title: isSsh ? 'Proj - Antigravity (SSH: homelab)' : 'Local - Antigravity'
                    }
                  }
                };
              }
              if (expr.includes('globalThis.__agyPowertoolsReceive')) {
                const match = expr.match(/globalThis\.__agyPowertoolsReceive\?\.\((\d+),([\s\S]+)\)$/);
                if (match) replies.push({ id: Number(match[1]), payload: JSON.parse(match[2]) });
                return { result: { value: true } };
              }
              return { result: { value: false } };
            }
            return {};
          },
          close() {}
        };
        clientsByEndpoint.set(endpoint, client);
        return client;
      }
    });

    await stop.ready;
    assert.equal(clientsByEndpoint.size, 3);

    const localClient = clientsByEndpoint.get('ws://127.0.0.1:12345/devtools/page/local');
    const sshClient = clientsByEndpoint.get('ws://127.0.0.1:12345/devtools/page/ssh');
    const pendingClient = clientsByEndpoint.get('ws://127.0.0.1:12345/devtools/page/ssh-pending');
    for (const [c, orig] of [
      [localClient, 'https://127.0.0.1:5001'],
      [sshClient, 'https://127.0.0.1:5002'],
      [pendingClient, 'https://127.0.0.1:5003']
    ]) {
      await c.emit({ method: 'Runtime.executionContextCreated', params: { context: { id: 10, origin: orig, auxData: { isDefault: true, frameId: 'main-frame' } } } });
    }

    const sendRpc = async (client, id, method, extra = {}) => {
      await client.emit({
        method: 'Runtime.bindingCalled',
        params: {
          name: '__agyPowertoolsHost',
          executionContextId: 10,
          payload: JSON.stringify({ id, method, ...extra })
        }
      });
      const waitEnd = Date.now() + 2000;
      while (!client.replies.some(r => r.id === id) && Date.now() < waitEnd) {
        await new Promise(r => setTimeout(r, 10));
      }
      return client.replies.find(r => r.id === id)?.payload;
    };

    // SSH window routes status/detail/abort/clear/delete to remoteTelemetry
    const sshStatus = await sendRpc(sshClient, 1, 'external.workers.status', { conversationId: 'c-remote', includeUnscoped: true });
    assert.equal(sshStatus.ok, true);
    assert.equal(sshStatus.active[0].sessionId, 'codex_remote01');

    const sshDetail = await sendRpc(sshClient, 2, 'external.workers.detail', { sessionId: 'codex_remote01' });
    assert.equal(sshDetail.ok, true);
    assert.equal(sshDetail.session.cwd, '/srv/remote');

    const sshAbort = await sendRpc(sshClient, 3, 'external.workers.abort', { sessionId: 'codex_remote01' });
    assert.equal(sshAbort.ok, true);
    assert.equal(sshAbort.signaled, true);

    const sshClear = await sendRpc(sshClient, 4, 'external.workers.clear', { conversationId: 'c-remote' });
    assert.equal(sshClear.ok, true);
    assert.equal(sshClear.clearedCount, 2);

    const sshDelete = await sendRpc(sshClient, 5, 'external.workers.delete', { sessionId: 'codex_remote01' });
    assert.equal(sshDelete.ok, true);
    assert.equal(sshDelete.deleted, true);

    // SSH window routes send and steer to remoteTelemetry instead of local externalAgent
    const sshSend = await sendRpc(sshClient, 6, 'external.workers.send', { sessionId: 'codex_remote01', prompt: 'follow up', permission: 'full-access' });
    assert.equal(sshSend.ok, true);
    assert.equal(sshSend.started, true);
    assert.equal(sshSend.sessionId, 'codex_remote01');

    const sshSteer = await sendRpc(sshClient, 7, 'external.workers.steer', { sessionId: 'api_remote01', message: 'check edge cases', replyTo: 'q_1' });
    assert.equal(sshSteer.ok, true);
    assert.equal(sshSteer.queued, true);
    assert.equal(sshSteer.resolvedQuestionId, 'q_1');

    // Pending SSH host returns ssh-host-pending consistently for status, clear, and steer
    const pendingStatus = await sendRpc(pendingClient, 11, 'external.workers.status', { conversationId: 'c-pending' });
    assert.equal(pendingStatus.ok, false);
    assert.equal(pendingStatus.code, 'ssh-host-pending');
    const pendingClear = await sendRpc(pendingClient, 12, 'external.workers.clear', { conversationId: 'c-pending' });
    assert.equal(pendingClear.ok, false);
    assert.equal(pendingClear.code, 'ssh-host-pending');
    const pendingSteer = await sendRpc(pendingClient, 13, 'external.workers.steer', { sessionId: 'api_remote01', message: 'wait' });
    assert.equal(pendingSteer.ok, false);
    assert.equal(pendingSteer.code, 'ssh-host-pending');

    // None of the SSH calls touched local externalAgent
    assert.equal(localCalls.length, 0);
    assert.deepEqual(remoteCalls.map(c => c.method), ['status', 'detail', 'abort', 'clear', 'delete', 'send', 'steer']);
    assert.deepEqual(remoteCalls[5].params, { sessionId: 'codex_remote01', prompt: 'follow up', permission: 'full-access' });
    assert.deepEqual(remoteCalls[6].params, { sessionId: 'api_remote01', message: 'check edge cases', replyTo: 'q_1' });
    assert.equal(remoteCalls.every(c => c.host === 'homelab'), true);

    // Local window still uses local externalAgent
    const localStatus = await sendRpc(localClient, 8, 'external.workers.status', { conversationId: 'c-local' });
    assert.equal(localStatus.ok, true);
    assert.equal(localStatus.active[0].sessionId, 'codex_local01');
    assert.equal(localCalls.length, 1);
    assert.equal(localCalls[0].method, 'status');
  } finally {
    globalThis.fetch = originalFetch;
    await stop?.();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('SSH deployment refuses conflicting entries before writing any remote files', async t => {
  const { buildRemoteExternalBundle, applyRemoteExternalBundle, remoteExternalPaths, shellQuotePosix } = await import('../lib/ssh-external-setup.mjs');
  const { bundleBase64 } = buildRemoteExternalBundle(join(import.meta.dirname, '..'));
  const home = mkdtempSync(join(tmpdir(), 'agy-conflict-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const paths = remoteExternalPaths({ home });
  mkdirSync(join(home, '.gemini', 'config'), { recursive: true });
  const managed = { type: 'command', command: 'node ' + shellQuotePosix(join(paths.standaloneRuntimeDir, 'scripts', 'external-worker-hook.mjs')) };
  const custom = { type: 'command', command: 'custom' };
  for (const [mcpServers, rules, code] of [
    [null, null, 'mcp-config-invalid'],
    [[], null, 'mcp-config-invalid'],
    ['broken', null, 'mcp-config-invalid'],
    [{ 'agy-powertools_external': { command: 'custom' } }, null, 'mcp-entry-conflict'],
    [{}, [{ hooks: [custom] }], 'hook-entry-conflict'],
    [{}, [{ hooks: [managed, custom] }], 'hook-entry-conflict'],
    [{}, [{ hooks: [managed] }, { hooks: [custom] }], 'hook-entry-conflict']
  ]) {
    const mcp = JSON.stringify({ mcpServers });
    const hooks = JSON.stringify(rules ? { 'agy-powertools/external-wakeup': { PreToolUse: rules } } : {});
    writeFileSync(paths.mcpConfigPath, mcp);
    writeFileSync(paths.hooksConfigPath, hooks);
    const res = applyRemoteExternalBundle({ home, bundleBase64 });
    assert.equal(res.ok, false);
    assert.equal(res.code, code);
    assert.match(res.error, /conflict/i);
    assert.equal(readFileSync(paths.mcpConfigPath, 'utf8'), mcp);
    assert.equal(readFileSync(paths.hooksConfigPath, 'utf8'), hooks);
    for (const path of [paths.standaloneRuntimeDir, paths.skillDir, paths.wakeupPluginDir, paths.dataDir]) assert.equal(existsSync(path), false);
  }
});

test('SSH remote external setup bundles, merges non-destructively, updates remote settings, and uninstalls cleanly', async () => {
  const {
    buildRemoteExternalBundle,
    applyRemoteExternalBundle,
    inspectRemoteExternalSetup,
    updateRemoteExternalSettings,
    removeRemoteExternalSetup,
    shellQuotePosix
  } = await import('../lib/ssh-external-setup.mjs');

  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-ext-setup-'));
  const remoteHome = join(dir, 'remote-home');
  const remoteDataDir = join(remoteHome, '.gemini', 'antigravity', 'plugin_data', 'agy-powertools');
  const configDir = join(remoteHome, '.gemini', 'config');
  mkdirSync(configDir, { recursive: true });
  writeFileSync(join(configDir, 'mcp_config.json'), JSON.stringify({
    mcpServers: { existing_server: { command: 'python3', args: ['srv.py'] } }
  }));
  writeFileSync(join(configDir, 'hooks.json'), JSON.stringify({
    'custom/keep-hook': { enabled: true, PreToolUse: [] }
  }));

  try {
    const { fileURLToPath } = await import('node:url');
    const repoRoot = fileURLToPath(new URL('..', import.meta.url));
    const built = buildRemoteExternalBundle(repoRoot);
    assert.ok(built.version);
    assert.ok(built.fileCount > 10);

    const before = inspectRemoteExternalSetup({ home: remoteHome, dataDir: remoteDataDir });
    assert.equal(before.installed, false);

    const installed = applyRemoteExternalBundle({
      home: remoteHome,
      dataDir: remoteDataDir,
      bundleBase64: built.bundleBase64,
      nodePath: '/opt/node/bin/node',
      initialSettings: { externalPermission: 'full-access', externalAllowModelOverride: true, externalWorkerTarget: 'codex::gpt-6.3-astra' }
    });
    assert.equal(installed.ok, true);
    assert.equal(installed.reconnectRequired, true);
    assert.equal(installed.setup.installed, true);
    assert.equal(installed.setup.installMode, 'standalone');
    assert.equal(installed.setup.mcpConfigured, true);
    assert.equal(installed.setup.hookConfigured, true);
    assert.equal(installed.setup.skillConfigured, true);
    assert.equal(installed.setup.wakeupSidecarConfigured, true);
    assert.equal(installed.setup.wakeupSidecarMissing, false);
    assert.equal(installed.setup.runtimeVersion, built.version);
    assert.equal(installed.setup.settings.externalPermission, 'read-only');
    assert.equal(installed.setup.settings.externalAllowModelOverride, false);
    assert.equal(installed.setup.settings.externalNativeWakeup, true);
    assert.equal(installed.setup.dataDirConfigured, true);
    assert.equal(installed.setup.paths.dataDir, remoteDataDir);
    const wakeupPluginDir = join(configDir, 'plugins', 'agy-powertools-wakeup');
    const wakeupPlugin = JSON.parse(readFileSync(join(wakeupPluginDir, 'plugin.json'), 'utf8'));
    assert.equal(wakeupPlugin.name, 'agy-powertools-wakeup');
    const wakeupSidecar = JSON.parse(readFileSync(join(wakeupPluginDir, 'sidecars', 'wakeup', 'sidecar.json'), 'utf8'));
    assert.equal(wakeupSidecar.command, '/opt/node/bin/node');
    assert.deepEqual(wakeupSidecar.args, [join(remoteHome, '.local', 'share', 'agy-powertools-mcp', 'scripts', 'external-wakeup-sidecar.mjs')]);
    assert.equal(wakeupSidecar.env.AGY_POWERTOOLS_DATA_DIR, remoteDataDir);
    assert.equal(wakeupSidecar.env.NODE_USE_ENV_PROXY, '0');
    assert.equal(existsSync(join(wakeupPluginDir, '.agy-powertools-managed.json')), true);

    // Existing unrelated MCP servers and hooks were preserved
    const mergedMcp = JSON.parse(readFileSync(join(configDir, 'mcp_config.json'), 'utf8'));
    assert.ok(mergedMcp.mcpServers.existing_server);
    assert.equal(mergedMcp.mcpServers['agy-powertools_external'].command, '/opt/node/bin/node');
    assert.equal(mergedMcp.mcpServers['agy-powertools_external'].env.AGY_POWERTOOLS_DATA_DIR, remoteDataDir);
    const mergedHooks = JSON.parse(readFileSync(join(configDir, 'hooks.json'), 'utf8'));
    assert.ok(mergedHooks['custom/keep-hook']);
    assert.ok(mergedHooks['agy-powertools/external-wakeup']);
    assert.ok(mergedHooks['agy-powertools/external-wakeup'].PreToolUse[0].hooks[0].command.startsWith(`AGY_POWERTOOLS_DATA_DIR=${shellQuotePosix(remoteDataDir)} `));

    // Remote settings update validates and persists cleanly
    const updated = updateRemoteExternalSettings({
      home: remoteHome,
      dataDir: remoteDataDir,
      patch: { externalPermission: 'workspace-write', externalAllowModelOverride: true, externalCodexEffort: 'high', externalNativeWakeup: false }
    });
    assert.equal(updated.ok, true);
    assert.equal(updated.settings.externalPermission, 'workspace-write');
    assert.equal(updated.settings.externalAllowModelOverride, true);
    assert.equal(updated.settings.externalCodexEffort, 'high');
    assert.equal(updated.settings.externalNativeWakeup, false);

    mergedMcp.mcpServers['agy-powertools_external'].env.CUSTOM = 'keep';
    mergedHooks['agy-powertools/external-wakeup'].description = 'keep';
    writeFileSync(join(configDir, 'mcp_config.json'), JSON.stringify(mergedMcp));
    writeFileSync(join(configDir, 'hooks.json'), JSON.stringify(mergedHooks));
    const redeploy = applyRemoteExternalBundle({ home: remoteHome, dataDir: remoteDataDir, bundleBase64: built.bundleBase64 });
    assert.equal(redeploy.ok, true);
    assert.equal(redeploy.setup.settings.externalPermission, 'workspace-write');
    assert.equal(redeploy.setup.settings.externalAllowModelOverride, true);
    assert.equal(JSON.parse(readFileSync(join(configDir, 'mcp_config.json'))).mcpServers['agy-powertools_external'].env.CUSTOM, 'keep');
    assert.equal(JSON.parse(readFileSync(join(configDir, 'hooks.json')))['agy-powertools/external-wakeup'].description, 'keep');

    const badPerm = updateRemoteExternalSettings({
      home: remoteHome,
      dataDir: remoteDataDir,
      patch: { externalPermission: 'invalid-perm' }
    });
    assert.equal(badPerm.ok, false);
    assert.equal(badPerm.code, 'invalid-permission');

    // Uninstall removes only Powertools entries and preserves user's other configs
    const removed = removeRemoteExternalSetup({ home: remoteHome, dataDir: remoteDataDir });
    assert.equal(removed.ok, true);
    assert.equal(removed.setup.installed, false);
    const afterMcp = JSON.parse(readFileSync(join(configDir, 'mcp_config.json'), 'utf8'));
    assert.ok(afterMcp.mcpServers.existing_server);
    assert.equal(afterMcp.mcpServers['agy-powertools_external'], undefined);
    const afterHooks = JSON.parse(readFileSync(join(configDir, 'hooks.json'), 'utf8'));
    assert.ok(afterHooks['custom/keep-hook']);
    assert.equal(afterHooks['agy-powertools/external-wakeup'], undefined);
    assert.equal(removed.removed.wakeupSidecar, true);
    assert.equal(existsSync(wakeupPluginDir), false);

    // Malformed user mcp_config.json is never clobbered
    writeFileSync(join(configDir, 'mcp_config.json'), '{ bad json');
    const refused = applyRemoteExternalBundle({
      home: remoteHome,
      dataDir: remoteDataDir,
      bundleBase64: built.bundleBase64
    });
    assert.equal(refused.ok, false);
    assert.equal(refused.code, 'mcp-config-invalid');
    assert.equal(readFileSync(join(configDir, 'mcp_config.json'), 'utf8'), '{ bad json');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('standalone remote setup uses GC-proof data storage and migrates legacy plugin data while plugin mode stays in plugin_data', async () => {
  const {
    buildRemoteExternalBundle,
    applyRemoteExternalBundle,
    inspectRemoteExternalSetup,
    remoteExternalPaths,
    resolveRemoteExternalDataDir,
    resolveRemoteExternalInstallDataDir,
    shellQuotePosix
  } = await import('../lib/ssh-external-setup.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-data-migration-'));
  const legacyDataDir = join(dir, '.gemini', 'antigravity', 'plugin_data', 'agy-powertools');
  const paths = remoteExternalPaths({ home: dir });
  try {
    assert.equal(paths.dataDir, join(dir, '.local', 'share', 'agy-powertools-data'));
    assert.equal(paths.legacyPluginDataDir, legacyDataDir);
    assert.equal(resolveRemoteExternalDataDir({ home: dir, env: { AGY_POWERTOOLS_DATA_DIR: paths.dataDir, PLUGIN_DATA: join(dir, 'plugin_data', 'agy-powertools-wakeup') } }), paths.dataDir);
    assert.equal(resolveRemoteExternalInstallDataDir({ home: dir, env: { AGY_POWERTOOLS_DATA_DIR: paths.dataDir, PLUGIN_DATA: join(dir, 'plugin_data', 'agy-powertools-wakeup') } }), paths.dataDir);
    const pluginDataOverride = join(dir, 'custom-plugin-data-override');
    assert.equal(resolveRemoteExternalInstallDataDir({ home: dir, env: { PLUGIN_DATA: pluginDataOverride } }), pluginDataOverride);
    mkdirSync(join(legacyDataDir, 'external-workers', 'sessions'), { recursive: true });
    writeFileSync(join(legacyDataDir, 'settings.json'), JSON.stringify({ externalWorkerTarget: 'codex::gpt-6.3', externalPermission: 'workspace-write', externalCodexEffort: 'high', externalAllowModelOverride: true }));
    const legacyProviders = JSON.stringify({ providers: [{ id: 'legacy-provider', name: 'Legacy provider', protocol: 'openai-compatible', baseUrl: 'https://example.test/v1', apiKey: 'legacy-secret', models: ['model-a'] }] });
    writeFileSync(join(legacyDataDir, 'ai-providers.json'), legacyProviders);
    writeFileSync(join(legacyDataDir, 'external-workers', 'sessions', 'worker.json'), '{"sessionId":"ext_old"}');
    const { fileURLToPath } = await import('node:url');
    const bundle = buildRemoteExternalBundle(fileURLToPath(new URL('..', import.meta.url)));
    const deployed = applyRemoteExternalBundle({ home: dir, bundleBase64: bundle.bundleBase64 });
    assert.equal(deployed.ok, true);
    assert.equal(deployed.setup.paths.dataDir, paths.standaloneDataDir);
    assert.equal(deployed.setup.dataDirConfigured, true);
    const migrated = JSON.parse(readFileSync(join(paths.dataDir, 'settings.json'), 'utf8'));
    assert.equal(migrated.externalWorkerTarget, 'codex::gpt-6.3');
    assert.equal(migrated.externalPermission, 'workspace-write');
    assert.equal(migrated.externalCodexEffort, 'high');
    assert.equal(migrated.externalAllowModelOverride, true);
    assert.equal(readFileSync(join(paths.dataDir, 'external-workers', 'sessions', 'worker.json'), 'utf8'), '{"sessionId":"ext_old"}');
    assert.equal(readFileSync(join(paths.dataDir, 'ai-providers.json'), 'utf8'), legacyProviders);
    if (process.platform !== 'win32') assert.equal(statSync(join(paths.dataDir, 'ai-providers.json')).mode & 0o777, 0o600);
    writeFileSync(join(legacyDataDir, 'ai-providers.json'), '{"providers":[]}');
    const redeployed = applyRemoteExternalBundle({ home: dir, bundleBase64: bundle.bundleBase64 });
    assert.equal(redeployed.ok, true);
    assert.equal(readFileSync(join(paths.dataDir, 'ai-providers.json'), 'utf8'), legacyProviders, 'migration must not overwrite an existing providers file');
    const mcp = JSON.parse(readFileSync(paths.mcpConfigPath, 'utf8'));
    assert.equal(mcp.mcpServers['agy-powertools_external'].env.AGY_POWERTOOLS_DATA_DIR, paths.standaloneDataDir);
    const hooks = JSON.parse(readFileSync(paths.hooksConfigPath, 'utf8'));
    assert.ok(hooks['agy-powertools/external-wakeup'].PreToolUse[0].hooks[0].command.includes(`AGY_POWERTOOLS_DATA_DIR=${shellQuotePosix(paths.standaloneDataDir)}`));
    const sidecar = JSON.parse(readFileSync(paths.wakeupSidecarConfigPath, 'utf8'));
    assert.equal(sidecar.env.AGY_POWERTOOLS_DATA_DIR, paths.standaloneDataDir);

    delete mcp.mcpServers['agy-powertools_external'].env.AGY_POWERTOOLS_DATA_DIR;
    writeFileSync(paths.mcpConfigPath, JSON.stringify(mcp));
    const legacyHooks = JSON.parse(readFileSync(paths.hooksConfigPath, 'utf8'));
    const hook = legacyHooks['agy-powertools/external-wakeup'].PreToolUse[0].hooks[0];
    hook.command = hook.command.replace(`AGY_POWERTOOLS_DATA_DIR=${shellQuotePosix(paths.standaloneDataDir)} `, '');
    writeFileSync(paths.hooksConfigPath, JSON.stringify(legacyHooks));
    sidecar.env.AGY_POWERTOOLS_DATA_DIR = join(dir, '.gemini', 'antigravity', 'plugin_data', 'agy-powertools-wakeup');
    writeFileSync(paths.wakeupSidecarConfigPath, JSON.stringify(sidecar));
    const legacySetup = inspectRemoteExternalSetup({ home: dir });
    assert.equal(legacySetup.installed, true);
    assert.equal(legacySetup.dataDirConfigured, false);
    assert.equal(legacySetup.hookConfigured, false);

    const pluginDir = paths.pluginDir;
    writeFileSync(paths.mcpConfigPath, JSON.stringify({ mcpServers: {} }));
    mkdirSync(join(pluginDir, 'lib'), { recursive: true });
    writeFileSync(join(pluginDir, 'package.json'), JSON.stringify({ name: 'agy-powertools', version: '2.21.0' }));
    writeFileSync(join(pluginDir, 'lib', 'external-agent.mjs'), 'export {};');
    writeFileSync(join(pluginDir, 'mcp_config.json'), JSON.stringify({ mcpServers: {} }));
    const pluginDataDir = resolveRemoteExternalDataDir({ home: dir, appDataDir: join(dir, '.gemini', 'antigravity'), env: {} });
    assert.equal(pluginDataDir, legacyDataDir);
    const pluginInspection = inspectRemoteExternalSetup({ home: dir });
    assert.equal(pluginInspection.installMode, 'plugin');
    assert.equal(pluginInspection.dataDirConfigured, true);
    assert.equal(pluginInspection.paths.dataDir, legacyDataDir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('legacy AI provider migration rejects source and destination symlinks', async t => {
  const { applyRemoteExternalBundle, buildRemoteExternalBundle, remoteExternalPaths } = await import('../lib/ssh-external-setup.mjs');
  const { fileURLToPath } = await import('node:url');
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-provider-symlink-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bundle = buildRemoteExternalBundle(fileURLToPath(new URL('..', import.meta.url)));
  const sourceHome = join(dir, 'source-home');
  const sourcePaths = remoteExternalPaths({ home: sourceHome });
  const sourceTarget = join(dir, 'source-provider-secret.json');
  mkdirSync(sourcePaths.legacyPluginDataDir, { recursive: true });
  writeFileSync(sourceTarget, '{"providers":[{"id":"source-secret"}]}');
  try {
    symlinkSync(sourceTarget, join(sourcePaths.legacyPluginDataDir, 'ai-providers.json'));
  } catch (error) {
    if (process.platform === 'win32' && ['EPERM', 'EACCES', 'ENOTSUP'].includes(error?.code)) {
      return t.skip('file symlink creation requires Windows Developer Mode or elevated privileges');
    }
    throw error;
  }
  const sourceResult = applyRemoteExternalBundle({ home: sourceHome, bundleBase64: bundle.bundleBase64 });
  assert.equal(sourceResult.ok, true);
  assert.equal(existsSync(join(sourcePaths.standaloneDataDir, 'ai-providers.json')), false, 'source symlinks must not be followed');

  const destinationHome = join(dir, 'destination-home');
  const destinationPaths = remoteExternalPaths({ home: destinationHome });
  mkdirSync(destinationPaths.legacyPluginDataDir, { recursive: true });
  writeFileSync(join(destinationPaths.legacyPluginDataDir, 'ai-providers.json'), '{"providers":[{"id":"legacy"}]}');
  mkdirSync(destinationPaths.standaloneDataDir, { recursive: true });
  const destinationTarget = join(dir, 'destination-provider-secret.json');
  writeFileSync(destinationTarget, '{"providers":[{"id":"destination-secret"}]}');
  symlinkSync(destinationTarget, join(destinationPaths.standaloneDataDir, 'ai-providers.json'));
  const destinationResult = applyRemoteExternalBundle({ home: destinationHome, bundleBase64: bundle.bundleBase64 });
  assert.equal(destinationResult.ok, true);
  assert.equal(readFileSync(destinationTarget, 'utf8'), '{"providers":[{"id":"destination-secret"}]}', 'destination symlinks must not be overwritten');
});

test('first remoteInstall migrates legacy data into the standalone directory used by every later SSH worker RPC', async () => {
  const { buildRemoteExternalBundle, remoteExternalPaths } = await import('../lib/ssh-external-setup.mjs');
  const { fileURLToPath } = await import('node:url');
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-first-remote-install-'));
  const remoteHome = join(dir, 'remote-home');
  const appDataDir = join(dir, 'custom-antigravity-data');
  const legacyDataDir = join(appDataDir, 'plugin_data', 'agy-powertools');
  const paths = remoteExternalPaths({ home: remoteHome, appDataDir });
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  const { bundleBase64 } = buildRemoteExternalBundle(repoRoot);

  try {
    const legacyPluginDir = join(remoteHome, '.gemini', 'config', 'plugins', 'agy-powertools');
    mkdirSync(join(legacyPluginDir, 'lib'), { recursive: true });
    writeFileSync(join(legacyPluginDir, 'package.json'), JSON.stringify({ name: 'agy-powertools', version: '2.21.0' }));
    writeFileSync(join(legacyPluginDir, 'lib', 'external-agent.mjs'), 'export {};');
    writeFileSync(join(legacyPluginDir, 'mcp_config.json'), JSON.stringify({ mcpServers: {} }));
    mkdirSync(join(legacyDataDir, 'external-workers'), { recursive: true });
    writeFileSync(join(legacyDataDir, 'settings.json'), JSON.stringify({ externalWorkerTarget: 'legacy-target', externalPermission: 'workspace-write' }));
    const legacyProviders = JSON.stringify({ providers: [{ id: 'legacy-provider', name: 'Legacy provider', apiKey: 'legacy-secret' }] });
    writeFileSync(join(legacyDataDir, 'ai-providers.json'), legacyProviders);
    writeFileSync(join(legacyDataDir, 'external-workers', 'live-status.json'), JSON.stringify({
      version: 2,
      updatedAt: Date.now(),
      active: [],
      recent: [{ sessionId: 'legacy_worker_1', status: 'completed', updatedAt: Date.now(), finishedAt: Date.now() }]
    }));

    const workerCodePath = join(dir, 'remote-worker.cjs');
    writeFileSync(workerCodePath, buildRemoteWorkerCode());
    const childEnv = { ...process.env, HOME: remoteHome, USERPROFILE: remoteHome, ANTIGRAVITY_APP_DATA_DIR: appDataDir };
    delete childEnv.AGY_POWERTOOLS_DATA_DIR;
    delete childEnv.PLUGIN_DATA;
    delete childEnv.AGY_POWERTOOLS_PLUGIN_DIR;
    const runWorkerRpc = (reqId, method, params) => new Promise((resolvePromise, rejectPromise) => {
      const child = spawn(process.execPath, ['--no-warnings', workerCodePath], { env: childEnv, stdio: ['pipe', 'pipe', 'pipe'] });
      let stdoutBuf = '';
      let settled = false;
      const done = (err, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { child.kill(); } catch {}
        err ? rejectPromise(err) : resolvePromise(value);
      };
      const timer = setTimeout(() => done(new Error(`worker RPC timed out: ${method}`)), 15000);
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', chunk => {
        stdoutBuf += chunk;
        for (;;) {
          const index = stdoutBuf.indexOf('\n');
          if (index < 0) break;
          const line = stdoutBuf.slice(0, index).trim();
          stdoutBuf = stdoutBuf.slice(index + 1);
          if (!line.startsWith('__AGY_PT__:')) continue;
          const message = JSON.parse(line.slice('__AGY_PT__:'.length));
          if (message.type === 'ready') child.stdin.write(JSON.stringify({ id: reqId, method, params }) + '\n');
          else if (message.type === 'res' && message.id === reqId) done(null, message.result);
          else if (message.type === 'error') done(new Error(message.message || 'remote worker failed to boot'));
        }
      });
      child.once('error', error => done(error));
      child.stderr.setEncoding('utf8');
      let stderr = '';
      child.stderr.on('data', chunk => { stderr += chunk; });
      child.once('exit', code => {
        if (!settled && code !== 0) done(new Error(`remote worker exited (${code}): ${stderr}`));
      });
    });

    const install = await runWorkerRpc(1, 'external.workers.remoteInstall', { bundleBase64 });
    assert.equal(install.ok, true);
    assert.equal(install.setup.paths.dataDir, paths.standaloneDataDir);
    assert.equal(readFileSync(join(paths.standaloneDataDir, 'settings.json'), 'utf8').includes('legacy-target'), true);
    assert.equal(readFileSync(join(paths.standaloneDataDir, 'ai-providers.json'), 'utf8'), legacyProviders);
    assert.equal(readFileSync(join(paths.standaloneDataDir, 'external-workers', 'live-status.json'), 'utf8').includes('legacy_worker_1'), true);

    const mcp = JSON.parse(readFileSync(paths.mcpConfigPath, 'utf8'));
    assert.equal(mcp.mcpServers['agy-powertools_external'].env.AGY_POWERTOOLS_DATA_DIR, paths.standaloneDataDir);
    const hooks = JSON.parse(readFileSync(paths.hooksConfigPath, 'utf8'));
    assert.ok(hooks['agy-powertools/external-wakeup'].PreToolUse[0].hooks[0].command.includes(paths.standaloneDataDir));
    const sidecar = JSON.parse(readFileSync(paths.wakeupSidecarConfigPath, 'utf8'));
    assert.equal(sidecar.env.AGY_POWERTOOLS_DATA_DIR, paths.standaloneDataDir);

    const runtimeAgent = join(paths.standaloneRuntimeDir, 'lib', 'external-agent.mjs');
    const sendLog = join(dir, 'send-data-dir.json');
    writeFileSync(runtimeAgent, `
      import { existsSync, readFileSync, writeFileSync } from 'node:fs';
      export function createExternalAgentService({ dataDir }) {
        return {
          async listWorkers() {
            return { ok: true, receivedDataDir: dataDir, hasMigratedProviders: existsSync(dataDir + '/ai-providers.json') };
          },
          async continueWorker(args) {
            writeFileSync(${JSON.stringify(sendLog)}, JSON.stringify({ dataDir, ...args }));
            return { ok: true, sessionId: args.sessionId };
          }
        };
      }
    `);
    const list = await runWorkerRpc(2, 'external.workers.list', {});
    assert.equal(list.ok, true);
    assert.equal(list.receivedDataDir, paths.standaloneDataDir);
    assert.equal(list.hasMigratedProviders, true);
    assert.equal(list.remoteSetup.paths.dataDir, paths.standaloneDataDir);

    const settings = await runWorkerRpc(3, 'external.workers.remoteSettings', { patch: { externalPermission: 'workspace-exec' } });
    assert.equal(settings.ok, true);
    assert.equal(settings.remoteSetup.paths.dataDir, paths.standaloneDataDir);
    const status = await runWorkerRpc(4, 'external.workers.status', { sessionId: 'legacy_worker_1' });
    assert.equal(status.ok, true);
    assert.equal(status.found, true);
    assert.equal(status.worker.sessionId, 'legacy_worker_1');
    assert.equal(status.configuredPermission, 'workspace-exec');

    const sent = await runWorkerRpc(5, 'external.workers.send', { sessionId: 'legacy_worker_1', prompt: 'check data directory' });
    assert.equal(sent.ok, true);
    const sendRecord = JSON.parse(readFileSync(sendLog, 'utf8'));
    assert.equal(sendRecord.dataDir, paths.standaloneDataDir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('SSH remote external setup hardens bundle decoding, ownership boundaries, POSIX quoting, missing-hook state, and serviceTier normalization', async () => {
  const { gzipSync, gunzipSync } = await import('node:zlib');
  const {
    buildRemoteExternalBundle,
    applyRemoteExternalBundle,
    inspectRemoteExternalSetup,
    removeRemoteExternalSetup,
    isSafeToManageWakeupPluginDir,
    remoteExternalPaths,
    shellQuotePosix
  } = await import('../lib/ssh-external-setup.mjs');
  const {
    buildNormalizedSessionDetail,
    sanitizeWorkerRuntimeEnv,
    saveWorkerRuntimeEnv,
    readWorkerRuntimeEnv
  } = await import('../lib/external-worker-store.mjs');

  // runtime-env allowlist preserves safe proxy/PATH/CA entries and strips secrets & proxy credentials
  const sanitizedEnv = sanitizeWorkerRuntimeEnv({
    PATH: '/opt/bin:/usr/bin',
    http_proxy: 'http://127.0.0.1:9999',
    https_proxy: 'socks5://127.0.0.1:1080',
    all_proxy: 'http://alice:secret@127.0.0.1:9999',
    HTTP_PROXY: 'file:///etc/passwd',
    no_proxy: 'localhost,127.0.0.1',
    SSL_CERT_FILE: '/etc/ssl/certs/ca-certificates.crt',
    CODEX_HOME: '/fixtures/dev/.codex',
    OPENAI_API_KEY: 'sk-secret',
    GITHUB_TOKEN: 'ghp_secret'
  });
  assert.deepEqual(sanitizedEnv, {
    PATH: '/opt/bin:/usr/bin',
    http_proxy: 'http://127.0.0.1:9999',
    https_proxy: 'socks5://127.0.0.1:1080',
    no_proxy: 'localhost,127.0.0.1',
    SSL_CERT_FILE: '/etc/ssl/certs/ca-certificates.crt',
    CODEX_HOME: '/fixtures/dev/.codex'
  });
  const envRoundTripDir = mkdtempSync(join(tmpdir(), 'agy-runtime-env-'));
  try {
    assert.equal(saveWorkerRuntimeEnv(envRoundTripDir, {
      http_proxy: 'http://127.0.0.1:9999',
      HTTPS_PROXY: 'http://user:pass@127.0.0.1:9999',
      OPENAI_API_KEY: 'sk-nope'
    }), true);
    assert.deepEqual(readWorkerRuntimeEnv(envRoundTripDir), {
      http_proxy: 'http://127.0.0.1:9999'
    });
  } finally {
    rmSync(envRoundTripDir, { recursive: true, force: true });
  }

  // POSIX shell quoting handles spaces and embedded single quotes cleanly
  assert.equal(shellQuotePosix('/opt/node/bin/node'), '/opt/node/bin/node');
  assert.equal(shellQuotePosix("/opt/my 'node' v24/bin/node"), "'/opt/my '\"'\"'node'\"'\"' v24/bin/node'");

  // serviceTier normalization keeps valid tiers and strips invalid / control-char values
  const validDetail = buildNormalizedSessionDetail({ sessionId: 'codex_tier01', backend: 'codex', serviceTier: 'priority', turns: [] });
  assert.equal(validDetail.serviceTier, 'priority');
  const badDetail = buildNormalizedSessionDetail({ sessionId: 'codex_tier02', backend: 'codex', serviceTier: 'bad tier\n!', turns: [] });
  assert.equal(badDetail.serviceTier, undefined);

  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-ext-harden-'));
  const remoteHome = join(dir, 'remote-home');
  const remoteDataDir = join(remoteHome, '.gemini', 'antigravity', 'plugin_data', 'agy-powertools');
  const paths = remoteExternalPaths({ home: remoteHome, dataDir: remoteDataDir });

  try {
    // 1. Gzip bomb exceeding maxOutputLength is rejected before JSON parsing
    const bombB64 = gzipSync(Buffer.alloc(30 * 1024 * 1024, 0x41)).toString('base64');
    const bombRes = applyRemoteExternalBundle({ home: remoteHome, dataDir: remoteDataDir, bundleBase64: bombB64 });
    assert.equal(bombRes.ok, false);
    assert.equal(bombRes.code, 'bundle-too-large');

    // 2. Duplicate file paths and incomplete bundles are rejected before touching disk
    const makeBundle = files => gzipSync(Buffer.from(JSON.stringify({
      format: 1,
      id: 'agy-powertools-remote-mcp',
      version: '2.21.0-beta.8',
      files
    }), 'utf8')).toString('base64');
    const dupRes = applyRemoteExternalBundle({
      home: remoteHome,
      dataDir: remoteDataDir,
      bundleBase64: makeBundle([
        { path: 'package.json', data: Buffer.from('{"name":"agy-powertools","version":"1.0.0"}').toString('base64') },
        { path: 'package.json', data: Buffer.from('{"name":"agy-powertools","version":"1.0.0"}').toString('base64') }
      ])
    });
    assert.equal(dupRes.ok, false);
    assert.equal(dupRes.code, 'invalid-bundle');

    const incompleteRes = applyRemoteExternalBundle({
      home: remoteHome,
      dataDir: remoteDataDir,
      bundleBase64: makeBundle([
        { path: 'package.json', data: Buffer.from('{"name":"agy-powertools","version":"1.0.0"}').toString('base64') },
        { path: 'lib/external-agent.mjs', data: Buffer.from('export {};').toString('base64') }
      ])
    });
    assert.equal(incompleteRes.ok, false);
    assert.equal(incompleteRes.code, 'incomplete-bundle');

    // 3. Unmanaged existing runtime or skill directories are never overwritten or deleted
    const { fileURLToPath } = await import('node:url');
    const repoRoot = fileURLToPath(new URL('..', import.meta.url));
    const built = buildRemoteExternalBundle(repoRoot);
    const withoutWakeupSidecar = JSON.parse(gunzipSync(Buffer.from(built.bundleBase64, 'base64')).toString('utf8'));
    withoutWakeupSidecar.files = withoutWakeupSidecar.files.filter(file => file.path !== 'scripts/external-wakeup-sidecar.mjs');
    const missingSidecarBundle = gzipSync(Buffer.from(JSON.stringify(withoutWakeupSidecar))).toString('base64');
    const missingSidecarRes = applyRemoteExternalBundle({ home: remoteHome, dataDir: remoteDataDir, bundleBase64: missingSidecarBundle });
    assert.equal(missingSidecarRes.ok, false);
    assert.equal(missingSidecarRes.code, 'incomplete-bundle');
    assert.match(missingSidecarRes.error, /external-wakeup-sidecar\.mjs/);

    mkdirSync(paths.standaloneRuntimeDir, { recursive: true });
    writeFileSync(join(paths.standaloneRuntimeDir, 'user-custom.txt'), 'keep me');
    const unmanagedRuntimeRes = applyRemoteExternalBundle({
      home: remoteHome,
      dataDir: remoteDataDir,
      bundleBase64: built.bundleBase64
    });
    assert.equal(unmanagedRuntimeRes.ok, false);
    assert.equal(unmanagedRuntimeRes.code, 'unmanaged-runtime-dir');
    assert.equal(readFileSync(join(paths.standaloneRuntimeDir, 'user-custom.txt'), 'utf8'), 'keep me');
    rmSync(paths.standaloneRuntimeDir, { recursive: true, force: true });

    mkdirSync(paths.skillDir, { recursive: true });
    writeFileSync(join(paths.skillDir, 'notes.md'), 'user skill notes');
    const unmanagedSkillRes = applyRemoteExternalBundle({
      home: remoteHome,
      dataDir: remoteDataDir,
      bundleBase64: built.bundleBase64
    });
    assert.equal(unmanagedSkillRes.ok, false);
    assert.equal(unmanagedSkillRes.code, 'unmanaged-skill-dir');
    assert.equal(readFileSync(join(paths.skillDir, 'notes.md'), 'utf8'), 'user skill notes');
    rmSync(paths.skillDir, { recursive: true, force: true });

    mkdirSync(paths.wakeupPluginDir, { recursive: true });
    writeFileSync(join(paths.wakeupPluginDir, 'user.txt'), 'preserve');
    const unmanagedWakeupRes = applyRemoteExternalBundle({ home: remoteHome, dataDir: remoteDataDir, bundleBase64: built.bundleBase64 });
    assert.equal(unmanagedWakeupRes.ok, false);
    assert.equal(unmanagedWakeupRes.code, 'unmanaged-wakeup-plugin-dir');
    assert.equal(readFileSync(join(paths.wakeupPluginDir, 'user.txt'), 'utf8'), 'preserve');
    assert.equal(existsSync(paths.standaloneRuntimeDir), false, 'ownership validation precedes all writes');
    rmSync(paths.wakeupPluginDir, { recursive: true, force: true });
    const foreignWakeupDir = join(dir, 'foreign-wakeup');
    mkdirSync(foreignWakeupDir);
    mkdirSync(join(remoteHome, '.gemini', 'config', 'plugins'), { recursive: true });
    const symlinkDirType = process.platform === 'win32' ? 'junction' : 'dir';
    symlinkSync(foreignWakeupDir, paths.wakeupPluginDir, symlinkDirType);
    const symlinkWakeupRes = applyRemoteExternalBundle({ home: remoteHome, dataDir: remoteDataDir, bundleBase64: built.bundleBase64 });
    assert.equal(symlinkWakeupRes.ok, false);
    assert.equal(symlinkWakeupRes.code, 'unmanaged-wakeup-plugin-dir');
    assert.equal(existsSync(paths.standaloneRuntimeDir), false);
    unlinkSync(paths.wakeupPluginDir);
    symlinkSync(join(dir, 'missing-wakeup-target'), paths.wakeupPluginDir, symlinkDirType);
    assert.equal(isSafeToManageWakeupPluginDir(paths.wakeupPluginDir), false);
    const danglingWakeupRes = applyRemoteExternalBundle({ home: remoteHome, dataDir: remoteDataDir, bundleBase64: built.bundleBase64 });
    assert.equal(danglingWakeupRes.ok, false);
    assert.equal(danglingWakeupRes.code, 'unmanaged-wakeup-plugin-dir');
    assert.equal(existsSync(paths.standaloneRuntimeDir), false);
    unlinkSync(paths.wakeupPluginDir);

    // 4. Node path with spaces quotes hook command cleanly and missing hook sets hookMissing=true
    const spacedNode = '/opt/my node/bin/node';
    const deployed = applyRemoteExternalBundle({
      home: remoteHome,
      dataDir: remoteDataDir,
      bundleBase64: built.bundleBase64,
      nodePath: spacedNode
    });
    assert.equal(deployed.ok, true);
    assert.equal(deployed.setup.hookMissing, false);
    const hooksAfterDeploy = JSON.parse(readFileSync(paths.hooksConfigPath, 'utf8'));
    const hookCmd = hooksAfterDeploy['agy-powertools/external-wakeup'].PreToolUse[0].hooks[0].command;
    assert.ok(hookCmd.startsWith(`AGY_POWERTOOLS_DATA_DIR=${shellQuotePosix(remoteDataDir)} '/opt/my node/bin/node' `));

    // Remove hooks.json and verify inspect reports installed=true + hookMissing=true
    rmSync(paths.hooksConfigPath, { force: true });
    const missingHookState = inspectRemoteExternalSetup({ home: remoteHome, dataDir: remoteDataDir });
    assert.equal(missingHookState.installed, true);
    assert.equal(missingHookState.hookConfigured, false);
    assert.equal(missingHookState.hookMissing, true);

    // 5. Uninstall preserves custom non-standalone MCP & hook entries
    writeFileSync(paths.mcpConfigPath, JSON.stringify({
      mcpServers: {
        'agy-powertools_external': { command: '/usr/bin/node', args: ['/custom/path/scripts/external-agent-mcp.mjs'] }
      }
    }));
    writeFileSync(paths.hooksConfigPath, JSON.stringify({
      'agy-powertools/external-wakeup': {
        enabled: true,
        PreToolUse: [{ matcher: '.*', hooks: [{ type: 'command', command: '/usr/bin/node /custom/path/scripts/external-worker-hook.mjs' }] }]
      }
    }));
    const uninstallRes = removeRemoteExternalSetup({ home: remoteHome, dataDir: remoteDataDir });
    assert.equal(uninstallRes.ok, true);
    assert.equal(uninstallRes.removed.mcp, false);
    assert.equal(uninstallRes.removed.hook, false);
    assert.equal(uninstallRes.removed.runtime, true);
    assert.equal(uninstallRes.removed.skill, true);
    const preservedMcp = JSON.parse(readFileSync(paths.mcpConfigPath, 'utf8'));
    assert.ok(preservedMcp.mcpServers['agy-powertools_external']);
    const preservedHooks = JSON.parse(readFileSync(paths.hooksConfigPath, 'utf8'));
    assert.ok(preservedHooks['agy-powertools/external-wakeup']);

    unlinkSync(paths.mcpConfigPath);
    unlinkSync(paths.hooksConfigPath);

    // 6. Non-node Electron executable sets ELECTRON_RUN_AS_NODE=1 in both hook command and mcp_config env
    const electronPath = '/Applications/Antigravity.app/Contents/MacOS/Antigravity';
    const electronDeployed = applyRemoteExternalBundle({
      home: remoteHome,
      dataDir: remoteDataDir,
      bundleBase64: built.bundleBase64,
      nodePath: electronPath
    });
    assert.equal(electronDeployed.ok, true);
    assert.equal(electronDeployed.setup.hookConfigured, true);
    const electronMcp = JSON.parse(readFileSync(paths.mcpConfigPath, 'utf8'));
    assert.equal(electronMcp.mcpServers['agy-powertools_external'].env.ELECTRON_RUN_AS_NODE, '1');
    const electronSidecar = JSON.parse(readFileSync(paths.wakeupSidecarConfigPath, 'utf8'));
    assert.equal(electronSidecar.env.ELECTRON_RUN_AS_NODE, '1');
    const electronHooks = JSON.parse(readFileSync(paths.hooksConfigPath, 'utf8'));
    const electronHookCmd = electronHooks['agy-powertools/external-wakeup'].PreToolUse[0].hooks[0].command;
    assert.ok(electronHookCmd.startsWith(`AGY_POWERTOOLS_DATA_DIR=${shellQuotePosix(remoteDataDir)} ELECTRON_RUN_AS_NODE=1 ${electronPath} `));

    // Legacy hook without ELECTRON_RUN_AS_NODE=1 under Electron host flags hookConfigured=false
    writeFileSync(paths.hooksConfigPath, JSON.stringify({
      'agy-powertools/external-wakeup': {
        enabled: true,
        PreToolUse: [{ matcher: '.*', hooks: [{ type: 'command', command: `'${electronPath}' '${join(paths.standaloneRuntimeDir, 'scripts', 'external-worker-hook.mjs')}'` }] }]
      }
    }));
    const sidecarWithoutElectronMode = JSON.parse(readFileSync(paths.wakeupSidecarConfigPath, 'utf8'));
    delete sidecarWithoutElectronMode.env.ELECTRON_RUN_AS_NODE;
    writeFileSync(paths.wakeupSidecarConfigPath, JSON.stringify(sidecarWithoutElectronMode));
    const legacyElectronHookInspect = inspectRemoteExternalSetup({ home: remoteHome, dataDir: remoteDataDir, nodePath: electronPath });
    assert.equal(legacyElectronHookInspect.hookConfigured, false);
    assert.equal(legacyElectronHookInspect.hookMissing, true);
    assert.equal(legacyElectronHookInspect.wakeupSidecarConfigured, false);
    assert.equal(legacyElectronHookInspect.wakeupSidecarMissing, true);

    // 7. Standalone mcp_config takes precedence over an older coexisting plugins/agy-powertools directory
    const legacyPluginDir = join(remoteHome, '.gemini', 'config', 'plugins', 'agy-powertools');
    mkdirSync(join(legacyPluginDir, 'lib'), { recursive: true });
    writeFileSync(join(legacyPluginDir, 'package.json'), JSON.stringify({ name: 'agy-powertools', version: '2.19.0' }));
    writeFileSync(join(legacyPluginDir, 'lib', 'external-agent.mjs'), 'export {};');
    writeFileSync(join(legacyPluginDir, 'mcp_config.json'), JSON.stringify({ mcpServers: {} }));
    const coexistInspect = inspectRemoteExternalSetup({ home: remoteHome, dataDir: remoteDataDir });
    assert.equal(coexistInspect.installMode, 'standalone');
    assert.equal(coexistInspect.runtimeDir, realpathSync(paths.standaloneRuntimeDir));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('SSH remote worker execution prioritizes standalone over coexisting legacy plugin, respects onlyIfInstalled, and defaults permission to read-only', async () => {
  const { buildRemoteWorkerCode } = await import('../lib/ssh-remote.mjs');
  const { buildRemoteExternalBundle, applyRemoteExternalBundle, remoteExternalPaths } = await import('../lib/ssh-external-setup.mjs');
  const { spawn } = await import('node:child_process');
  const { gzipSync } = await import('node:zlib');
  const { fileURLToPath } = await import('node:url');

  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-exec-prio-'));
  const remoteHome = join(dir, 'remote-home');
  const remoteDataDir = join(remoteHome, '.gemini', 'antigravity', 'plugin_data', 'agy-powertools');
  const paths = remoteExternalPaths({ home: remoteHome, dataDir: remoteDataDir });

  try {
    // 1. Before deploy, onlyIfInstalled skips writing settings.json
    // 2. Deploy standalone AND create an older plugins/agy-powertools with marker
    const repoRoot = fileURLToPath(new URL('..', import.meta.url));
    const built = buildRemoteExternalBundle(repoRoot);
    const deployed = applyRemoteExternalBundle({
      home: remoteHome,
      dataDir: remoteDataDir,
      bundleBase64: built.bundleBase64,
      initialSettings: { externalPermission: 'workspace-write' }
    });
    assert.equal(deployed.ok, true);
    rmSync(paths.settingsPath, { force: true }); // simulate missing settings.json

    const legacyPluginDir = join(remoteHome, '.gemini', 'config', 'plugins', 'agy-powertools');
    mkdirSync(join(legacyPluginDir, 'lib'), { recursive: true });
    writeFileSync(join(legacyPluginDir, 'package.json'), JSON.stringify({ name: 'agy-powertools', version: '2.19.0' }));
    writeFileSync(join(legacyPluginDir, 'lib', 'external-agent.mjs'), 'export function createExternalAgentService(){ return { async listWorkers(){ return { ok: true, codex: { available: false, models: [] }, providers: [], sourceMarker: "legacy-plugin" }; } }; }');
    writeFileSync(join(legacyPluginDir, 'mcp_config.json'), JSON.stringify({ mcpServers: {} }));

    // Replace standalone external-agent.mjs with lightweight marker probe
    writeFileSync(join(paths.standaloneRuntimeDir, 'lib', 'external-agent.mjs'), 'export function createExternalAgentService(){ return { async listWorkers(){ return { ok: true, codex: { available: false, models: [] }, providers: [], sourceMarker: "standalone" }; } }; }');

    const workerCodePath = join(dir, 'remote-worker.cjs');
    writeFileSync(workerCodePath, buildRemoteWorkerCode());
    const runWorkerRpc = (reqId, method, params) => new Promise((resolvePromise, rejectPromise) => {
      const child = spawn(process.execPath, ['--no-warnings', workerCodePath], {
        env: { ...process.env, HOME: remoteHome, USERPROFILE: remoteHome, AGY_POWERTOOLS_DATA_DIR: remoteDataDir, PLUGIN_DATA: remoteDataDir },
        stdio: ['pipe', 'pipe', 'pipe']
      });
      let stdoutBuf = '';
      let settled = false;
      const done = (err, val) => { if (!settled) { settled = true; clearTimeout(timer); try { child.kill(); } catch {} err ? rejectPromise(err) : resolvePromise(val); } };
      const timer = setTimeout(() => done(new Error('worker timed out')), 8000);
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', chunk => {
        stdoutBuf += chunk;
        for (;;) {
          const idx = stdoutBuf.indexOf('\n');
          if (idx < 0) break;
          const line = stdoutBuf.slice(0, idx).trim();
          stdoutBuf = stdoutBuf.slice(idx + 1);
          if (!line.startsWith('__AGY_PT__:')) continue;
          const msg = JSON.parse(line.slice('__AGY_PT__:'.length));
          if (msg.type === 'ready') {
            child.stdin.write(JSON.stringify({ id: reqId, method, params }) + '\n');
          } else if (msg.type === 'res' && msg.id === reqId) {
            done(null, msg.result);
          }
        }
      });
      child.once('error', err => done(err));
    });

    const listReply = await runWorkerRpc(1, 'external.workers.list', {});
    const statusReply = await runWorkerRpc(2, 'external.workers.status', {});
    assert.equal(listReply.ok, true);
    assert.equal(listReply.sourceMarker, 'standalone', 'standalone must take precedence over coexisting legacy plugin');
    assert.equal(statusReply.configuredPermission, 'read-only', 'missing remote settings must default configuredPermission to read-only');

    // Verify onlyIfInstalled skips writing settings when uninstalled
    rmSync(paths.mcpConfigPath, { force: true });
    const skippedRes = await runWorkerRpc(3, 'external.workers.remoteSettings', {
      patch: { externalSubagents: true },
      onlyIfInstalled: true
    });
    assert.equal(skippedRes.ok, true);
    assert.equal(skippedRes.skipped, true);
    assert.equal(existsSync(paths.settingsPath), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('stopRemoteWakeupSidecars stops only wakeup mode records and preserves inspector sidecars', async t => {
  const { serveRuntime, runtimeRecords } = await import('../lib/runtime-control.mjs');
  const { stopRemoteWakeupSidecars } = await import('../lib/ssh-external-setup.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'agy-wakeup-stop-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const runtimeDir = join(dir, 'runtime');
  const start = mode => serveRuntime({
    directory: runtimeDir,
    version: 'test',
    stop: async () => {},
    health: () => ({ healthy: true, mode }),
    exit: () => {}
  });
  const closeWakeup = await start('ssh-remote-wakeup');
  const closeInspector = await start('inspector');
  const before = runtimeRecords(runtimeDir);
  assert.equal(before.length, 2);
  const stopped = await stopRemoteWakeupSidecars({ dataDir: dir });
  assert.equal(stopped.stopped.length, 1);
  const after = runtimeRecords(runtimeDir);
  assert.equal(after.length, 1);
  const health = await fetch(`http://127.0.0.1:${after[0].port}/health`, { headers: { authorization: `Bearer ${after[0].token}` } });
  assert.equal((await health.json()).mode, 'inspector');
  await closeWakeup();
  await closeInspector();
});

test('plugin install inspection recognizes the existing inspector Sidecar as wakeup-capable', async t => {
  const { inspectRemoteExternalSetup, remoteExternalPaths } = await import('../lib/ssh-external-setup.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'agy-plugin-sidecar-inspect-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const paths = remoteExternalPaths({ home: dir, dataDir: join(dir, 'data') });
  mkdirSync(join(paths.pluginDir, 'lib'), { recursive: true });
  mkdirSync(join(paths.pluginDir, 'skills', 'external-subagent'), { recursive: true });
  mkdirSync(join(paths.pluginDir, 'sidecars', 'inspector'), { recursive: true });
  writeFileSync(join(paths.pluginDir, 'package.json'), JSON.stringify({ name: 'agy-powertools', version: '1.0.0' }));
  writeFileSync(join(paths.pluginDir, 'lib', 'external-agent.mjs'), 'export {};');
  writeFileSync(join(paths.pluginDir, 'mcp_config.json'), JSON.stringify({ mcpServers: {} }));
  writeFileSync(join(paths.pluginDir, 'skills', 'external-subagent', 'SKILL.md'), '---\nname: external-subagent\n---');
  writeFileSync(join(paths.pluginDir, 'sidecars', 'inspector', 'sidecar.json'), '{}');
  const result = inspectRemoteExternalSetup({ home: dir, dataDir: paths.dataDir });
  assert.equal(result.installMode, 'plugin');
  assert.equal(result.installed, true);
  assert.equal(result.wakeupSidecarConfigured, true);
  assert.equal(result.wakeupSidecarMissing, false);
});

test('PR 1: SSH runtime env allowlist sanitizes Claude compact vars and remote worker bundle keeps them without extra WORKER_FILES', async () => {
  const { sanitizeWorkerRuntimeEnv, RUNTIME_ENV_ALLOWLIST } = await import('../lib/external-worker-store.mjs');
  for (const key of ['CLAUDE_CODE_AUTO_COMPACT_WINDOW', 'CLAUDE_AUTOCOMPACT_PCT_OVERRIDE', 'DISABLE_AUTO_COMPACT']) {
    assert.equal(RUNTIME_ENV_ALLOWLIST.includes(key), true, `missing ${key} in RUNTIME_ENV_ALLOWLIST`);
  }
  const good = sanitizeWorkerRuntimeEnv({
    CLAUDE_CODE_AUTO_COMPACT_WINDOW: '700k',
    CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '80',
    DISABLE_AUTO_COMPACT: '1'
  });
  assert.deepEqual(good, {
    CLAUDE_CODE_AUTO_COMPACT_WINDOW: '700k',
    CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '80',
    DISABLE_AUTO_COMPACT: '1'
  });
  assert.deepEqual(sanitizeWorkerRuntimeEnv({
    CLAUDE_CODE_AUTO_COMPACT_WINDOW: '700000',
    CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '95.5',
    DISABLE_AUTO_COMPACT: 'true'
  }), {
    CLAUDE_CODE_AUTO_COMPACT_WINDOW: '700000',
    CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '95.5',
    DISABLE_AUTO_COMPACT: 'true'
  });
  const bad = sanitizeWorkerRuntimeEnv({
    CLAUDE_CODE_AUTO_COMPACT_WINDOW: '700k\nrm -rf /',
    CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '150',
    DISABLE_AUTO_COMPACT: 'maybe'
  });
  assert.deepEqual(bad, {});

  const code = buildRemoteWorkerCode();
  for (const key of ['CLAUDE_CODE_AUTO_COMPACT_WINDOW', 'CLAUDE_AUTOCOMPACT_PCT_OVERRIDE', 'DISABLE_AUTO_COMPACT']) {
    assert.equal(code.includes(`'${key}'`), true, `missing ${key} in REMOTE_EXTRA_ENV_KEYS`);
  }
  assert.equal(code.includes('external-worker-store.mjs'), true);
});

test('remote external settings keep a valid step time limit and reject others', async () => {
  const { readRemoteExternalSettings, updateRemoteExternalSettings } = await import('../lib/ssh-external-setup.mjs');
  const home = mkdtempSync(join(tmpdir(), 'agy-ssh-step-'));
  try {
    assert.equal(updateRemoteExternalSettings({ home, patch: { externalStepTimeoutMinutes: 15 } }).settings.externalStepTimeoutMinutes, 15);
    for (const bad of [-1, 121, 1.5, '15']) {
      assert.equal(updateRemoteExternalSettings({ home, patch: { externalStepTimeoutMinutes: bad } }).code, 'invalid-step-timeout');
    }
    assert.equal(readRemoteExternalSettings({ home }).externalStepTimeoutMinutes, 15);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('PR 2: external.workers status and detail support knownRev dedup and invalidate on permission or session changes', async t => {
  const { createExternalWorkerStore, writeLiveStatusRecord, writeSessionRecord } = await import('../lib/external-worker-store.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-knownrev-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const sid = 'codex_rev0001';
  writeSessionRecord(dir, sid, {
    sessionId: sid,
    backend: 'codex',
    status: 'completed',
    phase: 'completed',
    updatedAt: 1000,
    turns: [{ prompt: 'p1', status: 'completed', steps: [] }]
  });
  writeLiveStatusRecord(dir, sid, {
    sessionId: sid,
    backend: 'codex',
    status: 'completed',
    phase: 'completed',
    updatedAt: 1000
  });
  const store = createExternalWorkerStore({ dataDir: dir });

  const s1 = store.getWorkerStatus({});
  assert.equal(s1.ok, true);
  assert.equal(typeof s1.rev, 'string');
  assert.ok(s1.rev.length >= 8);
  const s2 = store.getWorkerStatus({ knownRev: s1.rev });
  assert.deepEqual(s2, { ok: true, unchanged: true, rev: s1.rev });

  const d1 = store.getSessionDetail({ sessionId: sid });
  assert.equal(d1.ok, true);
  assert.equal(typeof d1.rev, 'string');
  const d2 = store.getSessionDetail({ sessionId: sid, knownRev: d1.rev });
  assert.deepEqual(d2, { ok: true, unchanged: true, rev: d1.rev });

  // Updating session invalidates detail rev immediately
  writeSessionRecord(dir, sid, {
    sessionId: sid,
    backend: 'codex',
    status: 'completed',
    phase: 'completed',
    updatedAt: 2000,
    turns: [{ prompt: 'p1', status: 'completed', steps: [{ text: 'updated' }] }]
  });
  const d3 = store.getSessionDetail({ sessionId: sid, knownRev: d1.rev });
  assert.equal(d3.unchanged, undefined);
  assert.notEqual(d3.rev, d1.rev);

  // Remote SSH wrapper invalidates status rev when configuredPermission changes
  const { withWorkerStatusRevision } = await import('../lib/external-worker-store.mjs');
  const r1 = withWorkerStatusRevision({ ...s1, configuredPermission: 'read-only' });
  const r2 = withWorkerStatusRevision({ ...s1, configuredPermission: 'read-only' }, r1.rev);
  assert.equal(r2.unchanged, true);
  const r3 = withWorkerStatusRevision({ ...s1, configuredPermission: 'workspace-write' }, r1.rev);
  assert.equal(r3.unchanged, undefined);
  assert.notEqual(r3.rev, r1.rev);

  const code = buildRemoteWorkerCode();
  assert.equal(code.includes('withWorkerStatusRevision'), true);
});

test('SSH remote worker store accepts steering for supportsSteering Claude workers and rejects Codex without extra imports', async t => {
  const { createExternalWorkerStore } = await import('../lib/external-worker-store.mjs');
  const { buildRemoteWorkerCode } = await import('../lib/ssh-remote.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-steer-store-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const dataDir = join(dir, 'data');
  const sessionsDir = join(dataDir, 'external-workers', 'sessions');
  const liveDir = join(dataDir, 'external-workers', 'live-status');
  mkdirSync(sessionsDir, { recursive: true });
  mkdirSync(liveDir, { recursive: true });

  const ts = Date.now();
  const writeWorker = (sessionId, runId, backend, extra = {}) => {
    const rec = {
      version: 2,
      backend,
      sessionId,
      runId,
      target: backend === 'claude' ? 'claude::default' : 'codex::default',
      role: 'Remote Worker',
      status: 'running',
      phase: 'thinking',
      pid: process.pid,
      startedAt: ts,
      updatedAt: ts,
      turns: [],
      ...extra
    };
    writeFileSync(join(sessionsDir, `${sessionId}.json`), JSON.stringify(rec), 'utf8');
    writeFileSync(join(liveDir, `${sessionId}.json`), JSON.stringify({ updatedAt: ts, record: rec }), 'utf8');
  };
  writeWorker('claude_ssh_01', 'run_cs_01', 'claude', { supportsSteering: true });
  writeWorker('codex_ssh_01', 'run_cx_01', 'codex');

  const store = createExternalWorkerStore({
    dataDir,
    checkEnabled: () => true,
    isInProcessActive: ({ sessionId }) => sessionId === 'claude_ssh_01' || sessionId === 'codex_ssh_01'
  });
  const claudeSteer = store.steerWorker({ sessionId: 'claude_ssh_01', message: 'Check remote paths' });
  assert.equal(claudeSteer.ok, true);
  assert.equal(claudeSteer.queued, true);
  const codexSteer = store.steerWorker({ sessionId: 'codex_ssh_01', message: 'Should reject' });
  assert.equal(codexSteer.ok, false);
  assert.equal(codexSteer.code, 'steer-direct-api-only');

  const status = store.getWorkerStatus({ sessionId: 'claude_ssh_01' });
  assert.equal(status.active[0]?.supportsSteering, true);

  // Confirm SSH control-plane bundle contains no new module imports outside WORKER_FILES.
  const workerBundle = buildRemoteWorkerCode();
  assert.ok(workerBundle.includes('steerWorker'));
  assert.equal(workerBundle.includes('claude-bridge.mjs'), false);
  assert.equal(workerBundle.includes('companion-adapter-bridge.mjs'), false);
});

test('remote worker compresses dashboard wire payload with compact rows and gzip while preserving unpacked snapshot identity and knownRev', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-ssh-gz-dash-'));
  const userDataDir = join(dir, 'userdata');
  const appDataDir = join(dir, 'remote-appdata');
  mkdirSync(userDataDir, { recursive: true });
  seedConversationFixture(appDataDir, 'conv-gz-1', 'Compress dashboard one');
  seedConversationFixture(appDataDir, 'conv-gz-2', 'Compress dashboard two');

  const cfgPath = join(userDataDir, 'custom.ssh');
  writeFileSync(cfgPath, 'Host homelab\n');
  writeFileSync(join(userDataDir, 'ssh_windows.json'), JSON.stringify({
    version: 1,
    windows: [{ host: 'homelab', configFile: cfgPath }]
  }));

  const stdoutFrames = [];
  const harnessScript = `
    let buf = "";
    process.stdin.setEncoding("utf8");
    const onBoot = chunk => {
      buf += chunk;
      const idx = buf.indexOf("\\n");
      if (idx < 0) return;
      process.stdin.removeListener("data", onBoot);
      process.stdin.pause();
      const line = buf.slice(0, idx);
      const m = line.match(/exec "\\$NODE" --no-warnings -e '([^']+)'/);
      if (!m) { console.error("bad bootstrap:", line); process.exit(2); }
      new Function("require", m[1])(require);
    };
    process.stdin.on("data", onBoot);
    process.stdin.resume();
  `;

  const bridge = createRemoteTelemetryBridge({
    userDataDir,
    connectTimeoutMs: 5000,
    requestTimeoutMs: 5000,
    spawnProcess: (_command, _args, opts) => {
      const child = spawn(process.execPath, ['--no-warnings', '-e', harnessScript], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...opts.env, ANTIGRAVITY_APP_DATA_DIR: appDataDir }
      });
      child.stdout.on('data', chunk => stdoutFrames.push(String(chunk)));
      return child;
    }
  });

  try {
    const dash = await bridge.dashboard('homelab', { force: true });
    const rawStdout = stdoutFrames.join('');
    assert.ok(rawStdout.includes('"compressedDashboard":'), 'expected compressedDashboard wire payload');
    assert.equal(rawStdout.includes('"requests":['), false, 'expected plain requests array to be omitted from wire payload');

    assert.equal(Array.isArray(dash.requests), true);
    assert.equal(dash.requests.length, 2);
    assert.equal(Array.isArray(dash.errors), true);
    assert.equal(Array.isArray(dash.days), true);
    assert.equal(dash.totalRequests, 2);
    assert.equal(typeof dash.rev, 'string');
    assert.ok(dash.rev.length > 0);

    assert.deepEqual(
      await bridge.dashboard('homelab', { force: true, knownRev: dash.rev }),
      { unchanged: true, rev: dash.rev }
    );
    assert.equal(await bridge.dashboard('homelab'), dash);
  } finally {
    await bridge.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createRemoteTelemetryBridge rejects compressedDashboard exceeding maxDecompressedBytes', async t => {
  assert.ok(MAX_DECOMPRESSED_DASHBOARD_BYTES > 1024);
  const requests = [];
  const bridge = createRemoteTelemetryBridge({
    maxDecompressedBytes: 1024,
    spawnProcess() {
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.send = msg => child.stdout.emit('data', `__AGY_PT__:${JSON.stringify(msg)}\n`);
      child.stdin = {
        write(line) {
          if (!line.startsWith('{')) return;
          const req = JSON.parse(line);
          requests.push({ ...req, reply: result => child.send({ type: 'res', id: req.id, result }) });
        }
      };
      queueMicrotask(() => child.send({ type: 'ready' }));
      return child;
    }
  });
  t.after(() => bridge.close());

  const pending = assert.rejects(bridge.dashboard({ host: 'box' }), /解压数据超限/);
  await new Promise(resolve => setImmediate(resolve));
  requests[0].reply({
    compressedDashboard: gzipSync(Buffer.alloc(4096, 0x61)).toString('base64'),
    rev: 'bomb'
  });
  await pending;
});
