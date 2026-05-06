import { router, protectedProcedure } from "./_core/trpc";
import { z } from "zod";
import * as db from "./db";
import { userPrompts, promptResults, promptTags } from "../drizzle/schema";
import { eq, and, desc, asc } from "drizzle-orm";
import { invokeLLM } from "./_core/llm";

export const promptLibraryRouter = router({
  // Check if a prompt text is already saved in the user's library
  isPromptSaved: protectedProcedure
    .input(z.object({
      promptText: z.string().min(1),
    }))
    .query(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");
      const [existing] = await database
        .select({ id: userPrompts.id })
        .from(userPrompts)
        .where(and(
          eq(userPrompts.userId, ctx.user.id),
          eq(userPrompts.promptText, input.promptText.trim())
        ))
        .limit(1);
      return { saved: !!existing, promptId: existing?.id ?? null };
    }),

  // Save (or upsert) a prompt with its comparison results to the user's library
  savePromptToLibrary: protectedProcedure
    .input(z.object({
      promptText: z.string().min(1),
      results: z.array(z.object({
        modelName: z.string(),
        responseText: z.string(),
        qualityScore: z.number().optional(),
        responseTime: z.number().optional(),
        tokensUsed: z.number().optional(),
      })),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      // Check if this prompt already exists for this user (case-sensitive exact match)
      const [existing] = await database
        .select({ id: userPrompts.id })
        .from(userPrompts)
        .where(and(
          eq(userPrompts.userId, ctx.user.id),
          eq(userPrompts.promptText, input.promptText.trim())
        ))
        .limit(1);

      let promptId: number;

      if (existing) {
        // Upsert path: prompt already saved — replace its results with the new run
        promptId = existing.id;
        // Delete old results
        await database
          .delete(promptResults)
          .where(eq(promptResults.userPromptId, promptId));
      } else {
        // Insert path: new prompt
        const [inserted] = await database.insert(userPrompts).values({
          userId: ctx.user.id,
          promptText: input.promptText.trim(),
          isFavorite: 0,
        });
        promptId = inserted.insertId;
      }

      // Insert fresh comparison results
      if (input.results.length > 0) {
        await database.insert(promptResults).values(
          input.results.map(result => ({
            userPromptId: promptId,
            modelName: result.modelName,
            responseText: result.responseText,
            qualityScore: result.qualityScore || null,
            responseTime: result.responseTime || null,
            tokensUsed: result.tokensUsed || null,
          }))
        );
      }

      return { success: true, promptId, updated: !!existing };
    }),

  // Get all prompts for the current user with sorting
  getUserPrompts: protectedProcedure
    .input(z.object({
      sortBy: z.enum(['date', 'favorites', 'alphabetical']).default('date'),
    }))
    .query(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      let orderBy;
      if (input.sortBy === 'favorites') {
        orderBy = [desc(userPrompts.isFavorite), desc(userPrompts.createdAt)];
      } else if (input.sortBy === 'alphabetical') {
        orderBy = [asc(userPrompts.promptText)];
      } else {
        orderBy = [desc(userPrompts.createdAt)];
      }

      const prompts = await database
        .select()
        .from(userPrompts)
        .where(eq(userPrompts.userId, ctx.user.id))
        .orderBy(...orderBy);

      // Get result counts for each prompt
      const promptsWithCounts = await Promise.all(
        prompts.map(async (prompt) => {
          const results = await database
            .select()
            .from(promptResults)
            .where(eq(promptResults.userPromptId, prompt.id));
          return { ...prompt, resultCount: results.length };
        })
      );

      return promptsWithCounts;
    }),

  // Get detailed prompt with all comparison results
  getPromptDetails: protectedProcedure
    .input(z.object({
      promptId: z.number(),
    }))
    .query(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      const [prompt] = await database
        .select()
        .from(userPrompts)
        .where(and(
          eq(userPrompts.id, input.promptId),
          eq(userPrompts.userId, ctx.user.id)
        ));

      if (!prompt) throw new Error("Prompt not found");

      const results = await database
        .select()
        .from(promptResults)
        .where(eq(promptResults.userPromptId, input.promptId));

      return { ...prompt, results };
    }),

  // Toggle favorite status
  updatePromptFavorite: protectedProcedure
    .input(z.object({
      promptId: z.number(),
      isFavorite: z.boolean(),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      await database
        .update(userPrompts)
        .set({ isFavorite: input.isFavorite ? 1 : 0 })
        .where(and(
          eq(userPrompts.id, input.promptId),
          eq(userPrompts.userId, ctx.user.id)
        ));

      return { success: true };
    }),

  // Delete prompt from library
  deletePromptFromLibrary: protectedProcedure
    .input(z.object({
      promptId: z.number(),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      await database
        .delete(promptResults)
        .where(eq(promptResults.userPromptId, input.promptId));

      await database
        .delete(userPrompts)
        .where(and(
          eq(userPrompts.id, input.promptId),
          eq(userPrompts.userId, ctx.user.id)
        ));

      return { success: true };
    }),

  // Clean a prompt text (strip em-dashes, normalize whitespace) and auto-suggest category tags via LLM
  cleanAndTagPrompt: protectedProcedure
    .input(z.object({
      promptText: z.string().min(1).max(20000),
    }))
    .mutation(async ({ input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");

      // Step 1: Clean the prompt text
      let cleaned = input.promptText
        // Replace em-dashes (— U+2014) and en-dashes (– U+2013) with hyphens
        .replace(/\u2014/g, ' - ')
        .replace(/\u2013/g, ' - ')
        // Replace curly/smart quotes with straight quotes
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        // Replace multiple consecutive spaces with a single space
        .replace(/ {2,}/g, ' ')
        // Normalize line endings
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        // Remove more than 2 consecutive blank lines
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      // Step 2: Fetch all available tags from DB
      const allTags = await database.select().from(promptTags);
      const tagList = allTags.map(t => `${t.id}: ${t.name}`).join('\n');

      // Step 3: Ask LLM to suggest up to 5 relevant tag IDs
      let suggestedTagIds: number[] = [];
      try {
        const response = await invokeLLM({
          messages: [
            {
              role: 'system',
              content: `You are a prompt categorization assistant. Given a prompt text, select the most relevant category tags from the provided list. Return ONLY a JSON array of tag IDs (numbers), maximum 5 tags. Example: [1, 3, 7]`,
            },
            {
              role: 'user',
              content: `Available tags:\n${tagList}\n\nPrompt text:\n${cleaned.slice(0, 2000)}\n\nReturn a JSON array of the most relevant tag IDs (max 5):`,
            },
          ],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'tag_suggestions',
              strict: true,
              schema: {
                type: 'object',
                properties: {
                  tagIds: {
                    type: 'array',
                    items: { type: 'integer' },
                    description: 'Array of tag IDs from the provided list',
                  },
                },
                required: ['tagIds'],
                additionalProperties: false,
              },
            },
          },
        });
        const content = response?.choices?.[0]?.message?.content;
        if (content && typeof content === 'string') {
          const parsed = JSON.parse(content);
          const validIds = new Set(allTags.map(t => t.id));
          suggestedTagIds = (parsed.tagIds || []).filter((id: number) => validIds.has(id)).slice(0, 5);
        }
      } catch (e) {
        // LLM failure is non-fatal — return cleaned text with no tags
        suggestedTagIds = [];
      }

      // Resolve tag IDs to names for display
      const suggestedTags = allTags
        .filter(t => suggestedTagIds.includes(t.id))
        .map(t => ({ id: t.id, name: t.name }));

      return { cleanedText: cleaned, suggestedTags };
    }),

  // Update the text of a saved prompt
  updatePromptText: protectedProcedure
    .input(z.object({
      promptId: z.number(),
      promptText: z.string().min(1).max(10000),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await db.getDb();
      if (!database) throw new Error("Database connection failed");
      await database
        .update(userPrompts)
        .set({ promptText: input.promptText })
        .where(and(
          eq(userPrompts.id, input.promptId),
          eq(userPrompts.userId, ctx.user.id)
        ));
      return { success: true };
    }),
});
