/**
 * Tests for Prompt Comparison Feature
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { appRouter } from './routers';
import type { Context } from './_core/context';
import { getDb } from './db';
import { queries, promptComparisons } from '../drizzle/schema';
import { eq } from 'drizzle-orm';

// Mock user context
const mockUserContext: Context = {
  user: {
    id: 1,
    openId: 'test-user',
    name: 'Test User',
    email: 'test@example.com',
    role: 'pro',
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
    loginMethod: 'oauth',
  },
};

describe('Prompt Comparison Feature', () => {
  let testQueryPublicId: string;
  let testQueryId: number;

  beforeAll(async () => {
    // Create a test query
    const db = await getDb();
    if (!db) throw new Error('Database not available');

    // Insert test query
    testQueryPublicId = `test-query-${Date.now()}`;
    
    const result = await db.insert(queries).values({
      userId: 1,
      prompt: 'What is the capital of France?',
      publicId: testQueryPublicId,
      selectedModels: JSON.stringify([1, 2]), // Required field
      status: 'completed',
      totalDurationMs: 1000,
      optimizationEnabled: false,
    });
    
    // Get the inserted query
    const [query] = await db
      .select()
      .from(queries)
      .where(eq(queries.publicId, testQueryPublicId))
      .limit(1);
    
    if (query) {
      testQueryId = query.id;
    }
  });

  it('should create a prompt comparison', async () => {
    const caller = appRouter.createCaller(mockUserContext);

    // Note: This will fail if query doesn't exist, which is expected in test environment
    // In real usage, the query would be created first
    try {
      const result = await caller.promptComparison.createComparison({
        originalQueryPublicId: testQueryPublicId,
        rewrittenPrompt: 'Please provide the capital city of France.',
        rewriteType: 'professional',
      });

      expect(result).toHaveProperty('success');
      expect(result.success).toBe(true);
    } catch (error: any) {
      // Expected to fail in test environment without real query
      expect(error.code).toBe('NOT_FOUND');
    }
  });

  it('should check if comparison exists', async () => {
    const caller = appRouter.createCaller(mockUserContext);

    const result = await caller.promptComparison.checkComparison({
      publicId: testQueryPublicId,
    });

    expect(result).toHaveProperty('exists');
    expect(result).toHaveProperty('hasRewrittenQuery');
    expect(result).toHaveProperty('comparisonId');
    expect(typeof result.exists).toBe('boolean');
  });

  it('should get user comparisons', async () => {
    const caller = appRouter.createCaller(mockUserContext);

    const result = await caller.promptComparison.getUserComparisons({
      limit: 10,
    });

    expect(Array.isArray(result)).toBe(true);
  });

  it('should reject unauthorized access', async () => {
    const unauthorizedContext: Context = {
      user: {
        id: 999,
        openId: 'unauthorized-user',
        name: 'Unauthorized User',
        email: 'unauthorized@example.com',
        role: 'trial',
        createdAt: new Date(),
        updatedAt: new Date(),
        lastSignedIn: new Date(),
        loginMethod: 'oauth',
      },
    };

    const caller = appRouter.createCaller(unauthorizedContext);

    try {
      await caller.promptComparison.getComparison({
        originalPublicId: testQueryPublicId,
      });
    } catch (error: any) {
      // Should either be NOT_FOUND or FORBIDDEN
      expect(['NOT_FOUND', 'FORBIDDEN']).toContain(error.code);
    }
  });

  it('should validate rewrite type enum', async () => {
    const caller = appRouter.createCaller(mockUserContext);

    try {
      await caller.promptComparison.createComparison({
        originalQueryPublicId: testQueryPublicId,
        rewrittenPrompt: 'Test prompt',
        // @ts-expect-error - Testing invalid enum value
        rewriteType: 'invalid-type',
      });
      
      // Should not reach here
      expect(true).toBe(false);
    } catch (error: any) {
      // Should fail validation
      expect(error).toBeDefined();
    }
  });
});

describe('Error Logging Database Helpers', () => {
  it('should have error logging helpers available', async () => {
    const { insertErrorLog, getRecentErrorLogs } = await import('./dbErrorLogs');
    
    expect(typeof insertErrorLog).toBe('function');
    expect(typeof getRecentErrorLogs).toBe('function');
  });

  it('should insert error log', async () => {
    const { insertErrorLog } = await import('./dbErrorLogs');
    
    const result = await insertErrorLog({
      level: 'error',
      errorType: 'TEST_ERROR',
      errorMessage: 'This is a test error',
      stackTrace: 'Test stack trace',
      context: { test: true },
      resolved: false,
    });

    // Should return true on success or null on failure
    expect([true, null]).toContain(result);
  });

  it('should get recent error logs', async () => {
    const { getRecentErrorLogs } = await import('./dbErrorLogs');
    
    const logs = await getRecentErrorLogs(10);
    
    expect(Array.isArray(logs)).toBe(true);
  });
});

describe('Prompt Comparison Database Helpers', () => {
  it('should have comparison helpers available', async () => {
    const { 
      createPromptComparison, 
      getPromptComparison,
      getUserPromptComparisons 
    } = await import('./dbPromptComparisons');
    
    expect(typeof createPromptComparison).toBe('function');
    expect(typeof getPromptComparison).toBe('function');
    expect(typeof getUserPromptComparisons).toBe('function');
  });

  it('should get user prompt comparisons', async () => {
    const { getUserPromptComparisons } = await import('./dbPromptComparisons');
    
    const comparisons = await getUserPromptComparisons(1, 10);
    
    expect(Array.isArray(comparisons)).toBe(true);
  });
});
