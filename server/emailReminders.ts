import * as db from "./db";
import { magicLinkCodes } from "../drizzle/schema";
import { eq, and, sql } from "drizzle-orm";
import { sendMagicLinkEmail } from "./email";
import * as crypto from "crypto";
import * as bcrypt from "bcrypt";

/**
 * Check for unverified magic links older than 24 hours and send reminders
 * This should be called by a scheduled job (cron)
 */
export async function sendMagicLinkReminders(): Promise<number> {
  const dbInstance = await db.getDb();
  if (!dbInstance) return 0;

  // Find codes created 24+ hours ago that are unused and haven't had a reminder sent
  const twentyFourHoursAgo = new Date();
  twentyFourHoursAgo.setHours(twentyFourHoursAgo.getHours() - 24);
  const timestampStr = twentyFourHoursAgo.toISOString().slice(0, 19).replace("T", " ");

  const unverifiedCodes = await dbInstance
    .select()
    .from(magicLinkCodes)
    .where(
      and(
        eq(magicLinkCodes.used, 0),
        eq(magicLinkCodes.reminderSent, 0),
        sql`${magicLinkCodes.createdAt} < ${timestampStr}`
      )
    )
    .limit(100); // Process in batches

  let remindersSent = 0;

  for (const codeRecord of unverifiedCodes) {
    try {
      // Generate a new code for the reminder
      const newCode = generateMagicCode();
      const codeHash = await bcrypt.hash(newCode, 12);
      const expiresAt = new Date();
      expiresAt.setMinutes(expiresAt.getMinutes() + 15);

      // Insert new code
      await dbInstance.insert(magicLinkCodes).values({
        email: codeRecord.email,
        codeHash,
        expiresAt: expiresAt.toISOString().slice(0, 19).replace("T", " "),
        used: 0,
        attempts: 0,
        reminderSent: 0,
      });

      // Send reminder email
      await sendMagicLinkEmail(codeRecord.email, newCode);

      // Mark original code as having sent a reminder
      await dbInstance
        .update(magicLinkCodes)
        .set({ reminderSent: 1 })
        .where(eq(magicLinkCodes.id, codeRecord.id));

      remindersSent++;
    } catch (error) {
      console.error(`Failed to send reminder to ${codeRecord.email}:`, error);
    }
  }

  return remindersSent;
}

/**
 * Generate 8-character alphanumeric code (no ambiguous characters)
 */
function generateMagicCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 chars, no 0,O,1,I,l
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

/**
 * Clean up old magic link codes (older than 7 days)
 * This should also be called by a scheduled job
 */
export async function cleanupOldMagicLinks(): Promise<number> {
  const dbInstance = await db.getDb();
  if (!dbInstance) return 0;

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const timestampStr = sevenDaysAgo.toISOString().slice(0, 19).replace("T", " ");

  await dbInstance.delete(magicLinkCodes).where(sql`${magicLinkCodes.createdAt} < ${timestampStr}`);

  return 0; // MySQL doesn't easily return affected rows with Drizzle
}
