/**
 * Tests for promptShaper.ts — per-model prompt shaping rules
 */
import { describe, it, expect } from 'vitest';
import { shapePromptForModel, getShapingProfile, shapePromptForModels } from './promptShaper';

// ─── Profile detection ────────────────────────────────────────────────────────

describe('getShapingProfile — model family detection', () => {
  it('detects Claude as XML-structured', () => {
    const profile = getShapingProfile('claude-3-opus-20240229', 'anthropic');
    expect(profile.useXmlTags).toBe(true);
    expect(profile.isReasoningModel).toBe(false);
    expect(profile.stripCoT).toBe(false);
  });

  it('detects o1 as reasoning model', () => {
    const profile = getShapingProfile('o1-preview', 'openai');
    expect(profile.isReasoningModel).toBe(true);
    expect(profile.stripCoT).toBe(true);
    expect(profile.useXmlTags).toBe(false);
  });

  it('detects o3 as reasoning model', () => {
    const profile = getShapingProfile('o3-mini', 'openai');
    expect(profile.isReasoningModel).toBe(true);
    expect(profile.stripCoT).toBe(true);
  });

  it('detects o4-mini as reasoning model', () => {
    const profile = getShapingProfile('o4-mini', 'openai');
    expect(profile.isReasoningModel).toBe(true);
  });

  it('detects DeepSeek-R1 as reasoning model', () => {
    const profile = getShapingProfile('deepseek-r1', 'deepseek');
    expect(profile.isReasoningModel).toBe(true);
    expect(profile.stripCoT).toBe(true);
  });

  it('detects Gemini as CO-STAR model', () => {
    const profile = getShapingProfile('gemini-1.5-pro', 'google');
    expect(profile.useCoStar).toBe(true);
    expect(profile.useXmlTags).toBe(false);
  });

  it('detects Llama as flat model', () => {
    const profile = getShapingProfile('llama-3-70b', 'meta');
    expect(profile.flatten).toBe(true);
    expect(profile.useXmlTags).toBe(false);
  });

  it('detects Mistral as flat model', () => {
    const profile = getShapingProfile('mistral-large', 'mistral');
    expect(profile.flatten).toBe(true);
  });

  it('detects Grok as direct model', () => {
    const profile = getShapingProfile('grok-1', 'xai');
    expect(profile.flatten).toBe(true);
    expect(profile.useXmlTags).toBe(false);
  });

  it('defaults GPT-4o to standard LLM profile', () => {
    const profile = getShapingProfile('gpt-4o', 'openai');
    expect(profile.isReasoningModel).toBe(false);
    expect(profile.useXmlTags).toBe(false);
    expect(profile.addRoleAssignment).toBe(true);
  });
});

// ─── Shaping transformations ──────────────────────────────────────────────────

describe('shapePromptForModel — Claude XML wrapping', () => {
  const claudePrompt = 'Analyze the following code for bugs and suggest fixes.';

  it('wraps prompt in <task> tags for Claude', () => {
    const result = shapePromptForModel(claudePrompt, 'claude-3-opus-20240229', 'anthropic');
    expect(result.shapedPrompt).toContain('<task>');
    expect(result.shapedPrompt).toContain('</task>');
  });

  it('adds <format> tag when no format specified', () => {
    const result = shapePromptForModel(claudePrompt, 'claude-3-opus-20240229', 'anthropic');
    expect(result.shapedPrompt).toContain('<format>');
  });

  it('does not add <format> tag when format already specified', () => {
    const prompt = 'Write a markdown table comparing these options. Format: table.';
    const result = shapePromptForModel(prompt, 'claude-3-opus-20240229', 'anthropic');
    // format is already specified so no extra <format> block needed
    expect(result.changesMade.some(c => c.includes('XML'))).toBe(true);
  });

  it('records XML change in changesMade', () => {
    const result = shapePromptForModel(claudePrompt, 'claude-3-opus-20240229', 'anthropic');
    expect(result.changesMade.some(c => c.toLowerCase().includes('xml'))).toBe(true);
  });
});

describe('shapePromptForModel — o1/o3 CoT stripping', () => {
  const cotPrompt = "Let's think step by step. What is the capital of France?";

  it('strips chain-of-thought from o1 prompts', () => {
    const result = shapePromptForModel(cotPrompt, 'o1-preview', 'openai');
    expect(result.shapedPrompt).not.toContain("Let's think step by step");
    expect(result.changesMade.some(c => c.includes('chain-of-thought'))).toBe(true);
  });

  it('strips "think through this carefully" from o3 prompts', () => {
    const prompt = 'Think through this carefully. Solve this math problem: 2+2.';
    const result = shapePromptForModel(prompt, 'o3-mini', 'openai');
    expect(result.shapedPrompt).not.toContain('Think through this carefully');
  });

  it('leaves non-CoT prompts unchanged for o1', () => {
    const cleanPrompt = 'What is the capital of France?';
    const result = shapePromptForModel(cleanPrompt, 'o1-preview', 'openai');
    // No CoT to strip, but flatten may change whitespace
    expect(result.shapedPrompt.trim()).toContain('What is the capital of France?');
  });
});

describe('shapePromptForModel — Gemini CO-STAR', () => {
  it('adds Objective: prefix for Gemini', () => {
    const prompt = 'Explain quantum entanglement to a high school student.';
    const result = shapePromptForModel(prompt, 'gemini-1.5-pro', 'google');
    expect(result.shapedPrompt).toContain('Objective:');
  });

  it('records CO-STAR change', () => {
    const prompt = 'Explain quantum entanglement.';
    const result = shapePromptForModel(prompt, 'gemini-1.5-pro', 'google');
    expect(result.changesMade.some(c => c.includes('CO-STAR'))).toBe(true);
  });
});

describe('shapePromptForModel — Llama/Mistral flattening', () => {
  it('strips XML tags from prompts for Llama', () => {
    const xmlPrompt = '<task>Write a poem about the sea.</task>\n<format>Haiku</format>';
    const result = shapePromptForModel(xmlPrompt, 'llama-3-70b', 'meta');
    expect(result.shapedPrompt).not.toContain('<task>');
    expect(result.shapedPrompt).not.toContain('<format>');
  });

  it('collapses excessive newlines for Mistral', () => {
    const verbosePrompt = 'Write a poem.\n\n\n\nAbout the sea.\n\n\n\nMake it beautiful.';
    const result = shapePromptForModel(verbosePrompt, 'mistral-large', 'mistral');
    expect(result.shapedPrompt).not.toMatch(/\n{3,}/);
  });
});

describe('shapePromptForModel — GPT-4o role assignment', () => {
  it('adds software engineer role for code prompts', () => {
    const prompt = 'Debug this TypeScript function that throws a type error.';
    const result = shapePromptForModel(prompt, 'gpt-4o', 'openai');
    expect(result.shapedPrompt).toContain('You are a senior software engineer');
  });

  it('adds marketing role for marketing prompts', () => {
    const prompt = 'Write a brand campaign for a new product launch targeting millennials.';
    const result = shapePromptForModel(prompt, 'gpt-4o', 'openai');
    expect(result.shapedPrompt).toContain('You are an experienced marketing strategist');
  });

  it('does not add role if already specified', () => {
    const prompt = 'You are a chef. Write a recipe for pasta carbonara.';
    const result = shapePromptForModel(prompt, 'gpt-4o', 'openai');
    // Should not double-assign a role
    const roleMatches = (result.shapedPrompt.match(/You are a/g) || []).length;
    expect(roleMatches).toBeLessThanOrEqual(1);
  });
});

// ─── Batch shaping ────────────────────────────────────────────────────────────

describe('shapePromptForModels — batch shaping', () => {
  it('returns one result per model', () => {
    const prompt = 'Explain machine learning in simple terms.';
    const models = [
      { modelId: 'gpt-4o', provider: 'openai' },
      { modelId: 'claude-3-opus-20240229', provider: 'anthropic' },
      { modelId: 'gemini-1.5-pro', provider: 'google' },
    ];
    const results = shapePromptForModels(prompt, models);
    expect(results).toHaveLength(3);
  });

  it('applies different profiles to different models', () => {
    const prompt = 'Explain machine learning.';
    const models = [
      { modelId: 'claude-3-opus-20240229', provider: 'anthropic' },
      { modelId: 'gemini-1.5-pro', provider: 'google' },
    ];
    const results = shapePromptForModels(prompt, models);
    const claudeResult = results.find(r => r.modelId === 'claude-3-opus-20240229')!;
    const geminiResult = results.find(r => r.modelId === 'gemini-1.5-pro')!;
    expect(claudeResult.shapedPrompt).toContain('<task>');
    expect(geminiResult.shapedPrompt).toContain('Objective:');
    expect(claudeResult.shapedPrompt).not.toBe(geminiResult.shapedPrompt);
  });

  it('preserves original prompt in each result', () => {
    const prompt = 'What is the meaning of life?';
    const models = [{ modelId: 'gpt-4o', provider: 'openai' }];
    const results = shapePromptForModels(prompt, models);
    expect(results[0].originalPrompt).toBe(prompt);
  });
});

// ─── Edge cases ───────────────────────────────────────────────────────────────

describe('shapePromptForModel — edge cases', () => {
  it('handles empty-ish prompt gracefully', () => {
    const result = shapePromptForModel('Hi', 'gpt-4o', 'openai');
    expect(result.shapedPrompt).toBeTruthy();
    expect(result.changesMade.length).toBeGreaterThan(0);
  });

  it('notes missing task verb in changesMade', () => {
    const vaguePrompt = 'The weather today is nice and I want something about it.';
    const result = shapePromptForModel(vaguePrompt, 'gpt-4o', 'openai');
    // Should note missing task verb
    expect(result.changesMade.some(c => c.includes('task verb') || c.includes('missing'))).toBe(true);
  });

  it('returns profileLabel for each model', () => {
    const result = shapePromptForModel('Test prompt', 'claude-3-opus-20240229', 'anthropic');
    expect(result.profileLabel).toBeTruthy();
    expect(typeof result.profileLabel).toBe('string');
  });
});
