import { z } from "zod";
import { router, protectedProcedure, publicProcedure } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { userInvitations, users } from "../drizzle/schema";
import { eq, and, gt } from "drizzle-orm";
import crypto from "crypto";
import * as db from "./db";
import { sendInvitationEmail } from "./email";

export const invitationsRouter = router({
  // Send invitation
  sendInvitation: protectedProcedure
    .input(
      z.object({
        email: z.string().email(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      // Check if user already exists
      const existingUser = await dbInstance.select().from(users).where(eq(users.email, input.email)).limit(1);
      if (existingUser.length > 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "User with this email already exists",
        });
      }

      // Check if invitation already exists and is pending
      const existingInvitation = await dbInstance
        .select()
        .from(userInvitations)
        .where(
          and(
            eq(userInvitations.email, input.email),
            eq(userInvitations.status, "pending"),
            gt(userInvitations.expiresAt, new Date().toISOString())
          )
        )
        .limit(1);

      if (existingInvitation.length > 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "An active invitation already exists for this email",
        });
      }

      // Generate secure token
      const token = crypto.randomBytes(32).toString("hex");
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7); // 7 days expiration

      // Create invitation
      await dbInstance.insert(userInvitations).values({
        inviterId: ctx.user.id,
        email: input.email,
        token,
        status: "pending",
        expiresAt: expiresAt.toISOString(),
      });

      // Send invitation email with token
      const baseUrl = process.env.VITE_OAUTH_PORTAL_URL || "http://localhost:3000";
      const invitationLink = `${baseUrl}/accept-invitation?token=${token}`;
      
      const emailSent = await sendInvitationEmail(input.email, invitationLink);
      if (!emailSent) {
        console.error(`[Invitations] Failed to send email to ${input.email}`);
        // Continue anyway - invitation is in database
      }

      return {
        success: true,
        invitationLink,
        message: "Invitation sent successfully",
      };
    }),

  // List invitations sent by current user
  listMyInvitations: protectedProcedure.query(async ({ ctx }) => {
    const dbInstance = await db.getDb();
    if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

    const invitations = await dbInstance
      .select()
      .from(userInvitations)
      .where(eq(userInvitations.inviterId, ctx.user.id))
      .orderBy(userInvitations.createdAt);

    return invitations;
  }),

  // Cancel invitation
  cancelInvitation: protectedProcedure
    .input(
      z.object({
        id: z.number(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      // Verify the invitation belongs to the current user
      const invitation = await dbInstance
        .select()
        .from(userInvitations)
        .where(and(eq(userInvitations.id, input.id), eq(userInvitations.inviterId, ctx.user.id)))
        .limit(1);

      if (invitation.length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Invitation not found",
        });
      }

      // Update status to expired
      await dbInstance
        .update(userInvitations)
        .set({ status: "expired" })
        .where(eq(userInvitations.id, input.id));

      return { success: true };
    }),

  // Verify invitation token (public endpoint)
  verifyToken: publicProcedure
    .input(
      z.object({
        token: z.string(),
      })
    )
    .query(async ({ ctx, input }) => {
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      const invitation = await dbInstance
        .select()
        .from(userInvitations)
        .where(eq(userInvitations.token, input.token))
        .limit(1);

      if (invitation.length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Invalid invitation token",
        });
      }

      const inv = invitation[0];

      // Check if expired
      if (new Date(inv.expiresAt) < new Date()) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Invitation has expired",
        });
      }

      // Check if already accepted
      if (inv.status !== "pending") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Invitation has already been used",
        });
      }

      return {
        valid: true,
        email: inv.email,
      };
    }),

  // Accept invitation (mark as accepted)
  acceptInvitation: publicProcedure
    .input(
      z.object({
        token: z.string(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      const invitation = await dbInstance
        .select()
        .from(userInvitations)
        .where(eq(userInvitations.token, input.token))
        .limit(1);

      if (invitation.length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Invalid invitation token",
        });
      }

      const inv = invitation[0];

      // Check if expired
      if (new Date(inv.expiresAt) < new Date()) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Invitation has expired",
        });
      }

      // Check if already accepted
      if (inv.status !== "pending") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Invitation has already been used",
        });
      }

      // Mark as accepted
      await dbInstance
        .update(userInvitations)
        .set({
          status: "accepted",
          acceptedAt: new Date().toISOString(),
        })
        .where(eq(userInvitations.id, inv.id));

      return {
        success: true,
        email: inv.email,
      };
    }),
});
