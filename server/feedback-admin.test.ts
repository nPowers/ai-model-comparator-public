import { describe, it, expect, beforeAll } from "vitest";
import { appRouter } from "./routers";
import type { Context } from "./_core/context";

describe("Feedback Admin Router", () => {
  let adminCaller: ReturnType<typeof appRouter.createCaller>;
  let userCaller: ReturnType<typeof appRouter.createCaller>;

  beforeAll(() => {
    // Create admin context
    const adminContext: Context = {
      user: {
        id: 1,
        openId: "admin-open-id",
        name: "Admin User",
        email: "admin@example.com",
        role: "admin",
      },
      req: {
        headers: {
          "user-agent": "Mozilla/5.0 (Test Browser)",
        },
      } as any,
      res: {} as any,
    };

    // Create regular user context
    const userContext: Context = {
      user: {
        id: 2,
        openId: "user-open-id",
        name: "Regular User",
        email: "user@example.com",
        role: "user",
      },
      req: {
        headers: {
          "user-agent": "Mozilla/5.0 (Test Browser)",
        },
      } as any,
      res: {} as any,
    };

    adminCaller = appRouter.createCaller(adminContext);
    userCaller = appRouter.createCaller(userContext);
  });

  it("should allow admin to get all feedback", async () => {
    const result = await adminCaller.feedback.getAllFeedback({
      limit: 10,
      offset: 0,
    });

    expect(result).toHaveProperty("feedback");
    expect(result).toHaveProperty("total");
    expect(Array.isArray(result.feedback)).toBe(true);
    expect(typeof result.total).toBe("number");
  });

  it("should filter feedback by status", async () => {
    const result = await adminCaller.feedback.getAllFeedback({
      status: "new",
      limit: 10,
      offset: 0,
    });

    expect(result.feedback.every((f: any) => f.status === "new")).toBe(true);
  });

  it("should filter feedback by type", async () => {
    const result = await adminCaller.feedback.getAllFeedback({
      feedbackType: "bug",
      limit: 10,
      offset: 0,
    });

    expect(result.feedback.every((f: any) => f.feedbackType === "bug")).toBe(true);
  });

  it("should allow admin to update feedback status", async () => {
    // First submit feedback
    await adminCaller.feedback.submit({
      feedbackType: "suggestion",
      message: "Test feedback for status update",
      page: "/test",
    });

    // Get the feedback
    const allFeedback = await adminCaller.feedback.getAllFeedback({
      limit: 1,
      offset: 0,
    });

    if (allFeedback.feedback.length > 0) {
      const feedbackId = allFeedback.feedback[0].id;

      // Update status
      const result = await adminCaller.feedback.updateFeedbackStatus({
        feedbackId,
        status: "reviewed",
      });

      expect(result.success).toBe(true);

      // Verify status changed
      const updated = await adminCaller.feedback.getAllFeedback({
        status: "reviewed",
        limit: 10,
        offset: 0,
      });

      const updatedFeedback = updated.feedback.find((f: any) => f.id === feedbackId);
      expect(updatedFeedback?.status).toBe("reviewed");
    }
  });

  it("should allow admin to update admin notes", async () => {
    // First submit feedback
    await adminCaller.feedback.submit({
      feedbackType: "bug",
      message: "Test feedback for notes update",
      page: "/test",
    });

    // Get the feedback
    const allFeedback = await adminCaller.feedback.getAllFeedback({
      limit: 1,
      offset: 0,
    });

    if (allFeedback.feedback.length > 0) {
      const feedbackId = allFeedback.feedback[0].id;
      const testNotes = "Admin reviewed this feedback and found it valid";

      // Update notes
      const result = await adminCaller.feedback.updateAdminNotes({
        feedbackId,
        adminNotes: testNotes,
      });

      expect(result.success).toBe(true);
    }
  });

  it("should get feedback statistics", async () => {
    const stats = await adminCaller.feedback.getFeedbackStats();

    expect(stats).toHaveProperty("total");
    expect(stats).toHaveProperty("byStatus");
    expect(stats).toHaveProperty("byType");
    expect(stats.byStatus).toHaveProperty("new");
    expect(stats.byStatus).toHaveProperty("reviewed");
    expect(stats.byStatus).toHaveProperty("resolved");
    expect(stats.byStatus).toHaveProperty("closed");
    expect(stats.byType).toHaveProperty("suggestion");
    expect(stats.byType).toHaveProperty("bug");
    expect(stats.byType).toHaveProperty("feature");
    expect(stats.byType).toHaveProperty("other");
  });

  it("should reject non-admin access to getAllFeedback", async () => {
    await expect(
      userCaller.feedback.getAllFeedback({
        limit: 10,
        offset: 0,
      })
    ).rejects.toThrow("Admin access required");
  });

  it("should reject non-admin access to updateFeedbackStatus", async () => {
    await expect(
      userCaller.feedback.updateFeedbackStatus({
        feedbackId: 1,
        status: "reviewed",
      })
    ).rejects.toThrow("Admin access required");
  });

  it("should reject non-admin access to updateAdminNotes", async () => {
    await expect(
      userCaller.feedback.updateAdminNotes({
        feedbackId: 1,
        adminNotes: "Test notes",
      })
    ).rejects.toThrow("Admin access required");
  });

  it("should reject non-admin access to getFeedbackStats", async () => {
    await expect(
      userCaller.feedback.getFeedbackStats()
    ).rejects.toThrow("Admin access required");
  });

  it("should validate status enum values", async () => {
    await expect(
      adminCaller.feedback.updateFeedbackStatus({
        feedbackId: 1,
        status: "invalid-status" as any,
      })
    ).rejects.toThrow();
  });

  it("should validate admin notes length", async () => {
    const longNotes = "a".repeat(5001); // Max is 5000

    await expect(
      adminCaller.feedback.updateAdminNotes({
        feedbackId: 1,
        adminNotes: longNotes,
      })
    ).rejects.toThrow();
  });
});
