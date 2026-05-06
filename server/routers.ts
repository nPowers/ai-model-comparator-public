import { COOKIE_NAME } from "@shared/const";
import { notifyOwner } from "./_core/notification";
import { sendExtensionSignupEmail } from "./email";
import { extensionSignups } from "../drizzle/schema";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { costRouter } from "./routersCost";
import { accountRouter, systemPromptsRouter, presetsRouter, rateLimitRouter, userApiKeysRouter } from "./routersExtended";
import { profilesRouter, collaborationRouter } from "./routersProfiles";
import { configRouter } from "./routersConfig";
import { promptAnalyzerRouter } from "./routersPromptAnalyzer";
import { promptComparisonRouter } from "./routersPromptComparison";
import { errorLogsRouter } from "./routersErrorLogs";
import { invitationsRouter } from "./routersInvitations";
import { magicAuthRouter } from "./routersMagicAuth";
import { passwordResetRouter } from "./routersPasswordReset";
import { analyticsRouter } from "./routersAnalytics";
import { promptLibraryRouter } from "./routersPromptLibrary";
import { marketplaceRouter } from "./routersMarketplace";
import { feedbackRouter } from "./routersFeedback";
import { trackingRouter } from "./routersTracking";
import { contactsRouter } from "./routersContacts";
import { rateLimitRouter as newRateLimitRouter } from "./routersRateLimit";
import { stripeRouter } from "./routersStripe";
import { notificationsRouter } from "./routersNotifications";
import { changelogRouter } from "./routersChangelog";
import { supportRouter } from "./routersSupport";
import { skillsRouter } from "./routersSkills";
import { reportsRouter } from "./routersReports";
import { onboardingRouter, behaviorRouter, referralRouter } from "./routersOnboarding";
import { z } from "zod";
import { eq, sql, desc } from "drizzle-orm";
import crypto from "crypto";
import * as db from "./db";
import * as dbExt from "./dbExtended";
import { queryMultipleModels, ModelConfig } from "./aiModels";
import { optimizePrompt, aiRewritePrompt } from "./promptOptimizer";
import { calculateQualityScore, detectConsensus, rankResponses, generateEstimate } from "./analysis";
import { 
  generateApiKey, 
  hashApiKey, 
  generateSalt, 
  getKeyPrefix, 
  encrypt, 
  decrypt,
  sanitizeInput,
  validatePrompt,
  getRateLimit,
  verifyApiKey
} from "./security";
import { checkRateLimit, incrementQueryCount, getShapingCreditCost, deductShapingCredits, seedCreditCostConfig } from "./rateLimit";
import { shapePromptForModel, getShapingProfile } from "./promptShaper";
import { TRPCError } from "@trpc/server";

// Admin-only procedure
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== 'admin') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Admin access required' });
  }
  return next({ ctx });
});

export const appRouter = router({
  system: systemRouter,
  cost: costRouter,
  account: accountRouter,
  systemPrompts: systemPromptsRouter,
  presets: presetsRouter,
  rateLimit: rateLimitRouter,
  config: configRouter,
  profiles: profilesRouter,
  collaboration: collaborationRouter,
  promptAnalyzer: promptAnalyzerRouter,
  promptComparison: promptComparisonRouter,
  errorLogs: errorLogsRouter,
  invitations: invitationsRouter,
  userApiKeys: userApiKeysRouter,
  magicAuth: magicAuthRouter,
  passwordReset: passwordResetRouter,
  analytics: analyticsRouter,
  promptLibrary: promptLibraryRouter,
  marketplace: marketplaceRouter,
  feedback: feedbackRouter,
  tracking: trackingRouter,
  contacts: contactsRouter,
  rateLimitNew: newRateLimitRouter,
  stripe: stripeRouter,
  notifications: notificationsRouter,
  changelog: changelogRouter,
  support: supportRouter,
  skills: skillsRouter,
  reports: reportsRouter,
  onboarding: onboardingRouter,
  behavior: behaviorRouter,
  referral: referralRouter,

  // Smart Shaping — per-model prompt shaping
  shaping: router({
    /**
     * Get the credit cost and free-run status for Smart Shaping for the current user.
     */
    getCost: protectedProcedure
      .input(z.object({ numModels: z.number().min(1).max(20) }))
      .query(async ({ ctx, input }) => {
        const cost = await getShapingCreditCost(ctx.user.id, ctx.user.role, input.numModels);
        return cost;
      }),

    /**
     * Get the shaping profile for a specific model (what will be applied).
     */
    getProfile: protectedProcedure
      .input(z.object({ modelId: z.string(), provider: z.string() }))
      .query(({ input }) => {
        return getShapingProfile(input.modelId, input.provider);
      }),

    /**
     * Preview what the shaped prompt will look like for each selected model.
     */
    preview: protectedProcedure
      .input(z.object({
        prompt: z.string().min(1).max(10000),
        models: z.array(z.object({ modelId: z.string(), provider: z.string() })),
      }))
      .query(({ input }) => {
        return input.models.map(m => {
          const result = shapePromptForModel(input.prompt, m.modelId, m.provider);
          return {
            modelId: m.modelId,
            provider: m.provider,
            profileLabel: result.profileLabel,
            shapedPrompt: result.shapedPrompt,
            changesMade: result.changesMade,
          };
        });
      }),

    /**
     * Get the credit cost config (admin only — for the admin panel).
     */
    getCostConfig: adminProcedure.query(async () => {
      const { loadCreditCostConfig } = await import('./rateLimit');
      return loadCreditCostConfig();
    }),

    /**
     * Get current user's Smart Shaping usage this month (for Trial counter).
     */
    getUsage: protectedProcedure.query(async ({ ctx }) => {
      const cost = await getShapingCreditCost(ctx.user.id, ctx.user.role, 1);
      return {
        role: ctx.user.role,
        freeRunsUsed: cost.freeRunsLimit >= 0
          ? Math.max(0, cost.freeRunsLimit - cost.freeRunsRemaining)
          : 0,
        freeRunsLimit: cost.freeRunsLimit,
        freeRunsRemaining: cost.freeRunsRemaining,
        isFreeRun: cost.isFreeRun,
        creditsPerLlm: cost.creditsPerLlm,
      };
    }),

    /**
     * Update credit cost config (admin only).
     */
    updateCostConfig: adminProcedure
      .input(z.object({
        trial: z.number().min(0).max(100).optional(),
        pro: z.number().min(0).max(100).optional(),
        mega: z.number().min(0).max(100).optional(),
        admin: z.number().min(0).max(100).optional(),
        freeRunsPerMonthTrial: z.number().min(0).max(1000).optional(),
      }))
      .mutation(async ({ input }) => {
        const { systemConfig } = await import('../drizzle/schema');
        const { getDb } = await import('./db');
        const { eq } = await import('drizzle-orm');
        const database = await getDb();
        if (!database) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'DB unavailable' });

        const updates: Array<{ key: string; value: string }> = [];
        if (input.trial !== undefined) updates.push({ key: 'credit_cost_shaping_trial', value: String(input.trial) });
        if (input.pro !== undefined) updates.push({ key: 'credit_cost_shaping_pro', value: String(input.pro) });
        if (input.mega !== undefined) updates.push({ key: 'credit_cost_shaping_mega', value: String(input.mega) });
        if (input.admin !== undefined) updates.push({ key: 'credit_cost_shaping_admin', value: String(input.admin) });
        if (input.freeRunsPerMonthTrial !== undefined) updates.push({ key: 'shaping_free_runs_trial', value: String(input.freeRunsPerMonthTrial) });

        for (const u of updates) {
          const existing = await database.select().from(systemConfig).where(eq(systemConfig.key, u.key)).limit(1);
          if (existing.length > 0) {
            await database.update(systemConfig).set({ value: u.value }).where(eq(systemConfig.key, u.key));
          } else {
            await database.insert(systemConfig).values({ key: u.key, value: u.value });
          }
        }
        return { success: true };
      }),
  }),

  // Prompt Optimization (protected to prevent abuse — requires authenticated user)
  optimizer: router({
    optimize: protectedProcedure
      .input(z.object({
        prompt: z.string().max(10000),
        useAI: z.boolean().optional(),
        modelProvider: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        // Apply rule-based optimization first
        const ruleBasedResult = optimizePrompt(input.prompt, input.modelProvider);
        
        // If AI optimization requested, apply it
        if (input.useAI) {
          const aiOptimized = await aiRewritePrompt(ruleBasedResult.optimizedPrompt);
          const finalTokens = Math.ceil(aiOptimized.length / 4);
          const aiTokensSaved = ruleBasedResult.optimizedTokens - finalTokens;
          
          return {
            ...ruleBasedResult,
            optimizedPrompt: aiOptimized,
            optimizedTokens: finalTokens,
            tokensSaved: ruleBasedResult.tokensSaved + aiTokensSaved,
            savingsPercentage: Math.round(
              ((ruleBasedResult.tokensSaved + aiTokensSaved) / ruleBasedResult.originalTokens) * 100
            ),
            strategies: [...ruleBasedResult.strategies, 'AI rewriter (GPT-5 mini)'],
          };
        }
        
        return ruleBasedResult;
      }),
  }),
  
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  // Query endpoints
  query: router({
    // Export query results
    export: protectedProcedure
      .input(z.object({
        queryId: z.number(),
        format: z.enum(['json', 'csv', 'markdown']),
      }))
      .query(async ({ ctx, input }) => {
        const query = await db.getQueryById(input.queryId);
        
        if (!query || query.userId !== ctx.user.id) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Query not found' });
        }

        const responses = await db.getQueryResponses(input.queryId);
        const analysis = await db.getAnalysisByQueryId(input.queryId);

        const exportData = { query, responses, analysis: analysis || null };
        const { exportToJSON, exportToCSV, exportToMarkdown } = await import('./export');

        let content: string;
        let filename: string;
        let mimeType: string;

        switch (input.format) {
          case 'json':
            content = exportToJSON(exportData);
            filename = `query-${input.queryId}.json`;
            mimeType = 'application/json';
            break;
          case 'csv':
            content = exportToCSV(exportData);
            filename = `query-${input.queryId}.csv`;
            mimeType = 'text/csv';
            break;
          case 'markdown':
            content = exportToMarkdown(exportData);
            filename = `query-${input.queryId}.md`;
            mimeType = 'text/markdown';
            break;
        }

        return { content, filename, mimeType };
      }),

    // Submit a new query to multiple models
    submit: protectedProcedure
      .input(z.object({
        prompt: z.string().min(1).max(10000),
        modelIds: z.array(z.number()).min(1).max(20),
        slashCommand: z.enum(['rank', 'estimate']).optional(),
        optimizationEnabled: z.boolean().optional(),
        originalPrompt: z.string().optional(),
        tokensSaved: z.number().optional(),
        useSmartShaping: z.boolean().optional(), // per-model prompt shaping
        systemPrompt: z.string().max(20000).optional(), // skill-test mode: prepend as system instruction
        skillId: z.number().optional(), // skill being tested (for saving results)
        skillTitle: z.string().max(255).optional(), // display label for skill-test runs
      }))
      .mutation(async ({ ctx, input }) => {
        // Validate prompt
        const validation = validatePrompt(input.prompt);
        if (!validation.valid) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: validation.reason });
        }

        // Check monthly rate limits (new system)
        const rateLimitStatus = await checkRateLimit(ctx.user.id, ctx.user.role);
        if (!rateLimitStatus.allowed) {
          throw new TRPCError({
            code: 'TOO_MANY_REQUESTS',
            message: rateLimitStatus.message || 'Rate limit exceeded',
          });
        }

        // Check legacy rate limits
        const userRole = ctx.user.role;
        const limits = getRateLimit(userRole);
        
        if (input.modelIds.length > limits.maxModelsPerQuery) {
          throw new TRPCError({ 
            code: 'BAD_REQUEST', 
            message: `Your ${userRole} plan allows maximum ${limits.maxModelsPerQuery} models per query` 
          });
        }

        // Check daily limit
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        
        const dailyLimit = await db.getRateLimit(ctx.user.id, 'daily_queries');
        if (dailyLimit && dailyLimit.count >= limits.dailyQueries) {
          throw new TRPCError({ 
            code: 'TOO_MANY_REQUESTS', 
            message: `Daily limit of ${limits.dailyQueries} queries exceeded` 
          });
        }

        // ─── Cache check: serve existing result if same prompt+models was already run ───
        const promptHash = crypto.createHash('sha256')
          .update(JSON.stringify({ prompt: sanitizeInput(input.prompt), modelIds: [...input.modelIds].sort() }))
          .digest('hex');

        const cachedQuery = await (async () => {
          try {
            const database = await db.getDb();
            if (!database) return null;
            const { queries: queriesTable } = await import('../drizzle/schema');
            const rows = await database
              .select({ publicId: queriesTable.publicId, id: queriesTable.id })
              .from(queriesTable)
              .where(sql`${queriesTable.promptHash} = ${promptHash} AND ${queriesTable.status} = 'completed'`)
              .orderBy(desc(queriesTable.createdAt))
              .limit(1);
            return rows[0] ?? null;
          } catch { return null; }
        })();

        if (cachedQuery && !input.skillId) {
          // Return the cached result — no credit charge, no new query row
          return {
            publicId: cachedQuery.publicId as string,
            queryId: cachedQuery.id as number,
            fromCache: true,
            message: 'Served from cache — no credits used',
          };
        }

        // Create query record with UUID for public access
        const publicId = crypto.randomUUID();
        const queryId = await db.createQuery({
          userId: ctx.user.id,
          publicId,
          prompt: sanitizeInput(input.prompt),
          slashCommand: input.slashCommand || null,
          selectedModels: input.modelIds.map(String),
          status: 'processing',
          optimizationEnabled: input.optimizationEnabled ? 1 : 0,
          originalPrompt: input.originalPrompt || null,
          tokensSaved: input.tokensSaved || 0,
          skillId: input.skillId || null,
          skillTitle: input.skillId ? (input.skillTitle || null) : null,
          promptHash,
        });

        // Increment rate limits
        await incrementQueryCount(ctx.user.id); // New monthly limit
        await db.incrementRateLimit(ctx.user.id, 'daily_queries', tomorrow); // Legacy daily limit

        // Get user's model API keys and system config
        const userKeys = await dbExt.getUserApiKeys(ctx.user.id);
        const models = await Promise.all(input.modelIds.map(id => db.getModelById(id)));
        
        // Build model configs and track response IDs
        const configs: ModelConfig[] = [];
        const modelToResponseId = new Map<string, number>(); // Map modelId to responseId
        
        for (const model of models) {
          if (!model) continue;
          
          let apiKey: string | null = null;
          
          // Try user key first
          const userKey = userKeys.find((k: any) => k.provider === model.provider);
          if (userKey) {
            try {
              apiKey = decrypt(userKey.encryptedKey);
            } catch (error) {
              console.error(`Failed to decrypt user API key for ${model.provider}:`, error);
            }
          }
          
          // Fall back to system key if no user key
          if (!apiKey) {
            const systemKeyConfigKey = `api_key_${model.provider.toLowerCase()}`;
            const systemKeyResult = await db.getSystemConfig(systemKeyConfigKey);
            if (systemKeyResult?.value) {
              apiKey = systemKeyResult.value;
            }
          }
          
          if (!apiKey) {
            await db.createResponse({
              queryId,
              modelId: model.id,
              status: 'failed',
              errorMessage: `No API key configured for ${model.provider}`,
            });
            continue;
          }

          configs.push({
            provider: model.provider as any,
            modelId: model.modelId,
            apiKey,
          });
          
          // Create pending response and store its ID
          const responseId = await db.createResponse({
            queryId,
            modelId: model.id,
            status: 'pending',
          });
          modelToResponseId.set(model.modelId, responseId);
        }

        // Apply Smart Shaping: shape the prompt per-model before dispatch
        let shapingLog: Array<{ modelId: string; profileLabel: string; changesMade: string[] }> = [];
        if (input.useSmartShaping) {
          // Check credit availability
          const shapingCost = await getShapingCreditCost(ctx.user.id, ctx.user.role, configs.length);
          if (!shapingCost.isFreeRun && shapingCost.creditsPerLlm > 0 && ctx.user.role === 'trial') {
            throw new TRPCError({
              code: 'FORBIDDEN',
              message: `You have used all ${shapingCost.freeRunsLimit} free Smart Shaping runs for this month. Upgrade to Pro for more.`,
            });
          }
          // Deduct credits
          await deductShapingCredits(ctx.user.id, ctx.user.role, configs.length);
        }

        // Build per-model prompt map (shaped or original)
        const promptForModel = new Map<string, string>();
        for (const cfg of configs) {
          if (input.useSmartShaping) {
            const result = shapePromptForModel(input.prompt, cfg.modelId, cfg.provider);
            promptForModel.set(cfg.modelId, result.shapedPrompt);
            shapingLog.push({ modelId: cfg.modelId, profileLabel: result.profileLabel, changesMade: result.changesMade });
          } else {
            promptForModel.set(cfg.modelId, input.prompt);
          }
        }

        // Query models asynchronously (each with its own shaped prompt)
        const startTime = Date.now();
        const responses = await Promise.all(
          configs.map(cfg => {
            const { queryModel } = require('./aiModels');
            return queryModel(cfg, promptForModel.get(cfg.modelId) ?? input.prompt, input.systemPrompt);
          })
        );
        const totalDuration = Date.now() - startTime;

        // Save responses
        for (const response of responses) {
          const responseId = modelToResponseId.get(response.modelId);
          if (!responseId) continue;

          const qualityScore = response.error 
            ? 0 
            : calculateQualityScore(response.response, input.prompt).overall;

          // Calculate estimated cost
          const model = await db.getModelByModelId(response.modelId);
          let estimatedCost = 0;
          if (model && model.costPer1KTokens && response.tokenCount) {
            // Cost in micro-cents: (tokens / 1000) * costPer1KTokens
            // costPer1KTokens is already in micro-cents (e.g., 7875 = $7.875)
            estimatedCost = Math.round((response.tokenCount / 1000) * model.costPer1KTokens);
          }

          // Attach shaped prompt metadata if shaping was used
          const shapingEntry = input.useSmartShaping
            ? shapingLog.find(s => s.modelId === response.modelId)
            : undefined;

          await db.updateResponse(responseId, {
            response: response.response || null,
            status: response.error ? 'failed' : 'completed',
            durationMs: response.durationMs,
            tokenCount: response.tokenCount || null,
            promptTokens: response.promptTokens || null,
            completionTokens: response.completionTokens || null,
            estimatedCost,
            qualityScore,
            errorMessage: response.error || null,
            completedAt: new Date().toISOString(),
            shaped_prompt: shapingEntry ? (promptForModel.get(response.modelId) ?? null) : null,
            shaping_profile: shapingEntry ? shapingEntry.profileLabel : null,
          });

          // Track consecutive errors per model for auto-disable
          if (model) {
            const dbInstance = await db.getDb();
            if (dbInstance) {
              const { aiModels: aiModelsTable } = await import('../drizzle/schema');
              if (response.error) {
                // Increment consecutive errors; auto-disable at 5
                const newCount = (model.consecutiveErrors || 0) + 1;
                const updates: Record<string, any> = { consecutiveErrors: newCount };
                if (newCount >= 5) {
                  updates.isActive = 0;
                  console.warn(`[AutoDisable] Model ${response.modelId} disabled after ${newCount} consecutive errors`);
                }
                await dbInstance.update(aiModelsTable).set(updates).where(eq(aiModelsTable.id, model.id));
              } else if (model.consecutiveErrors > 0) {
                // Reset on success
                await dbInstance.update(aiModelsTable).set({ consecutiveErrors: 0 }).where(eq(aiModelsTable.id, model.id));
              }
            }
          }
        }

        // Perform analysis based on slash command
        let analysis: any = {};
        
        if (input.slashCommand === 'rank') {
          const rankings = await rankResponses(responses, input.prompt);
          analysis.rankings = rankings;
        } else if (input.slashCommand === 'estimate') {
          const estimate = await generateEstimate(responses, input.prompt);
          analysis.estimateResult = estimate;
        }

        // Always detect consensus
        const consensus = await detectConsensus(responses, input.prompt);
        analysis.summary = consensus.summary;
        analysis.agreements = consensus.agreements;
        analysis.disagreements = consensus.disagreements;

        // Save analysis
        await db.createAnalysis({
          queryId,
          ...analysis,
        });

        // Update query status
        await db.updateQuery(queryId, {
          status: 'completed',
          totalDurationMs: totalDuration,
          completedAt: new Date().toISOString(),
        });

        // Check if this query is part of a comparison and auto-calculate metrics if both queries are complete
        // Import the function at the top of the file
        const { autoCalculatePendingMetrics } = await import('./dbPromptComparisons');
        autoCalculatePendingMetrics().catch(err => {
          console.error('Failed to auto-calculate comparison metrics:', err);
        });

        // If skill-test mode: auto-save test results to skill_test_results table
        if (input.skillId && input.systemPrompt) {
          try {
            const { skillTestResults } = await import('../drizzle/schema');
            const dbInstance = await db.getDb();
            if (dbInstance) {
              for (const response of responses) {
                if (response.error) continue;
                const model = await db.getModelByModelId(response.modelId);
                await dbInstance.insert(skillTestResults).values({
                  userSkillId: input.skillId,
                  modelName: model?.name ?? response.modelId,
                  testPrompt: input.prompt,
                  responseText: response.response || '',
                  qualityScore: response.error ? 0 : calculateQualityScore(response.response, input.prompt).overall,
                  responseTime: response.durationMs,
                  tokensUsed: response.tokenCount ?? null,
                });
              }
            }
          } catch (err) {
            console.error('Failed to save skill test results:', err);
          }
        }

        return { queryId, publicId, success: true };
      }),

    // Get query results (using publicId for security)
    getResults: protectedProcedure
      .input(z.object({ publicId: z.string().uuid() }))
      .query(async ({ ctx, input }) => {
        const query = await db.getQueryByPublicId(input.publicId);
        
        if (!query) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Query not found' });
        }

        // Authorization: users can only see their own queries, admins can see all
        if (query.userId !== ctx.user.id && ctx.user.role !== 'admin') {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
        }

        const responses = await db.getQueryResponses(query.id);
        const analysis = await db.getAnalysisByQueryId(query.id);

        return {
          query,
          responses,
          analysis,
        };
      }),

    // Get user's query history (paginated, 250-item cap)
    getHistory: protectedProcedure
      .input(z.object({
        page: z.number().optional().default(1),
        pageSize: z.number().optional().default(30),
      }))
      .query(async ({ ctx, input }) => {
        const PAGE_SIZE = Math.min(input.pageSize, 30);
        const CAP = 250;
        const offset = (input.page - 1) * PAGE_SIZE;
        const total = await db.getUserQueryCount(ctx.user.id);
        const cappedTotal = Math.min(total, CAP);
        const items = await db.getUserQueries(ctx.user.id, PAGE_SIZE, offset);
        // Async cap enforcement (fire-and-forget, don't block response)
        if (total > CAP) {
          db.enforceHistoryCap(ctx.user.id, CAP).catch(() => {});
        }
        return {
          items,
          total: cappedTotal,
          page: input.page,
          pageSize: PAGE_SIZE,
          totalPages: Math.ceil(cappedTotal / PAGE_SIZE),
        };
      }),

    // Rate a response (thumbs up/down) - Pro+ only
    rateResponse: protectedProcedure
      .input(z.object({
        responseId: z.number(),
        rating: z.enum(['up', 'down']),
      }))
      .mutation(async ({ ctx, input }) => {
        // Check if user has pro+ access
        if (ctx.user.role === 'trial') {
          throw new TRPCError({ 
            code: 'FORBIDDEN', 
            message: 'Upgrade to Pro to rate responses' 
          });
        }

        // Check if response exists and user has access
        const response = await db.getResponseById(input.responseId);
        if (!response) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Response not found' });
        }

        const query = await db.getQueryById(response.queryId);
        if (!query || (query.userId !== ctx.user.id && ctx.user.role !== 'admin')) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
        }

        // Upsert rating (update if exists, insert if not)
        await db.upsertResponseRating({
          userId: ctx.user.id,
          responseId: input.responseId,
          rating: input.rating,
        });

        return { success: true };
      }),

    // Get user's rating for a response
    getResponseRating: protectedProcedure
      .input(z.object({ responseId: z.number() }))
      .query(async ({ ctx, input }) => {
        return db.getResponseRating(ctx.user.id, input.responseId);
      }),
  }),

  // Model management
  models: router({
    // List available models (only those with API keys configured)
    list: publicProcedure.query(async ({ ctx }) => {
      return db.getAvailableModels(ctx.user?.id);
    }),

    // Get user's configured API keys
    getUserKeys: protectedProcedure.query(async ({ ctx }) => {
      const keys = await dbExt.getUserApiKeys(ctx.user.id);
      return keys.map(k => ({
        id: k.id,
        provider: k.provider,
        createdAt: k.createdAt,
      }));
    }),

    // Add or update user's model API key
    saveApiKey: protectedProcedure
      .input(z.object({
        provider: z.string(),
        apiKey: z.string(),
        keyName: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const encrypted = encrypt(input.apiKey);
        
        await db.upsertUserModelKey({
          userId: ctx.user.id,
          provider: input.provider,
          encryptedKey: encrypted,
          keyName: input.keyName || null,
          isActive: 1,
        });

        return { success: true };
      }),
  }),

  // API key management
  apiKeys: router({
    // Generate new API key
    generate: protectedProcedure
      .input(z.object({ name: z.string() }))
      .mutation(async ({ ctx, input }) => {
        // Require email verification for API key generation
        if (ctx.user.emailVerified !== 1) {
          throw new TRPCError({
            code: 'FORBIDDEN',
            message: 'Email verification required. Please verify your email address before generating API keys.',
          });
        }
        const apiKey = generateApiKey();
        const salt = generateSalt();
        const hash = hashApiKey(apiKey, salt);
        const prefix = getKeyPrefix(apiKey);

        await db.createApiKey({
          userId: ctx.user.id,
          keyHash: hash,
          keySalt: salt,
          keyPrefix: prefix,
          name: input.name,
          isActive: 1,
        });

        return { apiKey, prefix };
      }),

    // List user's API keys
    list: protectedProcedure.query(async ({ ctx }) => {
      // Require email verification to list API keys
      if (ctx.user.emailVerified !== 1) {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'Email verification required to access API keys.',
        });
      }
      const keys = await db.getUserApiKeys(ctx.user.id);
      return keys.map(k => ({
        id: k.id,
        name: k.name,
        keyPrefix: k.keyPrefix,
        lastUsedAt: k.lastUsedAt,
        isActive: k.isActive,
        createdAt: k.createdAt,
      }));
    }),

    // Deactivate API key
    deactivate: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        // Require email verification to deactivate API keys
        if (ctx.user.emailVerified !== 1) {
          throw new TRPCError({
            code: 'FORBIDDEN',
            message: 'Email verification required to manage API keys.',
          });
        }
        await db.deactivateApiKey(input.id);
        return { success: true };
      }),
  }),

  // Admin endpoints
  admin: router({
    // Get all users
    getUsers: adminProcedure
      .input(z.object({ limit: z.number().optional().default(100) }))
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) return [];
        
        const { users } = await import('../drizzle/schema');
        return dbInstance.select().from(users).limit(input.limit);
      }),

    // Update user role
    updateUserRole: adminProcedure
      .input(z.object({
        userId: z.number(),
        role: z.enum(['trial', 'pro', 'mega', 'admin']),
      }))
      .mutation(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        
        const { users } = await import('../drizzle/schema');
        await dbInstance.update(users)
          .set({ role: input.role })
          .where(eq(users.id, input.userId));
        
        return { success: true };
      }),

    // Update user email verification status (admin override)
    updateEmailVerification: adminProcedure
      .input(z.object({
        userId: z.number(),
        verified: z.boolean(),
      }))
      .mutation(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        
        const { users } = await import('../drizzle/schema');
        const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
        
        await dbInstance.update(users)
          .set({ 
            emailVerified: input.verified ? 1 : 0,
            emailVerifiedAt: input.verified ? now : null,
          })
          .where(eq(users.id, input.userId));
        
        return { success: true, message: input.verified ? 'Email verified successfully' : 'Email verification removed' };
      }),

    // Get system stats (summary for dashboard)
    getStats: adminProcedure
      .input(z.object({ days: z.number().optional().default(30) }))
      .query(async ({ input }) => {
        return db.getSystemStats(input.days);
      }),

    // Get summary stats for dashboard cards
    getSummaryStats: adminProcedure
      .query(async () => {
        return db.getSystemStats(30);
      }),

    // Get error logs
    getErrors: adminProcedure
      .input(z.object({ limit: z.number().optional().default(100) }))
      .query(async ({ input }) => {
        return db.getRecentErrors(input.limit);
      }),

    // Manually trigger verification reminder emails
    sendVerificationReminders: adminProcedure
      .mutation(async () => {
        const { sendVerificationReminders } = await import('./tasks/sendVerificationReminders');
        await sendVerificationReminders();
        return { success: true, message: 'Verification reminders sent successfully' };
      }),

    // Get system API keys
    getSystemApiKeys: adminProcedure
      .query(async () => {
        const dbInstance = await db.getDb();
        if (!dbInstance) return [];
        
        const { systemConfig } = await import('../drizzle/schema');
        const keys = await dbInstance.select().from(systemConfig)
          .where(sql`${systemConfig.key} LIKE 'api_key_%'`);
        
        // Also fetch enabled flags
        const enabledRows = await dbInstance.select().from(systemConfig)
          .where(sql`${systemConfig.key} LIKE 'api_key_%_enabled'`);
        const enabledMap: Record<string, boolean> = {};
        for (const r of enabledRows) {
          const provider = r.key.replace('api_key_', '').replace('_enabled', '');
          enabledMap[provider] = r.value !== 'false';
        }
        
        return keys.map(k => ({
          id: k.id,
          provider: k.key.replace('api_key_', ''),
          hasKey: !!k.value,
          isEnabled: enabledMap[k.key.replace('api_key_', '')] !== false, // default true
          description: k.description,
          updatedAt: k.updatedAt,
        }));
      }),

    // Set system API key
    setSystemApiKey: adminProcedure
      .input(z.object({
        provider: z.string(),
        apiKey: z.string(),
        description: z.string().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        
        const { systemConfig } = await import('../drizzle/schema');
        const { encrypt } = await import('./security');
        
        const key = `api_key_${input.provider.toLowerCase()}`;
        const encryptedKey = encrypt(input.apiKey);
        
        // Check if key exists
        const existing = await dbInstance.select().from(systemConfig)
          .where(eq(systemConfig.key, key))
          .limit(1);
        
        if (existing.length > 0) {
          // Update
          await dbInstance.update(systemConfig)
            .set({
              value: encryptedKey,
              description: input.description,
              updatedBy: ctx.user.id,
            })
            .where(eq(systemConfig.key, key));
        } else {
          // Insert
          await dbInstance.insert(systemConfig).values({
            key,
            value: encryptedKey,
            description: input.description,
            updatedBy: ctx.user.id,
          });
        }
        
        return { success: true };
      }),

    // Toggle system API key enabled/disabled
    toggleSystemApiKey: adminProcedure
      .input(z.object({ provider: z.string(), isEnabled: z.boolean() }))
      .mutation(async ({ input, ctx }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { systemConfig } = await import('../drizzle/schema');
        const flagKey = `api_key_${input.provider.toLowerCase()}_enabled`;
        const existing = await dbInstance.select().from(systemConfig)
          .where(eq(systemConfig.key, flagKey)).limit(1);
        if (existing.length > 0) {
          await dbInstance.update(systemConfig)
            .set({ value: input.isEnabled ? 'true' : 'false', updatedBy: ctx.user.id })
            .where(eq(systemConfig.key, flagKey));
        } else {
          await dbInstance.insert(systemConfig).values({
            key: flagKey,
            value: input.isEnabled ? 'true' : 'false',
            updatedBy: ctx.user.id,
          });
        }
        return { success: true };
      }),

    // Delete system API key
    deleteSystemApiKey: adminProcedure
      .input(z.object({ provider: z.string() }))
      .mutation(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        
        const { systemConfig } = await import('../drizzle/schema');
        const key = `api_key_${input.provider.toLowerCase()}`;
        
        await dbInstance.delete(systemConfig)
          .where(eq(systemConfig.key, key));
        
        return { success: true };
      }),

    // Get user details (keys, stats, history)
    getUserDetails: adminProcedure
      .input(z.object({ userId: z.number() }))
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        
        const { userAiApiKeys, queries, responses, errorLogs } = await import('../drizzle/schema');
        const { gte, and, desc } = await import('drizzle-orm');
        
        // Get user's API keys (without decrypted values)
        const apiKeys = await dbInstance.select({
          id: userAiApiKeys.id,
          provider: userAiApiKeys.provider,
          createdAt: userAiApiKeys.createdAt,
        }).from(userAiApiKeys)
          .where(eq(userAiApiKeys.userId, input.userId));
        
        // Get user's query stats
        const totalQueriesResult = await dbInstance.select({ count: sql<number>`count(*)` })
          .from(queries)
          .where(eq(queries.userId, input.userId));
        const totalQueries = Number(totalQueriesResult[0]?.count || 0);
        
        // Get user's recent queries
        const recentQueries = await dbInstance.select()
          .from(queries)
          .where(eq(queries.userId, input.userId))
          .orderBy(desc(queries.createdAt))
          .limit(10);
        
        // Get user's error logs
        const userErrors = await dbInstance.select()
          .from(errorLogs)
          .where(eq(errorLogs.userId, input.userId))
          .orderBy(desc(errorLogs.createdAt))
          .limit(10);
        
        return {
          apiKeys,
          stats: {
            totalQueries,
          },
          recentQueries,
          errors: userErrors,
        };
      }),

    // Explain error with AI
    explainError: adminProcedure
      .input(z.object({ errorId: z.number() }))
      .mutation(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        
        const { errorLogs } = await import('../drizzle/schema');
        const { invokeLLM } = await import('./_core/llm');
        
        const errors = await dbInstance.select().from(errorLogs)
          .where(eq(errorLogs.id, input.errorId))
          .limit(1);
        
        if (errors.length === 0) {
          throw new TRPCError({ code: 'NOT_FOUND' });
        }

        const error = errors[0];
        
        const explanation = await invokeLLM({
          messages: [
            { 
              role: 'system', 
              content: 'You are an expert at debugging and explaining software errors. Provide clear, actionable explanations.' 
            },
            { 
              role: 'user', 
              content: `Explain this error and suggest fixes:\n\nType: ${error.errorType}\nMessage: ${error.errorMessage}\nStack: ${error.stackTrace}\nContext: ${JSON.stringify(error.context)}` 
            }
          ],
        });

        const aiExplanation = explanation.choices[0]?.message?.content;
        
        if (typeof aiExplanation === 'string') {
          await db.markErrorResolved(input.errorId, aiExplanation);
        }

        return { explanation: aiExplanation };
      }),

    // Get all AI models
    getModels: adminProcedure
      .query(async () => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
        const { aiModels } = await import('../drizzle/schema');
        return dbInstance.select().from(aiModels).orderBy(aiModels.provider, aiModels.name);
      }),

    // Create new AI model
    createModel: adminProcedure
      .input(z.object({
        name: z.string().min(1),
        provider: z.string().min(1),
        modelId: z.string().min(1),
        costPer1KTokens: z.number().default(0),
        maxTokens: z.number().default(4096),
        isActive: z.boolean().default(true),
      }))
      .mutation(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
        const { aiModels } = await import('../drizzle/schema');
        
        await dbInstance.insert(aiModels).values({
          name: input.name,
          provider: input.provider,
          modelId: input.modelId,
          costPer1KTokens: input.costPer1KTokens,
          maxTokens: input.maxTokens,
          isActive: input.isActive ? 1 : 0,
        });
        
        return { success: true };
      }),

    // Update existing AI model
    updateModel: adminProcedure
      .input(z.object({
        modelId: z.number(),
        name: z.string().min(1),
        provider: z.string().min(1),
        modelIdStr: z.string().min(1),
        costPer1KTokens: z.number(),
        maxTokens: z.number(),
        isActive: z.boolean(),
      }))
      .mutation(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
        const { aiModels } = await import('../drizzle/schema');
        const { eq } = await import('drizzle-orm');
        
        await dbInstance.update(aiModels)
          .set({
            name: input.name,
            provider: input.provider,
            modelId: input.modelIdStr,
            costPer1KTokens: input.costPer1KTokens,
            maxTokens: input.maxTokens,
            isActive: input.isActive ? 1 : 0,
          })
          .where(eq(aiModels.id, input.modelId));
        
        return { success: true };
      }),

    // Toggle model active status
    toggleModelStatus: adminProcedure
      .input(z.object({
        modelId: z.number(),
        isActive: z.boolean(),
      }))
      .mutation(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
        const { aiModels } = await import('../drizzle/schema');
        const { eq } = await import('drizzle-orm');
        
        await dbInstance.update(aiModels)
          .set({ isActive: input.isActive ? 1 : 0 })
          .where(eq(aiModels.id, input.modelId));
        
        return { success: true };
      }),

    // Delete AI model
    deleteModel: adminProcedure
      .input(z.object({ modelId: z.number() }))
      .mutation(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
        const { aiModels } = await import('../drizzle/schema');
        const { eq } = await import('drizzle-orm');
        
        await dbInstance.delete(aiModels).where(eq(aiModels.id, input.modelId));
        
        return { success: true };
      }),

    // Test a single model with a health-check prompt
    testModel: adminProcedure
      .input(z.object({ modelId: z.number() }))
      .mutation(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { aiModels: aiModelsTable, systemConfig } = await import('../drizzle/schema');
        const { eq } = await import('drizzle-orm');

        const [model] = await dbInstance.select().from(aiModelsTable).where(eq(aiModelsTable.id, input.modelId)).limit(1);
        if (!model) throw new TRPCError({ code: 'NOT_FOUND', message: 'Model not found' });

        const keyConfigKey = `api_key_${model.provider.toLowerCase()}`;
        const [keyRow] = await dbInstance.select().from(systemConfig).where(eq(systemConfig.key, keyConfigKey)).limit(1);
        if (!keyRow?.value) throw new TRPCError({ code: 'BAD_REQUEST', message: 'No API key configured for this provider' });

        const { queryModel } = await import('./aiModels');
        const response = await queryModel(
          { provider: model.provider as any, modelId: model.modelId, apiKey: keyRow.value },
          'Reply with exactly one word: OK'
        );

        if (response.error) {
          const newCount = (model.consecutiveErrors ?? 0) + 1;
          const updates: Record<string, any> = { consecutiveErrors: newCount };
          if (newCount >= 5) updates.isActive = 0;
          await dbInstance.update(aiModelsTable).set(updates).where(eq(aiModelsTable.id, model.id));
          return { status: 'fail' as const, error: response.error, durationMs: response.durationMs, consecutiveErrors: newCount };
        } else {
          if ((model.consecutiveErrors ?? 0) > 0) {
            await dbInstance.update(aiModelsTable).set({ consecutiveErrors: 0 }).where(eq(aiModelsTable.id, model.id));
          }
          return { status: 'pass' as const, durationMs: response.durationMs, consecutiveErrors: 0 };
        }
      }),

    // Get health status for all models (consecutiveErrors, isActive)
    getModelHealthStatus: adminProcedure
      .query(async () => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { aiModels: aiModelsTable } = await import('../drizzle/schema');
        const models = await dbInstance.select().from(aiModelsTable);
        return models.map(m => ({
          id: m.id,
          name: m.name,
          provider: m.provider,
          modelId: m.modelId,
          isActive: m.isActive,
          consecutiveErrors: m.consecutiveErrors ?? 0,
        }));
      }),

    // Reset consecutiveErrors for a single model (re-enable if disabled)
    resetModelErrors: adminProcedure
      .input(z.object({ modelId: z.number() }))
      .mutation(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { aiModels: aiModelsTable } = await import('../drizzle/schema');
        const { eq } = await import('drizzle-orm');
        await dbInstance
          .update(aiModelsTable)
          .set({ consecutiveErrors: 0, isActive: 1 })
          .where(eq(aiModelsTable.id, input.modelId));
        return { success: true };
      }),

    // Get the last time the nightly health check ran (from system_config)
    getHealthCheckLastRun: adminProcedure
      .query(async () => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { systemConfig } = await import('../drizzle/schema');
        const { eq } = await import('drizzle-orm');
        const [row] = await dbInstance
          .select()
          .from(systemConfig)
          .where(eq(systemConfig.key, 'health_check_last_run'))
          .limit(1);
        return { lastRun: row?.value ?? null };
      }),

    // Manually trigger the full nightly health check pipeline
    runHealthCheckNow: adminProcedure
      .mutation(async () => {
        const { runModelHealthCheck } = await import('./tasks/modelHealthCheck');
        const results = await runModelHealthCheck();
        const passed = results.filter(r => r.status === 'pass').length;
        const failed = results.filter(r => r.status === 'fail').length;
        const skipped = results.filter(r => r.status === 'skip').length;
        const autoDisabled = results.filter(r => r.autoDisabled).length;
        return { results, summary: { passed, failed, skipped, autoDisabled, total: results.length } };
      }),

    // Get tag analytics (most popular tags, usage stats)
    getTagAnalytics: adminProcedure
      .query(async () => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        
        const { marketplacePrompts, promptTags } = await import('../drizzle/schema');
        
        // Get all marketplace prompts with their tags
        const prompts = await dbInstance.select().from(marketplacePrompts);
        
        // Count tag usage
        const tagUsage = new Map<number, { id: number; name: string; count: number }>();
        
        for (const prompt of prompts) {
          const tagIds = JSON.parse(prompt.categoryTags as string || '[]');
          for (const tagId of tagIds) {
            if (tagUsage.has(tagId)) {
              tagUsage.get(tagId)!.count++;
            } else {
              tagUsage.set(tagId, { id: tagId, name: '', count: 1 });
            }
          }
        }
        
        // Get tag names
        const allTags = await dbInstance.select().from(promptTags);
        for (const tag of allTags) {
          if (tagUsage.has(tag.id)) {
            tagUsage.get(tag.id)!.name = tag.name;
          }
        }
        
        // Convert to array and sort by usage
        const tagStats = Array.from(tagUsage.values())
          .filter(t => t.name) // Only include tags with names
          .sort((a, b) => b.count - a.count);
        
        // Calculate total prompts and tagged prompts
        const totalPrompts = prompts.length;
        const taggedPrompts = prompts.filter(p => {
          const tags = JSON.parse(p.categoryTags as string || '[]');
          return tags.length > 0;
        }).length;
        
        return {
          tagStats,
          totalPrompts,
          taggedPrompts,
          untaggedPrompts: totalPrompts - taggedPrompts,
        };
      }),

    // ─── Stripe Admin Procedures ─────────────────────────────────────────────

    getStripeConfig: adminProcedure.query(async () => {
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const { systemConfig } = await import('../drizzle/schema');
      const { eq } = await import('drizzle-orm');
      const keys = ['stripe_secret_key', 'stripe_publishable_key', 'stripe_webhook_secret', 'stripe_enabled', 'stripe_mode'];
      const rows = await dbInstance.select().from(systemConfig).where(
        (await import('drizzle-orm')).inArray(systemConfig.key, keys)
      );
      const cfg: Record<string, string> = {};
      for (const row of rows) cfg[row.key] = row.value || '';
      return {
        secretKeySet: !!cfg.stripe_secret_key,
        publishableKeySet: !!cfg.stripe_publishable_key,
        webhookSecretSet: !!cfg.stripe_webhook_secret,
        enabled: cfg.stripe_enabled === 'true',
        mode: (cfg.stripe_mode || 'test') as 'test' | 'live',
      };
    }),

    saveStripeConfig: adminProcedure
      .input(z.object({
        secretKey: z.string().optional(),
        publishableKey: z.string().optional(),
        webhookSecret: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { systemConfig } = await import('../drizzle/schema');
        const upsertKey = async (key: string, value: string) => {
          if (!value) return;
          await dbInstance.insert(systemConfig)
            .values({ key, value, description: `Stripe ${key}` })
            .onDuplicateKeyUpdate({ set: { value } });
        };
        if (input.secretKey) await upsertKey('stripe_secret_key', input.secretKey);
        if (input.publishableKey) await upsertKey('stripe_publishable_key', input.publishableKey);
        if (input.webhookSecret) await upsertKey('stripe_webhook_secret', input.webhookSecret);
        return { success: true };
      }),

    toggleStripeEnabled: adminProcedure.mutation(async () => {
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const { systemConfig } = await import('../drizzle/schema');
      const { eq } = await import('drizzle-orm');
      const [row] = await dbInstance.select().from(systemConfig).where(eq(systemConfig.key, 'stripe_enabled'));
      const newVal = row?.value === 'true' ? 'false' : 'true';
      await dbInstance.insert(systemConfig)
        .values({ key: 'stripe_enabled', value: newVal, description: 'Stripe enabled flag' })
        .onDuplicateKeyUpdate({ set: { value: newVal } });
      return { success: true, message: newVal === 'true' ? 'Stripe payments enabled' : 'Stripe payments disabled' };
    }),

    toggleStripeMode: adminProcedure
      .input(z.object({ mode: z.enum(['test', 'live']) }))
      .mutation(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { systemConfig } = await import('../drizzle/schema');
        await dbInstance.insert(systemConfig)
          .values({ key: 'stripe_mode', value: input.mode, description: 'Stripe mode (test/live)' })
          .onDuplicateKeyUpdate({ set: { value: input.mode } });
        return { success: true, message: `Switched to ${input.mode} mode` };
      }),

    getRecentPayments: adminProcedure
      .input(z.object({ limit: z.number().default(20) }))
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) return [];
        const { paymentHistory, users: usersTable } = await import('../drizzle/schema');
        const { desc, eq } = await import('drizzle-orm');
        const payments = await dbInstance
          .select({
            id: paymentHistory.id,
            userId: paymentHistory.userId,
            amountCents: paymentHistory.amountCents,
            currency: paymentHistory.currency,
            status: paymentHistory.status,
            plan: paymentHistory.plan,
            cardLast4: paymentHistory.cardLast4,
            cardBrand: paymentHistory.cardBrand,
            description: paymentHistory.description,
            paidAt: paymentHistory.paidAt,
            createdAt: paymentHistory.createdAt,
            userEmail: usersTable.email,
          })
          .from(paymentHistory)
          .leftJoin(usersTable, eq(paymentHistory.userId, usersTable.id))
          .orderBy(desc(paymentHistory.createdAt))
          .limit(input.limit);
        return payments;
      }),

    getSubscriptionStats: adminProcedure.query(async () => {
      const dbInstance = await db.getDb();
      if (!dbInstance) return { totalActive: 0, proCount: 0, megaCount: 0, mrrCents: 0 };
      const { subscriptions } = await import('../drizzle/schema');
      const { eq } = await import('drizzle-orm');
      const allSubs = await dbInstance
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.status, 'active'));
      const proCount = allSubs.filter(s => s.plan === 'pro').length;
      const megaCount = allSubs.filter(s => s.plan === 'mega').length;
      const mrrCents = (proCount * 1999) + (megaCount * 4999);
      return { totalActive: allSubs.length, proCount, megaCount, mrrCents };
    }),

    getEventLogs: adminProcedure
      .input(z.object({
        page: z.number().default(1),
        pageSize: z.number().default(25),
        search: z.string().optional(),
        filterType: z.enum(['contains', 'exact', 'not_contains']).default('contains'),
        category: z.string().optional(),
        severity: z.string().optional(),
        userId: z.number().optional(),
      }))
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) return { events: [], total: 0, page: 1, pageSize: 25 };
        const { eventLogs, users } = await import('../drizzle/schema');
        const { like, notLike, eq, desc, and, sql } = await import('drizzle-orm');
        const offset = (input.page - 1) * input.pageSize;
        const conditions: any[] = [];
        if (input.search) {
          if (input.filterType === 'contains') conditions.push(like(eventLogs.description, `%${input.search}%`));
          else if (input.filterType === 'exact') conditions.push(eq(eventLogs.description, input.search));
          else if (input.filterType === 'not_contains') conditions.push(notLike(eventLogs.description, `%${input.search}%`));
        }
        if (input.category && input.category !== 'all') conditions.push(eq(eventLogs.category, input.category));
        if (input.severity && input.severity !== 'all') conditions.push(eq(eventLogs.severity, input.severity));
        if (input.userId) conditions.push(eq(eventLogs.userId, input.userId));
        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const [rows, countResult] = await Promise.all([
          dbInstance
            .select({
              id: eventLogs.id,
              userId: eventLogs.userId,
              eventType: eventLogs.eventType,
              category: eventLogs.category,
              description: eventLogs.description,
              metadata: eventLogs.metadata,
              ipAddress: eventLogs.ipAddress,
              severity: eventLogs.severity,
              createdAt: eventLogs.createdAt,
              userName: users.name,
              userEmail: users.email,
            })
            .from(eventLogs)
            .leftJoin(users, eq(eventLogs.userId, users.id))
            .where(whereClause)
            .orderBy(desc(eventLogs.createdAt))
            .limit(input.pageSize)
            .offset(offset),
          dbInstance
            .select({ count: sql<number>`count(*)` })
            .from(eventLogs)
            .where(whereClause),
        ]);
        return {
          events: rows,
          total: Number(countResult[0]?.count ?? 0),
          page: input.page,
          pageSize: input.pageSize,
        };
      }),

    getMagicLinkLogs: adminProcedure
      .input(z.object({
        page: z.number().default(1),
        pageSize: z.number().default(25),
        search: z.string().optional(),
        filterType: z.enum(['contains', 'exact', 'not_contains']).default('contains'),
        eventType: z.enum(['all', 'request', 'verified', 'failed', 'rate_limited', 'email_failed']).default('all'),
        severity: z.enum(['all', 'info', 'warning', 'error', 'critical']).default('all'),
      }))
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) return { events: [], total: 0, page: 1, pageSize: 25, stats: null };
        const { eventLogs, users } = await import('../drizzle/schema');
        const { like, notLike, eq, desc, and, sql, inArray } = await import('drizzle-orm');
        const offset = (input.page - 1) * input.pageSize;

        // Only magic link event types
        const magicLinkEventTypes = [
          'security.magic_link_request',
          'security.magic_link_verified',
          'security.magic_link_verify_failed',
          'security.magic_link_rate_limited',
          'security.magic_link_email_failed',
        ];

        const conditions: any[] = [inArray(eventLogs.eventType, magicLinkEventTypes)];

        if (input.eventType !== 'all') {
          const typeMap: Record<string, string> = {
            request: 'security.magic_link_request',
            verified: 'security.magic_link_verified',
            failed: 'security.magic_link_verify_failed',
            rate_limited: 'security.magic_link_rate_limited',
            email_failed: 'security.magic_link_email_failed',
          };
          if (typeMap[input.eventType]) conditions.push(eq(eventLogs.eventType, typeMap[input.eventType]));
        }
        if (input.severity !== 'all') conditions.push(eq(eventLogs.severity, input.severity));
        if (input.search) {
          if (input.filterType === 'contains') conditions.push(like(eventLogs.description, `%${input.search}%`));
          else if (input.filterType === 'exact') conditions.push(eq(eventLogs.description, input.search));
          else if (input.filterType === 'not_contains') conditions.push(notLike(eventLogs.description, `%${input.search}%`));
        }

        const whereClause = and(...conditions);

        const [rows, countResult, statsResult] = await Promise.all([
          dbInstance
            .select({
              id: eventLogs.id,
              userId: eventLogs.userId,
              eventType: eventLogs.eventType,
              description: eventLogs.description,
              metadata: eventLogs.metadata,
              ipAddress: eventLogs.ipAddress,
              userAgent: eventLogs.userAgent,
              severity: eventLogs.severity,
              createdAt: eventLogs.createdAt,
              userName: users.name,
              userEmail: users.email,
            })
            .from(eventLogs)
            .leftJoin(users, eq(eventLogs.userId, users.id))
            .where(whereClause)
            .orderBy(desc(eventLogs.createdAt))
            .limit(input.pageSize)
            .offset(offset),
          dbInstance
            .select({ count: sql<number>`count(*)` })
            .from(eventLogs)
            .where(whereClause),
          // Summary stats (last 7 days, unfiltered)
          dbInstance
            .select({
              eventType: eventLogs.eventType,
              count: sql<number>`count(*)`,
            })
            .from(eventLogs)
            .where(and(
              inArray(eventLogs.eventType, magicLinkEventTypes),
              sql`${eventLogs.createdAt} >= DATE_SUB(NOW(), INTERVAL 7 DAY)`
            ))
            .groupBy(eventLogs.eventType),
        ]);

        // Build stats summary
        const statMap = Object.fromEntries(statsResult.map(r => [r.eventType, Number(r.count)]));
        const stats = {
          requests7d: statMap['security.magic_link_request'] || 0,
          verified7d: statMap['security.magic_link_verified'] || 0,
          failed7d: statMap['security.magic_link_verify_failed'] || 0,
          rateLimited7d: statMap['security.magic_link_rate_limited'] || 0,
          emailFailed7d: statMap['security.magic_link_email_failed'] || 0,
          successRate7d: statMap['security.magic_link_request']
            ? Math.round((statMap['security.magic_link_verified'] || 0) / statMap['security.magic_link_request'] * 100)
            : null,
        };

        return {
          events: rows,
          total: Number(countResult[0]?.count ?? 0),
          page: input.page,
          pageSize: input.pageSize,
          stats,
        };
      }),

    clearEventLog: adminProcedure
      .mutation(async () => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database unavailable' });
        const { eventLogs } = await import('../drizzle/schema');
        await dbInstance.delete(eventLogs);
        return { success: true };
      }),

    downloadEventLogs: adminProcedure
      .input(z.object({
        search: z.string().optional(),
        filterType: z.enum(['contains', 'exact', 'not_contains']).default('contains'),
        category: z.string().optional(),
        severity: z.string().optional(),
      }))
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) return { rows: [] };
        const { eventLogs, users } = await import('../drizzle/schema');
        const { like, notLike, eq, desc, and } = await import('drizzle-orm');
        const conditions: any[] = [];
        if (input.search) {
          if (input.filterType === 'contains') conditions.push(like(eventLogs.description, `%${input.search}%`));
          else if (input.filterType === 'exact') conditions.push(eq(eventLogs.description, input.search));
          else if (input.filterType === 'not_contains') conditions.push(notLike(eventLogs.description, `%${input.search}%`));
        }
        if (input.category && input.category !== 'all') conditions.push(eq(eventLogs.category, input.category));
        if (input.severity && input.severity !== 'all') conditions.push(eq(eventLogs.severity, input.severity));
        const rows = await dbInstance
          .select({
            id: eventLogs.id,
            eventType: eventLogs.eventType,
            description: eventLogs.description,
            category: eventLogs.category,
            severity: eventLogs.severity,
            ipAddress: eventLogs.ipAddress,
            createdAt: eventLogs.createdAt,
            userName: users.name,
            userEmail: users.email,
          })
          .from(eventLogs)
          .leftJoin(users, eq(eventLogs.userId, users.id))
          .where(conditions.length ? and(...conditions) : undefined)
          .orderBy(desc(eventLogs.createdAt))
          .limit(10000);
        return { rows };
      }),

    getAllQueries: adminProcedure
      .input(z.object({
        page: z.number().default(1),
        pageSize: z.number().default(25),
        search: z.string().optional(),
        filterType: z.enum(['contains', 'exact', 'not_contains']).default('contains'),
        userId: z.number().optional(),
        status: z.string().optional(),
      }))
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) return { queries: [], total: 0, page: 1, pageSize: 25 };
        const { queries, users } = await import('../drizzle/schema');
        const { like, notLike, eq, desc, and, sql } = await import('drizzle-orm');
        const offset = (input.page - 1) * input.pageSize;
        const conditions: any[] = [];
        if (input.search) {
          if (input.filterType === 'contains') {
            conditions.push(like(queries.prompt, `%${input.search}%`));
          } else if (input.filterType === 'exact') {
            conditions.push(eq(queries.prompt, input.search));
          } else if (input.filterType === 'not_contains') {
            conditions.push(notLike(queries.prompt, `%${input.search}%`));
          }
        }
        if (input.userId) conditions.push(eq(queries.userId, input.userId));
        if (input.status) conditions.push(eq(queries.status, input.status as any));
        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const [rows, countResult] = await Promise.all([
          dbInstance
            .select({
              id: queries.id,
              prompt: queries.prompt,
              status: queries.status,
              selectedModels: queries.selectedModels,
              createdAt: queries.createdAt,
              userId: queries.userId,
              userName: users.name,
              userEmail: users.email,
              slashCommand: queries.slashCommand,
              totalDurationMs: queries.totalDurationMs,
            })
            .from(queries)
            .leftJoin(users, eq(queries.userId, users.id))
            .where(whereClause)
            .orderBy(desc(queries.createdAt))
            .limit(input.pageSize)
            .offset(offset),
          dbInstance
            .select({ count: sql<number>`count(*)` })
            .from(queries)
            .where(whereClause),
        ]);
        return {
          queries: rows,
          total: Number(countResult[0]?.count ?? 0),
          page: input.page,
          pageSize: input.pageSize,
        };
      }),

    getUserTimeline: adminProcedure
      .input(z.object({
        userId: z.number(),
        page: z.number().default(1),
        pageSize: z.number().default(30),
      }))
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const offset = (input.page - 1) * input.pageSize;

        // Get user info using drizzle
        const { users } = await import('../drizzle/schema');
        const userRows = await dbInstance.select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          createdAt: users.createdAt,
        }).from(users).where(eq(users.id, input.userId)).limit(1);
        const user = userRows[0] ?? null;

        // Get events for this user via raw SQL (event_logs not in drizzle schema yet)
        const { eventLogs } = await import('../drizzle/schema');
        const { desc: descOrder, count: countFn } = await import('drizzle-orm');
        const eventRows = await dbInstance.select().from(eventLogs)
          .where(eq(eventLogs.userId, input.userId))
          .orderBy(descOrder(eventLogs.createdAt))
          .limit(input.pageSize)
          .offset(offset);

        const eventCountRows = await dbInstance.select({ count: countFn() }).from(eventLogs)
          .where(eq(eventLogs.userId, input.userId));

        // Get recent queries for this user
        const { queries } = await import('../drizzle/schema');
        const queryRows = await dbInstance.select({
          id: queries.id,
          prompt: queries.prompt,
          status: queries.status,
          createdAt: queries.createdAt,
        }).from(queries).where(eq(queries.userId, input.userId))
          .orderBy(descOrder(queries.createdAt)).limit(10);

        // Get recent errors for this user
        const { errorLogs } = await import('../drizzle/schema');
        const errorRows = await dbInstance.select({
          id: errorLogs.id,
          errorType: errorLogs.errorType,
          errorMessage: errorLogs.errorMessage,
          endpoint: errorLogs.endpoint,
          resolved: errorLogs.resolved,
          createdAt: errorLogs.createdAt,
        }).from(errorLogs).where(eq(errorLogs.userId, input.userId))
          .orderBy(descOrder(errorLogs.createdAt)).limit(10);

        return {
          user,
          events: eventRows,
          totalEvents: Number(eventCountRows[0]?.count ?? 0),
          recentQueries: queryRows,
          recentErrors: errorRows,
          page: input.page,
          pageSize: input.pageSize,
        };
      }),
  }),

  // ─── Browser Extension API ──────────────────────────────────────────────────
  extension: router({
    /**
     * Rewrite selected text for a specific AI engine using Smart Shaping.
     * Deducts 1 credit per rewrite (or 1 free-run for trial users).
     */
    rewriteSelection: protectedProcedure
      .input(z.object({
        text: z.string().min(1).max(10000),
        modelId: z.string().min(1),
        provider: z.string().min(1),
      }))
      .mutation(async ({ ctx, input }) => {
        const { text, modelId, provider } = input;
        const userId = ctx.user.id;
        const userRole = ctx.user.role;

        // Check if user has credits available (reuse shaping credit system)
        const creditStatus = await getShapingCreditCost(userId, userRole, 1);
        if (!creditStatus.isFreeRun && userRole === 'trial') {
          throw new TRPCError({
            code: 'FORBIDDEN',
            message: 'You have used all your free rewrites this month. Upgrade to Pro or Mega for unlimited rewrites.',
          });
        }

        // Apply Smart Shaping to the text for the target model
        const shapingResult = shapePromptForModel(text, modelId, provider);

        // Deduct 1 credit / increment free-run counter
        await deductShapingCredits(userId, userRole, 1);

        return {
          originalText: text,
          rewrittenText: shapingResult.shapedPrompt,
          modelId,
          provider,
          profileLabel: shapingResult.profileLabel,
          changesMade: shapingResult.changesMade,
          creditsUsed: creditStatus.isFreeRun ? 0 : creditStatus.creditsPerLlm,
          isFreeRun: creditStatus.isFreeRun,
          freeRunsRemaining: creditStatus.isFreeRun
            ? Math.max(0, (creditStatus.freeRunsRemaining ?? 1) - 1)
            : -1,
        };
      }),

    /**
     * Get the current user's rewrite credit status (for the extension UI).
     */
    getRewriteStatus: protectedProcedure
      .query(async ({ ctx }) => {
        const creditStatus = await getShapingCreditCost(ctx.user.id, ctx.user.role, 1);
        return {
          role: ctx.user.role,
          isFreeRun: creditStatus.isFreeRun,
          freeRunsRemaining: creditStatus.freeRunsRemaining,
          freeRunsLimit: creditStatus.freeRunsLimit,
          creditsPerRewrite: creditStatus.creditsPerLlm,
        };
      }),

    /**
     * Public: sign up for the browser extension alpha waitlist.
     */
    alphaSignup: publicProcedure
      .input(z.object({
        email: z.string().email(),
        name: z.string().max(255).optional(),
        notes: z.string().max(1000).optional(),
        browser: z.enum(['chrome', 'edge', 'firefox', 'safari', 'other']).optional(),
        referralCode: z.string().max(16).optional(), // referral code from the sharing user
      }))
      .mutation(async ({ input }) => {
        const { email, name, notes, browser, referralCode } = input;
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database unavailable' });
        // Check for duplicate email
        const existing = await dbInstance
          .select({ id: extensionSignups.id })
          .from(extensionSignups)
          .where(eq(extensionSignups.email, email))
          .limit(1);
        if (existing.length > 0) {
          return { success: true, alreadyRegistered: true };
        }

        // Resolve referral code to a user if provided
        let referredByUserId: number | null = null;
        let referredByName: string | null = null;
        if (referralCode) {
          try {
            const { referralLinks } = await import('../drizzle/schema');
            const refRows = await dbInstance
              .select({ sharerId: referralLinks.sharerId })
              .from(referralLinks)
              .where(eq(referralLinks.code, referralCode))
              .limit(1);
            if (refRows.length > 0) {
              referredByUserId = refRows[0].sharerId;
              const refUser = await db.getUserById(refRows[0].sharerId);
              referredByName = refUser?.name ?? null;
            }
          } catch (_) { /* non-blocking — referral resolution is best-effort */ }
        }

        await dbInstance.insert(extensionSignups).values({
          email,
          name: name ?? null,
          notes: notes ?? null,
          browser: browser ?? null,
          referredByUserId,
          referralCode: referralCode ?? null,
        });

        const appDomain = process.env.VITE_APP_DOMAIN || 'your-domain.com';

        // Send branded AICompare confirmation email to the signup user
        try {
          await sendExtensionSignupEmail(email, name, referredByName, appDomain);
        } catch (_) { /* non-blocking */ }

        // Notify owner with referral attribution
        try {
          const referralNote = referredByName
            ? ` Referred by ${referredByName} (userId: ${referredByUserId}).`
            : '';
          const signupUrl = `https://${appDomain}/admin?tab=extensionSignups`;
          await notifyOwner({
            title: 'New Extension Alpha Signup — AICompare',
            content: `${name ? name + ' (' + email + ')' : email} signed up for the browser extension alpha${browser ? ' on ' + browser : ''}.${notes ? ' Notes: ' + notes : ''}${referralNote}\n\nView all signups: ${signupUrl}`,
          });
        } catch (_) { /* non-blocking */ }

        return { success: true, alreadyRegistered: false };
      }),

    /**
     * Classify pasted text as 'skill', 'prompt', or 'other' using LLM.
     * Used by the extension auto-classify paste feature.
     */
    classifyContent: protectedProcedure
      .input(z.object({
        text: z.string().min(1).max(20000),
      }))
      .mutation(async ({ input }) => {
        const { invokeLLM } = await import('./_core/llm');
        const response = await invokeLLM({
          messages: [
            {
              role: 'system',
              content: 'You are a classifier that determines whether a piece of text is an AI "skill" (a system prompt / persona / instruction set meant to be used as a system message for an AI model), a "prompt" (a user-facing query or task to send to an AI), or "other" (code, article, random text, etc.). Return JSON only.',
            },
            {
              role: 'user',
              content: `Classify this text:\n\n${input.text.substring(0, 4000)}`,
            },
          ],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'content_classification',
              strict: true,
              schema: {
                type: 'object',
                properties: {
                  classification: { type: 'string', enum: ['skill', 'prompt', 'other'] },
                  confidence: { type: 'number' },
                  suggestedTitle: { type: 'string' },
                  suggestedTags: { type: 'array', items: { type: 'string' } },
                  reasoning: { type: 'string' },
                },
                required: ['classification', 'confidence', 'suggestedTitle', 'suggestedTags', 'reasoning'],
                additionalProperties: false,
              },
            },
          },
        });
        const rawContent = response.choices?.[0]?.message?.content;
        const raw = typeof rawContent === 'string' ? rawContent : '{}';
        try {
          return JSON.parse(raw) as { classification: string; confidence: number; suggestedTitle: string; suggestedTags: string[]; reasoning: string };
        } catch {
          return { classification: 'other' as const, confidence: 0, suggestedTitle: '', suggestedTags: [], reasoning: 'Could not classify' };
        }
      }),
    /**
     * Admin: list all extension alpha signups.
     */
    listAlphaSignups: protectedProcedure
      .query(async ({ ctx }) => {
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Admin only' });
        }
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database unavailable' });
        const rows = await dbInstance
          .select()
          .from(extensionSignups)
          .orderBy(desc(extensionSignups.createdAt));
        return rows;
      }),
  }),
});

export type AppRouter = typeof appRouter;
