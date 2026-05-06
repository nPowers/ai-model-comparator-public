/**
 * Extended Database Functions
 * Additional database operations for new features
 */

import { eq, and, desc } from "drizzle-orm";
import { getDb } from "./db";
import {
  userPasswords,
  userSystemPrompts,
  modelPresets,
  systemConfig,
  users,
  userAiApiKeys,
  UserPassword,
  UserSystemPrompt,
  ModelPreset,
  SystemConfig,
  UserAiApiKey,
} from "../drizzle/schema";
import { encrypt, decrypt } from "./security";

// User API Key Management

export async function getUserApiKeys(userId: number): Promise<UserAiApiKey[]> {
  const db = await getDb();
  if (!db) return [];
  
  const result = await db.select().from(userAiApiKeys).where(eq(userAiApiKeys.userId, userId));
  return result;
}

export async function addUserApiKey(userId: number, provider: string, apiKey: string): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Encrypt the API key before storing
  const encryptedKey = encrypt(apiKey);
  
  // Upsert: if this provider already exists for the user, update it instead of inserting a duplicate
  const existing = await db.select({ id: userAiApiKeys.id })
    .from(userAiApiKeys)
    .where(and(eq(userAiApiKeys.userId, userId), eq(userAiApiKeys.provider, provider)))
    .limit(1);
  
  if (existing.length > 0) {
    await db.update(userAiApiKeys)
      .set({ encryptedKey, updatedAt: new Date().toISOString() })
      .where(and(eq(userAiApiKeys.id, existing[0].id), eq(userAiApiKeys.userId, userId)));
    return existing[0].id;
  }
  
  const result = await db.insert(userAiApiKeys).values({
    userId,
    provider,
    encryptedKey,
  });
  
  // For MySQL, insertId is a bigint
  return Number((result as any).insertId || 0);
}

export async function updateUserApiKey(id: number, userId: number, apiKey: string): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Encrypt the new API key
  const encryptedKey = encrypt(apiKey);
  
  await db.update(userAiApiKeys)
    .set({ encryptedKey, updatedAt: new Date().toISOString() })
    .where(and(eq(userAiApiKeys.id, id), eq(userAiApiKeys.userId, userId)));
}

export async function deleteUserApiKey(id: number, userId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.delete(userAiApiKeys)
    .where(and(eq(userAiApiKeys.id, id), eq(userAiApiKeys.userId, userId)));
}

// User Password Management

export async function createUserPassword(userId: number, passwordHash: string, salt: string): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.insert(userPasswords).values({
    userId,
    passwordHash,
    salt,
  });
}

export async function getUserPassword(userId: number): Promise<UserPassword | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  
  const result = await db.select().from(userPasswords).where(eq(userPasswords.userId, userId)).limit(1);
  return result[0];
}

export async function updateUserPassword(userId: number, passwordHash: string, salt: string): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(userPasswords)
    .set({ passwordHash, salt, updatedAt: new Date().toISOString() })
    .where(eq(userPasswords.userId, userId));
}

export async function updateUserProfile(userId: number, data: { name?: string; email?: string }): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const updateData: any = {};
  if (data.name !== undefined) updateData.name = data.name;
  if (data.email !== undefined) updateData.email = data.email;
  updateData.updatedAt = new Date().toISOString();

  await db.update(users).set(updateData).where(eq(users.id, userId));
}

// User System Prompts

export async function getUserSystemPrompts(userId: number): Promise<UserSystemPrompt[]> {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select().from(userSystemPrompts).where(eq(userSystemPrompts.userId, userId));
}

export async function getDefaultSystemPrompt(userId: number): Promise<UserSystemPrompt | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  
  const result = await db.select()
    .from(userSystemPrompts)
    .where(and(
      eq(userSystemPrompts.userId, userId),
      eq(userSystemPrompts.isDefault, 1)
    ))
    .limit(1);
  
  return result[0];
}

export async function createSystemPrompt(data: {
  userId: number;
  name: string;
  prompt: string;
  isDefault?: boolean;
}): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // If this is set as default, unset other defaults
  if (data.isDefault) {
    await db.update(userSystemPrompts)
      .set({ isDefault: 0 })
      .where(eq(userSystemPrompts.userId, data.userId));
  }
  
  const result = await db.insert(userSystemPrompts).values({
    userId: data.userId,
    name: data.name,
    prompt: data.prompt,
    isDefault: data.isDefault ? 1 : 0,
  });
  
  return Number((result as any).insertId);
}

export async function updateSystemPrompt(id: number, userId: number, data: {
  name?: string;
  prompt?: string;
  isDefault?: boolean;
}): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  if (data.isDefault) {
    await db.update(userSystemPrompts)
      .set({ isDefault: 0 })
      .where(eq(userSystemPrompts.userId, userId));
  }
  
  const updateData: any = { updatedAt: new Date().toISOString() };
  if (data.name !== undefined) updateData.name = data.name;
  if (data.prompt !== undefined) updateData.prompt = data.prompt;
  if (data.isDefault !== undefined) updateData.isDefault = data.isDefault ? 1 : 0;
  
  await db.update(userSystemPrompts)
    .set(updateData)
    .where(and(
      eq(userSystemPrompts.id, id),
      eq(userSystemPrompts.userId, userId)
    ));
}

export async function deleteSystemPrompt(id: number, userId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.delete(userSystemPrompts)
    .where(and(
      eq(userSystemPrompts.id, id),
      eq(userSystemPrompts.userId, userId)
    ));
}

// Model Presets

export async function getPublicPresets(): Promise<ModelPreset[]> {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select()
    .from(modelPresets)
    .where(eq(modelPresets.isPublic, 1))
    .orderBy(desc(modelPresets.createdAt));
}

export async function getUserPresets(userId: number): Promise<ModelPreset[]> {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select()
    .from(modelPresets)
    .where(eq(modelPresets.userId, userId))
    .orderBy(desc(modelPresets.createdAt));
}

export async function getPresetsByCategory(category: string): Promise<ModelPreset[]> {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select()
    .from(modelPresets)
    .where(and(
      eq(modelPresets.category, category),
      eq(modelPresets.isPublic, 1)
    ))
    .orderBy(desc(modelPresets.createdAt));
}

export async function createPreset(data: {
  name: string;
  description?: string;
  category: string;
  modelIds: number[];
  systemPrompt?: string;
  isPublic?: boolean;
  userId?: number;
}): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.insert(modelPresets).values({
    name: data.name,
    description: data.description || null,
    category: data.category,
    modelIds: JSON.stringify(data.modelIds),
    systemPrompt: data.systemPrompt || null,
    isPublic: data.isPublic ? 1 : 0,
    userId: data.userId || null,
  });
  
  return Number((result as any).insertId);
}

export async function deletePreset(id: number, userId?: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  if (userId) {
    await db.delete(modelPresets)
      .where(and(
        eq(modelPresets.id, id),
        eq(modelPresets.userId, userId)
      ));
  } else {
    await db.delete(modelPresets).where(eq(modelPresets.id, id));
  }
}

// System Configuration

export async function getSystemConfig(key: string): Promise<SystemConfig | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  
  const result = await db.select().from(systemConfig).where(eq(systemConfig.key, key)).limit(1);
  return result[0];
}

export async function setSystemConfig(key: string, value: string, description?: string, updatedBy?: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const existing = await getSystemConfig(key);
  
  if (existing) {
    await db.update(systemConfig)
      .set({ value, description: description || existing.description, updatedBy, updatedAt: new Date().toISOString() })
      .where(eq(systemConfig.key, key));
  } else {
    await db.insert(systemConfig).values({
      key,
      value,
      description: description || null,
      updatedBy: updatedBy || null,
    });
  }
}

export async function getAllSystemConfig(): Promise<SystemConfig[]> {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select().from(systemConfig);
}

// Feature Toggles

export async function isFeatureEnabled(featureName: string): Promise<boolean> {
  const config = await getSystemConfig(`feature_${featureName}`);
  return config?.value === 'true';
}

export async function setFeatureEnabled(featureName: string, enabled: boolean, updatedBy?: number): Promise<void> {
  await setSystemConfig(
    `feature_${featureName}`,
    enabled ? 'true' : 'false',
    `Feature toggle for ${featureName}`,
    updatedBy
  );
}
