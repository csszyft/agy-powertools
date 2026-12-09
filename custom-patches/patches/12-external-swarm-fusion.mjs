import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';
import { absentSupport, editScope, sequence, superseded } from '../support/patch-scopes.mjs';

const marker = '/* __AGY_EXTERNAL_SWARM_FUSION_V1__ */';
const mdMarker = '<!-- __AGY_EXTERNAL_SWARM_FUSION_V1__ -->';
const edited = (text, edits) => applyAnchorEdits(text, { edits });

const swarmMetaHelper = `${marker}
function normalizeSwarmMeta(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const swarmId = typeof raw.swarmId === 'string' ? raw.swarmId.trim() : '';
  const memberName = typeof raw.memberName === 'string' ? raw.memberName.trim() : '';
  if (!swarmId && !memberName) return null;
  return { ...(swarmId ? { swarmId } : {}), ...(memberName ? { memberName } : {}) };
}

`;

const topLevelAbortWorker = `
// 顶层无状态中止接口：通过中止标记文件通知任意进程中的外部 worker 停止执行。
export function abortWorker({ dataDir = defaultDataDir(), sessionId, now = () => Date.now() } = {}) {
  const cleanId = typeof sessionId === 'string' ? sessionId.trim() : '';
  if (!isValidSessionId(cleanId)) {
    return { ok: false, code: 'invalid-session-id', error: 'Invalid sessionId format' };
  }
  const markerDir = join(dataDir, 'external-workers', 'abort');
  mkdirSync(markerDir, { recursive: true, mode: 0o700 });
  atomicWriteJson(abortMarkerPath(dataDir, cleanId), {
    sessionId: cleanId,
    abortedAt: now(),
    byPid: process.pid
  }, { mode: 0o600, dirMode: 0o700 });
  return { ok: true, sessionId: cleanId, signaled: true, inProcess: false };
}
`;

function externalAgent(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('function normalizeSwarmMeta(')
      && text.includes('export function abortWorker(')
      && text.includes('extraTools = null')) {
    return superseded('Native external-agent already supports swarmMeta, extraTools, target switch, and top-level abortWorker');
  }
  return sequence(text,
    s => s.includes('const MAX_SEARCH_FILE_BYTES = 512 * 1024;')
      ? edited(s, [['search-file-limit-4m', 'const MAX_SEARCH_FILE_BYTES = 512 * 1024;', 'const MAX_SEARCH_FILE_BYTES = 4 * 1024 * 1024;']])
      : { status: 'already-present' },
    s => edited(s, [
      ['normalize-swarm-meta', 'function buildNormalizedSessionDetail(raw) {',
        hit => `${swarmMetaHelper}${hit}`],
      ['detail-swarm-meta', /  const parentConversationId = normalizeConversationId\(raw\.parentConversationId\);\r?\n  return \{\r?\n    version: 2,\r?\n    backend,\r?\n    sessionId: raw\.sessionId \|\| '',(\r?\n    \.\.\.\(raw\.runId \? \{ runId: raw\.runId \} : \{\}\),)?\r?\n    \.\.\.\(parentConversationId \? \{ parentConversationId \} : \{\}\),/,
        (_m, runIdLine = '') => `  const parentConversationId = normalizeConversationId(raw.parentConversationId);
  const swarmMeta = normalizeSwarmMeta(raw.swarmMeta);
  return {
    version: 2,
    backend,
    sessionId: raw.sessionId || '',${runIdLine}
    ...(parentConversationId ? { parentConversationId } : {}),
    ...(swarmMeta ? { swarmMeta } : {}),`]
    ]),
    s => editScope(s, 'direct-worker-scope', /^export async function runDirectWorker\([\s\S]*?^\}$/m, block => edited(block, [
      ['direct-params', '  onProgress,\n  onSessionUpdate\n} = {}) {',
        "  onProgress,\n  onSessionUpdate,\n  extraSystemPrompt = '',\n  extraTools = null,\n  swarmMeta = null\n} = {}) {"],
      ['direct-extra-tools', '  const tools = getWorkspaceToolDefinitions(effectivePermission);',
        `  const extraToolDefs = Array.isArray(extraTools?.definitions)
    ? extraTools.definitions.filter(t => t && typeof t.name === 'string' && t.name.trim())
    : [];
  const extraToolNames = new Set(extraToolDefs.map(t => t.name));
  const tools = [...getWorkspaceToolDefinitions(effectivePermission), ...extraToolDefs];`],
      ['direct-swarm-meta', `  const effectiveParentConversationId = normalizeConversationId(resumeSession?.parentConversationId)
    || normalizeConversationId(parentConversationId);`,
        `  const effectiveParentConversationId = normalizeConversationId(resumeSession?.parentConversationId)
    || normalizeConversationId(parentConversationId);
  const effectiveSwarmMeta = normalizeSwarmMeta(swarmMeta) || normalizeSwarmMeta(resumeSession?.swarmMeta);`],
      ['direct-extra-prompt', /  const useProviderWebSearch = enableProviderWebSearch !== false;\r?\n  const systemPrompt = \[\r?\n    `You are acting as an external subagent \(\$\{role\}\) working inside workspace: \$\{realRoot\}\.`,\r?\n    `Effective permission tier: \$\{effectivePermission\}\. Available workspace tools: \$\{toolListSummary\}\.`,\r?\n    'If your model provider exposes a built-in web search tool alongside these local workspace tools, you may use it for up-to-date external information; if web search is unavailable or unsupported, state that clearly rather than fabricating search results\.',\r?\n    ('Never attempt to access paths outside the workspace root[^\n]*'),\r?\n    'Prefer targeted file reads \(startLine\/endLine\) and search\/glob before editing\.',\r?\n    'When finished, respond clearly and concisely with findings, changes made, and verification notes\.'\r?\n  \]\.join\('\\n'\);/,
        (_m, rootRuleLine) => `  const useProviderWebSearch = enableProviderWebSearch !== false;
  const extraPromptText = typeof extraSystemPrompt === 'string' ? extraSystemPrompt.trim() : '';
  const systemPrompt = [
    \`You are acting as an external subagent (\${role}) working inside workspace: \${realRoot}.\`,
    \`Effective permission tier: \${effectivePermission}. Available workspace tools: \${toolListSummary}.\`,
    'If your model provider exposes a built-in web search tool alongside these local workspace tools, you may use it for up-to-date external information; if web search is unavailable or unsupported, state that clearly rather than fabricating search results.',
    ${rootRuleLine},
    'Prefer targeted file reads (startLine/endLine) and search/glob before editing.',
    'When finished, respond clearly and concisely with findings, changes made, and verification notes.',
    ...(extraPromptText ? ['', extraPromptText] : [])
  ].join('\\n');`],
      ['direct-session-record', `    const sessionRecord = {
      version: 2,
      backend: 'api',
      sessionId: activeSessionId,
      ...(effectiveParentConversationId ? { parentConversationId: effectiveParentConversationId } : {}),`,
        `    const sessionRecord = {
      version: 2,
      backend: 'api',
      sessionId: activeSessionId,
      ...(effectiveParentConversationId ? { parentConversationId: effectiveParentConversationId } : {}),
      ...(effectiveSwarmMeta ? { swarmMeta: effectiveSwarmMeta } : {}),`],
      ['direct-tool-exec', /      const toolResult = await executeWorkspaceTool\(\{(\r?\n[\s\S]*?\r?\n)      \}\);/,
        (_m, argsBlock) => `      const toolResult = (extraToolNames.has(tc.name) && typeof extraTools?.execute === 'function')
        ? await extraTools.execute(tc.name, tc.arguments, {
            signal,
            workspaceRoot: realRoot,
            sessionId: activeSessionId,
            step
          })
        : await executeWorkspaceTool({${argsBlock.replace(/^        /gm, '            ')}          });`],
      ['direct-return-meta', `  return {
    ok: true,
    backend: 'api',
    sessionId: activeSessionId,
    ...(effectiveParentConversationId ? { parentConversationId: effectiveParentConversationId } : {}),`,
        `  return {
    ok: true,
    backend: 'api',
    sessionId: activeSessionId,
    ...(effectiveParentConversationId ? { parentConversationId: effectiveParentConversationId } : {}),
    ...(effectiveSwarmMeta ? { swarmMeta: effectiveSwarmMeta } : {}),`]
    ])),
    s => editScope(s, 'codex-worker-scope', /^export async function runCodexWorker\([\s\S]*?^\}$/m, block => edited(block, [
      ['codex-params', '  onProgress,\n  onSessionUpdate\n} = {}) {',
        "  onProgress,\n  onSessionUpdate,\n  extraSystemPrompt = '',\n  swarmMeta = null\n} = {}) {"],
      ['codex-swarm-meta', `  const effectiveParentConversationId = normalizeConversationId(resumeSession?.parentConversationId)
    || normalizeConversationId(parentConversationId);`,
        `  const effectiveParentConversationId = normalizeConversationId(resumeSession?.parentConversationId)
    || normalizeConversationId(parentConversationId);
  const effectiveSwarmMeta = normalizeSwarmMeta(swarmMeta) || normalizeSwarmMeta(resumeSession?.swarmMeta);
  const extraPromptText = typeof extraSystemPrompt === 'string' ? extraSystemPrompt.trim() : '';
  const codexPrompt = extraPromptText ? \`\${extraPromptText}\\n\\n\${String(prompt ?? '')}\` : prompt;`],
      ['codex-session-record', /    const sessionRecord = \{\r?\n      version: 2,\r?\n      backend: 'codex',\r?\n      sessionId: activeSessionId,(\r?\n      \.\.\.\(runId \? \{ runId \} : \{\}\),)?\r?\n      \.\.\.\(effectiveParentConversationId \? \{ parentConversationId: effectiveParentConversationId \} : \{\}\),/,
        (_m, runIdLine = '') => `    const sessionRecord = {
      version: 2,
      backend: 'codex',
      sessionId: activeSessionId,${runIdLine}
      ...(effectiveParentConversationId ? { parentConversationId: effectiveParentConversationId } : {}),
      ...(effectiveSwarmMeta ? { swarmMeta: effectiveSwarmMeta } : {}),`],
      ['codex-exec-prompt', `    const result = await runCodexExecFn({
      binPath: codexInfo.path,
      fromPath: Boolean(codexInfo.fromPath),
      prompt,`,
        `    const result = await runCodexExecFn({
      binPath: codexInfo.path,
      fromPath: Boolean(codexInfo.fromPath),
      prompt: codexPrompt,`]
    ])),
    s => s.includes('async function runClaudeWorker({')
      ? editScope(s, 'claude-worker-scope', /^  async function runClaudeWorker\(\{[\s\S]*?^  \}$/m, block => edited(block, [
          ['claude-params', '    onProgress,\n    onSessionUpdate\n  }) {',
            "    onProgress,\n    onSessionUpdate,\n    extraSystemPrompt = '',\n    swarmMeta = null\n  }) {"],
          ['claude-swarm-meta', `    const effectiveCeiling = Object.hasOwn(PERMISSION_RANK, permissionCeiling) ? permissionCeiling : permission;`,
            `    const effectiveCeiling = Object.hasOwn(PERMISSION_RANK, permissionCeiling) ? permissionCeiling : permission;
    const effectiveSwarmMeta = normalizeSwarmMeta(swarmMeta) || normalizeSwarmMeta(resumeSession?.swarmMeta);
    const extraPromptText = typeof extraSystemPrompt === 'string' ? extraSystemPrompt.trim() : '';
    const claudePrompt = extraPromptText ? \`\${extraPromptText}\\n\\n\${String(prompt ?? '')}\` : prompt;`],
          ['claude-session-record', `      ...(parentConversationId ? { parentConversationId } : {}),`,
            `      ...(parentConversationId ? { parentConversationId } : {}),
      ...(effectiveSwarmMeta ? { swarmMeta: effectiveSwarmMeta } : {}),`],
          ['claude-exec-prompt', `        cliVersion: claude.version || '',
        prompt,`,
            `        cliVersion: claude.version || '',
        prompt: claudePrompt,`]
        ]))
      : { status: 'already-present' },
    s => editScope(s, 'tracked-worker-scope', /^  async function executeTrackedWorker\([\s\S]*?^  \}$/m, block => edited(block, [
      ['tracked-params', /    initialSessionId = '',\r?\n    parentConversationId = ''(,\r?\n    requestedCwd = '',\r?\n    worktree = null,\r?\n    isolationFallbackReason = '')?\r?\n  \}\) \{/,
        (_m, wtParams = '') => `    initialSessionId = '',
    parentConversationId = ''${wtParams},
    extraSystemPrompt = '',
    extraTools = null,
    swarmMeta = null,
    targetChanged = false
  }) {`],
      ['tracked-swarm-meta', `    const effectiveParentConversationId = normalizeConversationId(resumeSession?.parentConversationId)
      || normalizeConversationId(parentConversationId);`,
        `    const effectiveParentConversationId = normalizeConversationId(resumeSession?.parentConversationId)
      || normalizeConversationId(parentConversationId);
    const effectiveSwarmMeta = normalizeSwarmMeta(swarmMeta) || normalizeSwarmMeta(resumeSession?.swarmMeta);`],
      ['tracked-target-change',
        /    const providerName = resumeSession\?\.providerName \|\| ([^\n]+);\r?\n    const model = parsedTarget\.model \|\| resumeSession\?\.model \|\| ([^\n]+);/,
        (_m, provFallback, modelFallback) =>
          `    const providerName = (targetChanged ? '' : resumeSession?.providerName) || ${provFallback};\n    const model = parsedTarget.model || (targetChanged ? '' : resumeSession?.model) || ${modelFallback};`],
      ['tracked-live-record', `    const liveRecord = {
      sessionId: currentSessionId,
      ...(effectiveParentConversationId ? { parentConversationId: effectiveParentConversationId } : {}),`,
        `    const liveRecord = {
      sessionId: currentSessionId,
      ...(effectiveParentConversationId ? { parentConversationId: effectiveParentConversationId } : {}),
      ...(effectiveSwarmMeta ? { swarmMeta: effectiveSwarmMeta } : {}),`],
      ['tracked-sync-meta', `      if (sess.parentConversationId && !liveRecord.parentConversationId) {
        const cleanParent = normalizeConversationId(sess.parentConversationId);
        if (cleanParent) liveRecord.parentConversationId = cleanParent;
      }`,
        `      if (sess.parentConversationId && !liveRecord.parentConversationId) {
        const cleanParent = normalizeConversationId(sess.parentConversationId);
        if (cleanParent) liveRecord.parentConversationId = cleanParent;
      }
      if (sess.swarmMeta && !liveRecord.swarmMeta) {
        const cleanSwarm = normalizeSwarmMeta(sess.swarmMeta);
        if (cleanSwarm) liveRecord.swarmMeta = cleanSwarm;
      }`],
      ...(block.includes('const runOptions = {') ? [
        ['tracked-run-options', `        onProgress: handleProgress,
        onSessionUpdate: syncFromSession
      };`,
          `        onProgress: handleProgress,
        onSessionUpdate: syncFromSession,
        extraSystemPrompt,
        swarmMeta: effectiveSwarmMeta
      };`],
        ['tracked-direct-call', `        result = await runDirectWorker({
          ...runOptions,`,
          `        result = await runDirectWorker({
          ...runOptions,
          extraTools,`]
      ] : [
        ['tracked-codex-call', `            onProgress: handleProgress,
            onSessionUpdate: syncFromSession
          })
        : await runDirectWorker({`,
          `            onProgress: handleProgress,
            onSessionUpdate: syncFromSession,
            extraSystemPrompt,
            swarmMeta: effectiveSwarmMeta
          })
        : await runDirectWorker({`],
        ['tracked-direct-call', `            onProgress: handleProgress,
            onSessionUpdate: syncFromSession
          });`,
          `            onProgress: handleProgress,
            onSessionUpdate: syncFromSession,
            extraSystemPrompt,
            extraTools,
            swarmMeta: effectiveSwarmMeta
          });`]
      ]),
      ['tracked-return-meta', `        ok: true,
        backend: liveRecord.backend,
        runId,
        sessionId: result.sessionId,
        ...(liveRecord.parentConversationId ? { parentConversationId: liveRecord.parentConversationId } : {}),`,
        `        ok: true,
        backend: liveRecord.backend,
        runId,
        sessionId: result.sessionId,
        ...(liveRecord.parentConversationId ? { parentConversationId: liveRecord.parentConversationId } : {}),
        ...(liveRecord.swarmMeta ? { swarmMeta: liveRecord.swarmMeta } : {}),`]
    ])),
    s => editScope(s, 'run-worker-scope', /^  async function runWorker\([\s\S]*?^  \}$/m, block => edited(block, [
      ['run-worker-params', /    onProgress,\r?\n    ignoreDisabled = false(,\r?\n    isolateWorktree = false)?\r?\n  \} = \{\}\) \{/,
        (_m, wtParam = '') => `    onProgress,\n    extraSystemPrompt = '',\n    extraTools = null,\n    swarmMeta = null,\n    ignoreDisabled = false${wtParam}\n  } = {}) {`],
      ['run-worker-continue-target', '        sessionId: cleanSessionId,\n        prompt,',
        '        sessionId: cleanSessionId,\n        target,\n        prompt,'],
      ['run-worker-continue-extra', /        onProgress,\r?\n        ignoreDisabled(,\r?\n        isolateWorktree)?\r?\n      \}\);/,
        (_m, wtArg = '') => `        onProgress,\n        ...(typeof onStart === 'function' ? { onStart } : {}),\n        extraSystemPrompt,\n        extraTools,\n        swarmMeta,\n        ignoreDisabled${wtArg}\n      });`],
      ['run-worker-tracked-extra', /      initialSessionId: ([^\n]+),\r?\n      parentConversationId: (finalParentConversationId|resolvedParentConversationId)\r?\n    \}\);/,
        (_hit, initIdExpr, parentVar) => `      initialSessionId: ${initIdExpr},
      parentConversationId: ${parentVar},
      extraSystemPrompt,
      extraTools,
      swarmMeta
    });`]
    ])),
    s => editScope(s, 'continue-worker-scope', /^  async function continueWorker\([\s\S]*?^  \}$/m, block => edited(block, [
      ['continue-target-param', '  async function continueWorker({\n    sessionId,\n    prompt,',
        "  async function continueWorker({\n    sessionId,\n    target = '',\n    prompt,"],
      ['continue-extra-params', /(    onProgress,\r?\n(?:    wakeParentOnFinish,\r?\n    wakeMode,\r?\n)?)    ignoreDisabled = false(,\r?\n    isolateWorktree)?\r?\n  \} = \{\}\) \{/,
        (_hit, head, wtParam = '') => `${head}    extraSystemPrompt = '',
    extraTools = null,
    swarmMeta = null,
    ignoreDisabled = false${wtParam}
  } = {}) {`],
      ['continue-target-switch', /    const parsedTarget = parseExternalTarget\(session\.target\);\r?\n    if \(parsedTarget\.kind !== 'api' && parsedTarget\.kind !== 'codex'( && parsedTarget\.kind !== 'claude')?( && parsedTarget\.kind !== 'companion')?\) \{\r?\n      return \{ ok: false, code: 'invalid-target', error: `Persisted session has invalid target: \$\{session\.target\}` \};\r?\n    \}/,
        (_m, hasClaude, hasCompanion) => `    const requestedTarget = typeof target === 'string' ? target.trim() : '';
    let parsedTarget;
    if (requestedTarget) {
      try {
        parsedTarget = resolveTargetOrDefault(requestedTarget, settings);
      } catch (err) {
        return { ok: false, code: err.code || 'invalid-target', error: err.message };
      }
    } else {
      parsedTarget = parseExternalTarget(session.target);
    }
    if (parsedTarget.kind !== 'api' && parsedTarget.kind !== 'codex'${hasClaude ? " && parsedTarget.kind !== 'claude'" : ''}${hasCompanion ? " && parsedTarget.kind !== 'companion'" : ''}) {
      return { ok: false, code: 'invalid-target', error: \`Persisted session has invalid target: \${requestedTarget || session.target}\` };
    }
    const targetChanged = Boolean(requestedTarget && parsedTarget.canonical !== session.target);
    const prevBackend = session.backend === 'companion' || String(session.target || '').startsWith('mod:')
      ? 'companion'
      : (session.backend === 'claude' || String(session.target || '').startsWith('claude::')
        ? 'claude'
        : (session.backend === 'codex' || String(session.target || '').startsWith('codex::') ? 'codex' : 'api'));
    const nextBackend = parsedTarget.kind === 'companion'
      ? 'companion'
      : (parsedTarget.kind === 'claude' ? 'claude' : (parsedTarget.kind === 'codex' ? 'codex' : 'api'));
    let effectiveResumeSession = session;
    if (targetChanged && prevBackend !== nextBackend) {
      // 跨后端切换模型时保留会话身份与历史回合，清除不兼容的后端专有字段。
      const { codexThreadId: _oldThread, claudeSessionId: _oldClaude, adapterSessionId: _oldModSess, adapterId: _oldModId, adapterModId: _oldModPkg, resumeCommand: _oldResume, codexSource: _oldSource, ...restSession } = session;
      effectiveResumeSession = {
        ...restSession,
        target: parsedTarget.canonical,
        backend: nextBackend
      };
    }`],
      ...(block.includes('if (isClaudeTarget && !isValidClaudeSessionId(session.claudeSessionId))') ? [
        ['continue-claude-resumable-guard', 'if (isClaudeTarget && !isValidClaudeSessionId(session.claudeSessionId))',
          'if (!targetChanged && isClaudeTarget && !isValidClaudeSessionId(session.claudeSessionId))']
      ] : []),
      ['continue-tracked-extra', `      resumeSession: session,
      parentConversationId: inheritedParent
    });`,
        `      resumeSession: effectiveResumeSession,
      parentConversationId: inheritedParent,
      extraSystemPrompt,
      extraTools,
      swarmMeta,
      targetChanged
    });`]
    ])),
    s => s.includes('export function abortWorker(')
      ? { status: 'already-present' }
      : { status: 'applied', text: `${s.trimEnd()}\n${topLevelAbortWorker}` }
  );
}

const mcpSwarmHelpers = `  function isExternalSwarmBridgeEnabled() {
    try {
      const raw = JSON.parse(readFileSync(join(dataDir, 'settings.json'), 'utf8'));
      return raw?.enabled !== false && raw?.externalSubagents === true && raw?.externalSwarmBridge === true;
    } catch {
      return false;
    }
  }
  function getActiveTools() {
    return isExternalSwarmBridgeEnabled()
      ? TOOLS
      : TOOLS.filter(tool => tool?.name !== 'external_swarm');
  }

  // 解析蜂群所属父会话：先尝试严格校验，全局单例 MCP 下若为空则仅在本分支回退宽松解析
  function resolveSwarmParentConversationId(args, meta) {
    const explicitId = args?.parentConversationId || args?.conversationId || args?.swarmId || '';
    const cwd = typeof args?.cwd === 'string' ? args.cwd.trim() : '';
    const baseOpts = {
      explicitId,
      meta,
      toolName: 'external_swarm',
      prompt: typeof args?.brief === 'string' ? args.brief : (typeof args?.text === 'string' ? args.text : ''),
      role: typeof args?.name === 'string' ? args.name : '',
      cwd,
      dataDir,
      ...(typeof env === 'undefined' ? {} : { env })
    };
    const verified = normalizeConversationId(resolveParentConversationId({
      ...baseOpts,
      allowActiveIdFallback: false,
      verifiedOnly: true
    }));
    if (verified) return verified;
    return normalizeConversationId(resolveParentConversationId({
      ...baseOpts,
      allowActiveIdFallback: true,
      verifiedOnly: false
    }));
  }

  async function handleExternalSwarm(args, { meta = null } = {}) {
    if (!isExternalSwarmBridgeEnabled()) {
      return {
        ok: false,
        code: 'swarm-bridge-disabled',
        error: '原生 /swarm 蜂群桥接未启用（请在 Powertools 设置中开启 externalSwarmBridge）。'
      };
    }
    const cwd = typeof args?.cwd === 'string' ? args.cwd.trim() : '';
    const parentConversationId = resolveSwarmParentConversationId(args, meta);
    return await getExternalSwarmService().handleAction(args, {
      parentConversationId,
      cwd
    });
  }

`;

function mcpServer(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('EXTERNAL_SWARM_TOOL_DEFINITION')
      && text.includes('createExternalSwarmService')
      && text.includes("name === 'external_swarm'")) {
    return superseded('MCP server already exposes external_swarm');
  }
  return sequence(text,
    s => edited(s, [
      ['mcp-swarm-import', "} from '../lib/external-agent.mjs';", hit => `${hit}
${marker}
import {
  EXTERNAL_SWARM_TOOL_DEFINITION,
  createExternalSwarmService
} from '../lib/external-swarm.mjs';`],
      ['mcp-server-param', '  maxFinishedJobs = MAX_FINISHED_BACKGROUND_JOBS\n} = {}) {',
        '  maxFinishedJobs = MAX_FINISHED_BACKGROUND_JOBS,\n  externalSwarm: injectedExternalSwarm\n} = {}) {'],
      ['mcp-swarm-init', '  const inFlightRequests = new Map();', hit => `${hit}
  let externalSwarmService = injectedExternalSwarm || null;
  function getExternalSwarmService() {
    if (!externalSwarmService) {
      externalSwarmService = createExternalSwarmService({
        dataDir,
        ...(typeof env === 'undefined' ? {} : { env }),
        externalAgent: {
          runWorker: opts => service.runWorker(opts),
          continueWorker: opts => service.continueWorker(opts),
          listWorkers: opts => service.listWorkers(opts),
          abortWorker: opts => service.abortWorker?.(opts)
        }
      });
    }
    return externalSwarmService;
  }`],
      ['mcp-swarm-handlers', '  async function handleToolCall(params, signal) {',
        hit => `${mcpSwarmHelpers}${hit}`],
      ['mcp-tools-list-filter', "    if (method === 'tools/list') {\n      sendResult(id, { tools: TOOLS });",
        "    if (method === 'tools/list') {\n      sendResult(id, { tools: getActiveTools() });"],
      ['mcp-shutdown-dispose', '  async function shutdown({ abortActive = true, graceMs = 150, settleTimeoutMs = 500 } = {}) {',
        hit => `${hit}\n    try { externalSwarmService?.dispose?.(); } catch {}`]
    ]),
    s => editScope(s, 'mcp-tools-list', /^export const TOOLS = \[[\s\S]*?^\];/m, block => edited(block, [
      ['mcp-tools-append', /\n  \}\n\];$/, '\n  },\n  EXTERNAL_SWARM_TOOL_DEFINITION\n];']
    ])),
    s => editScope(s, 'mcp-handle-tool-call', /^  async function handleToolCall\([\s\S]*?^  \}$/m, block => edited(block, [
      ['mcp-swarm-dispatch', `      } else {
        return {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify({ ok: false, code: 'unknown-tool', error: \`Unknown tool: \${name}\` }) }]
        };
      }`,
        `      } else if (name === 'external_swarm') {
        payload = await handleExternalSwarm(args, {
          meta: (params?._meta && typeof params._meta === 'object') ? params._meta : null
        });
      } else {
        return {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify({ ok: false, code: 'unknown-tool', error: \`Unknown tool: \${name}\` }) }]
        };
      }`],
      ['mcp-open-board-suffix', `      return {
        isError: payload?.ok === false,
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }]
      };`,
        `      const jsonText = JSON.stringify(payload, null, 2);
      const openBoardSuffix = name === 'external_swarm' && typeof payload?.open_board === 'string' && payload.open_board.trim()
        ? \`\\n\\n\${payload.open_board.trim()}\`
        : '';
      return {
        isError: payload?.ok === false,
        content: [{ type: 'text', text: \`\${jsonText}\${openBoardSuffix}\` }]
      };`]
    ]))
  );
}

const hostBridgeHelpers = `const swarmBridgeScriptPath = join(dirname(fileURLToPath(import.meta.url)), 'native-swarm-bridge.js');

// 读取并封装 Swarm UI 外部蜂群桥接脚本，仅在 Swarm iframe 环境下执行
export function swarmBridgeSource() {
  try {
    if (!existsSync(swarmBridgeScriptPath)) return '';
    const code = readFileSync(swarmBridgeScriptPath, 'utf8');
    if (!code.trim()) return '';
    return \`if(\${SWARM_TARGET_RE}.test(location.href)){\\n\${code}\\n}\`;
  } catch {
    return '';
  }
}

function combineSwarmScripts(i18nSource) {
  const bridge = swarmBridgeSource();
  return bridge ? \`\${i18nSource}\\n\${bridge}\` : i18nSource;
}

`;

const hostSwarmDaemonBlock = `  const resolveSwarmContext = (preferredConvId = '') => {
    const cleanId = normalizeConversationId(preferredConvId);
    const activeEntries = [...externalWindowContexts.values()].filter(ctx => clients.has(ctx.targetId));
    activeEntries.sort((a, b) => (Number(b.focused) - Number(a.focused)) || (b.updatedAt - a.updatedAt));
    const matched = (cleanId && activeEntries.find(ctx => ctx.conversationId === cleanId))
      || activeEntries.find(ctx => ctx.focused && ctx.conversationId)
      || activeEntries.find(ctx => ctx.conversationId)
      || activeEntries[0]
      || null;
    return {
      parentConversationId: cleanId || matched?.conversationId || '',
      cwd: matched?.cwd || ''
    };
  };
  const isExternalSwarmBridgeActive = (curSettings = settings.get()) =>
    curSettings?.enabled !== false
    && curSettings?.externalSubagents === true
    && curSettings?.externalSwarmBridge === true;
  let externalSwarmTimer = null;
  let syncExternalSwarmTimer = () => {};
  const wokenSwarmSeqs = new Set();
  const isSwarmConversationRunning = convId => [...externalWindowContexts.entries()].some(
    ([tid, ctx]) => clients.has(tid) && ctx.runningConversationIds?.includes(convId)
  );
  // 外部蜂群成员在留言板发帖提及 @coordinator 或 @all 时，尝试温和唤醒空闲的协调者窗口
  const wakeCoordinatorInWindow = async ({ swarmId, seq, agent } = {}) => {
    const convId = normalizeConversationId(swarmId);
    if (!convId || stopped) return { ok: false, reason: 'invalid-swarm' };
    const curSettings = settings.get();
    if (!isExternalSwarmBridgeActive(curSettings)) {
      return { ok: false, reason: 'disabled' };
    }
    const dedupKey = \`\${convId}:\${seq ?? ''}\`;
    if (seq && wokenSwarmSeqs.has(dedupKey)) return { ok: true, skipped: true };
    if (isSwarmConversationRunning(convId)) return { ok: false, reason: 'running' };

    const candidates = [...clients.entries()]
      .filter(([, c]) => !c.sshHost && c.sshKind !== 'ssh')
      .map(([tid, c]) => ({ tid, client: c, ctx: externalWindowContexts.get(tid) || null }))
      .sort((a, b) => {
        const aHit = Number(a.ctx?.conversationId === convId);
        const bHit = Number(b.ctx?.conversationId === convId);
        if (bHit !== aHit) return bHit - aHit;
        return Number(b.ctx?.focused === true) - Number(a.ctx?.focused === true);
      });

    let targetClient = null;
    for (const candidate of candidates) {
      try {
        const visibleRes = await candidate.client.send('Runtime.evaluate', {
          expression: \`location.origin===\${JSON.stringify(candidate.client.origin)} && location.pathname.startsWith('/c/') && location.pathname.split('/')[2]===\${JSON.stringify(convId)} && document.visibilityState==='visible'\`,
          returnByValue: true
        });
        if (!visibleRes?.exceptionDetails && visibleRes?.result?.value === true) {
          targetClient = candidate.client;
          break;
        }
      } catch {}
    }
    if (!targetClient) return { ok: false, reason: 'window-not-visible' };

    const serviceConfig = resolveSwarmConversationServiceConfig(env);
    if (serviceConfig) {
      try {
        const conv = await callSwarmConversationService({
          ...serviceConfig,
          method: 'GetConversation',
          body: { conversationId: convId },
          fetcher: conversationServiceFetcher,
          timeoutMs: 1200
        });
        const runState = conv?.state?.runState ?? conv?.conversation?.state?.runState;
        if (runState && runState !== 'RUN_STATE_IDLE') {
          return { ok: false, reason: 'running' };
        }
      } catch { /* 服务不可达时交由页面适配器运行态检测兜底 */ }
    }
    if (stopped || isSwarmConversationRunning(convId)) return { ok: false, reason: 'running' };

    const prompt = \`[swarm] 外部蜂群成员 @\${agent || 'worker'} 已在留言板发布 #\${seq ?? 0}，请调用 read_board 查看。\`;
    const wakeExpr = \`(async () => {
      const convId = \${JSON.stringify(convId)};
      const prompt = \${JSON.stringify(prompt)};
      if (document.visibilityState !== 'visible' || !location.pathname.startsWith('/c/') || location.pathname.split('/')[2] !== convId) {
        return { ok: false, reason: 'window-hidden' };
      }
      if (typeof globalThis.__agyPowertoolsWakeParent === 'function') {
        try {
          const delegated = await globalThis.__agyPowertoolsWakeParent({ conversationId: convId, prompt, message: prompt });
          if (delegated?.ok === true && delegated?.submitted === true) return delegated;
          if (delegated && delegated.reason && delegated.reason !== 'invalid-notification') return delegated;
        } catch {}
      }
      const adapter = globalThis.__agyNativeAdapter;
      if (adapter?.runningConversationIds?.()?.includes(convId)) return { ok: false, reason: 'running' };
      const rawExec = adapter?.executionState?.(convId);
      const isExecBusy = typeof rawExec === 'string'
        ? /RUNNING|GENERATING|STREAM|WORKING|ACTIVE|PENDING/i.test(rawExec)
        : Boolean(rawExec && typeof rawExec === 'object' && ([2, 3, 4].includes(Number(rawExec.status)) || rawExec.notFullyIdle));
      if (isExecBusy) {
        return { ok: false, reason: 'running' };
      }
      if (document.querySelector('[data-testid="stop-button"],button[aria-label="Stop generating"],button[aria-label="停止生成"]')) {
        return { ok: false, reason: 'running' };
      }
      const inputBox = document.querySelector('[data-testid="conversation-view"] [data-testid="agent-input-box"]')
        || document.querySelector('[data-testid="agent-input-box"]');
      if (!inputBox) return { ok: false, reason: 'no-input' };
      const editableSel = '[data-lexical-editor="true"][contenteditable="true"]';
      const editable = inputBox.matches?.(editableSel) ? inputBox : inputBox.querySelector(editableSel);
      if (!editable || !editable.isConnected) return { ok: false, reason: 'no-editor' };
      if (String(editable.textContent || '').trim()) return { ok: false, reason: 'composer-busy' };
      if (editable.querySelector('[data-lexical-decorator],img,video,audio,[contenteditable="false"]')) {
        return { ok: false, reason: 'composer-busy' };
      }
      const composer = adapter?.findComposer?.(inputBox) || {};
      const editor = composer.editor || editable.__lexicalEditor;
      const card = composer.box?.getInputCardElement?.() || editable.closest?.('.surface-composer-card') || inputBox;
      if (typeof composer.box?.getMediaAttachments === 'function' && composer.box.getMediaAttachments().length > 0) {
        return { ok: false, reason: 'composer-busy' };
      }
      if (editor?.isComposing?.()) return { ok: false, reason: 'composer-busy' };
      let inserted = false;
      if (typeof editor?.update === 'function' && typeof editor?.getEditorState === 'function') {
        try {
          const st = editor.getEditorState();
          const root = st?._nodeMap?.get?.('root');
          if (typeof root?.selectEnd === 'function') {
            editor.update(() => { root.selectEnd()?.insertText?.(prompt); }, { discrete: true });
            inserted = String(editable.textContent || '').trim() === prompt;
          }
        } catch {}
      }
      if (!inserted) {
        editable.focus();
        try { document.execCommand('insertText', false, prompt); } catch {}
        inserted = String(editable.textContent || '').trim() === prompt;
      }
      if (!inserted) return { ok: false, reason: 'insert-failed' };
      const sendSel = '[data-testid="send-button"],button[aria-label="Send message"],button[data-agy-original-aria-label="Send message"],button[aria-label="发送消息"],button[aria-label="傳送訊息"]';
      for (let i = 0; i < 6; i++) {
        const btn = card.querySelector(sendSel) || inputBox.querySelector(sendSel);
        if (typeof btn?.click === 'function' && !btn.disabled && btn.getAttribute?.('aria-disabled') !== 'true') {
          btn.click();
          return { ok: true, submitted: true, fallback: true };
        }
        await new Promise(r => setTimeout(r, 35));
      }
      return { ok: false, reason: 'send-unavailable' };
    })()\`;

    try {
      const res = await targetClient.send('Runtime.evaluate', {
        expression: wakeExpr,
        awaitPromise: true,
        returnByValue: true
      });
      const val = res?.result?.value;
      if (!res?.exceptionDetails && val?.ok === true && val?.submitted === true) {
        if (seq) {
          if (wokenSwarmSeqs.size >= 200) wokenSwarmSeqs.clear();
          wokenSwarmSeqs.add(dedupKey);
        }
        return val;
      }
      return val || { ok: false, reason: 'wake-failed' };
    } catch {
      return { ok: false, reason: 'eval-error' };
    }
  };

  let externalSwarm = null;
  const extractSwarmIdFromUrl = rawUrl => {
    try {
      const u = new URL(String(rawUrl || ''));
      return normalizeConversationId(
        u.searchParams.get('conversationId')
        || u.searchParams.get('swarmId')
        || u.searchParams.get('swarm')
        || ''
      );
    } catch {
      return '';
    }
  };
  const pushSwarmSnapshotToClient = async (swarmClient, swarmId = '') => {
    if (stopped || !swarmClient || !externalSwarm || !isExternalSwarmBridgeActive()) return;
    try {
      const convId = normalizeConversationId(swarmId)
        || normalizeConversationId(swarmClient.swarmId || '')
        || resolveSwarmContext().parentConversationId;
      if (!convId) return;
      const snapshot = await externalSwarm.getUiSnapshot(convId);
      if (stopped || !snapshot) return;
      await swarmClient.send('Runtime.evaluate', {
        expression: \`window.__agySwarmExternalUpdate?.(\${JSON.stringify(snapshot)})\`
      });
    } catch { /* 忽略页面导航或断开瞬间的瞬态错误 */ }
  };

  let swarmBroadcastQueued = false;
  let swarmBroadcastAll = false;
  const swarmBroadcastPendingIds = new Set();
  const broadcastSwarmSnapshot = (swarmId = '') => {
    if (stopped || swarmClients.size === 0 || !externalSwarm || !isExternalSwarmBridgeActive()) return;
    const cleanId = normalizeConversationId(swarmId);
    if (cleanId) swarmBroadcastPendingIds.add(cleanId);
    else swarmBroadcastAll = true;
    if (swarmBroadcastQueued) return;
    swarmBroadcastQueued = true;
    queueMicrotask(async () => {
      swarmBroadcastQueued = false;
      const ids = [...swarmBroadcastPendingIds];
      const doAll = swarmBroadcastAll;
      swarmBroadcastPendingIds.clear();
      swarmBroadcastAll = false;
      if (stopped || swarmClients.size === 0) return;
      try {
        if (doAll) {
          const fallbackId = resolveSwarmContext().parentConversationId;
          const byConv = new Map();
          for (const sc of swarmClients.values()) {
            const targetConv = normalizeConversationId(sc.swarmId || '') || fallbackId;
            if (!targetConv) continue;
            if (!byConv.has(targetConv)) byConv.set(targetConv, []);
            byConv.get(targetConv).push(sc);
          }
          for (const [convId, clientsForConv] of byConv.entries()) {
            const snapshot = await externalSwarm.getUiSnapshot(convId);
            if (stopped || !snapshot) continue;
            const expression = \`window.__agySwarmExternalUpdate?.(\${JSON.stringify(snapshot)})\`;
            for (const sc of clientsForConv) {
              void sc.send('Runtime.evaluate', { expression }).catch(() => {});
            }
          }
          return;
        }
        for (const targetId of ids) {
          const snapshot = await externalSwarm.getUiSnapshot(targetId);
          if (stopped || !snapshot) continue;
          const expression = \`window.__agySwarmExternalUpdate?.(\${JSON.stringify(snapshot)})\`;
          for (const sc of swarmClients.values()) {
            const boundId = normalizeConversationId(sc.swarmId || '');
            if (boundId && boundId !== targetId) continue;
            void sc.send('Runtime.evaluate', { expression }).catch(() => {});
          }
        }
      } catch {}
    });
  };

  externalSwarm = externalSwarmOverride || createExternalSwarmService({
    dataDir,
    isDaemon: true,
    providerStore: aiProviders,
    home: resolvedHome,
    env,
    externalAgent: {
      runWorker: opts => externalAgent.runWorker(opts),
      continueWorker: opts => externalAgent.continueWorker(opts),
      listWorkers: opts => externalAgent.listWorkers(opts),
      abortWorker: opts => externalAgent.abortWorker?.(opts)
    },
    onWakeCoordinator: payload => wakeCoordinatorInWindow(payload),
    onStateChange: swarmId => broadcastSwarmSnapshot(swarmId)
  });

  const readSwarmLiveStamp = () => {
    const workerDir = join(dataDir, 'external-workers');
    return \`\${statStamp(join(workerDir, 'swarm-links.json'))}|\${statStamp(join(workerDir, 'live-status'))}\`;
  };
  let swarmLiveStatusStamp = '';
  let swarmTickRunning = false;
  const runExternalSwarmTick = async () => {
    if (stopped || swarmTickRunning) return;
    const curSettings = settings.get();
    if (!isExternalSwarmBridgeActive(curSettings)) {
      syncExternalSwarmTimer(curSettings);
      return;
    }
    swarmTickRunning = true;
    try {
      await externalSwarm.tick?.();
      if (swarmClients.size > 0) {
        const liveDir = join(dataDir, 'external-workers', 'live-status');
        let fileStamps = '';
        try {
          const names = await fsp.readdir(liveDir);
          const stats = await Promise.all(names.slice(0, 64).map(async n => {
            const st = await fsp.stat(join(liveDir, n)).catch(() => null);
            return st ? \`\${n}:\${st.mtimeMs}:\${st.size}\` : '';
          }));
          fileStamps = stats.filter(Boolean).sort().join(',');
        } catch {}
        const nextStamp = \`\${readSwarmLiveStamp()}|\${fileStamps}\`;
        if (nextStamp !== swarmLiveStatusStamp) {
          swarmLiveStatusStamp = nextStamp;
          broadcastSwarmSnapshot();
        }
      }
    } catch { /* 蜂群轮询异常不中断宿主进程 */ } finally {
      swarmTickRunning = false;
    }
  };
  syncExternalSwarmTimer = (curSettings = settings.get()) => {
    if (stopped || !isExternalSwarmBridgeActive(curSettings)) {
      if (externalSwarmTimer) {
        clearInterval(externalSwarmTimer);
        externalSwarmTimer = null;
      }
      return;
    }
    if (!externalSwarmTimer) {
      externalSwarmTimer = setInterval(runExternalSwarmTick, 1500);
      externalSwarmTimer.unref?.();
    }
  };
  syncExternalSwarmTimer();

  const SWARM_RPC_ACTIONS = {
    'external.swarm.add': 'add',
    'external.swarm.post': 'post',
    'external.swarm.model': 'model',
    'external.swarm.kill': 'kill',
    'external.swarm.title': 'title',
    'external.swarm.read': 'read'
  };
  const openExternalMemberInWorkbench = async (params = {}) => {
    const sessionId = typeof params?.sessionId === 'string' ? params.sessionId.trim() : '';
    const swarmId = normalizeConversationId(params?.swarmId || params?.conversationId || '');
    const memberName = typeof params?.name === 'string'
      ? params.name.trim()
      : (typeof params?.memberName === 'string' ? params.memberName.trim() : '');
    const candidates = [...clients.entries()]
      .filter(([, c]) => !c.sshHost && c.sshKind !== 'ssh')
      .map(([tid, c]) => ({ tid, client: c, ctx: externalWindowContexts.get(tid) || null }))
      .sort((a, b) => {
        const aHit = Number(Boolean(swarmId && a.ctx?.conversationId === swarmId));
        const bHit = Number(Boolean(swarmId && b.ctx?.conversationId === swarmId));
        if (bHit !== aHit) return bHit - aHit;
        return Number(b.ctx?.focused === true) - Number(a.ctx?.focused === true);
      });
    const payload = { sessionId, swarmId, memberName };
    for (const { client } of candidates) {
      try {
        const res = await client.send('Runtime.evaluate', {
          expression: \`typeof globalThis.__agyPowertoolsOpenExternalWorker === 'function' ? (globalThis.__agyPowertoolsOpenExternalWorker(\${JSON.stringify(payload)}), true) : false\`,
          returnByValue: true
        });
        if (!res?.exceptionDetails && res?.result?.value === true) {
          return { ok: true, opened: true, ...payload };
        }
      } catch {}
    }
    return { ok: false, opened: false, error: '未找到可用的主窗口外部子代理视图' };
  };
  const dispatchSwarmRpc = async (swarmClient, event) => {
    if (event?.method !== 'Runtime.bindingCalled' || event.params?.name !== '__agySwarmRpc') return;
    let req;
    try { req = JSON.parse(event.params.payload || '{}'); } catch { return; }
    const id = req?.id;
    const method = typeof req?.method === 'string' ? req.method : '';
    const params = (req?.params && typeof req.params === 'object' && !Array.isArray(req.params)) ? req.params : {};
    let result = null;
    let errMsg = null;
    try {
      const curSettings = settings.get();
      if (!isExternalSwarmBridgeActive(curSettings)) {
        throw new Error('原生 /swarm 蜂群桥接未启用');
      }
      const reqConvId = normalizeConversationId(params.conversationId || params.swarmId || '');
      const boundClientId = normalizeConversationId(swarmClient.swarmId || '');
      if (reqConvId && !boundClientId) {
        swarmClient.swarmId = reqConvId;
      }
      if (method === 'external.swarm.status') {
        const convId = reqConvId || boundClientId || resolveSwarmContext().parentConversationId;
        result = await externalSwarm.getUiSnapshot(convId);
      } else if (Object.hasOwn(SWARM_RPC_ACTIONS, method)) {
        const action = SWARM_RPC_ACTIONS[method];
        const effectiveTarget = reqConvId || boundClientId;
        const ctx = resolveSwarmContext(effectiveTarget);
        const cwd = typeof params.cwd === 'string' && params.cwd.trim() ? params.cwd.trim() : ctx.cwd;
        result = await externalSwarm.handleAction({ ...params, action }, {
          parentConversationId: ctx.parentConversationId,
          cwd
        });
        if (action !== 'read') broadcastSwarmSnapshot(result?.swarmId || ctx.parentConversationId);
      } else if (method === 'external.workers.list') {
        const convId = reqConvId || boundClientId || resolveSwarmContext().parentConversationId;
        result = await externalAgent.listWorkers({
          forceCodexCatalog: Boolean(params.forceCodexCatalog),
          ...(convId ? { conversationId: convId } : {})
        });
      } else if (method === 'external.swarm.openMember') {
        result = await openExternalMemberInWorkbench({
          ...params,
          ...(boundClientId && !reqConvId ? { swarmId: boundClientId } : {})
        });
      } else {
        throw new Error(\`不支持的蜂群 RPC 方法: \${method}\`);
      }
    } catch (err) {
      errMsg = err?.message || String(err);
    }
    try {
      await swarmClient.send('Runtime.evaluate', {
        expression: \`window.__agySwarmRpcResolve?.(\${JSON.stringify(id)}, \${JSON.stringify(result)}, \${JSON.stringify(errMsg)})\`,
        ...(event.params?.executionContextId ? { contextId: event.params.executionContextId } : {})
      });
    } catch { /* 页面导航或关闭时忽略回调失败 */ }
  };

`;

function nativeHost(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('export function swarmBridgeSource(')
      && text.includes('createExternalSwarmService')
      && text.includes('__agySwarmRpc')) {
    return superseded('Native host already integrates external swarm daemon and RPC bridge');
  }
  return edited(text, [
    ['host-swarm-imports', "import { sanitizeAutoAllowLogEntry } from './native-auto-allow.mjs';", hit => `${hit}
${marker}
import {
  callConversationService as callSwarmConversationService,
  resolveConversationServiceConfig as resolveSwarmConversationServiceConfig
} from './conversation-title-translator.mjs';
import { createExternalSwarmService } from './external-swarm.mjs';`],
    ['host-bridge-helpers', 'const AUTO_ALLOW_LOG_MAX_ENTRIES = 200;',
      hit => `${hostBridgeHelpers}${hit}`],
    ['host-integration-param', 'pluginDir = defaultPluginDir, forceReload = false }) {',
      'pluginDir = defaultPluginDir, forceReload = false, externalSwarm: externalSwarmOverride }) {'],
    ...(text.includes('const updateSwarmNewDocumentScript =') ? [[
      'host-update-swarm-newdoc-bridge',
      `  const updateSwarmNewDocumentScript = async (swarmClient, curSettings, css) => {
    if (!swarmClient || swarmClient.supportsNewDocScript === false) return;
    const prevId = swarmClient.scriptId;
    const source = swarmI18nSource(curSettings, { dataDir, customCss: css, customCssRevision });`,
      `  const updateSwarmNewDocumentScript = async (swarmClient, curSettings, css) => {
    if (!swarmClient || swarmClient.supportsNewDocScript === false) return;
    const prevId = swarmClient.scriptId;
    const i18nOnly = swarmI18nSource(curSettings, { dataDir, customCss: css, customCssRevision });
    const source = isExternalSwarmBridgeActive(curSettings) ? combineSwarmScripts(i18nOnly) : i18nOnly;`
    ]] : []),
    ['host-sync-settings-swarm',
      `    for (const swarmClient of swarmClients.values()) {
      void swarmClient.send('Runtime.evaluate', {
        expression: \`globalThis.__agyLocalePack=\${JSON.stringify(getLocalePack(lang))};globalThis.__agyCustomI18n=\${JSON.stringify(loadCustomI18n(dataDir,lang))};globalThis.__agyLocalization?.apply(\${JSON.stringify(lang)},false);\${cssChanged ? cssExpr : ''}\`
      }).catch(() => {});`,
      `    const bridgeActive = isExternalSwarmBridgeActive(cur);
    const bridgeTurnedOff = isExternalSwarmBridgeActive(prevSettings) && !bridgeActive;
    syncExternalSwarmTimer(cur);
    for (const swarmClient of swarmClients.values()) {
      void swarmClient.send('Runtime.evaluate', {
        expression: \`globalThis.__agyLocalePack=\${JSON.stringify(getLocalePack(lang))};globalThis.__agyCustomI18n=\${JSON.stringify(loadCustomI18n(dataDir,lang))};globalThis.__agyLocalization?.apply(\${JSON.stringify(lang)},false);\${cssChanged ? cssExpr : ''}\${bridgeTurnedOff ? 'globalThis.__agySwarmBridgeDispose?.();' : ''}\`
      }).catch(() => {});`],
    ['host-swarm-daemon', '  triggerFxRefresh();\n  const attachSwarm = async target => {',
      `  triggerFxRefresh();\n${hostSwarmDaemonBlock}  const attachSwarm = async target => {`],
    ['host-attach-swarm-binding',
      "    client.url = target.url;\n    swarmClients.set(target.id, client);\n    client.socket.addEventListener('close', () => { if (swarmClients.get(target.id) === client) swarmClients.delete(target.id); });\n    const cur = settings.get();\n    const activeSwarmCss = customCssActive(cur) ? loadThemeCss(dataDir, cur.customCssTheme, { materialize: true }).css : '';\n    const source = swarmI18nSource(cur, {dataDir, customCss: activeSwarmCss, customCssRevision});",
      `    client.url = target.url;
    client.swarmId = extractSwarmIdFromUrl(target.url);
    swarmClients.set(target.id, client);
    client.socket.addEventListener('close', () => { if (swarmClients.get(target.id) === client) swarmClients.delete(target.id); });
    client.onEvent(event => { void dispatchSwarmRpc(client, event); });
    const cur = settings.get();
    const bridgeActive = isExternalSwarmBridgeActive(cur);
    try {
      await client.send('Runtime.enable');
      if (bridgeActive) await client.send('Runtime.addBinding', { name: '__agySwarmRpc' });
    } catch { /* 部分 iframe 目标可能不支持 Runtime.addBinding */ }
    const activeSwarmCss = customCssActive(cur) ? loadThemeCss(dataDir, cur.customCssTheme, { materialize: true }).css : '';
    const i18nOnly = swarmI18nSource(cur, {dataDir, customCss: activeSwarmCss, customCssRevision});
    const source = bridgeActive ? combineSwarmScripts(i18nOnly) : i18nOnly;`],
    ['host-attach-swarm-push',
      `    const result = await client.send('Runtime.evaluate', { expression: source });
    if (result?.exceptionDetails) throw new Error(result.exceptionDetails.text);
  };`,
      `    const result = await client.send('Runtime.evaluate', { expression: source });
    if (result?.exceptionDetails) throw new Error(result.exceptionDetails.text);
    if (bridgeActive) void pushSwarmSnapshotToClient(client, client.swarmId);
  };`],
    ['host-swarm-poll-check',
      `return {ready:Boolean(globalThis.__agyLocalization),lang:globalThis.__agyLocalization?.language||'',`,
      `return {ready:Boolean(globalThis.__agyLocalization),bridgeReady:typeof globalThis.__agySwarmExternalUpdate==='function',lang:globalThis.__agyLocalization?.language||'',`],
    ['host-swarm-poll-reinject',
      `            if (!v?.ready) {
              const swarmCss = active ? loadThemeCss(dataDir, resolvedTheme.id, { materialize: true }).css : '';
              await swarmClient.send('Runtime.evaluate', { expression: swarmI18nSource(cur, { dataDir, customCss: swarmCss, customCssRevision }) });
            } else {
              let expression = v.lang !== wantLang ? \`globalThis.__agyLocalePack=\${JSON.stringify(getLocalePack(wantLang))};globalThis.__agyCustomI18n=\${JSON.stringify(loadCustomI18n(dataDir,wantLang))};globalThis.__agyLocalization?.apply(\${JSON.stringify(wantLang)},false);\` : '';
              if (v.cssRev !== customCssRevision || v.cssActive !== active || (typeof v.cssTheme === 'string' && v.cssTheme !== resolvedTheme.id) || !v.cssStyleOk) {
                const swarmCss = active ? loadThemeCss(dataDir, resolvedTheme.id, { materialize: true }).css : '';
                expression += customCssExpression(swarmCss, active, customCssRevision, resolvedTheme.id);
              }
              if (expression) await swarmClient.send('Runtime.evaluate', { expression });
            }`,
      `            const bridgeActive = isExternalSwarmBridgeActive(cur);
            if (!v?.ready) {
              const swarmCss = active ? loadThemeCss(dataDir, resolvedTheme.id, { materialize: true }).css : '';
              const i18nOnly = swarmI18nSource(cur, { dataDir, customCss: swarmCss, customCssRevision });
              await swarmClient.send('Runtime.evaluate', { expression: bridgeActive ? combineSwarmScripts(i18nOnly) : i18nOnly });
              if (bridgeActive) {
                try { await swarmClient.send('Runtime.addBinding', { name: '__agySwarmRpc' }); } catch {}
                void pushSwarmSnapshotToClient(swarmClient);
              }
            } else {
              let expression = v.lang !== wantLang ? \`globalThis.__agyLocalePack=\${JSON.stringify(getLocalePack(wantLang))};globalThis.__agyCustomI18n=\${JSON.stringify(loadCustomI18n(dataDir,wantLang))};globalThis.__agyLocalization?.apply(\${JSON.stringify(wantLang)},false);\` : '';
              if (v.cssRev !== customCssRevision || v.cssActive !== active || (typeof v.cssTheme === 'string' && v.cssTheme !== resolvedTheme.id) || !v.cssStyleOk) {
                const swarmCss = active ? loadThemeCss(dataDir, resolvedTheme.id, { materialize: true }).css : '';
                expression += customCssExpression(swarmCss, active, customCssRevision, resolvedTheme.id);
              }
              if (!bridgeActive && v?.bridgeReady) {
                expression += 'globalThis.__agySwarmBridgeDispose?.();';
              }
              if (expression) await swarmClient.send('Runtime.evaluate', { expression });
              if (bridgeActive && !v?.bridgeReady) {
                try { await swarmClient.send('Runtime.addBinding', { name: '__agySwarmRpc' }); } catch {}
                const bridgeCode = swarmBridgeSource();
                if (bridgeCode) {
                  await swarmClient.send('Runtime.evaluate', { expression: bridgeCode });
                  void pushSwarmSnapshotToClient(swarmClient);
                }
              }
            }`],
    ['host-stop-timer', /    stopped = true;(?: clearInterval\(timer\);|\r?\n    if \(timer !== null\) \{ clearTimeout\(timer\); timer = null; \})/,
      hit => `${hit}\n    if (externalSwarmTimer) { clearInterval(externalSwarmTimer); externalSwarmTimer = null; }\n    try { externalSwarm.dispose?.(); } catch {}`],
    ['host-stop-swarm-dispose',
      `await swarmClient.send('Runtime.evaluate', { expression: "globalThis.__agyApplyCustomCss?.('',false);globalThis.__agyLocalization?.dispose()" });`,
      `await swarmClient.send('Runtime.evaluate', { expression: "globalThis.__agySwarmBridgeDispose?.();globalThis.__agyApplyCustomCss?.('',false);globalThis.__agyLocalization?.dispose()" });`]
  ]);
}

const nativeUiOpenWorkerBlock = `    ${marker}
    // 供 Swarm UI 桥接与宿主按 sessionId / memberName 直接打开右侧 Powertools 子代理实时详情工作台
    const openExternalWorkerFromBridge = ({ sessionId, swarmId, memberName } = {}) => {
      if (disposed) return { ok: false, error: 'disposed' };
      if (!options.enabled || !options.externalSubagents) return { ok: false, error: 'disabled' };
      const sid = String(sessionId || '').trim();
      const cleanMember = typeof memberName === 'string' ? memberName.trim().replace(/^@+/, '') : '';
      const roleHint = cleanMember ? \`@\${cleanMember}\` : '';
      const convKey = String(swarmId || currentId() || '').trim();
      const collectCached = snap => [
        ...(Array.isArray(snap?.active) ? snap.active : (Array.isArray(snap?.activeWorkers) ? snap.activeWorkers : [])),
        ...(Array.isArray(snap?.recent) ? snap.recent : (Array.isArray(snap?.recentWorkers) ? snap.recentWorkers : []))
      ];
      const allCached = collectCached(getExternalWorkersForConv(convKey) || externalWorkersSnapshot);
      if (sid) {
        const matched = allCached.find(w => String(w?.sessionId || '') === sid);
        const role = String(matched?.role || roleHint || matched?.model || '').trim();
        const status = String(matched?.status || 'running').trim() || 'running';
        openExternalSubagent(sid, { role, status });
        void fetchExternalWorkers().catch(() => {});
        return { ok: true, sessionId: sid };
      }
      if (cleanMember) {
        const lowerMember = cleanMember.toLowerCase();
        const findByMember = list => list.find(w => String(w?.swarmMeta?.memberName || '').trim().replace(/^@+/, '').toLowerCase() === lowerMember);
        const matched = findByMember(allCached);
        if (matched?.sessionId) {
          openExternalSubagent(matched.sessionId, {
            role: String(matched.role || roleHint || matched.model || '').trim(),
            status: String(matched.status || 'running').trim() || 'running'
          });
          return { ok: true, sessionId: matched.sessionId };
        }
        // 缓存未命中时异步拉取一次最新列表并尝试定位打开
        void fetchExternalWorkers().then(res => {
          if (disposed || !res?.ok) return;
          const fresh = findByMember(collectCached(res));
          if (fresh?.sessionId) {
            openExternalSubagent(fresh.sessionId, {
              role: String(fresh.role || roleHint || fresh.model || '').trim(),
              status: String(fresh.status || 'running').trim() || 'running'
            });
          }
        }).catch(() => {});
        return { ok: true, pending: true, memberName: cleanMember };
      }
      return { ok: false, error: 'session-not-found' };
    };
    globalThis.__agyPowertoolsOpenExternalWorker = openExternalWorkerFromBridge;`;

function nativeUi(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('__agyPowertoolsOpenExternalWorker')) {
    return superseded('Native UI already exposes __agyPowertoolsOpenExternalWorker');
  }
  return edited(text, [
    ['ui-open-external-worker',
      /(        delete globalThis\.__agyPowertools; delete globalThis\.__agyPowertoolsReceive;(?: delete globalThis\.__agyPowertoolsReceiveChunk;)? delete globalThis\.__agyPowertoolsSetCodexQuota; delete globalThis\.__agyPowertoolsSetFxRate; delete globalThis\.__agyApplyCustomCss;)\r?\n      \}\r?\n    \};/,
      (_m, delLine) => `${delLine}
        delete globalThis.__agyPowertoolsOpenExternalWorker;
      }
    };
${nativeUiOpenWorkerBlock}`]
  ]);
}

function nativePanels(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('.pt-ext-swarm-pill') && text.includes('agy-subws-swarm-badge')) {
    return superseded('Native panels already render Swarm member badges');
  }
  return edited(text, [
    ['panels-swarm-pill-css',
      '.pt-ext-model-pill{display:inline-flex;align-items:center;max-width:112px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;height:20px;padding:0 6px;border-radius:5px;font-size:11px;line-height:1;font-weight:var(--agy-fw-medium,500);background:color-mix(in srgb,var(--secondary) 88%,transparent);color:var(--secondary-foreground);border:1px solid color-mix(in srgb,var(--border) 82%,transparent)}',
      hit => `${hit}\n      .pt-ext-swarm-pill{display:inline-flex;align-items:center;max-width:136px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;height:18px;padding:0 6px;border-radius:5px;font-size:10.5px;line-height:1;font-weight:var(--agy-fw-medium,500);flex:none;background:color-mix(in srgb,var(--primary) 12%,transparent);color:var(--primary);border:1px solid color-mix(in srgb,var(--primary) 26%,transparent)}`],
    ['panels-swarm-helpers',
      '    const renderSubagentListRow=({item,idx,active=false,testIdPrefix,onClick})=>{',
      hit => `    ${marker}
    const swarmMemberNameOf=item=>{
      const raw=typeof item?.swarmMeta?.memberName==='string'?item.swarmMeta.memberName.trim():'';
      return raw.replace(/^@+/,'');
    };
    const formatSwarmBadge=memberName=>memberName?\`\${subLabel('蜂群','Swarm')} @\${memberName}\`:'';
${hit}`],
    ['panels-list-row-vars',
      "      const title=String(item?.role||'').trim()||modelName||sid;",
      hit => `${hit}
      const swarmMember=swarmMemberNameOf(item);
      const swarmBadge=formatSwarmBadge(swarmMember);
      const swarmTip=swarmBadge?(item?.swarmMeta?.swarmId?\`\${swarmBadge} (\${item.swarmMeta.swarmId})\`:swarmBadge):undefined;`],
    ['panels-list-row-badge',
      "        h('span',{className:'pt-ext-ov-title','data-pt-tip':title,'data-pt-tip-place':'left'},title),",
      hit => `${hit}\n        swarmBadge&&h('span',{className:'pt-ext-swarm-pill',translate:'no','data-pt-tip':swarmTip,'data-pt-tip-place':'left','data-testid':\`\${testIdPrefix}-swarm-\${sid}\`},swarmBadge),`],
    ['panels-header-vars',
      "      const roleTitle=String(session?.role||'').trim()||modelLabel||text('子智能体 (Powertools)','Subagents (Powertools)');",
      hit => `${hit}
      const sessionSwarmMember=swarmMemberNameOf(session)||swarmMemberNameOf(selectedSummary);
      const sessionSwarmBadge=formatSwarmBadge(sessionSwarmMember);
      const sessionSwarmId=String(session?.swarmMeta?.swarmId||selectedSummary?.swarmMeta?.swarmId||'').trim();
      const sessionSwarmTip=sessionSwarmBadge?(sessionSwarmId?\`\${sessionSwarmBadge} (\${sessionSwarmId})\`:sessionSwarmBadge):undefined;`],
    ['panels-header-badge',
      "            h('h1',{className:'pt-subws-title','data-testid':'agy-subws-title','data-pt-tip':roleTitle,'data-pt-tip-place':'bottom'},roleTitle)),",
      "            h('h1',{className:'pt-subws-title','data-testid':'agy-subws-title','data-pt-tip':roleTitle,'data-pt-tip-place':'bottom'},roleTitle),\n            sessionSwarmBadge&&h('span',{className:'pt-ext-swarm-pill',translate:'no','data-pt-tip':sessionSwarmTip,'data-pt-tip-place':'bottom','data-testid':'agy-subws-swarm-badge'},sessionSwarmBadge)),"]
  ]);
}

const skillSwarmSection = `
${mdMarker}
## 7. External Swarm Collaboration (\`external_swarm\`)

Use \`external_swarm\` to add external Direct-API or Codex workers into the shared native \`/swarm\` board, or to initialize a standalone external swarm even when native \`/swarm\` has not been started yet (the Swarm UI will detect and render it automatically).

- **\`add\`**: Register one worker (\`name\`, \`brief\`) or shard across \`tasks\` / \`n\` copies (\`<name>-1\`..\`<name>-k\`), with optional \`target\` (\`<providerId>::<model>\`, \`codex::default\`, \`codex::<exact_slug>\`, or \`codex\`), \`cwd\`, \`permission\`, \`reasoningEffort\`, \`serviceTier\`, and \`title\`. The brief is posted to the shared \`board.jsonl\` with \`@<name>\`, waking the worker automatically.
- **\`post\` & \`read\`**: Post a message (\`text\` with \`@<name>\` or \`@all\` mentions) to the shared board or read recent/new entries (\`since\`, \`limit\`, \`seqs\`). External Direct-API workers can also call \`swarm_read_board\` and \`swarm_post_message\` directly during their run, and any \`@coordinator\` or \`@all\` mention wakes the parent coordinator session.
- **\`status\`**: Inspect current swarm title, head seq, and member states (\`working\`, \`waiting\`, \`killed\`) alongside live model, \`tok/s\`, and context occupancy.
- **\`model\`**: Switch an external member's \`target\` (plus optional \`reasoningEffort\` / \`serviceTier\`) without losing its session history.
- **\`kill\` & \`title\`**: Permanently retire an external member (\`kill\` aborts any active run and marks it \`killed\`) or update the swarm \`title\`.
`;

function skillDoc(text) {
  if (text.includes(mdMarker)) return { status: 'already-present' };
  if (text.includes('## 7. External Swarm Collaboration (`external_swarm`)') && text.includes('`external_swarm`')) {
    return superseded('External subagent skill already documents external_swarm');
  }
  const maxIndex = Math.max(3, ...[...text.matchAll(/^(\d+)\.\s+`external_/gm)].map(m => Number(m[1])));
  const nextIndex = maxIndex + 1;
  const toolLine = `${nextIndex}. \`external_swarm\`
   - Manages external Direct-API or Codex members directly on the native Antigravity \`/swarm\` board (or creates a standalone external swarm even when \`/swarm\` has not been started yet).
   - Supports \`action\`: \`add\`, \`post\`, \`read\`, \`status\`, \`model\`, \`kill\`, \`title\`.`;
  const res = edited(text, [
    ['skill-tool-count', /^Call these \d+ tools directly with `call_mcp_tool`:$/m,
      `Call these ${nextIndex} tools directly with \`call_mcp_tool\`:`],
    ['skill-tool-entry', '\n## 3. Target Formats and Exact Model Slugs',
      hit => `\n${toolLine}\n${hit}`]
  ]);
  if (res.status !== 'applied') return res;
  return { status: 'applied', text: `${res.text.trimEnd()}\n${skillSwarmSection}` };
}

export function apply(dir) {
  return applyModule(dir, [
    ['lib/external-agent.mjs', externalAgent],
    ['scripts/external-agent-mcp.mjs', mcpServer],
    ['lib/native-host.mjs', nativeHost],
    ['lib/native-ui.js', nativeUi],
    ['lib/native-panels.js', nativePanels],
    ['skills/external-subagent/SKILL.md', skillDoc]
  ], absentSupport(dir, ['external-swarm.mjs', 'native-swarm-bridge.js']));
}
