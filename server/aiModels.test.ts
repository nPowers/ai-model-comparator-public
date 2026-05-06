import { describe, expect, it, vi, beforeEach } from "vitest";
import type { ModelConfig, ModelResponse } from "./aiModels";

/**
 * AI Model Query Tests
 *
 * Tests the query dispatching and error handling for all 4 providers.
 * Axios is mocked so no real API calls are made.
 */

// Mock axios
vi.mock("axios", () => ({
  default: {
    post: vi.fn(),
  },
}));

import axios from "axios";
import { queryModel, queryMultipleModels } from "./aiModels";

const mockedAxiosPost = vi.mocked(axios.post);

beforeEach(() => {
  vi.clearAllMocks();
});

// --- Provider configs ---
const openaiConfig: ModelConfig = { provider: "openai", modelId: "gpt-4o", apiKey: "sk-test" };
const anthropicConfig: ModelConfig = { provider: "anthropic", modelId: "claude-sonnet-4-20250514", apiKey: "sk-ant-test" };
const googleConfig: ModelConfig = { provider: "google", modelId: "gemini-2.5-flash", apiKey: "AIza-test" };
const xaiConfig: ModelConfig = { provider: "xai", modelId: "grok-3", apiKey: "xai-test" };

describe("queryModel - OpenAI", () => {
  it("should parse successful OpenAI response", async () => {
    mockedAxiosPost.mockResolvedValueOnce({
      data: {
        choices: [{ message: { content: "Hello from GPT" } }],
        usage: { total_tokens: 50, prompt_tokens: 10, completion_tokens: 40 },
      },
    });

    const result = await queryModel(openaiConfig, "test prompt");

    expect(result.provider).toBe("openai");
    expect(result.modelId).toBe("gpt-4o");
    expect(result.response).toBe("Hello from GPT");
    expect(result.tokenCount).toBe(50);
    expect(result.promptTokens).toBe(10);
    expect(result.completionTokens).toBe(40);
    expect(result.error).toBeUndefined();
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("should send correct headers for OpenAI", async () => {
    mockedAxiosPost.mockResolvedValueOnce({
      data: { choices: [{ message: { content: "" } }], usage: {} },
    });

    await queryModel(openaiConfig, "test");

    expect(mockedAxiosPost).toHaveBeenCalledWith(
      "https://api.openai.com/v1/chat/completions",
      expect.objectContaining({
        model: "gpt-4o",
        messages: [{ role: "user", content: "test" }],
      }),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer sk-test",
        }),
        timeout: 60000,
      })
    );
  });

  it("should handle OpenAI API error gracefully", async () => {
    mockedAxiosPost.mockRejectedValueOnce({
      response: { data: { error: { message: "Rate limit exceeded" } } },
      message: "Request failed with status 429",
    });

    const result = await queryModel(openaiConfig, "test");

    expect(result.error).toBe("Rate limit exceeded");
    expect(result.response).toBe("");
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("should handle network error gracefully", async () => {
    mockedAxiosPost.mockRejectedValueOnce(new Error("ECONNREFUSED"));

    const result = await queryModel(openaiConfig, "test");

    expect(result.error).toBe("ECONNREFUSED");
    expect(result.response).toBe("");
  });
});

describe("queryModel - Anthropic", () => {
  it("should parse successful Anthropic response", async () => {
    mockedAxiosPost.mockResolvedValueOnce({
      data: {
        content: [{ text: "Hello from Claude" }],
        usage: { input_tokens: 15, output_tokens: 25 },
      },
    });

    const result = await queryModel(anthropicConfig, "test prompt");

    expect(result.provider).toBe("anthropic");
    expect(result.response).toBe("Hello from Claude");
    expect(result.tokenCount).toBe(40); // 15 + 25
    expect(result.promptTokens).toBe(15);
    expect(result.completionTokens).toBe(25);
    expect(result.error).toBeUndefined();
  });

  it("should send correct headers for Anthropic", async () => {
    mockedAxiosPost.mockResolvedValueOnce({
      data: { content: [{ text: "" }], usage: {} },
    });

    await queryModel(anthropicConfig, "test");

    expect(mockedAxiosPost).toHaveBeenCalledWith(
      "https://api.anthropic.com/v1/messages",
      expect.objectContaining({
        model: "claude-sonnet-4-20250514",
        max_tokens: 4096,
      }),
      expect.objectContaining({
        headers: expect.objectContaining({
          "x-api-key": "sk-ant-test",
          "anthropic-version": "2023-06-01",
        }),
      })
    );
  });

  it("should handle Anthropic API error", async () => {
    mockedAxiosPost.mockRejectedValueOnce({
      response: { data: { error: { message: "Invalid API key" } } },
      message: "401",
    });

    const result = await queryModel(anthropicConfig, "test");

    expect(result.error).toBe("Invalid API key");
    expect(result.response).toBe("");
  });
});

describe("queryModel - Google Gemini", () => {
  it("should parse successful Google response", async () => {
    mockedAxiosPost.mockResolvedValueOnce({
      data: {
        candidates: [{ content: { parts: [{ text: "Hello from Gemini" }] } }],
      },
    });

    const result = await queryModel(googleConfig, "test prompt");

    expect(result.provider).toBe("google");
    expect(result.response).toBe("Hello from Gemini");
    expect(result.error).toBeUndefined();
  });

  it("should include API key in Google URL", async () => {
    mockedAxiosPost.mockResolvedValueOnce({
      data: { candidates: [{ content: { parts: [{ text: "" }] } }] },
    });

    await queryModel(googleConfig, "test");

    expect(mockedAxiosPost).toHaveBeenCalledWith(
      expect.stringContaining("key=AIza-test"),
      expect.objectContaining({
        contents: [{ parts: [{ text: "test" }] }],
      }),
      expect.any(Object)
    );
  });

  it("should handle Google API error", async () => {
    mockedAxiosPost.mockRejectedValueOnce({
      response: { data: { error: { message: "Quota exceeded" } } },
      message: "429",
    });

    const result = await queryModel(googleConfig, "test");

    expect(result.error).toBe("Quota exceeded");
  });
});

describe("queryModel - xAI Grok", () => {
  it("should parse successful xAI response", async () => {
    mockedAxiosPost.mockResolvedValueOnce({
      data: {
        choices: [{ message: { content: "Hello from Grok" } }],
        usage: { total_tokens: 30, prompt_tokens: 8, completion_tokens: 22 },
      },
    });

    const result = await queryModel(xaiConfig, "test prompt");

    expect(result.provider).toBe("xai");
    expect(result.response).toBe("Hello from Grok");
    expect(result.tokenCount).toBe(30);
    expect(result.error).toBeUndefined();
  });

  it("should send correct xAI endpoint and headers", async () => {
    mockedAxiosPost.mockResolvedValueOnce({
      data: { choices: [{ message: { content: "" } }], usage: {} },
    });

    await queryModel(xaiConfig, "test");

    expect(mockedAxiosPost).toHaveBeenCalledWith(
      "https://api.x.ai/v1/chat/completions",
      expect.objectContaining({ model: "grok-3" }),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer xai-test",
        }),
      })
    );
  });
});

describe("queryModel - Provider routing", () => {
  it("should throw for unsupported provider", async () => {
    const badConfig = { provider: "unknown" as any, modelId: "x", apiKey: "k" };

    await expect(queryModel(badConfig, "test")).rejects.toThrow(
      "Unsupported provider: unknown"
    );
  });

  it("should never throw for supported providers (returns error field instead)", async () => {
    mockedAxiosPost.mockRejectedValue(new Error("network down"));

    for (const config of [openaiConfig, anthropicConfig, googleConfig, xaiConfig]) {
      const result = await queryModel(config, "test");
      expect(result.error).toBeDefined();
      // Should NOT throw
    }
  });
});

describe("queryMultipleModels", () => {
  it("should query all models in parallel", async () => {
    mockedAxiosPost
      .mockResolvedValueOnce({
        data: { choices: [{ message: { content: "GPT" } }], usage: {} },
      })
      .mockResolvedValueOnce({
        data: { content: [{ text: "Claude" }], usage: {} },
      });

    const results = await queryMultipleModels(
      [openaiConfig, anthropicConfig],
      "test prompt"
    );

    expect(results).toHaveLength(2);
    expect(results[0].response).toBe("GPT");
    expect(results[1].response).toBe("Claude");
  });

  it("should return partial results when some models fail", async () => {
    mockedAxiosPost
      .mockResolvedValueOnce({
        data: { choices: [{ message: { content: "GPT works" } }], usage: {} },
      })
      .mockRejectedValueOnce(new Error("Anthropic down"));

    const results = await queryMultipleModels(
      [openaiConfig, anthropicConfig],
      "test"
    );

    expect(results).toHaveLength(2);
    expect(results[0].response).toBe("GPT works");
    expect(results[0].error).toBeUndefined();
    expect(results[1].response).toBe("");
    expect(results[1].error).toBe("Anthropic down");
  });

  it("should handle empty config array", async () => {
    const results = await queryMultipleModels([], "test");
    expect(results).toHaveLength(0);
  });

  it("should handle all models failing", async () => {
    mockedAxiosPost.mockRejectedValue(new Error("all down"));

    const results = await queryMultipleModels(
      [openaiConfig, anthropicConfig, googleConfig],
      "test"
    );

    expect(results).toHaveLength(3);
    results.forEach((r) => {
      expect(r.error).toBeDefined();
      expect(r.response).toBe("");
    });
  });
});

describe("Response structure", () => {
  it("should always include durationMs >= 0", async () => {
    mockedAxiosPost.mockResolvedValueOnce({
      data: { choices: [{ message: { content: "ok" } }], usage: {} },
    });

    const result = await queryModel(openaiConfig, "test");
    expect(typeof result.durationMs).toBe("number");
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("should handle empty/missing response content", async () => {
    mockedAxiosPost.mockResolvedValueOnce({
      data: { choices: [{ message: {} }], usage: {} },
    });

    const result = await queryModel(openaiConfig, "test");
    expect(result.response).toBe("");
    expect(result.error).toBeUndefined();
  });

  it("should handle missing choices array", async () => {
    mockedAxiosPost.mockResolvedValueOnce({
      data: { choices: [], usage: {} },
    });

    const result = await queryModel(openaiConfig, "test");
    expect(result.response).toBe("");
  });
});
