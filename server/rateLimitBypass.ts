/**
 * Rate Limit Bypass Logic
 * When users provide their own AI API keys, bypass rate limits
 */

import { getUserModelKeys } from "./db";

/**
 * Check if user has provided their own API key for a specific provider
 */
export async function hasUserProvidedKey(userId: number, provider: string): Promise<boolean> {
  const userKeys = await getUserModelKeys(userId);
  const providerKey = userKeys.find(k => k.provider === provider && k.isActive);
  return !!providerKey;
}

/**
 * Check if user has provided keys for all selected models
 */
export async function hasAllUserProvidedKeys(userId: number, modelIds: number[]): Promise<boolean> {
  // Get model providers from database
  const { getActiveModels } = await import("./db");
  const allModels = await getActiveModels();
  const models = allModels.filter((m: any) => modelIds.includes(m.id));
  
  const providerSet = new Set<string>();
  models.forEach(m => providerSet.add(m.provider));
  const providers = Array.from(providerSet);
  
  for (const provider of providers) {
    const hasKey = await hasUserProvidedKey(userId, provider);
    if (!hasKey) return false;
  }
  
  return true;
}

/**
 * Determine if rate limits should be bypassed for this query
 */
export async function shouldBypassRateLimit(userId: number, modelIds: number[]): Promise<{
  bypass: boolean;
  reason: string;
}> {
  // Check if user has provided all necessary API keys
  const hasAllKeys = await hasAllUserProvidedKeys(userId, modelIds);
  
  if (hasAllKeys) {
    return {
      bypass: true,
      reason: "User is using their own API keys for all selected models"
    };
  }
  
  return {
    bypass: false,
    reason: "User is using system API keys (rate limits apply)"
  };
}

/**
 * Get effective rate limit for user
 * Returns Infinity if rate limits should be bypassed
 */
export async function getEffectiveRateLimit(
  userId: number,
  userRole: string,
  modelIds: number[]
): Promise<{
  dailyQueries: number;
  monthlyQueries: number;
  maxModelsPerQuery: number;
  bypassed: boolean;
}> {
  const { getRateLimit } = await import("./security");
  const baseLimits = getRateLimit(userRole as any);
  
  const { bypass } = await shouldBypassRateLimit(userId, modelIds);
  
  if (bypass) {
    return {
      dailyQueries: Infinity,
      monthlyQueries: Infinity,
      maxModelsPerQuery: 10,
      bypassed: true,
    };
  }
  
  return {
    ...baseLimits,
    bypassed: false,
  };
}
