const MODEL_PROMPT_PROFILES = Object.freeze([
  {
    id: 'deepseek-v4.1-flash',
    label: 'DeepSeek V4.1 Flash',
    pattern: /\bdeepseek[-_\s]*v?4[._-]1[-_\s]*flash(?:[-_\s]*(?:1214|1017|sg))?\b/i,
    rules: [
      'Put stable background and rules before the task, and keep the prompt concise.',
      'Remove verbose personas and step-by-step thinking coaching. Keep JSON or schema requirements explicit when present.'
    ]
  },
  {
    id: 'gpt-6.3-astra',
    label: 'GPT-6.3 Astra',
    pattern: /\b(?:gpt[-_\s]*)?6[._-]3[-_\s]*astra\b/i,
    rules: [
      'Order the content by outcome: goal, context, constraints, then the finished result if the draft describes one.',
      'State each prohibition once instead of repeating it.'
    ]
  },
  {
    id: 'gpt-6.2-sol',
    label: 'GPT-6.2 Sol',
    pattern: /\b(?:gpt[-_\s]*)?6[._-]2[-_\s]*sol\b/i,
    rules: [
      'Keep the prompt compact: the goal first, then the exact input and hard constraints.',
      'Remove filler and repeated background, but keep every fact the user gave.'
    ]
  },
  {
    id: 'kimi-k3.2-flash',
    label: 'Kimi K3.2 Flash',
    pattern: /\bkimi[-_\s]*k?3[._-]2[-_\s]*flash\b/i,
    rules: [
      'State the output shape the draft asks for. List several tasks as separate items.',
      'Preserve all proper nouns, paths, numbers, and negative or exclusion clauses; never trade source fidelity for brevity.'
    ]
  },
  {
    id: 'kimi-k3.1-pro',
    label: 'Kimi K3.1 Pro',
    pattern: /\bkimi[-_\s]*k?3[._-]1[-_\s]*pro\b/i,
    rules: [
      'Place stable context first, then the overall goal, hard constraints, and the requested deliverables in dependency order.',
      'In a long prompt, repeat the most important constraints from the draft at the end.'
    ]
  },
  {
    id: 'minimax-m4',
    label: 'MiniMax M4',
    pattern: /\bminimax[-_\s]*m4\b/i,
    rules: [
      'Put static context before the task.',
      'List several questions on separate numbered lines, and state the output shape the draft asks for.'
    ]
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    pattern: /\bgemini[-_\s]*(?:4(?:[._-]0)?[-_\s]*)?neon\b/i,
    rules: [
      'Place static rules and source material first, then put the concrete task last with a short “Based on the above” bridge.',
      'Use one simple format without nesting. When the draft asks for a full or detailed answer, say so clearly.'
    ]
  },
  {
    id: 'gemini-helium',
    label: 'Gemini Helium',
    pattern: /\bgemini[-_\s]*helium\b/i,
    rules: [
      'Keep the prompt short and tightly scoped, and prefer saying what to do over what to avoid.'
    ]
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    pattern: /\bgemini[-_\s]*(?:4(?:[._-]0)?[-_\s]*)?carbon\b/i,
    rules: [
      'Put background first, then group the symptoms, ruled-out causes, and fixed requirements that the draft mentions.'
    ]
  }
]);

export function matchModelPromptProfile(targetModel) {
  if (typeof targetModel !== 'string') return null;
  const normalized = targetModel.replace(/\s+/g, ' ').trim();
  if (!normalized || normalized.length > 240) return null;
  return MODEL_PROMPT_PROFILES.find(profile => profile.pattern.test(normalized)) || null;
}

export function buildModelAdaptationPrompt(targetModel) {
  const profile = matchModelPromptProfile(targetModel);
  if (!profile) return '';
  return [
    `Target-model adaptation (${profile.label}). These affect order and wording only. They never add a requirement, tool, test, or deliverable that user_draft does not contain:`,
    ...profile.rules.map(rule => `- ${rule}`)
  ].join('\n');
}
