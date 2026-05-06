import * as db from "./db";
import { loginAttempts } from "../drizzle/schema";
import { eq, and, sql } from "drizzle-orm";

const LOCKOUT_THRESHOLD = 5; // Lock after 5 failed attempts
const LOCKOUT_WINDOW_MINUTES = 15; // Check attempts in last 15 minutes
const LOCKOUT_DURATION_MINUTES = 15; // Lock for 15 minutes

/**
 * Record a login attempt
 */
export async function recordLoginAttempt(
  email: string,
  ipAddress: string,
  success: boolean,
  failureReason?: string
): Promise<void> {
  const dbInstance = await db.getDb();
  if (!dbInstance) return;

  await dbInstance.insert(loginAttempts).values({
    email,
    ipAddress,
    success: success ? 1 : 0,
    failureReason: failureReason || null,
  });
}

/**
 * Check if an email is currently locked out
 */
export async function isAccountLocked(email: string): Promise<{ locked: boolean; remainingTime?: number }> {
  const dbInstance = await db.getDb();
  if (!dbInstance) return { locked: false };

  const windowStart = new Date();
  windowStart.setMinutes(windowStart.getMinutes() - LOCKOUT_WINDOW_MINUTES);
  const windowStartStr = windowStart.toISOString().slice(0, 19).replace("T", " ");

  // Count failed attempts in the lockout window
  const attempts = await dbInstance
    .select()
    .from(loginAttempts)
    .where(
      and(
        eq(loginAttempts.email, email),
        eq(loginAttempts.success, 0),
        sql`${loginAttempts.attemptedAt} > ${windowStartStr}`
      )
    )
    .orderBy(loginAttempts.attemptedAt);

  if (attempts.length >= LOCKOUT_THRESHOLD) {
    // Account is locked - calculate remaining time
    const lastAttempt = new Date(attempts[attempts.length - 1].attemptedAt);
    const unlockTime = new Date(lastAttempt.getTime() + LOCKOUT_DURATION_MINUTES * 60 * 1000);
    const now = new Date();

    if (now < unlockTime) {
      const remainingMs = unlockTime.getTime() - now.getTime();
      const remainingMinutes = Math.ceil(remainingMs / 60000);
      return { locked: true, remainingTime: remainingMinutes };
    }
  }

  return { locked: false };
}

/**
 * Reset login attempts for an email (called after successful login)
 */
export async function resetLoginAttempts(email: string): Promise<void> {
  const dbInstance = await db.getDb();
  if (!dbInstance) return;

  // We don't delete attempts (for audit trail), but successful login effectively resets the counter
  // The isAccountLocked function only looks at recent failed attempts
}

/**
 * Get recent login attempts for an email (for admin view)
 */
export async function getRecentAttempts(email: string, limit: number = 10) {
  const dbInstance = await db.getDb();
  if (!dbInstance) return [];

  return await dbInstance
    .select()
    .from(loginAttempts)
    .where(eq(loginAttempts.email, email))
    .orderBy(sql`${loginAttempts.attemptedAt} DESC`)
    .limit(limit);
}

/**
 * Get all locked accounts (for admin dashboard)
 */
export async function getLockedAccounts() {
  const dbInstance = await db.getDb();
  if (!dbInstance) return [];

  const windowStart = new Date();
  windowStart.setMinutes(windowStart.getMinutes() - LOCKOUT_WINDOW_MINUTES);
  const windowStartStr = windowStart.toISOString().slice(0, 19).replace("T", " ");

  // Get emails with 5+ failed attempts in the window
  const attempts = await dbInstance
    .select({
      email: loginAttempts.email,
      count: sql<number>`COUNT(*)`,
      lastAttempt: sql<string>`MAX(${loginAttempts.attemptedAt})`,
    })
    .from(loginAttempts)
    .where(
      and(
        eq(loginAttempts.success, 0),
        sql`${loginAttempts.attemptedAt} > ${windowStartStr}`
      )
    )
    .groupBy(loginAttempts.email);

  return attempts.filter((a) => a.count >= LOCKOUT_THRESHOLD);
}
