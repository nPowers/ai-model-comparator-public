/**
 * AI Model Integration Service
 * Handles asynchronous queries to multiple AI providers
 */

import axios from 'axios';

export interface ModelConfig {
  provider: 'openai' | 'anthropic' | 'google' | 'xai';
  modelId: string;
  apiKey: string;
}

export interface ModelResponse {
  modelId: string;
  provider: string;
  response: string;
  durationMs: number;
  tokenCount?: number;
  promptTokens?: number;
  completionTokens?: number;
  error?: string;
}

/**
 * Query OpenAI models
 */
async function queryOpenAI(config: ModelConfig, prompt: string, systemPrompt?: string): Promise<ModelResponse> {
  const startTime = Date.now();
  
  try {
    const messages: Array<{ role: string; content: string }> = [];
    if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
    messages.push({ role: 'user', content: prompt });
    const response = await axios.post(
      'https://api.openai.com/v1/chat/completions',
      {
        model: config.modelId,
        messages,
        // temperature removed - GPT-5 mini only supports default (1)
      },
      {
        headers: {
          'Authorization': `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 60000,
      }
    );

    const durationMs = Date.now() - startTime;
    
    return {
      modelId: config.modelId,
      provider: config.provider,
      response: response.data.choices[0]?.message?.content || '',
      durationMs,
      tokenCount: response.data.usage?.total_tokens,
      promptTokens: response.data.usage?.prompt_tokens,
      completionTokens: response.data.usage?.completion_tokens,
    };
  } catch (error: any) {
    return {
      modelId: config.modelId,
      provider: config.provider,
      response: '',
      durationMs: Date.now() - startTime,
      error: error.response?.data?.error?.message || error.message,
    };
  }
}

/**
 * Query Anthropic Claude models
 */
async function queryAnthropic(config: ModelConfig, prompt: string, systemPrompt?: string): Promise<ModelResponse> {
  const startTime = Date.now();
  
  try {
    const anthropicBody: Record<string, any> = {
      model: config.modelId,
      max_tokens: 4096,
      messages: [{ role: 'user', content: prompt }],
    };
    if (systemPrompt) anthropicBody.system = systemPrompt;
    const response = await axios.post(
      'https://api.anthropic.com/v1/messages',
      anthropicBody,
      {
        headers: {
          'x-api-key': config.apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        timeout: 60000,
      }
    );

    const durationMs = Date.now() - startTime;
    
    return {
      modelId: config.modelId,
      provider: config.provider,
      response: response.data.content[0]?.text || '',
      durationMs,
      tokenCount: (response.data.usage?.input_tokens || 0) + (response.data.usage?.output_tokens || 0),
      promptTokens: response.data.usage?.input_tokens,
      completionTokens: response.data.usage?.output_tokens,
    };
  } catch (error: any) {
    return {
      modelId: config.modelId,
      provider: config.provider,
      response: '',
      durationMs: Date.now() - startTime,
      error: error.response?.data?.error?.message || error.message,
    };
  }
}

/**
 * Query Google Gemini models
 */
async function queryGoogle(config: ModelConfig, prompt: string, systemPrompt?: string): Promise<ModelResponse> {
  const startTime = Date.now();
  
  try {
    const googleBody: Record<string, any> = {
      contents: [{ parts: [{ text: prompt }] }],
    };
    if (systemPrompt) googleBody.systemInstruction = { parts: [{ text: systemPrompt }] };
    const response = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/${config.modelId}:generateContent?key=${config.apiKey}`,
      googleBody,
      {
        headers: {
          'Content-Type': 'application/json',
        },
        timeout: 60000,
      }
    );

    const durationMs = Date.now() - startTime;
    
    return {
      modelId: config.modelId,
      provider: config.provider,
      response: response.data.candidates[0]?.content?.parts[0]?.text || '',
      durationMs,
    };
  } catch (error: any) {
    return {
      modelId: config.modelId,
      provider: config.provider,
      response: '',
      durationMs: Date.now() - startTime,
      error: error.response?.data?.error?.message || error.message,
    };
  }
}

/**
 * Query xAI Grok models
 */
async function queryXAI(config: ModelConfig, prompt: string, systemPrompt?: string): Promise<ModelResponse> {
  const startTime = Date.now();
  
  try {
    const xaiMessages: Array<{ role: string; content: string }> = [];
    if (systemPrompt) xaiMessages.push({ role: 'system', content: systemPrompt });
    xaiMessages.push({ role: 'user', content: prompt });
    const response = await axios.post(
      'https://api.x.ai/v1/chat/completions',
      {
        model: config.modelId,
        messages: xaiMessages,
        temperature: 0.7,
      },
      {
        headers: {
          'Authorization': `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 60000,
      }
    );

    const durationMs = Date.now() - startTime;
    
    return {
      modelId: config.modelId,
      provider: config.provider,
      response: response.data.choices[0]?.message?.content || '',
      durationMs,
      tokenCount: response.data.usage?.total_tokens,
      promptTokens: response.data.usage?.prompt_tokens,
      completionTokens: response.data.usage?.completion_tokens,
    };
  } catch (error: any) {
    return {
      modelId: config.modelId,
      provider: config.provider,
      response: '',
      durationMs: Date.now() - startTime,
      error: error.response?.data?.error?.message || error.message,
    };
  }
}

/**
 * Query a single model based on provider
 */
export async function queryModel(config: ModelConfig, prompt: string, systemPrompt?: string): Promise<ModelResponse> {
  switch (config.provider) {
    case 'openai':
      return queryOpenAI(config, prompt, systemPrompt);
    case 'anthropic':
      return queryAnthropic(config, prompt, systemPrompt);
    case 'google':
      return queryGoogle(config, prompt, systemPrompt);
    case 'xai':
      return queryXAI(config, prompt, systemPrompt);
    default:
      throw new Error(`Unsupported provider: ${config.provider}`);
  }
}

/**
 * Query multiple models asynchronously
 */
export async function queryMultipleModels(
  configs: ModelConfig[],
  prompt: string
): Promise<ModelResponse[]> {
  const promises = configs.map(config => queryModel(config, prompt));
  return Promise.all(promises);
}
