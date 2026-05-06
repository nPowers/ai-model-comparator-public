/**
 * API Key Validation Module
 * Validates user-provided API keys by making test API calls to each provider
 */

interface ValidationResult {
  valid: boolean;
  error?: string;
}

const VALIDATION_TIMEOUT_MS = 30000; // 30 seconds

/**
 * Fetch with timeout
 */
async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number = VALIDATION_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    return response;
  } catch (error: any) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      throw new Error('Validation timeout: Request took longer than 30 seconds');
    }
    throw error;
  }
}

/**
 * Validate OpenAI API key
 */
export async function validateOpenAIKey(apiKey: string): Promise<ValidationResult> {
  try {
    const response = await fetchWithTimeout('https://api.openai.com/v1/models', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
    });

    if (response.ok) {
      return { valid: true };
    }

    const errorData = await response.json().catch(() => ({}));
    return {
      valid: false,
      error: errorData.error?.message || `Invalid OpenAI API key (HTTP ${response.status})`,
    };
  } catch (error: any) {
    return {
      valid: false,
      error: `OpenAI validation failed: ${error.message}`,
    };
  }
}

/**
 * Validate Anthropic API key
 */
export async function validateAnthropicKey(apiKey: string): Promise<ValidationResult> {
  try {
    const response = await fetchWithTimeout('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-3-haiku-20240307',
        max_tokens: 10,
        messages: [{ role: 'user', content: 'Hi' }],
      }),
    });

    if (response.ok) {
      return { valid: true };
    }

    const errorData = await response.json().catch(() => ({}));
    return {
      valid: false,
      error: errorData.error?.message || `Invalid Anthropic API key (HTTP ${response.status})`,
    };
  } catch (error: any) {
    return {
      valid: false,
      error: `Anthropic validation failed: ${error.message}`,
    };
  }
}

/**
 * Validate Google (Gemini) API key
 */
export async function validateGoogleKey(apiKey: string): Promise<ValidationResult> {
  try {
    const response = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'Hi' }] }],
        }),
      }
    );

    if (response.ok) {
      return { valid: true };
    }

    const errorData = await response.json().catch(() => ({}));
    return {
      valid: false,
      error: errorData.error?.message || `Invalid Google API key (HTTP ${response.status})`,
    };
  } catch (error: any) {
    return {
      valid: false,
      error: `Google validation failed: ${error.message}`,
    };
  }
}

/**
 * Validate xAI (Grok) API key
 */
export async function validateXAIKey(apiKey: string): Promise<ValidationResult> {
  try {
    const response = await fetchWithTimeout('https://api.x.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'grok-3-mini',
        messages: [{ role: 'user', content: 'Hi' }],
        max_tokens: 10,
      }),
    });

    if (response.ok) {
      return { valid: true };
    }

    const errorData = await response.json().catch(() => ({}));
    return {
      valid: false,
      error: errorData.error?.message || `Invalid xAI API key (HTTP ${response.status})`,
    };
  } catch (error: any) {
    return {
      valid: false,
      error: `xAI validation failed: ${error.message}`,
    };
  }
}

/**
 * Validate API key based on provider
 */
export async function validateApiKey(
  provider: 'openai' | 'anthropic' | 'google' | 'xai',
  apiKey: string
): Promise<ValidationResult> {
  switch (provider) {
    case 'openai':
      return validateOpenAIKey(apiKey);
    case 'anthropic':
      return validateAnthropicKey(apiKey);
    case 'google':
      return validateGoogleKey(apiKey);
    case 'xai':
      return validateXAIKey(apiKey);
    default:
      return {
        valid: false,
        error: `Unknown provider: ${provider}`,
      };
  }
}
