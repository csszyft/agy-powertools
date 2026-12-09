export function normalizePromptInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, code: 'invalid-input', error: '提示词数据格式无效' };
  }
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) return { ok: false, code: 'empty-name', error: '名称不能为空' };
  if (name.length > 80) return { ok: false, code: 'name-too-long', error: '名称不能超过 80 个字符' };

  const group = typeof input.group === 'string' ? input.group.trim() : '';
  if (group.length > 60) return { ok: false, code: 'group-too-long', error: '分组不能超过 60 个字符' };

  const content = typeof input.content === 'string' ? input.content.replace(/\r\n?/g, '\n') : '';
  if (!content.trim()) return { ok: false, code: 'empty-content', error: '内容不能为空' };
  if (content.length > 20000) return { ok: false, code: 'content-too-long', error: '内容不能超过 20,000 个字符' };

  return { ok: true, value: { name, group, content } };
}

export function listPromptGroups(prompts) {
  const groups = new Set(prompts.map(prompt => prompt.group).filter(Boolean));
  return [...groups].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
}

export function filterPrompts(prompts, query = '', group = '') {
  const search = query.trim().toLowerCase();
  return prompts.filter(prompt => (!group || prompt.group === group) && (
    !search || [prompt.name, prompt.group, prompt.content].some(field => field?.toLowerCase().includes(search))
  )).sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0)
    || (b.updatedAt || 0) - (a.updatedAt || 0)
    || a.name.localeCompare(b.name));
}

export function suggestPromptNameFromText(text) {
  if (typeof text !== 'string') return '';
  const firstLine = text.split(/\r\n?|\n/).find(line => line.trim()) ?? '';
  const title = firstLine.replace(/^[\s#\-*>"'“”‘’「」『』]+/, '').replace(/["'”’」』]+\s*$/, '')
    .replace(/\s+/g, ' ').trim();
  return Array.from(title).slice(0, 32).join('').trimEnd();
}
