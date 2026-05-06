/**
 * Event Logger — records key user and admin actions to the event_logs table.
 * Call logEvent() from any tRPC procedure or middleware to create an audit trail.
 */

import * as db from './db';

export interface LogEventInput {
  userId?: number | null;
  eventType: string; // e.g. "user.login", "plan.upgrade", "admin.model_created"
  category: 'user' | 'admin' | 'payment' | 'security' | 'system';
  description: string;
  metadata?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
  severity?: 'info' | 'warning' | 'error' | 'critical';
}

export async function logEvent(input: LogEventInput): Promise<void> {
  try {
    const dbInstance = await db.getDb();
    if (!dbInstance) return;
    const { eventLogs } = await import('../drizzle/schema');
    await dbInstance.insert(eventLogs).values({
      userId: input.userId ?? null,
      eventType: input.eventType,
      category: input.category,
      description: input.description,
      metadata: input.metadata ? JSON.stringify(input.metadata) : null,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ? input.userAgent.substring(0, 512) : null,
      severity: input.severity ?? 'info',
    });
  } catch (err) {
    // Never let event logging failures break the main request
    console.error('[EventLogger] Failed to log event:', err);
  }
}

/**
 * Convenience wrappers for common event types
 */
export const Events = {
  userLogin: (userId: number, method: string, ip?: string) =>
    logEvent({ userId, eventType: 'user.login', category: 'user', description: `User logged in via ${method}`, metadata: { method }, ipAddress: ip }),

  userLogout: (userId: number, ip?: string) =>
    logEvent({ userId, eventType: 'user.logout', category: 'user', description: 'User logged out', ipAddress: ip }),

  userRegistered: (userId: number, email: string, method: string) =>
    logEvent({ userId, eventType: 'user.registered', category: 'user', description: `New user registered via ${method}`, metadata: { email, method } }),

  planUpgrade: (userId: number, fromPlan: string, toPlan: string) =>
    logEvent({ userId, eventType: 'plan.upgrade', category: 'payment', description: `Plan upgraded from ${fromPlan} to ${toPlan}`, metadata: { fromPlan, toPlan } }),

  planDowngrade: (userId: number, fromPlan: string, toPlan: string) =>
    logEvent({ userId, eventType: 'plan.downgrade', category: 'payment', description: `Plan downgraded from ${fromPlan} to ${toPlan}`, metadata: { fromPlan, toPlan } }),

  paymentSucceeded: (userId: number, amountCents: number, plan: string) =>
    logEvent({ userId, eventType: 'payment.succeeded', category: 'payment', description: `Payment of $${(amountCents / 100).toFixed(2)} for ${plan} plan succeeded`, metadata: { amountCents, plan } }),

  paymentFailed: (userId: number, reason: string) =>
    logEvent({ userId, eventType: 'payment.failed', category: 'payment', severity: 'warning', description: `Payment failed: ${reason}`, metadata: { reason } }),

  queryPackPurchased: (userId: number, queries: number, amountCents: number) =>
    logEvent({ userId, eventType: 'payment.query_pack', category: 'payment', description: `Query pack purchased: ${queries} queries for $${(amountCents / 100).toFixed(2)}`, metadata: { queries, amountCents } }),

  rateLimitHit: (userId: number, plan: string, limit: number) =>
    logEvent({ userId, eventType: 'security.rate_limit', category: 'security', severity: 'warning', description: `Rate limit reached for ${plan} plan (limit: ${limit})`, metadata: { plan, limit } }),

  adminRoleChange: (adminId: number, targetUserId: number, oldRole: string, newRole: string) =>
    logEvent({ userId: adminId, eventType: 'admin.role_change', category: 'admin', description: `Admin changed user #${targetUserId} role from ${oldRole} to ${newRole}`, metadata: { targetUserId, oldRole, newRole } }),

  adminModelCreated: (adminId: number, modelName: string) =>
    logEvent({ userId: adminId, eventType: 'admin.model_created', category: 'admin', description: `Admin created AI model: ${modelName}`, metadata: { modelName } }),

  adminModelDeleted: (adminId: number, modelName: string) =>
    logEvent({ userId: adminId, eventType: 'admin.model_deleted', category: 'admin', description: `Admin deleted AI model: ${modelName}`, metadata: { modelName } }),

  adminStripeConfigUpdated: (adminId: number, mode: string) =>
    logEvent({ userId: adminId, eventType: 'admin.stripe_config', category: 'admin', description: `Admin updated Stripe configuration (mode: ${mode})`, metadata: { mode } }),

  magicLinkRequested: (email: string, ip?: string) =>
    logEvent({ userId: null, eventType: 'security.magic_link_request', category: 'security', description: `Magic link requested for ${email}`, metadata: { email }, ipAddress: ip }),

  magicLinkVerified: (userId: number, email: string) =>
    logEvent({ userId, eventType: 'security.magic_link_verified', category: 'security', description: `Magic link verified for ${email}`, metadata: { email } }),

  promptInjectionBlocked: (userId: number | null, reason: string, ip?: string) =>
    logEvent({ userId, eventType: 'security.injection_blocked', category: 'security', severity: 'warning', description: `Prompt injection attempt blocked: ${reason}`, metadata: { reason }, ipAddress: ip }),
};
