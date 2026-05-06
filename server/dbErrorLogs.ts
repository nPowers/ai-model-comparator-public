/**
 * Database helpers for error logging
 */

import { getDb } from './db';
import { errorLogs, type InsertErrorLog } from '../drizzle/schema';
import { desc, eq, and, gte } from 'drizzle-orm';

/**
 * Insert error log into database
 */
export async function insertErrorLog(data: InsertErrorLog) {
  try {
    const db = await getDb();
    if (!db) return null;
    await db.insert(errorLogs).values(data);
    return true;
  } catch (error) {
    console.error('Failed to insert error log:', error);
    return null;
  }
}

/**
 * Get recent error logs (for admin dashboard)
 */
export async function getRecentErrorLogs(limit = 100, level?: 'error' | 'warn' | 'info') {
  try {
    const db = await getDb();
    if (!db) return [];
    const query = level
      ? db.select().from(errorLogs).where(eq(errorLogs.level, level))
      : db.select().from(errorLogs);
    
    return await query.orderBy(desc(errorLogs.createdAt)).limit(limit);
  } catch (error) {
    console.error('Failed to fetch error logs:', error);
    return [];
  }
}

/**
 * Get unresolved error logs
 */
export async function getUnresolvedErrorLogs() {
  try {
    const db = await getDb();
    if (!db) return [];
    return await db
      .select()
      .from(errorLogs)
      .where(eq(errorLogs.resolved, 0))
      .orderBy(desc(errorLogs.createdAt));
  } catch (error) {
    console.error('Failed to fetch unresolved errors:', error);
    return [];
  }
}

/**
 * Mark error as resolved
 */
export async function resolveError(errorId: number, resolvedBy: number, notes?: string) {
  try {
    const db = await getDb();
    if (!db) return false;
    await db
      .update(errorLogs)
      .set({
        resolved: 1,
        resolvedAt: new Date().toISOString(),
        resolvedBy,
        notes,
      })
      .where(eq(errorLogs.id, errorId));
    return true;
  } catch (error) {
    console.error('Failed to resolve error:', error);
    return false;
  }
}

/**
 * Get error logs for a specific user
 */
export async function getUserErrorLogs(userId: number, limit = 50) {
  try {
    const db = await getDb();
    if (!db) return [];
    return await db
      .select()
      .from(errorLogs)
      .where(eq(errorLogs.userId, userId))
      .orderBy(desc(errorLogs.createdAt))
      .limit(limit);
  } catch (error) {
    console.error('Failed to fetch user error logs:', error);
    return [];
  }
}

/**
 * Clean up old error logs (older than 14 days)
 */
export async function cleanupOldErrorLogs() {
  try {
    const db = await getDb();
    if (!db) return null;
    const twoWeeksAgo = new Date();
    twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);
    
    const result = await db
      .delete(errorLogs)
      .where(and(
        eq(errorLogs.resolved, 1),
        gte(errorLogs.createdAt, twoWeeksAgo.toISOString())
      ));
    
    return result;
  } catch (error) {
    console.error('Failed to cleanup old error logs:', error);
    return null;
  }
}
