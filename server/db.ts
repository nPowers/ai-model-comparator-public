import { eq, and, gte, desc, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import type { InferInsertModel } from "drizzle-orm";
import { 
  users, 
  apiKeys,
  queries,
  responses,
  analyses,
  rateLimits,
  errorLogs,
  systemStats,
  aiModels,
  userModelKeys,
  userAiApiKeys,
  systemConfig,
  responseRatings
} from "../drizzle/schema";

// Infer insert types from schema
type InsertUser = InferInsertModel<typeof users>;
type InsertApiKey = InferInsertModel<typeof apiKeys>;
type InsertQuery = InferInsertModel<typeof queries>;
type InsertResponse = InferInsertModel<typeof responses>;
type InsertAnalysis = InferInsertModel<typeof analyses>;
type InsertRateLimit = InferInsertModel<typeof rateLimits>;
type InsertErrorLog = InferInsertModel<typeof errorLogs>;
type InsertSystemStat = InferInsertModel<typeof systemStats>;
type InsertAiModel = InferInsertModel<typeof aiModels>;
type InsertUserModelKey = InferInsertModel<typeof userModelKeys>;
import { ENV } from './_core/env';

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date().toISOString();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date().toISOString();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getUserById(id: number) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// API Keys
export async function createApiKey(apiKey: InsertApiKey) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.insert(apiKeys).values(apiKey);
}

export async function getApiKeyByHash(keyHash: string) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(apiKeys).where(eq(apiKeys.keyHash, keyHash)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getUserApiKeys(userId: number) {
  const db = await getDb();
  if (!db) return [];

  return db.select().from(apiKeys).where(eq(apiKeys.userId, userId));
}

export async function deactivateApiKey(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(apiKeys).set({ isActive: 0 }).where(eq(apiKeys.id, id));
}

// Queries
export async function createQuery(query: InsertQuery) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.insert(queries).values(query);
  return result[0].insertId;
}

export async function updateQuery(id: number, updates: Partial<InsertQuery>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(queries).set(updates).where(eq(queries.id, id));
}

export async function getQueryById(id: number) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(queries).where(eq(queries.id, id)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getQueryByPublicId(publicId: string) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(queries).where(eq(queries.publicId, publicId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getUserQueries(userId: number, limit = 30, offset = 0) {
  const db = await getDb();
  if (!db) return [];

  return db.select().from(queries)
    .where(eq(queries.userId, userId))
    .orderBy(desc(queries.createdAt))
    .limit(limit)
    .offset(offset);
}

export async function getUserQueryCount(userId: number) {
  const db = await getDb();
  if (!db) return 0;

  const result = await db.select({ count: sql<number>`count(*)` }).from(queries)
    .where(eq(queries.userId, userId));
  return Number(result[0]?.count ?? 0);
}

// Enforce 250-item cap: delete oldest queries beyond the cap for a user
export async function enforceHistoryCap(userId: number, cap = 250) {
  const db = await getDb();
  if (!db) return;

  const total = await getUserQueryCount(userId);
  if (total <= cap) return;

  // Get the IDs of the oldest queries beyond the cap
  const toDelete = await db.select({ id: queries.id }).from(queries)
    .where(eq(queries.userId, userId))
    .orderBy(desc(queries.createdAt))
    .limit(total - cap)
    .offset(cap);

  if (toDelete.length > 0) {
    const ids = toDelete.map(r => r.id);
    for (const id of ids) {
      await db.delete(queries).where(eq(queries.id, id));
    }
  }
}

// Responses
export async function createResponse(response: InsertResponse) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.insert(responses).values(response);
  return result[0].insertId;
}

export async function updateResponse(id: number, updates: Partial<InsertResponse>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(responses).set(updates).where(eq(responses.id, id));
}

export async function getQueryResponses(queryId: number) {
  const db = await getDb();
  if (!db) return [];

  return db.select().from(responses).where(eq(responses.queryId, queryId));
}

export async function getResponseById(id: number) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(responses).where(eq(responses.id, id)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// Response Ratings
export async function upsertResponseRating(rating: { userId: number; responseId: number; rating: 'up' | 'down' }) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const ratingValue = rating.rating === 'up' ? 1 : -1;

  // Check if rating already exists
  const existing = await db.select().from(responseRatings)
    .where(sql`${responseRatings.userId} = ${rating.userId} AND ${responseRatings.responseId} = ${rating.responseId}`)
    .limit(1);

  if (existing.length > 0) {
    // Update existing rating
    await db.update(responseRatings)
      .set({ rating: ratingValue, updatedAt: new Date().toISOString() })
      .where(sql`${responseRatings.userId} = ${rating.userId} AND ${responseRatings.responseId} = ${rating.responseId}`);
  } else {
    // Insert new rating
    await db.insert(responseRatings).values({
      userId: rating.userId,
      responseId: rating.responseId,
      rating: ratingValue,
    });
  }
}

export async function getResponseRating(userId: number, responseId: number) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(responseRatings)
    .where(sql`${responseRatings.userId} = ${userId} AND ${responseRatings.responseId} = ${responseId}`)
    .limit(1);
  
  return result.length > 0 ? result[0] : undefined;
}

// Analyses
export async function createAnalysis(analysis: InsertAnalysis) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.insert(analyses).values(analysis);
}

export async function getAnalysisByQueryId(queryId: number) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(analyses).where(eq(analyses.queryId, queryId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// Rate Limits
export async function getRateLimit(userId: number, limitType: string) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(rateLimits)
    .where(and(
      eq(rateLimits.userId, userId),
      eq(rateLimits.limitType, limitType)
    ))
    .limit(1);
  
  return result.length > 0 ? result[0] : undefined;
}

export async function incrementRateLimit(userId: number, limitType: string, resetAt: Date) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const existing = await getRateLimit(userId, limitType);
  const resetAtStr = resetAt.toISOString();

  if (existing) {
    if (new Date().toISOString() > existing.resetAt) {
      // Reset counter
      await db.update(rateLimits)
        .set({ count: 1, resetAt: resetAtStr })
        .where(eq(rateLimits.id, existing.id));
    } else {
      // Increment counter
      await db.update(rateLimits)
        .set({ count: existing.count + 1 })
        .where(eq(rateLimits.id, existing.id));
    }
  } else {
    // Create new limit
    await db.insert(rateLimits).values({
      userId,
      limitType,
      count: 1,
      resetAt: resetAtStr,
    });
  }
}

// Error Logs
export async function createErrorLog(errorLog: InsertErrorLog) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.insert(errorLogs).values(errorLog);
}

export async function getRecentErrors(limit = 100) {
  const db = await getDb();
  if (!db) return [];

  return db.select().from(errorLogs)
    .orderBy(desc(errorLogs.createdAt))
    .limit(limit);
}

export async function markErrorResolved(id: number, aiExplanation?: string) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(errorLogs)
    .set({ resolved: 1, aiExplanation })
    .where(eq(errorLogs.id, id));
}

// System Stats
export async function upsertSystemStats(stats: InsertSystemStat) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.insert(systemStats).values(stats).onDuplicateKeyUpdate({
    set: stats,
  });
}

export async function getSystemStats(days = 30) {
  const db = await getDb();
  if (!db) return {
    totalUsers: 0,
    activeUsers: 0,
    totalQueries: 0,
    queriesToday: 0,
    avgResponseTime: 0,
    totalErrors: 0,
    errorsLast24h: 0,
  };

  const now = new Date();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  const startDateStr = startDate.toISOString();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString();

  // Get total users
  const totalUsersResult = await db.select({ count: sql<number>`count(*)` }).from(users);
  const totalUsers = Number(totalUsersResult[0]?.count || 0);

  // Get active users (users who made queries in last 30 days)
  const activeUsersResult = await db.select({ count: sql<number>`count(distinct ${queries.userId})` })
    .from(queries)
    .where(gte(queries.createdAt, startDateStr));
  const activeUsers = Number(activeUsersResult[0]?.count || 0);

  // Get total queries
  const totalQueriesResult = await db.select({ count: sql<number>`count(*)` }).from(queries);
  const totalQueries = Number(totalQueriesResult[0]?.count || 0);

  // Get queries today
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayStartStr = todayStart.toISOString();
  const queriesTodayResult = await db.select({ count: sql<number>`count(*)` })
    .from(queries)
    .where(gte(queries.createdAt, todayStartStr));
  const queriesToday = Number(queriesTodayResult[0]?.count || 0);

  // Get average response time from responses
  const avgResponseTimeResult = await db.select({ avg: sql<number>`avg(${responses.durationMs})` })
    .from(responses)
    .where(and(
      gte(responses.createdAt, startDateStr),
      sql`${responses.durationMs} IS NOT NULL`
    ));
  const avgResponseTime = Math.round(Number(avgResponseTimeResult[0]?.avg || 0));

  // Get total errors
  const totalErrorsResult = await db.select({ count: sql<number>`count(*)` }).from(errorLogs);
  const totalErrors = Number(totalErrorsResult[0]?.count || 0);

  // Get errors in last 24 hours
  const errorsLast24hResult = await db.select({ count: sql<number>`count(*)` })
    .from(errorLogs)
    .where(gte(errorLogs.createdAt, yesterdayStr));
  const errorsLast24h = Number(errorsLast24hResult[0]?.count || 0);

  // Get optimization stats
  const totalOptimizedResult = await db.select({ count: sql<number>`count(*)` })
    .from(queries)
    .where(eq(queries.optimizationEnabled, 1));
  const totalOptimized = Number(totalOptimizedResult[0]?.count || 0);

  const uniqueOptimizersResult = await db.select({ count: sql<number>`count(distinct ${queries.userId})` })
    .from(queries)
    .where(eq(queries.optimizationEnabled, 1));
  const uniqueUsers = Number(uniqueOptimizersResult[0]?.count || 0);

  const totalTokensSavedResult = await db.select({ sum: sql<number>`sum(${queries.tokensSaved})` })
    .from(queries)
    .where(eq(queries.optimizationEnabled, 1));
  const totalTokensSaved = Number(totalTokensSavedResult[0]?.sum || 0);

  const avgSavingsResult = await db.select({ avg: sql<number>`avg(${queries.tokensSaved})` })
    .from(queries)
    .where(and(
      eq(queries.optimizationEnabled, 1),
      sql`${queries.tokensSaved} > 0`
    ));
  const avgTokensSaved = Number(avgSavingsResult[0]?.avg || 0);

  // Calculate percentages
  const optimizationRate = totalQueries > 0 ? Math.round((totalOptimized / totalQueries) * 100) : 0;
  const userAdoptionRate = totalUsers > 0 ? Math.round((uniqueUsers / totalUsers) * 100) : 0;
  const avgSavingsPercent = 30; // Approximate based on our testing

  // Estimate cost saved (assuming avg $5 per 1M tokens)
  const totalCostSaved = (totalTokensSaved / 1000000) * 5;

  // Get top users by token savings
  const topUsersResult = await db.select({
    userId: queries.userId,
    userName: users.name,
    optimizedQueries: sql<number>`count(*)`,
    tokensSaved: sql<number>`sum(${queries.tokensSaved})`,
    avgSavingsPercent: sql<number>`avg(${queries.tokensSaved})`
  })
    .from(queries)
    .leftJoin(users, eq(queries.userId, users.id))
    .where(eq(queries.optimizationEnabled, 1))
    .groupBy(queries.userId, users.name)
    .orderBy(sql`sum(${queries.tokensSaved}) DESC`)
    .limit(10);

  const topUsers = topUsersResult.map(u => ({
    userId: u.userId,
    userName: u.userName,
    optimizedQueries: Number(u.optimizedQueries),
    tokensSaved: Number(u.tokensSaved),
    avgSavingsPercent: Math.round(Number(u.avgSavingsPercent))
  }));

  return {
    totalUsers,
    activeUsers,
    totalQueries,
    queriesToday,
    avgResponseTime,
    totalErrors,
    errorsLast24h,
    optimizationStats: {
      totalOptimized,
      uniqueUsers,
      totalTokensSaved,
      avgSavingsPercent,
      optimizationRate,
      userAdoptionRate,
      totalCostSaved,
      topUsers,
    },
  };
}

// AI Models
export async function getActiveModels() {
  const db = await getDb();
  if (!db) return [];

  return db.select().from(aiModels).where(eq(aiModels.isActive, 1));
}

// System Config
export async function getSystemConfig(key: string) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(systemConfig).where(eq(systemConfig.key, key)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// Get models that have either system API keys or user API keys configured
export async function getAvailableModels(userId?: number) {
  const db = await getDb();
  if (!db) return [];

  const allModels = await db.select().from(aiModels).where(eq(aiModels.isActive, 1));
  const availableModels = [];

  for (const model of allModels) {
    // Check if system API key exists for this provider in system config
    const systemKeyConfigKey = `api_key_${model.provider.toLowerCase()}`;
    const systemKeyResult = await db
      .select()
      .from(systemConfig)
      .where(eq(systemConfig.key, systemKeyConfigKey))
      .limit(1);

    let hasKey = systemKeyResult.length > 0 && !!systemKeyResult[0]?.value;

    // If user ID provided, also check user API keys
    if (!hasKey && userId) {
      const userKeyResult = await db
        .select()
        .from(userAiApiKeys)
        .where(
          and(
            eq(userAiApiKeys.userId, userId),
            eq(userAiApiKeys.provider, model.provider)
          )
        )
        .limit(1);
      hasKey = userKeyResult.length > 0;
    }

    if (hasKey) {
      availableModels.push(model);
    }
  }

  return availableModels;
}

export async function getModelById(id: number) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(aiModels).where(eq(aiModels.id, id)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getModelByModelId(modelId: string) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(aiModels).where(eq(aiModels.modelId, modelId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// User Model Keys
export async function upsertUserModelKey(key: InsertUserModelKey) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.insert(userModelKeys).values(key).onDuplicateKeyUpdate({
    set: { encryptedKey: key.encryptedKey, isActive: key.isActive, updatedAt: new Date().toISOString() },
  });
}

export async function getUserModelKeys(userId: number) {
  const db = await getDb();
  if (!db) return [];

  return db.select().from(userModelKeys)
    .where(and(eq(userModelKeys.userId, userId), eq(userModelKeys.isActive, 1)));
}

export async function getUserModelKeyByProvider(userId: number, provider: string) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(userModelKeys)
    .where(and(
      eq(userModelKeys.userId, userId),
      eq(userModelKeys.provider, provider),
      eq(userModelKeys.isActive, 1)
    ))
    .limit(1);
  
  return result.length > 0 ? result[0] : undefined;
}
