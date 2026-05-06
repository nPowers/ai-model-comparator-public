/**
 * Extended tRPC Routers
 * New endpoints for enhanced features
 */

import { z } from "zod";
import { router, protectedProcedure, publicProcedure } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import * as dbExt from "./dbExtended";
import * as userAccount from "./userAccount";
import * as rateLimitBypass from "./rateLimitBypass";
import { validateApiKey } from "./validateApiKeys";

export const accountRouter = router({
  // Get user profile
  getProfile: protectedProcedure.query(({ ctx }) => {
    return ctx.user;
  }),

  // Update profile
  updateProfile: protectedProcedure
    .input(z.object({
      name: z.string().optional(),
      email: z.string().email().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const validation = userAccount.validateProfileUpdate(input);
      if (!validation.valid) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: validation.reason });
      }

      await dbExt.updateUserProfile(ctx.user.id, input);
      return { success: true };
    }),

  // Change password
  changePassword: protectedProcedure
    .input(z.object({
      currentPassword: z.string(),
      newPassword: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      // Validate new password strength
      const strength = userAccount.validatePasswordStrength(input.newPassword);
      if (!strength.valid) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: strength.reason });
      }

      // Get current password
      const currentPassword = await dbExt.getUserPassword(ctx.user.id);
      if (!currentPassword) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'No password set for this account' });
      }

      // Verify current password
      const isValid = userAccount.verifyPassword(input.currentPassword, currentPassword.passwordHash, currentPassword.salt);
      if (!isValid) {
        throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Current password is incorrect' });
      }

      // Hash new password
      const salt = userAccount.generatePasswordSalt();
      const hash = userAccount.hashPassword(input.newPassword, salt);

      // Update password
      await dbExt.updateUserPassword(ctx.user.id, hash, salt);

      return { success: true };
    }),

  // Set password (for first-time setup)
  setPassword: protectedProcedure
    .input(z.object({
      password: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      const strength = userAccount.validatePasswordStrength(input.password);
      if (!strength.valid) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: strength.reason });
      }

      const existingPassword = await dbExt.getUserPassword(ctx.user.id);
      if (existingPassword) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Password already set. Use changePassword instead.' });
      }

      const salt = userAccount.generatePasswordSalt();
      const hash = userAccount.hashPassword(input.password, salt);

      await dbExt.createUserPassword(ctx.user.id, hash, salt);

      return { success: true };
    }),
});

export const systemPromptsRouter = router({
  // Get user's system prompts
  list: protectedProcedure.query(({ ctx }) => {
    return dbExt.getUserSystemPrompts(ctx.user.id);
  }),

  // Get default system prompt
  getDefault: protectedProcedure.query(({ ctx }) => {
    return dbExt.getDefaultSystemPrompt(ctx.user.id);
  }),

  // Create system prompt
  create: protectedProcedure
    .input(z.object({
      name: z.string().min(1).max(255),
      prompt: z.string().min(1),
      isDefault: z.boolean().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const id = await dbExt.createSystemPrompt({
        userId: ctx.user.id,
        ...input,
      });
      return { id, success: true };
    }),

  // Update system prompt
  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().min(1).max(255).optional(),
      prompt: z.string().min(1).optional(),
      isDefault: z.boolean().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      await dbExt.updateSystemPrompt(id, ctx.user.id, data);
      return { success: true };
    }),

  // Delete system prompt
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await dbExt.deleteSystemPrompt(input.id, ctx.user.id);
      return { success: true };
    }),
});

export const presetsRouter = router({
  // Get public presets
  listPublic: publicProcedure.query(() => {
    return dbExt.getPublicPresets();
  }),

  // Get presets by category
  byCategory: publicProcedure
    .input(z.object({ category: z.string() }))
    .query(({ input }) => {
      return dbExt.getPresetsByCategory(input.category);
    }),

  // Get user's custom presets
  listUser: protectedProcedure.query(({ ctx }) => {
    return dbExt.getUserPresets(ctx.user.id);
  }),

  // Create custom preset
  create: protectedProcedure
    .input(z.object({
      name: z.string().min(1).max(255),
      description: z.string().optional(),
      category: z.string(),
      modelIds: z.array(z.number()).min(1).max(10),
      systemPrompt: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const id = await dbExt.createPreset({
        ...input,
        isPublic: false,
        userId: ctx.user.id,
      });
      return { id, success: true };
    }),

  // Delete custom preset
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await dbExt.deletePreset(input.id, ctx.user.id);
      return { success: true };
    }),
});

export const rateLimitRouter = router({
  // Check rate limit status
  checkStatus: protectedProcedure
    .input(z.object({ modelIds: z.array(z.number()) }))
    .query(async ({ ctx, input }) => {
      const effectiveLimits = await rateLimitBypass.getEffectiveRateLimit(
        ctx.user.id,
        ctx.user.role,
        input.modelIds
      );

      return effectiveLimits;
    }),

  // Check if user can bypass rate limits
  canBypass: protectedProcedure
    .input(z.object({ modelIds: z.array(z.number()) }))
    .query(async ({ ctx, input }) => {
      return await rateLimitBypass.shouldBypassRateLimit(ctx.user.id, input.modelIds);
    }),
});

export const userApiKeysRouter = router({  // List user's API keys
  list: protectedProcedure.query(async ({ ctx }) => {
    return await dbExt.getUserApiKeys(ctx.user.id);
  }),

  // Add new API key
  add: protectedProcedure
    .input(z.object({
      provider: z.enum(['openai', 'anthropic', 'google', 'xai']),
      apiKey: z.string().min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      // Validate API key before saving
      const validation = await validateApiKey(input.provider, input.apiKey);
      if (!validation.valid) {
        throw new TRPCError({ 
          code: 'BAD_REQUEST', 
          message: validation.error || 'Invalid API key' 
        });
      }

      const id = await dbExt.addUserApiKey(ctx.user.id, input.provider, input.apiKey);
      return { id, success: true };
    }),

  // Update existing API key
  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      apiKey: z.string().min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      // Get the provider for this key
      const keys = await dbExt.getUserApiKeys(ctx.user.id);
      const existingKey = keys.find(k => k.id === input.id);
      if (!existingKey) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'API key not found' });
      }

      // Validate new API key before updating
      const validation = await validateApiKey(
        existingKey.provider as 'openai' | 'anthropic' | 'google' | 'xai',
        input.apiKey
      );
      if (!validation.valid) {
        throw new TRPCError({ 
          code: 'BAD_REQUEST', 
          message: validation.error || 'Invalid API key' 
        });
      }

      await dbExt.updateUserApiKey(input.id, ctx.user.id, input.apiKey);
      return { success: true };
    }),

  // Delete API key
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await dbExt.deleteUserApiKey(input.id, ctx.user.id);
      return { success: true };
    }),
});

export const configRouter = router({
  // Get system configuration (admin only)
  getAll: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== 'admin') {
      throw new TRPCError({ code: 'FORBIDDEN', message: 'Admin access required' });
    }
    return await dbExt.getAllSystemConfig();
  }),

  // Get specific config
  get: protectedProcedure
    .input(z.object({ key: z.string() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Admin access required' });
      }
      return await dbExt.getSystemConfig(input.key);
    }),

  // Set configuration (admin only)
  set: protectedProcedure
    .input(z.object({
      key: z.string(),
      value: z.string(),
      description: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Admin access required' });
      }

      await dbExt.setSystemConfig(input.key, input.value, input.description, ctx.user.id);
      return { success: true };
    }),

  // Check if feature is enabled
  isFeatureEnabled: publicProcedure
    .input(z.object({ feature: z.string() }))
    .query(({ input }) => {
      return dbExt.isFeatureEnabled(input.feature);
    }),

  // Toggle feature (admin only)
  toggleFeature: protectedProcedure
    .input(z.object({
      feature: z.string(),
      enabled: z.boolean(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Admin access required' });
      }

      await dbExt.setFeatureEnabled(input.feature, input.enabled, ctx.user.id);
      return { success: true };
    }),
});
