import { z } from "zod";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import bcrypt from "bcrypt";
import crypto from "crypto";
import { sendEmail } from "./email";
import { users, passwordResetTokens, emailVerificationTokens } from "../drizzle/schema";
import { eq, and, gt } from "drizzle-orm";
import * as db from "./db";

const BCRYPT_ROUNDS = 12;
const RESET_TOKEN_EXPIRY_HOURS = 1; // 1 hour

export const passwordResetRouter = router({
  // Request password reset - sends email with reset link
  requestPasswordReset: publicProcedure
    .input(z.object({
      email: z.string().email(),
    }))
    .mutation(async ({ input, ctx }) => {
      const { email } = input;
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      // Check if user exists with this email
      const [user] = await dbInstance.select().from(users).where(eq(users.email, email)).limit(1);
      
      // Always return success even if user doesn't exist (security best practice)
      if (!user) {
        return { success: true, message: "If an account exists with this email, you will receive a password reset link." };
      }

      // Generate secure random token (32 bytes = 64 hex characters)
      const resetToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = await bcrypt.hash(resetToken, BCRYPT_ROUNDS);

      // Calculate expiry time
      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + RESET_TOKEN_EXPIRY_HOURS);

      // Store hashed token in database
      await dbInstance.insert(passwordResetTokens).values({
        email,
        tokenHash,
        expiresAt: expiresAt.toISOString().slice(0, 19).replace('T', ' '),
        used: 0,
      });

      // Send password reset email
      const resetUrl = `${process.env.VITE_FRONTEND_URL || 'http://localhost:3000'}/reset-password?token=${resetToken}&email=${encodeURIComponent(email)}`;
      
      await sendPasswordResetEmail(email, resetUrl);

      return { success: true, message: "If an account exists with this email, you will receive a password reset link." };
    }),

  // Verify reset token is valid
  verifyResetToken: publicProcedure
    .input(z.object({
      token: z.string(),
      email: z.string().email(),
    }))
    .query(async ({ input, ctx }) => {
      const { token, email } = input;
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      // Get all unused tokens for this email that haven't expired
      const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const tokens = await dbInstance
        .select()
        .from(passwordResetTokens)
        .where(
          and(
            eq(passwordResetTokens.email, email),
            eq(passwordResetTokens.used, 0),
            gt(passwordResetTokens.expiresAt, now)
          )
        );

      // Check if any token matches
      for (const dbToken of tokens) {
        const isValid = await bcrypt.compare(token, dbToken.tokenHash);
        if (isValid) {
          return { valid: true, message: "Token is valid" };
        }
      }

      throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid or expired reset token" });
    }),

  // Reset password with valid token
  resetPassword: publicProcedure
    .input(z.object({
      token: z.string(),
      email: z.string().email(),
      newPassword: z.string().min(8),
    }))
    .mutation(async ({ input, ctx }) => {
      const { token, email, newPassword } = input;
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      // Verify token is valid
      const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const tokens = await dbInstance
        .select()
        .from(passwordResetTokens)
        .where(
          and(
            eq(passwordResetTokens.email, email),
            eq(passwordResetTokens.used, 0),
            gt(passwordResetTokens.expiresAt, now)
          )
        );

      let validTokenId: number | null = null;
      for (const dbToken of tokens) {
        const isValid = await bcrypt.compare(token, dbToken.tokenHash);
        if (isValid) {
          validTokenId = dbToken.id;
          break;
        }
      }

      if (!validTokenId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid or expired reset token" });
      }

      // Hash new password
      const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

      // Update user's password
      await dbInstance
        .update(users)
        .set({ password: passwordHash })
        .where(eq(users.email, email));

      // Mark token as used
      await dbInstance
        .update(passwordResetTokens)
        .set({ used: 1 })
        .where(eq(passwordResetTokens.id, validTokenId));

      return { success: true, message: "Password reset successfully. You can now log in with your new password." };
    }),

  // Send email verification (protected - user must be logged in)
  sendVerificationEmail: protectedProcedure
    .mutation(async ({ ctx }) => {
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      const userEmail = ctx.user.email;
      if (!userEmail) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "No email associated with this account" });
      }

      // Check if already verified
      const [user] = await dbInstance.select().from(users).where(eq(users.id, ctx.user.id)).limit(1);
      if (user.emailVerified) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Email is already verified" });
      }

      // Generate verification token
      const verificationToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = await bcrypt.hash(verificationToken, BCRYPT_ROUNDS);

      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + 24); // 24 hour expiry for email verification

      await dbInstance.insert(emailVerificationTokens).values({
        email: userEmail,
        tokenHash,
        expiresAt: expiresAt.toISOString().slice(0, 19).replace('T', ' '),
        used: 0,
      });

      // Send verification email
      const verifyUrl = `${process.env.VITE_FRONTEND_URL || 'http://localhost:3000'}/verify-email?token=${verificationToken}&email=${encodeURIComponent(userEmail)}`;
      
      await sendEmailVerificationEmail(userEmail, verifyUrl);

      return { success: true, message: "Verification email sent. Please check your inbox." };
    }),

  // Verify email with token
  verifyEmail: publicProcedure
    .input(z.object({
      token: z.string(),
      email: z.string().email(),
    }))
    .mutation(async ({ input, ctx }) => {
      const { token, email } = input;
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      // Verify token is valid
      const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const tokens = await dbInstance
        .select()
        .from(emailVerificationTokens)
        .where(
          and(
            eq(emailVerificationTokens.email, email),
            eq(emailVerificationTokens.used, 0),
            gt(emailVerificationTokens.expiresAt, now)
          )
        );

      let validTokenId: number | null = null;
      for (const dbToken of tokens) {
        const isValid = await bcrypt.compare(token, dbToken.tokenHash);
        if (isValid) {
          validTokenId = dbToken.id;
          break;
        }
      }

      if (!validTokenId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid or expired verification token" });
      }

      // Mark email as verified
      const verifiedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
      await dbInstance
        .update(users)
        .set({ 
          emailVerified: 1,
          emailVerifiedAt: verifiedAt
        })
        .where(eq(users.email, email));

      // Mark token as used
      await dbInstance
        .update(emailVerificationTokens)
        .set({ used: 1 })
        .where(eq(emailVerificationTokens.id, validTokenId));

      return { success: true, message: "Email verified successfully!" };
    }),
});

// Email template functions
async function sendPasswordResetEmail(email: string, resetUrl: string) {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
        .header h1 { color: white; margin: 0; font-size: 28px; }
        .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
        .button { display: inline-block; padding: 12px 30px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; text-decoration: none; border-radius: 5px; font-weight: bold; margin: 20px 0; }
        .footer { text-align: center; margin-top: 20px; color: #666; font-size: 12px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>🔒 Password Reset Request</h1>
        </div>
        <div class="content">
          <p>You requested to reset your password for your AI Model Comparator account.</p>
          <p>Click the button below to reset your password. This link will expire in 1 hour.</p>
          <p style="text-align: center;">
            <a href="${resetUrl}" class="button">Reset Password</a>
          </p>
          <p>If the button doesn't work, copy and paste this link into your browser:</p>
          <p style="word-break: break-all; background: white; padding: 10px; border-radius: 5px; font-family: monospace; font-size: 12px;">${resetUrl}</p>
          <p><strong>If you didn't request this password reset, you can safely ignore this email.</strong></p>
        </div>
        <div class="footer">
          <p>© 2026 AI Model Comparator. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  await sendEmail({
    to: email,
    subject: "Reset Your Password",
    text: `You requested to reset your password. Visit this link to reset: ${resetUrl}`,
    html,
  });
}

export async function sendEmailVerificationEmail(email: string, verifyUrl: string) {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
        .header h1 { color: white; margin: 0; font-size: 28px; }
        .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
        .button { display: inline-block; padding: 12px 30px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; text-decoration: none; border-radius: 5px; font-weight: bold; margin: 20px 0; }
        .footer { text-align: center; margin-top: 20px; color: #666; font-size: 12px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>✉️ Verify Your Email</h1>
        </div>
        <div class="content">
          <p>Welcome to AI Model Comparator! Please verify your email address to complete your account setup.</p>
          <p>Click the button below to verify your email. This link will expire in 24 hours.</p>
          <p style="text-align: center;">
            <a href="${verifyUrl}" class="button">Verify Email</a>
          </p>
          <p>If the button doesn't work, copy and paste this link into your browser:</p>
          <p style="word-break: break-all; background: white; padding: 10px; border-radius: 5px; font-family: monospace; font-size: 12px;">${verifyUrl}</p>
          <p><strong>If you didn't create this account, you can safely ignore this email.</strong></p>
        </div>
        <div class="footer">
          <p>© 2026 AI Model Comparator. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  await sendEmail({
    to: email,
    subject: "Verify Your Email Address",
    text: `Welcome to AI Model Comparator! Please verify your email by visiting: ${verifyUrl}`,
    html,
  });
}


export async function sendVerificationReminderEmail(email: string, verifyUrl: string) {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
        .header h1 { color: white; margin: 0; font-size: 28px; }
        .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
        .button { display: inline-block; padding: 12px 30px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; text-decoration: none; border-radius: 5px; font-weight: bold; margin: 20px 0; }
        .footer { text-align: center; margin-top: 20px; color: #666; font-size: 12px; }
        .benefits { background: white; padding: 15px; border-radius: 5px; margin: 20px 0; }
        .benefits ul { margin: 10px 0; padding-left: 20px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>⏰ Reminder: Verify Your Email</h1>
        </div>
        <div class="content">
          <p>Hi there! We noticed you haven't verified your email address yet.</p>
          <p>Verifying your email unlocks full access to AI Model Comparator, including:</p>
          <div class="benefits">
            <ul>
              <li>✅ Manage your API keys securely</li>
              <li>✅ Save and access your comparison history</li>
              <li>✅ Configure your model preferences</li>
              <li>✅ Access advanced features and settings</li>
            </ul>
          </div>
          <p>Click the button below to verify your email. This link will expire in 24 hours.</p>
          <p style="text-align: center;">
            <a href="${verifyUrl}" class="button">Verify Email Now</a>
          </p>
          <p>If the button doesn't work, copy and paste this link into your browser:</p>
          <p style="word-break: break-all; background: white; padding: 10px; border-radius: 5px; font-family: monospace; font-size: 12px;">${verifyUrl}</p>
          <p><strong>If you didn't create this account, you can safely ignore this email.</strong></p>
        </div>
        <div class="footer">
          <p>© 2026 AI Model Comparator. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  await sendEmail({
    to: email,
    subject: "Reminder: Verify Your Email Address - AI Model Comparator",
    text: `Hi! We noticed you haven't verified your email yet. Verify now to unlock full access: ${verifyUrl}`,
    html,
  });
}
