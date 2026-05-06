/**
 * tRPC routers for comparison profiles and collaboration features
 */

import { z } from 'zod';
import { eq, sql } from 'drizzle-orm';
import { router, protectedProcedure, publicProcedure } from './_core/trpc';
import {
  createComparisonProfile,
  getUserProfiles,
  getProfileById,
  updateComparisonProfile,
  deleteComparisonProfile,
  duplicateProfile,
  getPublicProfiles,
} from './comparisonProfiles';
import { sharedQueries, queries, responses, aiModels } from '../drizzle/schema';
import { nanoid } from 'nanoid';

export const profilesRouter = router({
  /**
   * List user's profiles
   */
  list: protectedProcedure.query(async ({ ctx }) => {
    return getUserProfiles(ctx.user.id);
  }),

  /**
   * Get a specific profile
   */
  get: protectedProcedure
    .input(z.object({ profileId: z.number() }))
    .query(async ({ input, ctx }) => {
      return getProfileById(input.profileId, ctx.user.id);
    }),

  /**
   * Create a new profile
   */
  create: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1).max(255),
        description: z.string().optional(),
        modelIds: z.array(z.string()),
        systemPrompt: z.string().optional(),
        settings: z.record(z.string(), z.any()).optional(),
        isPublic: z.boolean().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const profileId = await createComparisonProfile(ctx.user.id, {
        name: input.name,
        description: input.description,
        modelIds: input.modelIds,
        systemPrompt: input.systemPrompt,
        settings: input.settings,
        isPublic: input.isPublic,
      });
      return { profileId };
    }),

  /**
   * Update a profile
   */
  update: protectedProcedure
    .input(
      z.object({
        profileId: z.number(),
        name: z.string().min(1).max(255).optional(),
        description: z.string().optional(),
        modelIds: z.array(z.string()).optional(),
        systemPrompt: z.string().optional(),
        settings: z.record(z.string(), z.any()).optional(),
        isPublic: z.boolean().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const { profileId, ...updates } = input;
      const success = await updateComparisonProfile(profileId, ctx.user.id, {
        name: updates.name,
        description: updates.description,
        modelIds: updates.modelIds,
        systemPrompt: updates.systemPrompt,
        settings: updates.settings,
        isPublic: updates.isPublic,
      });
      return { success };
    }),

  /**
   * Delete a profile
   */
  delete: protectedProcedure
    .input(z.object({ profileId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const success = await deleteComparisonProfile(input.profileId, ctx.user.id);
      return { success };
    }),

  /**
   * Duplicate a profile
   */
  duplicate: protectedProcedure
    .input(
      z.object({
        profileId: z.number(),
        newName: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const newProfileId = await duplicateProfile(
        input.profileId,
        ctx.user.id,
        input.newName
      );
      return { profileId: newProfileId };
    }),

  /**
   * Get public profiles
   */
  public: protectedProcedure.query(async () => {
    return getPublicProfiles(50);
  }),
});

export const collaborationRouter = router({
  /**
   * Share a query result
   */
  shareQuery: protectedProcedure
    .input(
      z.object({
        queryId: z.number(),
        expiresInDays: z.number().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const { getDb } = await import('./db');
      const db = await getDb();

      if (!db) {
        throw new Error('Database not available');
      }

      const shareToken = nanoid(32);
      const expiresAt = input.expiresInDays
        ? new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ')
        : null;

      await db.insert(sharedQueries).values({
        queryId: input.queryId,
        shareToken,
        createdBy: ctx.user.id,
        expiresAt: expiresAt ?? undefined,
        isPublic: 1,
      });

      const domain = process.env.VITE_APP_DOMAIN;
      const baseUrl = domain ? `https://${domain}` : 'http://localhost:3000';
      const shareUrl = `${baseUrl}/shared/${shareToken}`;
      return { shareToken, shareUrl };
    }),

  /**
   * Get shared query by token
   */
  getShared: publicProcedure
    .input(z.object({ token: z.string() }))
    .query(async ({ input }) => {
      const { getDb } = await import('./db');
      const db = await getDb();

      if (!db) {
        return null;
      }

      // Get shared query record
      const sharedRows = await db
        .select()
        .from(sharedQueries)
        .where(eq(sharedQueries.shareToken, input.token))
        .limit(1);

      if (!sharedRows || sharedRows.length === 0) {
        return null;
      }

      const shared = sharedRows[0];

      // Check expiration
      if (shared.expiresAt && new Date(shared.expiresAt) < new Date()) {
        return null;
      }

      // Increment view count (fire-and-forget, don't block response)
      db.update(sharedQueries)
        .set({ viewCount: sql`${sharedQueries.viewCount} + 1` })
        .where(eq(sharedQueries.id, shared.id))
        .catch(() => {});

      // Get query details
      const queryRows = await db
        .select()
        .from(queries)
        .where(eq(queries.id, shared.queryId))
        .limit(1);

      if (!queryRows || queryRows.length === 0) {
        return null;
      }

      // Get responses with model info via join
      const responseRows = await db
        .select({
          id: responses.id,
          queryId: responses.queryId,
          modelId: responses.modelId,
          response: responses.response,
          status: responses.status,
          durationMs: responses.durationMs,
          tokenCount: responses.tokenCount,
          qualityScore: responses.qualityScore,
          errorMessage: responses.errorMessage,
          createdAt: responses.createdAt,
          completedAt: responses.completedAt,
          promptTokens: responses.promptTokens,
          completionTokens: responses.completionTokens,
          estimatedCost: responses.estimatedCost,
          modelName: aiModels.name,
          modelProvider: aiModels.provider,
        })
        .from(responses)
        .leftJoin(aiModels, eq(responses.modelId, aiModels.id))
        .where(eq(responses.queryId, shared.queryId));

      return {
        query: queryRows[0],
        responses: responseRows || [],
        shared: {
          viewCount: (shared.viewCount ?? 0) + 1,
          createdAt: shared.createdAt,
        },
      };
    }),

  /**
   * Export query results as PDF
   */
  exportPDF: protectedProcedure
    .input(z.object({ queryId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      // This would integrate with a PDF generation library
      // For now, return a placeholder
      return {
        success: true,
        message: 'PDF export feature coming soon',
      };
    }),
});
