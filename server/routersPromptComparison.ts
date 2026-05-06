/**
 * tRPC routers for Prompt Comparison (Original vs AI-Rewritten)
 */

import { z } from 'zod';
import { router, protectedProcedure } from './_core/trpc';
import { TRPCError } from '@trpc/server';
import { invokeLLM } from './_core/llm';
import {
  createPromptComparison,
  getPromptComparison,
  getUserPromptComparisons,
  updatePromptComparisonWithRewrite,
  calculateComparisonMetrics,
  storeComparisonInsights,
  getComparisonByOriginalPublicId,
} from './dbPromptComparisons';
import { getQueryByPublicId, getDb } from './db';
import { promptComparisons } from '../drizzle/schema';
import { eq } from 'drizzle-orm';

export const promptComparisonRouter = router({
  /**
   * Create a new prompt comparison when user rewrites a prompt
   */
  createComparison: protectedProcedure
    .input(z.object({
      originalQueryPublicId: z.string(),
      rewrittenPrompt: z.string(),
      rewriteType: z.enum(['specific', 'concise', 'structured', 'professional']),
    }))
    .mutation(async ({ ctx, input }) => {
      // Get original query
      const originalQuery = await getQueryByPublicId(input.originalQueryPublicId);
      if (!originalQuery) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Original query not found' });
      }

      // Verify ownership
      if (originalQuery.userId !== ctx.user.id) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Not your query' });
      }

      // Create comparison record
      const publicId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      await createPromptComparison({
        publicId,
        userId: ctx.user.id,
        queryId: originalQuery.id,
        originalPrompt: originalQuery.prompt,
        originalPublicId: input.originalQueryPublicId,
        rewrittenPrompt: input.rewrittenPrompt,
        rewriteType: input.rewriteType,
        rewrittenPublicId: null,
      });

      return { success: true };
    }),

  /**
   * Link rewritten query to comparison after it's submitted
   */
  linkRewrittenQuery: protectedProcedure
    .input(z.object({
      originalPublicId: z.string(),
      rewrittenPublicId: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      // Get comparison
      const comparison = await getComparisonByOriginalPublicId(input.originalPublicId);
      if (!comparison) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Comparison not found' });
      }

      // Verify ownership
      if (comparison.userId !== ctx.user.id) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Not your comparison' });
      }

      // Get rewritten query
      const rewrittenQuery = await getQueryByPublicId(input.rewrittenPublicId);
      if (!rewrittenQuery) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Rewritten query not found' });
      }

      // Update comparison
      await updatePromptComparisonWithRewrite(
        comparison.id,
        input.rewrittenPublicId
      );

      // Get original query to check if both queries are complete
      const originalQuery = await getQueryByPublicId(input.originalPublicId);
      
      // If both queries are complete, automatically calculate metrics
      if (originalQuery?.status === 'completed' && rewrittenQuery.status === 'completed') {
        // Calculate metrics asynchronously (don't wait for it)
        calculateComparisonMetrics(comparison.id).catch(err => {
          console.error('Failed to auto-calculate metrics:', err);
        });
      }

      return { success: true };
    }),

  /**
   * Get comparison data with metrics
   */
  getComparison: protectedProcedure
    .input(z.object({
      originalPublicId: z.string(),
    }))
    .query(async ({ ctx, input }) => {
      // Try to find comparison by either originalPublicId OR rewrittenPublicId
      let comparison = await getComparisonByOriginalPublicId(input.originalPublicId);
      
      // If not found as original, try finding as rewritten
      if (!comparison) {
        const db = await getDb();
        if (db) {
          const result = await db.select().from(promptComparisons)
            .where(eq(promptComparisons.rewrittenPublicId, input.originalPublicId))
            .limit(1);
          comparison = result[0] || null;
        }
      }
      
      if (!comparison) {
        return null;
      }

      // Verify ownership (or admin)
      if (comparison.userId !== ctx.user.id && ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Not your comparison' });
      }

      // If rewritten query exists but metrics not calculated, calculate them
      if (comparison.rewrittenPublicId && !comparison.originalTokens) {
        await calculateComparisonMetrics(comparison.id);
        // Refetch with updated metrics by ID
        const updated = await getPromptComparison(comparison.id);
        return updated || comparison;
      }

      return comparison;
    }),

  /**
   * Generate AI insights for comparison
   */
  generateInsights: protectedProcedure
    .input(z.object({
      comparisonId: z.number(),
    }))
    .mutation(async ({ ctx, input }) => {
      const comparison = await getPromptComparison(input.comparisonId);
      
      if (!comparison) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Comparison not found' });
      }

      // Verify ownership
      if (comparison.userId !== ctx.user.id && ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Not your comparison' });
      }

      // Check if insights already generated
      if (comparison.insightsGenerated) {
        return {
          qualityImprovement: comparison.qualityImprovement,
          performanceAnalysis: comparison.performanceAnalysis,
          recommendations: comparison.recommendations,
        };
      }

      // Generate insights using AI
      const systemPrompt = `You are an expert at analyzing prompt quality and AI model performance. 
Compare the original prompt with the rewritten version and analyze the results.

Provide insights in three sections:
1. Quality Improvement: How did the rewrite affect response quality?
2. Performance Analysis: How did token usage, cost, and response time change?
3. Recommendation: Which prompt is better and why?

Be specific, data-driven, and actionable.`;

      const userPrompt = `Original Prompt:
"${comparison.originalPrompt}"

Rewritten Prompt (${comparison.rewriteType}):
"${comparison.rewrittenPrompt}"

Metrics:
- Original tokens: ${comparison.originalTokens || 'N/A'}
- Rewritten tokens: ${comparison.rewrittenTokens || 'N/A'}
- Tokens saved: ${(comparison.originalTokens && comparison.rewrittenTokens) ? (comparison.originalTokens - comparison.rewrittenTokens) : 0} (${(comparison.originalTokens && comparison.rewrittenTokens) ? Math.round(((comparison.originalTokens - comparison.rewrittenTokens) / comparison.originalTokens) * 100) : 0}%)

- Original cost: $${((comparison.originalCost || 0) / 1000000).toFixed(4)}
- Rewritten cost: $${((comparison.rewrittenCost || 0) / 1000000).toFixed(4)}
- Cost saved: $${((comparison.costSaved || 0) / 1000000).toFixed(4)}

- Original avg response time: ${comparison.originalAvgResponseTime || 'N/A'}ms
- Rewritten avg response time: ${comparison.rewrittenAvgResponseTime || 'N/A'}ms

Analyze these results and provide insights.`;

      try {
        const response = await invokeLLM({
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        });

        const content = response.choices[0]?.message?.content;
        const insights = typeof content === 'string' ? content : 'Unable to generate insights';

        // Parse insights into sections (simple split by numbered sections)
        const sections = insights.split(/\d+\.\s+/);
        const qualityImprovement = sections[1]?.trim() || insights;
        const performanceAnalysis = sections[2]?.trim() || '';
        const recommendation = sections[3]?.trim() || '';

        // Store insights
        await storeComparisonInsights(
          comparison.id,
          qualityImprovement,
          performanceAnalysis,
          recommendation
        );

        return {
          qualityImprovement,
          performanceAnalysis,
          recommendation,
        };
      } catch (error) {
        console.error('Failed to generate insights:', error);
        throw new TRPCError({ 
          code: 'INTERNAL_SERVER_ERROR', 
          message: 'Failed to generate insights' 
        });
      }
    }),

  /**
   * Get user's comparison history
   */
  getUserComparisons: protectedProcedure
    .input(z.object({
      limit: z.number().min(1).max(100).default(20),
    }))
    .query(async ({ ctx, input }) => {
      return await getUserPromptComparisons(ctx.user.id, input.limit);
    }),

  /**
   * Check if comparison exists for a query
   */
  checkComparison: protectedProcedure
    .input(z.object({
      publicId: z.string(),
    }))
    .query(async ({ ctx, input }) => {
      const comparison = await getComparisonByOriginalPublicId(input.publicId);
      return {
        exists: !!comparison,
        hasRewrittenQuery: !!comparison?.rewrittenPublicId,
        comparisonId: comparison?.id,
      };
    }),

  /**
   * Get historical trends data for rewrite performance
   */
  getTrendsData: protectedProcedure
    .input(z.object({
      rewriteType: z.enum(['specific', 'concise', 'structured', 'professional', 'all']).optional(),
      days: z.number().min(1).max(365).default(30),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database connection failed' });
      }
      
      // Calculate date threshold
      const dateThreshold = new Date();
      dateThreshold.setDate(dateThreshold.getDate() - input.days);
      
      // Build query
      let query = db
        .select({
          id: promptComparisons.id,
          rewriteType: promptComparisons.rewriteType,
          originalTokens: promptComparisons.originalTokens,
          rewrittenTokens: promptComparisons.rewrittenTokens,
          originalCost: promptComparisons.originalCost,
          rewrittenCost: promptComparisons.rewrittenCost,
          originalAvgResponseTime: promptComparisons.originalAvgResponseTime,
          rewrittenAvgResponseTime: promptComparisons.rewrittenAvgResponseTime,
          createdAt: promptComparisons.createdAt,
        })
        .from(promptComparisons)
        .where(eq(promptComparisons.userId, ctx.user.id));
      
      const results = await query;
      
      // Filter by date and rewrite type
      const filtered = results.filter(r => {
        const createdDate = new Date(r.createdAt);
        const matchesDate = createdDate >= dateThreshold;
        const matchesType = !input.rewriteType || input.rewriteType === 'all' || r.rewriteType === input.rewriteType;
        const hasMetrics = r.originalTokens !== null && r.rewrittenTokens !== null;
        return matchesDate && matchesType && hasMetrics;
      });
      
      // Group by rewrite type and calculate averages
      const groupedByType: Record<string, {
        count: number;
        avgTokenDiff: number;
        avgCostDiff: number;
        avgTimeDiff: number;
        dataPoints: Array<{
          date: string;
          tokenDiff: number;
          costDiff: number;
          timeDiff: number;
        }>;
      }> = {};
      
      filtered.forEach(item => {
        const type = item.rewriteType || 'unknown';
        if (!groupedByType[type]) {
          groupedByType[type] = {
            count: 0,
            avgTokenDiff: 0,
            avgCostDiff: 0,
            avgTimeDiff: 0,
            dataPoints: [],
          };
        }
        
        const tokenDiff = (item.rewrittenTokens || 0) - (item.originalTokens || 0);
        const costDiff = (item.rewrittenCost || 0) - (item.originalCost || 0);
        const timeDiff = (item.rewrittenAvgResponseTime || 0) - (item.originalAvgResponseTime || 0);
        
        groupedByType[type].count++;
        groupedByType[type].avgTokenDiff += tokenDiff;
        groupedByType[type].avgCostDiff += costDiff;
        groupedByType[type].avgTimeDiff += timeDiff;
        groupedByType[type].dataPoints.push({
          date: item.createdAt,
          tokenDiff,
          costDiff,
          timeDiff,
        });
      });
      
      // Calculate averages
      Object.keys(groupedByType).forEach(type => {
        const group = groupedByType[type];
        group.avgTokenDiff = group.avgTokenDiff / group.count;
        group.avgCostDiff = group.avgCostDiff / group.count;
        group.avgTimeDiff = group.avgTimeDiff / group.count;
      });
      
      return {
        totalComparisons: filtered.length,
        dateRange: {
          from: dateThreshold.toISOString(),
          to: new Date().toISOString(),
        },
        byType: groupedByType,
      };
    }),
});
