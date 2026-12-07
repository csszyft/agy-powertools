import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';

export function apply(dir) {
  return applyModule(dir, [
    ['lib/external-agent.mjs', text => {
      if (text.includes('__AGY_EXT_UNLIMITED_OUTPUT_V1__')) return { status: 'already-present' };
      if (["makeCodedError('EMPTY_RESPONSE'", 'serializeMessagesForTextFallback(requestView.messages)',
        'maxTokens === undefined ? {} : { maxTokens }', 'aiProvider.resolveAnthropicMaxTokens'].every(anchor => text.includes(anchor))) {
        return { status: 'superseded', reason: '原生按协议处理可选输出上限和空回复' };
      }
      const a1 = '          tools,\n          maxTokens: 4096,\n          enableProviderWebSearch: useProviderWebSearch';
      const a2 = '          prompt: serializeMessagesForTextFallback(messages),\n          maxTokens: 4096\n        });';
      const a3 = '          tools: [],\n          maxTokens: 2048,\n          apiKey: resolved.apiKey || \'\',';
      const a4 = '        prompt,\n        maxTokens: 2048,\n        apiKey: resolved.apiKey || \'\',';
      const a5 = [
        '    if (!toolCalls.length) {',
        '      finalText = turnText.trim();',
        '      currentTurn.finalText = finalText;',
        "      messages.push({ role: 'assistant', content: finalText });",
        "      persistSession('completed', 'completed');",
        "      emit({ phase: 'completed', step, maxSteps: clampedSteps, detail: 'Completed' });",
        '      break;',
        '    }'
      ].join('\n');
      const r1 = '          /* __AGY_EXT_UNLIMITED_OUTPUT_V1__ */\n          tools,\n          enableProviderWebSearch: useProviderWebSearch';
      const r2 = '          prompt: serializeMessagesForTextFallback(messages)\n        });';
      const r3 = "          tools: [],\n          apiKey: resolved.apiKey || '',";
      const r4 = "        prompt,\n        apiKey: resolved.apiKey || '',";
      const r5 = [
        '    if (!toolCalls.length) {',
        '      finalText = turnText.trim();',
        '      if (!finalText && (turnThinking.trim() || turnUsage.outputTokens > 0)) {',
        "        const emptyMsg = 'Model exhausted output/reasoning tokens without visible text response';",
        "        persistSession('failed', 'failed', emptyMsg);",
        "        throw makeCodedError('EMPTY_RESPONSE', emptyMsg);",
        '      }',
        '      currentTurn.finalText = finalText;',
        "      messages.push({ role: 'assistant', content: finalText });",
        "      persistSession('completed', 'completed');",
        "      emit({ phase: 'completed', step, maxSteps: clampedSteps, detail: 'Completed' });",
        '      break;',
        '    }'
      ].join('\n');
    return applyAnchorEdits(text, { marker: '__AGY_EXT_UNLIMITED_OUTPUT_V1__', edits: [['agent-turn',a1,r1],['agent-text',a2,r2],['ask-turn',a3,r3],['ask-text',a4,r4],['empty-response',a5,r5]] });
    }],
    ['lib/ai-provider.mjs', text => {
      if (text.includes('__AGY_AIP_OMIT_MAX_TOKENS_V1__')) return { status: 'already-present' };
      if (['function normalizeOptionalMaxTokens(', 'function resolveAnthropicMaxTokens(',
        'max_output_tokens: tokenLimit', 'maxOutputTokens: tokenLimit', 'chatOutputTokenField'].every(anchor => text.includes(anchor))) {
        return { status: 'superseded', reason: '原生已支持可选输出上限，Anthropic 保留模型兼容默认值' };
      }
      const aHead = '  const includeTemperature = hasFiniteTemperature(temperature);';
      const aOai = '      messages,\n      max_tokens: maxTokens,\n      ...(includeTemperature ? { temperature } : {}),';
      const aResp = '      input: userText,\n      max_output_tokens: maxTokens,\n      ...(includeTemperature ? { temperature } : {}),';
      const aAnth = "      messages: [{ role: 'user', content: userText }],\n      max_tokens: maxTokens,\n      ...(includeTemperature ? { temperature } : {}),";
      const aGem = '    generationConfig: {\n      maxOutputTokens: maxTokens,\n      ...(includeTemperature ? { temperature } : {})\n    }';
      const aTurnAnth = '      max_tokens: hasMaxTokens ? Math.floor(maxTokens) : 4096,';
      const rHead = "  /* __AGY_AIP_OMIT_MAX_TOKENS_V1__ */\n  const includeTemperature = hasFiniteTemperature(temperature);\n  const hasMaxTokens = typeof maxTokens === 'number' && Number.isFinite(maxTokens) && maxTokens > 0;";
      const rOai = '      messages,\n      ...(hasMaxTokens ? { max_tokens: Math.floor(maxTokens) } : {}),\n      ...(includeTemperature ? { temperature } : {}),';
      const rResp = '      input: userText,\n      ...(hasMaxTokens ? { max_output_tokens: Math.floor(maxTokens) } : {}),\n      ...(includeTemperature ? { temperature } : {}),';
      const rAnth = "      messages: [{ role: 'user', content: userText }],\n      max_tokens: hasMaxTokens ? Math.floor(maxTokens) : 16384,\n      ...(includeTemperature ? { temperature } : {}),";
      const rGem = '    generationConfig: {\n      ...(hasMaxTokens ? { maxOutputTokens: Math.floor(maxTokens) } : {}),\n      ...(includeTemperature ? { temperature } : {})\n    }';
      const rTurnAnth = '      max_tokens: hasMaxTokens ? Math.floor(maxTokens) : 16384,';
    return applyAnchorEdits(text, { marker: '__AGY_AIP_OMIT_MAX_TOKENS_V1__', edits: [['temperature', /  const includeTemperature = hasFiniteTemperature\(temperature\);(?=\n\n  if \(endpoint\.protocol)/,rHead],['openai-chat',aOai,rOai],['responses',aResp,rResp],['anthropic',aAnth,rAnth],['gemini',aGem,rGem],['anthropic-turn',aTurnAnth,rTurnAnth]] });
    }],
    ['lib/package.mjs', text => {
      const native = /^export function safePackagePath\(name\)\s*\{[\s\S]*?^\}/m.exec(text)?.[0];
      if (!text.includes('__AGY_SAFE_PKG_PATH_COMPAT_V1__') && native && !native.includes('PACKAGE_ITEMS')
          && ["name.startsWith('/')", "parts[0].startsWith('.')", "part!=='..'", 'com[1-9', 'lpt[1-9'].every(anchor => native.includes(anchor))) {
        return { status: 'superseded', reason: '原生接受安全的新顶层目录并拦截危险路径' };
      }
      const anchor = [
        'export function safePackagePath(name){',
        "  return typeof name==='string'&&name.length<240&&!name.includes('\\\\')&&!name.includes(':')&&",
        "    name.split('/').every(part=>part&&part!=='.'&&part!=='..'&&!/[ .]$/.test(part)&&!/[\\x00-\\x1f<>\"|?*]/.test(part)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\\.|$)/i.test(part))&&",
        "    PACKAGE_ITEMS.includes(name.split('/')[0]);",
        '}'
      ].join('\n');
      const repl = [
        '/* __AGY_SAFE_PKG_PATH_COMPAT_V1__ */',
        'export function safePackagePath(name){',
        "  if(typeof name!=='string'||name.length>=240||name.includes('\\\\')||name.includes(':')||name.startsWith('/'))return false;",
        "  const parts=name.split('/');",
        "  if(!parts[0]||parts[0].startsWith('.'))return false;",
        "  return parts.every(part=>part&&part!=='.'&&part!=='..'&&!/[ .]$/.test(part)&&!/[\\x00-\\x1f<>\"|?*]/.test(part)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\\.|$)/i.test(part));",
        '}'
      ].join('\n');
    return applyAnchorEdits(text, { marker: '__AGY_SAFE_PKG_PATH_COMPAT_V1__', edits: [['safe-package-path',anchor,repl]] });
    }]
  ]);
}
