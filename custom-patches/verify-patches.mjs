import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, readdirSync, mkdtempSync, mkdirSync, rmSync, cpSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { Script, runInNewContext } from 'node:vm';
import { verifyReview } from './tests/review-regressions.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { applyCustomPatches, refreshReceipt } from './apply-custom-patches.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const installed = resolve(here, '../../../../config/plugins/agy-powertools');
const repo = resolve(here, '../../../scratch/agy-powertools-beta12-swarm');
const sandbox = mkdtempSync(join(tmpdir(), 'agy-patch-verify-'));
const plugin = join(sandbox, 'plugin');
const fingerprint = root => Object.fromEntries(readdirSync(root, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => {
  const path = join(e.parentPath, e.name);
  return [path.slice(root.length + 1), createHash('sha256').update(readFileSync(path)).digest('hex')];
}));
const original = existsSync(installed) ? fingerprint(installed) : null;
const load = name => import(pathToFileURL(join(plugin, 'lib', name)).href);
try {
  if (process.argv[2]) {
    const srcRoot = resolve(process.argv[2]);
    cpSync(srcRoot, plugin, {
      recursive: true,
      filter: src => {
        const rel = relative(srcRoot, src).replaceAll('\\', '/');
        return !/^(?:\.git|node_modules|dist)(?:\/|$)/.test(rel);
      }
    });
  } else {
    const archive = join(sandbox, 'baseline.tar');
    execFileSync('git', ['-C', repo, 'archive', '-o', archive, '5c0c4df']);
    mkdirSync(plugin);
    execFileSync('tar', ['-xf', archive, '-C', plugin]);
  }
  const version = JSON.parse(readFileSync(join(plugin, 'package.json'))).version;
  const baselineHadModelsCache = readFileSync(join(plugin, 'lib/codex-bridge.mjs'), 'utf8').includes('models_cache.json');
  mkdirSync(join(plugin, 'tests'), { recursive: true });
  const receiptPath = join(plugin, '.agy-install.json');
  writeFileSync(receiptPath, JSON.stringify({ files: [{ path: 'lib/lifecycle.mjs', sha256: 'old' }] }));
  const beforePreview = fingerprint(plugin);
  function cli(mode) {
    return JSON.parse(execFileSync(process.execPath, [join(here, 'apply-custom-patches.mjs'), mode, plugin], { encoding: 'utf8' }));
  }
  const preview = cli('--dry-run');
  const totalModules = Object.keys(preview.results).length;
  assert.equal(preview.summary.skipped, 0);
  assert.equal(preview.summary.error, 0);
  assert.equal(preview.summary.applied + preview.summary.superseded, totalModules);
  assert.deepEqual(preview.needsAdaptation, []);
  assert.deepEqual(fingerprint(plugin), beforePreview);
  const first = await applyCustomPatches(plugin, { version });
  assert.deepEqual(first.needsAdaptation, []);
  assert.equal(first.summary.skipped, 0);
  assert.equal(first.summary.error, 0);
  assert.equal(first.summary.applied, preview.summary.applied);
  assert.equal(first.summary.superseded, preview.summary.superseded);
  const bytes = fingerprint(plugin);
  const second = await applyCustomPatches(plugin, { version });
  assert.equal(second.summary['already-present'], first.summary.applied);
  assert.equal(second.summary.superseded, first.summary.superseded);
  assert.deepEqual(fingerprint(plugin), bytes);
  for (const file of Object.values(first.results).flatMap(r => r.changedFiles || [])) {
    if (/\.m?js$/.test(file)) execFileSync(process.execPath, ['--check', join(plugin, file)]);
    assert(!readFileSync(join(plugin, file), 'utf8').includes('\u00b7'), file);
  }
  const receipt = { files: [{ path: 'lib/lifecycle.mjs', sha256: 'old' }] };
  refreshReceipt(receipt, plugin, first.addedFiles);
  assert.equal(receipt.files.length, 1 + first.addedFiles.length);
  assert.equal(cli('--apply').summary['already-present'], first.summary.applied);
  assert.deepEqual(JSON.parse(readFileSync(receiptPath, 'utf8')), receipt);
  const afterReceipt = fingerprint(plugin);
  assert.deepEqual(cli('--apply').needsAdaptation, []);
  assert.deepEqual(fingerprint(plugin), afterReceipt);
  const mcpMod = await import(pathToFileURL(join(plugin, 'scripts/external-agent-mcp.mjs')).href);
  const runTool = mcpMod.TOOLS?.find(t => t.name === 'external_worker_run');
  assert(runTool?.inputSchema?.properties?.contextWindow, 'MCP external_worker_run 缺少 contextWindow 参数');
  const pkg = await load('package.mjs');
  assert(pkg.safePackagePath('future-folder/manifest.json'));
  assert(!pkg.safePackagePath('future-folder/../manifest.json'));
  const required = /\brequired\s*=\s*\[[\s\S]*?\]/.exec(readFileSync(join(plugin, 'lib/package.mjs'), 'utf8'))?.[0];
  assert(required && !/agy-model-context|agy-external-compaction|custom-patch/.test(required));
  const bridge = await load('codex-bridge.mjs');
  if (first.results['06-subagent-context-window-and-compaction.mjs']?.files?.find(f => f.file === 'lib/codex-bridge.mjs')?.status === 'superseded') {
    const modelCtx = await load('model-context.mjs');
    for (const model of ['gpt-6.2-sol', 'gpt-5.4']) assert.equal(modelCtx.estimateModelContextWindow(model), 1_000_000);
    assert.equal(modelCtx.estimateModelContextWindow('gpt-5.3'), 400_000);
    assert(bridge.inferContextWindowLimit('gpt-5.4') > 0);
  } else {
    for (const model of ['gpt-6.2-sol', 'gpt-5.4']) assert.equal(bridge.inferContextWindowLimit(model), 1_000_000);
    assert.equal(bridge.inferContextWindowLimit('gpt-5.3'), 400_000);
  }
  const regression = ['context.test.mjs', 'session-parser.test.mjs', 'compact-ui.test.mjs'];
  for (const file of regression) cpSync(join(here, 'tests', file), join(plugin, 'tests', file));
  execFileSync(process.execPath, ['--test', ...regression.map(f => `tests/${f}`)], { cwd: plugin, stdio: 'inherit' });
  const { createExternalAgentService, runDirectWorker } = await load('external-agent.mjs');
  const dataDir = join(sandbox, 'data');
  const agentCode = readFileSync(join(plugin, 'lib/external-agent.mjs'), 'utf8');
  const hasLiveStatusDir = agentCode.includes('function liveStatusDirPath(')
    || (agentCode.includes("from './external-worker-store.mjs'") && agentCode.includes('liveStatusDirPath'));
  const workerDir = join(dataDir, 'external-workers');
  const sessions = join(workerDir, 'sessions');
  mkdirSync(sessions, { recursive: true });
  const service = createExternalAgentService({ dataDir });
  const liveHolder = spawn(process.execPath, ['-e', 'setInterval(() => {}, 60000)'], { stdio: 'ignore' });
  try {
    const dead = { sessionId: 'dead1', status: 'running', pid: 2147483647 };
    const alive = { sessionId: 'live1', status: 'running', pid: liveHolder.pid };
    for (const record of [dead, alive]) writeFileSync(join(sessions, record.sessionId + '.json'), JSON.stringify(record));
    if (hasLiveStatusDir) {
      const liveDir = join(workerDir, 'live-status');
      mkdirSync(liveDir, { recursive: true });
      writeFileSync(join(liveDir, 'dead1.json'), JSON.stringify({ updatedAt: Date.now(), record: { ...dead, status: 'completed' } }));
      writeFileSync(join(liveDir, 'live1.json'), JSON.stringify({ updatedAt: Date.now(), record: alive }));
      const clear = service.clearRecentWorkers();
      assert.equal(clear.ok, true);
      assert.deepEqual(clear.active.map(r => r.sessionId), ['live1']);
      assert.deepEqual(readdirSync(sessions), ['live1.json']);
    } else {
      const live = join(workerDir, 'live-status.json');
      writeFileSync(live, '{');
      assert.equal(service.clearRecentWorkers().ok, false);
      assert.equal(readdirSync(sessions).length, 2);
      writeFileSync(live, JSON.stringify({ active: [dead, alive], recent: [] }));
      const clear = service.clearRecentWorkers();
      assert.equal(clear.ok, true);
      assert.deepEqual(clear.active.map(r => r.sessionId), ['live1']);
      assert.deepEqual(readdirSync(sessions), ['live1.json']);
    }
  } finally {
    liveHolder.kill();
  }
  const common = { target: 'mock::gpt-5.4', prompt: 'hello', cwd: sandbox, dataDir, sessionId: 'test-window',
    providerStore: { resolveModel: () => ({ ok: true, model: 'gpt-5.4', protocol: 'openai' }) },
    completeAgentTurnFn: async () => ({ ok: true, text: 'done', usage: { inputTokens: 256000, outputTokens: 8 } }) };
  const direct = await runDirectWorker({ ...common, contextWindow: '512k' });
  assert.equal(direct.contextWindow.maxTokens, 512000);
  assert.equal(direct.contextWindow.usedPercent, 50);
  const record = () => JSON.parse(readFileSync(join(sessions, 'test-window.json'), 'utf8'));
  assert.equal(record().requestedContextWindow, 512000);
  const inherited = await runDirectWorker({ ...common, resumeSession: record() });
  assert.equal(inherited.contextWindow.maxTokens, 512000);
  const reset = await runDirectWorker({ ...common, resumeSession: record(), contextWindow: 0 });
  assert.equal(reset.contextWindow.maxTokens, 1_000_000);
  assert.equal(record().requestedContextWindow, null);
  const { nativeSource } = await load('native-host.mjs');
  const hostCode = readFileSync(join(plugin, 'lib/native-host.mjs'), 'utf8');
  const nativeCssMode = !hostCode.includes('/* __AGY_CUSTOM_CSS_V1__ */');
  if (!nativeCssMode) {
    const realCss = '/* regression fixture */\n.agy-row-actions [data-testid="conversation-archive-button"]{display:none!important}\n';
    const cssPath = join(dataDir, 'custom.css');
    const nodes = new Map();
    const document = { getElementById: id => nodes.get(id), head: { appendChild: node => nodes.set(node.id, node) }, createElement: () => ({ remove() { nodes.delete(this.id); } }) };
    function applyCss(enabled) {
      const source = nativeSource('http://localhost', [], { dataDir, settingsObj: { enabled, language: 'zh-CN' }, fxRate: 7 });
      new Script(source);
      const expression = /\(contents => \{[\s\S]+?\n  \}\)\([^\n]+?\);/.exec(source)?.[0];
      assert(expression, '启动载荷缺少 CSS 注入函数');
      runInNewContext(expression, { document });
    }
    writeFileSync(cssPath, realCss);
    applyCss(true);
    assert.equal(nodes.get('agy-custom-css-style').textContent, realCss);
    writeFileSync(cssPath, 'body{color:red}');
    applyCss(true);
    assert.equal(nodes.size, 1);
    assert.equal(nodes.get('agy-custom-css-style').textContent, 'body{color:red}');
    applyCss(false);
    assert.equal(nodes.size, 0);
    writeFileSync(cssPath, 'x'.repeat(256 * 1024 + 1));
    applyCss(true);
    assert.equal(nodes.size, 0);
  } else if (first.results['02-custom-ui-and-css-loader.mjs']?.status !== 'superseded') {
    const jsFixture = 'globalThis.__agyFixtureCustomUi = 1;';
    writeFileSync(join(dataDir, 'custom-ui.js'), jsFixture);
    const source = nativeSource('http://localhost', [], { dataDir, settingsObj: { enabled: true, language: 'zh-CN' }, fxRate: 7 });
    new Script(source);
    assert(source.includes('__agyFixtureCustomUi'), '原生 CSS 模式下应继续注入 custom-ui.js');
  } else {
    const source = nativeSource('http://localhost', [], { dataDir, settingsObj: { enabled: true, language: 'zh-CN' }, fxRate: 7 });
    new Script(source);
  }
  let summarized = 0;
  const history = [{ role: 'user', content: 'initial' }, { role: 'assistant', content: 'long '.repeat(3500) },
    { role: 'user', content: 'middle' }, { role: 'assistant', content: 'mid reply' },
    { role: 'user', content: 'recent' }, { role: 'assistant', content: 'recent reply' }];
  await runDirectWorker({ ...common, contextWindow: 8192, resumeSession: { sessionId: 'test-window', messages: history },
    completeAgentTurnFn: async opts => {
      if (!opts.tools.length) { summarized++; return { ok: true, text: 'Summary of old material.', usage: { inputTokens: 20, outputTokens: 4, cachedInputTokens: 3 } }; }
      assert(opts.messages.some(m => m.content.includes('Historical handoff')));
      assert(!opts.messages.some(m => m.content.length > 10000));
      return { ok: true, text: 'done', usage: { inputTokens: 2000, outputTokens: 8 } };
    } });
  assert(summarized > 0);
  const compactUsage = { inputTokens: summarized * 20, outputTokens: summarized * 4, cachedInputTokens: summarized * 3, totalTokens: summarized * 24 };
  assert.deepEqual(record().compactionUsage, compactUsage);
  assert.deepEqual(record().turns.at(-1).compactionUsage, compactUsage);
  const nativeCompaction = first.results['06-subagent-context-window-and-compaction.mjs']?.files?.find(f => f.file === 'lib/external-agent.mjs')?.status === 'superseded';
  const expectedTurnUsage = nativeCompaction
    ? { inputTokens: 2000, outputTokens: 8, cachedInputTokens: 0, totalTokens: 2008 }
    : { ...compactUsage, inputTokens: compactUsage.inputTokens + 2000, outputTokens: compactUsage.outputTokens + 8, totalTokens: compactUsage.totalTokens + 2008 };
  for (const usage of [record().usage, record().turns.at(-1).usage]) assert.deepEqual(usage, expectedTurnUsage);
  assert(record().workingContext?.sourceHash);
  assert(record().messages.some(m => m.content.length > 10000));
  const exceeds = { code: 'CONTEXT_WINDOW_EXCEEDS_MODEL_LIMIT' };
  if (!nativeCompaction) {
    await assert.rejects(runDirectWorker({ ...common, contextWindow: '2m' }), exceeds);
    let catalogReads = 0;
    await assert.rejects(runDirectWorker({ ...common, contextWindow: '512k',
      providerStore: { resolveModel: () => ({ ok: true, model: 'gpt-5.4', protocol: 'openai', baseUrl: 'https://example.test/v1', apiKey: 'fixture-key' }) },
      fetcher: async url => {
        assert.equal(url, 'https://example.test/v1/models');
        catalogReads++;
        return Response.json({ data: [{ id: 'gpt-5.4', context_length: 400000 }] });
      }, completeAgentTurnFn: () => assert.fail('目录拒绝后不得调用模型') }), exceeds);
    assert.equal(catalogReads, 1);
  } else {
    const customHigh = await runDirectWorker({ ...common, contextWindow: '2m' });
    assert.equal(customHigh.contextWindow.maxTokens, 2_000_000);
  }
  const codexHome = join(sandbox, 'codex-home');
  const rolloutDir = join(codexHome, 'sessions', '2026', '01', '01');
  mkdirSync(rolloutDir, { recursive: true });
  const threadId = '12345678-1234-1234-1234-123456789abc';
  writeFileSync(join(rolloutDir, `rollout-${threadId}.jsonl`), JSON.stringify({ type: 'token_count', info: { model_context_window: 400000, last_token_usage: { input_tokens: 100 } } }) + '\n');
  assert.equal(bridge.readCodexRolloutContext({ threadId, codexHome }).maxTokens, 400000);
  if (first.results['06-subagent-context-window-and-compaction.mjs']?.files?.find(f => f.file === 'lib/codex-bridge.mjs')?.status !== 'superseded') {
    await assert.rejects(bridge.runCodexExec({ binPath: 'codex', prompt: 'fixture', cwd: sandbox, codexHome, sessionId: threadId,
      model: 'gpt-5.4', requestedContextWindow: 512000, spawnFn: () => assert.fail('rollout 拒绝后不得启动进程') }), exceeds);
  }
  await assert.rejects(runDirectWorker({ ...common, contextWindow: '512k', providerStore: { resolveModel: () => ({ ok: true, model: 'gpt-5.4', protocol: 'openai', contextWindow: 400000, modelMeta: { contextWindow: 400000 } }) } }), exceeds);
  if (!nativeCompaction) {
    await assert.rejects(runDirectWorker({ ...common, contextWindow: '512k', completeAgentTurnFn: async () => ({ ok: true, text: 'done', contextWindow: 400000 }) }), exceeds);
  }
  const { createContextProjection } = await load(nativeCompaction ? 'external-compaction.mjs' : 'agy-external-compaction.mjs');
  for (const [tokens, force, shouldFail] of [[nativeCompaction ? 5000 : 8000, false, false], [9100, false, true], [8000, true, true]]) {
    const messages = [{ role: 'user', content: 'first long prompt' }];
    const projection = createContextProjection({ messages, repair() {}, estimate: () => tokens, getWindow: () => ({ maxTokens: 10000, limitKind: 'total' }), summarize: () => assert.fail('无历史时不应发摘要请求') });
    if (shouldFail) await assert.rejects(projection.prepare(1, force), { code: 'CONTEXT_UNCOMPACTABLE' });
    else assert.deepEqual((await projection.prepare(1, force)).messages, messages);
  }
  // 校验补丁 08-11 关键能力与特征
  const launcherCode = readFileSync(join(plugin, 'lib/launcher.mjs'), 'utf8');
  assert(launcherCode.includes('__AGY_WINDOWS_SILENT_RELAUNCH_V2__'), '缺少补丁 08 V2 marker');
  assert(
    launcherCode.includes("'wmi-node-worker'")
      && launcherCode.includes('ShowWindow=[uint16]0')
      && launcherCode.includes("'-InputFormat', 'None'")
      && launcherCode.includes('{ detached: false }'),
    '缺少 WMI 无窗启动链路或 CREATE_NO_WINDOW 参数'
  );
  assert(launcherCode.includes("'node-worker'") && launcherCode.includes("'explorer-cmd'"), '缺少 explorer-cmd / node-worker 回退链');
  const wmiPos = launcherCode.indexOf("choices.push(['wmi-node-worker'");
  const explorerPos = launcherCode.indexOf("choices.push(['explorer-cmd'", wmiPos);
  const workerPos = launcherCode.indexOf("choices.push(['node-worker'", explorerPos);
  assert(wmiPos > 0 && explorerPos > wmiPos && workerPos > explorerPos, '重启回退顺序应为 wmi-node-worker -> explorer-cmd -> node-worker');

  const modelCtxMod = await load('model-context.mjs');
  assert.equal(modelCtxMod.estimateModelContextWindow('deepseek-v4.1-flash'), 1_000_000, 'DeepSeek V4 上下文估算应为 1M');
  const extAgentMod = await load('external-agent.mjs');
  assert.equal(extAgentMod.DEFAULT_WORKER_TIMEOUT_MS, 0, 'DEFAULT_WORKER_TIMEOUT_MS 应默认无总超时上限');
  const storeCode = existsSync(join(plugin, 'lib/external-worker-store.mjs')) ? readFileSync(join(plugin, 'lib/external-worker-store.mjs'), 'utf8') : '';
  assert.match(agentCode + '\n' + storeCode, /\bexport const DEFAULT_MAX_STEPS\s*=\s*0\s*;|DEFAULT_MAX_STEPS\s*=\s*0\s*;/);
  assert.doesNotMatch(agentCode + '\n' + storeCode, /\bHARD_MAX_STEPS\b/);

  const aiProviderCode = readFileSync(join(plugin, 'lib/ai-provider.mjs'), 'utf8');
  const codexBridgeCode = readFileSync(join(plugin, 'lib/codex-bridge.mjs'), 'utf8');
  assert(aiProviderCode.includes('generationDurationMs') && aiProviderCode.includes('speedTps'), 'ai-provider 应保留解码计时与吞吐字段');
  assert(codexBridgeCode.includes('generationDuration') || codexBridgeCode.includes('generationDurationAt'), 'codex-bridge 应保留排除本地工具耗时的解码计时');
  if (baselineHadModelsCache) assert(codexBridgeCode.includes('models_cache.json'), 'codex-bridge 不得丢失 beta.7 的 models_cache.json 特性');

  const nativeStop = mcpMod.TOOLS.some(t => t.name === 'external_stop_worker');
  assert.equal(mcpMod.TOOLS.some(t => t.name === 'external_worker_abort'), !nativeStop);
  const runProps = runTool?.inputSchema?.properties || {};
  assert(runProps.contextWindow, 'MCP external_worker_run 缺少参数: contextWindow');
  if (runProps.notifyOnComplete) {
    for (const key of ['waitOnly', 'batchId', 'notifyOnComplete']) {
      assert(runProps[key], `MCP external_worker_run 缺少上游反应式唤醒参数: ${key}`);
    }
  } else {
    for (const key of ['runId', 'abort', 'wakeParentOnFinish', 'wakeMode']) {
      assert(runProps[key], `MCP external_worker_run 缺少参数: ${key}`);
    }
  }
  assert.equal(typeof service.abortWorker, 'function', 'service 应导出 abortWorker');
  const mcpCode = readFileSync(join(plugin, 'scripts/external-agent-mcp.mjs'), 'utf8');

  // 校验补丁 12 外部蜂群融合关键产物与无损升级约束
  assert(!/external-swarm|native-swarm-bridge/.test(required), 'lib/package.mjs required 数组不得包含补丁 12 新增文件');
  const swarmMod = await load('external-swarm.mjs');
  assert.equal(typeof swarmMod.createExternalSwarmService, 'function', 'lib/external-swarm.mjs 应导出 createExternalSwarmService');
  assert.equal(swarmMod.EXTERNAL_SWARM_TOOL_DEFINITION?.name, 'external_swarm', 'lib/external-swarm.mjs 应导出 external_swarm 工具定义');
  assert.equal(typeof extAgentMod.abortWorker, 'function', 'lib/external-agent.mjs 应导出顶层 abortWorker');
  const swarmData = join(sandbox, 'swarm-settings');
  mkdirSync(swarmData, { recursive: true });
  const server = mcpMod.createExternalAgentMcpServer({ dataDir: swarmData, service });
  assert(!server.tools.some(t => t.name === 'external_swarm'));
  writeFileSync(join(swarmData, 'settings.json'), JSON.stringify({ externalSubagents: true, externalSwarmBridge: true }));
  assert.equal(server.tools.filter(t => t.name === 'external_swarm').length, 1);
  const hostMod = await load('native-host.mjs');
  assert.equal(typeof hostMod.swarmBridgeSource, 'function', 'lib/native-host.mjs 应导出 swarmBridgeSource');
  assert(hostMod.swarmBridgeSource().includes('__agySwarmRpc'), 'swarmBridgeSource 应加载 native-swarm-bridge.js');
  assert(hostCode.includes('__agySwarmRpc') && hostCode.includes('createExternalSwarmService'), 'lib/native-host.mjs 应挂载蜂群守护与 RPC');
  const nativeUiCode = readFileSync(join(plugin, 'lib/native-ui.js'), 'utf8');
  assert(nativeUiCode.includes('__agyPowertoolsOpenExternalWorker'), 'lib/native-ui.js 应暴露 __agyPowertoolsOpenExternalWorker');
  const nativePanelsCode = readFileSync(join(plugin, 'lib/native-panels.js'), 'utf8');
  assert(nativePanelsCode.includes('.pt-ext-swarm-pill') && nativePanelsCode.includes('agy-subws-swarm-badge'), 'lib/native-panels.js 应包含蜂群徽章渲染');
  const skillCode = readFileSync(join(plugin, 'skills/external-subagent/SKILL.md'), 'utf8');
  assert(skillCode.includes('external_swarm'), 'SKILL.md 应包含 external_swarm 说明');
  for (const swarmFile of ['lib/external-swarm.mjs', 'lib/native-swarm-bridge.js']) {
    assert.doesNotMatch(readFileSync(join(plugin, swarmFile), 'utf8'), /[\u00B7\u2022\u2027\u30FB]/, `${swarmFile} 不得包含禁用中点字符`);
  }
  assert(agentCode.includes('MAX_SEARCH_FILE_BYTES = 4 * 1024 * 1024'), '补丁 12 应将 search_files 单文件上限提升至 4MiB');
  assert(hostCode.includes('extractSwarmIdFromUrl') && hostCode.includes('{ ...params, action }'), '补丁 12 应包含 iframe 会话绑定与 RPC 动作防覆盖加固');

  // 校验补丁 13 (v2.38 左侧栏横向挤压、大文件非媒体透传、语音听写 aicode 作用域与残留令牌清理)
  const p13Files = Object.fromEntries((first.results['13-v238-sidebar-drop-dictation-fix.mjs']?.files || []).map(f => [f.file, f.status]));
  assert(
    (nativeUiCode.includes('resolveSidebarNavSlot') && nativeUiCode.includes('nativeHandlesNonMediaOversized'))
      || (nativeUiCode.includes('sidebar-navigation-items') && nativeUiCode.includes('composerCanReadLocalPaths')),
    'lib/native-ui.js 应包含补丁 13 或上游原生的侧栏定位与大文件透传修复'
  );
  const sidebarMonCode = readFileSync(join(plugin, 'lib/native-sidebar-monitor.js'), 'utf8');
  if (first.results['13-v238-sidebar-drop-dictation-fix.mjs']?.status !== 'superseded') {
    assert(sidebarMonCode.includes('max-width:100%'), 'lib/native-sidebar-monitor.js 应约束 .pt-run-group 最大宽度');
  }
  const composerDropMod = await load('native-composer-drop.mjs');
  assert.equal(typeof composerDropMod.isComposerMediaFile, 'function', 'lib/native-composer-drop.mjs 应导出 isComposerMediaFile');
  assert.equal(composerDropMod.isComposerMediaFile({ name: 'clip.mp4', type: 'video/mp4' }), true);
  assert.equal(composerDropMod.isComposerMediaFile({ name: 'bundle.zip', type: 'application/zip' }), false);
  const nativeClientCode = readFileSync(join(plugin, 'lib/native-client.js'), 'utf8');
  assert(nativeClientCode.includes('https://www.googleapis.com/auth/aicode') && nativeClientCode.includes('composerCanReadLocalPaths'), 'lib/native-client.js 应包含 aicode 作用域与 composerCanReadLocalPaths');
  const rwMod = await load('relaunch-worker.mjs');
  const rwCode = readFileSync(join(plugin, 'lib/relaunch-worker.mjs'), 'utf8');
  if (first.results['13-v238-sidebar-drop-dictation-fix.mjs']?.status === 'superseded' || p13Files['lib/relaunch-worker.mjs'] === 'superseded') {
    assert(rwCode.includes('clearDictationToken'), 'lib/relaunch-worker.mjs 应包含原生 clearDictationToken 清理');
  } else {
    assert.equal(typeof rwMod.resolveSwitchStandaloneTokenPath, 'function', 'lib/relaunch-worker.mjs 应导出 resolveSwitchStandaloneTokenPath');
  }
  const accountsCode = readFileSync(join(plugin, 'lib/accounts.mjs'), 'utf8');
  assert(
    (accountsCode.includes('missingAiCodeScope') && accountsCode.includes('clearStandaloneTokenPath'))
      || accountsCode.includes('clearStandaloneDictationToken'),
    'lib/accounts.mjs 应包含语音听写残留令牌清理逻辑'
  );

  // 校验补丁 14 (仅在未退役解耦至伴生插件时校验)
  const vaultCode = readFileSync(join(plugin, 'lib/credential-vault.mjs'), 'utf8');
  if (first.results['14-rt-account-import.mjs']?.status !== 'superseded') {
    assert(vaultCode.includes('function writeSavedEnvelope(') && vaultCode.includes('writeSavedEnvelope,'), 'lib/credential-vault.mjs 应导出 writeSavedEnvelope');
    const accountsMod = await load('accounts.mjs');
    assert.equal(typeof accountsMod.parseRefreshTokenInput, 'function', 'lib/accounts.mjs 应导出 parseRefreshTokenInput');
    assert.equal(accountsMod.parseRefreshTokenInput('1//verify-patch14-rt-token').refreshToken, '1//verify-patch14-rt-token');
    assert.equal(accountsMod.parseRefreshTokenInput(JSON.stringify({ token: { refresh_token: '1//json-rt-123456' }, id_token_email: 'Test@Example.com' })).email, 'test@example.com');
    assert(accountsCode.includes('async importRefreshToken(') && accountsCode.includes('normalizeLoginMethod'), 'lib/accounts.mjs 应包含 importRefreshToken 与 loginMethod 持久化');
    assert(hostCode.includes("request.method === 'accounts.importRefreshToken'"), 'lib/native-host.mjs 应挂载 accounts.importRefreshToken RPC');
    assert(nativeUiCode.includes('importAccountRefreshToken') && nativeUiCode.includes("'accounts.importRefreshToken'"), 'lib/native-ui.js 应暴露 importAccountRefreshToken 与 90s 超时白名单');
    assert(
      nativePanelsCode.includes('agy-add-account-tab-rt')
        && nativePanelsCode.includes('agy-add-account-rt-voice-notice')
        && nativePanelsCode.includes('agy-account-login-method'),
      'lib/native-panels.js 应包含 RT 导入选项卡、aicode 语音提示与登录方式徽章'
    );
  }
  for (const lang of ['de', 'es', 'fr', 'ja', 'ko', 'pt-BR', 'ru', 'th', 'tr', 'vi']) {
    const locPath = join(plugin, `lib/locales/${lang}.mjs`);
    const locCode = readFileSync(locPath, 'utf8');
    if (first.results['14-rt-account-import.mjs']?.status !== 'superseded') {
      assert(locCode.includes('"Import RT credentials"') && locCode.includes('"Signed in via Google OAuth"'), `lib/locales/${lang}.mjs 缺少补丁 14 语言条目`);
    }
    if (first.results['15-v238-native-menu-and-settings-i18n.mjs']?.status !== 'superseded') {
      assert(locCode.includes('"Hide Seasonal Touches"') && locCode.includes('"Use full Git clones for Best of N"'), `lib/locales/${lang}.mjs 缺少补丁 15 语言条目`);
    }
    assert(locCode.includes('"Account recovery"') && locCode.includes('"Saved local accounts"') && locCode.includes('"Pause auto-switch"'), `lib/locales/${lang}.mjs 缺少补丁 16 语言条目`);
    assert(locCode.includes('"Native /swarm bridge & auto-wake (Experimental)"'), `lib/locales/${lang}.mjs 缺少补丁 17 语言条目`);
    if (first.results['18-local-telemetry-reminder.mjs']?.status !== 'superseded') {
      assert(locCode.includes('"Privacy reminder: Telemetry is still enabled"') && locCode.includes('"Telemetry ON"'), `lib/locales/${lang}.mjs 缺少补丁 18 语言条目`);
    }
    assert.doesNotMatch(locCode, /[\u00B7\u2022\u2027\u30FB]/, `lib/locales/${lang}.mjs 不得包含禁用中点字符`);
  }

  // 校验补丁 15 (仅在未上游化退役时校验)
  if (first.results['15-v238-native-menu-and-settings-i18n.mjs']?.status !== 'superseded') {
    const bindingsCode = readFileSync(join(plugin, 'lib/native-bindings.js'), 'utf8');
    assert(bindingsCode.includes("findOptional('nativeContextMenu'") && bindingsCode.includes('nativeContextMenu:names.nativeContextMenu'), 'lib/native-bindings.js 应绑定并暴露 nativeContextMenu');
    assert(nativeClientCode.includes('function installNativeContextMenuHook(') && nativeClientCode.includes('function translateNativeMenuItems('), 'lib/native-client.js 应包裹并还原 nativeContextMenu');
    const i18nCode = readFileSync(join(plugin, 'lib/native-i18n.js'), 'utf8');
    assert(i18nCode.includes("'Hide Seasonal Touches'") && i18nCode.includes("'Use full Git clones for Best of N'") && i18nCode.includes("'Side Panel Preview (Default)'"), 'lib/native-i18n.js 应包含 v2.38 链接菜单、悬浮提示与设置词条');
    assert(!i18nCode.includes("['Hide snow',") && !i18nCode.includes("['Open IDE',"), 'lib/native-i18n.js 不得翻译 Hide snow 或 Open IDE');
  }

  // 校验补丁 16 (JWT id_token 凭据邮箱兜底解码 + 外层登录页状态与一键还原悬浮栏)
  const vaultMod = await load('credential-vault.mjs');
  const sshAcctMod = await load('ssh-account.mjs');
  const extractJwt = typeof vaultMod.extractJwtEmail === 'function' ? vaultMod.extractJwtEmail : sshAcctMod.extractJwtEmail;
  assert.equal(typeof extractJwt, 'function', 'lib/credential-vault.mjs 或 lib/ssh-account.mjs 应导出 extractJwtEmail');
  const sampleJwt = `eyJhbGciOiJSUzI1NiJ9.${Buffer.from(JSON.stringify({ email: 'JwtUser@Example.com' })).toString('base64url')}.sig`;
  assert.equal(extractJwt(sampleJwt), 'jwtuser@example.com');
  assert(vaultCode.includes('ExtractJwtEmail('), 'lib/credential-vault.mjs Windows C# 侧应包含 ExtractJwtEmail');
  const sshAcctCode = readFileSync(join(plugin, 'lib/ssh-account.mjs'), 'utf8');
  assert(sshAcctCode.includes('function extractJwtEmail('), 'lib/ssh-account.mjs 应包含 extractJwtEmail');
  assert(accountsCode.includes('function sanitizeLastSwitch(') && accountsCode.includes('activeCredentialEmail') && accountsCode.includes('forceOverridePending') && accountsCode.includes('quarantineFailedTarget') && accountsCode.includes('MAX_AUTO_FAILOVER_COUNT'), 'lib/accounts.mjs 应包含 lastSwitch、activeCredentialEmail、forceOverridePending 与自动切号失效隔离');
  assert(hostCode.includes('onboarding|login|signin|welcome') && hostCode.includes('forceOverridePending: request.forceOverridePending === true'), 'lib/native-host.mjs 应包含外层登录路由与 forceOverridePending 透传');
  assert(nativeUiCode.includes('auth-screen-switcher') && nativeUiCode.includes("'pt-auth-root'") && nativeUiCode.includes('forceOverridePending = false') && nativeUiCode.includes('auto = false') && nativeUiCode.includes("typeof res.activeCredentialEmail === 'string'"), 'lib/native-ui.js 应以独立 div.pt-auth-root 挂载 auth-screen-switcher、保留 activeCredentialEmail/lastSwitch 并透传 auto / forceOverridePending');
  assert(
    nativePanelsCode.includes('function AuthScreenAccountBar(')
      && nativePanelsCode.includes('agy-auth-screen-recovery')
      && nativePanelsCode.includes('.pt-auth-bar-dock{')
      && nativePanelsCode.includes("-webkit-app-region:no-drag")
      && nativePanelsCode.includes("WebkitAppRegion:'no-drag'")
      && !/\.pt-auth-(?:bar|popover)\{[^}]*translateX/.test(nativePanelsCode)
      && !nativePanelsCode.includes('agy-auth-auto-failover'),
    'lib/native-panels.js 应保留零 transform 居中与显式 no-drag 防拖拽穿透的 AuthScreenAccountBar 且不包含自动改切倒计时'
  );

  // 校验补丁 17 (零上行指纹硬化、纯离线 RT 导入、externalSwarmBridge 默认关闭)
  const settingsMod = await load('settings.mjs');
  assert.equal(settingsMod.DEFAULT_SETTINGS.stageUpdates, false, 'DEFAULT_SETTINGS.stageUpdates 应默认关闭');
  assert.notEqual(settingsMod.DEFAULT_SETTINGS.bundledRules, true, 'DEFAULT_SETTINGS.bundledRules 应默认关闭或已移除');
  assert.equal(settingsMod.DEFAULT_SETTINGS.externalSwarmBridge, false, 'DEFAULT_SETTINGS.externalSwarmBridge 应默认关闭');
  assert(!nativeClientCode.includes('powertools_stage_updates') && !nativeClientCode.includes('powertools_efficient_io'), 'lib/native-client.js 不得包含上行提示词注入');
  assert(
    nativeClientCode.includes('setExternalSwarmBridge') &&
      (nativeClientCode.includes('globalThis[hookNames.resolve]=originalResolve;') || nativeClientCode.includes('setHook(hookNames.resolve,_nextResolve)')),
    'lib/native-client.js 应暴露 setExternalSwarmBridge 且支持零指纹直通 resolve'
  );
  assert(!accountsCode.includes('googleapis.com/tokeninfo'), 'lib/accounts.mjs 不得包含 googleapis.com/tokeninfo 外网请求');
  assert(hostCode.includes('isExternalSwarmBridgeActive') && hostCode.includes('syncExternalSwarmTimer'), 'lib/native-host.mjs 应按 externalSwarmBridge 动态启停蜂群轮询');
  assert(mcpCode.includes('getActiveTools()') && mcpCode.includes('swarm-bridge-disabled'), 'scripts/external-agent-mcp.mjs 应在桥接关闭时隐藏 external_swarm');
  assert(nativeUiCode.includes('externalSwarmBridge: false') && nativeUiCode.includes('setExternalSwarmBridge?.('), 'lib/native-ui.js 应同步 externalSwarmBridge 默认值与适配器透传');
  assert(nativePanelsCode.includes('agy-setting-external-swarm-bridge'), 'lib/native-panels.js 应暴露 externalSwarmBridge 设置开关');

  // 校验补丁 18 (仅在未解耦至 custom-ui 伴生插件时校验)
  if (first.results['18-local-telemetry-reminder.mjs']?.status !== 'superseded') {
    assert(nativeClientCode.includes('function telemetryStatus(') && nativeClientCode.includes('telemetryDisabled:tel.telemetryDisabled'), 'lib/native-client.js 应提供纯本地 telemetryStatus 与 capabilities 遥测字段');
    assert(!nativeClientCode.includes('fetchUserInfo') && !nativeClientCode.includes('setUserInfo'), '补丁 18 严禁发起任何额外云端用户信息 RPC');
    assert(nativeUiCode.includes('syncLocalTelemetryReminder') && nativeUiCode.includes('agy-telemetry-enabled-warning'), 'lib/native-ui.js 应包含纯本地遥测提醒状态同步与 Toast');
    assert(
      nativePanelsCode.includes('agy-trigger-telemetry-warning')
        && nativePanelsCode.includes('agy-popover-telemetry-warning')
        && nativePanelsCode.includes('agy-accounts-telemetry-warning'),
      'lib/native-panels.js 应包含左下角徽章、切号弹窗与额度页三处遥测未关提醒'
    );
  }

  // 校验补丁 19 (仅在未解耦至 greeting 伴生插件时校验)
  if (first.results['19-fast-boot-greeting-fix.mjs']?.status !== 'superseded') {
    assert(
      hostCode.includes('bootAttachTimer')
        && hostCode.includes('setTimeout(boot,16);')
        && hostCode.includes('clearInterval(bootAttachTimer)'),
      'lib/native-host.mjs 应包含冷启动 120ms 快速窗口接入轮询与 16ms 引导轮询'
    );
  }

  await verifyReview({ sandbox, plugin, nativeSource, load });
  console.log('通过：P1 事务回滚、暂存恢复、CDP 注册与守卫、跨进程锁、窗口上限与摘要用量、高水位回退');
  console.log('通过：模块状态、字节级幂等、语法、字符、回执、包路径、模型窗口、会话计费、进程清理、窗口续聊、CSS 载荷、自动压缩与补丁 08-18 回归');
} finally {
  rmSync(sandbox, { recursive: true, force: true });
  if (original) assert.deepEqual(fingerprint(installed), original, '官方安装目录不得变化');
}
