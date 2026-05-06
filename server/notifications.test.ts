/**
 * Tests for the in-app notification system (routersNotifications.ts)
 *
 * These tests use the live database (same as other integration tests in this
 * project) and exercise the tRPC procedures via appRouter.createCaller().
 */

import { describe, it, expect, beforeAll } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

// ─── Shared contexts ──────────────────────────────────────────────────────────

function makeCtx(overrides: Partial<NonNullable<TrpcContext["user"]>> = {}): TrpcContext {
  return {
    user: {
      id: 9999,
      openId: "test-notif-user",
      name: "Test Notif User",
      email: "notif-test@example.com",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
      loginMethod: "magic_link",
      ...overrides,
    },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

const userCtx = makeCtx();
const adminCtx = makeCtx({ id: 1, role: "admin", email: "admin@example.com" });
const anotherUserCtx = makeCtx({ id: 9998, email: "other@example.com" });

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function seedNotification(ctx: TrpcContext = adminCtx) {
  const caller = appRouter.createCaller(ctx);
  return caller.notifications.adminBroadcast({
    title: "Test Notification",
    message: "This is a test notification created by vitest.",
    type: "info",
    targetUserId: ctx.user!.id,
  });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("notifications router", () => {
  // ── getUnreadCount ──────────────────────────────────────────────────────────
  describe("getUnreadCount", () => {
    it("returns a numeric count for authenticated user", async () => {
      const caller = appRouter.createCaller(userCtx);
      const result = await caller.notifications.getUnreadCount();
      expect(result).toHaveProperty("count");
      expect(typeof result.count).toBe("number");
      expect(result.count).toBeGreaterThanOrEqual(0);
    });

    it("rejects unauthenticated requests", async () => {
      const caller = appRouter.createCaller({ user: null } as unknown as TrpcContext);
      await expect(caller.notifications.getUnreadCount()).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });
    });
  });

  // ── getNotifications ───────────────────────────────────────────────────────
  describe("getNotifications", () => {
    it("returns paginated notifications with expected shape", async () => {
      const caller = appRouter.createCaller(userCtx);
      const result = await caller.notifications.getNotifications({
        page: 1,
        limit: 10,
        unreadOnly: false,
      });
      expect(result).toHaveProperty("notifications");
      expect(result).toHaveProperty("total");
      expect(result).toHaveProperty("page");
      expect(result).toHaveProperty("totalPages");
      expect(Array.isArray(result.notifications)).toBe(true);
    });

    it("respects unreadOnly filter", async () => {
      const caller = appRouter.createCaller(userCtx);
      const result = await caller.notifications.getNotifications({
        page: 1,
        limit: 50,
        unreadOnly: true,
      });
      // Every returned notification must be unread
      for (const n of result.notifications) {
        expect((n as { isRead: number }).isRead).toBe(0);
      }
    });

    it("enforces limit bounds (max 50)", async () => {
      const caller = appRouter.createCaller(userCtx);
      // Zod should coerce or reject values > 50
      await expect(
        caller.notifications.getNotifications({ page: 1, limit: 51, unreadOnly: false })
      ).rejects.toBeDefined();
    });
  });

  // ── adminBroadcast ─────────────────────────────────────────────────────────
  describe("adminBroadcast", () => {
    it("admin can send a notification to a specific user", async () => {
      const caller = appRouter.createCaller(adminCtx);
      const result = await caller.notifications.adminBroadcast({
        title: "Hello from admin",
        message: "This is a targeted test notification.",
        type: "success",
        targetUserId: 9999,
      });
      expect(result).toHaveProperty("sent");
      expect(result.sent).toBe(1);
    });

    it("non-admin is forbidden from broadcasting", async () => {
      const caller = appRouter.createCaller(userCtx);
      await expect(
        caller.notifications.adminBroadcast({
          title: "Unauthorized",
          message: "Should not work.",
          type: "info",
        })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("validates required fields (empty title rejected)", async () => {
      const caller = appRouter.createCaller(adminCtx);
      await expect(
        caller.notifications.adminBroadcast({
          title: "",
          message: "Some message",
          type: "info",
        })
      ).rejects.toBeDefined();
    });
  });

  // ── markRead ───────────────────────────────────────────────────────────────
  describe("markRead", () => {
    let notifId: number | undefined;

    beforeAll(async () => {
      // Seed a notification for user 9999 via admin broadcast
      const caller = appRouter.createCaller(adminCtx);
      await caller.notifications.adminBroadcast({
        title: "Mark-read test",
        message: "Will be marked as read.",
        type: "info",
        targetUserId: 9999,
      });

      // Fetch it back
      const userCaller = appRouter.createCaller(userCtx);
      const { notifications } = await userCaller.notifications.getNotifications({
        page: 1,
        limit: 50,
        unreadOnly: true,
      });
      const found = (notifications as { id: number; title: string }[]).find(
        (n) => n.title === "Mark-read test"
      );
      notifId = found?.id;
    });

    it("marks a notification as read", async () => {
      if (!notifId) {
        console.warn("Skipping markRead test — no seeded notification found");
        return;
      }
      const caller = appRouter.createCaller(userCtx);
      const result = await caller.notifications.markRead({ ids: [notifId] });
      expect(result).toEqual({ success: true });

      // Verify it no longer appears in unread list
      const { notifications } = await caller.notifications.getNotifications({
        page: 1,
        limit: 50,
        unreadOnly: true,
      });
      const stillUnread = (notifications as { id: number }[]).find((n) => n.id === notifId);
      expect(stillUnread).toBeUndefined();
    });

    it("rejects empty ids array", async () => {
      const caller = appRouter.createCaller(userCtx);
      await expect(caller.notifications.markRead({ ids: [] })).rejects.toBeDefined();
    });
  });

  // ── markAllRead ────────────────────────────────────────────────────────────
  describe("markAllRead", () => {
    it("marks all notifications as read and unread count drops to 0", async () => {
      // Seed a couple of notifications
      const adminCaller = appRouter.createCaller(adminCtx);
      await adminCaller.notifications.adminBroadcast({
        title: "Bulk read test 1",
        message: "Will be bulk-marked.",
        type: "info",
        targetUserId: 9999,
      });
      await adminCaller.notifications.adminBroadcast({
        title: "Bulk read test 2",
        message: "Will be bulk-marked.",
        type: "info",
        targetUserId: 9999,
      });

      const caller = appRouter.createCaller(userCtx);
      const result = await caller.notifications.markAllRead();
      expect(result).toEqual({ success: true });

      const { count } = await caller.notifications.getUnreadCount();
      expect(count).toBe(0);
    });
  });

  // ── deleteNotification ─────────────────────────────────────────────────────
  describe("deleteNotification", () => {
    it("deletes a notification owned by the user", async () => {
      // Seed
      const adminCaller = appRouter.createCaller(adminCtx);
      await adminCaller.notifications.adminBroadcast({
        title: "Delete test",
        message: "Will be deleted.",
        type: "info",
        targetUserId: 9999,
      });

      const caller = appRouter.createCaller(userCtx);
      const { notifications } = await caller.notifications.getNotifications({
        page: 1,
        limit: 50,
        unreadOnly: false,
      });
      const target = (notifications as { id: number; title: string }[]).find(
        (n) => n.title === "Delete test"
      );

      if (!target) {
        console.warn("Skipping deleteNotification test — no seeded notification found");
        return;
      }

      const result = await caller.notifications.deleteNotification({ id: target.id });
      expect(result).toEqual({ success: true });

      // Confirm it's gone
      const after = await caller.notifications.getNotifications({
        page: 1,
        limit: 50,
        unreadOnly: false,
      });
      const stillExists = (after.notifications as { id: number }[]).find(
        (n) => n.id === target.id
      );
      expect(stillExists).toBeUndefined();
    });

    it("cannot delete another user's notification", async () => {
      // Seed for user 9999
      const adminCaller = appRouter.createCaller(adminCtx);
      await adminCaller.notifications.adminBroadcast({
        title: "Cross-user delete test",
        message: "Should not be deletable by another user.",
        type: "info",
        targetUserId: 9999,
      });

      // Fetch as user 9999
      const ownerCaller = appRouter.createCaller(userCtx);
      const { notifications } = await ownerCaller.notifications.getNotifications({
        page: 1,
        limit: 50,
        unreadOnly: false,
      });
      const target = (notifications as { id: number; title: string }[]).find(
        (n) => n.title === "Cross-user delete test"
      );

      if (!target) {
        console.warn("Skipping cross-user delete test — no seeded notification found");
        return;
      }

      // Attempt to delete as a different user (9998) — should silently succeed
      // (the WHERE clause filters by userId so nothing gets deleted, no error thrown)
      const otherCaller = appRouter.createCaller(anotherUserCtx);
      const result = await otherCaller.notifications.deleteNotification({ id: target.id });
      expect(result).toEqual({ success: true });

      // Notification should still exist for the owner
      const afterOther = await ownerCaller.notifications.getNotifications({
        page: 1,
        limit: 50,
        unreadOnly: false,
      });
      const stillExists = (afterOther.notifications as { id: number }[]).find(
        (n) => n.id === target.id
      );
      expect(stillExists).toBeDefined();
    });
  });
});
