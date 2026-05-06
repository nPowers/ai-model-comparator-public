import { z } from "zod";
import { router, protectedProcedure } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import * as db from "./db";
import { systemConfig } from "../drizzle/schema";
import { eq } from "drizzle-orm";

// Admin-only procedure
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== 'admin') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Admin access required' });
  }
  return next({ ctx });
});

export const configRouter = router({
  // Get all system configuration
  getAll: adminProcedure.query(async () => {
    const dbInstance = await db.getDb();
    if (!dbInstance) {
      throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database not available' });
    }

    const configs = await dbInstance.select().from(systemConfig);
    return configs;
  }),

  // Get specific config by key
  get: adminProcedure
    .input(z.object({ key: z.string() }))
    .query(async ({ input }) => {
      return await db.getSystemConfig(input.key);
    }),

  // Set or update config
  set: adminProcedure
    .input(z.object({
      key: z.string(),
      value: z.string(),
      description: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const dbInstance = await db.getDb();
      if (!dbInstance) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database not available' });
      }

      // Check if config exists
      const existing = await db.getSystemConfig(input.key);

      if (existing) {
        // Update existing
        await dbInstance
          .update(systemConfig)
          .set({
            value: input.value,
            description: input.description || existing.description,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(systemConfig.key, input.key));
      } else {
        // Insert new
        await dbInstance.insert(systemConfig).values({
          key: input.key,
          value: input.value,
          description: input.description || null,
        });
      }

      return { success: true };
    }),

  // Toggle feature
  toggleFeature: adminProcedure
    .input(z.object({
      feature: z.string(),
      enabled: z.boolean(),
    }))
    .mutation(async ({ input }) => {
      const dbInstance = await db.getDb();
      if (!dbInstance) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database not available' });
      }

      const key = `feature_${input.feature}`;
      const existing = await db.getSystemConfig(key);

      if (existing) {
        await dbInstance
          .update(systemConfig)
          .set({
            value: input.enabled ? 'true' : 'false',
            updatedAt: new Date().toISOString(),
          })
          .where(eq(systemConfig.key, key));
      } else {
        await dbInstance.insert(systemConfig).values({
          key,
          value: input.enabled ? 'true' : 'false',
          description: `Feature toggle for ${input.feature}`,
        });
      }

      return { success: true };
    }),

  // Delete config
  delete: adminProcedure
    .input(z.object({ key: z.string() }))
    .mutation(async ({ input }) => {
      const dbInstance = await db.getDb();
      if (!dbInstance) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database not available' });
      }

      await dbInstance.delete(systemConfig).where(eq(systemConfig.key, input.key));
      return { success: true };
    }),
});
