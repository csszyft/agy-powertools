import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';

const marker = '/* __AGY_WORKER_CONTEXT_V1__ */';

// v2.20.0-beta.1 已原生合入 model-context 与 external-compaction，本模块只补 MCP 暴露缺口。
// 服务层的 runWorker / continueWorker / executeTrackedWorker / runDirectWorker 都已接受 contextWindow，
// 唯独 external_worker_run 的 inputSchema 没有声明，导致模型无法传入该参数。
const mcpEdits = [
  ['mcp-marker', /^import /, marker + '\nimport '],
  ['mcp-schema', '        waitOnly: {', `        contextWindow: {
          anyOf: [{ type: 'integer', minimum: 0 }, { type: 'string' }],
          description: 'Optional context window in tokens (for example 512000 or 512k). Omit to inherit; pass 0 to restore the model default.'
        },
        waitOnly: {`],
  ['mcp-option', /^      reasoningEffort: args\.reasoningEffort,$/m, match => match + '\n      contextWindow: args.contextWindow,']
];

// 精确退场证据：只认原生源码特征，不按版本号猜测。
function nativeWorkerView(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const imports = text.includes("} from './model-context.mjs';") && text.includes("} from './external-compaction.mjs';");
  const helpers = /function windowState\(info, contextWindow, resumeSession\)/.test(text)
    && /function createContextProjection|createContextProjection,/.test(text)
    && /function requestedWindow\(raw, session\)/.test(text);
  if (imports && helpers) return { status: 'superseded', reason: '原生已用 model-context 与 external-compaction 处理窗口覆写、续聊重置和 Direct-API 压缩' };
  return { status: 'skipped', reason: 'file-anchor-not-found' };
}

function nativeBridge(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const maps = /export function inferContextWindowLimit\(/.test(text) && /key === 'model_context_window'/.test(text);
  if (maps) return { status: 'superseded', reason: '原生 Codex 桥已按模型映射窗口并白名单 model_context_window，且不接受额外窗口覆写' };
  return { status: 'skipped', reason: 'file-anchor-not-found' };
}

function nativeCatalog(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const meta = text.includes("from './model-context.mjs'") && text.includes('extractModelMetaFromEntries(');
  if (meta) return { status: 'superseded', reason: '原生模型目录已用 model-context 提取窗口元数据' };
  return { status: 'skipped', reason: 'file-anchor-not-found' };
}

function nativeMcpContextWindow(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (/^\s*contextWindow:\s*\{/m.test(text) && /^\s*contextWindow:\s*args\.contextWindow,/m.test(text)) {
    return { status: 'superseded', reason: '原生 MCP external_worker_run 已暴露并透传 contextWindow' };
  }
  return applyAnchorEdits(text, { marker, edits: mcpEdits });
}

export function apply(dir) {
  return applyModule(dir, [
    ['lib/external-agent.mjs', nativeWorkerView],
    ['lib/codex-bridge.mjs', nativeBridge],
    ['lib/ai-provider.mjs', nativeCatalog],
    ['scripts/external-agent-mcp.mjs', nativeMcpContextWindow]
  ]);
}
