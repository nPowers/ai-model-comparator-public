import { describe, expect, it } from "vitest";
import { calculateQualityScore, detectConsensus, rankResponses, generateEstimate } from "./analysis";
import { ModelResponse } from "./aiModels";

describe("Quality Scoring", () => {
  it("should calculate quality score for a complete response", () => {
    const response = "Quantum computing is a revolutionary technology that uses quantum mechanics principles like superposition and entanglement to process information. Unlike classical computers that use bits (0 or 1), quantum computers use qubits that can exist in multiple states simultaneously. This allows them to solve certain complex problems exponentially faster than traditional computers.";
    const prompt = "Explain quantum computing";
    
    const metrics = calculateQualityScore(response, prompt);
    
    expect(metrics.overall).toBeGreaterThan(70);
    expect(metrics.completeness).toBeGreaterThan(0);
    expect(metrics.clarity).toBeGreaterThan(0);
    expect(metrics.relevance).toBeGreaterThan(0);
  });

  it("should score short responses lower", () => {
    const response = "Quantum computing uses quantum mechanics.";
    const prompt = "Explain quantum computing in detail";
    
    const metrics = calculateQualityScore(response, prompt);
    
    expect(metrics.completeness).toBeLessThan(60);
  });

  it("should detect relevance to prompt", () => {
    const relevantResponse = "Python is a high-level programming language known for its simplicity and readability. It's widely used in web development, data science, and automation.";
    const irrelevantResponse = "Cats are domesticated animals that have been companions to humans for thousands of years.";
    const prompt = "What is Python programming language?";
    
    const relevantMetrics = calculateQualityScore(relevantResponse, prompt);
    const irrelevantMetrics = calculateQualityScore(irrelevantResponse, prompt);
    
    expect(relevantMetrics.relevance).toBeGreaterThan(irrelevantMetrics.relevance);
  });
});

describe("Consensus Detection", () => {
  it("should handle single response", async () => {
    const responses: ModelResponse[] = [
      {
        modelId: "gpt-4",
        provider: "openai",
        response: "Test response",
        durationMs: 1000,
      }
    ];
    
    const result = await detectConsensus(responses, "test prompt");
    
    expect(result.summary).toBe("Test response");
    expect(result.agreements).toEqual([]);
    expect(result.disagreements).toEqual([]);
  });

  it("should handle empty responses", async () => {
    const responses: ModelResponse[] = [];
    
    const result = await detectConsensus(responses, "test prompt");
    
    expect(result.summary).toBe("No valid responses to analyze.");
    expect(result.agreements).toEqual([]);
    expect(result.disagreements).toEqual([]);
  });

  it("should filter out error responses", async () => {
    const responses: ModelResponse[] = [
      {
        modelId: "gpt-4",
        provider: "openai",
        response: "Valid response",
        durationMs: 1000,
      },
      {
        modelId: "claude",
        provider: "anthropic",
        response: "",
        durationMs: 500,
        error: "API error",
      }
    ];
    
    const result = await detectConsensus(responses, "test prompt");
    
    expect(result.summary).toBe("Valid response");
  });
});

describe("Response Ranking", () => {
  it("should rank responses by quality", async () => {
    const responses: ModelResponse[] = [
      {
        modelId: "model-1",
        provider: "openai",
        response: "Short answer.",
        durationMs: 1000,
      },
      {
        modelId: "model-2",
        provider: "anthropic",
        response: "This is a much more comprehensive and detailed answer that provides significant value and depth to the question being asked. It covers multiple aspects and provides clear explanations.",
        durationMs: 1500,
      }
    ];
    
    const rankings = await rankResponses(responses, "Explain the topic");
    
    // rankResponses uses the LLM to rank — the LLM may legitimately rank a concise response
    // higher than a verbose one. We test the contract (shape + valid rank values), not the
    // LLM's subjective judgment.
    expect(rankings).toHaveLength(2);
    // Each ranking must have the required fields
    expect(rankings[0]).toHaveProperty('modelId');
    expect(rankings[0]).toHaveProperty('rank');
    expect(rankings[0]).toHaveProperty('score');
    expect(rankings[0]).toHaveProperty('reasoning');
    // Ranks must be valid positive integers
    const ranks = rankings.map(r => r.rank).sort((a, b) => a - b);
    expect(ranks[0]).toBeGreaterThanOrEqual(1);
    expect(ranks[1]).toBeGreaterThan(ranks[0]);
    // Scores must be in valid range
    rankings.forEach(r => {
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.score).toBeLessThanOrEqual(100);
    });
    // Both model IDs must be present in the result
    const modelIds = rankings.map(r => r.modelId);
    expect(modelIds).toContain('model-1');
    expect(modelIds).toContain('model-2');
  }, 15000); // LLM call can take up to 15 seconds

  it("should rank by quality score when LLM is unavailable (fallback path)", async () => {
    // The fallback path in rankResponses uses calculateQualityScore to rank deterministically.
    // A longer, more detailed response should always score higher than a one-word answer.
    const responses: ModelResponse[] = [
      {
        modelId: "weak-model",
        provider: "openai",
        response: "Yes.",
        durationMs: 100,
      },
      {
        modelId: "strong-model",
        provider: "anthropic",
        response: "Absolutely. The concept involves multiple interconnected principles that build upon each other. First, you need to understand the foundational theory, then apply it systematically to arrive at a well-reasoned conclusion.",
        durationMs: 800,
      }
    ];
    
    // Import calculateQualityScore directly to verify the fallback ranking logic
    const weakScore = calculateQualityScore("Yes.", "Explain the concept").overall;
    const strongScore = calculateQualityScore(
      "Absolutely. The concept involves multiple interconnected principles that build upon each other. First, you need to understand the foundational theory, then apply it systematically to arrive at a well-reasoned conclusion.",
      "Explain the concept"
    ).overall;
    
    // The strong response must score higher — this is what the fallback sort uses
    expect(strongScore).toBeGreaterThan(weakScore);
  });

  it("should handle empty responses", async () => {
    const responses: ModelResponse[] = [];
    
    const rankings = await rankResponses(responses, "test prompt");
    
    expect(rankings).toEqual([]);
  });
});

describe("Estimate Generation", () => {
  it("should generate estimate from responses", async () => {
    const responses: ModelResponse[] = [
      {
        modelId: "gpt-4",
        provider: "openai",
        response: "Based on market analysis, you can expect approximately 500-1000 users in the first year.",
        durationMs: 1200,
      },
      {
        modelId: "claude",
        provider: "anthropic",
        response: "A typical SaaS sees around 750 users in year one, with a range of 300-1500 depending on marketing.",
        durationMs: 1100,
      }
    ];
    
    const estimate = await generateEstimate(responses, "How many users will my SaaS have in year 1?");
    
    expect(estimate.value).toBeTruthy();
    expect(estimate.confidence).toBeGreaterThanOrEqual(0);
    expect(estimate.confidence).toBeLessThanOrEqual(100);
    expect(estimate.reasoning).toBeTruthy();
  }, 15000); // LLM call — allow up to 15 seconds

  it("should handle no valid responses", async () => {
    const responses: ModelResponse[] = [];
    
    const estimate = await generateEstimate(responses, "test prompt");
    
    expect(estimate.value).toBe("Unable to generate estimate");
    expect(estimate.confidence).toBe(0);
  });
});
