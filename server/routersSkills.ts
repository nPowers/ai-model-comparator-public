/**
 * Skills Router — Phase 146-B/C/D
 * Handles: skill library CRUD, optimizer, marketplace publish/browse/like/bookmark
 */
import { router, protectedProcedure, publicProcedure, adminProcedure } from "./_core/trpc";
import { z } from "zod";
import * as db from "./db";
import {
  userSkills,
  skillTestResults,
  marketplaceSkills,
  skillLikes,
  skillBookmarks,
  aiModels,
  promptTags,
  users,
} from "../drizzle/schema";
import { eq, and, desc, asc, like, sql, or } from "drizzle-orm";
import { optimizeSkill, cleanSkillText } from "./skillOptimizer";
import { assertSkillSafe } from "./skillScanner";
import { notifyOwner } from "./_core/notification";

// Helper: format author name as "Firstname L."
function formatAuthorName(fullName: string): string {
  const parts = (fullName ?? "").trim().split(/\s+/);
  if (parts.length === 0) return "Anonymous";
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

export const skillsRouter = router({

  // ─── Library CRUD ──────────────────────────────────────────────────────────

  /** Create a new skill in the user's library */
  createSkill: protectedProcedure
    .input(z.object({
      title: z.string().min(1).max(200),
      skillText: z.string().min(1).max(20000),
      targetModel: z.string().optional(),
      isFavorite: z.boolean().default(false),
      isPublic: z.boolean().default(false),
      categoryTags: z.array(z.number()).max(5).default([]),
      installInstructions: z.string().max(5000).optional(),
      parentSkillId: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      assertSkillSafe(input.skillText);
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      const [inserted] = await database.insert(userSkills).values({
        userId: ctx.user.id,
        title: input.title.trim(),
        skillText: cleanSkillText(input.skillText),
        targetModel: input.targetModel ?? null,
        isFavorite: input.isFavorite ? 1 : 0,
        isPublic: input.isPublic ? 1 : 0,
        categoryTags: JSON.stringify(input.categoryTags),
        installInstructions: input.installInstructions ?? null,
        parentSkillId: input.parentSkillId ?? null,
      });

      return { success: true, skillId: inserted.insertId };
    }),

  /** Get all skills for the current user */
  getUserSkills: protectedProcedure
    .input(z.object({
      sortBy: z.enum(["date", "favorites", "alphabetical"]).default("date"),
      filterModel: z.string().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      let orderBy;
      if (input.sortBy === "favorites") {
        orderBy = [desc(userSkills.isFavorite), desc(userSkills.createdAt)];
      } else if (input.sortBy === "alphabetical") {
        orderBy = [asc(userSkills.title)];
      } else {
        orderBy = [desc(userSkills.createdAt)];
      }

      let skills = await database
        .select()
        .from(userSkills)
        .where(eq(userSkills.userId, ctx.user.id))
        .orderBy(...orderBy);

      if (input.filterModel) {
        skills = skills.filter(
          (s) => s.targetModel === input.filterModel || s.targetModel === null
        );
      }

      return skills.map((s) => ({
        ...s,
        categoryTags: JSON.parse((s.categoryTags as string) || "[]") as number[],
      }));
    }),

  /** Get a single skill with test results */
  getSkillDetails: protectedProcedure
    .input(z.object({ skillId: z.number() }))
    .query(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      const [skill] = await database
        .select()
        .from(userSkills)
        .where(and(eq(userSkills.id, input.skillId), eq(userSkills.userId, ctx.user.id)));

      if (!skill) throw new Error("Skill not found");

      const testResults = await database
        .select()
        .from(skillTestResults)
        .where(eq(skillTestResults.userSkillId, input.skillId))
        .orderBy(desc(skillTestResults.createdAt));

      return {
        ...skill,
        categoryTags: JSON.parse((skill.categoryTags as string) || "[]") as number[],
        testResults,
      };
    }),

  /** Update skill text or metadata */
  updateSkill: protectedProcedure
    .input(z.object({
      skillId: z.number(),
      title: z.string().min(1).max(200).optional(),
      skillText: z.string().min(1).max(20000).optional(),
      targetModel: z.string().nullable().optional(),
      installInstructions: z.string().max(5000).nullable().optional(),
      categoryTags: z.array(z.number()).max(5).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      if (input.skillText !== undefined) assertSkillSafe(input.skillText);
      const updates: Record<string, unknown> = {};
      if (input.title !== undefined) updates.title = input.title.trim();
      if (input.skillText !== undefined) updates.skillText = cleanSkillText(input.skillText);
      if (input.targetModel !== undefined) updates.targetModel = input.targetModel;
      if (input.installInstructions !== undefined) updates.installInstructions = input.installInstructions;
      if (input.categoryTags !== undefined) updates.categoryTags = JSON.stringify(input.categoryTags);

      await database
        .update(userSkills)
        .set(updates)
        .where(and(eq(userSkills.id, input.skillId), eq(userSkills.userId, ctx.user.id)));

      return { success: true };
    }),

  /** Toggle favorite */
  toggleFavorite: protectedProcedure
    .input(z.object({ skillId: z.number(), isFavorite: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      await database
        .update(userSkills)
        .set({ isFavorite: input.isFavorite ? 1 : 0 })
        .where(and(eq(userSkills.id, input.skillId), eq(userSkills.userId, ctx.user.id)));

      return { success: true };
    }),

  /** Delete a skill and its test results */
  deleteSkill: protectedProcedure
    .input(z.object({ skillId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      await database
        .delete(skillTestResults)
        .where(eq(skillTestResults.userSkillId, input.skillId));

      await database
        .delete(userSkills)
        .where(and(eq(userSkills.id, input.skillId), eq(userSkills.userId, ctx.user.id)));

      return { success: true };
    }),

  // ─── Skill Optimizer ───────────────────────────────────────────────────────

  /** Optimize a skill for a specific model/provider */
  optimizeSkill: protectedProcedure
    .input(z.object({
      skillId: z.number().optional(),
      skillText: z.string().min(1).max(20000),
      targetModel: z.string(),
      targetProvider: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      const result = await optimizeSkill(
        input.skillText,
        input.targetProvider,
        input.targetModel
      );
      return result;
    }),

  /** Save an optimized variant as a new skill (child of parent) */
  saveOptimizedVariant: protectedProcedure
    .input(z.object({
      parentSkillId: z.number(),
      title: z.string().min(1).max(200),
      skillText: z.string().min(1).max(20000),
      targetModel: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      // Verify parent belongs to user
      const [parent] = await database
        .select({ id: userSkills.id })
        .from(userSkills)
        .where(and(eq(userSkills.id, input.parentSkillId), eq(userSkills.userId, ctx.user.id)));

      if (!parent) throw new Error("Parent skill not found");

      const [inserted] = await database.insert(userSkills).values({
        userId: ctx.user.id,
        title: input.title,
        skillText: input.skillText,
        targetModel: input.targetModel,
        isFavorite: 0,
        isPublic: 0,
        categoryTags: JSON.stringify([]),
        parentSkillId: input.parentSkillId,
      });

      return { success: true, skillId: inserted.insertId };
    }),

  // ─── Marketplace ───────────────────────────────────────────────────────────

  /** Publish a skill to the marketplace */
  publishToMarketplace: protectedProcedure
    .input(z.object({
      skillId: z.number(),
      categoryTags: z.array(z.number()).max(5).default([]),
      installInstructions: z.string().max(5000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      const [skill] = await database
        .select()
        .from(userSkills)
        .where(and(eq(userSkills.id, input.skillId), eq(userSkills.userId, ctx.user.id)));

      if (!skill) throw new Error("Skill not found");

      // Re-scan before publishing to marketplace
      assertSkillSafe(skill.skillText ?? '');

      const authorName = formatAuthorName(ctx.user.name ?? "");

      const [inserted] = await database.insert(marketplaceSkills).values({
        originalSkillId: input.skillId,
        userId: ctx.user.id,
        authorName,
        title: skill.title,
        skillText: skill.skillText,
        targetModel: skill.targetModel ?? null,
        categoryTags: JSON.stringify(input.categoryTags),
        installInstructions: input.installInstructions ?? skill.installInstructions ?? null,
        likeCount: 0,
        viewCount: 0,
      });

      // Mark skill as public
      await database
        .update(userSkills)
        .set({ isPublic: 1 })
        .where(eq(userSkills.id, input.skillId));

      await notifyOwner({
        title: "New Skill Published to Marketplace",
        content: `${ctx.user.name} published "${skill.title}" to the Skills Marketplace.`,
      });

      return { success: true, marketplaceSkillId: inserted.insertId };
    }),

  /** Browse marketplace skills (public — guests see cards, login gate for full text) */
  getMarketplaceSkills: publicProcedure
    .input(z.object({
      page: z.number().default(1),
      limit: z.number().default(20),
      sortBy: z.enum(["likes", "views", "date"]).default("date"),
      searchQuery: z.string().optional(),
      filterModel: z.string().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      const offset = (input.page - 1) * input.limit;
      const userId = (ctx as any).user?.id ?? null;

      let orderBy;
      if (input.sortBy === "likes") orderBy = [desc(marketplaceSkills.likeCount)];
      else if (input.sortBy === "views") orderBy = [desc(marketplaceSkills.viewCount)];
      else orderBy = [desc(marketplaceSkills.publishedAt)];

      let skills = await database
        .select()
        .from(marketplaceSkills)
        .orderBy(...orderBy)
        .limit(input.limit)
        .offset(offset);

      if (input.searchQuery) {
        const q = input.searchQuery.toLowerCase();
        skills = skills.filter(
          (s) =>
            s.title.toLowerCase().includes(q) ||
            s.skillText.toLowerCase().includes(q)
        );
      }

      if (input.filterModel) {
        skills = skills.filter(
          (s) => s.targetModel === input.filterModel || s.targetModel === null
        );
      }

      // Enrich with like/bookmark status for logged-in users
      const enriched = await Promise.all(
        skills.map(async (skill) => {
          let isLikedByUser = false;
          let isBookmarkedByUser = false;

          if (userId) {
            const [likeRow] = await database
              .select({ id: skillLikes.id })
              .from(skillLikes)
              .where(and(eq(skillLikes.userId, userId), eq(skillLikes.marketplaceSkillId, skill.id)))
              .limit(1);
            isLikedByUser = !!likeRow;

            const [bookmarkRow] = await database
              .select({ id: skillBookmarks.id })
              .from(skillBookmarks)
              .where(and(eq(skillBookmarks.userId, userId), eq(skillBookmarks.marketplaceSkillId, skill.id)))
              .limit(1);
            isBookmarkedByUser = !!bookmarkRow;
          }

          const tagIds = JSON.parse((skill.categoryTags as string) || "[]") as number[];
          let tagNames: string[] = [];
          if (tagIds.length > 0) {
            const tags = await database
              .select({ name: promptTags.name })
              .from(promptTags)
              .where(sql`${promptTags.id} IN (${sql.join(tagIds.map((id) => sql`${id}`), sql`, `)})`);
            tagNames = tags.map((t) => t.name);
          }

          return {
            ...skill,
            categoryTags: tagNames,
            isLikedByUser,
            isBookmarkedByUser,
            // Only expose first 300 chars of skill text for guests (login gate)
            skillTextPreview: skill.skillText.slice(0, 300),
            skillText: userId ? skill.skillText : null,
          };
        })
      );

      return enriched;
    }),

  /** Get full marketplace skill details (requires login) */
  getMarketplaceSkillDetails: protectedProcedure
    .input(z.object({ skillId: z.number() }))
    .query(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      // Increment view count
      await database
        .update(marketplaceSkills)
        .set({ viewCount: sql`${marketplaceSkills.viewCount} + 1` })
        .where(eq(marketplaceSkills.id, input.skillId));

      const [skill] = await database
        .select()
        .from(marketplaceSkills)
        .where(eq(marketplaceSkills.id, input.skillId));

      if (!skill) throw new Error("Skill not found");

      const [likeRow] = await database
        .select({ id: skillLikes.id })
        .from(skillLikes)
        .where(and(eq(skillLikes.userId, ctx.user.id), eq(skillLikes.marketplaceSkillId, input.skillId)))
        .limit(1);

      const [bookmarkRow] = await database
        .select({ id: skillBookmarks.id })
        .from(skillBookmarks)
        .where(and(eq(skillBookmarks.userId, ctx.user.id), eq(skillBookmarks.marketplaceSkillId, input.skillId)))
        .limit(1);

      return {
        ...skill,
        categoryTags: JSON.parse((skill.categoryTags as string) || "[]"),
        isLikedByUser: !!likeRow,
        isBookmarkedByUser: !!bookmarkRow,
      };
    }),

  /** Like / unlike a marketplace skill */
  likeMarketplaceSkill: protectedProcedure
    .input(z.object({ skillId: z.number(), isLiked: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      if (input.isLiked) {
        const [existing] = await database
          .select({ id: skillLikes.id })
          .from(skillLikes)
          .where(and(eq(skillLikes.userId, ctx.user.id), eq(skillLikes.marketplaceSkillId, input.skillId)))
          .limit(1);

        if (!existing) {
          await database.insert(skillLikes).values({
            userId: ctx.user.id,
            marketplaceSkillId: input.skillId,
          });
          await database
            .update(marketplaceSkills)
            .set({ likeCount: sql`${marketplaceSkills.likeCount} + 1` })
            .where(eq(marketplaceSkills.id, input.skillId));
        }
      } else {
        await database
          .delete(skillLikes)
          .where(and(eq(skillLikes.userId, ctx.user.id), eq(skillLikes.marketplaceSkillId, input.skillId)));
        await database
          .update(marketplaceSkills)
          .set({ likeCount: sql`${marketplaceSkills.likeCount} - 1` })
          .where(eq(marketplaceSkills.id, input.skillId));
      }

      return { success: true };
    }),

  /** Bookmark / unbookmark a marketplace skill */
  bookmarkMarketplaceSkill: protectedProcedure
    .input(z.object({ skillId: z.number(), isBookmarked: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      if (input.isBookmarked) {
        const [existing] = await database
          .select({ id: skillBookmarks.id })
          .from(skillBookmarks)
          .where(and(eq(skillBookmarks.userId, ctx.user.id), eq(skillBookmarks.marketplaceSkillId, input.skillId)))
          .limit(1);

        if (!existing) {
          await database.insert(skillBookmarks).values({
            userId: ctx.user.id,
            marketplaceSkillId: input.skillId,
          });
        }
      } else {
        await database
          .delete(skillBookmarks)
          .where(and(eq(skillBookmarks.userId, ctx.user.id), eq(skillBookmarks.marketplaceSkillId, input.skillId)));
      }

      return { success: true };
    }),

  /** Copy a marketplace skill to the user's personal library */
  copyToLibrary: protectedProcedure
    .input(z.object({ skillId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      const [skill] = await database
        .select()
        .from(marketplaceSkills)
        .where(eq(marketplaceSkills.id, input.skillId));

      if (!skill) throw new Error("Skill not found");

      const [inserted] = await database.insert(userSkills).values({
        userId: ctx.user.id,
        title: `${skill.title} (copy)`,
        skillText: skill.skillText,
        targetModel: skill.targetModel ?? null,
        isFavorite: 0,
        isPublic: 0,
        categoryTags: skill.categoryTags ?? JSON.stringify([]),
        installInstructions: skill.installInstructions ?? null,
        parentSkillId: null,
      });

      return { success: true, skillId: inserted.insertId };
    }),

  /** Get user's bookmarked marketplace skills */
  getUserSkillBookmarks: protectedProcedure
    .query(async ({ ctx }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      const bookmarks = await database
        .select()
        .from(skillBookmarks)
        .where(eq(skillBookmarks.userId, ctx.user.id))
        .orderBy(desc(skillBookmarks.bookmarkedAt));

      const skillIds = bookmarks.map((b) => b.marketplaceSkillId);
      if (skillIds.length === 0) return [];

      const skills = await database
        .select()
        .from(marketplaceSkills)
        .where(sql`${marketplaceSkills.id} IN (${sql.join(skillIds.map((id) => sql`${id}`), sql`, `)})`);

      return skills.map((s) => ({
        ...s,
        categoryTags: JSON.parse((s.categoryTags as string) || "[]"),
        isBookmarkedByUser: true,
        isLikedByUser: false,
      }));
    }),

  /** Get all active models that support skills (for optimizer dropdown) */
  getSkillCompatibleModels: protectedProcedure
    .query(async () => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      const models = await database
        .select({
          id: aiModels.id,
          name: aiModels.name,
          provider: aiModels.provider,
          modelId: aiModels.modelId,
          supportsSkills: aiModels.supportsSkills,
          skillFormat: aiModels.skillFormat,
        })
        .from(aiModels)
        .where(and(eq(aiModels.isActive, 1), eq(aiModels.supportsSkills, 1)))
        .orderBy(asc(aiModels.name));

      return models;
    }),

  /** Admin: list all marketplace skills with author info and like counts */
  listAdmin: adminProcedure
    .query(async () => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      const skills = await database
        .select({
          id: marketplaceSkills.id,
          title: marketplaceSkills.title,
          authorName: marketplaceSkills.authorName,
          userId: marketplaceSkills.userId,
          targetModel: marketplaceSkills.targetModel,
          likeCount: marketplaceSkills.likeCount,
          viewCount: marketplaceSkills.viewCount,
          publishedAt: marketplaceSkills.publishedAt,
          skillTextPreview: sql<string>`SUBSTRING(${marketplaceSkills.skillText}, 1, 200)`,
        })
        .from(marketplaceSkills)
        .orderBy(desc(marketplaceSkills.publishedAt));

      // Get total user skill count
      const [{ total: totalUserSkills }] = await database
        .select({ total: sql<number>`COUNT(*)` })
        .from(userSkills);

      return {
        skills,
        stats: {
          totalUserSkills: Number(totalUserSkills),
          totalMarketplaceSkills: skills.length,
          totalLikes: skills.reduce((sum, s) => sum + (s.likeCount || 0), 0),
        },
      };
    }),

  /** Public: scan skill text for security issues (used for inline warnings in the UI) */
  scan: publicProcedure
    .input(z.object({ skillText: z.string().max(10000) }))
    .mutation(async ({ input }) => {
      const { scanSkillText } = await import("./skillScanner");
      return scanSkillText(input.skillText);
    }),

  /** Admin: delete a marketplace skill */
  adminDeleteSkill: adminProcedure
    .input(z.object({ skillId: z.number() }))
    .mutation(async ({ input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      await database.delete(skillLikes).where(eq(skillLikes.marketplaceSkillId, input.skillId));
      await database.delete(skillBookmarks).where(eq(skillBookmarks.marketplaceSkillId, input.skillId));
      await database.delete(marketplaceSkills).where(eq(marketplaceSkills.id, input.skillId));

      return { success: true };
    }),
});
