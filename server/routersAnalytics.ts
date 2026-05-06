import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "./_core/trpc";
import * as db from "./db";
import { users, queries } from "../drizzle/schema";
import { sql, and, gte, lte, eq, count } from "drizzle-orm";

// Admin-only procedure
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== 'admin') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Admin access required' });
  }
  return next({ ctx });
});

export const analyticsRouter = router({
  // Get email verification metrics
  getVerificationMetrics: adminProcedure
    .input(z.object({
      startDate: z.string().optional(),
      endDate: z.string().optional(),
    }))
    .query(async ({ input }) => {
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      const { startDate, endDate } = input;
      
      // Build date filter
      const dateFilter = startDate && endDate
        ? and(
            gte(users.createdAt, startDate),
            lte(users.createdAt, endDate)
          )
        : undefined;

      // Total users in date range
      const [totalUsersResult] = await dbInstance
        .select({ count: count() })
        .from(users)
        .where(dateFilter);
      const totalUsers = totalUsersResult?.count || 0;

      // Verified users
      const [verifiedUsersResult] = await dbInstance
        .select({ count: count() })
        .from(users)
        .where(
          dateFilter
            ? and(dateFilter, eq(users.emailVerified, 1))
            : eq(users.emailVerified, 1)
        );
      const verifiedUsers = verifiedUsersResult?.count || 0;

      // Users who received reminders
      const [reminderssentResult] = await dbInstance
        .select({ count: count() })
        .from(users)
        .where(
          dateFilter
            ? and(dateFilter, sql`${users.lastVerificationReminderSent} IS NOT NULL`)
            : sql`${users.lastVerificationReminderSent} IS NOT NULL`
        );
      const remindersSent = reminderssentResult?.count || 0;

      // Users verified after receiving reminder
      const [verifiedAfterReminderResult] = await dbInstance
        .select({ count: count() })
        .from(users)
        .where(
          dateFilter
            ? and(
                dateFilter,
                eq(users.emailVerified, 1),
                sql`${users.lastVerificationReminderSent} IS NOT NULL`,
                sql`${users.emailVerifiedAt} > ${users.lastVerificationReminderSent}`
              )
            : and(
                eq(users.emailVerified, 1),
                sql`${users.lastVerificationReminderSent} IS NOT NULL`,
                sql`${users.emailVerifiedAt} > ${users.lastVerificationReminderSent}`
              )
        );
      const verifiedAfterReminder = verifiedAfterReminderResult?.count || 0;

      // Calculate average time to verify (in hours)
      const verifiedUsersWithTime = await dbInstance
        .select({
          createdAt: users.createdAt,
          emailVerifiedAt: users.emailVerifiedAt,
        })
        .from(users)
        .where(
          dateFilter
            ? and(dateFilter, eq(users.emailVerified, 1), sql`${users.emailVerifiedAt} IS NOT NULL`)
            : and(eq(users.emailVerified, 1), sql`${users.emailVerifiedAt} IS NOT NULL`)
        );

      let avgTimeToVerifyHours = 0;
      if (verifiedUsersWithTime.length > 0) {
        const totalHours = verifiedUsersWithTime.reduce((sum, user) => {
          if (user.createdAt && user.emailVerifiedAt) {
            const created = new Date(user.createdAt).getTime();
            const verified = new Date(user.emailVerifiedAt).getTime();
            return sum + (verified - created) / (1000 * 60 * 60); // Convert ms to hours
          }
          return sum;
        }, 0);
        avgTimeToVerifyHours = totalHours / verifiedUsersWithTime.length;
      }

      return {
        totalUsers,
        verifiedUsers,
        unverifiedUsers: totalUsers - verifiedUsers,
        verificationRate: totalUsers > 0 ? (verifiedUsers / totalUsers) * 100 : 0,
        remindersSent,
        verifiedAfterReminder,
        reminderEffectiveness: remindersSent > 0 ? (verifiedAfterReminder / remindersSent) * 100 : 0,
        avgTimeToVerifyHours: Math.round(avgTimeToVerifyHours * 10) / 10, // Round to 1 decimal
      };
    }),

  // Get user signup trends (daily counts)
  getUserSignupTrends: adminProcedure
    .input(z.object({
      startDate: z.string(),
      endDate: z.string(),
    }))
    .query(async ({ input }) => {
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      const { startDate, endDate } = input;

      // Group by date and count signups
      const signupTrends = await dbInstance
        .select({
          date: sql<string>`DATE(${users.createdAt})`,
          count: count(),
        })
        .from(users)
        .where(
          and(
            gte(users.createdAt, startDate),
            lte(users.createdAt, endDate)
          )
        )
        .groupBy(sql`DATE(${users.createdAt})`)
        .orderBy(sql`DATE(${users.createdAt})`);

      return signupTrends;
    }),

  // Get user engagement metrics
  getUserEngagementMetrics: adminProcedure
    .input(z.object({
      startDate: z.string().optional(),
      endDate: z.string().optional(),
    }))
    .query(async ({ input }) => {
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      const { startDate, endDate } = input;

      // Build date filter for queries
      const dateFilter = startDate && endDate
        ? and(
            gte(queries.createdAt, startDate),
            lte(queries.createdAt, endDate)
          )
        : undefined;

      // Total queries in date range
      const [totalQueriesResult] = await dbInstance
        .select({ count: count() })
        .from(queries)
        .where(dateFilter);
      const totalQueries = totalQueriesResult?.count || 0;

      // Active users (users who made at least one query)
      const activeUsersResult = await dbInstance
        .selectDistinct({ userId: queries.userId })
        .from(queries)
        .where(dateFilter);
      const activeUsers = activeUsersResult.length;

      // Queries per day trend
      const queriesPerDay = await dbInstance
        .select({
          date: sql<string>`DATE(${queries.createdAt})`,
          count: count(),
        })
        .from(queries)
        .where(dateFilter)
        .groupBy(sql`DATE(${queries.createdAt})`)
        .orderBy(sql`DATE(${queries.createdAt})`);

      return {
        totalQueries,
        activeUsers,
        avgQueriesPerUser: activeUsers > 0 ? Math.round((totalQueries / activeUsers) * 10) / 10 : 0,
        queriesPerDay,
      };
    }),

  // Get user's query usage history
  getUsageHistory: protectedProcedure
    .input(z.object({
      days: z.number().min(1).max(365).default(30),
    }))
    .query(async ({ ctx, input }) => {
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      const { days } = input;
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);

      // Get daily query counts for the user
      const dailyUsage = await dbInstance
        .select({
          date: sql<string>`DATE(${queries.createdAt})`,
          count: count(),
        })
        .from(queries)
        .where(
          and(
            eq(queries.userId, ctx.user.id),
            gte(queries.createdAt, startDate.toISOString())
          )
        )
        .groupBy(sql`DATE(${queries.createdAt})`)
        .orderBy(sql`DATE(${queries.createdAt})`);

      // Fill in missing dates with zero counts
      const filledData: { date: string; count: number }[] = [];
      const currentDate = new Date(startDate);
      const today = new Date();

      while (currentDate <= today) {
        const dateStr = currentDate.toISOString().split('T')[0];
        const existing = dailyUsage.find(d => d.date === dateStr);
        filledData.push({
          date: dateStr,
          count: existing?.count || 0,
        });
        currentDate.setDate(currentDate.getDate() + 1);
      }

      // Calculate statistics
      const totalQueries = filledData.reduce((sum, d) => sum + d.count, 0);
      const avgPerDay = totalQueries / days;
      const maxPerDay = Math.max(...filledData.map(d => d.count));

      return {
        dailyUsage: filledData,
        stats: {
          totalQueries,
          avgPerDay: Math.round(avgPerDay * 10) / 10,
          maxPerDay,
          daysTracked: days,
        },
      };
    }),

  // Get verification status distribution
  getVerificationDistribution: adminProcedure
    .query(async () => {
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      const [verifiedCount] = await dbInstance
        .select({ count: count() })
        .from(users)
        .where(eq(users.emailVerified, 1));

      const [unverifiedCount] = await dbInstance
        .select({ count: count() })
        .from(users)
        .where(eq(users.emailVerified, 0));

      return [
        { name: 'Verified', value: verifiedCount?.count || 0 },
        { name: 'Unverified', value: unverifiedCount?.count || 0 },
      ];
    }),
});
