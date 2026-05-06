import type { Express, Request, Response } from "express";
import express from "express";
import Stripe from "stripe";
import { createConnection } from "mysql2/promise";
import { subscriptions, paymentHistory, users } from "../drizzle/schema";
import { eq } from "drizzle-orm";

async function getDbConnection() {
  const url = new URL(process.env.DATABASE_URL!);
  return createConnection({
    host: url.hostname,
    port: parseInt(url.port || "4000"),
    user: url.username,
    password: url.password,
    database: url.pathname.slice(1),
    ssl: { rejectUnauthorized: true },
  });
}

async function getStripeWebhookConfig(): Promise<{
  secretKey: string;
  webhookSecret: string;
  enabled: boolean;
} | null> {
  try {
    const conn = await getDbConnection();
    const [rows] = await conn.execute(
      "SELECT `key`, value FROM system_config WHERE `key` IN ('stripe_secret_key','stripe_webhook_secret','stripe_enabled')"
    ) as any[];
    await conn.end();
    const cfg: Record<string, string> = {};
    for (const row of rows) cfg[row.key] = row.value;
    if (!cfg.stripe_secret_key) return null;
    return {
      secretKey: cfg.stripe_secret_key,
      webhookSecret: cfg.stripe_webhook_secret || "",
      enabled: cfg.stripe_enabled === "true",
    };
  } catch {
    return null;
  }
}

export function registerStripeWebhook(app: Express) {
  // CRITICAL: Must use express.raw() before express.json() for signature verification
  app.post(
    "/api/stripe/webhook",
    express.raw({ type: "application/json" }),
    async (req: Request, res: Response) => {
      const cfg = await getStripeWebhookConfig();
      if (!cfg || !cfg.enabled) {
        return res.status(400).json({ error: "Stripe not configured" });
      }

      const stripe = new Stripe(cfg.secretKey, { apiVersion: "2026-02-25.clover" });
      let event: Stripe.Event;

      try {
        const sig = req.headers["stripe-signature"] as string;
        if (!cfg.webhookSecret) {
          console.error("[Stripe Webhook] Rejected: stripe_webhook_secret not configured in system_config");
          return res.status(400).json({ error: "Webhook secret not configured" });
        }
        if (!sig) {
          console.error("[Stripe Webhook] Rejected: Missing stripe-signature header");
          return res.status(400).json({ error: "Missing stripe-signature header" });
        }
        event = stripe.webhooks.constructEvent(req.body, sig, cfg.webhookSecret);
      } catch (err: any) {
        console.error("[Stripe Webhook] Signature verification failed:", err.message);
        return res.status(400).json({ error: "Webhook signature verification failed" });
      }

      // Test events — return verification response
      if (event.id.startsWith("evt_test_")) {
        console.log("[Stripe Webhook] Test event detected:", event.type);
        return res.json({ verified: true });
      }

      console.log(`[Stripe Webhook] Processing event: ${event.type} (${event.id})`);

      try {
        const conn = await getDbConnection();

        switch (event.type) {
          case "checkout.session.completed": {
            const session = event.data.object as Stripe.Checkout.Session;
            const userId = parseInt(session.metadata?.user_id || session.client_reference_id || "0");
            const plan = (session.metadata?.plan as "pro" | "mega") || "pro";
            const customerId = session.customer as string;
            const subscriptionId = session.subscription as string;

            if (!userId) break;

            // Get card details from payment method if available
            let cardLast4: string | null = null;
            let cardBrand: string | null = null;
            if (session.payment_intent) {
              try {
                const pi = await stripe.paymentIntents.retrieve(session.payment_intent as string, {
                  expand: ["payment_method"],
                });
                const pm = pi.payment_method as Stripe.PaymentMethod;
                if (pm?.card) {
                  cardLast4 = pm.card.last4;
                  cardBrand = pm.card.brand;
                }
              } catch { /* ignore */ }
            }

            // Upsert subscription record
            const [existing] = await conn.execute(
              "SELECT id FROM subscriptions WHERE userId = ? LIMIT 1",
              [userId]
            ) as any[];

            if ((existing as any[]).length > 0) {
              await conn.execute(
                `UPDATE subscriptions SET stripeCustomerId=?, stripeSubscriptionId=?, plan=?, status='active',
                 cardLast4=?, cardBrand=?, cancelAtPeriodEnd=0, canceledAt=NULL, updatedAt=NOW()
                 WHERE userId=?`,
                [customerId, subscriptionId, plan, cardLast4, cardBrand, userId]
              );
            } else {
              await conn.execute(
                `INSERT INTO subscriptions (userId, stripeCustomerId, stripeSubscriptionId, plan, status, cardLast4, cardBrand)
                 VALUES (?, ?, ?, ?, 'active', ?, ?)`,
                [userId, customerId, subscriptionId, plan, cardLast4, cardBrand]
              );
            }

            // Update user role
            await conn.execute(
              "UPDATE users SET role=? WHERE id=?",
              [plan, userId]
            );

            // Record payment
            const amountCents = session.amount_total || 0;
            await conn.execute(
              `INSERT INTO payment_history (userId, stripeCustomerId, amountCents, currency, status, plan, cardLast4, cardBrand, description, paidAt)
               VALUES (?, ?, ?, ?, 'succeeded', ?, ?, ?, ?, NOW())`,
              [userId, customerId, amountCents, session.currency || "usd", plan, cardLast4, cardBrand, `${plan} plan subscription`]
            );

            console.log(`[Stripe Webhook] ✅ Checkout completed for user ${userId}, plan: ${plan}`);
            break;
          }

          case "customer.subscription.updated": {
            const sub = event.data.object as Stripe.Subscription;
            const customerId = sub.customer as string;
            const status = sub.status;
            const cancelAtPeriodEnd = sub.cancel_at_period_end ? 1 : 0;

            await conn.execute(
              `UPDATE subscriptions SET status=?, cancelAtPeriodEnd=?, updatedAt=NOW()
               WHERE stripeSubscriptionId=? OR stripeCustomerId=?`,
              [status, cancelAtPeriodEnd, sub.id, customerId]
            );

            // If canceled/expired, downgrade user to trial
            if (status === "canceled" || status === "unpaid") {
              const [subRows] = await conn.execute(
                "SELECT userId FROM subscriptions WHERE stripeSubscriptionId=?",
                [sub.id]
              ) as any[];
              if ((subRows as any[]).length > 0) {
                await conn.execute(
                  "UPDATE users SET role='trial' WHERE id=?",
                  [(subRows as any[])[0].userId]
                );
              }
            }

            console.log(`[Stripe Webhook] ✅ Subscription updated: ${sub.id}, status: ${status}`);
            break;
          }

          case "customer.subscription.deleted": {
            const sub = event.data.object as Stripe.Subscription;
            await conn.execute(
              "UPDATE subscriptions SET status='canceled', canceledAt=NOW(), updatedAt=NOW() WHERE stripeSubscriptionId=?",
              [sub.id]
            );
            const [subRows] = await conn.execute(
              "SELECT userId FROM subscriptions WHERE stripeSubscriptionId=?",
              [sub.id]
            ) as any[];
            if ((subRows as any[]).length > 0) {
              await conn.execute(
                "UPDATE users SET role='trial' WHERE id=?",
                [(subRows as any[])[0].userId]
              );
            }
            console.log(`[Stripe Webhook] ✅ Subscription deleted: ${sub.id}`);
            break;
          }

          case "invoice.payment_succeeded": {
            const invoice = event.data.object as Stripe.Invoice;
            const customerId = invoice.customer as string;
            const [subRows] = await conn.execute(
              "SELECT userId, plan FROM subscriptions WHERE stripeCustomerId=? LIMIT 1",
              [customerId]
            ) as any[];

            if ((subRows as any[]).length > 0) {
              const { userId, plan } = (subRows as any[])[0];
              await conn.execute(
                `INSERT INTO payment_history (userId, stripeCustomerId, stripeInvoiceId, amountCents, currency, status, plan, description, paidAt)
                 VALUES (?, ?, ?, ?, ?, 'succeeded', ?, ?, NOW())`,
                [userId, customerId, invoice.id, invoice.amount_paid, invoice.currency, plan, `${plan} plan renewal`]
              );
            }
            break;
          }

          case "invoice.payment_failed": {
            const invoice = event.data.object as Stripe.Invoice;
            const customerId = invoice.customer as string;
            const [subRows] = await conn.execute(
              "SELECT userId, plan FROM subscriptions WHERE stripeCustomerId=? LIMIT 1",
              [customerId]
            ) as any[];
            if ((subRows as any[]).length > 0) {
              const { userId, plan } = (subRows as any[])[0];
              await conn.execute(
                `INSERT INTO payment_history (userId, stripeCustomerId, stripeInvoiceId, amountCents, currency, status, plan, description, paidAt)
                 VALUES (?, ?, ?, ?, ?, 'failed', ?, ?, NOW())`,
                [userId, customerId, invoice.id, invoice.amount_due, invoice.currency, plan, `${plan} plan renewal failed`]
              );
            }
            break;
          }

          default:
            console.log(`[Stripe Webhook] Unhandled event type: ${event.type}`);
        }

        await conn.end();
      } catch (err: any) {
        console.error("[Stripe Webhook] Error processing event:", err);
        return res.status(500).json({ error: "Webhook processing failed" });
      }

      res.json({ received: true });
    }
  );
}
