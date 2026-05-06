import * as db from "./db";
import { trustedDevices } from "../drizzle/schema";
import { eq, and, gt, sql } from "drizzle-orm";
import crypto from "crypto";

/**
 * Generate a secure random device token
 */
export function generateDeviceToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

/**
 * Create a trusted device for a user
 */
export async function createTrustedDevice(
  userId: number,
  deviceFingerprint: string,
  deviceName?: string
): Promise<{ deviceToken: string; expiresAt: Date }> {
  const dbInstance = await db.getDb();
  if (!dbInstance) throw new Error("Database not available");

  const deviceToken = generateDeviceToken();
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 30); // 30 days from now

  await dbInstance.insert(trustedDevices).values({
    userId,
    deviceToken,
    deviceFingerprint,
    deviceName: deviceName || null,
    expiresAt: expiresAt.toISOString().slice(0, 19).replace("T", " "),
  });

  return { deviceToken, expiresAt };
}

/**
 * Verify a device token and return the user ID if valid
 */
export async function verifyDeviceToken(
  deviceToken: string,
  deviceFingerprint: string
): Promise<number | null> {
  const dbInstance = await db.getDb();
  if (!dbInstance) return null;

  const now = new Date().toISOString().slice(0, 19).replace("T", " ");

  const [device] = await dbInstance
    .select()
    .from(trustedDevices)
    .where(
      and(
        eq(trustedDevices.deviceToken, deviceToken),
        eq(trustedDevices.deviceFingerprint, deviceFingerprint),
        sql`${trustedDevices.expiresAt} > ${now}`
      )
    )
    .limit(1);

  if (!device) return null;

  // Update last used timestamp
  await dbInstance
    .update(trustedDevices)
    .set({ lastUsedAt: now })
    .where(eq(trustedDevices.id, device.id));

  return device.userId;
}

/**
 * Get all trusted devices for a user
 */
export async function getUserTrustedDevices(userId: number) {
  const dbInstance = await db.getDb();
  if (!dbInstance) return [];

  const now = new Date().toISOString().slice(0, 19).replace("T", " ");

  return await dbInstance
    .select({
      id: trustedDevices.id,
      deviceName: trustedDevices.deviceName,
      lastUsedAt: trustedDevices.lastUsedAt,
      expiresAt: trustedDevices.expiresAt,
      createdAt: trustedDevices.createdAt,
    })
    .from(trustedDevices)
    .where(and(eq(trustedDevices.userId, userId), sql`${trustedDevices.expiresAt} > ${now}`));
}

/**
 * Revoke a trusted device
 */
export async function revokeTrustedDevice(deviceId: number, userId: number): Promise<boolean> {
  const dbInstance = await db.getDb();
  if (!dbInstance) return false;

  const result = await dbInstance
    .delete(trustedDevices)
    .where(and(eq(trustedDevices.id, deviceId), eq(trustedDevices.userId, userId)));

  return true;
}

/**
 * Clean up expired devices (should be run periodically)
 */
export async function cleanupExpiredDevices(): Promise<number> {
  const dbInstance = await db.getDb();
  if (!dbInstance) return 0;

  const now = new Date().toISOString().slice(0, 19).replace("T", " ");

  await dbInstance.delete(trustedDevices).where(sql`${trustedDevices.expiresAt} < ${now}`);

  return 0; // MySQL doesn't return affected rows easily with Drizzle
}
