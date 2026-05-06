import Stripe from "stripe";
import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "./db";
import { subscriptions, paymentHistory, users } from "../drizzle/schema";
import { eq, desc } from "drizzle-orm";

// ─── Stripe instance factory ─────────────────────────────────────────────────
// Keys are read from system_config at runtime so admin can swap them without restart.

async function getStripeConfig(): Promise<{
  secretKey: string;
  publishableKey: string;
  webhookSecret: string;
  mode: "test" | "live";
  enabled: boolean;
} | null> {
  try {
    const mysql = await import("mysql2/promise");
    const url = new URL(process.env.DATABASE_URL!);
    const conn = await mysql.createConnection({
      host: url.hostname,
      port: parseInt(url.port || "4000"),
      user: url.username,
      password: url.password,
      database: url.pathname.slice(1),
      ssl: { rejectUnauthorized: true },
    });
    const [rows] = await conn.execute(
      "SELECT `key`, value FROM system_config WHERE `key` IN ('stripe_secret_key','stripe_publishable_key','stripe_webhook_secret','stripe_mode','stripe_enabled')"
    ) as any[];
    await conn.end();

    const cfg: Record<string, string> = {};
    for (const row of rows) cfg[row.key] = row.value;

    if (!cfg.stripe_secret_key || !cfg.stripe_publishable_key) return null;

    return {
      secretKey: cfg.stripe_secret_key,
      publishableKey: cfg.stripe_publishable_key,
      webhookSecret: cfg.stripe_webhook_secret || "",
      mode: (cfg.stripe_mode as "test" | "live") || "test",
      enabled: cfg.stripe_enabled === "true",
    };
  } catch {
    return null;
  }
}

function createStripeClient(secretKey: string): Stripe {
  return new Stripe(secretKey, { apiVersion: "2026-02-25.clover" });
}

// ─── Plan definitions ────────────────────────────────────────────────────────

export const PLANS = {
  pro: {
    name: "Pro",
    description: "For power users who need more queries and advanced features",
    priceMonthly: 999, // cents
    priceYearly: 9990,
    features: ["500 queries/month", "All AI models", "Prompt optimizer", "Export results", "Priority support"],
  },
  mega: {
    name: "Mega",
    description: "Unlimited access for teams and heavy users",
    priceMonthly: 2999,
    priceYearly: 29990,
    features: ["Unlimited queries", "All AI models", "All Pro features", "Team workspaces", "API access", "Dedicated support"],
  },
} as const;

export const QUERY_PACK = {
  name: "Query Pack",
  description: "50 extra queries added to your account immediately. No subscription required.",
  priceCents: 499, // $4.99
  queries: 50,
};

// ─── tRPC Router ─────────────────────────────────────────────────────────────

export const stripeRouter = router({
  // Get current subscription for logged-in user
  getSubscription: protectedProcedure.query(async ({ ctx }) => {
    const cfg = await getStripeConfig();
    if (!cfg || !cfg.enabled) {
      return { subscription: null, stripeEnabled: false };
    }

    const stripe = createStripeClient(cfg.secretKey);
    const db = await getDb();
    if (!db) return { subscription: null, stripeEnabled: true, mode: cfg.mode };
    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, ctx.user.id))
      .limit(1);

    if (!sub || !sub.stripeSubscriptionId) {
      return { subscription: sub || null, stripeEnabled: true, mode: cfg.mode };
    }

    // Refresh from Stripe to get latest status
    try {
      const stripeSub = await stripe.subscriptions.retrieve(sub.stripeSubscriptionId);
      // Update local record if status changed
      if (stripeSub.status !== sub.status) {
        await db
          .update(subscriptions)
          .set({ status: stripeSub.status })
          .where(eq(subscriptions.id, sub.id));
        sub.status = stripeSub.status;
      }
    } catch {
      // Stripe API unavailable, return cached data
    }

    return { subscription: sub, stripeEnabled: true, mode: cfg.mode };
  }),

  // Get payment history for logged-in user
  getPaymentHistory: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const history = await db
      .select()
      .from(paymentHistory)
      .where(eq(paymentHistory.userId, ctx.user.id))
      .orderBy(desc(paymentHistory.createdAt))
      .limit(50);
    return history;
  }),

  // Create Stripe Checkout Session
  createCheckoutSession: protectedProcedure
    .input(z.object({
      plan: z.enum(["pro", "mega"]),
      interval: z.enum(["month", "year"]).default("month"),
    }))
    .mutation(async ({ ctx, input }) => {
      const cfg = await getStripeConfig();
      if (!cfg || !cfg.enabled) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Payment processing is not enabled. Please contact support." });
      }

      const stripe = createStripeClient(cfg.secretKey);
      const planInfo = PLANS[input.plan];
      const amountCents = input.interval === "year" ? planInfo.priceYearly : planInfo.priceMonthly;
      const origin = (ctx.req as any).headers?.origin || process.env.VITE_APP_DOMAIN || "http://localhost:3000";

      // Get or create Stripe customer
      let stripeCustomerId: string;
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [existingSub] = await db
        .select({ stripeCustomerId: subscriptions.stripeCustomerId })
        .from(subscriptions)
        .where(eq(subscriptions.userId, ctx.user.id))
        .limit(1);

      if (existingSub?.stripeCustomerId) {
        stripeCustomerId = existingSub.stripeCustomerId;
      } else {
        const customer = await stripe.customers.create({
          email: ctx.user.email || undefined,
          name: ctx.user.name || undefined,
          metadata: { userId: ctx.user.id.toString() },
        });
        stripeCustomerId = customer.id;
      }

      // Create checkout session with inline price (no pre-created product needed)
      const session = await stripe.checkout.sessions.create({
        customer: stripeCustomerId,
        payment_method_types: ["card"],
        mode: "subscription",
        allow_promotion_codes: true,
        line_items: [{
          price_data: {
            currency: "usd",
            product_data: {
              name: `AI Model Comparator — ${planInfo.name} Plan`,
              description: planInfo.description,
            },
            unit_amount: amountCents,
            recurring: { interval: input.interval },
          },
          quantity: 1,
        }],
        client_reference_id: ctx.user.id.toString(),
        metadata: {
          user_id: ctx.user.id.toString(),
          plan: input.plan,
          customer_email: ctx.user.email || "",
          customer_name: ctx.user.name || "",
        },
        success_url: `${origin}/billing?success=true&plan=${input.plan}`,
        cancel_url: `${origin}/billing?canceled=true`,
      });

      return { url: session.url, sessionId: session.id };
    }),

  // Cancel subscription
  cancelSubscription: protectedProcedure.mutation(async ({ ctx }) => {
    const cfg = await getStripeConfig();
    if (!cfg || !cfg.enabled) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Payment processing is not enabled." });
    }

    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, ctx.user.id))
      .limit(1);

    if (!sub?.stripeSubscriptionId) {
      throw new TRPCError({ code: "NOT_FOUND", message: "No active subscription found." });
    }

    const stripe = createStripeClient(cfg.secretKey);
    await stripe.subscriptions.update(sub.stripeSubscriptionId, {
      cancel_at_period_end: true,
    });

    await db
      .update(subscriptions)
      .set({ cancelAtPeriodEnd: 1 as any })
      .where(eq(subscriptions.id, sub.id));

    return { success: true, message: "Subscription will cancel at end of billing period." };
  }),

  // Get Stripe publishable key for frontend (safe to expose)
  getPublishableKey: publicProcedure.query(async () => {
    const cfg = await getStripeConfig();
    if (!cfg || !cfg.enabled) return { publishableKey: null, mode: "test", enabled: false };
    return { publishableKey: cfg.publishableKey, mode: cfg.mode, enabled: cfg.enabled };
  }),

  // Get plan definitions
  getPlans: publicProcedure.query(() => {
    return PLANS;
  }),

  // ─── Admin procedures ──────────────────────────────────────────────────────

  // Get Stripe config (admin only — returns masked keys)
  adminGetConfig: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN" });
    }
    const cfg = await getStripeConfig();
    if (!cfg) {
      return {
        secretKey: "",
        publishableKey: "",
        webhookSecret: "",
        mode: "test" as const,
        enabled: false,
        configured: false,
      };
    }
    // Mask secret keys for display
    const mask = (key: string) => key ? `${key.slice(0, 7)}...${key.slice(-4)}` : "";
    return {
      secretKey: mask(cfg.secretKey),
      publishableKey: cfg.publishableKey, // publishable key is safe to show
      webhookSecret: mask(cfg.webhookSecret),
      mode: cfg.mode,
      enabled: cfg.enabled,
      configured: true,
    };
  }),

  // Save Stripe config (admin only)
  adminSaveConfig: protectedProcedure
    .input(z.object({
      secretKey: z.string().optional(),
      publishableKey: z.string().optional(),
      webhookSecret: z.string().optional(),
      mode: z.enum(["test", "live"]),
      enabled: z.boolean(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      const mysql = await import("mysql2/promise");
      const url = new URL(process.env.DATABASE_URL!);
      const conn = await mysql.createConnection({
        host: url.hostname,
        port: parseInt(url.port || "4000"),
        user: url.username,
        password: url.password,
        database: url.pathname.slice(1),
        ssl: { rejectUnauthorized: true },
      });

      const upsert = async (key: string, value: string) => {
        await conn.execute(
          "INSERT INTO system_config (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = ?",
          [key, value, value]
        );
      };

      if (input.secretKey && !input.secretKey.includes("...")) {
        await upsert("stripe_secret_key", input.secretKey);
      }
      if (input.publishableKey && !input.publishableKey.includes("...")) {
        await upsert("stripe_publishable_key", input.publishableKey);
      }
      if (input.webhookSecret && !input.webhookSecret.includes("...")) {
        await upsert("stripe_webhook_secret", input.webhookSecret);
      }
      await upsert("stripe_mode", input.mode);
      await upsert("stripe_enabled", input.enabled ? "true" : "false");

      await conn.end();
      return { success: true };
    }),

  // Test Stripe connection (admin only)
  adminTestConnection: protectedProcedure.mutation(async ({ ctx }) => {
    if (ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN" });
    }
    const cfg = await getStripeConfig();
    if (!cfg) {
      return { success: false, message: "Stripe keys not configured." };
    }
    try {
      const stripe = createStripeClient(cfg.secretKey);
      const account = await stripe.accounts.retrieve();
      return {
        success: true,
        message: `Connected to Stripe (${cfg.mode} mode). Account: ${account.email || account.id}`,
        mode: cfg.mode,
      };
    } catch (err: any) {
      return { success: false, message: `Connection failed: ${err.message}` };
    }
  }),

  // Buy a Query Pack (one-time purchase of 50 extra queries)
  buyQueryPack: protectedProcedure.mutation(async ({ ctx }) => {
    const cfg = await getStripeConfig();
    if (!cfg || !cfg.enabled) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Payment processing is not enabled. Please contact support." });
    }

    const stripe = createStripeClient(cfg.secretKey);
    const origin = (ctx.req as any).headers?.origin || process.env.VITE_APP_DOMAIN || "http://localhost:3000";

    // Get or create Stripe customer
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
    const [existingSub] = await db
      .select({ stripeCustomerId: subscriptions.stripeCustomerId })
      .from(subscriptions)
      .where(eq(subscriptions.userId, ctx.user.id))
      .limit(1);

    let stripeCustomerId: string;
    if (existingSub?.stripeCustomerId) {
      stripeCustomerId = existingSub.stripeCustomerId;
    } else {
      const customer = await stripe.customers.create({
        email: ctx.user.email || undefined,
        name: ctx.user.name || undefined,
        metadata: { userId: ctx.user.id.toString() },
      });
      stripeCustomerId = customer.id;
    }

    const session = await stripe.checkout.sessions.create({
      customer: stripeCustomerId,
      payment_method_types: ["card"],
      mode: "payment",
      allow_promotion_codes: true,
      line_items: [{
        price_data: {
          currency: "usd",
          product_data: {
            name: `AI Model Comparator — Query Pack (${QUERY_PACK.queries} queries)`,
            description: QUERY_PACK.description,
          },
          unit_amount: QUERY_PACK.priceCents,
        },
        quantity: 1,
      }],
      client_reference_id: ctx.user.id.toString(),
      metadata: {
        user_id: ctx.user.id.toString(),
        plan: "query_pack",
        queries_to_add: QUERY_PACK.queries.toString(),
        customer_email: ctx.user.email || "",
        customer_name: ctx.user.name || "",
      },
      success_url: `${origin}/billing?success=true&plan=query_pack`,
      cancel_url: `${origin}/billing?canceled=true`,
    });

    return { url: session.url, sessionId: session.id };
  }),

  // Get Query Pack info
  getQueryPackInfo: publicProcedure.query(() => {
    return QUERY_PACK;
  }),

  // Get subscription stats for admin dashboard
  adminGetStats: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN" });
    }
    const mysql = await import("mysql2/promise");
    const url = new URL(process.env.DATABASE_URL!);
    const conn = await mysql.createConnection({
      host: url.hostname,
      port: parseInt(url.port || "4000"),
      user: url.username,
      password: url.password,
      database: url.pathname.slice(1),
      ssl: { rejectUnauthorized: true },
    });

    const [activeRows] = await conn.execute(
      "SELECT plan, COUNT(*) as count FROM subscriptions WHERE status = 'active' GROUP BY plan"
    ) as any[];
    const [revenueRows] = await conn.execute(
      "SELECT SUM(amountCents) as total FROM payment_history WHERE status = 'succeeded'"
    ) as any[];

    await conn.end();

    const byPlan: Record<string, number> = {};
    for (const row of activeRows) byPlan[row.plan] = Number(row.count);

    return {
      activeSubscriptions: Object.values(byPlan).reduce((a, b) => a + b, 0),
      byPlan,
      totalRevenueCents: Number((revenueRows as any[])[0]?.total || 0),
    };
  }),
});
