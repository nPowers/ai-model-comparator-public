import { z } from "zod";
import { publicProcedure, router } from "./_core/trpc";
import * as db from "./db";
import { visitorSessions, pageViews, visitorEvents, users } from "../drizzle/schema";
import { eq, and, gte } from "drizzle-orm";

export const trackingRouter = router({
  // Initialize or get visitor session
  initSession: publicProcedure
    .input(
      z.object({
        fingerprint: z.string(),
        userAgent: z.string().optional(),
        referrer: z.string().optional(),
        utmSource: z.string().optional(),
        utmMedium: z.string().optional(),
        utmCampaign: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection not available");
      }

      // Check tracking consent from context user if logged in
      if (ctx.user && ctx.user.trackingConsent === 'opted_out') {
        return { sessionId: null, tracking: false };
      }

      // Check if session exists for this fingerprint
      const existingSessions = await database
        .select()
        .from(visitorSessions)
        .where(eq(visitorSessions.fingerprint, input.fingerprint))
        .limit(1);

      const now = new Date();
      const expiresAt = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000); // 90 days

      if (existingSessions.length > 0) {
        const session = existingSessions[0];
        
        // Update lastSeen and pageViews
        await database
          .update(visitorSessions)
          .set({
            lastSeen: now.toISOString(),
            pageViews: session.pageViews + 1,
            expiresAt: expiresAt.toISOString(),
            userId: ctx.user?.id || session.userId,
          })
          .where(eq(visitorSessions.id, session.id));

        return { sessionId: session.id, tracking: true };
      }

      // Create new session
      const result = await database.insert(visitorSessions).values({
        fingerprint: input.fingerprint,
        userId: ctx.user?.id,
        firstSeen: now.toISOString(),
        lastSeen: now.toISOString(),
        pageViews: 1,
        userAgent: input.userAgent,
        referrer: input.referrer,
        utmSource: input.utmSource,
        utmMedium: input.utmMedium,
        utmCampaign: input.utmCampaign,
        expiresAt: expiresAt.toISOString(),
      });

      const insertId = (result as any).insertId || result[0]?.insertId;
      return { sessionId: Number(insertId), tracking: true };
    }),

  // Track page view
  trackPageView: publicProcedure
    .input(
      z.object({
        sessionId: z.number(),
        pageUrl: z.string(),
        pageTitle: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection not available");
      }

      // Check tracking consent
      if (ctx.user && ctx.user.trackingConsent === 'opted_out') {
        return { success: false };
      }

      await database.insert(pageViews).values({
        sessionId: input.sessionId,
        userId: ctx.user?.id,
        pageUrl: input.pageUrl,
        pageTitle: input.pageTitle,
        createdAt: new Date().toISOString(),
      });

      return { success: true };
    }),

  // Track event (button click, form submit, etc.)
  trackEvent: publicProcedure
    .input(
      z.object({
        sessionId: z.number(),
        eventType: z.string(),
        eventTarget: z.string().optional(),
        eventData: z.any().optional(),
        pageUrl: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection not available");
      }

      // Check tracking consent
      if (ctx.user && ctx.user.trackingConsent === 'opted_out') {
        return { success: false };
      }

      await database.insert(visitorEvents).values({
        sessionId: input.sessionId,
        userId: ctx.user?.id,
        eventType: input.eventType,
        eventTarget: input.eventTarget,
        eventData: input.eventData,
        pageUrl: input.pageUrl,
        createdAt: new Date().toISOString(),
      });

      return { success: true };
    }),

  // Update page view with time on page and scroll depth
  updatePageView: publicProcedure
    .input(
      z.object({
        pageViewId: z.number(),
        timeOnPage: z.number().optional(),
        scrollDepth: z.number().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection not available");
      }

      await database
        .update(pageViews)
        .set({
          timeOnPage: input.timeOnPage,
          scrollDepth: input.scrollDepth,
        })
        .where(eq(pageViews.id, input.pageViewId));

      return { success: true };
    }),

  // Opt out of tracking
  optOut: publicProcedure.mutation(async ({ ctx }) => {
    if (!ctx.user) {
      // For anonymous users, just return success (handled client-side)
      return { success: true };
    }

    const database = await db.getDb();
    if (!database) {
      throw new Error("Database connection not available");
    }

    await database
      .update(users)
      .set({ trackingConsent: 'opted_out' })
      .where(eq(users.id, ctx.user.id));

    return { success: true };
  }),

  // Opt in to tracking
  optIn: publicProcedure.mutation(async ({ ctx }) => {
    if (!ctx.user) {
      return { success: true };
    }

    const database = await db.getDb();
    if (!database) {
      throw new Error("Database connection not available");
    }

    await database
      .update(users)
      .set({ trackingConsent: 'opted_in' })
      .where(eq(users.id, ctx.user.id));

    return { success: true };
  }),
});
