import { router, protectedProcedure, publicProcedure } from "./_core/trpc";
import { z } from "zod";
import * as db from "./db";
import { users, userCategoryWeights, userModelPreferences, referralLinks, referralClicks } from "../drizzle/schema";
import { eq, and, sql } from "drizzle-orm";
import crypto from "crypto";

// ─── Persona pill definitions ─────────────────────────────────────────────────
export const PERSONA_PILLS: Record<string, { label: string; category: string }[]> = {
  generic: [
    { label: "Save time on AI tasks", category: "productivity" },
    { label: "Find the best model for my work", category: "model-selection" },
    { label: "Compare AI accuracy", category: "accuracy" },
    { label: "Browse what works for others", category: "community" },
    { label: "Build better prompts", category: "prompt-engineering" },
  ],
  developers: [
    { label: "Code review & debugging", category: "coding" },
    { label: "Generate & refactor code", category: "coding" },
    { label: "API & architecture decisions", category: "coding" },
    { label: "Test AI for my product", category: "product" },
    { label: "Find the fastest model for my stack", category: "performance" },
  ],
  teachers: [
    { label: "Create lesson plans & materials", category: "education" },
    { label: "Explain concepts to students", category: "education" },
    { label: "Grade and give feedback faster", category: "education" },
    { label: "Build quizzes and assessments", category: "education" },
    { label: "Differentiate for diverse learners", category: "education" },
  ],
  legal: [
    { label: "Contract analysis & review", category: "legal" },
    { label: "Legal research & case summaries", category: "legal" },
    { label: "Compliance and regulatory checks", category: "legal" },
    { label: "Draft legal documents faster", category: "legal" },
    { label: "Find the most accurate model for legal text", category: "legal" },
  ],
  marketing: [
    { label: "Write headlines & ad copy", category: "marketing" },
    { label: "Generate social media content", category: "marketing" },
    { label: "A/B test messaging across models", category: "marketing" },
    { label: "SEO content & blog posts", category: "content" },
    { label: "Brand voice consistency", category: "marketing" },
  ],
  medical: [
    { label: "Clinical summaries & notes", category: "medical" },
    { label: "Patient education materials", category: "medical" },
    { label: "Research literature summaries", category: "medical" },
    { label: "Diagnostic accuracy comparison", category: "medical" },
    { label: "Find the most precise model for clinical text", category: "medical" },
  ],
  students: [
    { label: "Research and study help", category: "education" },
    { label: "Essay writing and editing", category: "writing" },
    { label: "Explain complex topics simply", category: "education" },
    { label: "Stretch my AI budget", category: "cost" },
    { label: "Find the best free model", category: "cost" },
  ],
  "small-business": [
    { label: "Save money on AI tools", category: "cost" },
    { label: "Customer emails & support", category: "customer-support" },
    { label: "Marketing copy on a budget", category: "marketing" },
    { label: "Automate repetitive tasks", category: "productivity" },
    { label: "Find the right AI for my workflow", category: "model-selection" },
  ],
  "product-managers": [
    { label: "Write PRDs and specs faster", category: "product" },
    { label: "User research synthesis", category: "product" },
    { label: "Test AI features before building", category: "product" },
    { label: "Stakeholder communication", category: "writing" },
    { label: "Competitive analysis", category: "research" },
  ],
  "customer-support": [
    { label: "Ticket response templates", category: "customer-support" },
    { label: "Fastest model for quick replies", category: "performance" },
    { label: "Tone and empathy in responses", category: "customer-support" },
    { label: "Knowledge base content", category: "customer-support" },
    { label: "Escalation summaries", category: "customer-support" },
  ],
  "content-creators": [
    { label: "Blog posts and long-form content", category: "content" },
    { label: "Video scripts and outlines", category: "content" },
    { label: "Social media captions", category: "marketing" },
    { label: "Repurpose content across formats", category: "content" },
    { label: "Find the most creative model", category: "creativity" },
  ],
};

export const PERSONA_ACCENT: Record<string, string> = {
  legal: "blue",
  medical: "blue",
  developers: "green",
  "product-managers": "green",
  marketing: "amber",
  "content-creators": "amber",
  teachers: "violet",
  students: "violet",
  "small-business": "orange",
  "customer-support": "orange",
  generic: "violet",
};

function generateReferralCode(): string {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

// ─── Onboarding Router ────────────────────────────────────────────────────────
export const onboardingRouter = router({
  getPills: publicProcedure
    .input(z.object({ persona: z.string().optional() }))
    .query(({ input }) => {
      const key = input.persona && PERSONA_PILLS[input.persona] ? input.persona : "generic";
      return {
        pills: PERSONA_PILLS[key],
        accentColor: PERSONA_ACCENT[key] ?? "violet",
        persona: key,
      };
    }),

  getStatus: protectedProcedure.query(async ({ ctx }) => {
    const database = await db.getDb();
    if (!database) throw new Error("DB unavailable");
    const [user] = await database.select({
      onboardingCompleted: users.onboardingCompleted,
      persona: users.persona,
      referralSource: users.referralSource,
    }).from(users).where(eq(users.id, ctx.user.id)).limit(1);
    return {
      completed: !!user?.onboardingCompleted,
      persona: user?.persona ?? null,
      referralSource: user?.referralSource ?? null,
    };
  }),

  complete: protectedProcedure
    .input(z.object({
      persona: z.string(),
      selectedPillCategories: z.array(z.string()),
      referralSource: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("DB unavailable");
      const now = Date.now();

      await database.update(users).set({
        onboardingCompleted: 1,
        persona: input.persona,
        referralSource: input.referralSource ?? "direct",
      }).where(eq(users.id, ctx.user.id));

      for (const category of input.selectedPillCategories) {
        await database.execute(sql`
          INSERT INTO user_category_weights (userId, category, weight, interactionCount, lastInteractedAt)
          VALUES (${ctx.user.id}, ${category}, 3.0, 3, ${now})
          ON DUPLICATE KEY UPDATE
            weight = weight + 3.0,
            interactionCount = interactionCount + 3,
            lastInteractedAt = ${now}
        `);
      }
      return { success: true };
    }),
});

// ─── Behavioral Router ────────────────────────────────────────────────────────
export const behaviorRouter = router({
  trackCategory: protectedProcedure
    .input(z.object({ category: z.string(), weight: z.number().default(1) }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) return { success: false };
      const now = Date.now();
      await database.execute(sql`
        INSERT INTO user_category_weights (userId, category, weight, interactionCount, lastInteractedAt)
        VALUES (${ctx.user.id}, ${input.category}, ${input.weight}, 1, ${now})
        ON DUPLICATE KEY UPDATE
          weight = weight + ${input.weight},
          interactionCount = interactionCount + 1,
          lastInteractedAt = ${now}
      `);
      return { success: true };
    }),

  trackModelWin: protectedProcedure
    .input(z.object({ modelId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) return { success: false };
      const now = Date.now();
      await database.execute(sql`
        INSERT INTO user_model_preferences (userId, modelId, winCount, totalTests, lastSelectedAt)
        VALUES (${ctx.user.id}, ${input.modelId}, 1, 1, ${now})
        ON DUPLICATE KEY UPDATE
          winCount = winCount + 1,
          totalTests = totalTests + 1,
          lastSelectedAt = ${now}
      `);
      return { success: true };
    }),

  trackModelTest: protectedProcedure
    .input(z.object({ modelId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) return { success: false };
      const now = Date.now();
      await database.execute(sql`
        INSERT INTO user_model_preferences (userId, modelId, winCount, totalTests, lastSelectedAt)
        VALUES (${ctx.user.id}, ${input.modelId}, 0, 1, ${now})
        ON DUPLICATE KEY UPDATE
          totalTests = totalTests + 1,
          lastSelectedAt = ${now}
      `);
      return { success: true };
    }),

  getTopCategories: protectedProcedure
    .input(z.object({ limit: z.number().default(5) }))
    .query(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) return [];
      const rows = await database.execute(sql`
        SELECT category, weight, interactionCount
        FROM user_category_weights
        WHERE userId = ${ctx.user.id}
        ORDER BY weight DESC
        LIMIT ${input.limit}
      `);
      return ((rows[0] as unknown) as any[]).map((r: any) => ({
        category: r.category as string,
        weight: r.weight as number,
        interactionCount: r.interactionCount as number,
      }));
    }),

  getPreferredModels: protectedProcedure
    .input(z.object({ limit: z.number().default(3) }))
    .query(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) return [];
      const rows = await database.execute(sql`
        SELECT modelId, winCount, totalTests,
               ROUND(winCount / NULLIF(totalTests, 0) * 100, 1) AS winRate
        FROM user_model_preferences
        WHERE userId = ${ctx.user.id} AND totalTests > 0
        ORDER BY winRate DESC, winCount DESC
        LIMIT ${input.limit}
      `);
      return ((rows[0] as unknown) as any[]).map((r: any) => ({
        modelId: r.modelId as string,
        winCount: r.winCount as number,
        totalTests: r.totalTests as number,
        winRate: r.winRate as number,
      }));
    }),
});

// ─── Referral Router ──────────────────────────────────────────────────────────
export const referralRouter = router({
  createLink: protectedProcedure
    .input(z.object({
      sharedResultId: z.number().optional(),
      sharedPrompt: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("DB unavailable");
      const code = generateReferralCode();
      const now = Date.now();
      await database.insert(referralLinks).values({
        sharerId: ctx.user.id,
        code,
        sharedResultId: input.sharedResultId ?? null,
        sharedPrompt: input.sharedPrompt ?? null,
        clickCount: 0,
        creditsAwarded: 0,
        createdAt: now,
      });
      return { code, url: `?ref=${code}` };
    }),

  trackClick: publicProcedure
    .input(z.object({ code: z.string(), visitorIp: z.string().optional() }))
    .mutation(async ({ input }) => {
      const database = await db.getDb();
      if (!database) return { success: false };
      const now = Date.now();
      const [link] = await database.select().from(referralLinks)
        .where(eq(referralLinks.code, input.code)).limit(1);
      if (!link) return { success: false };

      await database.update(referralLinks)
        .set({ clickCount: sql`clickCount + 1` })
        .where(eq(referralLinks.code, input.code));

      await database.insert(referralClicks).values({
        referralLinkId: link.id,
        visitorIp: input.visitorIp ?? null,
        visitedAt: now,
        convertedUserId: null,
      });
      return { success: true, sharerId: link.sharerId };
    }),

  awardCredits: protectedProcedure
    .input(z.object({ refCode: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) return { credited: false };
      const [link] = await database.select().from(referralLinks)
        .where(eq(referralLinks.code, input.refCode)).limit(1);
      if (!link || link.sharerId === ctx.user.id) return { credited: false };

      const clicks = link.clickCount;
      let creditsToAward = 0;
      if (clicks <= 10) creditsToAward = 1;
      else if (clicks <= 100) creditsToAward = 0.5;
      else if (link.creditsAwarded < 50) creditsToAward = Math.min(0.5, 50 - link.creditsAwarded);
      else return { credited: false, reason: "cap_reached" };

      // Award credits = reduce queryCount (lower = more remaining)
      await database.update(users)
        .set({ queryCount: sql`GREATEST(0, queryCount - ${Math.ceil(creditsToAward)})` })
        .where(eq(users.id, link.sharerId));

      await database.update(referralLinks)
        .set({ creditsAwarded: sql`creditsAwarded + ${creditsToAward}` })
        .where(eq(referralLinks.code, input.refCode));

      await database.update(referralClicks)
        .set({ convertedUserId: ctx.user.id })
        .where(and(
          eq(referralClicks.referralLinkId, link.id),
          sql`convertedUserId IS NULL`
        ));

      return { credited: true, creditsAwarded: creditsToAward };
    }),

  getStats: protectedProcedure.query(async ({ ctx }) => {
    const database = await db.getDb();
    if (!database) return { totalLinks: 0, totalClicks: 0, totalCreditsEarned: 0, totalConversions: 0 };
    const rows = await database.execute(sql`
      SELECT
        COUNT(*) AS totalLinks,
        COALESCE(SUM(clickCount), 0) AS totalClicks,
        COALESCE(SUM(creditsAwarded), 0) AS totalCreditsEarned,
        (SELECT COUNT(*) FROM referral_clicks rc
         JOIN referral_links rl ON rc.referralLinkId = rl.id
         WHERE rl.sharerId = ${ctx.user.id} AND rc.convertedUserId IS NOT NULL) AS totalConversions
      FROM referral_links
      WHERE sharerId = ${ctx.user.id}
    `);
    const stats = ((rows[0] as unknown) as any[])[0] ?? {};
    return {
      totalLinks: Number(stats.totalLinks ?? 0),
      totalClicks: Number(stats.totalClicks ?? 0),
      totalCreditsEarned: Number(stats.totalCreditsEarned ?? 0),
      totalConversions: Number(stats.totalConversions ?? 0),
    };
  }),
});
