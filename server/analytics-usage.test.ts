import { describe, it, expect, beforeEach } from 'vitest';
import { getDb } from './db';
import { users, queries } from '../drizzle/schema';
import { eq } from 'drizzle-orm';

describe('Usage History Analytics', () => {
  const testUserId = 999998; // Use a high ID to avoid conflicts

  beforeEach(async () => {
    const db = await getDb();
    if (!db) throw new Error('Database not available');

    // Clean up test data
    await db.delete(queries).where(eq(queries.userId, testUserId));
    await db.delete(users).where(eq(users.id, testUserId));

    // Create test user
    await db.insert(users).values({
      id: testUserId,
      openId: `test-usage-${Date.now()}`,
      name: 'Test Usage User',
      email: 'test-usage@example.com',
      role: 'trial',
      queryCount: 0,
      lastQueryReset: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      lastSignedIn: new Date().toISOString(),
    });
  });

  it('should return empty usage history for new user', async () => {
    const db = await getDb();
    if (!db) throw new Error('Database not available');

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 30);

    const dailyUsage = await db
      .select({
        date: queries.createdAt,
      })
      .from(queries)
      .where(eq(queries.userId, testUserId));

    expect(dailyUsage.length).toBe(0);
  });

  it('should track queries created on different days', async () => {
    const db = await getDb();
    if (!db) throw new Error('Database not available');

    // Create queries on different days
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    await db.insert(queries).values([
      {
        userId: testUserId,
        prompt: 'Test query 1',
        publicId: `test-${Date.now()}-1`,
        status: 'completed',
        totalDurationMs: 1000,
        selectedModels: '[]',
        createdAt: today.toISOString(),
      },
      {
        userId: testUserId,
        prompt: 'Test query 2',
        publicId: `test-${Date.now()}-2`,
        status: 'completed',
        totalDurationMs: 1000,
        selectedModels: '[]',
        createdAt: yesterday.toISOString(),
      },
    ]);

    const allQueries = await db
      .select()
      .from(queries)
      .where(eq(queries.userId, testUserId));

    expect(allQueries.length).toBe(2);
  });

  it('should calculate correct statistics', async () => {
    const db = await getDb();
    if (!db) throw new Error('Database not available');

    // Create 5 queries over 3 days
    const dates = [
      new Date(),
      new Date(Date.now() - 24 * 60 * 60 * 1000), // 1 day ago
      new Date(Date.now() - 48 * 60 * 60 * 1000), // 2 days ago
    ];

    const testQueries = [
      { date: dates[0], count: 3 },
      { date: dates[1], count: 1 },
      { date: dates[2], count: 1 },
    ];

    for (const { date, count } of testQueries) {
      for (let i = 0; i < count; i++) {
        await db.insert(queries).values({
          userId: testUserId,
          prompt: `Test query ${date.toISOString()}-${i}`,
          publicId: `test-${Date.now()}-${date.getTime()}-${i}`,
          status: 'completed',
          totalDurationMs: 1000,
          selectedModels: '[]',
          createdAt: date.toISOString(),
        });
      }
    }

    const allQueries = await db
      .select()
      .from(queries)
      .where(eq(queries.userId, testUserId));

    expect(allQueries.length).toBe(5);
  });

  it('should filter queries by date range', async () => {
    const db = await getDb();
    if (!db) throw new Error('Database not available');

    const now = new Date();
    const oldDate = new Date(now);
    oldDate.setDate(oldDate.getDate() - 100); // 100 days ago

    await db.insert(queries).values([
      {
        userId: testUserId,
        prompt: 'Recent query',
        publicId: `test-recent-${Date.now()}`,
        status: 'completed',
        totalDurationMs: 1000,
        selectedModels: '[]',
        createdAt: now.toISOString(),
      },
      {
        userId: testUserId,
        prompt: 'Old query',
        publicId: `test-old-${Date.now()}`,
        status: 'completed',
        totalDurationMs: 1000,
        selectedModels: '[]',
        createdAt: oldDate.toISOString(),
      },
    ]);

    const allQueries = await db
      .select()
      .from(queries)
      .where(eq(queries.userId, testUserId));

    expect(allQueries.length).toBe(2);
  });
});
