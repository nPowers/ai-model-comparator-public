/**
 * Rate Limiting System
 * Enforces query limits based on user role
 */

import { getDb } from "./db";
import { users } from "../drizzle/schema";
import { eq, sql } from "drizzle-orm";

// Rate limits by role (queries per month)
export const RATE_LIMITS = {
  trial: 25, // 25 queries per month for trial users
  pro: 1000, // 1000 queries per month for pro users
  mega: -1, // Unlimited for mega users
  admin: -1, // Unlimited for admin users
};

export interface RateLimitStatus {
  allowed: boolean;
  remaining: number;
  limit: number;
  resetDate: Date;
  message?: string;
}

/**
 * Check if user has exceeded their rate limit
 */
export async function checkRateLimit(userId: number, userRole: string): Promise<RateLimitStatus> {
  const database = await getDb();
  if (!database) {
    throw new Error("Database connection not available");
  }

  const limit = RATE_LIMITS[userRole as keyof typeof RATE_LIMITS] || RATE_LIMITS.trial;

  // Unlimited for mega and admin
  if (limit === -1) {
    return {
      allowed: true,
      remaining: -1,
      limit: -1,
      resetDate: new Date(),
    };
  }

  // Get user's current query count and last reset
  const userResult = await database
    .select({
      queryCount: users.queryCount,
      lastQueryReset: users.lastQueryReset,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (userResult.length === 0) {
    throw new Error("User not found");
  }

  const user = userResult[0];
  const now = new Date();
  const lastReset = user.lastQueryReset ? new Date(user.lastQueryReset) : null;

  // Check if we need to reset the counter (monthly reset)
  let queryCount = user.queryCount || 0;
  let resetDate: Date;

  if (!lastReset || isNewMonth(lastReset, now)) {
    // Reset counter
    queryCount = 0;
    resetDate = getNextMonthStart(now);
    
    await database
      .update(users)
      .set({
        queryCount: 0,
        lastQueryReset: now.toISOString(),
      })
      .where(eq(users.id, userId));
  } else {
    resetDate = getNextMonthStart(lastReset);
  }

  const remaining = Math.max(0, limit - queryCount);
  const allowed = queryCount < limit;

  return {
    allowed,
    remaining,
    limit,
    resetDate,
    message: allowed
      ? undefined
      : `Rate limit exceeded. You have used all ${limit} queries for this month. Resets on ${resetDate.toLocaleDateString()}.`,
  };
}

/**
 * Increment user's query count atomically to prevent race conditions
 */
export async function incrementQueryCount(userId: number): Promise<void> {
  const database = await getDb();
  if (!database) {
    throw new Error("Database connection not available");
  }

  const result = await database
    .update(users)
    .set({
      queryCount: sql`COALESCE(${users.queryCount}, 0) + 1`,
    })
    .where(eq(users.id, userId));
}

/**
 * Get rate limit status without checking/updating
 */
export async function getRateLimitStatus(userId: number, userRole: string): Promise<RateLimitStatus> {
  const database = await getDb();
  if (!database) {
    throw new Error("Database connection not available");
  }

  const limit = RATE_LIMITS[userRole as keyof typeof RATE_LIMITS] || RATE_LIMITS.trial;

  // Unlimited for mega and admin
  if (limit === -1) {
    return {
      allowed: true,
      remaining: -1,
      limit: -1,
      resetDate: new Date(),
    };
  }

  const userResult = await database
    .select({
      queryCount: users.queryCount,
      lastQueryReset: users.lastQueryReset,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (userResult.length === 0) {
    throw new Error("User not found");
  }

  const user = userResult[0];
  const now = new Date();
  const lastReset = user.lastQueryReset ? new Date(user.lastQueryReset) : null;

  let queryCount = user.queryCount || 0;
  let resetDate: Date;

  if (!lastReset || isNewMonth(lastReset, now)) {
    queryCount = 0;
    resetDate = getNextMonthStart(now);
  } else {
    resetDate = getNextMonthStart(lastReset);
  }

  const remaining = Math.max(0, limit - queryCount);
  const allowed = queryCount < limit;

  return {
    allowed,
    remaining,
    limit,
    resetDate,
    message: allowed
      ? undefined
      : `Rate limit exceeded. You have used all ${limit} queries for this month. Resets on ${resetDate.toLocaleDateString()}.`,
  };
}

// Helper functions
function isNewMonth(lastDate: Date, currentDate: Date): boolean {
  return (
    lastDate.getFullYear() !== currentDate.getFullYear() ||
    lastDate.getMonth() !== currentDate.getMonth()
  );
}

function getNextMonthStart(date: Date): Date {
  const nextMonth = new Date(date);
  nextMonth.setMonth(nextMonth.getMonth() + 1);
  nextMonth.setDate(1);
  nextMonth.setHours(0, 0, 0, 0);
  return nextMonth;
}

// ─── Feature Credit Cost System ───────────────────────────────────────────────
//
// Credits are the unit of consumption for premium features.
// The base query costs 1 credit per selected LLM.
// Advanced features (e.g. Smart Shaping) cost additional credits per LLM,
// configurable per role in system_config.
//
// system_config keys:
//   credit_cost_shaping_trial   → credits per LLM for trial users  (default: 0, uses free run allowance)
//   credit_cost_shaping_pro     → credits per LLM for pro users    (default: 2)
//   credit_cost_shaping_mega    → credits per LLM for mega users   (default: 1)
//   credit_cost_shaping_admin   → credits per LLM for admin users  (default: 0)
//   shaping_free_runs_trial     → free shaping runs per month for trial users (default: 10)
//   shaping_free_runs_used_<userId> → counter of free runs used this month (stored per user)
//
// Monthly free-run counter is reset alongside queryCount.

import { systemConfig } from "../drizzle/schema";

export interface FeatureCreditCost {
  creditsPerLlm: number;
  isFreeRun: boolean;
  freeRunsRemaining: number;
  freeRunsLimit: number;
}

export interface CreditCostConfig {
  trial: number;
  pro: number;
  mega: number;
  admin: number;
  freeRunsPerMonthTrial: number;
}

/** Default credit costs — overridable via system_config */
export const DEFAULT_CREDIT_COSTS: CreditCostConfig = {
  trial: 0,   // trial uses free-run allowance, not direct credits
  pro: 2,     // 2 credits per LLM
  mega: 1,    // 1 credit per LLM
  admin: 0,   // free for admins
  freeRunsPerMonthTrial: 10,
};

/**
 * Load the credit cost config from system_config, falling back to defaults.
 */
export async function loadCreditCostConfig(): Promise<CreditCostConfig> {
  const database = await getDb();
  if (!database) return DEFAULT_CREDIT_COSTS;

  const rows = await database
    .select()
    .from(systemConfig)
    .where(
      // fetch all shaping credit config keys
      eq(systemConfig.key, 'credit_cost_shaping_trial')
    );

  // Fetch all relevant keys in one query
  const allRows = await database
    .select()
    .from(systemConfig);

  const map = new Map(allRows.map(r => [r.key, r.value]));

  return {
    trial: parseInt(map.get('credit_cost_shaping_trial') ?? String(DEFAULT_CREDIT_COSTS.trial), 10),
    pro: parseInt(map.get('credit_cost_shaping_pro') ?? String(DEFAULT_CREDIT_COSTS.pro), 10),
    mega: parseInt(map.get('credit_cost_shaping_mega') ?? String(DEFAULT_CREDIT_COSTS.mega), 10),
    admin: parseInt(map.get('credit_cost_shaping_admin') ?? String(DEFAULT_CREDIT_COSTS.admin), 10),
    freeRunsPerMonthTrial: parseInt(map.get('shaping_free_runs_trial') ?? String(DEFAULT_CREDIT_COSTS.freeRunsPerMonthTrial), 10),
  };
}

/**
 * Seed the default credit cost config into system_config if not already present.
 * Call this once at startup.
 */
export async function seedCreditCostConfig(): Promise<void> {
  const database = await getDb();
  if (!database) return;

  const defaults: Array<{ key: string; value: string; description: string }> = [
    { key: 'credit_cost_shaping_trial', value: String(DEFAULT_CREDIT_COSTS.trial), description: 'Smart Shaping credits per LLM for trial users (0 = uses free run allowance)' },
    { key: 'credit_cost_shaping_pro', value: String(DEFAULT_CREDIT_COSTS.pro), description: 'Smart Shaping credits per LLM for pro users' },
    { key: 'credit_cost_shaping_mega', value: String(DEFAULT_CREDIT_COSTS.mega), description: 'Smart Shaping credits per LLM for mega users' },
    { key: 'credit_cost_shaping_admin', value: String(DEFAULT_CREDIT_COSTS.admin), description: 'Smart Shaping credits per LLM for admin users (0 = free)' },
    { key: 'shaping_free_runs_trial', value: String(DEFAULT_CREDIT_COSTS.freeRunsPerMonthTrial), description: 'Free Smart Shaping runs per month for trial users' },
  ];

  for (const d of defaults) {
    const existing = await database.select().from(systemConfig).where(eq(systemConfig.key, d.key)).limit(1);
    if (existing.length === 0) {
      await database.insert(systemConfig).values({
        key: d.key,
        value: d.value,
        description: d.description,
      });
    }
  }
}

/**
 * Get the effective credit cost for a user using Smart Shaping.
 * For trial users, checks the free-run allowance first.
 */
export async function getShapingCreditCost(
  userId: number,
  userRole: string,
  numModels: number
): Promise<FeatureCreditCost> {
  const config = await loadCreditCostConfig();
  const role = userRole as keyof Omit<CreditCostConfig, 'freeRunsPerMonthTrial'>;

  // Admins always free
  if (role === 'admin') {
    return { creditsPerLlm: 0, isFreeRun: true, freeRunsRemaining: -1, freeRunsLimit: -1 };
  }

  // Mega: 1 credit per LLM, no free-run concept
  if (role === 'mega') {
    return { creditsPerLlm: config.mega, isFreeRun: false, freeRunsRemaining: -1, freeRunsLimit: -1 };
  }

  // Pro: 2 credits per LLM, no free-run concept
  if (role === 'pro') {
    return { creditsPerLlm: config.pro, isFreeRun: false, freeRunsRemaining: -1, freeRunsLimit: -1 };
  }

  // Trial: check free-run allowance
  const database = await getDb();
  if (!database) {
    return { creditsPerLlm: 0, isFreeRun: false, freeRunsRemaining: 0, freeRunsLimit: config.freeRunsPerMonthTrial };
  }

  const freeRunKey = `shaping_free_runs_used_${userId}`;
  const freeRunResetKey = `shaping_free_runs_reset_${userId}`;

  const rows = await database.select().from(systemConfig).where(eq(systemConfig.key, freeRunKey)).limit(1);
  const resetRows = await database.select().from(systemConfig).where(eq(systemConfig.key, freeRunResetKey)).limit(1);

  const now = new Date();
  const lastReset = resetRows.length > 0 ? new Date(resetRows[0].value) : null;
  let usedRuns = rows.length > 0 ? parseInt(rows[0].value, 10) : 0;

  // Reset monthly counter if new month
  if (!lastReset || isNewMonthLocal(lastReset, now)) {
    usedRuns = 0;
    // Reset in DB
    if (rows.length > 0) {
      await database.update(systemConfig).set({ value: '0' }).where(eq(systemConfig.key, freeRunKey));
    }
    if (resetRows.length > 0) {
      await database.update(systemConfig).set({ value: now.toISOString() }).where(eq(systemConfig.key, freeRunResetKey));
    } else {
      await database.insert(systemConfig).values({ key: freeRunResetKey, value: now.toISOString(), description: `Shaping free run monthly reset timestamp for user ${userId}` });
    }
  }

  const freeRunsRemaining = Math.max(0, config.freeRunsPerMonthTrial - usedRuns);
  const isFreeRun = freeRunsRemaining > 0;

  return {
    creditsPerLlm: isFreeRun ? 0 : 0, // trial users either use free run or are blocked
    isFreeRun,
    freeRunsRemaining,
    freeRunsLimit: config.freeRunsPerMonthTrial,
  };
}

/**
 * Deduct shaping credits / increment free-run counter for a user.
 * Call this after a successful shaping run.
 */
export async function deductShapingCredits(
  userId: number,
  userRole: string,
  numModels: number
): Promise<void> {
  const database = await getDb();
  if (!database) return;

  const role = userRole as keyof Omit<CreditCostConfig, 'freeRunsPerMonthTrial'>;

  // Admin: nothing to deduct
  if (role === 'admin') return;

  // Pro / Mega: deduct from queryCount (each LLM costs N credits = N query count units)
  if (role === 'pro' || role === 'mega') {
    const config = await loadCreditCostConfig();
    const costPerLlm = role === 'pro' ? config.pro : config.mega;
    const totalCost = costPerLlm * numModels;
    // Each "extra credit" beyond the base 1 credit already charged by incrementQueryCount
    // We charge (costPerLlm - 1) additional increments per LLM
    const extraIncrements = Math.max(0, totalCost - numModels);
    if (extraIncrements > 0) {
      const userResult = await database.select({ queryCount: users.queryCount }).from(users).where(eq(users.id, userId)).limit(1);
      if (userResult.length > 0) {
        await database.update(users).set({ queryCount: (userResult[0].queryCount || 0) + extraIncrements }).where(eq(users.id, userId));
      }
    }
    return;
  }

  // Trial: increment free-run counter
  const freeRunKey = `shaping_free_runs_used_${userId}`;
  const existing = await database.select().from(systemConfig).where(eq(systemConfig.key, freeRunKey)).limit(1);
  if (existing.length > 0) {
    const current = parseInt(existing[0].value, 10);
    await database.update(systemConfig).set({ value: String(current + 1) }).where(eq(systemConfig.key, freeRunKey));
  } else {
    await database.insert(systemConfig).values({
      key: freeRunKey,
      value: '1',
      description: `Smart Shaping free runs used this month for user ${userId}`,
    });
  }
}

function isNewMonthLocal(lastDate: Date, currentDate: Date): boolean {
  return (
    lastDate.getFullYear() !== currentDate.getFullYear() ||
    lastDate.getMonth() !== currentDate.getMonth()
  );
}
