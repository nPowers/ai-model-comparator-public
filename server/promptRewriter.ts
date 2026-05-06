/**
 * AI-Powered Prompt Rewriter
 * Uses the best-performing model to suggest improved versions of user prompts
 */

import { invokeLLM } from './_core/llm';
import { analyzePrompt, PromptScore } from './promptAnalyzer';

export interface RewriteOption {
  type: 'specific' | 'concise' | 'structured' | 'professional';
  prompt: string;
  improvements: string[];
  score: PromptScore;
}

export interface RewriteResult {
  original: {
    prompt: string;
    score: PromptScore;
  };
  options: RewriteOption[];
}

/**
 * Generate multiple rewrite options for a prompt
 */
export async function rewritePrompt(originalPrompt: string): Promise<RewriteResult> {
  const originalScore = analyzePrompt(originalPrompt);

  // Generate different rewrite strategies
  const rewriteStrategies = [
    {
      type: 'specific' as const,
      systemPrompt: `You are an expert at improving AI prompts. Rewrite the user's prompt to be MORE SPECIFIC by:
- Adding concrete details, numbers, and constraints
- Specifying desired format and output structure
- Including examples where helpful
- Defining success criteria

Return ONLY the improved prompt, no explanations.`,
    },
    {
      type: 'concise' as const,
      systemPrompt: `You are an expert at improving AI prompts. Rewrite the user's prompt to be MORE CONCISE by:
- Removing unnecessary words and redundancy
- Using clear, direct language
- Keeping only essential information
- Maintaining all key requirements

Return ONLY the improved prompt, no explanations.`,
    },
    {
      type: 'structured' as const,
      systemPrompt: `You are an expert at improving AI prompts. Rewrite the user's prompt to be BETTER STRUCTURED by:
- Organizing information logically
- Using bullet points or numbered lists where appropriate
- Separating context, requirements, and constraints
- Adding clear section headers if needed

Return ONLY the improved prompt, no explanations.`,
    },
    {
      type: 'professional' as const,
      systemPrompt: `You are an expert at improving AI prompts. Rewrite the user's prompt to be MORE PROFESSIONAL by:
- Using precise, technical language
- Adding relevant context and background
- Specifying audience and purpose
- Including quality criteria and expectations

Return ONLY the improved prompt, no explanations.`,
    },
  ];

  // Generate all rewrites in parallel
  const rewritePromises = rewriteStrategies.map(async (strategy) => {
    try {
      const response = await invokeLLM({
        messages: [
          { role: 'system', content: strategy.systemPrompt },
          { role: 'user', content: originalPrompt },
        ],
      });

      const content = response.choices[0]?.message?.content;
      const rewrittenPrompt = typeof content === 'string' ? content.trim() : originalPrompt;
      const newScore = analyzePrompt(rewrittenPrompt);

      // Identify improvements
      const improvements: string[] = [];
      
      if (newScore.dimensions.clarity > originalScore.dimensions.clarity) {
        improvements.push(`Clarity improved by ${Math.round(newScore.dimensions.clarity - originalScore.dimensions.clarity)} points`);
      }
      if (newScore.dimensions.specificity > originalScore.dimensions.specificity) {
        improvements.push(`Specificity improved by ${Math.round(newScore.dimensions.specificity - originalScore.dimensions.specificity)} points`);
      }
      if (newScore.dimensions.structure > originalScore.dimensions.structure) {
        improvements.push(`Structure improved by ${Math.round(newScore.dimensions.structure - originalScore.dimensions.structure)} points`);
      }
      if (newScore.overall > originalScore.overall) {
        improvements.push(`Overall score increased from ${originalScore.overall} to ${newScore.overall}`);
      }

      return {
        type: strategy.type,
        prompt: rewrittenPrompt,
        improvements,
        score: newScore,
      };
    } catch (error) {
      console.error(`Failed to generate ${strategy.type} rewrite:`, error);
      return null;
    }
  });

  const options = (await Promise.all(rewritePromises)).filter((opt): opt is RewriteOption => opt !== null);

  // Sort by overall score improvement
  options.sort((a, b) => b.score.overall - a.score.overall);

  return {
    original: {
      prompt: originalPrompt,
      score: originalScore,
    },
    options: options.slice(0, 3), // Return top 3 options
  };
}

/**
 * Get quick improvement suggestions without full rewrite
 */
export function getQuickSuggestions(prompt: string, score: PromptScore): string[] {
  const suggestions: string[] = [];

  if (score.dimensions.clarity < 70) {
    suggestions.push('💡 Start with a clear action verb like "Write", "Create", or "Analyze"');
  }

  if (score.dimensions.specificity < 70) {
    suggestions.push('💡 Add specific numbers, formats, or constraints to your request');
  }

  if (score.dimensions.context < 70) {
    suggestions.push('💡 Provide background information or explain the purpose');
  }

  if (score.dimensions.structure < 70) {
    suggestions.push('💡 Break your prompt into clear sections or bullet points');
  }

  if (score.dimensions.actionability < 70) {
    suggestions.push('💡 Define what success looks like for this task');
  }

  // Intent-specific suggestions
  switch (score.detectedIntent) {
    case 'code':
      suggestions.push('💡 Specify programming language, framework, and any libraries to use');
      break;
    case 'writing':
      suggestions.push('💡 Mention target audience, tone, and desired word count');
      break;
    case 'analysis':
      suggestions.push('💡 List specific aspects to analyze and comparison criteria');
      break;
  }

  return suggestions.slice(0, 4); // Return top 4 quick suggestions
}

/**
 * Get template recommendations based on intent
 */
export function getTemplateRecommendations(intent: string): Array<{ name: string; template: string }> {
  const templates: Record<string, Array<{ name: string; template: string }>> = {
    code: [
      {
        name: 'Code Implementation',
        template: 'Write a [LANGUAGE] [FUNCTION/CLASS] that [DOES WHAT]. Requirements:\n- [REQUIREMENT 1]\n- [REQUIREMENT 2]\n- Include error handling and comments\n- Provide usage examples',
      },
      {
        name: 'Code Review',
        template: 'Review this [LANGUAGE] code for:\n- Code quality and best practices\n- Performance issues\n- Security vulnerabilities\n- Suggestions for improvement\n\n[PASTE CODE HERE]',
      },
      {
        name: 'Debug Help',
        template: 'I\'m getting [ERROR MESSAGE] when [WHAT YOU\'RE TRYING TO DO].\n\nContext:\n- Language/Framework: [DETAILS]\n- Expected behavior: [DESCRIPTION]\n- Actual behavior: [DESCRIPTION]\n\n[RELEVANT CODE]',
      },
    ],
    writing: [
      {
        name: 'Content Writing',
        template: 'Write a [LENGTH] [TYPE] about [TOPIC] for [AUDIENCE].\n\nTone: [PROFESSIONAL/CASUAL/TECHNICAL]\nKey points to cover:\n- [POINT 1]\n- [POINT 2]\n- [POINT 3]',
      },
      {
        name: 'Editing & Improvement',
        template: 'Improve this [TYPE] by:\n- Enhancing clarity and flow\n- Fixing grammar and style\n- Making it more [ENGAGING/CONCISE/PROFESSIONAL]\n\n[PASTE TEXT HERE]',
      },
    ],
    analysis: [
      {
        name: 'Comparative Analysis',
        template: 'Compare [OPTION A] vs [OPTION B] for [USE CASE].\n\nAnalyze:\n- Pros and cons of each\n- Performance/cost/complexity\n- Best use cases\n- Recommendation with reasoning',
      },
      {
        name: 'Data Analysis',
        template: 'Analyze this [DATA TYPE] and provide:\n- Key insights and patterns\n- Statistical summary\n- Visualizations to create\n- Actionable recommendations\n\n[PASTE DATA OR DESCRIPTION]',
      },
    ],
    explanation: [
      {
        name: 'Concept Explanation',
        template: 'Explain [CONCEPT] to someone with [BACKGROUND LEVEL].\n\nInclude:\n- Simple definition\n- How it works\n- Real-world examples\n- Common misconceptions',
      },
    ],
    general: [
      {
        name: 'General Task',
        template: '[ACTION VERB] a [DELIVERABLE] that [PURPOSE].\n\nRequirements:\n- [REQUIREMENT 1]\n- [REQUIREMENT 2]\n\nFormat: [DESIRED FORMAT]\nAudience: [TARGET AUDIENCE]',
      },
    ],
  };

  return templates[intent] || templates.general;
}
