/**
 * Saved Comparison Profiles
 * Allows users to save and quickly load model combinations and settings
 */

export interface ComparisonProfile {
  id: number;
  userId: number;
  name: string;
  description: string | null;
  modelIds: string[]; // Array of model IDs
  systemPrompt: string | null;
  settings: Record<string, any> | null;
  isPublic: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateProfileInput {
  name: string;
  description?: string;
  modelIds: string[];
  systemPrompt?: string;
  settings?: Record<string, any>;
  isPublic?: boolean;
}

/**
 * Create a new comparison profile
 */
export async function createComparisonProfile(
  userId: number,
  input: CreateProfileInput
): Promise<number> {
  const { getDb } = await import('./db');
  const db = await getDb();
  
  if (!db) {
    throw new Error('Database not available');
  }

  const connection = (db as any).connection || db;
  const [result] = await connection.execute(
    `INSERT INTO comparison_profiles (userId, name, description, modelIds, systemPrompt, settings, isPublic, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
    [
      userId,
      input.name,
      input.description || null,
      JSON.stringify(input.modelIds),
      input.systemPrompt || null,
      input.settings ? JSON.stringify(input.settings) : null,
      input.isPublic || false,
    ]
  ) as any;

  return result.insertId;
}

/**
 * Get user's comparison profiles
 */
export async function getUserProfiles(userId: number): Promise<ComparisonProfile[]> {
  const { getDb } = await import('./db');
  const db = await getDb();
  
  if (!db) {
    return [];
  }

  const connection = (db as any).connection || db;
  const [rows] = await connection.execute(
    `SELECT * FROM comparison_profiles 
     WHERE userId = ? OR isPublic = true
     ORDER BY createdAt DESC`,
    [userId]
  ) as any;

  return (rows || []).map((row: any) => ({
    ...row,
    modelIds: JSON.parse(row.modelIds),
    settings: row.settings ? JSON.parse(row.settings) : null,
    isPublic: Boolean(row.isPublic),
  }));
}

/**
 * Get a specific profile by ID
 */
export async function getProfileById(profileId: number, userId?: number): Promise<ComparisonProfile | null> {
  const { getDb } = await import('./db');
  const db = await getDb();
  
  if (!db) {
    return null;
  }

  const connection = (db as any).connection || db;
  const [rows] = await connection.execute(
    `SELECT * FROM comparison_profiles 
     WHERE id = ? AND (userId = ? OR isPublic = true)
     LIMIT 1`,
    [profileId, userId || 0]
  ) as any;

  if (!rows || rows.length === 0) {
    return null;
  }

  const row = rows[0];
  return {
    ...row,
    modelIds: JSON.parse(row.modelIds),
    settings: row.settings ? JSON.parse(row.settings) : null,
    isPublic: Boolean(row.isPublic),
  };
}

/**
 * Update a comparison profile
 */
export async function updateComparisonProfile(
  profileId: number,
  userId: number,
  updates: Partial<CreateProfileInput>
): Promise<boolean> {
  const { getDb } = await import('./db');
  const db = await getDb();
  
  if (!db) {
    return false;
  }

  const fields: string[] = [];
  const values: any[] = [];

  if (updates.name !== undefined) {
    fields.push('name = ?');
    values.push(updates.name);
  }
  if (updates.description !== undefined) {
    fields.push('description = ?');
    values.push(updates.description);
  }
  if (updates.modelIds !== undefined) {
    fields.push('modelIds = ?');
    values.push(JSON.stringify(updates.modelIds));
  }
  if (updates.systemPrompt !== undefined) {
    fields.push('systemPrompt = ?');
    values.push(updates.systemPrompt);
  }
  if (updates.settings !== undefined) {
    fields.push('settings = ?');
    values.push(JSON.stringify(updates.settings));
  }
  if (updates.isPublic !== undefined) {
    fields.push('isPublic = ?');
    values.push(updates.isPublic);
  }

  if (fields.length === 0) {
    return false;
  }

  fields.push('updatedAt = NOW()');
  values.push(profileId, userId);

  const connection = (db as any).connection || db;
  const [result] = await connection.execute(
    `UPDATE comparison_profiles 
     SET ${fields.join(', ')}
     WHERE id = ? AND userId = ?`,
    values
  ) as any;

  return result.affectedRows > 0;
}

/**
 * Delete a comparison profile
 */
export async function deleteComparisonProfile(profileId: number, userId: number): Promise<boolean> {
  const { getDb } = await import('./db');
  const db = await getDb();
  
  if (!db) {
    return false;
  }

  const connection = (db as any).connection || db;
  const [result] = await connection.execute(
    `DELETE FROM comparison_profiles WHERE id = ? AND userId = ?`,
    [profileId, userId]
  ) as any;

  return result.affectedRows > 0;
}

/**
 * Get public profiles (for discovery)
 */
export async function getPublicProfiles(limit: number = 50): Promise<ComparisonProfile[]> {
  const { getDb } = await import('./db');
  const db = await getDb();
  
  if (!db) {
    return [];
  }

  const connection = (db as any).connection || db;
  const [rows] = await connection.execute(
    `SELECT cp.*, u.name as userName 
     FROM comparison_profiles cp
     LEFT JOIN users u ON cp.userId = u.id
     WHERE cp.isPublic = true
     ORDER BY cp.createdAt DESC
     LIMIT ?`,
    [limit]
  ) as any;

  return (rows || []).map((row: any) => ({
    ...row,
    modelIds: JSON.parse(row.modelIds),
    settings: row.settings ? JSON.parse(row.settings) : null,
    isPublic: Boolean(row.isPublic),
  }));
}

/**
 * Duplicate a profile (for users to copy public profiles)
 */
export async function duplicateProfile(
  profileId: number,
  userId: number,
  newName?: string
): Promise<number> {
  const profile = await getProfileById(profileId);
  
  if (!profile) {
    throw new Error('Profile not found');
  }

  return createComparisonProfile(userId, {
    name: newName || `${profile.name} (Copy)`,
    description: profile.description || undefined,
    modelIds: profile.modelIds,
    systemPrompt: profile.systemPrompt || undefined,
    settings: profile.settings || undefined,
    isPublic: false, // Copies are private by default
  });
}
