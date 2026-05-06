import { describe, it, expect, beforeAll } from "vitest";
import { appRouter } from "./routers";
import type { Context } from "./_core/context";

describe("Feedback Router", () => {
  let caller: ReturnType<typeof appRouter.createCaller>;

  beforeAll(() => {
    // Create a mock context for testing
    const mockContext: Context = {
      user: {
        id: 1,
        openId: "test-open-id",
        name: "Test User",
        email: "test@example.com",
        role: "user",
      },
      req: {
        headers: {
          "user-agent": "Mozilla/5.0 (Test Browser)",
        },
      } as any,
      res: {} as any,
    };

    caller = appRouter.createCaller(mockContext);
  });

  it("should submit feedback successfully with authenticated user", async () => {
    const result = await caller.feedback.submit({
      feedbackType: "suggestion",
      message: "This is a test suggestion for improving the app",
      email: "test@example.com",
      page: "/test-page",
    });

    expect(result).toEqual({
      success: true,
    });
  });

  it("should submit feedback with different feedback types", async () => {
    const types: Array<"suggestion" | "bug" | "feature" | "other"> = [
      "suggestion",
      "bug",
      "feature",
      "other",
    ];

    for (const feedbackType of types) {
      const result = await caller.feedback.submit({
        feedbackType,
        message: `Test ${feedbackType} feedback`,
        page: "/test",
      });

      expect(result.success).toBe(true);
    }
  });

  it("should submit feedback without optional email", async () => {
    const result = await caller.feedback.submit({
      feedbackType: "bug",
      message: "Bug report without email",
      page: "/compare",
    });

    expect(result.success).toBe(true);
  });

  it("should submit feedback without optional page", async () => {
    const result = await caller.feedback.submit({
      feedbackType: "feature",
      message: "Feature request without page info",
      email: "user@example.com",
    });

    expect(result.success).toBe(true);
  });

  it("should allow anonymous feedback (no user context)", async () => {
    const anonymousContext: Context = {
      user: null,
      req: {
        headers: {
          "user-agent": "Mozilla/5.0 (Anonymous Browser)",
        },
      } as any,
      res: {} as any,
    };

    const anonymousCaller = appRouter.createCaller(anonymousContext);

    const result = await anonymousCaller.feedback.submit({
      feedbackType: "suggestion",
      message: "Anonymous feedback",
      email: "anonymous@example.com",
    });

    expect(result.success).toBe(true);
  });

  it("should reject feedback with empty message", async () => {
    await expect(
      caller.feedback.submit({
        feedbackType: "suggestion",
        message: "",
        page: "/test",
      })
    ).rejects.toThrow();
  });

  it("should reject feedback with message exceeding max length", async () => {
    const longMessage = "a".repeat(5001); // Max is 5000

    await expect(
      caller.feedback.submit({
        feedbackType: "suggestion",
        message: longMessage,
        page: "/test",
      })
    ).rejects.toThrow();
  });

  it("should reject feedback with invalid email format", async () => {
    await expect(
      caller.feedback.submit({
        feedbackType: "bug",
        message: "Test message",
        email: "invalid-email",
      })
    ).rejects.toThrow();
  });

  it("should reject feedback with invalid feedback type", async () => {
    await expect(
      caller.feedback.submit({
        feedbackType: "invalid-type" as any,
        message: "Test message",
      })
    ).rejects.toThrow();
  });
});
