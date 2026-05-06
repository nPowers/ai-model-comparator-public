import { z } from "zod";
import { router, protectedProcedure } from "./_core/trpc";
import { getRateLimitStatus, RATE_LIMITS } from "./rateLimit";
import { getUserQueryCount } from "./db";

export const rateLimitRouter = router({
  // Get current rate limit status
  getStatus: protectedProcedure.query(async ({ ctx }) => {
    const status = await getRateLimitStatus(ctx.user.id, ctx.user.role);
    return status;
  }),

  // Get milestone achievements based on total query count
  getMilestones: protectedProcedure.query(async ({ ctx }) => {
    const totalQueries = await getUserQueryCount(ctx.user.id);
    const MILESTONES = [
      { id: 'first_query', label: 'First Query', threshold: 1, icon: '🚀' },
      { id: 'five_queries', label: '5 Queries', threshold: 5, icon: '⚡' },
      { id: 'ten_queries', label: '10 Queries', threshold: 10, icon: '🔥' },
      { id: 'twenty_five_queries', label: '25 Queries', threshold: 25, icon: '🏆' },
      { id: 'fifty_queries', label: '50 Queries', threshold: 50, icon: '💎' },
      { id: 'hundred_queries', label: '100 Queries', threshold: 100, icon: '🌟' },
    ];
    return {
      totalQueries,
      milestones: MILESTONES.map(m => ({
        ...m,
        achieved: totalQueries >= m.threshold,
        progress: Math.min(100, Math.round((totalQueries / m.threshold) * 100)),
      })),
    };
  }),

  // Get rate limit configuration
  getLimits: protectedProcedure.query(async ({ ctx }) => {
    const limit = RATE_LIMITS[ctx.user.role as keyof typeof RATE_LIMITS] || RATE_LIMITS.trial;
    return {
      role: ctx.user.role,
      limit,
      unlimited: limit === -1,
    };
  }),
});
