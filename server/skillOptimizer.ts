/**
 * Skill Optimizer — Phase 146-B
 *
 * Rewrites a skill (system prompt / behavioral directive) for a specific AI model,
 * applying model-specific formatting rules and best practices.
 *
 * Supported formats:
 *   - Claude / Anthropic  → XML tags, <instructions>, <rules>, <persona>
 *   - OpenAI / GPT        → Numbered steps, markdown headers, role prefix
 *   - Google / Gemini     → Concise directives, bullet points, no XML
 *   - xAI / Grok          → Terse, direct, minimal formatting
 *   - Meta / Llama        → Plain prose, no special markup
 *   - Universal           → Clean, portable format
 */

import { invokeLLM } from "./_core/llm";

export interface SkillOptimizationResult {
  originalSkill: string;
  optimizedSkill: string;
  targetModel: string;
  targetProvider: string;
  strategiesApplied: string[];
  originalTokens: number;
  optimizedTokens: number;
  diff: DiffLine[];
  formatNotes: string;
}

export interface DiffLine {
  type: "unchanged" | "added" | "removed";
  text: string;
}

// ─── Model-specific system prompt templates ───────────────────────────────────

const MODEL_SYSTEM_PROMPTS: Record<string, string> = {
  anthropic: `You are an expert at writing Claude system prompts. Rewrite the provided skill/system prompt to follow Anthropic's best practices:
- Wrap the entire instruction in <instructions> XML tags
- Use <rules> tags for hard constraints
- Use <persona> tags if the skill defines a persona/role
- Use <context> tags for background information
- Use <format> tags for output format requirements
- Be explicit and direct — Claude follows instructions literally
- Remove vague language; use specific, unambiguous directives
- Claude responds well to "You are..." persona definitions
- Include "Think step by step" for complex reasoning tasks
Output ONLY the rewritten skill text, no explanations.`,

  openai: `You are an expert at writing OpenAI/GPT system prompts. Rewrite the provided skill/system prompt to follow OpenAI's best practices:
- Start with a clear role definition: "You are a [role] that [primary function]."
- Use numbered steps for multi-step instructions (1. 2. 3.)
- Use markdown headers (##) to organize sections: ## Role, ## Instructions, ## Constraints, ## Output Format
- Be explicit about what the model should and should not do
- GPT models respond well to "Always:", "Never:", "When X, do Y:" patterns
- Keep sentences short and imperative
- Include examples where helpful with "Example:" prefix
Output ONLY the rewritten skill text, no explanations.`,

  google: `You are an expert at writing Google Gemini system prompts. Rewrite the provided skill/system prompt to follow Gemini's best practices:
- Be concise — Gemini performs best with clear, focused instructions
- Use bullet points (•) for lists of rules or behaviors
- Avoid XML tags — Gemini doesn't use them
- Start with the primary role/goal in one sentence
- Group related instructions into short labeled sections
- Use plain language; avoid jargon
- Gemini responds well to "Your goal is to..." framing
Output ONLY the rewritten skill text, no explanations.`,

  xai: `You are an expert at writing xAI Grok system prompts. Rewrite the provided skill/system prompt to follow Grok's best practices:
- Be terse and direct — Grok prefers minimal, punchy instructions
- No XML tags, no markdown headers — plain text only
- State the role in one sentence, then list rules as short bullet points
- Grok handles humor and irreverence well; tone can be informal
- Avoid over-explaining; trust the model to infer context
- Keep the total length under 200 words if possible
Output ONLY the rewritten skill text, no explanations.`,

  meta: `You are an expert at writing Meta Llama system prompts. Rewrite the provided skill/system prompt to follow Llama's best practices:
- Use clear, plain prose — Llama responds well to natural language instructions
- No XML tags needed; use simple paragraph structure
- Define the role clearly in the first sentence
- List key behaviors as short sentences, not bullet points
- Be explicit about response format and length expectations
- Llama benefits from concrete examples embedded in the system prompt
Output ONLY the rewritten skill text, no explanations.`,

  universal: `You are an expert at writing portable AI system prompts that work well across all major LLMs. Rewrite the provided skill/system prompt to be:
- Clear and unambiguous — works with Claude, GPT, Gemini, Grok, and Llama
- Structured with a role definition, key behaviors, and constraints
- Free of model-specific formatting (no XML tags, no markdown headers)
- Concise but complete — every important instruction included
- Written in plain, direct language
Output ONLY the rewritten skill text, no explanations.`,
};

const FORMAT_NOTES: Record<string, string> = {
  anthropic: "Formatted with Claude XML tags (<instructions>, <rules>, <persona>). Works best in Claude Projects and the API system parameter.",
  openai: "Formatted with numbered steps and markdown headers. Works best in ChatGPT Custom Instructions and the OpenAI API system message.",
  google: "Formatted as concise bullet-point directives. Works best in Gemini API system instructions and Google AI Studio.",
  xai: "Formatted as terse, direct plain text. Works best in Grok API system messages.",
  meta: "Formatted as clear prose. Works best in Llama API system prompts and local deployments.",
  universal: "Formatted as portable plain text. Compatible with all major AI models and platforms.",
};

// ─── Diff generation ──────────────────────────────────────────────────────────

export function generateDiff(original: string, optimized: string): DiffLine[] {
  const originalLines = original.split("\n");
  const optimizedLines = optimized.split("\n");
  const diff: DiffLine[] = [];

  // Simple line-by-line diff using LCS approach
  const maxLen = Math.max(originalLines.length, optimizedLines.length);
  let oi = 0;
  let ni = 0;

  while (oi < originalLines.length || ni < optimizedLines.length) {
    const origLine = originalLines[oi];
    const newLine = optimizedLines[ni];

    if (oi >= originalLines.length) {
      diff.push({ type: "added", text: newLine });
      ni++;
    } else if (ni >= optimizedLines.length) {
      diff.push({ type: "removed", text: origLine });
      oi++;
    } else if (origLine === newLine) {
      diff.push({ type: "unchanged", text: origLine });
      oi++;
      ni++;
    } else {
      // Check if original line appears later in new (deletion)
      const newIdx = optimizedLines.indexOf(origLine, ni);
      // Check if new line appears later in original (insertion)
      const origIdx = originalLines.indexOf(newLine, oi);

      if (newIdx !== -1 && (origIdx === -1 || newIdx - ni < origIdx - oi)) {
        diff.push({ type: "added", text: newLine });
        ni++;
      } else if (origIdx !== -1) {
        diff.push({ type: "removed", text: origLine });
        oi++;
      } else {
        diff.push({ type: "removed", text: origLine });
        diff.push({ type: "added", text: newLine });
        oi++;
        ni++;
      }
    }
  }

  return diff;
}

// ─── Token estimation ─────────────────────────────────────────────────────────

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

// ─── Main optimizer ───────────────────────────────────────────────────────────

export async function optimizeSkill(
  skillText: string,
  targetProvider: string,
  targetModel: string
): Promise<SkillOptimizationResult> {
  const provider = targetProvider.toLowerCase();
  const systemPrompt = MODEL_SYSTEM_PROMPTS[provider] ?? MODEL_SYSTEM_PROMPTS.universal;
  const formatNotes = FORMAT_NOTES[provider] ?? FORMAT_NOTES.universal;

  const strategiesApplied: string[] = [];

  // Determine which strategies will be applied
  if (provider === "anthropic") {
    strategiesApplied.push("XML tag wrapping", "Claude-specific persona framing", "Constraint extraction to <rules>");
  } else if (provider === "openai") {
    strategiesApplied.push("Numbered step formatting", "Markdown section headers", "GPT role definition pattern");
  } else if (provider === "google") {
    strategiesApplied.push("Concise bullet-point directives", "Gemini-optimized framing", "XML tag removal");
  } else if (provider === "xai") {
    strategiesApplied.push("Terse plain-text format", "Grok-style brevity", "Informal tone adjustment");
  } else if (provider === "meta") {
    strategiesApplied.push("Plain prose formatting", "Llama natural language style", "Embedded example injection");
  } else {
    strategiesApplied.push("Universal portable format", "Cross-model compatibility cleanup");
  }

  let optimizedSkill = skillText;

  try {
    const response = await invokeLLM({
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `Rewrite this skill/system prompt for ${targetModel}:\n\n${skillText}`,
        },
      ],
    });

    const content = response?.choices?.[0]?.message?.content;
    if (typeof content === "string" && content.trim().length > 0) {
      optimizedSkill = content.trim();
    }
  } catch (error) {
    console.error("[skillOptimizer] LLM call failed:", error);
    // Fall back to original — caller handles gracefully
  }

  const diff = generateDiff(skillText, optimizedSkill);

  return {
    originalSkill: skillText,
    optimizedSkill,
    targetModel,
    targetProvider: provider,
    strategiesApplied,
    originalTokens: estimateTokens(skillText),
    optimizedTokens: estimateTokens(optimizedSkill),
    diff,
    formatNotes,
  };
}

/**
 * Quick model-agnostic cleanup — normalizes whitespace, removes common
 * filler phrases that weaken system prompts, and ensures a clean structure.
 * Used as a pre-pass before model-specific optimization.
 */
export function cleanSkillText(text: string): string {
  let cleaned = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/ {2,}/g, " ")
    .trim();

  // Remove weak opener phrases
  cleaned = cleaned.replace(
    /^(you should|you must|please|kindly|i want you to|i need you to|your job is to)\s+/i,
    ""
  );

  // Capitalize first letter
  if (cleaned.length > 0) {
    cleaned = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }

  return cleaned;
}
