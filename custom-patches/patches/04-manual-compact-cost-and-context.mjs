import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';

// 每条记录依次为锚点名、旧代码、新代码。
const specs = [
  ["lib/context.mjs", [
    ["hasProviderUsage-1", `// Compare usage and capacity from the same generation. Local tokenizer estimates
// can differ substantially from provider tokenization, particularly for tools.`, `const hasProviderUsage = g => Number.isFinite(g?.providerInputTokens) && g.providerInputTokens > 0;
const hasLandedContext = g => hasProviderUsage(g) || Boolean(g?.context && g.stepIndices?.length);

// 无步骤且无供应商用量时，可能只有请求前估算。
export function contextGenerations(generations = []) {
  const landed = generations.filter(hasLandedContext);
  return landed.length ? landed : generations.filter(g => g?.context);
}

// Compare usage and capacity from the same generation. Local tokenizer estimates
// can differ substantially from provider tokenization, particularly for tools.`],

    ["hasActual-2", `  const reportedMaxTokens = metadata?.maxTokens > 0 ? metadata.maxTokens : null;
  const actual = generation?.providerInputTokens;
  const hasActual = Number.isFinite(actual) && actual > 0;
  const estimatedUsedTokens = metadata?.usedTokens ?? null;
  const baseUsedTokens = hasActual ? actual : Math.max(0, estimatedUsedTokens ?? fallbackTokens);`, `  const reportedMaxTokens = metadata?.maxTokens > 0 ? metadata.maxTokens : null;
  const actual = generation?.providerInputTokens;
  const hasActual = hasProviderUsage(generation);
  const estimatedUsedTokens = metadata?.usedTokens ?? null;
  const baseUsedTokens = hasActual ? actual : Math.max(0, estimatedUsedTokens ?? fallbackTokens);`],

    ["hasModelUsage-3", `
export function modelContexts(generations = [], checkpointSteps = [], postCompactSnapshot = null) {
  const valid = (generations || []).filter(g => g?.modelName && ((Number.isFinite(g.providerInputTokens) && g.providerInputTokens > 0) || (g.context?.usedTokens > 0)));
  const knownExecutionEnum = valid.find(g => g.executionModelEnum)?.executionModelEnum || null;
  const hasOrchestrator = Boolean(knownExecutionEnum) || valid.some(g => g.role === 'execution' || g.role === 'planner' || /orchestrator/i.test(g.modelName || ''));
  const map = new Map();
  let lastKey = '';
  for (const g of valid) {
    const used = Number.isFinite(g.providerInputTokens) && g.providerInputTokens > 0 ? g.providerInputTokens : g.context.usedTokens;
    const rawMax = g.context?.maxTokens > 0 ? g.context.maxTokens : null;
    const maxTokens = rawMax != null && used <= rawMax ? rawMax : null;`, `
export function modelContexts(generations = [], checkpointSteps = [], postCompactSnapshot = null) {
  const hasModelUsage = g => g?.modelName && (hasProviderUsage(g) || g.context?.usedTokens > 0);
  // 取消的请求仍可能包含唯一的执行模型映射。
  const roleEvidence = (generations || []).filter(hasModelUsage);
  const knownExecutionEnum = roleEvidence.find(g => g.executionModelEnum)?.executionModelEnum || null;
  const hasOrchestrator = Boolean(knownExecutionEnum) || roleEvidence.some(g => g.role === 'execution' || g.role === 'planner' || /orchestrator/i.test(g.modelName));
  const valid = contextGenerations(generations || []).filter(hasModelUsage);
  const map = new Map();
  let lastKey = '';
  for (const g of valid) {
    const used = hasProviderUsage(g) ? g.providerInputTokens : g.context.usedTokens;
    const rawMax = g.context?.maxTokens > 0 ? g.context.maxTokens : null;
    const maxTokens = rawMax != null && used <= rawMax ? rawMax : null;`],

    ["hasLandedContext-4", `    const prev = map.get(key);
    let compactions = prev?.compactions || 0;
    if (prev && prev.usedTokens > 0 && used < prev.usedTokens * 0.72 && prev.usedTokens - used > 30000) compactions++;
    const resolvedMax = maxTokens ?? prev?.maxTokens ?? null;
    const usedPercent = resolvedMax ? Number((used / resolvedMax * 100).toFixed(1)) : null;`, `    const prev = map.get(key);
    let compactions = prev?.compactions || 0;
    if (hasLandedContext(g) && prev && prev.usedTokens > 0 && used < prev.usedTokens * 0.72 && prev.usedTokens - used > 30000) compactions++;
    const resolvedMax = maxTokens ?? prev?.maxTokens ?? null;
    const usedPercent = resolvedMax ? Number((used / resolvedMax * 100).toFixed(1)) : null;`],

  ]],
  ["lib/database.mjs", [
    ["Verified-1", `} catch { /* Older Node uses transcript fallback. */ }
const cache = new Map();
// Verified Antigravity model enum fallback table used when a CHECKPOINT step records a
// model enum not present in the same database's gen_metadata rows.
const KNOWN_MODEL_ENUMS = new Map([
  [342, 'GPT-OSS 120B (Medium)'],`, `} catch { /* Older Node uses transcript fallback. */ }
const cache = new Map();
// 已核验的模型枚举不依赖会话中的生成记录。
const KNOWN_MODEL_ENUMS = new Map([
  [342, 'GPT-OSS 120B (Medium)'],`],

    ["remove-2", `    db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=1000;');
    const generations = [];
    const enumToName = new Map(KNOWN_MODEL_ENUMS);
    const coveredSteps = new Set();
    const coveredRequestIds = new Set();`, `    db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=1000;');
    const generations = [];
    const coveredSteps = new Set();
    const coveredRequestIds = new Set();`],

    ["remove-3", `        const g = { index: row.idx, ...decodeGeneration(row.data) };
        generations.push(g);
        if (g.modelEnum && g.modelName) enumToName.set(g.modelEnum, g.modelName);
        for (const si of g.stepIndices || []) coveredSteps.add(si);
        if (g.requestId) coveredRequestIds.add(g.requestId);`, `        const g = { index: row.idx, ...decodeGeneration(row.data) };
        generations.push(g);
        for (const si of g.stepIndices || []) coveredSteps.add(si);
        if (g.requestId) coveredRequestIds.add(g.requestId);`],

    ["resolved-4", `    const genModelsByStep = [];
    for (const g of generations) {
      const resolved = g.modelName || (g.modelEnum ? enumToName.get(g.modelEnum) || '' : '');
      if (!resolved) continue;
      const maxStep = Array.isArray(g.stepIndices) && g.stepIndices.length ? Math.max(...g.stepIndices) : -1;
      genModelsByStep.push({ step: maxStep, genIndex: g.index, modelName: resolved });
    }
    const resolvePrecedingModel = stepIdx => {
      let best = null;
      for (const item of genModelsByStep) {
        if (item.step >= 0 && item.step < stepIdx) {
          if (!best || item.step > best.step || (item.step === best.step && item.genIndex > best.genIndex)) {
            best = item;
          }
        }
      }
      return best?.modelName || genModelsByStep[0]?.modelName || '';
    };
    const times = new Map();`, `    const genModelsByStep = [];
    for (const g of generations) {
      const resolved = g.modelName || KNOWN_MODEL_ENUMS.get(g.modelEnum);
      if (!resolved) continue;
      const maxStep = Array.isArray(g.stepIndices) && g.stepIndices.length ? Math.max(...g.stepIndices) : -1;
      genModelsByStep.push({ step: maxStep, genIndex: g.index, modelEnum: g.modelEnum || null, modelName: resolved });
    }
    const resolvePrecedingModel = (stepIdx, modelEnum) => {
      let best = null, matchingEnum = null;
      const later = (a, b) => !b || a.step > b.step || (a.step === b.step && a.genIndex > b.genIndex);
      for (const item of genModelsByStep) {
        if (item.step < 0 || item.step >= stepIdx) continue;
        if (later(item, best)) best = item;
        if (modelEnum && item.modelEnum === modelEnum && later(item, matchingEnum)) matchingEnum = item;
      }
      return matchingEnum?.modelName || KNOWN_MODEL_ENUMS.get(modelEnum) || best?.modelName || '';
    };
    const times = new Map();`],

    ["modelName-5", `              ? endMs - startAnchorMs
              : null;
            const modelName = (modelEnum && enumToName.get(modelEnum))
              || resolvePrecedingModel(row.idx)
              || (modelEnum ? \`model-\${modelEnum}\` : '');
            checkpointRequests.push({
              stepIndex: row.idx,`, `              ? endMs - startAnchorMs
              : null;
            const modelName = resolvePrecedingModel(row.idx, modelEnum);
            if (requestId) coveredRequestIds.add(requestId);
            checkpointRequests.push({
              stepIndex: row.idx,`],

  ]],
  ["lib/analytics.mjs", [
    ["request-owner-signature", "export function requestEvents(database, conversationId) {", "export function requestEvents(database, conversationId, generationOwners) {"],

    ["return-2", `    });
    const stepIndex = g.stepIndices.reduce((first, index) => Number.isInteger(index) && (first == null || index < first) ? index : first, null);
    return { stepIndex, id: g.requestId || \`\${g.executionId}:\${g.index}:\${timestampMs}:\${g.modelName}\`, conversationId, projectName, projectPath, timestampMs,
      model: g.modelName, role, inputTokens: g.inputTokens, cacheReadTokens: g.cacheReadTokens, outputTokens: g.outputTokens,
      cacheHitPercent: g.inputTokens + g.cacheReadTokens > 0 ? Number((g.cacheReadTokens / (g.inputTokens + g.cacheReadTokens) * 100).toFixed(1)) : null,`, `    });
    const stepIndex = g.stepIndices.reduce((first, index) => Number.isInteger(index) && (first == null || index < first) ? index : first, null);
    return { stepIndex, ...(generationOwners && { turnStepIndexStart: generationOwners.get(g) ?? null }),
      id: g.requestId || \`\${g.executionId}:\${g.index}:\${timestampMs}:\${g.modelName}\`, conversationId, projectName, projectPath, timestampMs,
      model: g.modelName, role, inputTokens: g.inputTokens, cacheReadTokens: g.cacheReadTokens, outputTokens: g.outputTokens,
      cacheHitPercent: g.inputTokens + g.cacheReadTokens > 0 ? Number((g.cacheReadTokens / (g.inputTokens + g.cacheReadTokens) * 100).toFixed(1)) : null,`],

  ]],
  ["lib/session-parser.mjs", [
    ["import-1", `import { basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { contextSnapshot, modelContexts, shortModelName } from './context.mjs';
import { readDatabase } from './database.mjs';
import { requestEvents } from './analytics.mjs';`, `import { basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { contextGenerations, contextSnapshot, modelContexts, shortModelName } from './context.mjs';
import { readDatabase } from './database.mjs';
import { requestEvents } from './analytics.mjs';`],

    ["assistantPreview-2", `        durationMs: null, workedDurationMs: null, inputTokens: 0, cacheReadTokens: 0,
        outputTokens: 0, contextTokens: 0, stepCount: 0, toolCalls: [], toolGroups: [],
        assistantPreview: '', status: 'running'
      };
      turns.push(turn);`, `        durationMs: null, workedDurationMs: null, inputTokens: 0, cacheReadTokens: 0,
        outputTokens: 0, contextTokens: 0, stepCount: 0, toolCalls: [], toolGroups: [],
        assistantPreview: '', status: 'running', _selectedModel: modelName
      };
      turns.push(turn);`],

    ["Resolve-3", `    if (turn && step.type === 'ERROR_MESSAGE') turn.status = 'error';
  }
  if (turns.length) turns[turns.length - 1] = resolveTurnExecution(turns.at(-1), execution, conversationId, steps);
  for (let i = 0; i < turns.length; i++) {
    const t = turns[i];
    if (i < turns.length - 1 && t.status === 'running') t.status = 'stopped';
    t.completedAtIso = iso(t.completedAtMs);
    t.durationMs = elapsed(t.startedAtMs, t.completedAtMs);
    t.workedDurationMs = t.durationMs;
    const groups = new Map();
    for (const call of t.toolCalls) {
      if (!groups.has(call.groupKey)) groups.set(call.groupKey, { groupKey: call.groupKey, groupLabel: call.groupLabel, items: [] });
      groups.get(call.groupKey).items.push(call);
    }
    t.toolGroups = [...groups.values()];
  }
  // Index ordered turn ranges once per generation, including gaps in the transcript.
  const generationsByTurn = new Map();
  function ownerOf(index) {
    if (!Number.isInteger(index)) return -1;`, `    if (turn && step.type === 'ERROR_MESSAGE') turn.status = 'error';
  }
  // 按转录中有序且不相交的轮次范围归属请求。
  const generationsByTurn = new Map();
  const generationOwners = new Map();
  function ownerOf(index) {
    if (!Number.isInteger(index)) return -1;`],

    ["generationOwners-4", `    if (owner < 0) continue;
    const turn = turns[owner];
    if (!generationsByTurn.has(turn)) generationsByTurn.set(turn, []);
    generationsByTurn.get(turn).push(generation);
  }
  for (const t of turns) {
    const turnGens = generationsByTurn.get(t) || [];
    const rawModels = turnGens.map(g => g.modelName).filter(Boolean);
    const models = [];
    const shortModels = [];`, `    if (owner < 0) continue;
    const turn = turns[owner];
    generationOwners.set(generation, turn.stepIndexStart);
    if (!generationsByTurn.has(turn)) generationsByTurn.set(turn, []);
    generationsByTurn.get(turn).push(generation);
  }
  const checkpointsByTurn = new Map();
  for (const cp of database?.checkpointRequests || []) {
    const owner = ownerOf(cp.stepIndex);
    const t = turns[owner];
    if (!t || generationsByTurn.has(t) || t.inputTokens || t.cacheReadTokens || t.outputTokens || t.assistantPreview || t.toolCalls.length) continue;
    if (!checkpointsByTurn.has(t)) checkpointsByTurn.set(t, []);
    checkpointsByTurn.get(t).push(cp);
  }
  const checkpointModels = new Map();
  let precedingModel = '';
  for (const t of turns) {
    const turnGens = generationsByTurn.get(t) || [];
    const checkpoints = checkpointsByTurn.get(t) || [];
    const compact = checkpoints.length > 0;
    const usage = compact ? checkpoints : turnGens;
    const fallback = t._selectedModel || precedingModel;
    const rawModels = usage.map(g => {
      if (compact && !g.modelName && fallback) checkpointModels.set(g.stepIndex, fallback);
      return g.modelName || (compact ? fallback : '');
    }).filter(Boolean);
    const models = [];
    const shortModels = [];`],

    ["fallbackModel-5", `      }
    }
    const fallbackModel = t._stepModel || modelName || '';
    t.modelName = rawModels.at(-1) || fallbackModel;
    t.models = models.length ? models : (t.modelName ? [t.modelName] : []);
    t.shortModel = shortModels.length ? shortModels.join(' → ') : (t.modelName ? shortModelName(t.modelName) : '');

    let genInput = 0, genCache = 0, genOutput = 0, genThinking = 0;
    for (const g of turnGens) {
      genInput += number(g.inputTokens);
      genCache += number(g.cacheReadTokens);`, `      }
    }
    const fallbackModel = compact ? fallback : t._stepModel || modelName || '';
    t.modelName = rawModels.at(-1) || fallbackModel;
    t.models = models.length ? models : (t.modelName ? [t.modelName] : []);
    t.shortModel = shortModels.length ? shortModels.join(' → ') : (t.modelName ? shortModelName(t.modelName) : '');
    // 依据压缩步骤位置而不是生成记录所属轮次解析模型。
    precedingModel = t._stepModel || precedingModel;

    let genInput = 0, genCache = 0, genOutput = 0, genThinking = 0;
    for (const g of usage) {
      genInput += number(g.inputTokens);
      genCache += number(g.cacheReadTokens);`],

    ["compact-6", `      genThinking += number(g.thinkingTokens);
    }
    if (!turnGens.length || (genInput + genCache + genOutput === 0 && (t.inputTokens + t.cacheReadTokens + t.outputTokens > 0))) {
      genInput = t.inputTokens;
      genCache = t.cacheReadTokens;`, `      genThinking += number(g.thinkingTokens);
    }
    if (!compact && (!turnGens.length || (genInput + genCache + genOutput === 0 && (t.inputTokens + t.cacheReadTokens + t.outputTokens > 0)))) {
      genInput = t.inputTokens;
      genCache = t.cacheReadTokens;`],

    ["inputTokens-7", `      genThinking = 0;
    }
    t.newInputTokens = genInput;
    t.cacheReadTokens = genCache;`, `      genThinking = 0;
    }
    t.inputTokens = genInput;
    t.newInputTokens = genInput;
    t.cacheReadTokens = genCache;`],

    ["compact-8", `    }
    t.tps = sumDur > 0 ? Number((sumOut * 1000 / sumDur).toFixed(1)) : null;
    delete t._stepModel;
  }
  let toolTimeMs = 0, interval = null;`, `    }
    t.tps = sumDur > 0 ? Number((sumOut * 1000 / sumDur).toFixed(1)) : null;
    if (compact) {
      t.isCompactionTurn = true;
      t.compactionCount = checkpoints.length;
      const durations = checkpoints.map(cp => cp.durationMs).filter(Number.isFinite);
      t.compactionDurationMs = durations.length ? durations.reduce((sum, ms) => sum + ms, 0) : null;
      for (const cp of checkpoints) {
        const timing = database.times.get(cp.stepIndex);
        const end = timing?.completedMs ?? timing?.finishedMs;
        if (Number.isFinite(end) && end > (t.completedAtMs ?? -Infinity)) t.completedAtMs = end;
      }
      if (t.status === 'running' && t.completedAtMs != null) t.status = 'complete';
    }
    delete t._stepModel;
    delete t._selectedModel;
  }
  if (turns.length) turns[turns.length - 1] = resolveTurnExecution(turns.at(-1), execution, conversationId, steps);
  for (let i = 0; i < turns.length; i++) {
    const t = turns[i];
    if (i < turns.length - 1 && t.status === 'running') t.status = 'stopped';
    t.completedAtIso = iso(t.completedAtMs);
    t.workedDurationMs = elapsed(t.startedAtMs, t.completedAtMs);
    t.durationMs = t.compactionDurationMs ?? t.workedDurationMs;
    const groups = new Map();
    for (const call of t.toolCalls) {
      if (!groups.has(call.groupKey)) groups.set(call.groupKey, { groupKey: call.groupKey, groupLabel: call.groupLabel, items: [] });
      groups.get(call.groupKey).items.push(call);
    }
    t.toolGroups = [...groups.values()];
  }
  let toolTimeMs = 0, interval = null;`],

    ["latestGen-9", `  }
  if (interval) toolTimeMs += interval[1] - interval[0];
  const latestGen = database?.generations.filter(g => g.context || g.providerInputTokens > 0).at(-1);
  if (latestGen?.modelName) modelName = latestGen.modelName;
  // Provider completion timings are persisted with each generation.`, `  }
  if (interval) toolTimeMs += interval[1] - interval[0];
  const latestGen = contextGenerations(database?.generations).at(-1);
  if (latestGen?.modelName) modelName = latestGen.modelName;
  // Provider completion timings are persisted with each generation.`],

    ["requests-10", `  const context = contextSnapshot(latestGen, latestInput + latestCache, database?.latestCheckpoint || null);
  const multiModel = modelContexts(database?.generations || [], database?.checkpointSteps || [], context);
  const requests = requestEvents(database, conversationId);
  if (totalInput + totalCache + totalOutput === 0 && requests.length > 0) {
    for (const r of requests) {`, `  const context = contextSnapshot(latestGen, latestInput + latestCache, database?.latestCheckpoint || null);
  const multiModel = modelContexts(database?.generations || [], database?.checkpointSteps || [], context);
  const requests = requestEvents(database, conversationId, generationOwners);
  for (const request of requests) {
    if (!request.model && (request.kind === 'checkpoint' || request.kind === 'compaction')) {
      request.model = checkpointModels.get(request.stepIndex) || '';
    }
  }
  if (totalInput + totalCache + totalOutput === 0 && requests.length > 0) {
    for (const r of requests) {`],

  ]],
  ["lib/native-host.mjs", [
    ["Honor-1", `  const requests = parsed.requests || [];
  const cost = list => estimateRequestsCost(list, rates, { pricingMode: settings.pricingMode || 'standard' });
  // Requests may arrive out of order. Turn ranges are chronological and disjoint.
  // Exclude auxiliary compaction/checkpoint requests from per-turn cost so turn costUsd stays
  // aligned with per-turn token counts; session-level costUsd still prices all requests.
  const indexed = requests.filter(r => !isAuxSessionRequest(r) && Number.isInteger(r.stepIndex)).sort((a,b) => a.stepIndex - b.stepIndex);
  let next = 0;
  const turns = (parsed.turns || []).map(turn => {
    while (next < indexed.length && indexed[next].stepIndex < turn.stepIndexStart) next++;
    const start = next;
    while (next < indexed.length && indexed[next].stepIndex <= turn.stepIndexEnd) next++;
    return { ...turn, costUsd: next > start ? cost(indexed.slice(start, next)) : null };
  });
  return { ...parsed, turns, costUsd: cost(requests), settings };`, `  const requests = parsed.requests || [];
  const cost = list => estimateRequestsCost(list, rates, { pricingMode: settings.pricingMode || 'standard' });
  // 优先使用解析器确定的轮次归属，包含无归属的 null。
  // 旧数据及检查点请求仍使用原步骤索引。
  // 普通轮次只计生成请求，纯压缩轮次只计检查点请求。
  // 会话总价仍仅按原始请求列表计算一次。
  const indexed = requests.map(request => ({ request, index: Object.hasOwn(request, 'turnStepIndexStart') ? request.turnStepIndexStart : request.stepIndex }))
    .filter(({ index }) => Number.isInteger(index)).sort((a, b) => a.index - b.index);
  let next = 0;
  const turns = (parsed.turns || []).map(turn => {
    while (next < indexed.length && indexed[next].index < turn.stepIndexStart) next++;
    const isCompactionTurn = turn.isCompactionTurn === true && !turn.requestCount;
    const turnRequests = [];
    while (next < indexed.length && indexed[next].index <= turn.stepIndexEnd) {
      const { request } = indexed[next++];
      if (isAuxSessionRequest(request) === isCompactionTurn) turnRequests.push(request);
    }
    return { ...turn, costUsd: turnRequests.length ? cost(turnRequests) : null };
  });
  return { ...parsed, turns, costUsd: cost(requests), settings };`],

  ]],
  ["lib/native-ui.js", [
    ["data-agy-powertools-root-1", `      html[data-agy-compact] [data-testid="user-input-step"]{padding-top:.75rem}
      html[data-agy-compact] [data-agy-powertools-root="completion"]{margin-block:.125rem}
      [data-testid="user-input-step"][data-agy-editing-target]{align-items:stretch!important}
      [data-testid="user-input-step"][data-agy-editing-target] > :not([data-agy-editor-slot]){display:none!important}`, `      html[data-agy-compact] [data-testid="user-input-step"]{padding-top:.75rem}
      html[data-agy-compact] [data-agy-powertools-root="completion"]{margin-block:.125rem}
      [data-agy-powertools-root="compact-turn-meta"]{display:flex;flex:0 0 auto;align-self:stretch;justify-content:flex-end;margin-block:2px 4px;text-align:right}
      [data-testid="user-input-step"][data-agy-editing-target]{align-items:stretch!important}
      [data-testid="user-input-step"][data-agy-editing-target] > :not([data-agy-editor-slot]){display:none!important}`],

    ["cacheHitPercent-2", `      t.durationMs, t.completedAtIso, t.toolCalls?.length, t.modelName, t.models, t.shortModel,
      t.newInputTokens, t.cacheReadTokens, t.totalInputTokens, t.outputTokens, t.thinkingTokens,
      t.cacheHitPercent, t.requestCount, t.tps, t.costUsd]) : '';
    function ResponseTurnMeta({ turn }) {
      const fmtCost = Number.isFinite(turn?.costUsd) && turn.costUsd >= 0 ? moneyText(turn.costUsd) : '';
      if (!turn || (!fmtCost && !turn.shortModel && !turn.totalInputTokens && !turn.outputTokens && turn.cacheHitPercent == null)) return null;
      const tipLines = [];
      const modelFull = turn.models?.length ? turn.models.join(' → ') : turn.modelName;
      if (modelFull) tipLines.push(\`\${uiText('模型', 'Model')}: \${modelFull}\`);`, `      t.durationMs, t.completedAtIso, t.toolCalls?.length, t.modelName, t.models, t.shortModel,
      t.newInputTokens, t.cacheReadTokens, t.totalInputTokens, t.outputTokens, t.thinkingTokens,
      t.cacheHitPercent, t.requestCount, t.tps, t.costUsd, t.isCompactionTurn, t.compactionCount, t.compactionDurationMs]) : '';
    function ResponseTurnMeta({ turn }) {
      const fmtCost = Number.isFinite(turn?.costUsd) && turn.costUsd >= 0 ? moneyText(turn.costUsd) : '';
      if (!turn || (!turn.isCompactionTurn && !fmtCost && !turn.shortModel && !turn.totalInputTokens && !turn.outputTokens && turn.cacheHitPercent == null)) return null;
      const compact = turn.isCompactionTurn === true;
      const tipLines = compact ? [uiText('上下文压缩', 'Context compaction')] : [];
      const modelFull = turn.models?.length ? turn.models.join(' → ') : turn.modelName;
      if (modelFull) tipLines.push(\`\${uiText('模型', 'Model')}: \${modelFull}\`);`],

    ["count-3", `      if (turn.thinkingTokens > 0) tipLines.push(\`\${uiText('思考', 'Thinking')}: \${tokens(turn.thinkingTokens)}\`);
      if (turn.tps != null) tipLines.push(\`\${uiText('速度', 'Speed')}: \${turn.tps} tok/s\`);
      if (turn.requestCount > 0) tipLines.push(\`\${uiText('请求', 'Requests')}: \${turn.requestCount}\${uiText(' 次', '')}\`);
      if (fmtCost) tipLines.push(\`\${uiText('费用', 'Cost')}: \${fmtCost}\`);
      const hasIo = turn.totalInputTokens > 0 || turn.outputTokens > 0;
      return h('span', {
        className: 'inline-flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums ml-2 select-text',
        'data-testid': 'agy-turn-meta',
        'data-pt-tip': tipLines.join('\\n') || undefined
      },
      turn.shortModel && h('span', {
        className: 'px-1.5 py-0.5 rounded bg-secondary/70 text-secondary-foreground font-medium',
        style: { fontSize: '11px', lineHeight: 1.2 }
      }, turn.shortModel),
      turn.cacheHitPercent != null && h('span', null, \`\${uiText('缓存', 'Cache')} \${turn.cacheHitPercent}%\`),
      hasIo && h('span', null, \`\${uiText('输入', 'In')} \${tokens(turn.totalInputTokens)} / \${uiText('输出', 'Out')} \${tokens(turn.outputTokens)}\`),`, `      if (turn.thinkingTokens > 0) tipLines.push(\`\${uiText('思考', 'Thinking')}: \${tokens(turn.thinkingTokens)}\`);
      if (turn.tps != null) tipLines.push(\`\${uiText('速度', 'Speed')}: \${turn.tps} tok/s\`);
      const count = compact ? turn.compactionCount : turn.requestCount;
      if (count > 0) tipLines.push(\`\${uiText('请求', 'Requests')}: \${count}\${uiText(' 次', '')}\`);
      if (compact && turn.durationMs != null) {
        const time = duration(turn.durationMs);
        tipLines.push(uiText(\`压缩总耗时：\${time}\`, \`Compaction duration: \${time}\`));
      }
      if (fmtCost) tipLines.push(\`\${uiText('费用', 'Cost')}: \${fmtCost}\`);
      const hasIo = turn.totalInputTokens > 0 || turn.outputTokens > 0;
      return h('span', {
        className: \`inline-flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums select-text \${compact ? 'justify-end' : 'ml-2'}\`,
        'data-testid': 'agy-turn-meta',
        'data-pt-tip': tipLines.join('\\n') || undefined
      },
      compact && h('span', { className: 'font-medium' }, uiText('压缩', 'Compact')),
      (turn.shortModel || compact) && h('span', {
        className: 'px-1.5 py-0.5 rounded bg-secondary/70 text-secondary-foreground font-medium',
        style: { fontSize: '11px', lineHeight: 1.2 }
      }, turn.shortModel || uiText('未知模型', 'Unknown model')),
      turn.cacheHitPercent != null && h('span', null, \`\${uiText('缓存', 'Cache')} \${turn.cacheHitPercent}%\`),
      hasIo && h('span', null, \`\${uiText('输入', 'In')} \${tokens(turn.totalInputTokens)} / \${uiText('输出', 'Out')} \${tokens(turn.outputTokens)}\`),`],

    ["compactMounts-4", `        syncSubagents(activeId);
      }
      if (!data) return;
      const overview = document.querySelector('[data-testid="overview-panel"]');`, `        syncSubagents(activeId);
      }
      const compactMounts = new Set();
      if (options.turnMeta && data?.turns.some(t => t.isCompactionTurn)) {
        const byStart = new Map(data.turns.filter(t => t.isCompactionTurn).map(t => [t.stepIndexStart, t]));
        for (const turn of byStart.values()) {
          const key = \`turn-meta:\${data.conversationId}:\${turn.turnNumber}\`;
          const entry = roots.get(key);
          if (entry) { entry.root.unmount(); entry.mount.remove(); roots.delete(key); }
        }
        for (const user of document.querySelectorAll('[data-testid="user-input-step"]')) {
          const message = adapter.userMessage?.(user);
          if (message?.cascadeId !== data.conversationId || !user.parentElement) continue;
          const turn = byStart.get(HU(message.metadata));
          if (!turn) continue;
          const key = \`compact-turn-meta:\${data.conversationId}:\${turn.stepIndexStart}\`;
          if (compactMounts.has(key)) continue;
          compactMounts.add(key);
          const entry = roots.get(key);
          if (entry && entry.source !== user) {
            entry.root.unmount(); entry.mount.remove(); roots.delete(key);
          }
          const sig = \`\${turnValueSig(turn)}|\${options.language}|\${options.tokenUnit}|\${options.currency}|\${currentFxRate()}\`;
          // 原生响应尾栏被删时，用户步骤仍可挂载统计。
          renderRoot(key, user.parentElement, user.nextSibling, user, h(ResponseTurnMeta, { turn }), 'compact-turn-meta', sig);
        }
      }
      for (const [key, entry] of roots) if (entry.kind === 'compact-turn-meta' && !compactMounts.has(key)) {
        entry.root.unmount(); entry.mount.remove(); roots.delete(key);
      }
      if (!data) return;
      const overview = document.querySelector('[data-testid="overview-panel"]');`],

    ["options-5", `            renderRoot(actionRow, actionRow, null, response, h(ResponseActions, { turn, conversationId: data.conversationId }), 'response-actions', \`\${data.conversationId}|\${turn.turnNumber}|\${turn.status}|\${turn.stepIndexEnd}\`);
          }
          if (options.turnMeta && actionRow) {
            const parentFlex = typeof getComputedStyle === 'function' && actionRow.parentElement && actionRow.nextElementSibling
              ? String(getComputedStyle(actionRow.parentElement)?.display || '').includes('flex')`, `            renderRoot(actionRow, actionRow, null, response, h(ResponseActions, { turn, conversationId: data.conversationId }), 'response-actions', \`\${data.conversationId}|\${turn.turnNumber}|\${turn.status}|\${turn.stepIndexEnd}\`);
          }
          if (options.turnMeta && actionRow && !turn.isCompactionTurn) {
            const parentFlex = typeof getComputedStyle === 'function' && actionRow.parentElement && actionRow.nextElementSibling
              ? String(getComputedStyle(actionRow.parentElement)?.display || '').includes('flex')`],

  ]],
];

// 按能力确认退场，避免只凭版本号覆盖新上游实现。
const nativeAnchors = {
  'lib/context.mjs': ['export function contextGenerations(', '.filter(hasLandedContext)', 'contextGenerations(generations || []).filter(hasModelUsage)', 'if (hasLandedContext(g) && prev'],
  'lib/database.mjs': ['resolvePrecedingModel = (stepIdx, modelEnum)', 'matchingEnum?.modelName || KNOWN_MODEL_ENUMS.get(modelEnum)', 'resolvePrecedingModel(row.idx, modelEnum)', 'if (requestId) coveredRequestIds.add(requestId)'],
  'lib/analytics.mjs': ['requestEvents(database, conversationId, generationOwners', 'turnStepIndexStart: generationOwners.get(g) ?? null'],
  'lib/session-parser.mjs': ['const checkpointsByTurn = new Map()', 't.isCompactionTurn = true', 't.durationMs = t.compactionDurationMs ?? t.workedDurationMs', 'contextGenerations(', 'requestEvents(database, conversationId, generationOwners'],
  'lib/native-host.mjs': ["Object.hasOwn(request, 'turnStepIndexStart')", 'isAuxSessionRequest(request) === isCompactionTurn', 'costUsd: cost(requests)'],
  'lib/native-ui.js': ['[data-agy-powertools-root="compact-turn-meta"]', 'adapter.userMessage?.(user)', "h(ResponseTurnMeta, { turn }), 'compact-turn-meta'", '!turn.isCompactionTurn)']
};
const marker = '/* __AGY_MANUAL_COMPACT_V1__ */';

export function apply(dir) {
  return applyModule(dir, specs.map(([file, edits]) => [file, text => {
    if (!text.includes(marker) && nativeAnchors[file].every(anchor => text.includes(anchor))) {
      return { status: 'superseded', reason: '原生已支持压缩轮次、请求归属和上下文统计' };
    }
    return applyAnchorEdits(text, { marker,
      edits: [...edits, ['file-marker', /^(?:\s*import |\s*\(\(\)|const hasProviderUsage)/, match => marker + '\n' + match]]
    });
  }]));
}
