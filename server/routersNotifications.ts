import { z } from "zod";
import { eq, and, desc, sql, inArray, like, or } from "drizzle-orm";
import { router, protectedProcedure } from "./_core/trpc";
import * as db from "./db";
import { notifications, users } from "../drizzle/schema";
import { TRPCError } from "@trpc/server";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function nowUtc() {
  return new Date().toISOString().slice(0, 19).replace("T", " ");
}

const NOTIF_TYPE = z.enum([
  "info",
  "success",
  "warning",
  "error",
  "feature",
  "billing",
  "system",
]);

type NotifType = z.infer<typeof NOTIF_TYPE>;

// ─── Router ───────────────────────────────────────────────────────────────────

export const notificationsRouter = router({
  /**
   * Get paginated notifications for the current user.
   * Returns newest first.
   */
  getNotifications: protectedProcedure
    .input(
      z.object({
        page: z.number().int().min(1).default(1),
        limit: z.number().int().min(1).max(50).default(20),
        unreadOnly: z.boolean().default(false),
      })
    )
    .query(async ({ ctx, input }) => {
      const { page, limit, unreadOnly } = input;
      const offset = (page - 1) * limit;
      const database = await db.getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });

      const conditions = [eq(notifications.userId, ctx.user.id)];
      if (unreadOnly) {
        conditions.push(eq(notifications.isRead, 0));
      }

      const [rows, countRows] = await Promise.all([
        database
          .select()
          .from(notifications)
          .where(and(...conditions))
          .orderBy(desc(notifications.createdAt))
          .limit(limit)
          .offset(offset),
        database
          .select({ count: sql<number>`COUNT(*)` })
          .from(notifications)
          .where(and(...conditions)),
      ]);

      const total = Number(countRows[0]?.count ?? 0);

      return {
        notifications: rows,
        total,
        page,
        totalPages: Math.ceil(total / limit),
      };
    }),

  /**
   * Get the unread notification count for the current user.
   * Lightweight — polled periodically by the bell icon.
   */
  getUnreadCount: protectedProcedure.query(async ({ ctx }) => {
    const database = await db.getDb();
    if (!database) return { count: 0 };

    const [row] = await database
      .select({ count: sql<number>`COUNT(*)` })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, ctx.user.id),
          eq(notifications.isRead, 0)
        )
      );
    return { count: Number(row?.count ?? 0) };
  }),

  /**
   * Mark one or more notifications as read.
   */
  markRead: protectedProcedure
    .input(z.object({ ids: z.array(z.number().int()).min(1) }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });

      await database
        .update(notifications)
        .set({ isRead: 1, readAt: nowUtc() })
        .where(
          and(
            eq(notifications.userId, ctx.user.id),
            inArray(notifications.id, input.ids)
          )
        );
      return { success: true };
    }),

  /**
   * Mark all notifications as read for the current user.
   */
  markAllRead: protectedProcedure.mutation(async ({ ctx }) => {
    const database = await db.getDb();
    if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });

    await database
      .update(notifications)
      .set({ isRead: 1, readAt: nowUtc() })
      .where(
        and(
          eq(notifications.userId, ctx.user.id),
          eq(notifications.isRead, 0)
        )
      );
    return { success: true };
  }),

  /**
   * Delete a notification (user-initiated dismiss).
   */
  deleteNotification: protectedProcedure
    .input(z.object({ id: z.number().int() }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });

      await database
        .delete(notifications)
        .where(
          and(
            eq(notifications.id, input.id),
            eq(notifications.userId, ctx.user.id)
          )
        );
      return { success: true };
    }),

  // ─── Admin procedures ────────────────────────────────────────────────────────

  /**
   * Admin: search users by name or email for the "Send to User" autocomplete.
   */
  adminSearchUsers: protectedProcedure
    .input(z.object({ query: z.string().min(1).max(100) }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Admin access required" });
      }
      const database = await db.getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });

      const q = `%${input.query}%`;
      const rows = await database
        .select({ id: users.id, name: users.name, email: users.email, role: users.role })
        .from(users)
        .where(
          or(
            like(users.name, q),
            like(users.email, q)
          )
        )
        .limit(10);

      return rows;
    }),

  /**
   * Admin: broadcast a notification to all users, a specific user, or users of a specific tier.
   * Requires admin role.
   */
  adminBroadcast: protectedProcedure
    .input(
      z.object({
        title: z.string().min(1).max(255),
        message: z.string().min(1),
        type: NOTIF_TYPE.default("info"),
        actionUrl: z.string().url().optional(),
        targetUserId: z.number().int().optional(),
        targetTier: z.enum(["trial", "pro", "mega"]).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Admin access required" });
      }

      const database = await db.getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });

      const now = nowUtc();
      const baseValues = {
        type: input.type as NotifType,
        title: input.title,
        message: input.message,
        actionUrl: input.actionUrl ?? null,
        isRead: 0 as const,
        createdAt: now,
      };

      // ── Single user ──────────────────────────────────────────────────────────
      if (input.targetUserId) {
        await database.insert(notifications).values({
          ...baseValues,
          userId: input.targetUserId,
        });
        return { sent: 1, target: "user" as const };
      }

      // ── Tier-targeted or broadcast to all ────────────────────────────────────
      let targetUsers: { id: number }[];
      if (input.targetTier) {
        targetUsers = await database
          .select({ id: users.id })
          .from(users)
          .where(eq(users.role, input.targetTier));
      } else {
        targetUsers = await database.select({ id: users.id }).from(users);
      }

      if (targetUsers.length === 0) return { sent: 0, target: (input.targetTier ?? "all") as string };

      const batchSize = 500;
      let sent = 0;
      for (let i = 0; i < targetUsers.length; i += batchSize) {
        const batch = targetUsers.slice(i, i + batchSize);
        await database.insert(notifications).values(
          batch.map((u: { id: number }) => ({ ...baseValues, userId: u.id }))
        );
        sent += batch.length;
      }

      return { sent, target: (input.targetTier ?? "all") as string };
    }),

  /**
   * Admin: get the 20 most recent distinct notifications sent (one row per unique
   * title+message+createdAt combination, ordered newest first).
   */
  adminGetRecentBroadcasts: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Admin access required" });
    }
    const database = await db.getDb();
    if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });

    const rows = await database
      .select({
        title: notifications.title,
        message: notifications.message,
        type: notifications.type,
        actionUrl: notifications.actionUrl,
        createdAt: notifications.createdAt,
        recipientCount: sql<number>`COUNT(*)`,
      })
      .from(notifications)
      .groupBy(
        notifications.title,
        notifications.message,
        notifications.type,
        notifications.actionUrl,
        notifications.createdAt
      )
      .orderBy(desc(notifications.createdAt))
      .limit(20);

    return rows;
  }),
});
