import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';
import { absentSupport, editScope, missing, sequence, superseded, workerRunSchema } from '../support/patch-scopes.mjs';

const marker = '/* __AGY_WORKER_LIMITS_V1__ */';
const edited = (text, edits) => applyAnchorEdits(text, { edits });
const modelScope = /^export function estimateModelContextWindow\([^\n]*\) \{[\s\S]*?^\}/m;

function modelContext(text) {
  return editScope(text, 'estimate-model-context', modelScope, block => {
    const v4 = /^[ \t]*if[^\n]*deepseek[^\n]*v4[^\n]*return (?:1_000_000|1000000);/im;
    const old = /^[ \t]*if[^\n]*deepseek[^\n]*return (?:128_000|128000);/im;
    if (v4.test(block) && old.test(block) && block.search(v4) < block.search(old)) {
      return superseded('DeepSeek V4 has a dedicated 1M rule; the earlier model families retain 128K');
    }
    return edited(block, [['deepseek-estimate', old, line =>
      '  if (/^deepseek-v4(?=$|[-_.:])/i.test(id)) return 1_000_000;\n' + line]]);
  });
}

function compaction(text) {
  const prepare = /^  async function prepare\(step, force = false\) \{[\s\S]*?^  \}/m;
  const block = prepare.exec(text)?.[0] || '';
  if (block.includes(marker)) return { status: 'already-present' };
  if (/maxSource\s*(?:===|!==)\s*['"]estimate['"]/.test(block)
      && /\bforce\b/.test(block) && /\bcatch\b/.test(block)
      && /AbortError/.test(block) && /TIMEOUT/.test(block) && /throw\s+(?:err|error)\b/.test(block)) {
    return superseded('Native proactive compaction falls back while propagating cancellation and timeout');
  }
  return editScope(text, 'context-projection-prepare', prepare, fn => edited(fn, [
    ['start-proactive-compaction', '    const target = ', `    ${marker}\n    try {\n    const target = `],
    ['end-proactive-compaction', '    onCommit(working,', hit => `    } catch (err) {
      if (force || getWindow().maxSource !== 'estimate' || err?.name === 'AbortError' || err?.name === 'TimeoutError'
        || ['TIMEOUT', 'ABORT_ERR', 'ABORTED', 'DEADLINE_EXCEEDED'].includes(err?.code)) throw err;
      return { messages: before, raw, outputReserve };
    }
${hit}`],
    ['projection-staged-locals', /    try \{\n    const target[\s\S]*?    revision\+\+;\n/, body => {
      const inner = body.slice('    try {\n'.length).replace('    const projected = ', '    projected = ')
        .replace('    const afterEstimate = ', '    afterEstimate = ')
        .replace('    const coveredRanges = ', '    coveredRanges = ');
      return '    let coveredRanges, projected, afterEstimate;\n    try {\n' + inner.replace(/^(.+)$/gm, '  $1');
    }]
  ]));
}

const oldTimeoutFn = /^function normalizeWorkerTimeoutMs\(raw\) \{\n  if \(raw === undefined \|\| raw === null \|\| raw === ''\) return DEFAULT_WORKER_TIMEOUT_MS;\n  const num = Number\(raw\);\n  if \(!Number\.isFinite\(num\) \|\| num <= 0\) return DEFAULT_WORKER_TIMEOUT_MS;\n  return Math\.min\(MAX_WORKER_TIMEOUT_MS, Math\.max\(50, Math\.floor\(num\)\)\);\n\}/m;
const normalizeWorker = `function normalizeWorkerTimeoutMs(raw) {
  return normalizeTimeoutMs(raw, DEFAULT_WORKER_TIMEOUT_MS, 50);
}`;

function agent(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (/\bDEFAULT_MAX_STEPS\s*=\s*0\s*;/.test(text) && /\bDEFAULT_WORKER_TIMEOUT_MS\s*=\s*0\s*;/.test(text)
      && !/\bHARD_MAX_STEPS\b|\bMAX_WORKER_TIMEOUT_MS\s*=\s*(?:3_600_000|3600000)\b/.test(text)
      && /\blong-timeout\.mjs\b/.test(text)
      && /timeoutMs\s*===\s*0|normalizeTimeoutMs\(|(?:normalize|resolve)ExecTimeoutMs\(/.test(text)
      && /for\s*\([^\n]*(?:!\w*steps|\w*steps\s*===\s*0|Infinity|(?:max|step)Limit)/i.test(text)) {
    return superseded('Native workers allow zero/unlimited execution budget and steps');
  }
  const hasNativeUnlimitedSteps = /\bconst DEFAULT_MAX_STEPS = 0;/.test(text) && /\bfunction normalizeMaxSteps\(/.test(text);
  const hasStoreUnlimitedSteps = /\bDEFAULT_MAX_STEPS\b/.test(text) && /\bnormalizeMaxSteps\b/.test(text) && /from '\.\/external-worker-store\.mjs'/.test(text);
  return sequence(text,
    s => edited(s, [
      ['long-timeout-import', /^import \{ spawn \} from 'node:child_process';$/m,
        line => `${marker}\n${line}\nimport { normalizeTimeoutMs, setLongTimeout } from './long-timeout.mjs';`],
      ...(hasNativeUnlimitedSteps || hasStoreUnlimitedSteps ? [
        hasNativeUnlimitedSteps
          ? ['direct-step-default-export', 'const DEFAULT_MAX_STEPS = 0;', 'export const DEFAULT_MAX_STEPS = 0;']
          : ['direct-step-default-export', 'export { computeTelemetrySnapshot, isSameWorkerRun, normalizeConversationId };',
            'export { computeTelemetrySnapshot, DEFAULT_MAX_STEPS, isSameWorkerRun, normalizeConversationId };'],
        ['worker-timeout-default', /export const DEFAULT_WORKER_TIMEOUT_MS = (?:1_800_000|7_200_000);\nexport const MAX_WORKER_TIMEOUT_MS = (?:3_600_000|14_400_000);/,
          'export const DEFAULT_WORKER_TIMEOUT_MS = 0;\nexport const MAX_WORKER_TIMEOUT_MS = Number.MAX_SAFE_INTEGER;'],
        ['normalize-worker-timeout', oldTimeoutFn, normalizeWorker]
      ] : [
        ['direct-step-default', 'const DEFAULT_MAX_STEPS = 12;\nconst HARD_MAX_STEPS = 32;', 'export const DEFAULT_MAX_STEPS = 0;'],
        ['worker-timeout-default', 'export const DEFAULT_WORKER_TIMEOUT_MS = 1_800_000;\nexport const MAX_WORKER_TIMEOUT_MS = 3_600_000;',
          'export const DEFAULT_WORKER_TIMEOUT_MS = 0;\nexport const MAX_WORKER_TIMEOUT_MS = Number.MAX_SAFE_INTEGER;'],
        ['normalize-worker-timeout', oldTimeoutFn, `${normalizeWorker}

function normalizeDirectMaxSteps(raw) {
  return normalizeTimeoutMs(raw, DEFAULT_MAX_STEPS);
}`],
        ['direct-step-limit', 'const clampedSteps = Math.min(HARD_MAX_STEPS, Math.max(1, Number(maxSteps) || DEFAULT_MAX_STEPS));',
          'const clampedSteps = normalizeDirectMaxSteps(maxSteps);'],
        ['tracked-step-limit', /const clampedSteps = (isCodex|backend !== 'api') \? 0 : Math\.min\(HARD_MAX_STEPS, Math\.max\(1, Number\(maxSteps\) \|\| DEFAULT_MAX_STEPS\)\);/,
          (_m, guard) => `const clampedSteps = ${guard} ? 0 : normalizeDirectMaxSteps(maxSteps);`],
        ['unbounded-step-loop', 'for (let step = 1; step <= clampedSteps; step++) {', 'for (let step = 1; !clampedSteps || step <= clampedSteps; step++) {'],
        ['direct-step-label', '  const runStep = async step => {', "  const runStep = async step => {\n    const stepLabel = clampedSteps ? `${step}/${clampedSteps}` : String(step);"],
        ...(s.includes('    onFallback(step) {\n') ? [[
          'fallback-waiting-label',
          "    onFallback(step) {\n      persistSession('running', 'thinking');\n      emit({ phase: 'thinking', step, maxSteps: clampedSteps, detail: `Step ${step}/${clampedSteps}: waiting for model` });\n    },",
          "    onFallback(step) {\n      persistSession('running', 'thinking');\n      emit({ phase: 'thinking', step, maxSteps: clampedSteps, detail: `Step ${clampedSteps ? `${step}/${clampedSteps}` : step}: waiting for model` });\n    },"
        ]] : []),
        ['waiting-label',
          /^    persistSession\('running', 'thinking'\);\n    emit\(\{ phase: 'thinking', step, maxSteps: clampedSteps, detail: `Step \$\{step\}\/\$\{clampedSteps\}: waiting for model` \}\);$/m,
          "    persistSession('running', 'thinking');\n    emit({ phase: 'thinking', step, maxSteps: clampedSteps, detail: `Step ${stepLabel}: waiting for model` });"],
        ['retry-label', 'Step ${step}/${clampedSteps}: transient error', 'Step ${stepLabel}: transient error']
      ]),
      ['command-timeout', 'Math.min(MAX_EXEC_TIMEOUT_MS, Math.max(1000, Number(timeoutMs) || DEFAULT_EXEC_TIMEOUT_MS))',
        'Math.min(MAX_EXEC_TIMEOUT_MS, normalizeTimeoutMs(timeoutMs, DEFAULT_EXEC_TIMEOUT_MS, 1000))'],
      ['command-timeout-schema', /timeoutMs: \{ type: 'integer', description: (?:'Timeout in ms \(default 60000, max 120000\)'|`Timeout in ms \(default \$\{DEFAULT_EXEC_TIMEOUT_MS\}, max \$\{MAX_EXEC_TIMEOUT_MS\}\)`)\s*\}/,
        "timeoutMs: { type: 'integer', minimum: 0, description: `Timeout in ms (default ${DEFAULT_EXEC_TIMEOUT_MS}, max ${MAX_EXEC_TIMEOUT_MS} for positive values; 0 disables the command timeout)` }"],
      // Newer summarizers already propagate interruptions after their bounded retry loop.
      ...(/if \(isAbortError\(err\) \|\| (?:isTimeoutError\(err\) \|\| )?\['ABORTED', 'DEADLINE_EXCEEDED'\]\.includes\(err\?\.code\)\) throw err;/.test(s) ? [] : [
        ['summary-interruption', "        getRemainingMs();\n        throw makeCodedError('CONTEXT_COMPACTION_FAILED', err?.message", "        getRemainingMs();\n        if (isAbortError(err) || isTimeoutError(err)) throw err;\n        throw makeCodedError('CONTEXT_COMPACTION_FAILED', err?.message"],
      ]),
      ['tracked-timeout', "    if (typeof pollTimer.unref === 'function') pollTimer.unref();", line => `${line}
    const workerDeadline = setLongTimeout(() => {
      controller.abort(makeCodedError('TIMEOUT', \`Worker timed out after \${resolvedTimeoutMs}ms\`, { name: 'TimeoutError' }));
    }, resolvedTimeoutMs);`],
      ['tracked-timeout-cleanup', '      clearInterval(pollTimer);', '      workerDeadline?.cancel();\n      clearInterval(pollTimer);'],
      ['tracked-timeout-reason', '      const isAbort = isAbortError(err);\n      const isTimeout = isTimeoutError(err);',
        '      if (controller.signal.aborted) err = getSignalInterruption(controller.signal);\n      const isAbort = isAbortError(err);\n      const isTimeout = isTimeoutError(err);']
    ]),
    s => editScope(s, 'command-spawn', /^function spawnSandboxedProcess\([^\n]+\) \{[\s\S]*?^\}/m, block => edited(block, [
      ['command-watchdog-cleanup', 'if (timer) clearTimeout(timer);', 'timer?.cancel();'],
      ['start-command-watchdog', 'timer = setTimeout(() => {\n      timedOut = true;', 'timer = setLongTimeout(() => {\n      timedOut = true;'],
      ['unref-command-watchdog', "if (typeof timer.unref === 'function') timer.unref();", 'timer?.unref();']
    ])),
    s => {
      const anchor = 'Math.min(timeoutMs, Math.max(30_000, Math.round(idleTimeoutMs)))';
      if (!s.includes(anchor) && !s.includes('idleTimeoutMs: Math.min(timeoutMs,')) return { status: 'already-present' };
      return edited(s, [['codex-idle-budget', anchor, 'Math.min(timeoutMs > 0 ? timeoutMs : Infinity, Math.max(30_000, Math.round(idleTimeoutMs)))']]);
    });
}

function mcp(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const schema = workerRunSchema(text);
  const declaresContext = /^\s*contextWindow:\s*\{/m.test(schema);
  const passesContext = /^\s*contextWindow:\s*args\.contextWindow,/m.test(text);
  const oldLimits = /default 12, max 32|30-minute default|30 min, clamped|2 hours, clamped|Math\.min\(MAX_WORKER_TIMEOUT_MS/.test(text);
  if (declaresContext && passesContext && !oldLimits
      && /(?:timeoutMs|total (?:execution|worker))[^\n]*(?:unlimited|no (?:total )?limit|no deadline)|DEFAULT_WORKER_TIMEOUT_MS/.test(schema)) {
    return superseded('MCP already accepts unlimited budgets and forwards contextWindow');
  }
  if (!schema) return missing('external-worker-run-schema');
  return sequence(text,
    s => edited(s, [
      ...(!declaresContext ? [['mcp-context-window-schema', '        waitOnly: {', `        contextWindow: {
          anyOf: [{ type: 'integer', minimum: 0 }, { type: 'string' }],
          description: 'Optional context window in tokens (for example 512000 or 512k). Omit to inherit; pass 0 to reset.'
        },
        waitOnly: {`]] : []),
      ...(!passesContext ? [['mcp-context-window-forwarding', /^      reasoningEffort: args\.reasoningEffort,$/m, line => line + '\n      contextWindow: args.contextWindow,']] : [])
    ]),
    s => !oldLimits ? { status: 'already-present' } : edited(s, [
      ['mcp-timeout-import', /^import \{ randomBytes \} from 'node:crypto';$/m,
        line => `${marker}\n${line}\nimport { normalizeTimeoutMs } from '../lib/long-timeout.mjs';`],
      ['mcp-max-worker-import', /^  MAX_WORKER_TIMEOUT_MS,\n/m, ''],
      ['mcp-normalize-worker-timeout', oldTimeoutFn, normalizeWorker],
      ...(s.includes('Maximum multi-turn tool steps for Direct-API targets (default 12, max 32).') ? [[
        'mcp-run-step-limit',
        'Maximum multi-turn tool steps for Direct-API targets (default 12, max 32).',
        'Optional multi-turn tool step limit for Direct-API targets (default 0, unlimited).'
      ]] : []),
      ['mcp-run-timeout', /(?:'Optional total background worker execution timeout in milliseconds \(default 1800000 = 30 min, clamped up to 3600000 = 60 min\)\. Decoupled from per-call waitMs\.'|`Optional total background worker execution timeout in milliseconds \(default \$\{DEFAULT_WORKER_TIMEOUT_MS\} = 2 hours, clamped up to \$\{MAX_WORKER_TIMEOUT_MS\} = 4 hours\)\. Decoupled from per-call waitMs\.`)/,
        "'Optional total background worker execution timeout in milliseconds (default 0, no deadline). Decoupled from per-call waitMs.'"],
      ['mcp-tool-doc', /Background workers have a 30-minute default execution timeout \(max 60 min\)\.|Workers run in the background with a 30-minute default execution ceiling \(up to 60 min, plus a 5-minute inactivity watchdog for stalled processes\) while/,
        hit => hit.startsWith('Workers')
          ? 'Workers run in the background without a default total deadline, with a separate 5-minute inactivity watchdog for stalled Codex processes, while'
          : 'Background workers have no total timeout unless timeoutMs is set.']
    ]));
}

function panels(text) {
  const workerPanel = /^    function SubagentWorkspaceView\([^\n]+\)\{[\s\S]*?(?=^    function AuxSubagentTab\()/m;
  return editScope(text, 'subagent-workbench', workerPanel, block => {
    if (/\btotalSteps\s*=\s*turns\.reduce/.test(block) && /totalSteps>0&&h\([^\n]+steps/.test(block)
        && !/\bmaxSteps\b|\bsteps?\b[^\n]{0,40}\/\s*(?:0|12)\b/i.test(block)) {
      return superseded('Workbench uses actual completed steps, not a default step denominator');
    }
    const oldLabel = /\$\{([\w?.]+\.step)\}\s*\/\s*\$\{([\w?.]+\.maxSteps)\s*\|\|\s*12\}/;
    if (!oldLabel.test(block) && /stepLimit>0\?|maxSteps\s*>\s*0/.test(block)) return superseded('Only positive step limits are rendered');
    return edited(block, [['progress-limit-denominator', oldLabel, (_hit, step, max) => '${' + step + '}${Number(' + max + ') > 0 ? ` / ${' + max + '}` : \'\'}']]);
  });
}

// The transport and Codex exec also accept an explicit, possibly very long worker deadline.
function providerTimer(text) {
  if (/\bsetLongTimeout\(/.test(text) && /\blong-timeout\.mjs\b/.test(text)) return superseded('Provider already schedules long timeouts');
  // Integrated versions may use a bounded per-attempt timer independently of the worker budget.
  return sequence(text,
    s => editScope(s, 'provider-timeout-scope', /^function createScopedSignal\([^\n]+\) \{[\s\S]*?^\}/m,
      block => edited(block, [
        ['provider-timer-arm', 'return setTimeout(() => {\n      const err = makeCodedError(\'TIMEOUT\', message',
          'return setLongTimeout(() => {\n      const err = makeCodedError(\'TIMEOUT\', message'],
        ['provider-cancel-hard', 'clearTimeout(hardTimer);', 'hardTimer?.cancel();'],
        ['provider-cancel-activity', 'clearTimeout(activityTimer);\n    hardTimer', 'activityTimer?.cancel();\n    hardTimer'],
        ['provider-reset-idle', '      clearTimeout(activityTimer);', '      activityTimer?.cancel();']
      ])),
    s => edited(s, [['provider-timeout-import', /^import /, "import { setLongTimeout } from './long-timeout.mjs';\nimport "]]));
}

function codexTimer(text) {
  const scope = /^export async function runCodexExec\([\s\S]*?^\}$/m;
  if (/\bsetLongTimeout\(/.test(scope.exec(text)?.[0] || '') && /\blong-timeout\.mjs\b/.test(text)) {
    return superseded('Codex exec already schedules long timeouts');
  }
  return sequence(text,
    s => editScope(s, 'codex-exec', scope, block => edited(block, [
      ['codex-timeout-default', 'timeoutMs = 1_800_000,', 'timeoutMs = 0,'],
      ['codex-hard-timeout', /timer = setTimeout\(\(\) => \{\r?\n(?:        if \(stdoutOverflowError \|\| settled\) return;\r?\n)?        timedOut = true;/,
        hit => hit.replace('setTimeout(', 'setLongTimeout(')],
      ['codex-clear-hard-timeout', 'if (timer) clearTimeout(timer);', 'timer?.cancel();'],
      ['codex-idle-reset', /    const resetIdleTimer = \(\) => \{\n[^\n]+\n      if \(idleTimer\) clearTimeout\(idleTimer\);/m,
        hit => hit.replace('if (idleTimer) clearTimeout(idleTimer);', 'idleTimer?.cancel();')],
      ['codex-idle-finish', 'if (idleTimer) clearTimeout(idleTimer);', 'idleTimer?.cancel();'],
      ['codex-idle-timeout', 'idleTimer = setTimeout(() => {', 'idleTimer = setLongTimeout(() => {']
    ])),
    s => edited(s, [['codex-timeout-import', /^import /, "import { setLongTimeout } from './long-timeout.mjs';\nimport "]]));
}

export function apply(dir) {
  return applyModule(dir, [
    ['lib/model-context.mjs', modelContext], ['lib/external-compaction.mjs', compaction],
    ['lib/external-agent.mjs', agent], ['scripts/external-agent-mcp.mjs', mcp], ['lib/native-panels.js', panels],
    ['lib/ai-provider.mjs', providerTimer], ['lib/codex-bridge.mjs', codexTimer]
  ], absentSupport(dir, ['long-timeout.mjs']));
}
