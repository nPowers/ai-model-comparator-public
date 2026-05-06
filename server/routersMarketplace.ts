import { router, protectedProcedure, publicProcedure } from "./_core/trpc";
import { z } from "zod";
import * as db from "./db";
import { 
  userPrompts, 
  promptResults, 
  marketplacePrompts, 
  marketplaceResults,
  promptBookmarks,
  promptLikes,
  promptTags,
  users,
  forYouFeedback,
} from "../drizzle/schema";
import { eq, and, desc, asc, like, or, sql, inArray } from "drizzle-orm";

// Helper function to format author name as "Firstname L."
function formatAuthorName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 0) return "Anonymous";
  if (parts.length === 1) return parts[0];
  
  const firstName = parts[0];
  const lastInitial = parts[parts.length - 1][0].toUpperCase();
  return `${firstName} ${lastInitial}.`;
}

export const marketplaceRouter = router({
  // Publish a prompt from library to marketplace
  publishToMarketplace: protectedProcedure
    .input(z.object({
      promptId: z.number(),
      categoryTags: z.array(z.number()).max(5), // Max 5 tags per prompt
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection failed");
      }
      
      // Get the original prompt
      const [prompt] = await database
        .select()
        .from(userPrompts)
        .where(and(
          eq(userPrompts.id, input.promptId),
          eq(userPrompts.userId, ctx.user.id)
        ));
      
      if (!prompt) {
        throw new Error("Prompt not found");
      }
      
      // Get prompt results
      const results = await database
        .select()
        .from(promptResults)
        .where(eq(promptResults.userPromptId, input.promptId));
      
      // Format author name
      const authorName = formatAuthorName(ctx.user.name ?? '');
      
      // Insert into marketplace
      const [marketplacePrompt] = await database.insert(marketplacePrompts).values({
        originalPromptId: input.promptId,
        userId: ctx.user.id,
        authorName,
        promptText: prompt.promptText,
        categoryTags: JSON.stringify(input.categoryTags),
        likeCount: 0,
        viewCount: 0,
      });
      
      const marketplacePromptId = marketplacePrompt.insertId;
      
      // Copy results to marketplace_results
      if (results.length > 0) {
        await database.insert(marketplaceResults).values(
          results.map(result => ({
            marketplacePromptId,
            modelName: result.modelName,
            responseText: result.responseText,
            qualityScore: result.qualityScore,
            responseTime: result.responseTime,
            tokensUsed: result.tokensUsed,
          }))
        );
      }
      
      return { success: true, marketplacePromptId };
    }),

  // Get marketplace prompts with pagination and filtering
  getMarketplacePrompts: protectedProcedure
    .input(z.object({
      page: z.number().default(1),
      limit: z.number().default(20),
      sortBy: z.enum(['likes', 'views', 'date']).default('date'),
      searchQuery: z.string().optional(),
      tags: z.array(z.string()).optional(),
    }))
    .query(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection failed");
      }
      const offset = (input.page - 1) * input.limit;
      const userId = ctx.user.id;
      
      let orderBy;
      if (input.sortBy === 'likes') {
        orderBy = [desc(marketplacePrompts.likeCount)];
      } else if (input.sortBy === 'views') {
        orderBy = [desc(marketplacePrompts.viewCount)];
      } else {
        orderBy = [desc(marketplacePrompts.publishedAt)];
      }
      
      // Build where conditions
      let whereConditions = [];
      
      if (input.searchQuery) {
        whereConditions.push(
          like(marketplacePrompts.promptText, `%${input.searchQuery}%`)
        );
      }
      
      // Note: Tag filtering requires JSON_CONTAINS which is MySQL-specific
      // For simplicity, we'll fetch and filter in memory for now
      let prompts = await database
        .select()
        .from(marketplacePrompts)
        .orderBy(...orderBy)
        .limit(input.limit)
        .offset(offset);
      
      // Filter by tag names if provided
      if (input.tags && input.tags.length > 0) {
        // Convert tag names to IDs
        const tagRecords = await database
          .select()
          .from(promptTags)
          .where(sql`${promptTags.name} IN (${sql.join(input.tags.map(name => sql`${name}`), sql`, `)})`);
        const tagIds = tagRecords.map(t => t.id);
        
        if (tagIds.length > 0) {
          prompts = prompts.filter(prompt => {
            const promptTagIds = JSON.parse(prompt.categoryTags as string || '[]');
            return tagIds.some(tagId => promptTagIds.includes(tagId));
          });
        }
      }
      
      // Get result counts and like status
      const promptsWithCounts = await Promise.all(
        prompts.map(async (prompt) => {
          const results = await database
            .select()
            .from(marketplaceResults)
            .where(eq(marketplaceResults.marketplacePromptId, prompt.id));
          
          // Check if current user has liked this prompt
          const [like] = await database
            .select()
            .from(promptLikes)
            .where(and(
              eq(promptLikes.userId, userId),
              eq(promptLikes.marketplacePromptId, prompt.id)
            ));
          
          // Get tag names from prompt_tags table
          const tagIds = JSON.parse(prompt.categoryTags as string || '[]');
          const tagNames: string[] = [];
          if (tagIds.length > 0) {
            const tags = await database
              .select()
              .from(promptTags)
              .where(sql`${promptTags.id} IN (${sql.join(tagIds.map((id: number) => sql`${id}`), sql`, `)})`);
            tagNames.push(...tags.map(t => t.name));
          }
          
          // Check if current user has bookmarked this prompt
          const [bookmark] = await database
            .select({ id: promptBookmarks.id })
            .from(promptBookmarks)
            .where(and(
              eq(promptBookmarks.userId, userId),
              eq(promptBookmarks.marketplacePromptId, prompt.id)
            ))
            .limit(1);

          return {
            ...prompt,
            resultCount: results.length,
            categoryTags: tagNames,
            isLikedByUser: !!like,
            isBookmarkedByUser: !!bookmark,
          };
        })
      );
      
      return promptsWithCounts;
    }),

  // Get detailed marketplace prompt with results
  getMarketplacePromptDetails: publicProcedure
    .input(z.object({
      promptId: z.number(),
    }))
    .query(async ({ input }) => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection failed");
      }
      
      // Increment view count
      await database
        .update(marketplacePrompts)
        .set({ viewCount: sql`${marketplacePrompts.viewCount} + 1` })
        .where(eq(marketplacePrompts.id, input.promptId));
      
      const [prompt] = await database
        .select()
        .from(marketplacePrompts)
        .where(eq(marketplacePrompts.id, input.promptId));
      
      if (!prompt) {
        throw new Error("Prompt not found");
      }
      
      const results = await database
        .select()
        .from(marketplaceResults)
        .where(eq(marketplaceResults.marketplacePromptId, input.promptId));
      
      return {
        ...prompt,
        categoryTags: JSON.parse(prompt.categoryTags as string || '[]'),
        results,
      };
    }),

  // Like/unlike a marketplace prompt
  likeMarketplacePrompt: protectedProcedure
    .input(z.object({
      promptId: z.number(),
      isLiked: z.boolean(),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection failed");
      }
      
      if (input.isLiked) {
        // Check if like already exists
        const [existingLike] = await database
          .select()
          .from(promptLikes)
          .where(and(
            eq(promptLikes.userId, ctx.user.id),
            eq(promptLikes.marketplacePromptId, input.promptId)
          ));
        
        // Only insert if like doesn't exist
        if (!existingLike) {
          await database.insert(promptLikes).values({
            userId: ctx.user.id,
            marketplacePromptId: input.promptId,
          });
          
          // Increment like count only if like was added
          await database
            .update(marketplacePrompts)
            .set({ likeCount: sql`${marketplacePrompts.likeCount} + 1` })
            .where(eq(marketplacePrompts.id, input.promptId));
        }
      } else {
        // Remove like
        await database
          .delete(promptLikes)
          .where(and(
            eq(promptLikes.userId, ctx.user.id),
            eq(promptLikes.marketplacePromptId, input.promptId)
          ));
        
        // Decrement like count
        await database
          .update(marketplacePrompts)
          .set({ likeCount: sql`${marketplacePrompts.likeCount} - 1` })
          .where(eq(marketplacePrompts.id, input.promptId));
      }
      
      return { success: true };
    }),

  // Check if user has liked a prompt
  getUserLikeStatus: protectedProcedure
    .input(z.object({
      promptId: z.number(),
    }))
    .query(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection failed");
      }
      
      const [like] = await database
        .select()
        .from(promptLikes)
        .where(and(
          eq(promptLikes.userId, ctx.user.id),
          eq(promptLikes.marketplacePromptId, input.promptId)
        ));
      
      return { isLiked: !!like };
    }),

  // Bookmark a marketplace prompt
  bookmarkMarketplacePrompt: protectedProcedure
    .input(z.object({
      promptId: z.number(),
      isBookmarked: z.boolean(),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection failed");
      }
      
      // Check if bookmark already exists
      const [existingBookmark] = await database
        .select({ id: promptBookmarks.id })
        .from(promptBookmarks)
        .where(and(
          eq(promptBookmarks.userId, ctx.user.id),
          eq(promptBookmarks.marketplacePromptId, input.promptId)
        ))
        .limit(1);

      if (input.isBookmarked) {
        // Only insert if not already bookmarked (guard against duplicates)
        if (!existingBookmark) {
          await database.insert(promptBookmarks).values({
            userId: ctx.user.id,
            marketplacePromptId: input.promptId,
          });
        }
      } else {
        await database
          .delete(promptBookmarks)
          .where(and(
            eq(promptBookmarks.userId, ctx.user.id),
            eq(promptBookmarks.marketplacePromptId, input.promptId)
          ));
      }

      return { success: true, isBookmarked: input.isBookmarked };
    }),

  // Copy marketplace prompt to user's library
  copyMarketplacePrompt: protectedProcedure
    .input(z.object({
      promptId: z.number(),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection failed");
      }
      
      // Get marketplace prompt
      const [marketplacePrompt] = await database
        .select()
        .from(marketplacePrompts)
        .where(eq(marketplacePrompts.id, input.promptId));
      
      if (!marketplacePrompt) {
        throw new Error("Prompt not found");
      }
      
      // Get marketplace results
      const results = await database
        .select()
        .from(marketplaceResults)
        .where(eq(marketplaceResults.marketplacePromptId, input.promptId));
      
      // Insert into user's library
      const [userPrompt] = await database.insert(userPrompts).values({
        userId: ctx.user.id,
        promptText: marketplacePrompt.promptText,
        isFavorite: 0,
      });
      
      const userPromptId = userPrompt.insertId;
      
      // Copy results
      if (results.length > 0) {
        await database.insert(promptResults).values(
          results.map(result => ({
            userPromptId,
            modelName: result.modelName,
            responseText: result.responseText,
            qualityScore: result.qualityScore,
            responseTime: result.responseTime,
            tokensUsed: result.tokensUsed,
          }))
        );
      }
      
      return { success: true, userPromptId };
    }),

  // Get user's bookmarks
  getUserBookmarks: protectedProcedure
    .query(async ({ ctx }) => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection failed");
      }
      
      const bookmarks = await database
        .select()
        .from(promptBookmarks)
        .where(eq(promptBookmarks.userId, ctx.user.id))
        .orderBy(desc(promptBookmarks.bookmarkedAt));
      
      // Get prompt details for each bookmark, enriched with resolved tag names
      const bookmarksWithDetails = await Promise.all(
        bookmarks.map(async (bookmark) => {
          const [prompt] = await database
            .select()
            .from(marketplacePrompts)
            .where(eq(marketplacePrompts.id, bookmark.marketplacePromptId));
          
          if (!prompt) return null; // orphaned bookmark — marketplace prompt was deleted

          // Resolve tag IDs to names
          const tagIds: number[] = JSON.parse(prompt.categoryTags as string || '[]');
          let tagNames: string[] = [];
          if (tagIds.length > 0) {
            const tags = await database
              .select()
              .from(promptTags)
              .where(sql`${promptTags.id} IN (${sql.join(tagIds.map((id: number) => sql`${id}`), sql`, `)})`);
            tagNames = tags.map(t => t.name);
          }

          return {
            ...bookmark,
            prompt: {
              ...prompt,
              tags: tagNames,
            },
          };
        })
      );
      
      // Filter out orphaned bookmarks where the marketplace prompt was deleted
      return bookmarksWithDetails.filter((b): b is NonNullable<typeof b> => b !== null);
    }),
  
  // Get all category tags
  // Get persona-filtered "For You" prompts for logged-in users with a persona set
  getForYou: protectedProcedure
    .query(async ({ ctx }) => {
      const database = await db.getDb();
      if (!database) return [];

      // Get user's persona
      const userRow = await db.getUserById(ctx.user.id);
      const persona = userRow?.persona;
      if (!persona) return [];

      // Map persona slugs to relevant tag keywords
      const PERSONA_TAG_KEYWORDS: Record<string, string[]> = {
        // Persona keys from PERSONA_PILLS in routersOnboarding.ts
        developers: ['code', 'debug', 'api', 'sql', 'regex', 'test'],
        teachers: ['academic', 'writing', 'question', 'report'],
        legal: ['business', 'email', 'report'],
        medical: ['report', 'question', 'academic'],
        marketing: ['marketing', 'email', 'blog', 'product', 'creative'],
        students: ['academic', 'writing', 'question', 'brainstorm'],
        'small-business': ['business', 'marketing', 'email', 'product'],
        'product-managers': ['business', 'data', 'report', 'question'],
        'customer-support': ['email', 'writing', 'business'],
        'content-creators': ['creative', 'blog', 'email', 'brainstorm'],
        generic: ['creative', 'writing', 'email', 'question'],
        // Also support landing page slugs
        developer: ['code', 'debug', 'api', 'sql', 'regex', 'test'],
        teacher: ['academic', 'writing', 'question', 'report'],
        doctor: ['report', 'question', 'academic'],
        marketer: ['marketing', 'email', 'blog', 'product', 'creative'],
        writer: ['creative', 'blog', 'email', 'brainstorm'],
        student: ['academic', 'writing', 'question', 'brainstorm'],
        researcher: ['academic', 'data', 'report', 'question'],
        entrepreneur: ['business', 'marketing', 'email', 'product'],
        hr: ['email', 'writing', 'business'],
      };
      const keywords = PERSONA_TAG_KEYWORDS[persona] ?? [];
      if (keywords.length === 0) return [];

      // Get prompts the user has already disliked or dismissed — exclude them
      const negativeFeedback = await database
        .select({ promptId: forYouFeedback.promptId })
        .from(forYouFeedback)
        .where(
          and(
            eq(forYouFeedback.userId, ctx.user.id),
            sql`${forYouFeedback.signal} IN ('dislike', 'dismiss')`
          )
        );
      const excludedIds = negativeFeedback.map(r => r.promptId);

      // Get categories the user has explicitly liked (for boosting)
      const likedFeedback = await database
        .select({ category: forYouFeedback.category })
        .from(forYouFeedback)
        .where(
          and(
            eq(forYouFeedback.userId, ctx.user.id),
            eq(forYouFeedback.signal, 'like')
          )
        );
      const likedCategories = new Set(
        likedFeedback.map(r => r.category).filter(Boolean) as string[]
      );

      // Find matching tag IDs
      const allTags = await database.select().from(promptTags);
      const matchingTagIds = allTags
        .filter(t => keywords.some(k => t.name.toLowerCase().includes(k)))
        .map(t => t.id);
      // Also include tag IDs from liked categories for boosting
      const likedTagIds = allTags
        .filter(t => likedCategories.has(t.name.toLowerCase()))
        .map(t => t.id);
      const allRelevantTagIds = Array.from(new Set([...matchingTagIds, ...likedTagIds]));
      if (allRelevantTagIds.length === 0) return [];

      // Fetch active prompts and filter by matching tags in memory
      const allPrompts = await database
        .select()
        .from(marketplacePrompts)
        .where(sql`${marketplacePrompts.status} = 'active'`)
        .orderBy(desc(marketplacePrompts.likeCount))
        .limit(60);

      const scored = allPrompts
        .filter(p => {
          if (excludedIds.includes(p.id)) return false;
          const tagIds: number[] = JSON.parse(p.categoryTags as string || '[]');
          return tagIds.some(id => allRelevantTagIds.includes(id));
        })
        .map(p => {
          const tagIds: number[] = JSON.parse(p.categoryTags as string || '[]');
          // Boost score if prompt matches a liked category
          const likedBoost = tagIds.some(id => likedTagIds.includes(id)) ? 1000 : 0;
          return { ...p, _score: (p.likeCount ?? 0) + likedBoost };
        })
        .sort((a, b) => b._score - a._score)
        .slice(0, 8);

      return scored.map(({ _score, ...p }) => ({
        ...p,
        categoryTags: JSON.parse(p.categoryTags as string || '[]'),
      }));
    }),

  getTags: publicProcedure
    .query(async () => {
      const database = await db.getDb();
      if (!database) {
        throw new Error("Database connection failed");
      }
      
      const tags = await database
        .select()
        .from(promptTags)
        .orderBy(asc(promptTags.name));
      
      return tags;
    }),

  // Submit explicit feedback on a For You recommendation
  submitForYouFeedback: protectedProcedure
    .input(z.object({
      promptId: z.number().int().positive(),
      signal: z.enum(['like', 'dislike', 'dismiss']),
      category: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error('DB unavailable');
      const now = Date.now();

      // Upsert: one feedback row per user+prompt
      await database.execute(sql`
        INSERT INTO for_you_feedback (userId, promptId, signal, category, createdAt)
        VALUES (${ctx.user.id}, ${input.promptId}, ${input.signal}, ${input.category ?? null}, ${now})
        ON DUPLICATE KEY UPDATE
          signal = VALUES(signal),
          category = VALUES(category),
          createdAt = VALUES(createdAt)
      `);

      // If the user liked a prompt, boost the category weight for better future recs
      if (input.signal === 'like' && input.category) {
        await database.execute(sql`
          INSERT INTO user_category_weights (userId, category, weight, interactionCount, lastInteractedAt)
          VALUES (${ctx.user.id}, ${input.category}, 2.0, 1, ${now})
          ON DUPLICATE KEY UPDATE
            weight = weight + 2.0,
            interactionCount = interactionCount + 1,
            lastInteractedAt = ${now}
        `);
      }

      return { success: true };
    }),

  // Get the current user's feedback map for For You prompts
  getForYouFeedback: protectedProcedure
    .query(async ({ ctx }) => {
      const database = await db.getDb();
      if (!database) return {} as Record<number, string>;

      const rows = await database
        .select({
          promptId: forYouFeedback.promptId,
          signal: forYouFeedback.signal,
        })
        .from(forYouFeedback)
        .where(eq(forYouFeedback.userId, ctx.user.id));

      // Return as a map: { [promptId]: signal }
      return Object.fromEntries(rows.map(r => [r.promptId, r.signal])) as Record<number, string>;
    }),

  // Reset all For You feedback for the current user
  resetForYouFeedback: protectedProcedure
    .mutation(async ({ ctx }) => {
      const database = await db.getDb();
      if (!database) throw new Error('DB unavailable');

      await database
        .delete(forYouFeedback)
        .where(eq(forYouFeedback.userId, ctx.user.id));

      // Also clear any category weight boosts so recommendations start fresh
      await database.execute(sql`
        DELETE FROM user_category_weights WHERE userId = ${ctx.user.id}
      `);

      return { success: true };
    }),
});
