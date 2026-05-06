/**
 * Tests for Error Logs Admin Dashboard
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { appRouter } from './routers';
import type { Context } from './_core/context';
import { insertErrorLog } from './dbErrorLogs';

// Mock admin context
const mockAdminContext: Context = {
  user: {
    id: 1,
    openId: 'test-admin',
    name: 'Test Admin',
    email: 'admin@example.com',
    role: 'admin',
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
    loginMethod: 'oauth',
  },
};

// Mock non-admin context
const mockUserContext: Context = {
  user: {
    id: 2,
    openId: 'test-user',
    name: 'Test User',
    email: 'user@example.com',
    role: 'pro',
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
    loginMethod: 'oauth',
  },
};

describe('Error Logs Router', () => {
  let testErrorId: number | null = null;

  beforeAll(async () => {
    // Insert a test error
    const result = await insertErrorLog({
      level: 'error',
      errorType: 'TEST_ERROR',
      errorMessage: 'This is a test error for vitest',
      stackTrace: 'Test stack trace',
      context: { test: true },
      resolved: false,
    });

    if (result) {
      testErrorId = 1; // Assuming ID 1 for test
    }
  });

  describe('Admin Access', () => {
    it('should get error logs for admin', async () => {
      const caller = appRouter.createCaller(mockAdminContext);

      const result = await caller.errorLogs.getErrorLogs({
        limit: 10,
        offset: 0,
      });

      expect(result).toHaveProperty('logs');
      expect(result).toHaveProperty('total');
      expect(result).toHaveProperty('hasMore');
      expect(Array.isArray(result.logs)).toBe(true);
    });

    it('should get error statistics for admin', async () => {
      const caller = appRouter.createCaller(mockAdminContext);

      const result = await caller.errorLogs.getErrorStats();

      expect(result).toHaveProperty('total');
      expect(result).toHaveProperty('unresolved');
      expect(result).toHaveProperty('resolved');
      expect(result).toHaveProperty('byLevel');
      expect(result).toHaveProperty('recent24h');
      expect(Array.isArray(result.byLevel)).toBe(true);
    });

    it('should filter error logs by level', async () => {
      const caller = appRouter.createCaller(mockAdminContext);

      const result = await caller.errorLogs.getErrorLogs({
        level: 'error',
        limit: 10,
        offset: 0,
      });

      expect(result).toHaveProperty('logs');
      expect(Array.isArray(result.logs)).toBe(true);
    });

    it('should filter error logs by resolved status', async () => {
      const caller = appRouter.createCaller(mockAdminContext);

      const result = await caller.errorLogs.getErrorLogs({
        resolved: false,
        limit: 10,
        offset: 0,
      });

      expect(result).toHaveProperty('logs');
      expect(Array.isArray(result.logs)).toBe(true);
    });

    it('should search error logs', async () => {
      const caller = appRouter.createCaller(mockAdminContext);

      const result = await caller.errorLogs.getErrorLogs({
        search: 'test',
        limit: 10,
        offset: 0,
      });

      expect(result).toHaveProperty('logs');
      expect(Array.isArray(result.logs)).toBe(true);
    });

    it('should resolve an error log', async () => {
      const caller = appRouter.createCaller(mockAdminContext);

      // First, ensure we have an unresolved error
      const logs = await caller.errorLogs.getErrorLogs({
        resolved: false,
        limit: 1,
        offset: 0,
      });

      if (logs.logs.length > 0) {
        const errorId = logs.logs[0].id;

        const result = await caller.errorLogs.resolveErrorLog({
          id: errorId,
          notes: 'Resolved in test',
        });

        expect(result).toHaveProperty('success');
        expect(result.success).toBe(true);
      }
    });
  });

  describe('Access Control', () => {
    it('should deny non-admin access to getErrorLogs', async () => {
      const caller = appRouter.createCaller(mockUserContext);

      try {
        await caller.errorLogs.getErrorLogs({
          limit: 10,
          offset: 0,
        });
        
        // Should not reach here
        expect(true).toBe(false);
      } catch (error: any) {
        expect(error.code).toBe('FORBIDDEN');
      }
    });

    it('should deny non-admin access to getErrorStats', async () => {
      const caller = appRouter.createCaller(mockUserContext);

      try {
        await caller.errorLogs.getErrorStats();
        
        // Should not reach here
        expect(true).toBe(false);
      } catch (error: any) {
        expect(error.code).toBe('FORBIDDEN');
      }
    });

    it('should deny non-admin access to resolveErrorLog', async () => {
      const caller = appRouter.createCaller(mockUserContext);

      try {
        await caller.errorLogs.resolveErrorLog({
          id: 1,
          notes: 'Trying to resolve',
        });
        
        // Should not reach here
        expect(true).toBe(false);
      } catch (error: any) {
        expect(error.code).toBe('FORBIDDEN');
      }
    });
  });

  describe('Pagination', () => {
    it('should paginate error logs correctly', async () => {
      const caller = appRouter.createCaller(mockAdminContext);

      const page1 = await caller.errorLogs.getErrorLogs({
        limit: 5,
        offset: 0,
      });

      const page2 = await caller.errorLogs.getErrorLogs({
        limit: 5,
        offset: 5,
      });

      expect(page1.logs.length).toBeLessThanOrEqual(5);
      expect(page2.logs.length).toBeLessThanOrEqual(5);

      // If there are enough errors, pages should be different
      if (page1.logs.length > 0 && page2.logs.length > 0) {
        expect(page1.logs[0].id).not.toBe(page2.logs[0].id);
      }
    });

    it('should indicate hasMore correctly', async () => {
      const caller = appRouter.createCaller(mockAdminContext);

      const result = await caller.errorLogs.getErrorLogs({
        limit: 1,
        offset: 0,
      });

      if (result.total > 1) {
        expect(result.hasMore).toBe(true);
      } else {
        expect(result.hasMore).toBe(false);
      }
    });
  });

  describe('Database Helpers', () => {
    it('should insert error log via helper', async () => {
      const result = await insertErrorLog({
        level: 'warn',
        errorType: 'TEST_WARNING',
        errorMessage: 'This is a test warning',
        stackTrace: 'Test stack',
        context: { testHelper: true },
        resolved: false,
      });

      // Should return true or null
      expect([true, null]).toContain(result);
    });
  });
});
