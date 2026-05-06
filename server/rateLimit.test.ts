import { describe, it, expect, beforeEach } from 'vitest';
import { checkRateLimit, incrementQueryCount, RATE_LIMITS } from './rateLimit';
import { getDb } from './db';
import { users } from '../drizzle/schema';
import { eq } from 'drizzle-orm';

describe('Rate Limiting System', () => {
  const testUserId = 999999; // Use a high ID to avoid conflicts

  beforeEach(async () => {
    const db = await getDb();
    if (!db) throw new Error('Database not available');

    // Clean up test user
    await db.delete(users).where(eq(users.id, testUserId));

    // Create test user with trial role
    await db.insert(users).values({
      id: testUserId,
      openId: `test-rate-limit-${Date.now()}`,
      name: 'Test Rate Limit User',
      email: 'test-ratelimit@example.com',
      role: 'trial',
      queryCount: 0,
      lastQueryReset: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      lastSignedIn: new Date().toISOString(),
    });
  });

  it('should allow queries within limit for trial users', async () => {
    const status = await checkRateLimit(testUserId, 'trial');
    
    expect(status.allowed).toBe(true);
    expect(status.limit).toBe(RATE_LIMITS.trial);
    expect(status.remaining).toBe(RATE_LIMITS.trial);
  });

  it('should increment query count', async () => {
    await incrementQueryCount(testUserId);
    
    const db = await getDb();
    if (!db) throw new Error('Database not available');
    
    const user = await db
      .select()
      .from(users)
      .where(eq(users.id, testUserId))
      .limit(1);
    
    expect(user[0].queryCount).toBe(1);
  });

  it('should block queries when limit exceeded', async () => {
    const db = await getDb();
    if (!db) throw new Error('Database not available');
    
    // Set query count to limit
    await db
      .update(users)
      .set({ queryCount: RATE_LIMITS.trial })
      .where(eq(users.id, testUserId));
    
    const status = await checkRateLimit(testUserId, 'trial');
    
    expect(status.allowed).toBe(false);
    expect(status.remaining).toBe(0);
    expect(status.message).toContain('Rate limit exceeded');
  });

  it('should allow unlimited queries for mega users', async () => {
    const db = await getDb();
    if (!db) throw new Error('Database not available');
    
    // Update user to mega role
    await db
      .update(users)
      .set({ role: 'mega' })
      .where(eq(users.id, testUserId));
    
    const status = await checkRateLimit(testUserId, 'mega');
    
    expect(status.allowed).toBe(true);
    expect(status.limit).toBe(-1);
    expect(status.remaining).toBe(-1);
  });

  it('should reset counter on new month', async () => {
    const db = await getDb();
    if (!db) throw new Error('Database not available');
    
    // Set query count to limit and last reset to previous month
    const lastMonth = new Date();
    lastMonth.setMonth(lastMonth.getMonth() - 1);
    
    await db
      .update(users)
      .set({ 
        queryCount: RATE_LIMITS.trial,
        lastQueryReset: lastMonth.toISOString()
      })
      .where(eq(users.id, testUserId));
    
    const status = await checkRateLimit(testUserId, 'trial');
    
    expect(status.allowed).toBe(true);
    expect(status.remaining).toBe(RATE_LIMITS.trial);
  });

  it('should provide correct reset date', async () => {
    const status = await checkRateLimit(testUserId, 'trial');
    
    const resetDate = new Date(status.resetDate);
    const now = new Date();
    
    // Reset date should be in the future
    expect(resetDate.getTime()).toBeGreaterThan(now.getTime());
    
    // Reset date should be the first day of next month
    expect(resetDate.getDate()).toBe(1);
    expect(resetDate.getHours()).toBe(0);
    expect(resetDate.getMinutes()).toBe(0);
  });

  it('should handle pro user limits correctly', async () => {
    const db = await getDb();
    if (!db) throw new Error('Database not available');
    
    // Update user to pro role
    await db
      .update(users)
      .set({ role: 'pro' })
      .where(eq(users.id, testUserId));
    
    const status = await checkRateLimit(testUserId, 'pro');
    
    expect(status.allowed).toBe(true);
    expect(status.limit).toBe(RATE_LIMITS.pro);
    expect(status.remaining).toBe(RATE_LIMITS.pro);
  });
});
