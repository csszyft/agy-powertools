const LIMIT_FIELDS = {
  contextWindow: ['context_length', 'context_window', 'contextWindow', 'model_context_window', 'max_context_window', 'max_context_tokens'],
  inputTokenLimit: ['input_token_limit', 'inputTokenLimit', 'max_input_tokens'],
  outputTokenLimit: ['output_token_limit', 'outputTokenLimit', 'max_output_tokens', 'max_completion_tokens']
};
const VALID_REASONING_EFFORTS = new Set(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent']);
const EFFORT_ARRAY_FIELDS = ['supported_reasoning_efforts', 'supportedReasoningEfforts', 'reasoning_efforts', 'reasoningEfforts', 'thinking_levels', 'thinkingLevels'];
const REASONING_BOOL_FIELDS = ['supports_reasoning', 'supportsReasoning', 'supports_thinking', 'supportsThinking', 'reasoning', 'thinking'];
const IMAGE_INPUT_BOOL_FIELDS = ['supports_vision', 'supportsVision', 'supports_image_input', 'supportsImageInput', 'image_input', 'imageInput', 'vision'];
const IMAGE_MODALITY_TOKENS = new Set(['image', 'images', 'vision', 'multimodal']);
const NON_IMAGE_MODALITY_TOKENS = new Set(['text', 'audio', 'video', 'file', 'files', 'code', 'embedding', 'embeddings']);
const MIN_CONTEXT_WINDOW = 1024;

function parseModalityImageSupport(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const tokens = raw
    .filter(item => typeof item === 'string')
    .map(item => item.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return undefined;
  if (tokens.some(token => IMAGE_MODALITY_TOKENS.has(token))) return true;
  if (tokens.some(token => NON_IMAGE_MODALITY_TOKENS.has(token))) return false;
  return undefined;
}

function extractImageInputFromEntries(entries) {
  for (const entry of entries) {
    const arch = ownValue(entry, 'architecture');
    const archSupport = parseModalityImageSupport(ownValue(arch, 'input_modalities') ?? ownValue(arch, 'inputModalities'));
    if (typeof archSupport === 'boolean') return archSupport;
    const directSupport = parseModalityImageSupport(ownValue(entry, 'input_modalities') ?? ownValue(entry, 'inputModalities'));
    if (typeof directSupport === 'boolean') return directSupport;
    const modalities = ownValue(entry, 'modalities');
    if (Array.isArray(modalities)) {
      const listSupport = parseModalityImageSupport(modalities);
      if (typeof listSupport === 'boolean') return listSupport;
    } else if (isRecord(modalities)) {
      const nestedSupport = parseModalityImageSupport(ownValue(modalities, 'input'));
      if (typeof nestedSupport === 'boolean') return nestedSupport;
    }
  }
  for (const field of IMAGE_INPUT_BOOL_FIELDS) {
    for (const entry of entries) {
      const val = ownValue(entry, field);
      if (typeof val === 'boolean') return val;
    }
  }
  for (const entry of entries) {
    const caps = ownValue(entry, 'capabilities');
    if (isRecord(caps)) {
      for (const field of ['vision', 'image', 'image_input', 'imageInput', 'images']) {
        const val = ownValue(caps, field);
        if (typeof val === 'boolean') return val;
      }
    } else if (Array.isArray(caps)) {
      const tokens = caps
        .filter(item => typeof item === 'string')
        .map(item => item.trim().toLowerCase());
      if (tokens.some(token => IMAGE_MODALITY_TOKENS.has(token))) return true;
    }
  }
  return undefined;
}

function normalizeEffortList(raw) {
  if (!Array.isArray(raw)) return null;
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const rawVal = typeof item === 'string'
      ? item
      : (isRecord(item) ? (item.reasoningEffort ?? item.reasoning_effort ?? item.effort ?? item.level ?? item.value ?? item.id) : '');
    const clean = typeof rawVal === 'string' ? rawVal.trim().toLowerCase() : '';
    if (!clean || !VALID_REASONING_EFFORTS.has(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function extractReasoningEffortsFromEntries(entries) {
  for (const field of EFFORT_ARRAY_FIELDS) {
    for (const entry of entries) {
      const val = ownValue(entry, field);
      if (Array.isArray(val)) return normalizeEffortList(val);
    }
  }
  for (const entry of entries) {
    const thinking = ownValue(entry, 'thinking');
    if (isRecord(thinking) && Array.isArray(thinking.levels)) return normalizeEffortList(thinking.levels);
    const reasoning = ownValue(entry, 'reasoning');
    if (isRecord(reasoning) && Array.isArray(reasoning.efforts)) return normalizeEffortList(reasoning.efforts);
    if (isRecord(reasoning) && Array.isArray(reasoning.levels)) return normalizeEffortList(reasoning.levels);
  }
  for (const field of REASONING_BOOL_FIELDS) {
    for (const entry of entries) {
      if (ownValue(entry, field) === false) return [];
    }
  }
  for (const entry of entries) {
    const params = ownValue(entry, 'supported_parameters');
    if (Array.isArray(params) && params.length > 0) {
      const lower = params.filter(p => typeof p === 'string').map(p => p.trim().toLowerCase());
      if (lower.length > 0 && !lower.some(p => p === 'reasoning' || p === 'reasoning_effort' || p === 'include_reasoning' || p === 'thinking')) {
        return [];
      }
    }
  }
  return undefined;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ownValue(record, key) {
  return isRecord(record) && Object.hasOwn(record, key) ? record[key] : undefined;
}

function positiveSafeInteger(raw) {
  const number = typeof raw === 'string' && raw.length && !/\D/.test(raw) ? Number(raw) : raw;
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function buildModelMeta(values, sourceField, fetchedAt, reasoningEfforts, imageInput) {
  return {
    ...values,
    ...(values.contextWindow ? { limitKind: 'total' } : (values.inputTokenLimit ? { limitKind: 'input' } : {})),
    ...(sourceField ? { sourceField } : {}),
    ...(Array.isArray(reasoningEfforts) ? { reasoningEfforts } : {}),
    ...(typeof imageInput === 'boolean' ? { imageInput } : {}),
    fetchedAt: Number.isSafeInteger(fetchedAt) && fetchedAt >= 0 ? fetchedAt : 0
  };
}

export function extractModelMetaFromEntry(entry, options) {
  return extractModelMetaFromEntries([entry], options);
}

// Across duplicate IDs, alias priority wins; for the same alias the first valid value wins.
export function extractModelMetaFromEntries(entries, { now = 0 } = {}) {
  const values = {};
  let sourceField;
  for (const [key, fields] of Object.entries(LIMIT_FIELDS)) {
    findValue: for (const field of fields) {
      for (const entry of entries) {
        const tokens = positiveSafeInteger(ownValue(entry, field));
        if (tokens === null) continue;
        values[key] = tokens;
        sourceField ??= field;
        break findValue;
      }
    }
  }
  const reasoningEfforts = extractReasoningEffortsFromEntries(entries);
  const imageInput = extractImageInputFromEntries(entries);
  return (sourceField || Array.isArray(reasoningEfforts) || typeof imageInput === 'boolean')
    ? buildModelMeta(values, sourceField, now, reasoningEfforts, imageInput)
    : null;
}

export function sanitizeModelMeta(raw) {
  const values = {};
  let primaryKey;
  for (const key of Object.keys(LIMIT_FIELDS)) {
    const tokens = positiveSafeInteger(ownValue(raw, key));
    if (tokens === null) continue;
    values[key] = tokens;
    primaryKey ??= key;
  }
  const rawEfforts = ownValue(raw, 'reasoningEfforts');
  const reasoningEfforts = Array.isArray(rawEfforts) ? normalizeEffortList(rawEfforts) : undefined;
  const rawImageInput = ownValue(raw, 'imageInput');
  const imageInput = typeof rawImageInput === 'boolean' ? rawImageInput : undefined;
  if (!primaryKey && !Array.isArray(reasoningEfforts) && typeof imageInput !== 'boolean') return null;
  const sourceField = ownValue(raw, 'sourceField');
  const cleanSource = primaryKey ? (LIMIT_FIELDS[primaryKey].includes(sourceField) ? sourceField : primaryKey) : undefined;
  return buildModelMeta(values, cleanSource, ownValue(raw, 'fetchedAt'), reasoningEfforts, imageInput);
}

export function sanitizeModelMetaMap(raw, models) {
  const result = Object.create(null);
  for (const model of models) {
    if (typeof model !== 'string' || !model) continue;
    const meta = sanitizeModelMeta(ownValue(raw, model));
    if (meta) result[model] = meta;
  }
  // Object spread defines own data properties even for IDs such as __proto__.
  return { ...result };
}

export function parseContextWindowInput(raw) {
  if (raw === undefined) return { mode: 'inherit', tokens: null };
  if (raw === 0 || raw === '0') return { mode: 'reset', tokens: null };
  let tokens = positiveSafeInteger(raw);
  if (typeof raw === 'string' && tokens === null) {
    const unit = /^([0-9]+)([km])(?![\s\S])/i.exec(raw);
    if (unit) tokens = positiveSafeInteger(Number(unit[1]) * (unit[2].toLowerCase() === 'k' ? 1_000 : 1_000_000));
  }
  if (tokens !== null && tokens >= MIN_CONTEXT_WINDOW) return { mode: 'override', tokens };
  return {
    ok: false,
    code: 'INVALID_CONTEXT_WINDOW',
    error: `Context window must be 0 to reset or a safe integer of at least ${MIN_CONTEXT_WINDOW} tokens (optional k/m suffix)`
  };
}

// Model families with a context of about one million tokens, for endpoints that do not report it.
export const MILLION_CONTEXT_MODEL_RE = /^(?:deepseek-v4|kimi-k3|glm-5\.4|minimax-m4|qwen4)(?=$|[-_.:])/i;

export function estimateModelContextWindow(model = '') {
  const id = typeof model === 'string' ? model.trim().split('::').at(-1).split('/').at(-1) : '';
  const suffix = /\[([0-9]+)([km])\]$/i.exec(id);
  if (suffix) {
    const tokens = positiveSafeInteger(Number(suffix[1]) * (suffix[2].toLowerCase() === 'm' ? 1_000_000 : 1_000));
    if (tokens !== null && tokens >= MIN_CONTEXT_WINDOW && tokens <= 100_000_000) return tokens;
  }
  if (MILLION_CONTEXT_MODEL_RE.test(id) || /^(?:gpt-6|gpt-5\.4|gpt-4\.1|gemini)(?=$|[-_.:])/i.test(id)) return 1_000_000;
  if (/^gpt-5(?=$|[-_.:])/i.test(id)) return 400_000;
  if (/^(?:o3|o4|claude|glm-5|qwen3|kimi)(?=$|[-_.:])/i.test(id)) return 200_000;
  if (/^(?:gpt-4o|deepseek|glm|qwen(?:[0-9]+)?|minimax)(?=$|[-_.:])/i.test(id)) return 128_000;
  return 200_000;
}

export function resolveEffectiveContextWindow({
  requestedContextWindow,
  runtimeObservedWindow,
  runtimeWindowIsBudget = false,
  catalogMeta,
  codexContextWindow,
  codexDefaultContextWindow,
  model
} = {}) {
  const requested = parseContextWindowInput(requestedContextWindow);
  if (requested.ok === false) return requested;

  const known = [];
  function add(raw, maxSource, limitKind = 'total') {
    const maxTokens = positiveSafeInteger(raw);
    if (maxTokens !== null) known.push({ maxTokens, maxSource, limitKind });
  }
  add(runtimeObservedWindow, 'runtime');
  const configured = positiveSafeInteger(ownValue(catalogMeta, 'configuredContextWindow'));
  if (configured !== null) {
    // The user knows the endpoint better than an estimate or a value it reports.
    if (requested.mode === 'override' && requested.tokens > configured) {
      return { ok: false, code: 'CONTEXT_WINDOW_EXCEEDS_MODEL_LIMIT', requested: requested.tokens, hardLimit: configured, limitKind: 'total' };
    }
    return {
      ok: true, maxTokens: requested.mode === 'override' ? requested.tokens : configured,
      maxSource: requested.mode === 'override' ? 'override' : 'config', limitKind: 'total', hardLimit: configured, inputTokenLimit: null
    };
  }
  const meta = sanitizeModelMeta(catalogMeta);
  add(meta?.contextWindow, 'catalog');
  add(codexContextWindow, 'catalog');
  const inputTokenLimit = meta?.inputTokenLimit ?? null;
  add(inputTokenLimit, 'catalog', 'input');
  const nativeBudget = positiveSafeInteger(codexDefaultContextWindow);

  // A total-window override and an input-only ceiling constrain different quantities.
  const physical = known.filter(entry => !(runtimeWindowIsBudget && entry.maxSource === 'runtime'));
  const totals = physical.filter(entry => entry.limitKind === 'total');
  const bound = (totals.length ? totals : physical).reduce((min, current) => (!min || current.maxTokens < min.maxTokens ? current : min), null);
  const hardLimit = bound?.maxTokens ?? null;
  if (requested.mode === 'override') {
    if (bound && requested.tokens > hardLimit) {
      return { ok: false, code: 'CONTEXT_WINDOW_EXCEEDS_MODEL_LIMIT', requested: requested.tokens, hardLimit, limitKind: bound.limitKind };
    }
    return { ok: true, maxTokens: requested.tokens, maxSource: 'override', limitKind: bound?.limitKind ?? 'total', hardLimit, inputTokenLimit };
  }

  const effective = known.find(entry => entry.maxSource === 'runtime')
    ?? (nativeBudget === null ? null : { maxTokens: nativeBudget, maxSource: 'config', limitKind: 'total' })
    ?? known[0] ?? { maxTokens: estimateModelContextWindow(model), maxSource: 'estimate', limitKind: 'total' };
  return { ok: true, ...effective, hardLimit, inputTokenLimit };
}
