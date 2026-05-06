/**
 * Analysis Engine
 * Quality scoring, consensus detection, and summary generation
 */

import { ModelResponse } from './aiModels';
import { invokeLLM } from './_core/llm';

export interface QualityMetrics {
  completeness: number; // 0-100
  clarity: number; // 0-100
  relevance: number; // 0-100
  overall: number; // 0-100
}

export interface ConsensusResult {
  agreements: string[];
  disagreements: string[];
  summary: string;
}

export interface RankingResult {
  modelId: string;
  rank: number;
  score: number;
  reasoning: string;
}

export interface EstimateResult {
  value: string;
  confidence: number;
  range?: string;
  reasoning: string;
}

/**
 * Calculate quality score for a response
 */
export function calculateQualityScore(response: string, prompt: string): QualityMetrics {
  const wordCount = response.split(/\s+/).length;
  const sentenceCount = response.split(/[.!?]+/).length;
  
  // Completeness: based on length and structure
  let completeness = 0;
  if (wordCount > 200) completeness = 100;
  else if (wordCount > 100) completeness = 80;
  else if (wordCount > 50) completeness = 60;
  else if (wordCount > 20) completeness = 40;
  else completeness = 20;
  
  // Clarity: based on sentence structure
  const avgWordsPerSentence = wordCount / Math.max(sentenceCount, 1);
  let clarity = 0;
  if (avgWordsPerSentence >= 10 && avgWordsPerSentence <= 25) clarity = 100;
  else if (avgWordsPerSentence >= 8 && avgWordsPerSentence <= 30) clarity = 80;
  else if (avgWordsPerSentence >= 5 && avgWordsPerSentence <= 35) clarity = 60;
  else clarity = 40;
  
  // Relevance: check if response addresses the prompt
  const promptKeywords = prompt.toLowerCase().split(/\s+/).filter(w => w.length > 3);
  const responseText = response.toLowerCase();
  const matchedKeywords = promptKeywords.filter(kw => responseText.includes(kw));
  const relevance = Math.min(100, (matchedKeywords.length / Math.max(promptKeywords.length, 1)) * 150);
  
  // Overall score
  const overall = Math.round((completeness * 0.3 + clarity * 0.2 + relevance * 0.5));
  
  return {
    completeness: Math.round(completeness),
    clarity: Math.round(clarity),
    relevance: Math.round(relevance),
    overall,
  };
}

/**
 * Detect consensus and disagreements between responses
 */
export async function detectConsensus(
  responses: ModelResponse[],
  prompt: string
): Promise<ConsensusResult> {
  const validResponses = responses.filter(r => r.response && !r.error);
  
  if (validResponses.length === 0) {
    return {
      agreements: [],
      disagreements: [],
      summary: 'No valid responses to analyze.',
    };
  }
  
  if (validResponses.length === 1) {
    return {
      agreements: [],
      disagreements: [],
      summary: validResponses[0].response,
    };
  }
  
  // Use LLM to analyze consensus
  const analysisPrompt = `Analyze the following AI model responses to the prompt: "${prompt}"

Responses:
${validResponses.map((r) => `\n[${r.modelId} (${r.provider})]:\n${r.response}`).join('\n\n')}

Identify:
1. Key points where models AGREE (common themes, facts, or conclusions)
2. Key points where models DISAGREE (conflicting information or perspectives)
3. A comprehensive summary combining all perspectives

IMPORTANT: When referring to a specific model in agreements or disagreements, ALWAYS use its actual model name (e.g., "GPT-4o", "Claude 3.5 Sonnet", "Gemini 1.5 Pro"). NEVER use generic numbers like "Model 3" or "Model 5".

Format your response as JSON:
{
  "agreements": ["agreement 1", "agreement 2", ...],
  "disagreements": ["disagreement 1", "disagreement 2", ...],
  "summary": "comprehensive summary text"
}`;

  try {
    const result = await invokeLLM({
      messages: [
        { role: 'system', content: 'You are an expert at analyzing and comparing AI responses. Always respond with valid JSON.' },
        { role: 'user', content: analysisPrompt }
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'consensus_analysis',
          strict: true,
          schema: {
            type: 'object',
            properties: {
              agreements: {
                type: 'array',
                items: { type: 'string' },
                description: 'Points where models agree'
              },
              disagreements: {
                type: 'array',
                items: { type: 'string' },
                description: 'Points where models disagree'
              },
              summary: {
                type: 'string',
                description: 'Comprehensive summary'
              }
            },
            required: ['agreements', 'disagreements', 'summary'],
            additionalProperties: false
          }
        }
      }
    });
    
    const content = result.choices[0]?.message?.content;
    if (content && typeof content === 'string') {
      const parsed = JSON.parse(content);
      return {
        agreements: parsed.agreements || [],
        disagreements: parsed.disagreements || [],
        summary: parsed.summary || '',
      };
    }
  } catch (error) {
    console.error('Consensus detection error:', error);
  }
  
  // Fallback: simple concatenation
  return {
    agreements: [],
    disagreements: [],
    summary: validResponses.map(r => r.response).join('\n\n---\n\n'),
  };
}

/**
 * Rank responses based on quality and relevance
 */
export async function rankResponses(
  responses: ModelResponse[],
  prompt: string
): Promise<RankingResult[]> {
  const validResponses = responses.filter(r => r.response && !r.error);
  
  if (validResponses.length === 0) {
    return [];
  }
  
  // Use LLM to rank responses
  const rankingPrompt = `Rank the following AI model responses to the prompt: "${prompt}"

Responses:
${validResponses.map((r) => `\n[${r.modelId} (${r.provider})]:\n${r.response}`).join('\n\n')}

Rank them from best to worst based on:
- Accuracy and correctness
- Completeness and depth
- Clarity and organization
- Relevance to the prompt

Format your response as JSON with rankings (1 = best):
{
  "rankings": [
    {"modelIndex": 1, "rank": 1, "score": 95, "reasoning": "why this is best"},
    {"modelIndex": 2, "rank": 2, "score": 85, "reasoning": "why this is second"},
    ...
  ]
}`;

  try {
    const result = await invokeLLM({
      messages: [
        { role: 'system', content: 'You are an expert at evaluating AI responses. Always respond with valid JSON.' },
        { role: 'user', content: rankingPrompt }
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'ranking_analysis',
          strict: true,
          schema: {
            type: 'object',
            properties: {
              rankings: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    modelIndex: { type: 'integer' },
                    rank: { type: 'integer' },
                    score: { type: 'integer' },
                    reasoning: { type: 'string' }
                  },
                  required: ['modelIndex', 'rank', 'score', 'reasoning'],
                  additionalProperties: false
                }
              }
            },
            required: ['rankings'],
            additionalProperties: false
          }
        }
      }
    });
    
    const content = result.choices[0]?.message?.content;
    if (content && typeof content === 'string') {
      const parsed = JSON.parse(content);
      return parsed.rankings.map((r: any) => ({
        modelId: validResponses[r.modelIndex - 1]?.modelId || '',
        rank: r.rank,
        score: r.score,
        reasoning: r.reasoning,
      }));
    }
  } catch (error) {
    console.error('Ranking error:', error);
  }
  
  // Fallback: rank by quality score
  const scored = validResponses.map(r => ({
    modelId: r.modelId,
    score: calculateQualityScore(r.response, prompt).overall,
  }));
  
  scored.sort((a, b) => b.score - a.score);
  
  return scored.map((s, i) => ({
    modelId: s.modelId,
    rank: i + 1,
    score: s.score,
    reasoning: 'Ranked by automated quality metrics',
  }));
}

/**
 * Generate estimate with consensus
 */
export async function generateEstimate(
  responses: ModelResponse[],
  prompt: string
): Promise<EstimateResult> {
  const validResponses = responses.filter(r => r.response && !r.error);
  
  if (validResponses.length === 0) {
    return {
      value: 'Unable to generate estimate',
      confidence: 0,
      reasoning: 'No valid responses available',
    };
  }
  
  // Use LLM to generate consensus estimate
  const estimatePrompt = `Analyze the following AI model estimates for the prompt: "${prompt}"

Responses:
${validResponses.map((r) => `\n[${r.modelId} (${r.provider})]:\n${r.response}`).join('\n\n')}

Generate a consensus estimate by:
1. Extracting numerical or categorical estimates from each response
2. Calculating a consensus value
3. Determining confidence level (0-100)
4. Providing a range if applicable

Format your response as JSON:
{
  "value": "consensus estimate",
  "confidence": 85,
  "range": "min - max" (optional),
  "reasoning": "explanation of how consensus was reached"
}`;

  try {
    const result = await invokeLLM({
      messages: [
        { role: 'system', content: 'You are an expert at synthesizing estimates from multiple sources. Always respond with valid JSON.' },
        { role: 'user', content: estimatePrompt }
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'estimate_analysis',
          strict: true,
          schema: {
            type: 'object',
            properties: {
              value: { type: 'string' },
              confidence: { type: 'integer' },
              range: { type: 'string' },
              reasoning: { type: 'string' }
            },
            required: ['value', 'confidence', 'reasoning'],
            additionalProperties: false
          }
        }
      }
    });
    
    const content = result.choices[0]?.message?.content;
    if (content && typeof content === 'string') {
      const parsed = JSON.parse(content);
      return {
        value: parsed.value,
        confidence: parsed.confidence,
        range: parsed.range,
        reasoning: parsed.reasoning,
      };
    }
  } catch (error) {
    console.error('Estimate generation error:', error);
  }
  
  // Fallback
  return {
    value: 'See individual responses',
    confidence: 50,
    reasoning: 'Unable to generate automated consensus',
  };
}
