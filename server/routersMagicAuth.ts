import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { magicLinkCodes, users, emailVerificationTokens } from "../drizzle/schema";
import { eq, and, gt, sql, desc } from "drizzle-orm";
import * as crypto from "crypto";
import * as bcrypt from "bcrypt";
import * as db from "./db";
import { sdk } from "./_core/sdk";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { sendMagicLinkEmail } from "./email";
import { sendEmailVerificationEmail } from "./routersPasswordReset";

// Generate 8-character alphanumeric code (no ambiguous characters)
function generateMagicCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 chars, no 0,O,1,I,l
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

// Hash code with bcrypt
async function hashCode(code: string): Promise<string> {
  return bcrypt.hash(code, 12);
}

// Verify code against hash
async function verifyCode(code: string, hash: string): Promise<boolean> {
  return bcrypt.compare(code, hash);
}

export const magicAuthRouter = router({
  // Request magic link - sends 8-char code via email
  requestMagicLink: publicProcedure
    .input(
      z.object({
        email: z.string().email(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const requestStart = Date.now();
      const { email } = input;
      const clientIp = (ctx.req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim()
        || ctx.req.socket.remoteAddress
        || 'unknown';
      const userAgent = (ctx.req.headers['user-agent'] as string) || 'unknown';
      const emailDomain = email.split('@')[1] || 'unknown';

      console.log(`[MagicLink:request] START email=${email} domain=${emailDomain} ip=${clientIp}`);

      const dbInstance = await db.getDb();
      if (!dbInstance) {
        console.error(`[MagicLink:request] FAIL db_unavailable email=${email} ip=${clientIp}`);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      }

      // Rate limiting: check how many codes sent in last hour
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const recentCodes = await dbInstance
        .select()
        .from(magicLinkCodes)
        .where(and(eq(magicLinkCodes.email, email), gt(magicLinkCodes.createdAt, oneHourAgo)));

      if (recentCodes.length >= 3) {
        console.warn(`[MagicLink:request] RATE_LIMITED email=${email} recentCount=${recentCodes.length} ip=${clientIp}`);
        const { logEvent } = await import('./eventLogger');
        await logEvent({
          userId: null,
          eventType: 'security.magic_link_rate_limited',
          category: 'security',
          severity: 'warning',
          description: `Magic link rate limit hit for ${email} (${recentCodes.length} requests in last hour)`,
          metadata: { email, emailDomain, recentCount: recentCodes.length, windowMinutes: 60 },
          ipAddress: clientIp,
          userAgent,
        });
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Too many requests. Please try again later.",
        });
      }

      // Check if user exists
      const existingUser = await dbInstance.select().from(users).where(eq(users.email, email)).limit(1);
      const isNewUser = existingUser.length === 0;

      console.log(`[MagicLink:request] USER_CHECK email=${email} isNewUser=${isNewUser} recentCodes=${recentCodes.length}`);

      // Generate magic code
      const hashStart = Date.now();
      const code = generateMagicCode();
      const codeHash = await hashCode(code);
      const hashMs = Date.now() - hashStart;
      const ttlMs = 15 * 60 * 1000; // 15 minutes
      const expiresAt = new Date(Date.now() + ttlMs);
      const expiresAtStr = expiresAt.toISOString().slice(0, 19).replace('T', ' '); // MySQL format: YYYY-MM-DD HH:MM:SS

      console.log(`[MagicLink:request] CODE_GENERATED email=${email} expiresAt=${expiresAtStr} bcryptMs=${hashMs}`);

      // Store code in database using raw SQL to avoid Drizzle default keyword issue
      await dbInstance.execute(sql`
        INSERT INTO magic_link_codes (email, code, codeHash, expiresAt, used, attempts, reminderSent)
        VALUES (${email}, ${code}, ${codeHash}, ${expiresAtStr}, ${0}, ${0}, ${0})
      `);

      // Send email with code
      const emailStart = Date.now();
      const emailSent = await sendMagicLinkEmail(email, code);
      const emailMs = Date.now() - emailStart;

      if (!emailSent) {
        console.error(`[MagicLink:request] EMAIL_FAILED email=${email} emailMs=${emailMs} ip=${clientIp}`);
        const { logEvent } = await import('./eventLogger');
        await logEvent({
          userId: null,
          eventType: 'security.magic_link_email_failed',
          category: 'security',
          severity: 'error',
          description: `Magic link email delivery failed for ${email}`,
          metadata: { email, emailDomain, isNewUser, emailMs },
          ipAddress: clientIp,
          userAgent,
        });
        // Continue anyway - code is in database
      } else {
        console.log(`[MagicLink:request] EMAIL_SENT email=${email} isNewUser=${isNewUser} emailMs=${emailMs}`);
      }

      // Log the request event
      const { Events, logEvent } = await import('./eventLogger');
      await logEvent({
        userId: isNewUser ? null : (existingUser[0]?.id ?? null),
        eventType: 'security.magic_link_request',
        category: 'security',
        severity: 'info',
        description: `Magic link requested for ${email} (${isNewUser ? 'new user' : 'returning user'})`,
        metadata: {
          email,
          emailDomain,
          isNewUser,
          emailSent,
          recentCodesThisHour: recentCodes.length,
          bcryptHashMs: hashMs,
          emailDeliveryMs: emailMs,
          totalRequestMs: Date.now() - requestStart,
        },
        ipAddress: clientIp,
        userAgent,
      });

      console.log(`[MagicLink:request] COMPLETE email=${email} isNewUser=${isNewUser} emailSent=${emailSent} totalMs=${Date.now() - requestStart}`);

      return {
        success: true,
        message: isNewUser
          ? "We didn't find your account, so we sent a magic link to create one."
          : "We sent a magic link to your email.",
        isNewUser,
        // Only expose code in local development — never in production
        ...(process.env.NODE_ENV === "development" && { devCode: code }),
        // Surface email failure so the frontend can show a helpful message (no code exposed)
        ...(!emailSent && { emailFailed: true }),
      };
    }),

  // Verify magic code and log in/create account
  verifyMagicCode: publicProcedure
    .input(
      z.object({
        email: z.string().email(),
        code: z.string().length(8),
        rememberDevice: z.boolean().optional(),
        deviceFingerprint: z.string().optional(),
        deviceName: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const verifyStart = Date.now();
      const { email, code } = input;
      const clientIp = (ctx.req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim()
        || ctx.req.socket.remoteAddress
        || 'unknown';
      const userAgent = (ctx.req.headers['user-agent'] as string) || 'unknown';
      const emailDomain = email.split('@')[1] || 'unknown';

      console.log(`[MagicLink:verify] START email=${email} ip=${clientIp}`);

      const dbInstance = await db.getDb();
      if (!dbInstance) {
        console.error(`[MagicLink:verify] FAIL db_unavailable email=${email} ip=${clientIp}`);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      }

      // Find most recent unused code for this email
      const codes = await dbInstance
        .select()
        .from(magicLinkCodes)
        .where(and(eq(magicLinkCodes.email, email), eq(magicLinkCodes.used, 0)))
        .orderBy(desc(magicLinkCodes.createdAt))
        .limit(1);

      if (codes.length === 0) {
        console.warn(`[MagicLink:verify] NO_CODE_FOUND email=${email} ip=${clientIp}`);
        const { logEvent } = await import('./eventLogger');
        await logEvent({
          userId: null,
          eventType: 'security.magic_link_verify_failed',
          category: 'security',
          severity: 'warning',
          description: `Magic link verification failed for ${email}: no unused code found`,
          metadata: { email, emailDomain, failReason: 'no_code_found' },
          ipAddress: clientIp,
          userAgent,
        });
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "No valid code found. Please request a new one.",
        });
      }

      const magicCode = codes[0];
      const codeAgeMs = Date.now() - new Date(
        magicCode.createdAt.includes('T') || magicCode.createdAt.endsWith('Z')
          ? magicCode.createdAt
          : magicCode.createdAt.replace(' ', 'T') + 'Z'
      ).getTime();

      // Check if expired.
      // MySQL TIMESTAMP columns are stored and returned as UTC strings in 'YYYY-MM-DD HH:MM:SS' format
      // with no timezone indicator. Appending 'Z' forces JavaScript to parse them as UTC instead of
      // local time, which would cause codes to appear expired immediately on servers behind UTC.
      const expiresAtStr = magicCode.expiresAt.includes('T') || magicCode.expiresAt.endsWith('Z')
        ? magicCode.expiresAt
        : magicCode.expiresAt.replace(' ', 'T') + 'Z';
      const expiresAtMs = new Date(expiresAtStr).getTime();
      const nowMs = Date.now();
      const minutesRemaining = ((expiresAtMs - nowMs) / 1000 / 60);
      const codeAgeMinutes = (codeAgeMs / 1000 / 60);

      console.log(`[MagicLink:verify] EXPIRY_CHECK email=${email} raw=${magicCode.expiresAt} parsed=${expiresAtStr} minutesRemaining=${minutesRemaining.toFixed(2)} codeAgeMinutes=${codeAgeMinutes.toFixed(2)} attempts=${magicCode.attempts}`);
      
      if (expiresAtMs < nowMs) {
        console.warn(`[MagicLink:verify] EXPIRED email=${email} expiredAgoMinutes=${(-minutesRemaining).toFixed(2)} ip=${clientIp}`);
        const { logEvent } = await import('./eventLogger');
        await logEvent({
          userId: null,
          eventType: 'security.magic_link_verify_failed',
          category: 'security',
          severity: 'warning',
          description: `Magic link verification failed for ${email}: code expired ${(-minutesRemaining).toFixed(1)} minutes ago`,
          metadata: {
            email, emailDomain, failReason: 'expired',
            codeAgeMinutes: codeAgeMinutes.toFixed(2),
            expiredAgoMinutes: (-minutesRemaining).toFixed(2),
            rawExpiresAt: magicCode.expiresAt,
            parsedExpiresAt: expiresAtStr,
          },
          ipAddress: clientIp,
          userAgent,
        });
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Code has expired. Please request a new one.",
        });
      }

      // Check attempts
      if (magicCode.attempts >= 5) {
        console.warn(`[MagicLink:verify] MAX_ATTEMPTS email=${email} attempts=${magicCode.attempts} ip=${clientIp}`);
        const { logEvent } = await import('./eventLogger');
        await logEvent({
          userId: null,
          eventType: 'security.magic_link_verify_failed',
          category: 'security',
          severity: 'warning',
          description: `Magic link verification failed for ${email}: max attempts (${magicCode.attempts}) exceeded`,
          metadata: { email, emailDomain, failReason: 'max_attempts', attempts: magicCode.attempts },
          ipAddress: clientIp,
          userAgent,
        });
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Too many failed attempts. Please request a new code.",
        });
      }

      // Check if account is locked
      const { isAccountLocked, recordLoginAttempt } = await import("./loginAttempts");
      const lockStatus = await isAccountLocked(email);
      if (lockStatus.locked) {
        console.warn(`[MagicLink:verify] ACCOUNT_LOCKED email=${email} remainingMinutes=${lockStatus.remainingTime} ip=${clientIp}`);
        const { logEvent } = await import('./eventLogger');
        await logEvent({
          userId: null,
          eventType: 'security.magic_link_verify_failed',
          category: 'security',
          severity: 'warning',
          description: `Magic link verification blocked for ${email}: account locked for ${lockStatus.remainingTime} more minutes`,
          metadata: { email, emailDomain, failReason: 'account_locked', remainingMinutes: lockStatus.remainingTime },
          ipAddress: clientIp,
          userAgent,
        });
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: `Too many failed attempts. Account locked for ${lockStatus.remainingTime} more minutes.`,
        });
      }

      // Verify code (bcrypt compare — measure timing for performance monitoring)
      const bcryptStart = Date.now();
      const isValid = await verifyCode(code.toUpperCase(), magicCode.codeHash);
      const bcryptMs = Date.now() - bcryptStart;

      console.log(`[MagicLink:verify] BCRYPT_COMPARE email=${email} isValid=${isValid} bcryptMs=${bcryptMs}`);

      if (!isValid) {
        // Record failed attempt
        await recordLoginAttempt(
          email,
          ctx.req.ip || ctx.req.socket.remoteAddress || "unknown",
          false,
          "invalid_code"
        );

        // Increment attempts
        await dbInstance
          .update(magicLinkCodes)
          .set({ attempts: magicCode.attempts + 1 })
          .where(eq(magicLinkCodes.id, magicCode.id));

        console.warn(`[MagicLink:verify] INVALID_CODE email=${email} attempts=${magicCode.attempts + 1} bcryptMs=${bcryptMs} ip=${clientIp}`);
        const { logEvent } = await import('./eventLogger');
        await logEvent({
          userId: null,
          eventType: 'security.magic_link_verify_failed',
          category: 'security',
          severity: 'warning',
          description: `Magic link verification failed for ${email}: invalid code (attempt ${magicCode.attempts + 1}/5)`,
          metadata: {
            email, emailDomain, failReason: 'invalid_code',
            attempt: magicCode.attempts + 1,
            bcryptMs,
            minutesRemaining: minutesRemaining.toFixed(2),
          },
          ipAddress: clientIp,
          userAgent,
        });

        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Invalid code. Please try again.",
        });
      }

      // Record successful attempt
      await recordLoginAttempt(
        email,
        ctx.req.ip || ctx.req.socket.remoteAddress || "unknown",
        true
      );

      // Mark code as used
      await dbInstance.update(magicLinkCodes).set({ used: 1 }).where(eq(magicLinkCodes.id, magicCode.id));

      // Check if user exists
      let user = await dbInstance.select().from(users).where(eq(users.email, email)).limit(1);
      const isNewUser = user.length === 0;

      if (isNewUser) {
        // Create new user with trial tier
        const openId = crypto.randomBytes(32).toString("hex");
        const [newUser] = await dbInstance.insert(users).values({
          openId,
          email,
          name: email.split("@")[0], // Use email prefix as default name
          role: "trial", // role is enum: trial, pro, mega, admin
          loginMethod: "magic_link",
          emailVerified: 1, // Auto-verify email since they proved access via magic link
        });

        user = await dbInstance.select().from(users).where(eq(users.id, newUser.insertId)).limit(1);
        console.log(`[MagicLink:verify] NEW_USER_CREATED email=${email} userId=${user[0]?.id}`);
        // Email is already verified via magic link - no need to send separate verification email
      } else {
        console.log(`[MagicLink:verify] RETURNING_USER email=${email} userId=${user[0]?.id} role=${user[0]?.role}`);
      }

      // Create trusted device if requested
      let deviceToken: string | undefined;
      if (input.rememberDevice && input.deviceFingerprint) {
        const { createTrustedDevice } = await import("./trustedDevices");
        const result = await createTrustedDevice(
          user[0].id,
          input.deviceFingerprint,
          input.deviceName
        );
        deviceToken = result.deviceToken;
        console.log(`[MagicLink:verify] TRUSTED_DEVICE_CREATED userId=${user[0].id} deviceName=${input.deviceName || 'unnamed'}`);
        
        // Set device token cookie (30 days)
        ctx.res.cookie("device_token", deviceToken, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
        });
      }

      // Log success events
      const { Events, logEvent } = await import('./eventLogger');
      await logEvent({
        userId: user[0].id,
        eventType: 'security.magic_link_verified',
        category: 'security',
        severity: 'info',
        description: `Magic link verified for ${email} (${isNewUser ? 'new user created' : 'returning user'})`,
        metadata: {
          email,
          emailDomain,
          userId: user[0].id,
          userRole: user[0].role,
          isNewUser,
          rememberDevice: !!input.rememberDevice,
          trustedDeviceCreated: !!deviceToken,
          bcryptMs,
          codeAgeMinutes: codeAgeMinutes.toFixed(2),
          minutesRemainingAtVerify: minutesRemaining.toFixed(2),
          totalVerifyMs: Date.now() - verifyStart,
        },
        ipAddress: clientIp,
        userAgent,
      });
      await Events.userLogin(user[0].id, 'magic_link', clientIp);

      console.log(`[MagicLink:verify] SUCCESS email=${email} userId=${user[0].id} isNewUser=${isNewUser} totalMs=${Date.now() - verifyStart}`);

      // Create session token
      const sessionToken = await sdk.createSessionToken(user[0].openId, {
        name: user[0].name || user[0].email || "",
        expiresInMs: ONE_YEAR_MS,
      });

      // Set session cookie
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });

      return {
        success: true,
        user: user[0],
        message: "Successfully logged in!",
        sessionToken, // Return token for debugging if needed
        deviceToken, // Return device token if created
        isNewUser,
        onboardingCompleted: !isNewUser && !!(user[0] as any).onboardingCompleted,
      };
    }),

  // Set password for user after magic link login
  setPassword: protectedProcedure
    .input(z.object({
      password: z.string().min(8, "Password must be at least 8 characters"),
    }))
    .mutation(async ({ ctx, input }) => {
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      // Hash password with bcrypt
      const hashedPassword = await bcrypt.hash(input.password, 12);

      // Update user's password
      await dbInstance
        .update(users)
        .set({ 
          password: hashedPassword,
          loginMethod: 'password',
        })
        .where(eq(users.id, ctx.user.id));

      // Send verification email if not already verified
      const [user] = await dbInstance.select().from(users).where(eq(users.id, ctx.user.id)).limit(1);
      if (user && !user.emailVerified && user.email) {
        try {
          const verificationToken = crypto.randomBytes(32).toString("hex");
          const tokenHash = await bcrypt.hash(verificationToken, 12);
          const expiresAt = new Date();
          expiresAt.setHours(expiresAt.getHours() + 24);

          await dbInstance.insert(emailVerificationTokens).values({
            email: user.email,
            tokenHash,
            expiresAt: expiresAt.toISOString().slice(0, 19).replace('T', ' '),
            used: 0,
          });

          const verifyUrl = `${process.env.VITE_FRONTEND_URL || 'http://localhost:3000'}/verify-email?token=${verificationToken}&email=${encodeURIComponent(user.email)}`;
          await sendEmailVerificationEmail(user.email, verifyUrl);
        } catch (error) {
          console.error('Failed to send verification email:', error);
          // Don't block password setting if email fails
        }
      }

      return { success: true, message: "Password set successfully" };
    }),

  // Login with email and password
  loginWithPassword: publicProcedure
    .input(z.object({
      email: z.string().email(),
      password: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      // Find user by email
      const userResult = await dbInstance
        .select()
        .from(users)
        .where(eq(users.email, input.email))
        .limit(1);

      if (userResult.length === 0) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid email or password" });
      }

      const user = userResult[0];

      if (!user.password) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid email or password" });
      }

      // Verify password
      const isValid = await bcrypt.compare(input.password, user.password);
      if (!isValid) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid email or password" });
      }

      // Update last signed in
      await dbInstance
        .update(users)
        .set({ lastSignedIn: new Date().toISOString() })
        .where(eq(users.id, user.id));

      // Create session token
      const sessionToken = await sdk.createSessionToken(user.openId, {
        name: user.name || user.email || "",
        expiresInMs: ONE_YEAR_MS,
      });

      // Set session cookie
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });

      return {
        success: true,
        user: {
          id: user.id,
          openId: user.openId,
          name: user.name,
          email: user.email,
          role: user.role,
        },
        sessionToken,
      };
    }),

  // Check if email has password set
  checkEmailHasPassword: publicProcedure
    .input(
      z.object({
        email: z.string().email(),
      })
    )
    .query(async ({ input, ctx }) => {
      const { email } = input;
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      const user = await dbInstance.select().from(users).where(eq(users.email, email)).limit(1);

      if (user.length === 0) {
        return { hasPassword: false, exists: false };
      }

      return { hasPassword: !!user[0].password, exists: true };
    }),
});
