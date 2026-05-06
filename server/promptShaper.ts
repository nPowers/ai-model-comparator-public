/**
 * Prompt Shaper — Model-Specific Prompt Optimization
 *
 * Applies structural shaping rules derived from each model family's known
 * architectural preferences before dispatch. Same user intent, different
 * packaging per model. This is the "secret sauce" layer.
 *
 * Rules are based on:
 *  - Anthropic docs: Claude prefers XML tags for structure
 *  - OpenAI docs: o1/o3/o4-mini reason internally — CoT scaffolding degrades output
 *  - Meta/Mistral: open-weight models lose coherence in deep nesting
 *  - Google: Gemini responds well to CO-STAR structure
 *  - xAI Grok: direct, minimal framing
 */

export interface ShapingProfile {
  /** Human-readable label shown in the UI */
  label: string;
  /** Brief description of what this profile does */
  description: string;
  /** Whether this model is a reasoning-native model (o1/o3/R1 style) */
  isReasoningModel: boolean;
  /** Whether to add XML structural tags (Claude) */
  useXmlTags: boolean;
  /** Whether to apply CO-STAR framing (Gemini) */
  useCoStar: boolean;
  /** Whether to flatten/shorten the prompt (open-weight) */
  flatten: boolean;
  /** Whether to strip Chain-of-Thought scaffolding */
  stripCoT: boolean;
  /** Whether to add explicit format lock */
  addFormatLock: boolean;
  /** Whether to add role assignment for complex tasks */
  addRoleAssignment: boolean;
}

export interface ShapingResult {
  originalPrompt: string;
  shapedPrompt: string;
  modelId: string;
  provider: string;
  profileLabel: string;
  changesMade: string[];
}

// ─── Model family detection ──────────────────────────────────────────────────

function detectProfile(modelId: string, provider: string): ShapingProfile {
  const id = modelId.toLowerCase();
  const prov = provider.toLowerCase();

  // Reasoning-native models: o1, o3, o4, DeepSeek-R1
  if (
    /^o[134]/.test(id) ||
    id.includes('o1-') ||
    id.includes('o3-') ||
    id.includes('o4-') ||
    id.includes('deepseek-r1') ||
    id.includes('r1')
  ) {
    return {
      label: 'Reasoning LLM (minimal)',
      description: 'Short, clean goal statement. No CoT scaffolding — these models reason internally.',
      isReasoningModel: true,
      useXmlTags: false,
      useCoStar: false,
      flatten: true,
      stripCoT: true,
      addFormatLock: true,
      addRoleAssignment: false,
    };
  }

  // Claude (Anthropic) — XML tags, explicit format locks, role assignment
  if (prov === 'anthropic' || id.includes('claude')) {
    return {
      label: 'Claude (structured XML)',
      description: 'XML tags for structure, explicit format lock, role assignment for complex tasks.',
      isReasoningModel: false,
      useXmlTags: true,
      useCoStar: false,
      flatten: false,
      stripCoT: false,
      addFormatLock: true,
      addRoleAssignment: true,
    };
  }

  // Gemini (Google) — CO-STAR structure
  if (prov === 'google' || id.includes('gemini')) {
    return {
      label: 'Gemini (CO-STAR)',
      description: 'CO-STAR framing: Context, Objective, Style, Tone, Audience, Response.',
      isReasoningModel: false,
      useXmlTags: false,
      useCoStar: true,
      flatten: false,
      stripCoT: false,
      addFormatLock: true,
      addRoleAssignment: false,
    };
  }

  // Open-weight models: Llama, Mistral, Qwen, Falcon, etc.
  if (
    id.includes('llama') ||
    id.includes('mistral') ||
    id.includes('mixtral') ||
    id.includes('qwen') ||
    id.includes('falcon') ||
    id.includes('vicuna') ||
    id.includes('phi-')
  ) {
    return {
      label: 'Open-weight LLM (flat)',
      description: 'Shorter, flatter structure. No deep nesting — open-weight models lose coherence in complex hierarchies.',
      isReasoningModel: false,
      useXmlTags: false,
      useCoStar: false,
      flatten: true,
      stripCoT: false,
      addFormatLock: true,
      addRoleAssignment: false,
    };
  }

  // Grok (xAI) — direct, minimal
  if (prov === 'xai' || id.includes('grok')) {
    return {
      label: 'Grok (direct)',
      description: 'Direct, minimal framing. Grok responds well to concise, unambiguous instructions.',
      isReasoningModel: false,
      useXmlTags: false,
      useCoStar: false,
      flatten: true,
      stripCoT: false,
      addFormatLock: true,
      addRoleAssignment: false,
    };
  }

  // Default: GPT-4o, GPT-4, GPT-3.5, and other OpenAI / standard reasoning LLMs
  return {
    label: 'Standard LLM (full structure)',
    description: 'Full structured prompt with explicit format lock and numeric constraints.',
    isReasoningModel: false,
    useXmlTags: false,
    useCoStar: false,
    flatten: false,
    stripCoT: false,
    addFormatLock: true,
    addRoleAssignment: true,
  };
}

// ─── 9-dimension intent extraction ───────────────────────────────────────────

interface IntentDimensions {
  hasTask: boolean;
  hasOutputFormat: boolean;
  hasConstraints: boolean;
  hasAudience: boolean;
  hasSuccessCriteria: boolean;
  hasRole: boolean;
  hasContext: boolean;
  missingCritical: string[];
}

function extractIntentDimensions(prompt: string): IntentDimensions {
  const lower = prompt.toLowerCase();

  const hasTask =
    /\b(write|create|generate|explain|describe|analyze|compare|summarize|list|build|design|review|translate|convert|fix|debug|optimize|draft|outline)\b/.test(lower);

  const hasOutputFormat =
    /\b(format|output|response|return|provide|give me|show me|as a|in the form|structured|json|markdown|bullet|list|table|paragraph|sentence|word|line)\b/.test(lower);

  const hasConstraints =
    /\b(must|should|only|never|avoid|don't|do not|without|exclude|limit|maximum|minimum|no more than|at least|exactly)\b/.test(lower);

  const hasAudience =
    /\b(for|audience|reader|user|customer|developer|beginner|expert|non-technical|technical|manager|executive|student|child|adult)\b/.test(lower);

  const hasSuccessCriteria =
    /\b(goal|objective|purpose|aim|result|outcome|success|achieve|ensure|make sure|verify|confirm)\b/.test(lower);

  const hasRole =
    /\b(you are|act as|as a|role of|expert|specialist|professional|senior|experienced)\b/.test(lower);

  const hasContext =
    /\b(context|background|given that|assuming|based on|in the context|project|codebase|document|data)\b/.test(lower);

  const missingCritical: string[] = [];
  if (!hasTask) missingCritical.push('task verb (write, analyze, create, etc.)');
  if (!hasOutputFormat) missingCritical.push('output format (list, paragraph, JSON, etc.)');

  return {
    hasTask,
    hasOutputFormat,
    hasConstraints,
    hasAudience,
    hasSuccessCriteria,
    hasRole,
    hasContext,
    missingCritical,
  };
}

// ─── CoT detection and stripping ─────────────────────────────────────────────

const COT_PATTERNS = [
  /let'?s think step[- ]by[- ]step/gi,
  /think through this carefully/gi,
  /reason step[- ]by[- ]step/gi,
  /before answering,?\s+think/gi,
  /think about this\s+(carefully|step by step)/gi,
  /<thinking>[\s\S]*?<\/thinking>/gi,
  /\bchain[- ]of[- ]thought\b/gi,
  /\bCoT\b/g,
];

function stripChainOfThought(prompt: string): { result: string; stripped: boolean } {
  let result = prompt;
  let stripped = false;
  for (const pattern of COT_PATTERNS) {
    if (pattern.test(result)) {
      result = result.replace(pattern, '').trim();
      stripped = true;
    }
    pattern.lastIndex = 0; // reset stateful regex
  }
  return { result, stripped };
}

// ─── Shaping transformations ──────────────────────────────────────────────────

function applyXmlStructure(prompt: string, dims: IntentDimensions): string {
  // Wrap the task in <task> tags, add explicit <format> instruction
  const taskBlock = `<task>\n${prompt.trim()}\n</task>`;
  const formatNote = dims.hasOutputFormat
    ? ''
    : '\n\n<format>\nProvide a clear, well-structured response. Use markdown formatting where appropriate.\n</format>';
  const constraintNote = dims.hasConstraints ? '' : '\n\n<constraints>\nBe accurate and concise. If uncertain, say so.\n</constraints>';
  return taskBlock + formatNote + constraintNote;
}

function applyCoStar(prompt: string, dims: IntentDimensions): string {
  // Build a minimal CO-STAR wrapper around the existing prompt
  const lines: string[] = [];
  lines.push(`Objective: ${prompt.trim()}`);
  if (!dims.hasOutputFormat) {
    lines.push('Response: Provide a clear, structured answer using markdown where helpful.');
  }
  if (!dims.hasConstraints) {
    lines.push('Constraints: Be accurate. If uncertain, acknowledge it explicitly.');
  }
  return lines.join('\n');
}

function flattenPrompt(prompt: string): string {
  // Remove deep nesting markers, XML tags, excessive newlines
  return prompt
    .replace(/<[^>]+>/g, '') // strip XML tags
    .replace(/\n{3,}/g, '\n\n') // collapse excessive newlines
    .replace(/^\s+/gm, '') // strip leading whitespace per line
    .trim();
}

function addFormatLock(prompt: string, dims: IntentDimensions): string {
  if (dims.hasOutputFormat) return prompt;
  return prompt + '\n\nProvide a clear, direct response. Use markdown formatting where it improves readability.';
}

function addRoleAssignment(prompt: string, dims: IntentDimensions): string {
  if (dims.hasRole) return prompt;
  // Detect domain from prompt keywords and assign a relevant expert role
  const lower = prompt.toLowerCase();
  let role = 'a knowledgeable assistant';
  if (/\b(code|function|bug|debug|algorithm|api|database|sql|typescript|javascript|python)\b/.test(lower)) {
    role = 'a senior software engineer';
  } else if (/\b(market|brand|campaign|content|copy|seo|social media|audience)\b/.test(lower)) {
    role = 'an experienced marketing strategist';
  } else if (/\b(data|analysis|statistics|chart|graph|metrics|kpi)\b/.test(lower)) {
    role = 'a data analyst';
  } else if (/\b(legal|contract|compliance|regulation|law)\b/.test(lower)) {
    role = 'a legal professional (note: not a substitute for actual legal advice)';
  } else if (/\b(medical|health|symptom|diagnosis|treatment)\b/.test(lower)) {
    role = 'a medical professional (note: not a substitute for actual medical advice)';
  }
  return `You are ${role}.\n\n${prompt}`;
}

// ─── Main export ──────────────────────────────────────────────────────────────

/**
 * Shape a prompt for a specific model before dispatch.
 * Returns the shaped prompt and a log of changes made.
 */
export function shapePromptForModel(
  prompt: string,
  modelId: string,
  provider: string
): ShapingResult {
  const profile = detectProfile(modelId, provider);
  const dims = extractIntentDimensions(prompt);
  const changesMade: string[] = [];
  let shaped = prompt;

  // 1. Strip CoT for reasoning-native models
  if (profile.stripCoT) {
    const { result, stripped } = stripChainOfThought(shaped);
    if (stripped) {
      shaped = result;
      changesMade.push('Removed chain-of-thought scaffolding (reasoning model handles this internally)');
    }
  }

  // 2. Flatten for open-weight / minimal models
  if (profile.flatten) {
    const flattened = flattenPrompt(shaped);
    if (flattened !== shaped) {
      shaped = flattened;
      changesMade.push('Flattened structure (removed deep nesting and XML tags)');
    }
  }

  // 3. Apply XML structure for Claude
  if (profile.useXmlTags) {
    shaped = applyXmlStructure(shaped, dims);
    changesMade.push('Added XML structural tags (<task>, <format>, <constraints>)');
  }

  // 4. Apply CO-STAR for Gemini
  if (profile.useCoStar) {
    shaped = applyCoStar(shaped, dims);
    changesMade.push('Applied CO-STAR framing (Objective, Response, Constraints)');
  }

  // 5. Add format lock if missing
  if (profile.addFormatLock && !dims.hasOutputFormat && !profile.useXmlTags && !profile.useCoStar) {
    shaped = addFormatLock(shaped, dims);
    changesMade.push('Added explicit output format instruction');
  }

  // 6. Add role assignment for complex tasks
  if (profile.addRoleAssignment && !dims.hasRole) {
    shaped = addRoleAssignment(shaped, dims);
    changesMade.push('Added domain-appropriate role assignment');
  }

  // 7. Note missing critical dimensions
  if (dims.missingCritical.length > 0) {
    changesMade.push(`Note: prompt is missing ${dims.missingCritical.join(', ')} — consider adding for better results`);
  }

  if (changesMade.length === 0) {
    changesMade.push('Prompt already well-structured for this model — no changes needed');
  }

  return {
    originalPrompt: prompt,
    shapedPrompt: shaped,
    modelId,
    provider,
    profileLabel: profile.label,
    changesMade,
  };
}

/**
 * Get the shaping profile for a model without applying it.
 * Used by the UI to show what will happen before the user commits.
 */
export function getShapingProfile(modelId: string, provider: string): ShapingProfile {
  return detectProfile(modelId, provider);
}

/**
 * Shape a prompt for multiple models at once.
 */
export function shapePromptForModels(
  prompt: string,
  models: Array<{ modelId: string; provider: string }>
): ShapingResult[] {
  return models.map(m => shapePromptForModel(prompt, m.modelId, m.provider));
}
