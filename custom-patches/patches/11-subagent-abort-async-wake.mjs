import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';
import { absentSupport, editScope, missing, sequence, superseded, workerRunSchema } from '../support/patch-scopes.mjs';

const marker = '/* __AGY_SUBAGENT_ABORT_WAKE_V1__ */';
const edited = (text, edits) => applyAnchorEdits(text, { edits });

const visibilityHelper = String.raw`  function resolveEffectiveParent(args, meta, toolName, extra = {}) {
    return normalizeConversationId(resolveParentConversationId({
      explicitId: args?.parentConversationId || args?.conversationId || '',
      meta,
      toolName,
      prompt: extra.prompt ?? args?.prompt ?? '',
      role: extra.role ?? args?.role ?? '',
      cwd: extra.cwd ?? args?.cwd ?? '',
      allowActiveIdFallback: true,
      dataDir,
      ...(env === undefined ? {} : { env })
    }));
  }`;

function codexBridge(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('./worker-process-tree.mjs') && text.includes('createWorkerProcessScope')) {
    return superseded('Native Codex bridge already manages worker process trees');
  }
  const execScope = /^export async function runCodexExec\([\s\S]*?^\}$/m;
  return sequence(text,
    s => edited(s, [
      ['codex-tree-import', /^import \{ manageWorkerTermination \} from '\.\/worker-process\.mjs';$/m,
        `${marker}\nimport { createWorkerProcessScope, destroyWorkerStdio } from './worker-process-tree.mjs';`],
      ['codex-drain-const', 'const CODEX_SHUTDOWN_GRACE_MS = 300;', 'const CODEX_SHUTDOWN_GRACE_MS = 300;\nconst CODEX_OUTPUT_DRAIN_MS = 1500;']
    ]),
    s => editScope(s, 'codex-exec-tree', execScope, block => edited(block, [
      ['codex-spawn-supervisor', '  spawnFn = spawn,\n', '  spawnFn = spawn,\n  spawnSupervisor,\n'],
      ['codex-scope-enter', "  return await new Promise((resolvePromise, rejectPromise) => {",
        `  const processScope = createWorkerProcessScope({ platform, spawnFn, spawnSupervisor });
  try {
  if (signal?.aborted) throw createAbortError(signal.reason);
  const startup = processScope.prepare();
  const job = startup ? await startup : null;
  return await new Promise((resolvePromise, rejectPromise) => {`],
      ['codex-kill-state', '    let timer = null;\n    let idleTimer = null;\n    let termination;',
        '    let timer = null;\n    let idleTimer = null;\n    let treeCleanup;\n    let outputClosed = false;\n    let outputDrainTimer;'],
      ['codex-finish-drain', '      termination?.dispose();', '      clearTimeout(outputDrainTimer);'],
      ['codex-spawn-start', /    let child;\n    try \{\n      child = spawnFn\(cleanBin, args, \{\n        cwd,\n        env: (childEnv|buildCodexChildEnv\(env\)),\n        stdio: \['pipe', 'pipe', 'pipe'\],\n        detached: process\.platform !== 'win32',\n        windowsHide: true,\n        shell: false\n      \}\);\n    \} catch \(err\) \{\n      finish\(makeCodedError\(err\?\.code \|\| 'codex-spawn-failed', `Failed to spawn Codex: \$\{(redactProxyCredentials\(err\?\.message \|\| err\)|err\?\.message \|\| err)\}`\)\);\n      return;\n    \}\n\n    termination = manageWorkerTermination\(child, completeChild\);/,
        (_match, envExpr, errExpr) => `    let tracked;
    try {
      tracked = processScope.start(cleanBin, args, {
        cwd,
        env: ${envExpr},
        stdio: ['pipe', 'pipe', 'pipe'],
        detached: process.platform !== 'win32',
        windowsHide: true,
        shell: false
      }, job);
    } catch (err) {
      finish(makeCodedError(err?.code || 'codex-spawn-failed', \`Failed to spawn Codex: \${${errExpr}}\`));
      return;
    }

    const { child, terminate: terminateTree } = tracked;
    const failCleanup = error => {
      finish(error);
      destroyWorkerStdio(child);
    };
    const cleanup = stop => treeCleanup ??= stop().then(() => {
      if (settled || outputClosed) return;
      outputDrainTimer = setTimeout(() => {
        failCleanup(makeCodedError('worker-tree-cleanup-failed', 'Worker output streams did not close after process tree cleanup'));
      }, CODEX_OUTPUT_DRAIN_MS);
    }, failCleanup);
    const terminate = () => cleanup(terminateTree);
    const termination = { terminate };`],
      ['codex-close-tree', '    child.once(\'close\', completeChild);\n    function completeChild(code) {',
        `    child.once('exit', () => {
      cleanup(processScope.close);
    });
    child.once('close', async code => {
      outputClosed = true;
      clearTimeout(outputDrainTimer);
      if (treeCleanup) await treeCleanup;
      await completeChild(code);
    });
    function completeChild(code) {`],
      ['codex-scope-finally', /\n  \}\);\n\}$/, '\n  });\n  } finally {\n    await processScope.close();\n  }\n}']
    ])));
}

function nativeClient(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('watchWakeSubmission') && text.includes('verifyWakeSubmission')) {
    return superseded('Native client already validates parent wake submissions');
  }
  return edited(text, [
    ['client-wake-helpers', '  function installRequestOverrides(source){',
      `${marker}
  const wakeSubmissionChecks = new Set();
  function wakePayloadMatches(payload, pending) {
    if (payload?.cascadeId !== pending.conversationId) return false;
    const items = payload.items || payload.userInput?.items || payload.message?.items;
    return Array.isArray(items) && items.some(item => item?.chunk?.case === 'text' && item.chunk.value === pending.text);
  }
  function watchWakeSubmission(source, { conversationId, text } = {}) {
    const check = { conversationId, text, status: 'waiting' };
    wakeSubmissionChecks.add(check);
    ensureRequestHook(source);
    return {
      get status() { return check.status; },
      dispose() { wakeSubmissionChecks.delete(check); try { installRequestOverrides(source); } catch {} }
    };
  }
  async function verifyWakeSubmission(source, { conversationId, marker: wakeMark } = {}) {
    try {
      if (!wakeMark || !conversationId) return null;
      const response = await service(source).getCascadeTrajectory({ cascadeId: conversationId });
      const steps = response?.trajectory?.steps;
      if (!Array.isArray(steps)) return null;
      return steps.some(entry => entry.step?.case === 'userInput'
        && entry.step.value?.items?.some(item => item?.chunk?.case === 'text' && typeof item.chunk.value === 'string'
          && item.chunk.value.endsWith(wakeMark)));
    } catch { return null; }
  }
  function installRequestOverrides(source){`],
    ['client-send-wrap', /        const configured=activeConfigOverride\?\{\.\.\.payload,cascadeConfig:configureRequest\(Wb\(I\.CascadeConfigSchema,payload\.cascadeConfig\|\|\{\}\)(,cid)?\)\}:payload;\r?\n        return originalSend\.call\(this,configured,\.\.\.args\);/,
      (_m, cidArg = '') => `        const configured=activeConfigOverride?{...payload,cascadeConfig:configureRequest(Wb(I.CascadeConfigSchema,payload.cascadeConfig||{})${cidArg})}:payload;
        const checks = [...wakeSubmissionChecks].filter(check => wakePayloadMatches(configured, check));
        if (!checks.length) return originalSend.call(this,configured,...args);
        for (const check of checks) check.status = 'pending';
        try {
          const response = await originalSend.call(this,configured,...args);
          const acknowledged = response === true || (response && typeof response === 'object'
            && response.ok !== false && !response.error);
          for (const check of checks) check.status = response?.submitted === false ? 'not-submitted'
            : (acknowledged ? 'accepted' : 'uncertain');
          return response;
        } catch (err) {
          for (const check of checks) check.status = 'uncertain';
          throw err;
        }`],
    ['client-adapter-export', 'ensureRequestHook,fiber,', 'ensureRequestHook,watchWakeSubmission,verifyWakeSubmission,fiber,'],
    ['client-adapter-dispose', 'dispose(){disposed=true;', 'dispose(){disposed=true;wakeSubmissionChecks.clear();']
  ]);
}

function nativeHost(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('dispatchPendingWakes') && text.includes('claimWakeDispatch')) {
    return superseded('Native host already dispatches pending parent wakes');
  }
  return edited(text, [
    ['host-conv-import', /^import \{ createConversationTitleAutoRenamer \} from '\.\/conversation-title-translator\.mjs';$/m,
      `${marker}\nimport { callConversationService, createConversationTitleAutoRenamer, resolveConversationServiceConfig } from './conversation-title-translator.mjs';`],
    ['host-ext-env', /createExternalAgentService\(\{ dataDir, home: resolvedHome, providerStore: aiProviders \}\)/,
      'createExternalAgentService({ dataDir, home: resolvedHome, providerStore: aiProviders, env })'],
    ['host-wake-dispatcher', '  let stateRevSeq = 0;', `  const dispatchPendingWakes = async hubs => {
    const wakesEnabled = () => {
      const current = settings.get();
      return current.enabled !== false && current.externalSubagents === true && current.externalSwarmBridge === true;
    };
    if (!hubs.length || !wakesEnabled() || typeof externalAgent.claimWakeDispatch !== 'function') return;
    const serviceConfig = resolveConversationServiceConfig(env);
    if (!serviceConfig) return;
    const pending = externalAgent.listPendingWakes({ readyOnly: true });
    const parents = new Set(pending.map(entry => normalizeConversationId(entry.parentConversationId)).filter(Boolean));
    const isRunning = id => [...externalWindowContexts].some(([targetId, ctx]) =>
      clients.has(targetId) && ctx.runningConversationIds?.includes(id));
    await Promise.all([...parents].map(async conversationId => {
      let lease;
      try {
        if (isRunning(conversationId)) return;
        const targets = hubs.filter(hub => clients.has(hub.id)
          && new URL(hub.url).pathname.match(/^\\/c\\/([a-zA-Z0-9_-]+)(?:\\/|$)/)?.[1] === conversationId)
          .sort((a, b) => Number(externalWindowContexts.get(b.id)?.focused === true) - Number(externalWindowContexts.get(a.id)?.focused === true));
        let target, client;
        for (const candidate of targets) {
          const connection = clients.get(candidate.id);
          if (!connection) continue;
          const visible = await connection.send('Runtime.evaluate', {
            expression: \`location.origin===\${JSON.stringify(connection.origin)} && location.pathname.startsWith('/c/') && location.pathname.split('/')[2]===\${JSON.stringify(conversationId)} && document.visibilityState==='visible'\`,
            returnByValue: true
          });
          if (visible?.result?.value === true && !visible.exceptionDetails) { target = candidate; client = connection; break; }
        }
        if (!client) return;
        const conversation = await callConversationService({ ...serviceConfig, method: 'GetConversation',
          body: { conversationId }, fetcher: conversationServiceFetcher, timeoutMs: 1200 });
        const runState = conversation?.state?.runState ?? conversation?.conversation?.state?.runState;
        if (runState !== 'RUN_STATE_IDLE' || stopped || !wakesEnabled() || clients.get(target.id) !== client || isRunning(conversationId)) return;
        lease = externalAgent.claimWakeDispatch({ parentConversationId: conversationId });
        if (!lease) return;
        const { key, sessions, uncertain } = lease;
        const message = \`External workers finished: \${sessions.map(entry => \`\${entry.sessionId} (\${entry.runId})\`).join(', ')}. Retrieve each result with external_worker_run({ sessionId, runId, waitOnly: true }) and continue the task.\`;
        const res = await client.send('Runtime.evaluate', {
          expression: \`location.origin===\${JSON.stringify(client.origin)} && document.visibilityState==='visible' ? globalThis.__agyPowertoolsWakeParent?.(\${JSON.stringify({ conversationId, message, sessions, key, uncertain })}) : null\`,
          awaitPromise: true,
          returnByValue: true
        });
        const result = res?.result?.value;
        if (!res?.exceptionDetails && result?.ok === true && result.submitted === true && result.key === key) {
          externalAgent.markWakesDispatched(lease);
        } else if (!res?.exceptionDetails && result?.ok === false && result.uncertain !== true && (!lease.uncertain || (result.reason === 'not-submitted' && result.confirmedNotSubmitted === true))
            && ['composer-busy', 'composer-unverifiable', 'wrong-conversation', 'window-hidden', 'running', 'not-submitted', 'invalid-notification'].includes(result.reason)) {
          externalAgent.releaseWakeDispatch(lease);
        } else {
          externalAgent.markWakeDeliveryUncertain(lease);
        }
      } catch {
        if (lease) { try { externalAgent.markWakeDeliveryUncertain(lease); } catch {} }
      }
    }));
  };
  let stateRevSeq = 0;`],
    ['host-wake-poll', "      if (!hubs.length) status('等待 Antigravity 窗口');",
      "      try { await dispatchPendingWakes(hubs); } catch {}\n      if (!hubs.length) status('等待 Antigravity 窗口');"]
  ]);
}

function nativeUi(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('globalThis.__agyPowertoolsWakeParent = wakeParent')) {
    return superseded('Native UI already installs safe parent wake handler');
  }
  return edited(text, [
    ['ui-wake-handler', '    globalThis.__agyPowertools = {', `${marker}
    const wakeReceipts = new Map();
    const wakeAttempts = new Map();
    const wakeReceiptPrefix = 'agy-powertools-wake:';
    const wakeReceiptTtl = 30 * 60_000;
    let sendingParentWake = false;
    function rememberWake(key) {
      const at = Date.now();
      wakeReceipts.set(key, at);
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const name = localStorage.key(i);
          if (name?.startsWith(wakeReceiptPrefix) && at - Number(localStorage.getItem(name)) > wakeReceiptTtl) localStorage.removeItem(name);
        }
        localStorage.setItem(wakeReceiptPrefix + key, String(at));
      } catch {}
    }
    function hasWakeReceipt(key) {
      let at = wakeReceipts.get(key);
      if (at === undefined) { try { at = Number(localStorage.getItem(wakeReceiptPrefix + key)); } catch {} }
      return Number.isFinite(at) && at > 0 && Date.now() - at <= wakeReceiptTtl;
    }
    function forgetWakeAttempt(key) {
      wakeAttempts.get(key)?.watch?.dispose?.();
      wakeAttempts.delete(key);
    }
    function composerContents(box, snapshot, editable) {
      try {
        if (typeof box?.getMediaAttachments !== 'function') return null;
        const media = box.getMediaAttachments();
        const root = snapshot?.toJSON?.()?.root;
        if (!Array.isArray(media) || root?.type !== 'root' || !Array.isArray(root.children)) return null;
        const rich = root.children.some(node => node?.type !== 'paragraph' || !Array.isArray(node.children)
          || node.children.some(child => child?.type !== 'text' || typeof child.text !== 'string'));
        const attached = editable.querySelector?.('[data-lexical-decorator],img,video,audio,[contenteditable="false"]');
        return { busy: Boolean(media.length || rich || attached), text: rich ? '' : root.children.map(node => node.children.map(child => child.text).join('')).join('\\n') };
      } catch { return null; }
    }
    const wakeParent = async ({ conversationId, message, sessions, key, uncertain = false } = {}) => {
      const deliveryUnknown = uncertain || wakeAttempts.has(key);
      let confirmedNotSubmitted = false;
      const notSent = reason => ({ ok: false, reason, ...(confirmedNotSubmitted ? { confirmedNotSubmitted: true } : deliveryUnknown ? { uncertain: true } : {}) });
      if (disposed || !options.enabled || !options.externalSubagents || !options.externalSwarmBridge || !conversationId || currentId() !== conversationId) return notSent('wrong-conversation');
      if (document.visibilityState !== 'visible') return notSent('window-hidden');
      const validId = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{3,127}$/.test(id);
      if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key) || !Array.isArray(sessions) || !sessions.length
          || !sessions.every(session => validId(session?.sessionId) && validId(session?.runId))) return notSent('invalid-notification');
      const nowMs = Date.now();
      for (const [receiptKey, at] of wakeReceipts) if (nowMs - at > wakeReceiptTtl) wakeReceipts.delete(receiptKey);
      for (const [attemptKey, attempt] of wakeAttempts) {
        if (attempt.watch?.status === 'accepted') { rememberWake(attemptKey); forgetWakeAttempt(attemptKey); }
        else if (nowMs - attempt.startedAt > wakeReceiptTtl) forgetWakeAttempt(attemptKey);
      }
      const confirmed = () => { rememberWake(key); forgetWakeAttempt(key); return { ok: true, submitted: true, key }; };
      if (hasWakeReceipt(key)) return confirmed();
      const isRunning = () => isExecActive(adapter.executionState?.(conversationId)) || adapter.runningConversationIds?.()?.includes(conversationId);
      if (sendingParentWake) return { ok: false, reason: 'submission-pending', uncertain: true };
      const belongsToParent = input => !input.closest?.('[data-testid="agy-inline-edit-host"]') && adapter.composerCascadeId?.(input) === conversationId;
      const scopedInputs = [...document.querySelectorAll('[data-testid="conversation-view"] [data-testid="agent-input-box"]')];
      const mainInputs = scopedInputs.filter(belongsToParent);
      if (!mainInputs.length) mainInputs.push(...[...document.querySelectorAll('[data-testid="agent-input-box"]')].filter(belongsToParent));
      if (mainInputs.length !== 1) return notSent('composer-unverifiable');
      const input = mainInputs[0];
      const wakeMark = \`[Powertools wake \${key}]\`;
      const verify = async () => {
        if (typeof adapter.verifyWakeSubmission !== 'function') return null;
        let timer;
        try {
          return await Promise.race([
            adapter.verifyWakeSubmission(input, { conversationId, marker: wakeMark }),
            new Promise(resolve => { timer = setTimeout(() => resolve(null), 600); })
          ]);
        } catch { return null; } finally { clearTimeout(timer); }
      };
      const previous = wakeAttempts.get(key);
      if (deliveryUnknown) {
        if (await verify() === true || previous?.watch?.status === 'accepted') return confirmed();
        if (previous?.watch?.status !== 'not-submitted') return { ok: false, reason: 'submission-pending', uncertain: true };
        confirmedNotSubmitted = true; forgetWakeAttempt(key); return notSent('not-submitted');
      }
      if (isRunning()) return notSent('running');
      if (switchingInProgress || imeComposing || adapter.pendingEdit) return notSent('composer-busy');
      forgetWakeAttempt(key);
      const editableSelector = '[data-lexical-editor="true"][contenteditable="true"]';
      const editable = input.matches?.(editableSelector) ? input : input.querySelector(editableSelector);
      const { box, editor = editable?.__lexicalEditor } = adapter.findComposer?.(input) || {};
      const card = box?.getInputCardElement?.() || editable?.closest?.('.surface-composer-card') || input;
      if (!editable || !card.contains?.(editable) || typeof editor?.getEditorState !== 'function'
          || typeof editor?.update !== 'function' || typeof editor.setEditorState !== 'function'
          || typeof editor.getRootElement !== 'function' || editor.getRootElement() !== editable) return notSent('composer-unverifiable');
      const rootOf = snapshot => snapshot?._nodeMap?.get?.('root');
      const initialState = editor.getEditorState();
      const clean = () => !disposed && document.visibilityState === 'visible' && currentId() === conversationId
        && editable.isConnected && belongsToParent(input) && card.contains?.(editable) && editor.getRootElement() === editable;
      const initial = composerContents(box, initialState, editable);
      if (!clean() || !initial || typeof rootOf(initialState)?.selectEnd !== 'function') return notSent('composer-unverifiable');
      if (initial.busy || initial.text || String(editable.textContent || '') || editor.isComposing?.()) return notSent('composer-busy');
      const ids = sessions.map(entry => \`\${entry.sessionId} (\${entry.runId})\`).join(', ');
      const text = uiText(
        \`外部子智能体已结束：\${ids}。请使用 external_worker_run({ sessionId, runId, waitOnly: true }) 获取各项结果并继续任务。\`,
        typeof message === 'string' && message.trim() ? message : \`External workers finished: \${ids}. Retrieve the results and continue the task.\`
      );
      const hint = \`\${text} \${wakeMark}\`;
      sendingParentWake = true;
      let insertedState;
      let submitted = false;
      try {
        editor.update(() => { rootOf(initialState).selectEnd()?.insertText?.(hint); }, { discrete: true });
        insertedState = editor.getEditorState();
        const stillOurDraft = () => {
          const current = composerContents(box, editor.getEditorState(), editable);
          return clean() && options.enabled && options.externalSubagents && !switchingInProgress && !imeComposing
            && !adapter.pendingEdit && !editor.isComposing?.() && current && !current.busy
            && current.text === hint && editable.textContent === hint;
        };
        const pause = () => new Promise(resolve => setTimeout(resolve, 30));
        for (let i = 0; i <= 5 && stillOurDraft() && !isRunning(); i++) {
          const sendSelector = '[data-testid="send-button"],button[aria-label="Send message"],button[data-agy-original-aria-label="Send message"],button[aria-label="发送消息"],button[aria-label="傳送訊息"]';
          const send = card.querySelector(sendSelector) || input.querySelector(sendSelector);
          if (typeof send?.click === 'function' && !send.disabled && send.getAttribute?.('aria-disabled') !== 'true') {
            const watch = adapter.watchWakeSubmission?.(input, { conversationId, text: hint });
            if (!stillOurDraft() || isRunning()) { watch?.dispose?.(); return notSent('composer-busy'); }
            wakeAttempts.set(key, { watch, startedAt: Date.now() });
            send.click();
            for (let j = 0; j <= 10; j++) {
              if (watch?.status === 'accepted') { submitted = true; return confirmed(); }
              if (watch?.status === 'not-submitted') { confirmedNotSubmitted = true; forgetWakeAttempt(key); return notSent('not-submitted'); }
              if (j < 10) await pause();
            }
            if (await verify() === true || watch?.status === 'accepted') { submitted = true; return confirmed(); }
            if (watch?.status === 'not-submitted') { confirmedNotSubmitted = true; forgetWakeAttempt(key); return notSent('not-submitted'); }
            return { ok: false, reason: 'submission-pending', uncertain: true };
          }
          if (i < 5) await pause();
        }
        return notSent('not-submitted');
      } finally {
        sendingParentWake = false;
        const current = clean() && editor.getEditorState() === insertedState ? composerContents(box, insertedState, editable) : null;
        if (!submitted && current && !current.busy && current.text === hint
            && editable.textContent === hint && !imeComposing && !editor.isComposing?.()) editor.setEditorState(initialState);
      }
    };
    globalThis.__agyPowertoolsWakeParent = wakeParent;
    globalThis.__agyPowertools = {`],
    ['ui-wake-dispose', "for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(new Error('已断开')); } pending.clear();",
      `for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(new Error('已断开')); } pending.clear();
        if (globalThis.__agyPowertoolsWakeParent === wakeParent) delete globalThis.__agyPowertoolsWakeParent;
        wakeReceipts.clear();
        for (const key of wakeAttempts.keys()) forgetWakeAttempt(key);`]
  ]);
}

function externalAgent(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('export function assertExternalWorkerOwner(') && text.includes('claimWakeDispatch(')) {
    return superseded('Native external agent already supports individual abort, process tree cleanup, and parent wake queue');
  }
  const hasTree = text.includes('./worker-process-tree.mjs');
  return sequence(text,
    s => edited(s, [
      ['agent-wake-constants', 'export const EXTERNAL_PERMISSIONS =',
        `${marker}
const WAKE_TTL_MS = 24 * 60 * 60_000;
const WAKE_LEASE_MS = 5 * 60_000;
const WAKE_TERMINAL_STATUSES = new Set(['completed', 'aborted', 'failed', 'timeout']);
function wakeQueueFilePath(dataDir) {
  return join(dataDir, 'external-workers', 'wake-queue.json');
}
function normalizeWakeOptions(wakeParentOnFinish, wakeMode) {
  if (wakeParentOnFinish !== true) return { wakeParentOnFinish: false, wakeMode: 'all' };
  return { wakeParentOnFinish: true, wakeMode: wakeMode === 'each' ? 'each' : 'all' };
}
export function assertExternalWorkerOwner(owner, caller) {
  const expected = normalizeConversationId(owner);
  const actual = normalizeConversationId(caller);
  if (!actual || !expected || expected !== actual) {
    throw makeCodedError(actual ? 'parent-conversation-mismatch' : 'parent-conversation-unverified',
      'The current Antigravity conversation is not verified as the owner of this worker');
  }
}
export const EXTERNAL_PERMISSIONS =`],
      ...(!hasTree ? [
        ['agent-tree-import', /^import \{ manageWorkerTermination \} from '\.\/worker-process\.mjs';$/m,
          "import { createWorkerProcessScope, destroyWorkerStdio } from './worker-process-tree.mjs';"],
        ['agent-spawn-scope', `function spawnSandboxedProcess({ execCmd, execArgs, safeCwd, env, clampedTimeout, signal }) {
  return new Promise((resolvePromise, rejectPromise) => {`,
          `function spawnSandboxedProcess({ execCmd, execArgs, safeCwd, env, clampedTimeout, signal }) {
  const processScope = createWorkerProcessScope();
  const startup = processScope.prepare();
  const run = async () => {
    const job = startup ? await startup : null;
    return await new Promise((resolvePromise, rejectPromise) => {`],
        ['agent-spawn-start', `    let child;
    try {
      child = spawn(execCmd, execArgs, {
        cwd: safeCwd,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: process.platform !== 'win32',
        windowsHide: true,
        shell: false
      });
    } catch (err) {
      finish(null, {
        ok: false,
        exitCode: -1,
        spawnErrorCode: err?.code || '',
        durationMs: Math.max(0, Date.now() - startedAt),
        output: \`Failed to spawn: \${err?.message || err}\`
      });
      return;
    }

    termination = manageWorkerTermination(child, completeChild);`,
          `    let tracked;
    try {
      tracked = processScope.start(execCmd, execArgs, {
        cwd: safeCwd,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: process.platform !== 'win32',
        windowsHide: true,
        shell: false
      }, job);
    } catch (err) {
      finish(null, {
        ok: false,
        exitCode: -1,
        spawnErrorCode: err?.code || '',
        durationMs: Math.max(0, Date.now() - startedAt),
        output: \`Failed to spawn: \${err?.message || err}\`
      });
      return;
    }
    const { child, terminate: terminateTree } = tracked;
    let treeCleanup;
    termination = {
      terminate: () => (treeCleanup ??= terminateTree().catch(() => { destroyWorkerStdio(child); })),
      dispose: () => {}
    };`],
        ['agent-spawn-exit', `    child.once('close', completeChild);`,
          `    child.once('exit', () => { treeCleanup ??= processScope.close(); });
    child.once('close', async code => { if (treeCleanup) await treeCleanup; completeChild(code); });`],
        ['agent-spawn-finally', `      if (aborted) {\n        finish(createAbortError(signal?.reason));\n        return;\n      }\n      finish(null, {\n        ok: !timedOut && code === 0,`,
          `      if (aborted) {\n        finish(createAbortError(signal?.reason));\n        return;\n      }\n      finish(null, {\n        ok: !timedOut && code === 0,`],
        ['agent-spawn-wrap-end', `        durationMs,\n        output: timedOut ? \`\${output}\\n[Timed out after \${clampedTimeout}ms]\`.trim() : output\n      });\n    }\n  });\n}`,
          `        durationMs,\n        output: timedOut ? \`\${output}\\n[Timed out after \${clampedTimeout}ms]\`.trim() : output\n      });\n    }\n  });\n  };\n  return run().finally(() => processScope.close());\n}`]
      ] : [])
    ]),
    s => edited(s, [
      ['service-wake-methods', '  function persistLiveRecord(record) {', `  function persistLiveRecord(record) {`],
      ['service-wake-impl', '  function isInCooldown(key) {', `  const wakeConsumptionDir = join(dataDir, 'external-workers', 'wake-consumed');
  const wakeConsumptionPath = runId => join(wakeConsumptionDir, \`\${runId}.json\`);
  function consumedWake(entry) {
    try {
      const receipt = JSON.parse(readFileSync(wakeConsumptionPath(entry.runId), 'utf8'));
      return receipt?.sessionId === entry.sessionId && receipt.expiresAt > now();
    } catch { return false; }
  }
  function updateWakeQueue(update = entries => entries) {
    const path = wakeQueueFilePath(dataDir);
    let raw = null;
    try { raw = JSON.parse(readFileSync(path, 'utf8')); } catch {}
    const entries = Array.isArray(raw?.entries) ? raw.entries : [];
    const pending = entries.flatMap(entry => {
      const runId = entry?.runId || entry?.id;
      if (!isValidSessionId(runId) || !isValidSessionId(entry?.sessionId) || !normalizeConversationId(entry.parentConversationId)
          || !WAKE_TERMINAL_STATUSES.has(entry.status) || !(entry.expiresAt > now())) return [];
      const normalized = entry.runId === runId ? entry : { ...entry, runId };
      return consumedWake(normalized) ? [] : [normalized];
    });
    const next = update(pending);
    if (next !== pending || pending.length !== entries.length || pending.some((entry, i) => entry !== entries[i])) {
      atomicWriteJson(path, { version: 2, entries: next }, { mode: 0o600, dirMode: 0o700 });
    }
    return next;
  }
  function enqueueWake(record) {
    const { sessionId, runId } = record;
    const parentConversationId = normalizeConversationId(record.parentConversationId);
    if (record.wakeParentOnFinish !== true || !isValidSessionId(runId) || !parentConversationId || !WAKE_TERMINAL_STATUSES.has(record.status)) return;
    const finishedAt = record.finishedAt ?? now();
    const expiresAt = finishedAt + WAKE_TTL_MS;
    if (expiresAt <= now() || consumedWake({ sessionId, runId })) return;
    updateWakeQueue(entries => entries.some(entry => entry.sessionId === sessionId && entry.runId === runId) ? entries : [...entries, {
      id: runId, runId, sessionId, parentConversationId, status: record.status,
      wakeMode: normalizeWakeOptions(true, record.wakeMode).wakeMode, finishedAt, expiresAt
    }]);
  }
  function readyWakeEntries(entries, active) {
    const ts = now();
    const leasedParents = new Set(entries.filter(entry => entry.dispatching?.until > ts).map(entry => entry.parentConversationId));
    const runningParents = new Set(active.filter(worker => worker.wakeParentOnFinish === true).map(worker => worker.parentConversationId));
    return entries.filter(entry => !leasedParents.has(entry.parentConversationId)
      && (entry.wakeMode === 'each' || !runningParents.has(entry.parentConversationId)));
  }
  function listPendingWakes({ readyOnly = false } = {}) {
    const { active } = getWorkerStatus();
    const entries = updateWakeQueue();
    return readyOnly ? readyWakeEntries(entries, active) : entries;
  }
  function claimWakeDispatch({ parentConversationId } = {}) {
    const parent = normalizeConversationId(parentConversationId);
    if (!parent) return null;
    const { active } = getWorkerStatus();
    let dispatch = null;
    updateWakeQueue(entries => {
      const ready = readyWakeEntries(entries, active).filter(entry => entry.parentConversationId === parent);
      const first = ready.sort((a, b) => (a.lastDispatchAt ?? a.finishedAt) - (b.lastDispatchAt ?? b.finishedAt))[0];
      if (!first) return entries;
      const batch = first.dispatchKey ? ready.filter(entry => entry.dispatchKey === first.dispatchKey)
        : (first.wakeMode === 'each' ? [first] : ready.filter(entry => entry.wakeMode === 'all' && !entry.dispatchKey));
      const uncertain = Boolean(first.uncertain || first.dispatching);
      const key = first.dispatchKey || createHash('sha256').update(JSON.stringify([parent,
        batch.map(entry => [entry.sessionId, entry.runId]).sort((a, b) => a[1].localeCompare(b[1]))])).digest('hex');
      const token = randomBytes(16).toString('hex');
      const selected = new Set(batch);
      const until = now() + WAKE_LEASE_MS;
      dispatch = { key, token, uncertain, parentConversationId: parent, sessions: batch.map(({ id, runId, sessionId, status }) => ({ id, runId, sessionId, status })) };
      return entries.map(entry => selected.has(entry) ? { ...entry, dispatchKey: key, lastDispatchAt: now(), dispatching: { token, until } } : entry);
    });
    return dispatch;
  }
  function removeWakeEntries(matches) {
    let removed = 0;
    updateWakeQueue(entries => {
      const kept = entries.filter(entry => !matches(entry));
      removed = entries.length - kept.length;
      return removed ? kept : entries;
    });
    return { ok: true, removed };
  }
  function wakeLeaseMatches(entry, key, token) {
    return Boolean(key && token && entry.dispatchKey === key && entry.dispatching?.token === token);
  }
  function markWakesDispatched({ key, token } = {}) { return removeWakeEntries(entry => wakeLeaseMatches(entry, key, token)); }
  function updateWakeDispatch({ key, token }, patch) {
    updateWakeQueue(entries => !entries.some(entry => wakeLeaseMatches(entry, key, token)) ? entries
      : entries.map(entry => wakeLeaseMatches(entry, key, token) ? { ...entry, ...patch } : entry));
  }
  function markWakeDeliveryUncertain(lease = {}) { updateWakeDispatch(lease, { uncertain: true }); }
  function releaseWakeDispatch(lease = {}) { updateWakeDispatch(lease, { dispatching: undefined, uncertain: undefined }); }
  function consumeWakeEntries({ sessionIds = [], runId, archivePending = false } = {}) {
    const set = new Set(sessionIds.filter(isValidSessionId));
    if (!isValidSessionId(runId) || !set.size) return { ok: true, removed: 0 };
    if (archivePending && set.size === 1) {
      const sessionId = set.values().next().value;
      atomicWriteJson(wakeConsumptionPath(runId), { sessionId, runId, expiresAt: now() + WAKE_TTL_MS }, { mode: 0o600, dirMode: 0o700 });
    }
    return removeWakeEntries(entry => set.has(entry.sessionId) && runId === entry.runId);
  }
  function getVerifiedParentConversation({ env: callerEnv = env, ...options } = {}) {
    return resolveParentConversationId({ ...options, dataDir, home, env: callerEnv, appDataDir, now, verifiedOnly: true });
  }
  function validateWorkerParent({ claimed, caller, requireOwner, wake, owner, context }) {
    const explicit = normalizeConversationId(claimed);
    const known = normalizeConversationId(owner);
    const verified = requireOwner ? normalizeConversationId(caller) : (wake ? getVerifiedParentConversation(context) : '');
    if (requireOwner && owner !== undefined && verified) assertExternalWorkerOwner(known, verified);
    if ((requireOwner || wake) && ((claimed && !explicit) || (explicit && verified && explicit !== verified))) {
      throw makeCodedError('parent-conversation-mismatch', 'parentConversationId does not match the verified Antigravity conversation');
    }
    if (wake && known && verified && known !== verified) assertExternalWorkerOwner(known, verified);
    const parent = known || verified || explicit;
    if (wake && !verified) {
      throw makeCodedError('parent-conversation-unverified', 'Automatic wakes require a verified Antigravity conversation');
    }
    return parent;
  }
  function isInCooldown(key) {`],
      ['tracked-wake-opts', `    onProgress,
    resumeSession = null,
    initialSessionId = '',
    parentConversationId = ''`,
        `    onStart,
    onProgress,
    wakeParentOnFinish,
    wakeMode,
    resumeSession = null,
    initialSessionId = '',
    parentConversationId = ''`],
      ['tracked-wake-onstart', "      summary: '',\n      error: ''\n    };\n    persistLiveRecord(liveRecord);",
        `      summary: '',
      error: ''
    };
    const wake = normalizeWakeOptions(wakeParentOnFinish, wakeMode);
    if (wake.wakeParentOnFinish) { liveRecord.wakeParentOnFinish = true; liveRecord.wakeMode = wake.wakeMode; }
    persistLiveRecord(liveRecord);
    onStart?.({ sessionId: currentSessionId, runId, parentConversationId: effectiveParentConversationId });`],
      ['tracked-wake-finish', '      persistLiveRecord(liveRecord);\n      recordSuccess(parsedTarget.canonical, result.durationMs);',
        '      persistLiveRecord(liveRecord);\n      enqueueWake(liveRecord);\n      recordSuccess(parsedTarget.canonical, result.durationMs);'],
      ['tracked-wake-fail', '      persistLiveRecord(liveRecord);\n      if (!isAbort) recordFailure(parsedTarget.canonical, err, err?.status);',
        '      persistLiveRecord(liveRecord);\n      enqueueWake(liveRecord);\n      if (!isAbort) recordFailure(parsedTarget.canonical, err, err?.status);'],
      ['runworker-wake-params', `    parentConversationId = '',
    conversationId = '',
    meta = null,`,
        `    parentConversationId = '',
    conversationId = '',
    callerConversationId,
    requireOwner = false,
    expectedRunId,
    wakeParentOnFinish,
    wakeMode,
    onStart,
    meta = null,`],
      ['runworker-validate-parent', /    return await executeTrackedWorker\(\{\r?\n      parsedTarget,\r?\n(      companionAdapter,\r?\n)?      prompt,\r?\n      role: effectiveRole,/,
        (_m, compLine = '') => `    let validatedParent;
    try {
      validatedParent = validateWorkerParent({ claimed: parentConversationId || conversationId,
        caller: callerConversationId, requireOwner, wake: wakeParentOnFinish === true, context: { meta, prompt, role: effectiveRole, cwd: effectiveCwd } });
    } catch (err) {
      return { ok: false, code: err.code, error: err.message };
    }
    const finalParentConversationId = validatedParent || resolvedParentConversationId;
    return await executeTrackedWorker({
      parsedTarget,
${compLine}      prompt,
      role: effectiveRole,`],
      ['runworker-pass-wake', `      onProgress,
      initialSessionId: cleanInitialId,
      parentConversationId: resolvedParentConversationId`,
        `      onStart,
      onProgress,
      wakeParentOnFinish,
      wakeMode,
      initialSessionId: cleanInitialId,
      parentConversationId: finalParentConversationId`],
      ['continue-wake-params', /(    reasoningEffort = '',\n(?:    (?:serviceTier = '',|images = \[\],|ephemeral = false,)\n)*    parentConversationId = '',\n    conversationId = '',\n)(    contextWindow,\n    maxTokens,\n    maxSteps = DEFAULT_MAX_STEPS,\n    timeoutMs = DEFAULT_WORKER_TIMEOUT_MS,\n    idleTimeoutMs,\n    enableProviderWebSearch = true,\n    signal,\n)(    onProgress,\n    ignoreDisabled = false)/,
        (_match, head, mid) => `${head}    callerConversationId,
    requireOwner = false,
    expectedRunId,
${mid}    onStart,
    onProgress,
    wakeParentOnFinish,
    wakeMode,
    ignoreDisabled = false`],
      ['continue-runid-guard', '    const session = readSessionRecord(dataDir, cleanId);\n    if (!session) {',
        `    const session = readSessionRecord(dataDir, cleanId);
    if (!session) {`],
      ['continue-pass-wake', `      onProgress,
      resumeSession: session,
      parentConversationId: inheritedParent`,
        `      onStart,
      onProgress,
      wakeParentOnFinish,
      wakeMode,
      resumeSession: session,
      parentConversationId: inheritedParent`],
      ['continue-check-run', `    const inheritedParent = normalizeConversationId(session.parentConversationId)`,
        `    if (expectedRunId && session.runId && expectedRunId !== session.runId) {
      return { ok: false, code: 'worker-run-changed', error: 'The worker continued in another run' };
    }
    try {
      validateWorkerParent({ claimed: parentConversationId || conversationId, caller: callerConversationId,
        requireOwner, wake: wakeParentOnFinish === true, owner: session.parentConversationId,
        context: { prompt, role: session.role || 'External Worker', cwd: session.cwd || cwd || '' } });
    } catch (err) {
      return { ok: false, code: err.code, error: err.message };
    }
    const inheritedParent = normalizeConversationId(session.parentConversationId)`],
      ['abort-worker-runid', `  function abortWorker({ sessionId } = {}) {
    const cleanId = typeof sessionId === 'string' ? sessionId.trim() : '';
    if (!isValidSessionId(cleanId)) {
      return { ok: false, code: 'invalid-session-id', error: 'Invalid sessionId format' };
    }

    let inProcess = false;
    const controller = activeControllers.get(cleanId);
    if (controller) {
      inProcess = true;
      controller.abort(createAbortError('Aborted by user'));
    }

    const markerDir = join(dataDir, 'external-workers', 'abort');
    mkdirSync(markerDir, { recursive: true, mode: 0o700 });
    atomicWriteJson(abortMarkerPath(dataDir, cleanId), {
      sessionId: cleanId,
      abortedAt: now(),
      byPid: process.pid
    }, { mode: 0o600, dirMode: 0o700 });

    return { ok: true, sessionId: cleanId, signaled: true, inProcess };
  }`,
        `  function abortWorker({ sessionId, runId, callerConversationId, requireOwner = false } = {}) {
    const cleanId = typeof sessionId === 'string' ? sessionId.trim() : '';
    if (!isValidSessionId(cleanId)) {
      return { ok: false, code: 'invalid-session-id', error: 'Invalid sessionId format' };
    }
    const snap = readLiveStatusSnapshot(dataDir);
    const active = snap.active.find(r => r.sessionId === cleanId || r.runId === cleanId);
    const entry = active || snap.recent.find(r => r.sessionId === cleanId || r.runId === cleanId) || readSessionRecord(dataDir, cleanId);
    if (entry && requireOwner && callerConversationId) {
      try { assertExternalWorkerOwner(entry.parentConversationId, callerConversationId); }
      catch (err) { return { ok: false, sessionId: cleanId, signaled: false, inProcess: false, code: err.code, error: err.message }; }
    }
    if (entry && runId && runId !== entry.runId) {
      return { ok: false, sessionId: cleanId, signaled: false, inProcess: false, code: 'worker-run-changed', error: 'The worker continued in another run' };
    }
    const sid = entry?.sessionId || cleanId;
    const rid = entry?.runId || '';
    if (entry && !active && entry.status !== 'running') {
      return { ok: true, sessionId: sid, ...(rid ? { runId: rid } : {}), signaled: false, inProcess: false, status: entry.status };
    }
    let inProcess = false;
    const controller = (rid && activeControllers.get(rid)) || activeControllers.get(sid);
    if (controller) {
      inProcess = true;
      controller.abort(createAbortError('Aborted by user'));
    }
    const markerDir = join(dataDir, 'external-workers', 'abort');
    mkdirSync(markerDir, { recursive: true, mode: 0o700 });
    atomicWriteJson(abortMarkerPath(dataDir, rid || sid), {
      sessionId: sid, ...(rid ? { runId: rid } : {}), abortedAt: now(), byPid: process.pid
    }, { mode: 0o600, dirMode: 0o700 });
    if (rid && sid !== rid) {
      atomicWriteJson(abortMarkerPath(dataDir, sid), { sessionId: sid, runId: rid, abortedAt: now(), byPid: process.pid }, { mode: 0o600, dirMode: 0o700 });
    }
    return { ok: true, sessionId: sid, ...(rid ? { runId: rid } : {}), signaled: true, inProcess, status: 'abort-requested' };
  }`],
      ['status-include-detail', '  function getWorkerStatus({ sessionId, conversationId = \'\', includeUnscoped = false } = {}) {',
        '  function getWorkerStatus({ sessionId, conversationId = \'\', includeUnscoped = false, includeDetail = false } = {}) {'],
      ['status-return-detail', '        return { ok: true, found: true, worker: foundActive, active, recent };\n      }\n      const foundRecent = recent.find(r => r.sessionId === cleanId || r.runId === cleanId);\n      if (foundRecent) {\n        return { ok: true, found: true, worker: foundRecent, active, recent };',
        '        const rawDet = includeDetail ? readSessionRecord(dataDir, foundActive.sessionId) : null;\n        return { ok: true, found: true, worker: foundActive, ...(rawDet ? { session: buildNormalizedSessionDetail(rawDet) } : {}), active, recent };\n      }\n      const foundRecent = recent.find(r => r.sessionId === cleanId || r.runId === cleanId);\n      if (foundRecent) {\n        const rawDet = includeDetail ? readSessionRecord(dataDir, foundRecent.sessionId) : null;\n        return { ok: true, found: true, worker: foundRecent, ...(rawDet ? { session: buildNormalizedSessionDetail(rawDet) } : {}), active, recent };'],
      ['service-return-wake', '    abortWorker,\n    markSessionError',
        `    getVerifiedParentConversation,
    abortWorker,
    markSessionError,
    listPendingWakes,
    claimWakeDispatch,
    releaseWakeDispatch,
    markWakeDeliveryUncertain,
    markWakesDispatched,
    consumeWakeEntries`]
    ]));
}

function mcp(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const hasAbort = text.includes("name: 'external_worker_abort'") && text.includes('wakeParentOnFinish');
  const hasVisibilityFix = text.includes('function resolveEffectiveParent(');
  if (hasAbort && hasVisibilityFix) {
    return superseded('MCP already exposes individual abort, async wake, and fallback visibility resolution');
  }
  if (hasAbort && !hasVisibilityFix) {
    return sequence(text,
      s => edited(s, [
        ['mcp-vis-helper', '  function verifiedCaller(meta, toolName) {',
          `${marker}\n${visibilityHelper}\n  function verifiedCaller(meta, toolName) {`],
        ['mcp-vis-abort', "    const caller = verifiedCaller(meta, toolName);\n    validateClaim(args, caller);\n    const result = await service.abortWorker({ sessionId: cleanId, runId: args.runId, callerConversationId: caller, requireOwner: true });",
          `    const caller = verifiedCaller(meta, toolName);
    validateClaim(args, caller);
    const effectiveCaller = caller || resolveEffectiveParent(args, meta, toolName);
    const result = await service.abortWorker({ sessionId: cleanId, runId: args.runId, callerConversationId: effectiveCaller, requireOwner: Boolean(caller) });`],
        ['mcp-vis-wait', "      assertExternalWorkerOwner(current.parentConversationId, caller);",
          `      if (caller || current.parentConversationId) {
        if (caller) assertExternalWorkerOwner(current.parentConversationId, caller);
        else if (effectiveCaller && normalizeConversationId(current.parentConversationId) !== effectiveCaller) {
          assertExternalWorkerOwner(current.parentConversationId, effectiveCaller);
        }
      }`],
        ['mcp-vis-run', '    const resolvedParentConversationId = caller;',
          '    const resolvedParentConversationId = caller || resolveEffectiveParent(args, meta, \'external_worker_run\');'],
        ['mcp-vis-runopts', '      requireOwner: true,\n      callerConversationId: caller,',
          '      requireOwner: Boolean(caller),\n      callerConversationId: resolvedParentConversationId,'],
        ['mcp-vis-list', "    const ownScope = caller && (!requested || requested === caller) ? caller : '';",
          "    const ownScope = caller ? ((!requested || requested === caller) ? caller : '') : (requested || resolveEffectiveParent(args, meta, 'external_list_workers'));"]
      ]));
  }
  const schema = workerRunSchema(text);
  if (!schema) return missing('external-worker-run-schema');
  return sequence(text,
    s => edited(s, [
      ['mcp-import-owner', /^  createExternalAgentService,$/m,
        `${marker}\n  assertExternalWorkerOwner,\n  createExternalAgentService,`],
      ['mcp-abort-tool', '  {\n    name: \'external_worker_run\',', `  {
    name: 'external_worker_abort',
    description: 'Stop a single external worker without stopping any other sessions.',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: { type: 'string', description: 'Session ID of the worker to stop.' },
        runId: { type: 'string', description: 'Optional exact run to stop. A newer run is not stopped.' },
        parentConversationId: { type: 'string', description: 'Optional owner ID to verify against the host context.' }
      },
      required: ['sessionId'],
      additionalProperties: false
    }
  },
  {
    name: 'external_worker_run',`],
      ['mcp-run-schema-fields', '        waitOnly: {', `        runId: {
          type: 'string',
          description: 'Optional exact run for waitOnly or abort. A newer run is not returned or stopped.'
        },
        abort: {
          type: 'boolean',
          description: 'Stop the worker identified by sessionId without requiring a prompt.'
        },
        wakeParentOnFinish: {
          type: 'boolean',
          description: 'When true, notify the owning conversation when it is idle and visible after this worker finishes.'
        },
        wakeMode: {
          type: 'string',
          enum: ['all', 'each'],
          default: 'all',
          description: 'Use all to wake once after all opted-in workers for the parent finish, or each to wake for individual results.'
        },
        waitOnly: {`],
      ['mcp-still-runid', '    sessionId,', '    sessionId,\n    ...((worker?.runId || job?.runId) ? { runId: worker?.runId || job.runId } : {}),'],
      ['mcp-create-opts', 'export function createExternalAgentMcpServer({\n  service: injectedService,\n  dataDir = resolveDataDir(),',
        'export function createExternalAgentMcpServer({\n  service: injectedService,\n  dataDir = resolveDataDir(),\n  env,\n  getBoundConversationId,'],
      ['mcp-create-svc', 'const service = injectedService || createExternalAgentService({ dataDir });',
        'const service = injectedService || createExternalAgentService({ dataDir, env });'],
      ['mcp-abort-helper', '  async function waitOnBackgroundJob(', `  function verifiedCaller(meta, toolName) {
    const bound = normalizeConversationId(getBoundConversationId?.({ meta, toolName }));
    if (bound) return bound;
    const context = env === undefined ? {} : { env };
    return service.getVerifiedParentConversation?.(context) ?? resolveParentConversationId({ ...context, verifiedOnly: true });
  }
${visibilityHelper}
  function validateClaim(args, caller) {
    const claim = args.parentConversationId || args.conversationId;
    if (claim && (!normalizeConversationId(claim) || (caller && normalizeConversationId(claim) !== caller))) {
      throw Object.assign(new Error('parentConversationId does not match the verified host conversation'), { code: 'parent-conversation-mismatch' });
    }
  }
  async function handleExternalWorkerAbort(args, meta, toolName) {
    const cleanId = typeof args.sessionId === 'string' ? args.sessionId.trim() : '';
    if (!cleanId) return { ok: false, code: 'session-id-required', error: 'sessionId is required to abort a worker' };
    const caller = verifiedCaller(meta, toolName);
    validateClaim(args, caller);
    const effectiveCaller = caller || resolveEffectiveParent(args, meta, toolName);
    const result = await service.abortWorker({
      sessionId: cleanId, runId: args.runId, callerConversationId: effectiveCaller, requireOwner: Boolean(caller)
    });
    const job = backgroundJobs.get(result?.sessionId || cleanId);
    if (result?.signaled && job && job.runId === result.runId) {
      job.abortRequested = true;
      backgroundJobs.delete(job.sessionId);
    }
    return result;
  }
  async function returnRetrievedResult(result) {
    if (result?.stillRunning !== true && result?.sessionId && result?.runId) {
      try { await service.consumeWakeEntries?.({ sessionIds: [result.sessionId], runId: result.runId }); } catch {}
    }
    return result;
  }
  async function waitOnBackgroundJob(`],
      ['mcp-handle-run-abort', '  async function handleExternalWorkerRun(args, { signal, onProgress, meta = null }) {',
        `  async function handleExternalWorkerRun(args, { signal, onProgress, meta = null }) {
    if (args.abort === true) return handleExternalWorkerAbort(args, meta, 'external_worker_run');`],
      ['mcp-run-resolved-parent', '    const resolvedParentConversationId = existingResumeParent || resolveParentConversationId({',
        `    const caller = verifiedCaller(meta, 'external_worker_run');
    validateClaim(args, caller);
    const resolvedParentConversationId = caller || existingResumeParent || resolveParentConversationId({`],
      ['mcp-runopts-wake', '      ...(resolvedParentConversationId ? { parentConversationId: resolvedParentConversationId } : {}),',
        `      ...(resolvedParentConversationId ? { parentConversationId: resolvedParentConversationId } : {}),
      requireOwner: Boolean(caller),
      callerConversationId: resolvedParentConversationId,
      expectedRunId: args.runId,
      wakeParentOnFinish: (() => {
        if (args.wakeParentOnFinish !== true) return false;
        try {
          const cur = JSON.parse(readFileSync(join(dataDir, 'settings.json'), 'utf8'));
          return cur?.enabled !== false && cur?.externalSubagents === true && cur?.externalSwarmBridge === true;
        } catch { return false; }
      })(),
      wakeMode: args.wakeMode,
      onStart: info => { job.runId = info.runId; if (info.parentConversationId) job.parentConversationId = info.parentConversationId; },`],
      ['mcp-run-ret', '    return await waitOnBackgroundJob(job, { waitMs, signal, onProgress });',
        '    return returnRetrievedResult(await waitOnBackgroundJob(job, { waitMs, signal, onProgress }));'],
      ['mcp-wait-consume', '      if (currentStatus !== \'running\') {\n        return normalizeDiskSessionResult(cleanSessionId, diskDetail, worker);\n      }',
        '      if (currentStatus !== \'running\') {\n        return returnRetrievedResult(normalizeDiskSessionResult(cleanSessionId, diskDetail, worker));\n      }'],
      ['mcp-dispatch-abort', "      } else if (name === 'external_worker_run') {",
        "      } else if (name === 'external_worker_abort') {\n        payload = await handleExternalWorkerAbort(args, params?._meta, name);\n      } else if (name === 'external_worker_run') {"]
    ]));
}

function skillDoc(text) {
  if (text.includes('external_worker_abort')) {
    return superseded('Skill doc already documents external_worker_abort and wakeParentOnFinish');
  }
  if (!text.includes('Call these 3 tools directly with `call_mcp_tool`:')) {
    return superseded('Skill doc format differs from target');
  }
  return edited(text, [
    ['skill-tools-count', 'Call these 3 tools directly with `call_mcp_tool`:', 'Call these 4 tools directly with `call_mcp_tool`:'],
    ['skill-abort-entry', '## 3. Target Formats and Exact Model Slugs',
      `4. \`external_worker_abort\`
   - Pass \`sessionId\` to stop one worker owned by the current conversation.
   - Supply \`runId\` with \`waitOnly\` or abort when you want to require that exact run.

## 3. Target Formats and Exact Model Slugs`]
  ]);
}

function mcpAbortOnlyOnNativeWakeup(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes("name: 'external_worker_abort'")) {
    return superseded('MCP already exposes external_worker_abort alongside native external-wakeup');
  }
  return edited(text, [
    ['mcp-abort-tool-native', "  {\n    name: 'external_worker_run',", `  ${marker}
  {
    name: 'external_worker_abort',
    description: 'Stop a single external worker without stopping any other sessions.',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: { type: 'string', description: 'Session ID of the worker to stop.' },
        runId: { type: 'string', description: 'Optional exact run to stop. A newer run is not stopped.' }
      },
      required: ['sessionId'],
      additionalProperties: false
    }
  },
  {
    name: 'external_worker_run',`],
    ['mcp-abort-handler-native', '  async function handleExternalWorkerRun(', `  async function handleExternalWorkerAbort(args) {
    const cleanId = typeof args?.sessionId === 'string' ? args.sessionId.trim() : '';
    if (!cleanId) return { ok: false, code: 'session-id-required', error: 'sessionId is required to abort a worker' };
    const job = backgroundJobs.get(cleanId);
    if (args?.runId && job?.runId && job.runId !== args.runId) {
      return { ok: false, sessionId: cleanId, signaled: false, code: 'worker-run-changed', error: 'The worker continued in another run' };
    }
    const result = typeof service.abortWorker === 'function'
      ? await service.abortWorker({ sessionId: cleanId })
      : { ok: false, code: 'abort-unsupported', error: 'abortWorker unavailable' };
    if (result?.signaled && job) {
      job.abortRequested = true;
      backgroundJobs.delete(cleanId);
    }
    return result;
  }

  async function handleExternalWorkerRun(`],
    ['mcp-dispatch-abort-native', "      } else if (name === 'external_worker_run') {",
      "      } else if (name === 'external_worker_abort') {\n        payload = await handleExternalWorkerAbort(args);\n      } else if (name === 'external_worker_run') {"]
  ]);
}

function skillDocAbortOnly(text) {
  if (text.includes('`external_worker_abort`')) {
    return superseded('Skill doc already documents external_worker_abort');
  }
  const maxIndex = Math.max(3, ...[...text.matchAll(/^(\d+)\.\s+`external_/gm)].map(m => Number(m[1])));
  const nextIndex = maxIndex + 1;
  return edited(text, [
    ['skill-tools-count-native', /^Call these \d+ tools directly with `call_mcp_tool`:$/m,
      `Call these ${nextIndex} tools directly with \`call_mcp_tool\`:`],
    ['skill-abort-entry-native', '## 3. Target Formats and Exact Model Slugs',
      `${nextIndex}. \`external_worker_abort\`
   - Pass \`sessionId\` (and optional \`runId\`) to stop a single background worker without affecting other running sessions.

## 3. Target Formats and Exact Model Slugs`]
  ]);
}

export function apply(dir) {
  if (existsSync(join(dir, 'lib/external-wakeup.mjs'))) {
    const mcpSource = readFileSync(join(dir, 'scripts/external-agent-mcp.mjs'), 'utf8');
    if (mcpSource.includes("name: 'external_stop_worker'") && mcpSource.includes("name === 'external_stop_worker'")
        && mcpSource.includes('expectedRunId:') && mcpSource.includes('ownerConversationId:') && mcpSource.includes('markBatchAcked(')) {
      return superseded('Native external-wakeup and external_stop_worker handle owner, exact run and acknowledgement');
    }
    const retiredByNativeWakeup = () => superseded('Native external-wakeup.mjs (#437) and worker-process.mjs already provide official reactive wakeup and Windows process-tree termination');
    return applyModule(dir, [
      ['lib/codex-bridge.mjs', retiredByNativeWakeup],
      ['lib/native-client.js', retiredByNativeWakeup],
      ['lib/native-host.mjs', retiredByNativeWakeup],
      ['lib/native-ui.js', retiredByNativeWakeup],
      ['lib/external-agent.mjs', retiredByNativeWakeup],
      ['scripts/external-agent-mcp.mjs', mcpAbortOnlyOnNativeWakeup],
      ['skills/external-subagent/SKILL.md', skillDocAbortOnly]
    ]);
  }
  return applyModule(dir, [
    ['lib/codex-bridge.mjs', codexBridge],
    ['lib/native-client.js', nativeClient],
    ['lib/native-host.mjs', nativeHost],
    ['lib/native-ui.js', nativeUi],
    ['lib/external-agent.mjs', externalAgent],
    ['scripts/external-agent-mcp.mjs', mcp],
    ['skills/external-subagent/SKILL.md', skillDoc]
  ], absentSupport(dir, ['worker-group.mjs', 'worker-job.ps1', 'worker-process-tree.mjs']));
}
