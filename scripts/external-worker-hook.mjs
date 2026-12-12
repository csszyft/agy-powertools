import { canonicalToolName, normalizeWakeConversationId, recordOwnerClaim, steeringClaimPrompt } from '../lib/external-wakeup.mjs';

function parseArgsObject(raw) {
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { return null; }
  }
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
}

function extractTargetToolAndArgs(payload) {
  const call = payload.toolCall ?? payload.tool_call ?? payload;
  const name = call.name ?? call.toolName ?? call.tool_name;
  const input = call.args ?? call.arguments ?? call.toolInput ?? call.tool_input;
  const args = input == null ? {} : parseArgsObject(input);
  if (!args) return null;

  const direct = canonicalToolName(name);
  if (direct) return { toolName: direct, args };
  if (name !== 'call_mcp_tool' && name !== 'mcp_tool') return null;

  const toolName = canonicalToolName(args.ToolName ?? args.toolName ?? args.tool_name ?? args.name ?? args.mcpToolName ?? args.tool);
  const nestedInput = args.Arguments ?? args.arguments ?? args.args ?? args.input;
  const nestedArgs = nestedInput == null ? args : parseArgsObject(nestedInput);
  return toolName && nestedArgs ? { toolName, args: nestedArgs } : null;
}

function recordClaimFromPayload(payload) {
  if (!payload || typeof payload !== 'object') return;
  const matched = extractTargetToolAndArgs(payload);
  if (!matched) return;

  const owner = payload.conversationId ?? payload.conversation_id ?? payload.cascadeId ?? payload.cascade_id;
  const conversationId = normalizeWakeConversationId(owner ?? process.env.ANTIGRAVITY_CONVERSATION_ID);
  if (!conversationId) return;
  const { toolName, args } = matched;
  const action = typeof args.action === 'string' ? args.action.trim() : '';
  if (toolName === 'external_worktree_action' && !['merge', 'discard'].includes(action)) return;
  recordOwnerClaim({
    conversationId,
    toolCallId: payload.toolCall?.id ?? payload.tool_call?.id ?? payload.toolCallId ?? payload.tool_call_id,
    toolName,
    prompt: toolName === 'external_steer_worker' ? steeringClaimPrompt(args.message, args.replyTo) : args.prompt,
    cwd: args.cwd,
    role: toolName === 'external_worktree_action' ? action : args.role,
    sessionId: args.sessionId,
    memberSessionIds: Array.isArray(args.members) ? args.members.map(member => member?.sessionId) : [],
    batchId: args.batchId
  });
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { raw += chunk; });
process.stdin.on('end', () => {
  try { recordClaimFromPayload(JSON.parse(raw)); } catch {}
  process.stdout.write('{"decision":"allow"}\n');
});
