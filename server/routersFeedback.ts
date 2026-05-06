import { z } from "zod";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import * as db from "./db";
import { userFeedback, users } from "../drizzle/schema";
import { notifyOwner } from "./_core/notification";
import { eq, desc, and, or, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";

// Admin-only procedure
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== 'admin') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Admin access required' });
  }
  return next({ ctx });
});

export const feedbackRouter = router({
  submit: publicProcedure
    .input(
      z.object({
        feedbackType: z.enum(["suggestion", "bug", "feature", "other"]),
        message: z.string().min(1).max(5000),
        email: z.string().email().optional(),
        page: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      // Get user agent from request context
      const userAgent = ctx.req?.headers?.["user-agent"] || undefined;

      // Insert feedback into database
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection not available");
      }

      const result = await database
        .insert(userFeedback)
        .values({
          userId: ctx.user?.id || null,
          email: input.email || null,
          feedbackType: input.feedbackType,
          message: input.message,
          page: input.page || null,
          userAgent: userAgent || null,
          status: "new",
        });

      // Send notification to admin
      const userName = ctx.user?.name || "Anonymous user";
      const userEmail = input.email || ctx.user?.email || "No email provided";
      const feedbackTypeLabel = {
        suggestion: "Suggestion",
        bug: "Bug Report",
        feature: "Feature Request",
        other: "Other Feedback",
      }[input.feedbackType];

      await notifyOwner({
        title: `New ${feedbackTypeLabel} from ${userName}`,
        content: `**From:** ${userName} (${userEmail})
**Type:** ${feedbackTypeLabel}
**Page:** ${input.page || "Unknown"}

**Message:**
${input.message}

---
View in Admin Dashboard: /admin (Feedback tab)`,
      });

      return {
        success: true,
      };
    }),

  // Admin endpoints
  getAllFeedback: adminProcedure
    .input(
      z.object({
        status: z.enum(["all", "new", "reviewed", "resolved", "closed"]).optional(),
        feedbackType: z.enum(["all", "suggestion", "bug", "feature", "other"]).optional(),
        limit: z.number().min(1).max(100).default(50),
        offset: z.number().min(0).default(0),
      })
    )
    .query(async ({ input }) => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection not available");
      }

      // Build where conditions
      const conditions = [];
      if (input.status && input.status !== "all") {
        conditions.push(eq(userFeedback.status, input.status));
      }
      if (input.feedbackType && input.feedbackType !== "all") {
        conditions.push(eq(userFeedback.feedbackType, input.feedbackType));
      }

      // Get feedback with user info
      const feedbackList = await database
        .select({
          id: userFeedback.id,
          userId: userFeedback.userId,
          userName: users.name,
          userEmail: users.email,
          submittedEmail: userFeedback.email,
          feedbackType: userFeedback.feedbackType,
          message: userFeedback.message,
          page: userFeedback.page,
          status: userFeedback.status,
          adminNotes: userFeedback.adminNotes,
          createdAt: userFeedback.createdAt,
        })
        .from(userFeedback)
        .leftJoin(users, eq(userFeedback.userId, users.id))
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(userFeedback.createdAt))
        .limit(input.limit)
        .offset(input.offset);

      // Get total count
      const [countResult] = await database
        .select({ count: sql<number>`count(*)` })
        .from(userFeedback)
        .where(conditions.length > 0 ? and(...conditions) : undefined);

      return {
        feedback: feedbackList,
        total: Number(countResult?.count || 0),
      };
    }),

  updateFeedbackStatus: adminProcedure
    .input(
      z.object({
        feedbackId: z.number(),
        status: z.enum(["new", "reviewed", "resolved", "closed"]),
      })
    )
    .mutation(async ({ input }) => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection not available");
      }

      await database
        .update(userFeedback)
        .set({ status: input.status })
        .where(eq(userFeedback.id, input.feedbackId));

      return { success: true };
    }),

  updateAdminNotes: adminProcedure
    .input(
      z.object({
        feedbackId: z.number(),
        adminNotes: z.string().max(5000),
      })
    )
    .mutation(async ({ input }) => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection not available");
      }

      await database
        .update(userFeedback)
        .set({ adminNotes: input.adminNotes })
        .where(eq(userFeedback.id, input.feedbackId));

      return { success: true };
    }),

  getFeedbackStats: adminProcedure.query(async () => {
    const database = await db.getDb();
    if (!database) {
      throw new Error("Database connection not available");
    }

    const [stats] = await database
      .select({
        total: sql<number>`count(*)`,
        newCount: sql<number>`sum(case when ${userFeedback.status} = 'new' then 1 else 0 end)`,
        reviewedCount: sql<number>`sum(case when ${userFeedback.status} = 'reviewed' then 1 else 0 end)`,
        resolvedCount: sql<number>`sum(case when ${userFeedback.status} = 'resolved' then 1 else 0 end)`,
        closedCount: sql<number>`sum(case when ${userFeedback.status} = 'closed' then 1 else 0 end)`,
        suggestionCount: sql<number>`sum(case when ${userFeedback.feedbackType} = 'suggestion' then 1 else 0 end)`,
        bugCount: sql<number>`sum(case when ${userFeedback.feedbackType} = 'bug' then 1 else 0 end)`,
        featureCount: sql<number>`sum(case when ${userFeedback.feedbackType} = 'feature' then 1 else 0 end)`,
        otherCount: sql<number>`sum(case when ${userFeedback.feedbackType} = 'other' then 1 else 0 end)`,
      })
      .from(userFeedback);

    return {
      total: Number(stats?.total || 0),
      byStatus: {
        new: Number(stats?.newCount || 0),
        reviewed: Number(stats?.reviewedCount || 0),
        resolved: Number(stats?.resolvedCount || 0),
        closed: Number(stats?.closedCount || 0),
      },
      byType: {
        suggestion: Number(stats?.suggestionCount || 0),
        bug: Number(stats?.bugCount || 0),
        feature: Number(stats?.featureCount || 0),
        other: Number(stats?.otherCount || 0),
      },
    };
  }),
});
