import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';
import { editScope, sequence, superseded } from '../support/patch-scopes.mjs';

const marker = '/* __AGY_WORKER_DECODE_TPS_V1__ */';
const edited = (text, edits) => applyAnchorEdits(text, { edits });
const sseScope = /^async function parseAgentTurnSseStream\([^\n]+\) \{[\s\S]*?^\}$/m;
const turnScope = /^export async function completeAgentTurn\([\s\S]*?^\}$/m;
const codexScope = /^export async function runCodexExec\([\s\S]*?^\}$/m;

function provider(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const sse = sseScope.exec(text)?.[0] || '';
  const turn = turnScope.exec(text)?.[0] || '';
  if (/performance\.now\(\)/.test(sse)
      && (/\b(?:first\w*(?:Delta|Decode|Token|Chunk|Output)\w*|\w*DecodeStart\w*)\b/i.test(sse) && /\b(?:last\w*(?:Delta|Decode|Token|Chunk|Output)\w*|\w*DecodeEnd\w*)\b/i.test(sse))
      && /(?:duration|elapsed|speedTps|streamingMs)/i.test(sse)
      && (/(?:speedTps|(?:decode|generation)DurationMs)/.test(turn) || /parsedResult\.timing\s*\?\?=/.test(turn))
      && /(?:performance\.now\(\)|\b(?:onAttemptStart|attemptStartedAt|(?:successful|request|attempt)DurationMs)\b)/.test(turn)) {
    return superseded('Native SSE timestamps generated fragments and JSON uses the successful HTTP attempt');
  }
  return sequence(text,
    s => editScope(s, 'agent-sse-parser', sseScope, block => edited(block, [
      ['decode-timestamp-state', '  let streamDone = false;', line => `${line}
  let chunkAt;
  let frameAt;
  let firstDecodeAt;
  let lastDecodeAt;
  const markDecode = () => {
    if (frameAt === undefined) return;
    firstDecodeAt ??= frameAt;
    lastDecodeAt = frameAt;
  };`],
      ['text-delta-clock', '    didEmitTextDelta = true;\n    rawText += piece;', '    markDecode();\n    didEmitTextDelta = true;\n    rawText += piece;'],
      ['thinking-delta-clock', '    streamThinking += piece;', '    markDecode();\n    streamThinking += piece;'],
      ['openai-tool-delta-clock', '        const fn = tc.function;', line => `${line}
        if (fn?.name || (typeof fn?.arguments === 'string' ? fn.arguments.length : fn?.arguments)) markDecode();`],
      ['responses-tool-delta-clock', "        if (entry.args === undefined || typeof entry.args === 'string') {\n          entry.args = (entry.args ?? '') + obj.delta;",
        hit => hit.replace('          entry.args', '          if (obj.delta) markDecode();\n          entry.args')],
      ['anthropic-tool-start-clock', "        const blk = { ...obj.content_block, _jsonBuf: '', _closed: false };", line => `${line}
        if ((blk.type === 'tool_use' || blk.type === 'server_tool_use') && blk.name) markDecode();`],
      ['anthropic-tool-delta-clock', '          blk._jsonBuf += obj.delta.partial_json;', line => `          if (obj.delta.partial_json) markDecode();\n${line}`],
      ['gemini-tool-frame-clock', "          const effectiveSig = partSig || gemPendingThoughtSig;", line => `          markDecode();\n${line}`],
      ['sse-dispatch-timestamp', '    handleSsePayload(payload, type);', `    try { handleSsePayload(payload, type); }
    finally { frameAt = undefined; }`],
      ['sse-data-timestamp', '      dataLines.push(value);', line => `${line}\n      frameAt = chunkAt;`],
      ['sse-chunk-timestamp', '  for await (const chunk of chunks) {', line => `${line}\n    chunkAt = performance.now();`],
      ['sse-decode-duration', '  return { text, thinking, finishReason, toolCalls, serverToolCalls, usage, responseId, contextWindow, didEmitTextDelta };',
        `  // One or coalesced fragments have no measurable decode span. Do not substitute wall time.
  const generationDurationMs = lastDecodeAt > firstDecodeAt ? lastDecodeAt - firstDecodeAt : null;
  return { text, thinking, finishReason, toolCalls, serverToolCalls, usage, responseId, contextWindow, didEmitTextDelta, generationDurationMs };`]
    ])),
    s => editScope(s, 'http-attempt-helper', /^async function fetchWithTemperatureRetry\([\s\S]*?^\}$/m,
      block => edited(block, [
        ['http-attempt-hook', '  onTemperatureOmitted\n})', '  onTemperatureOmitted,\n  onAttemptStart\n})'],
        ['http-attempt-start', '    const res = await awaitWithSignal(() => fetchFn(', line => `    onAttemptStart?.(performance.now());\n${line}`]
      ])),
    s => editScope(s, 'complete-agent-turn', turnScope, block => edited(block, [
      ['successful-attempt-clock', '      let lastReqWebSearchAttached = false;', line => `${line}\n      let httpAttemptStartedAt;`],
      ['observe-http-attempt-start', '          onTemperatureOmitted: () => {', line => `          onAttemptStart: at => { httpAttemptStartedAt = at; },\n${line}`],
      ['json-attempt-duration', '          return parseAgentTurnJsonData(endpoint.protocol, data, messages, key);',
        `          const generationDurationMs = performance.now() - httpAttemptStartedAt;
          return { ...parseAgentTurnJsonData(endpoint.protocol, data, messages, key), generationDurationMs };`],
      ['propagate-decode-span', 'contextWindow, didEmitTextDelta } = parsedResult;', 'contextWindow, didEmitTextDelta, generationDurationMs } = parsedResult;'],
      ['return-precise-speed', '      rawAssistantMessage,', line => `      generationDurationMs: generationDurationMs > 0 ? generationDurationMs : null,
      speedTps: generationDurationMs > 0 && usage?.outputTokens > 0
        ? Math.round(usage.outputTokens * 10_000 / generationDurationMs) / 10 : null,
${line}`]
    ])),
    s => edited(s, [['provider-speed-marker', /^import /, marker + '\nimport ']]));
}

function codex(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const body = codexScope.exec(text)?.[0] || '';
  if (/\bitem\.started\b/.test(body) && /\bitem\.completed\b/.test(body) && /\b(?:turn\.started|task_started)\b/.test(body)
      && (/(?:tool|local)\w*(?:interval|duration|elapsed|time|start)/i.test(body) || /generationDuration\(/.test(body))
      && (/outputTokens\s*\/\s*\(?(?:\w*(?:active|generat|decod|effective|model)\w*)/i.test(body) || /decodeMs\s*>\s*0\s*&&\s*effectiveUsage\.outputTokens/.test(body))) {
    return superseded('Native Codex telemetry excludes startup and bounded local-tool execution time');
  }
  return editScope(text, 'codex-exec-telemetry', codexScope, block => edited(block, [
    ['codex-telemetry-clock', '  now = () => Date.now()\n', '  now = () => Date.now(),\n  monotonicNow = () => performance.now()\n'],
    ['codex-telemetry-clock-state', '    const startedAt = now();', line => `${line}
    ${marker}
    let threadReadyAt, turnReadyAt, firstWorkAt, lastWorkAt, turnFinishedAt;
    const localToolStarts = new Map();
    const localToolIntervals = [];
    const localToolTypes = new Set(['command_execution', 'file_change']);
    const localToolKey = item => localToolTypes.has(item?.type) && typeof item.id === 'string' && item.id
      ? item.type + ':' + item.id : '';
    const generationDurationAt = () => {
      const start = turnReadyAt ?? threadReadyAt ?? firstWorkAt;
      const end = turnFinishedAt ?? lastWorkAt;
      if (!(end > start)) return 0;
      let cursor = start;
      let excluded = 0;
      // Union the bounded local intervals so parallel tools do not double-subtract.
      for (const [a, b] of [...localToolIntervals].sort((x, y) => x[0] - y[0])) {
        const from = Math.max(start, cursor, a);
        const to = Math.min(end, b);
        if (to > from) { excluded += to - from; cursor = to; }
      }
      return Math.max(0, end - start - excluded);
    };`],
    ['codex-telemetry-window', 'const getTelemetryFields = durationMs => {', 'const getTelemetryFields = () => {'],
    ['codex-speed-denominator', '      const effectiveSpeedTps = (durationMs > 0 && effectiveUsage.outputTokens > 0)\n        ? Math.round((effectiveUsage.outputTokens / (durationMs / 1000)) * 10) / 10',
      `      const generationDurationMs = generationDurationAt();
      const effectiveSpeedTps = (generationDurationMs > 0 && effectiveUsage.outputTokens > 0)
        ? Math.round(effectiveUsage.outputTokens * 10_000 / generationDurationMs) / 10`],
    ['codex-live-telemetry-call', 'const tel = getTelemetryFields(durationMs);', 'const tel = getTelemetryFields();'],
    ['codex-final-telemetry-call', 'const finalTel = getTelemetryFields(durationMs);', 'const finalTel = getTelemetryFields();'],
    ['codex-thread-start', "      if (evType === 'thread.started') {", line => `${line}\n        threadReadyAt ??= monotonicNow();`],
    ['codex-turn-start', "      if (evType === 'turn.started' || evType === 'task_started') {", line => `${line}\n        turnReadyAt ??= monotonicNow();`],
    ['codex-item-start', "        const itemType = ev.item?.type || '';", line => `${line}
        const toolKey = localToolKey(ev.item);
        if (toolKey || itemType === 'reasoning' || itemType === 'agent_message') {
          lastWorkAt = monotonicNow();
          firstWorkAt ??= lastWorkAt;
          if (toolKey && !localToolStarts.has(toolKey)) localToolStarts.set(toolKey, lastWorkAt);
        }`],
    ['codex-item-finish', "        const itemType = typeof item.type === 'string' ? item.type : '';", line => `${line}
        const toolKey = localToolKey(item);
        if (toolKey || itemType === 'reasoning' || itemType === 'agent_message') {
          lastWorkAt = monotonicNow();
          firstWorkAt ??= lastWorkAt;
          if (toolKey && localToolStarts.has(toolKey)) {
            localToolIntervals.push([localToolStarts.get(toolKey), lastWorkAt]);
            localToolStarts.delete(toolKey);
          }
        }`],
    ['codex-turn-finish', "      if (evType === 'turn.completed') {", line => `${line}\n        turnFinishedAt = monotonicNow();`]
  ]));
}

function agent(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const directScope = /^export async function runDirectWorker\([\s\S]*?^\}$/m;
  const direct = directScope.exec(text)?.[0] || '';
  if (/(?:turnResult\??\.(?:speedTps|(?:decode|generation)DurationMs)\b|resolveStepGenerationMs\()/.test(direct)) {
    return superseded('Worker uses precise timing supplied by the provider');
  }
  return sequence(text,
    s => editScope(s, 'direct-worker-timing', directScope, block => edited(block, [
      ['never-reuse-speed-for-unmeasured-turn', 'explicitSpeedTps: (turnOutputTokens > 0 && modelGenDurationMs > 0) ? null : priorSpeedTps',
        'explicitSpeedTps: turnUsage.outputTokens > 0 ? null : priorSpeedTps'],
      ['weight-by-measured-tokens-only', '            if (stepOutputTokens > 0) {\n              turnOutputTokens += stepOutputTokens;\n              modelGenDurationMs += llmDurationMs;',
        `            const measuredMs = Object.hasOwn(turnResult, 'generationDurationMs') ? turnResult.generationDurationMs : llmDurationMs;
            if (stepOutputTokens > 0 && measuredMs > 0) {
              turnOutputTokens += stepOutputTokens;
              modelGenDurationMs += measuredMs;`]
    ])),
    s => editScope(s, 'codex-worker-timing', /^export async function runCodexWorker\([\s\S]*?^\}$/m, block => edited(block, [
      ['no-codex-wall-time-fallback', '      generationDurationMs: Math.max(0, now() - turnStartedAt),\n', ''],
      ['codex-measurement-nullable', /    if \(typeof result\.speedTps === 'number'[^\n]*\n      currentSpeedTps = result\.speedTps;\n    \}/,
        "    if (Object.hasOwn(result, 'speedTps')) currentSpeedTps = normalizeSpeedTps(result.speedTps);"]
    ])),
    s => edited(s, [['speed-marker', /^(?=(?:\/\* __AGY_[A-Z_0-9]+__ \*\/\n)*import )/, marker + '\n']]));
}

export function apply(dir) {
  return applyModule(dir, [['lib/ai-provider.mjs', provider], ['lib/codex-bridge.mjs', codex], ['lib/external-agent.mjs', agent]]);
}
