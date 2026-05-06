/**
 * Prompt Optimization System
 * Reduces token costs by 20-40% through intelligent compression
 */

import { invokeLLM } from './_core/llm';

export interface OptimizationResult {
  originalPrompt: string;
  optimizedPrompt: string;
  originalTokens: number;
  optimizedTokens: number;
  tokensSaved: number;
  savingsPercentage: number;
  strategies: string[];
}

// Strategy 1: Prompt Compression - Remove filler words
const FILLER_WORDS = [
  'please',
  'could you',
  'can you',
  'would you',
  'I would like',
  'I want you to',
  'I need you to',
  'I would appreciate it if you could',
  'I was wondering if you could',
  'would you be able to',
  'would it be possible to',
  'do you think you could',
  'would you mind',
  'could you please',
  'can you please',
  'kindly',
  'if possible',
  'if you could',
  'if you don\'t mind',
  'I\'d like you to',
  'I\'m looking for',
  'I was hoping you could',
  'it would be great if',
  'it would be helpful if',
  'I\'d appreciate it if',
];

const REDUNDANT_PHRASES = [
  { pattern: /very (good|bad|important|interesting|useful|helpful|large|small|different)/gi, replacement: '$1' },
  { pattern: /really (good|bad|important|interesting|useful|helpful|need|want)/gi, replacement: '$1' },
  { pattern: /quite (good|bad|important|interesting|useful|helpful|a few|a lot)/gi, replacement: '$1' },
  { pattern: /extremely (good|bad|important|interesting|useful|helpful)/gi, replacement: '$1' },
  { pattern: /in order to/gi, replacement: 'to' },
  { pattern: /due to the fact that/gi, replacement: 'because' },
  { pattern: /at this point in time/gi, replacement: 'now' },
  { pattern: /for the purpose of/gi, replacement: 'to' },
  { pattern: /in the event that/gi, replacement: 'if' },
  { pattern: /with regard to/gi, replacement: 'about' },
  { pattern: /with respect to/gi, replacement: 'about' },
  { pattern: /in terms of/gi, replacement: 'for' },
  { pattern: /a large number of/gi, replacement: 'many' },
  { pattern: /a small number of/gi, replacement: 'few' },
  { pattern: /the fact that/gi, replacement: 'that' },
  { pattern: /on a daily basis/gi, replacement: 'daily' },
  { pattern: /at the end of the day/gi, replacement: 'ultimately' },
  { pattern: /in the near future/gi, replacement: 'soon' },
  { pattern: /as a matter of fact/gi, replacement: 'in fact' },
  { pattern: /on the other hand/gi, replacement: 'alternatively' },
  { pattern: /take into consideration/gi, replacement: 'consider' },
  { pattern: /make a decision/gi, replacement: 'decide' },
  { pattern: /come to a conclusion/gi, replacement: 'conclude' },
  { pattern: /give an explanation/gi, replacement: 'explain' },
  { pattern: /provide a description/gi, replacement: 'describe' },
  { pattern: /make an improvement/gi, replacement: 'improve' },
  { pattern: /conduct an analysis/gi, replacement: 'analyze' },
  { pattern: /perform a comparison/gi, replacement: 'compare' },
];

// Strategy 5: Template Matching - Common patterns
const PROMPT_TEMPLATES = [
  {
    pattern: /^(explain|describe|tell me about|what is|what are|give me an? (?:overview|explanation) of)\s+(.+)/i,
    template: 'Explain: $2',
  },
  {
    pattern: /^(compare|what's the difference between|what are the differences between|how does .+ differ from)\s+(.+)\s+(and|vs|versus|compared to|or)\s+(.+)/i,
    template: 'Compare $2 vs $4',
  },
  {
    pattern: /^(write|create|generate|draft|compose)\s+(?:me\s+)?(a|an)\s+(.+)\s+(?:about|on|regarding|for)\s+(.+)/i,
    template: 'Write $3: $4',
  },
  {
    pattern: /^(summarize|give me a summary of|provide a summary of|sum up)\s+(.+)/i,
    template: 'Summarize: $2',
  },
  {
    pattern: /^(list|give me a list of|enumerate|what are some|provide a list of)\s+(.+)/i,
    template: 'List: $2',
  },
  {
    pattern: /^(how (?:do I|can I|to|should I))\s+(.+)/i,
    template: 'How to $2',
  },
  {
    pattern: /^(?:what are the |what are some |give me )((?:pros and cons|advantages and disadvantages|benefits and drawbacks))\s+(?:of\s+)?(.+)/i,
    template: 'Pros/cons: $2',
  },
  {
    pattern: /^(?:help me |assist me in |I need help )(understand(?:ing)?|learn(?:ing)?|figur(?:e|ing) out)\s+(.+)/i,
    template: 'Explain: $2',
  },
  {
    pattern: /^(?:give me |provide |suggest |recommend )((?:some |a few |several )?(?:tips|suggestions|recommendations|ideas|examples))\s+(?:for|on|about|regarding)\s+(.+)/i,
    template: '$1 for $2',
  },
];

/**
 * Estimate token count (rough approximation: 1 token ≈ 4 characters)
 */
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Strategy 1: Remove filler words and redundant phrases
 */
function compressPrompt(prompt: string): string {
  let compressed = prompt;

  // Remove filler words
  FILLER_WORDS.forEach((filler) => {
    const regex = new RegExp(`\\b${filler}\\b`, 'gi');
    compressed = compressed.replace(regex, '').trim();
  });

  // Remove redundant phrases
  REDUNDANT_PHRASES.forEach(({ pattern, replacement }) => {
    compressed = compressed.replace(pattern, replacement);
  });

  // Clean up extra spaces
  compressed = compressed.replace(/\s+/g, ' ').trim();

  return compressed;
}

/**
 * Strategy 5: Match and apply templates
 */
function applyTemplates(prompt: string): string {
  for (const { pattern, template } of PROMPT_TEMPLATES) {
    const match = prompt.match(pattern);
    if (match) {
      return template.replace(/\$(\d+)/g, (_, num) => match[parseInt(num)] || '');
    }
  }
  return prompt;
}

/**
 * Strategy 3: Model-specific optimization
 */
export function optimizeForModel(prompt: string, modelProvider: string): string {
  let optimized = prompt;

  if (modelProvider === 'anthropic') {
    // Claude prefers concise, direct prompts
    optimized = optimized
      .replace(/^(hi|hello|hey)[,.]?\s*/i, '')
      .replace(/\s*(thanks?|thank you)[!.]?\s*$/gi, '')
      .replace(/\bthanks?\b/gi, '')
      .replace(/\bthank you\b/gi, '');
  } else if (modelProvider === 'openai') {
    // GPT handles natural language well, minimal changes needed
    // Just remove excessive politeness
    optimized = optimized.replace(/\bplease\b/gi, '');
  }

  return optimized.trim();
}

/**
 * Strategy 4: AI-Powered Prompt Rewriter using GPT-5 mini
 * Uses a cheap model to intelligently compress prompts
 */
export async function aiRewritePrompt(prompt: string): Promise<string> {
  try {
    const response = await invokeLLM({
      messages: [
        {
          role: 'system',
          content:
            'You are a prompt compression expert. Rewrite user prompts to be 30-50% shorter while preserving all key information and intent. Remove filler words, redundancy, and verbosity. Output ONLY the compressed prompt, no explanations.',
        },
        {
          role: 'user',
          content: `Compress this prompt:

${prompt}`,
        },
      ],
    });

    const content = response.choices[0].message.content;
    if (typeof content === 'string') {
      return content.trim();
    }
    return prompt;
  } catch (error) {
    console.error('AI rewrite failed:', error);
    return prompt; // Fallback to original
  }
}

/**
 * Strategy 6: Structural cleanup — tighten punctuation, remove leading
 * discourse markers, collapse multi-sentence questions into directives.
 */
function structuralCleanup(prompt: string): string {
  let cleaned = prompt;

  // Remove trailing pleasantries
  cleaned = cleaned.replace(/[.!]?\s*(thanks?|thank you|cheers|regards|appreciate it)[.!]?\s*$/gi, '').trim();

  // Remove leading discourse markers
  cleaned = cleaned.replace(/^(so,?\s*|well,?\s*|okay,?\s*|hey,?\s*|hi,?\s*|hello,?\s*)/i, '').trim();

  // "I have a question about X" → "X"  (only if followed by more content)
  cleaned = cleaned.replace(/^I have a question (?:about|regarding|on)\s+/i, '').trim();

  // "I'm trying to" / "I'm working on" → keep the verb target
  cleaned = cleaned.replace(/^I'?m (?:trying|looking|wanting|hoping) to\s+/i, '').trim();

  // Collapse "Can you help me with X?" → "X"
  cleaned = cleaned.replace(/^(?:can|could|will|would) you (?:help me (?:with|to|understand|figure out)?)\s*/i, '').trim();

  // Ensure first letter is capitalized after removals
  if (cleaned.length > 0) {
    cleaned = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }

  return cleaned;
}

/**
 * Main optimization function - applies all strategies
 */
export function optimizePrompt(
  prompt: string,
  modelProvider?: string
): OptimizationResult {
  const strategies: string[] = [];
  let optimized = prompt;

  // Strategy 1: Compression (filler words + redundant phrases)
  const compressed = compressPrompt(optimized);
  if (compressed !== optimized) {
    optimized = compressed;
    strategies.push('Filler word removal');
  }

  // Strategy 5: Template matching
  const templated = applyTemplates(optimized);
  if (templated !== optimized) {
    optimized = templated;
    strategies.push('Template matching');
  }

  // Strategy 6: Structural cleanup (discourse markers, pleasantries, verbose openings)
  const cleaned = structuralCleanup(optimized);
  if (cleaned !== optimized) {
    optimized = cleaned;
    strategies.push('Structural cleanup');
  }

  // Strategy 3: Model-specific optimization
  if (modelProvider) {
    const modelOptimized = optimizeForModel(optimized, modelProvider);
    if (modelOptimized !== optimized) {
      optimized = modelOptimized;
      strategies.push('Model-specific tuning');
    }
  }

  const originalTokens = estimateTokens(prompt);
  const optimizedTokens = estimateTokens(optimized);
  const tokensSaved = originalTokens - optimizedTokens;
  const savingsPercentage = originalTokens > 0
    ? Math.round((tokensSaved / originalTokens) * 100)
    : 0;

  return {
    originalPrompt: prompt,
    optimizedPrompt: optimized,
    originalTokens,
    optimizedTokens,
    tokensSaved,
    savingsPercentage,
    strategies,
  };
}
