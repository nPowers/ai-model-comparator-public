/**
 * tRPC routers for Prompt Quality Analyzer (Pro feature)
 */

import { z } from 'zod';
import { router, protectedProcedure } from './_core/trpc';
import { TRPCError } from '@trpc/server';
import { analyzePrompt } from './promptAnalyzer';
import { rewritePrompt, getQuickSuggestions, getTemplateRecommendations } from './promptRewriter';

// Pro-only procedure (pro and mega users)
const proProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role === 'trial') {
    throw new TRPCError({ 
      code: 'FORBIDDEN', 
      message: 'Upgrade to Pro to access Prompt Quality Analyzer' 
    });
  }
  return next({ ctx });
});

export const promptAnalyzerRouter = router({
  /**
   * Analyze prompt quality
   */
  analyze: proProcedure
    .input(z.object({ prompt: z.string() }))
    .query(async ({ input }) => {
      const score = analyzePrompt(input.prompt);
      const quickSuggestions = getQuickSuggestions(input.prompt, score);
      const templates = getTemplateRecommendations(score.detectedIntent);

      return {
        score,
        quickSuggestions,
        templates,
      };
    }),

  /**
   * Rewrite prompt with AI
   */
  rewrite: proProcedure
    .input(z.object({ prompt: z.string() }))
    .mutation(async ({ input }) => {
      return rewritePrompt(input.prompt);
    }),

  /**
   * Check if user has access to analyzer
   */
  checkAccess: protectedProcedure.query(({ ctx }) => {
    return {
      hasAccess: ctx.user.role !== 'trial',
      role: ctx.user.role,
    };
  }),
});
