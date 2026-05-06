/**
 * tRPC routers for Admin Error Logs Dashboard
 */

import { z } from 'zod';
import { router, protectedProcedure } from './_core/trpc';
import { TRPCError } from '@trpc/server';
import {
  getRecentErrorLogs,
  getUnresolvedErrorLogs,
  resolveError,
  getUserErrorLogs,
} from './dbErrorLogs';
import { getDb } from './db';
import { errorLogs } from '../drizzle/schema';
import { desc, eq, and, gte, lte, like, or, sql } from 'drizzle-orm';

// Admin-only procedure
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== 'admin') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Admin access required' });
  }
  return next({ ctx });
});

export const errorLogsRouter = router({
  /**
   * Get error logs with filtering and pagination
   */
  getErrorLogs: adminProcedure
    .input(z.object({
      level: z.enum(['error', 'warn', 'info']).optional(),
      resolved: z.boolean().optional(),
      search: z.string().optional(),
      startDate: z.string().optional(), // ISO date string
      endDate: z.string().optional(),
      limit: z.number().min(1).max(200).default(50),
      offset: z.number().min(0).default(0),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database unavailable' });
      }

      try {
        // Build where conditions
        const conditions = [];

        if (input.level) {
          conditions.push(eq(errorLogs.level, input.level));
        }

        if (input.resolved !== undefined) {
          conditions.push(eq(errorLogs.resolved, input.resolved ? 1 : 0));
        }

        if (input.search) {
          conditions.push(
            or(
              like(errorLogs.errorMessage, `%${input.search}%`),
              like(errorLogs.endpoint, `%${input.search}%`),
              like(errorLogs.errorType, `%${input.search}%`)
            )
          );
        }

        if (input.startDate) {
          conditions.push(gte(errorLogs.createdAt, input.startDate));
        }

        if (input.endDate) {
          conditions.push(lte(errorLogs.createdAt, input.endDate));
        }

        // Get total count
        const countQuery = conditions.length > 0
          ? db.select({ count: sql<number>`count(*)` }).from(errorLogs).where(and(...conditions))
          : db.select({ count: sql<number>`count(*)` }).from(errorLogs);

        const [{ count: total }] = await countQuery;

        // Get paginated results
        const logsQuery = conditions.length > 0
          ? db.select().from(errorLogs).where(and(...conditions))
          : db.select().from(errorLogs);

        const logs = await logsQuery
          .orderBy(desc(errorLogs.createdAt))
          .limit(input.limit)
          .offset(input.offset);

        return {
          logs,
          total: Number(total),
          hasMore: input.offset + logs.length < Number(total),
        };
      } catch (error) {
        console.error('Failed to fetch error logs:', error);
        throw new TRPCError({ 
          code: 'INTERNAL_SERVER_ERROR', 
          message: 'Failed to fetch error logs' 
        });
      }
    }),

  /**
   * Get error log statistics
   */
  getErrorStats: adminProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database unavailable' });
      }

      try {
        // Total errors
        const [{ total }] = await db
          .select({ total: sql<number>`count(*)` })
          .from(errorLogs);

        // Unresolved errors
        const [{ unresolved }] = await db
          .select({ unresolved: sql<number>`count(*)` })
          .from(errorLogs)
          .where(eq(errorLogs.resolved, 0));

        // Errors by level
        const byLevel = await db
          .select({
            level: errorLogs.level,
            count: sql<number>`count(*)`,
          })
          .from(errorLogs)
          .groupBy(errorLogs.level);

        // Recent errors (last 24 hours)
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayStr = yesterday.toISOString();

        const [{ recent }] = await db
          .select({ recent: sql<number>`count(*)` })
          .from(errorLogs)
          .where(gte(errorLogs.createdAt, yesterdayStr));

        return {
          total: Number(total),
          unresolved: Number(unresolved),
          resolved: Number(total) - Number(unresolved),
          byLevel: byLevel.map(l => ({ level: l.level, count: Number(l.count) })),
          recent24h: Number(recent),
        };
      } catch (error) {
        console.error('Failed to fetch error stats:', error);
        throw new TRPCError({ 
          code: 'INTERNAL_SERVER_ERROR', 
          message: 'Failed to fetch error stats' 
        });
      }
    }),

  /**
   * Get single error log details
   */
  getErrorLog: adminProcedure
    .input(z.object({
      id: z.number(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database unavailable' });
      }

      try {
        const [log] = await db
          .select()
          .from(errorLogs)
          .where(eq(errorLogs.id, input.id));

        if (!log) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Error log not found' });
        }

        return log;
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error('Failed to fetch error log:', error);
        throw new TRPCError({ 
          code: 'INTERNAL_SERVER_ERROR', 
          message: 'Failed to fetch error log' 
        });
      }
    }),

  /**
   * Resolve an error log
   */
  resolveErrorLog: adminProcedure
    .input(z.object({
      id: z.number(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const success = await resolveError(input.id, ctx.user.id, input.notes);

      if (!success) {
        throw new TRPCError({ 
          code: 'INTERNAL_SERVER_ERROR', 
          message: 'Failed to resolve error' 
        });
      }

      return { success: true };
    }),

  /**
   * Bulk resolve error logs
   */
  bulkResolveErrors: adminProcedure
    .input(z.object({
      ids: z.array(z.number()),
      notes: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const results = await Promise.all(
        input.ids.map(id => resolveError(id, ctx.user.id, input.notes))
      );

      const successCount = results.filter(r => r).length;

      return {
        success: true,
        resolved: successCount,
        failed: input.ids.length - successCount,
      };
    }),

  /**
   * Delete old resolved errors (cleanup)
   */
  cleanupOldErrors: adminProcedure
    .input(z.object({
      daysOld: z.number().min(7).max(365).default(14),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database unavailable' });
      }

      try {
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - input.daysOld);
        const cutoffDateStr = cutoffDate.toISOString();

        const result = await db
          .delete(errorLogs)
          .where(and(
            eq(errorLogs.resolved, 1),
            lte(errorLogs.createdAt, cutoffDateStr)
          ));

        return {
          success: true,
          deleted: 0, // MySQL doesn't return rowsAffected in this way
        };
      } catch (error) {
        console.error('Failed to cleanup old errors:', error);
        throw new TRPCError({ 
          code: 'INTERNAL_SERVER_ERROR', 
          message: 'Failed to cleanup old errors' 
        });
      }
    }),
});
