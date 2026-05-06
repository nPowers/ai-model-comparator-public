import { z } from "zod";
import { eq, desc, and } from "drizzle-orm";
import { router, publicProcedure, protectedProcedure } from "./_core/trpc";
import * as db from "./db";
import { changelog, notifications, users } from "../drizzle/schema";
import { TRPCError } from "@trpc/server";

const NOTIFY_TIER = z.enum(["all", "trial", "pro", "mega"]).optional();

/**
 * Broadcast an in-app notification to users about a new changelog entry.
 */
async function broadcastChangelogNotification(
  database: Awaited<ReturnType<typeof db.getDb>>,
  title: string,
  version: string,
  tier?: "all" | "trial" | "pro" | "mega"
) {
  if (!database) return 0;
  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  const baseValues = {
    type: "feature" as const,
    title: `What's New: ${version}`,
    message: title,
    actionUrl: "/changelog",
    isRead: 0 as const,
    createdAt: now,
  };
  let targetUsers: { id: number }[];
  if (tier && tier !== "all") {
    targetUsers = await database.select({ id: users.id }).from(users).where(eq(users.role, tier));
  } else {
    targetUsers = await database.select({ id: users.id }).from(users);
  }
  if (targetUsers.length === 0) return 0;
  const batchSize = 500;
  let sent = 0;
  for (let i = 0; i < targetUsers.length; i += batchSize) {
    const batch = targetUsers.slice(i, i + batchSize);
    await database.insert(notifications).values(
      batch.map((u: { id: number }) => ({ ...baseValues, userId: u.id }))
    );
    sent += batch.length;
  }
  return sent;
}

function nowUtc() {
  return new Date().toISOString().slice(0, 19).replace("T", " ");
}

const CATEGORY = z.enum([
  "new-feature",
  "improvement",
  "bugfix",
  "security",
  "performance",
  "breaking",
]);

export const changelogRouter = router({
  /**
   * Public: list all published changelog entries, newest first.
   */
  list: publicProcedure
    .input(
      z.object({
        limit: z.number().int().min(1).max(100).default(50),
      }).optional()
    )
    .query(async ({ input }) => {
      const database = await db.getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });

      const rows = await database
        .select()
        .from(changelog)
        .where(eq(changelog.isPublished, 1))
        .orderBy(desc(changelog.publishedAt), desc(changelog.createdAt))
        .limit(input?.limit ?? 50);

      return rows;
    }),

  /**
   * Admin: list all entries (published + draft), newest first.
   */
  adminList: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Admin access required" });
    }
    const database = await db.getDb();
    if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });

    return database
      .select()
      .from(changelog)
      .orderBy(desc(changelog.createdAt))
      .limit(200);
  }),

  /**
   * Admin: create a new changelog entry (starts as draft).
   * If notifyUsers is true and publish is true, broadcasts an in-app notification.
   */
  adminCreate: protectedProcedure
    .input(
      z.object({
        version: z.string().min(1).max(20),
        title: z.string().min(1).max(255),
        body: z.string().min(1),
        category: CATEGORY,
        publish: z.boolean().default(false),
        notifyUsers: z.boolean().default(false),
        notifyTier: NOTIFY_TIER,
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Admin access required" });
      }
      const database = await db.getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });

      const now = nowUtc();
      await database.insert(changelog).values({
        version: input.version,
        title: input.title,
        body: input.body,
        category: input.category,
        isPublished: input.publish ? 1 : 0,
        publishedAt: input.publish ? now : null,
        createdAt: now,
        updatedAt: now,
      });

      let notified = 0;
      if (input.publish && input.notifyUsers) {
        notified = await broadcastChangelogNotification(
          database,
          input.title,
          input.version,
          input.notifyTier ?? "all"
        );
      }

      return { success: true, notified };
    }),

  /**
   * Admin: update an existing changelog entry.
   * If notifyUsers is true, broadcasts an in-app notification immediately.
   */
  adminUpdate: protectedProcedure
    .input(
      z.object({
        id: z.number().int(),
        version: z.string().min(1).max(20),
        title: z.string().min(1).max(255),
        body: z.string().min(1),
        category: CATEGORY,
        notifyUsers: z.boolean().default(false),
        notifyTier: NOTIFY_TIER,
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Admin access required" });
      }
      const database = await db.getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });

      await database
        .update(changelog)
        .set({
          version: input.version,
          title: input.title,
          body: input.body,
          category: input.category,
          updatedAt: nowUtc(),
        })
        .where(eq(changelog.id, input.id));

      let notified = 0;
      if (input.notifyUsers) {
        notified = await broadcastChangelogNotification(
          database,
          input.title,
          input.version,
          input.notifyTier ?? "all"
        );
      }

      return { success: true, notified };
    }),

  /**
   * Admin: toggle published state of an entry.
   */
  adminTogglePublish: protectedProcedure
    .input(z.object({ id: z.number().int(), publish: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Admin access required" });
      }
      const database = await db.getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });

      const now = nowUtc();
      await database
        .update(changelog)
        .set({
          isPublished: input.publish ? 1 : 0,
          publishedAt: input.publish ? now : null,
          updatedAt: now,
        })
        .where(eq(changelog.id, input.id));

      return { success: true };
    }),

  /**
   * Admin: delete a changelog entry.
   */
  adminDelete: protectedProcedure
    .input(z.object({ id: z.number().int() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Admin access required" });
      }
      const database = await db.getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });

      await database.delete(changelog).where(eq(changelog.id, input.id));
      return { success: true };
    }),
});
