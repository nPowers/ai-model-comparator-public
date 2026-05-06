/**
 * Database helpers for prompt comparisons
 */

import { getDb } from './db';
import { promptComparisons, queries, responses, type InsertPromptComparison } from '../drizzle/schema';
import { desc, eq, and, isNull } from 'drizzle-orm';

/**
 * Create a new prompt comparison record
 */
export async function createPromptComparison(data: InsertPromptComparison) {
  try {
    const db = await getDb();
    if (!db) return null;
    
    await db.insert(promptComparisons).values(data);
    return true;
  } catch (error) {
    console.error('Failed to create prompt comparison:', error);
    return null;
  }
}

/**
 * Get prompt comparison by ID
 */
export async function getPromptComparison(id: number) {
  try {
    const db = await getDb();
    if (!db) return null;
    
    const [comparison] = await db
      .select()
      .from(promptComparisons)
      .where(eq(promptComparisons.id, id));
    
    return comparison || null;
  } catch (error) {
    console.error('Failed to fetch prompt comparison:', error);
    return null;
  }
}

/**
 * Get user's prompt comparisons
 */
export async function getUserPromptComparisons(userId: number, limit = 50) {
  try {
    const db = await getDb();
    if (!db) return [];
    
    return await db
      .select()
      .from(promptComparisons)
      .where(eq(promptComparisons.userId, userId))
      .orderBy(desc(promptComparisons.createdAt))
      .limit(limit);
  } catch (error) {
    console.error('Failed to fetch user prompt comparisons:', error);
    return [];
  }
}

/**
 * Update prompt comparison with rewritten query results
 */
export async function updatePromptComparisonWithRewrite(
  comparisonId: number,
  rewrittenPublicId: string
) {
  try {
    const db = await getDb();
    if (!db) return false;
    
    await db
      .update(promptComparisons)
      .set({
        rewrittenPublicId,
      })
      .where(eq(promptComparisons.id, comparisonId));
    
    return true;
  } catch (error) {
    console.error('Failed to update prompt comparison:', error);
    return false;
  }
}

/**
 * Calculate and store comparison metrics
 */
export async function calculateComparisonMetrics(comparisonId: number) {
  try {
    const db = await getDb();
    if (!db) return false;
    
    // Get the comparison record
    const [comparison] = await db
      .select()
      .from(promptComparisons)
      .where(eq(promptComparisons.id, comparisonId));
    
    if (!comparison || !comparison.rewrittenPublicId || !comparison.originalPublicId) {
      return false;
    }

    // Get original and rewritten queries
    const [originalQuery] = await db
      .select()
      .from(queries)
      .where(eq(queries.publicId, comparison.originalPublicId));

    const [rewrittenQuery] = await db
      .select()
      .from(queries)
      .where(eq(queries.publicId, comparison.rewrittenPublicId));
    
    if (!originalQuery || !rewrittenQuery) {
      return false;
    }
    
    // Get original query responses
    const originalResponses = await db
      .select()
      .from(responses)
      .where(eq(responses.queryId, originalQuery.id));
    
    // Get rewritten query responses
    const rewrittenResponses = await db
      .select()
      .from(responses)
      .where(eq(responses.queryId, rewrittenQuery.id));
    
    // Calculate metrics
    const originalTokens = originalResponses.reduce((sum, r) => sum + (r.tokenCount || 0), 0);
    const rewrittenTokens = rewrittenResponses.reduce((sum, r) => sum + (r.tokenCount || 0), 0);
    const tokensSaved = originalTokens - rewrittenTokens;
    
    const originalCost = originalResponses.reduce((sum, r) => sum + (r.estimatedCost || 0), 0);
    const rewrittenCost = rewrittenResponses.reduce((sum, r) => sum + (r.estimatedCost || 0), 0);
    const costSaved = originalCost - rewrittenCost;
    
    const originalAvgTime = originalResponses.reduce((sum, r) => sum + (r.durationMs || 0), 0) / originalResponses.length;
    const rewrittenAvgTime = rewrittenResponses.reduce((sum, r) => sum + (r.durationMs || 0), 0) / rewrittenResponses.length;
    
    // Update comparison with metrics
    await db
      .update(promptComparisons)
      .set({
        originalTokens,
        rewrittenTokens,
        originalCost: Math.round(originalCost * 1000000), // Store as micro-dollars
        rewrittenCost: Math.round(rewrittenCost * 1000000),
        costSaved: Math.round(costSaved * 1000000),
        originalAvgResponseTime: Math.round(originalAvgTime),
        rewrittenAvgResponseTime: Math.round(rewrittenAvgTime),
      })
      .where(eq(promptComparisons.id, comparisonId));
    
    return true;
  } catch (error) {
    console.error('Failed to calculate comparison metrics:', error);
    return false;
  }
}

/**
 * Store AI-generated insights for comparison
 */
export async function storeComparisonInsights(
  comparisonId: number,
  qualityImprovement: string,
  performanceAnalysis: string,
  recommendation: string
) {
  try {
    const db = await getDb();
    if (!db) return false;
    
    await db
      .update(promptComparisons)
      .set({
        insightsGenerated: 1,
        qualityImprovement,
        performanceAnalysis,
        recommendations: recommendation,
      })
      .where(eq(promptComparisons.id, comparisonId));
    
    return true;
  } catch (error) {
    console.error('Failed to store comparison insights:', error);
    return false;
  }
}

/**
 * Get comparison by original query public ID
 */
export async function getComparisonByOriginalPublicId(publicId: string) {
  try {
    const db = await getDb();
    if (!db) return null;
    
    const [comparison] = await db
      .select()
      .from(promptComparisons)
      .where(eq(promptComparisons.originalPublicId, publicId));
    
    return comparison || null;
  } catch (error) {
    console.error('Failed to fetch comparison by public ID:', error);
    return null;
  }
}

/**
 * Check and calculate metrics for comparisons where both queries are complete
 * but metrics haven't been calculated yet
 */
export async function autoCalculatePendingMetrics() {
  try {
    const db = await getDb();
    if (!db) return 0;
    
    // Find comparisons that have both queries linked but no metrics
    // Note: originalTokens being null or 0 means metrics haven't been calculated
    const allComparisons = await db
      .select()
      .from(promptComparisons)
      .limit(100);
    
    // Filter for comparisons with rewritten query but no metrics
    const pendingComparisons = allComparisons.filter(
      c => c.rewrittenPublicId && (!c.originalTokens || c.originalTokens === 0)
    );
    
    let calculated = 0;
    
    for (const comparison of pendingComparisons) {
      // Skip if no rewritten query or original query linked
      if (!comparison.rewrittenPublicId || !comparison.originalPublicId) continue;

      // Get both queries
      const [originalQuery] = await db
        .select()
        .from(queries)
        .where(eq(queries.publicId, comparison.originalPublicId));

      const [rewrittenQuery] = await db
        .select()
        .from(queries)
        .where(eq(queries.publicId, comparison.rewrittenPublicId));
      
      // Check if both are complete
      if (originalQuery?.status === 'completed' && rewrittenQuery?.status === 'completed') {
        const success = await calculateComparisonMetrics(comparison.id);
        if (success) {
          calculated++;
        }
      }
    }
    
    return calculated;
  } catch (error) {
    console.error('Failed to auto-calculate pending metrics:', error);
    return 0;
  }
}
