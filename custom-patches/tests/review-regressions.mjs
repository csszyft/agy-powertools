import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { applyModule, refreshReceipt } from '../lib/patch-utils.mjs';

export async function verifyReview({ sandbox, plugin, nativeSource, load }) {
  const tx = join(sandbox, 'transaction');
  mkdirSync(tx);
  for (const name of ['a', 'b']) writeFileSync(join(tx, name), name + '\r\n');
  const change = () => ({ status: 'applied', text: 'changed\n' });
  const report = applyModule(tx, [['a', change], ['b', change]], [['new', join(tx, 'a')]], {
    write(path, bytes) {
      writeFileSync(path, bytes);
      if (path === join(tx, 'b')) throw Error('injected write failure');
    }
  });
  assert.equal(report.status, 'error');
  assert.deepEqual(report.addedFiles, []);
  assert.deepEqual(report.changedFiles, []);
  assert(!existsSync(join(tx, 'new')));
  for (const name of ['a', 'b']) assert.equal(readFileSync(join(tx, name), 'utf8'), name + '\r\n');

  const lifecycle = readFileSync(join(plugin, 'lib/lifecycle.mjs'), 'utf8').replaceAll('\r\n', '\n');
  const writeMatch = lifecycle.match(/^[ \t]*receipt=writePackage\(payload,stage(?:,\{crossVersion\})?\);/m);
  const start = writeMatch ? writeMatch.index : -1;
  const end = lifecycle.indexOf('      const sidecarNode=', start);
  assert(start >= 0 && end > start);
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const hook = new AsyncFunction('paths', 'stage', 'payload', 'writePackage', 'join', 'existsSync', 'rmSync', 'console', 'crossVersion', `let receipt;\n${lifecycle.slice(start, end)}\nreturn receipt;`);
  const stage = join(sandbox, 'stage'), data = join(sandbox, 'hook-data');
  mkdirSync(join(data, 'custom-patches'), { recursive: true });
  const writePackage = () => {
    mkdirSync(stage);
    writeFileSync(join(stage, 'main'), 'official');
    return { files: [{ path: 'main', sha256: 'official' }] };
  };
  for (const scenario of ['throw', 'error', 'skipped']) {
    const outcome = scenario === 'throw' ? "throw Error('fixture');" : `return {summary:{error:${Number(scenario === 'error')}}, results:{fixture:{status:'${scenario}'}},addedFiles:['extra']};`;
    writeFileSync(join(data, 'custom-patches', 'apply-custom-patches.mjs'), `import {writeFileSync} from 'node:fs';
      import {join} from 'node:path';
      export {refreshReceipt} from ${JSON.stringify(new URL('../lib/patch-utils.mjs', import.meta.url).href + '?fixture=' + scenario)};
      export async function applyCustomPatches(stage) { writeFileSync(join(stage,'main'),'patched'); writeFileSync(join(stage,'extra'),'extra'); ${outcome} }`);
    const receipt = await hook({ data }, stage, { version: '2.19.0' }, writePackage, join, existsSync, rmSync, { warn() {} });
    assert.equal(readFileSync(join(stage, 'main'), 'utf8'), scenario === 'skipped' ? 'patched' : 'official');
    assert.equal(existsSync(join(stage, 'extra')), scenario === 'skipped');
    if (scenario === 'skipped') {
      const expected = { files: [{ path: 'main' }] };
      refreshReceipt(expected, stage, ['extra']);
      assert.deepEqual(receipt, expected);
    } else assert.equal(receipt.files[0].sha256, 'official');
    rmSync(stage, { recursive: true });
  }

  const host = readFileSync(join(plugin, 'lib/native-host.mjs'), 'utf8');
  const nativeCssMode = !host.includes('/* __AGY_CUSTOM_CSS_V1__ */');
  const state = host.match(/const customUiPath = [\s\S]+?(?=\s+const customI18nPath)/)?.[0];
  if (state) {
    const uiData = join(sandbox, 'ui-fixture');
    mkdirSync(uiData);
    const jsPath = join(uiData, 'custom-ui.js'), cssPath = join(uiData, 'custom.css');
    const scripts = new Map([[1, 'old']]), broadcasts = [];
    let id = 1, enabled = true;
    const client = { origin: 'http://localhost', declaredNames: [], customDocumentReady: true, customDocumentRevision: 0, scriptId: 1,
      async send(method, args) {
        if (method.includes('removeScript')) assert(scripts.delete(args.identifier));
        if (method.includes('addScript')) { scripts.set(++id, args.source); return { identifier: id }; }
        if (method === 'Runtime.evaluate') broadcasts.push(args.expression);
      } };
    const opts = () => ({ enabled, language: 'en' });
    const getState = new Function('join','dataDir','statStamp','clients','settings','stopped','nativeSource','fx','loadCustomUi','customUiEvalExpression','customCssExpression','customCssRevision', `${state}\nreturn {broadcastCustomUi,${nativeCssMode ? '' : 'broadcastCustomCss,'}syncCustomUiEnabled};`);
    const ui = getState(join, uiData, () => '', new Map([['page', client], ['no-origin', { async send() { assert.fail('无来源的客户端不得收到广播'); } }]]), { get: opts }, false, nativeSource, { get: () => ({ rate: 7 }) },
      (_dir, file = 'custom-ui.js') => { const p = join(uiData,file); return existsSync(p) ? readFileSync(p,'utf8') : ''; }, () => 'probe();', () => 'probe();', 0);
    writeFileSync(jsPath, 'globalThis.fixtureJsFresh = true');
    if (!nativeCssMode) writeFileSync(cssPath, 'body{--fixture-css-fresh:1}');
    ui.broadcastCustomUi('fixture');
    if (!nativeCssMode) ui.broadcastCustomCss(opts());
    await client.customDocumentJob;
    assert.equal(scripts.size, 1);
    assert.match(scripts.get(id), /fixtureJsFresh/);
    if (!nativeCssMode) assert.match(scripts.get(id), /fixture-css-fresh/);
    enabled = false;
    ui.syncCustomUiEnabled({ enabled: true }, opts());
    await client.customDocumentJob;
    assert.equal(scripts.size, 1);
    assert.doesNotMatch(scripts.get(id), /fixtureJsFresh|fixture-css-fresh/);
    rmSync(jsPath);
    if (!nativeCssMode) rmSync(cssPath);
    enabled = true;
    ui.syncCustomUiEnabled({ enabled: false }, opts());
    await client.customDocumentJob;
    assert.doesNotMatch(scripts.get(id), /fixtureJsFresh|fixture-css-fresh/);
    assert.equal(broadcasts.length, nativeCssMode ? 3 : 6);
    for (const expression of broadcasts) {
      const win = {}; win.top = win;
      runInNewContext(expression, { window: win, probe: () => assert.fail('未安装宿主时不能执行') });
      runInNewContext(expression, { window: { top: win }, __agyPowertools: {}, probe: () => assert.fail('iframe 不能执行') });
      let runs = 0;
      runInNewContext(expression, { window: win, __agyPowertools: {}, location: { origin: 'https://unrelated.test' }, probe: () => assert.fail('不同来源的顶层宿主不能执行') });
      runInNewContext(expression, { window: win, __agyPowertools: {}, location: { origin: client.origin }, probe: () => runs++ });
      assert.equal(runs, 1);
    }
  } else {
    assert(existsSync(join(plugin, 'lib/companion-mods.mjs')), 'companion-mods.mjs 应存在于解耦后的基线中');
  }

  const { createExternalAgentService } = await load('external-agent.mjs');
  const lockPath = join(plugin, 'lib/agy-worker-status-lock.mjs');
  if (existsSync(lockPath)) {
    const race = join(sandbox, 'race');
    const dir = join(race, 'external-workers');
    const sessions = join(dir, 'sessions');
    mkdirSync(sessions, { recursive: true });
    const snap = join(dir, 'live-status.json'), file = join(sessions, 'resumed.json');
    writeFileSync(snap, JSON.stringify({ active: [], recent: [{ sessionId: 'resumed', status: 'completed' }] }));
    writeFileSync(file, 'old');
    const lock = pathToFileURL(lockPath).href;
    const child = spawn(process.execPath, ['--input-type=module', '-e', `import { withWorkerStatusLock } from ${JSON.stringify(lock)};
      import {writeFileSync} from 'node:fs';
      withWorkerStatusLock(${JSON.stringify(race)}, () => {
        console.log('locked');
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
        writeFileSync(${JSON.stringify(snap)}, JSON.stringify({active:[{sessionId:'resumed',status:'running',pid:${process.pid}}],recent:[]}));
        writeFileSync(${JSON.stringify(file)},'resumed');
      });`], { stdio: ['ignore', 'pipe', 'inherit'] });
    const exited = once(child, 'exit');
    try {
      const [chunk] = await Promise.race([once(child.stdout, 'data'), exited.then(() => { throw Error('锁测试子进程提前退出'); })]);
      assert.match(String(chunk), /locked/);
      const result = createExternalAgentService({ dataDir: race }).clearRecentWorkers();
      assert.equal(result.ok, true);
      assert.deepEqual(result.active.map(r => r.sessionId), ['resumed']);
      assert.equal(readFileSync(file, 'utf8'), 'resumed');
      assert.equal((await exited)[0], 0);
    } finally {
      if (child.exitCode === null) child.kill();
      await exited;
    }

    const previous = { sessionId: 'resumed', backend: 'api', target: 'mock::test', cwd: sandbox,
      status: 'completed', updatedAt: 10, turns: [{ finalText: 'old turn' }] };
    const latest = { ...previous, turns: [{ finalText: 'concurrent result' }] };
    const finished = { active: [], recent: [{ sessionId: 'resumed', status: 'completed' }] };
    writeFileSync(file, JSON.stringify(previous));
    writeFileSync(snap, JSON.stringify(finished));
    let advanced = false;
    const competingService = createExternalAgentService({ dataDir: race, now() {
      // 在续跑已读取旧会话、但尚未注册时，让另一进程提交更新。
      if (!advanced) {
        advanced = true;
        execFileSync(process.execPath, ['--input-type=module', '-e', `import { withWorkerStatusLock } from ${JSON.stringify(lock)};
          import { writeFileSync } from 'node:fs';
          withWorkerStatusLock(${JSON.stringify(race)}, () => writeFileSync(${JSON.stringify(file)}, ${JSON.stringify(JSON.stringify(latest))}));`]);
      }
      return 20;
    }, completeAgentTurnFn: () => assert.fail('版本冲突不得调用模型') });
    const conflict = await competingService.continueWorker({ sessionId: 'resumed', prompt: 'continue', ignoreDisabled: true });
    assert.equal(advanced, true);
    assert.equal(conflict.code, 'session-version-conflict');
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), latest);
    assert.deepEqual(JSON.parse(readFileSync(snap, 'utf8')), finished);
  }

  if (!existsSync(join(plugin, 'lib/external-compaction.mjs'))) {
    const { createContextProjection } = await load('agy-external-compaction.mjs');
    const messages = [{ role: 'user', content: 'first' }, { role: 'assistant', content: 'old history' },
      { role: 'assistant', content: 'recent one' }, { role: 'assistant', content: 'recent two' }, { role: 'user', content: 'continue' }];
    for (const [failure, expectedCode, force, tokens] of [
      ['provider', null, false, 8000], ['empty', null, false, 8000],
      ['provider', 'PROVIDER_ERROR', false, 9100], ['empty', 'CONTEXT_COMPACTION_FAILED', true, 8000],
      ['cancel', 'ABORT_ERR', false, 8000], ['deadline', 'TIMEOUT', false, 8000]
    ]) {
      let attempts = 0, now = 0;
      const projection = createContextProjection({ messages, repair() {}, getWindow: () => ({ maxTokens: 10000, limitKind: 'total' }),
        estimate: view => view.some(m => m.content === 'old history') ? tokens : 1000,
        onStart() {}, onCommit: () => assert.fail('失败摘要不可提交'), now: () => now, deadline: 10,
        async summarize() {
          attempts++;
          if (failure === 'empty') return '  ';
          if (failure === 'deadline') now = 10;
          const code = { provider: 'PROVIDER_ERROR', cancel: 'ABORT_ERR', deadline: 'TIMEOUT' }[failure];
          throw Object.assign(new Error(failure), { code });
        } });
      if (expectedCode) await assert.rejects(projection.prepare(1, force), { code: expectedCode });
      else assert.deepEqual((await projection.prepare(1, force)).messages, messages);
      assert.equal(attempts, 1);
      assert.equal(projection.workingContext, null);
    }
  }
}
