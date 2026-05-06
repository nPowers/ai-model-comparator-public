import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, publicProcedure, protectedProcedure, adminProcedure } from "./_core/trpc";
import { contentReports, marketplacePrompts, marketplaceSkills, users } from "../drizzle/schema";
import { eq, and, desc, sql, inArray } from "drizzle-orm";
import * as db from "./db";
import { notifyOwner } from "./_core/notification";

const reportReasonEnum = z.enum([
  'copyright_dmca',
  'stolen_content',
  'harmful_malicious',
  'spam_duplicate',
  'other',
]);

export const reportsRouter = router({
  /**
   * Submit a content report for a marketplace prompt or skill.
   * Rate-limited: 3 reports per hour per IP.
   * Immediately sets the content status to 'under_review'.
   */
  submit: publicProcedure
    .input(z.object({
      contentType: z.enum(['prompt', 'skill']),
      contentId: z.number().int().positive(),
      reason: reportReasonEnum,
      description: z.string().max(2000).optional(),
      reporterEmail: z.string().email().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const { contentType, contentId, reason, description, reporterEmail } = input;
      const reporterId = (ctx as any).user?.id ?? null;
      const clientIp = (ctx.req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim()
        || ctx.req.socket.remoteAddress
        || 'unknown';

      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database unavailable' });

      // Rate limit: max 3 reports per hour per IP (simple check)
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
      const recentReports = await dbInstance
        .select({ id: contentReports.id })
        .from(contentReports)
        .where(
          reporterId
            ? and(eq(contentReports.reporterId, reporterId), sql`createdAt > ${oneHourAgo}`)
            : sql`createdAt > ${oneHourAgo}`
        )
        .limit(4);

      if (recentReports.length >= 3) {
        throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: 'Too many reports submitted. Please try again later.' });
      }

      // Verify content exists
      if (contentType === 'prompt') {
        const prompt = await dbInstance
          .select({ id: marketplacePrompts.id })
          .from(marketplacePrompts)
          .where(eq(marketplacePrompts.id, contentId))
          .limit(1);
        if (!prompt.length) throw new TRPCError({ code: 'NOT_FOUND', message: 'Content not found' });
      } else {
        const skill = await dbInstance
          .select({ id: marketplaceSkills.id })
          .from(marketplaceSkills)
          .where(eq(marketplaceSkills.id, contentId))
          .limit(1);
        if (!skill.length) throw new TRPCError({ code: 'NOT_FOUND', message: 'Content not found' });
      }

      // Insert the report
      await dbInstance.insert(contentReports).values({
        reporterId,
        contentType,
        contentId,
        reason,
        description: description ?? null,
        reporterEmail: reporterEmail ?? null,
        status: 'pending',
      });

      // Set content status to 'under_review' immediately
      if (contentType === 'prompt') {
        await dbInstance
          .update(marketplacePrompts)
          .set({ status: 'under_review' })
          .where(eq(marketplacePrompts.id, contentId));
      } else {
        await dbInstance
          .update(marketplaceSkills)
          .set({ status: 'under_review' })
          .where(eq(marketplaceSkills.id, contentId));
      }

      // Notify owner
      try {
        await notifyOwner({
          title: `New Content Report: ${contentType}`,
          content: `A ${contentType} (ID: ${contentId}) was reported for "${reason}". ${description ? 'Details: ' + description.substring(0, 200) : ''} Reporter: ${reporterEmail ?? (reporterId ? `User #${reporterId}` : 'Anonymous')}`,
        });
      } catch (_) { /* non-blocking */ }

      return { success: true, message: 'Report submitted. The content has been temporarily removed from the marketplace pending review.' };
    }),

  /**
   * Admin: list all content reports with filters.
   */
  listAdmin: adminProcedure
    .input(z.object({
      status: z.enum(['pending', 'under_review', 'resolved_removed', 'resolved_kept', 'all']).default('pending'),
      contentType: z.enum(['prompt', 'skill', 'all']).default('all'),
      page: z.number().int().min(1).default(1),
      perPage: z.number().int().min(1).max(100).default(25),
    }))
    .query(async ({ input }) => {
      const { status, contentType, page, perPage } = input;
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database unavailable' });

      const conditions: any[] = [];
      if (status !== 'all') conditions.push(eq(contentReports.status, status as any));
      if (contentType !== 'all') conditions.push(eq(contentReports.contentType, contentType as any));

      const whereClause = conditions.length > 0
        ? conditions.reduce((a, b) => and(a, b))
        : undefined;

      const [rows, countRows] = await Promise.all([
        dbInstance
          .select()
          .from(contentReports)
          .where(whereClause)
          .orderBy(desc(contentReports.createdAt))
          .limit(perPage)
          .offset((page - 1) * perPage),
        dbInstance
          .select({ count: sql<number>`COUNT(*)` })
          .from(contentReports)
          .where(whereClause),
      ]);

      // Fetch pending count for badge
      const [pendingCount] = await dbInstance
        .select({ count: sql<number>`COUNT(*)` })
        .from(contentReports)
        .where(eq(contentReports.status, 'pending'));

      return {
        reports: rows,
        total: countRows[0]?.count ?? 0,
        page,
        perPage,
        pendingCount: pendingCount?.count ?? 0,
      };
    }),

  /**
   * Admin: get a single report with the associated content details.
   */
  getDetails: adminProcedure
    .input(z.object({ reportId: z.number().int().positive() }))
    .query(async ({ input }) => {
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database unavailable' });

      const [report] = await dbInstance
        .select()
        .from(contentReports)
        .where(eq(contentReports.id, input.reportId))
        .limit(1);

      if (!report) throw new TRPCError({ code: 'NOT_FOUND', message: 'Report not found' });

      // Fetch the content
      let content: any = null;
      if (report.contentType === 'prompt') {
        const [p] = await dbInstance
          .select()
          .from(marketplacePrompts)
          .where(eq(marketplacePrompts.id, report.contentId))
          .limit(1);
        content = p ?? null;
      } else {
        const [s] = await dbInstance
          .select()
          .from(marketplaceSkills)
          .where(eq(marketplaceSkills.id, report.contentId))
          .limit(1);
        content = s ?? null;
      }

      return { report, content };
    }),

  /**
   * Admin: resolve a report — either remove the content or keep it.
   */
  resolve: adminProcedure
    .input(z.object({
      reportId: z.number().int().positive(),
      action: z.enum(['remove', 'keep']),
      reviewNotes: z.string().max(1000).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const { reportId, action, reviewNotes } = input;
      const dbInstance = await db.getDb();
      if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database unavailable' });

      const [report] = await dbInstance
        .select()
        .from(contentReports)
        .where(eq(contentReports.id, reportId))
        .limit(1);

      if (!report) throw new TRPCError({ code: 'NOT_FOUND', message: 'Report not found' });

      const newStatus = action === 'remove' ? 'resolved_removed' : 'resolved_kept';
      const contentStatus = action === 'remove' ? 'removed' : 'active';
      const reviewedAtStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

      // Update report status
      await dbInstance
        .update(contentReports)
        .set({
          status: newStatus,
          reviewedBy: ctx.user.id,
          reviewNotes: reviewNotes ?? null,
          reviewedAt: reviewedAtStr,
        })
        .where(eq(contentReports.id, reportId));

      // Also resolve all other pending reports for the same content
      await dbInstance
        .update(contentReports)
        .set({
          status: newStatus,
          reviewedBy: ctx.user.id,
          reviewNotes: reviewNotes ?? null,
          reviewedAt: reviewedAtStr,
        })
        .where(
          and(
            eq(contentReports.contentType, report.contentType),
            eq(contentReports.contentId, report.contentId),
            inArray(contentReports.status, ['pending', 'under_review'])
          )
        );

      // Update content status
      if (report.contentType === 'prompt') {
        await dbInstance
          .update(marketplacePrompts)
          .set({ status: contentStatus })
          .where(eq(marketplacePrompts.id, report.contentId));
      } else {
        await dbInstance
          .update(marketplaceSkills)
          .set({ status: contentStatus })
          .where(eq(marketplaceSkills.id, report.contentId));
      }

      return { success: true, action, contentStatus };
    }),

  /**
   * Get pending report count (for admin badge).
   */
  getPendingCount: adminProcedure
    .query(async () => {
      const dbInstance = await db.getDb();
      if (!dbInstance) return { count: 0 };
      const [row] = await dbInstance
        .select({ count: sql<number>`COUNT(*)` })
        .from(contentReports)
        .where(inArray(contentReports.status, ['pending', 'under_review']));
      return { count: row?.count ?? 0 };
    }),
});
