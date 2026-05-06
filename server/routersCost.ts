import { z } from 'zod';
import { protectedProcedure, router } from './_core/trpc';
import { getUserSpending, checkBudgetAlert } from './costTracking';

// Default monthly budgets by role
const ROLE_BUDGETS = {
  trial: 5.00,    // $5/month
  pro: 50.00,     // $50/month
  mega: 500.00,   // $500/month
  admin: 999999,  // Unlimited
};

export const costRouter = router({
  getSpending: protectedProcedure
    .input(z.object({
      timeRange: z.enum(['week', 'month', 'year']).default('month'),
    }))
    .query(async ({ ctx, input }) => {
      const now = new Date();
      let startDate: Date;
      
      switch (input.timeRange) {
        case 'week':
          startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          break;
        case 'month':
          startDate = new Date(now.getFullYear(), now.getMonth(), 1);
          break;
        case 'year':
          startDate = new Date(now.getFullYear(), 0, 1);
          break;
      }

      return getUserSpending(ctx.user.id, startDate, now);
    }),

  checkBudget: protectedProcedure
    .query(async ({ ctx }) => {
      const monthlyBudget = ROLE_BUDGETS[ctx.user.role as keyof typeof ROLE_BUDGETS] || ROLE_BUDGETS.trial;
      return checkBudgetAlert(ctx.user.id, monthlyBudget);
    }),

  getQueryCost: protectedProcedure
    .input(z.object({
      queryId: z.number(),
    }))
    .query(async ({ input }) => {
      const { calculateQueryCost } = await import('./costTracking');
      return calculateQueryCost(input.queryId);
    }),
});
