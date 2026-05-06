import { z } from "zod";
import { router, protectedProcedure } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "./db";
import { users, queries } from "../drizzle/schema";
import { eq, and, gte, lte, sql, desc } from "drizzle-orm";
import { getUserAnalytics } from "./identityResolution";

// Admin-only procedure
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== 'admin') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Admin access required' });
  }
  return next({ ctx });
});

export const contactsRouter = router({
  // Get all contacts with filters
  getContacts: adminProcedure
    .input(
      z.object({
        role: z.enum(['trial', 'pro', 'mega', 'admin', 'all']).optional(),
        verified: z.enum(['verified', 'unverified', 'all']).optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        limit: z.number().optional().default(100),
        offset: z.number().optional().default(0),
      })
    )
    .query(async ({ input }) => {
      const database = await getDb();
      if (!database) {
        throw new Error("Database connection not available");
      }

      const conditions = [];

      // Role filter
      if (input.role && input.role !== 'all') {
        conditions.push(eq(users.role, input.role));
      }

      // Verified filter
      if (input.verified === 'verified') {
        conditions.push(eq(users.emailVerified, 1));
      } else if (input.verified === 'unverified') {
        conditions.push(eq(users.emailVerified, 0));
      }

      // Date range filter (signup date)
      if (input.startDate) {
        conditions.push(gte(users.createdAt, input.startDate));
      }
      if (input.endDate) {
        conditions.push(lte(users.createdAt, input.endDate));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const contacts = await database
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          phone: users.phone,
          role: users.role,
          emailVerified: users.emailVerified,
          createdAt: users.createdAt,
          lastSignedIn: users.lastSignedIn,
          firstVisitDate: users.firstVisitDate,
        })
        .from(users)
        .where(whereClause)
        .orderBy(desc(users.createdAt))
        .limit(input.limit)
        .offset(input.offset);

      // Get total count
      const countResult = await database
        .select({ count: sql<number>`COUNT(*)` })
        .from(users)
        .where(whereClause);
      
      const total = countResult[0]?.count || 0;

      return {
        contacts,
        total,
        limit: input.limit,
        offset: input.offset,
      };
    }),

  // Get contact details with analytics
  getContactDetails: adminProcedure
    .input(z.object({ userId: z.number() }))
    .query(async ({ input }) => {
      const database = await getDb();
      if (!database) {
        throw new Error("Database connection not available");
      }

      const userResult = await database
        .select()
        .from(users)
        .where(eq(users.id, input.userId))
        .limit(1);

      if (userResult.length === 0) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'User not found' });
      }

      const user = userResult[0];

      // Get query count
      const queryCountResult = await database
        .select({ count: sql<number>`COUNT(*)` })
        .from(queries)
        .where(eq(queries.userId, input.userId));
      
      const queryCount = queryCountResult[0]?.count || 0;

      // Get analytics
      const analytics = await getUserAnalytics(input.userId);

      return {
        user,
        queryCount,
        analytics,
      };
    }),

  // Generate CSV export
  exportContacts: adminProcedure
    .input(
      z.object({
        role: z.enum(['trial', 'pro', 'mega', 'admin', 'all']).optional(),
        verified: z.enum(['verified', 'unverified', 'all']).optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        includeAnalytics: z.boolean().optional().default(false),
      })
    )
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) {
        throw new Error("Database connection not available");
      }

      const conditions = [];

      // Role filter
      if (input.role && input.role !== 'all') {
        conditions.push(eq(users.role, input.role));
      }

      // Verified filter
      if (input.verified === 'verified') {
        conditions.push(eq(users.emailVerified, 1));
      } else if (input.verified === 'unverified') {
        conditions.push(eq(users.emailVerified, 0));
      }

      // Date range filter
      if (input.startDate) {
        conditions.push(gte(users.createdAt, input.startDate));
      }
      if (input.endDate) {
        conditions.push(lte(users.createdAt, input.endDate));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const contacts = await database
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          phone: users.phone,
          role: users.role,
          emailVerified: users.emailVerified,
          createdAt: users.createdAt,
          lastSignedIn: users.lastSignedIn,
          firstVisitDate: users.firstVisitDate,
        })
        .from(users)
        .where(whereClause)
        .orderBy(desc(users.createdAt));

      // Generate CSV
      let csvContent = '';
      
      if (input.includeAnalytics) {
        csvContent = 'Name,Email,Phone,Role,Verified,Signup Date,Last Login,First Visit,Total Page Views,Total Sessions,Queries Used\n';
        
        for (const contact of contacts) {
          // Get query count
          const queryCountResult = await database
            .select({ count: sql<number>`COUNT(*)` })
            .from(queries)
            .where(eq(queries.userId, contact.id));
          const queryCount = queryCountResult[0]?.count || 0;

          // Get analytics
          const analytics = await getUserAnalytics(contact.id);

          const row = [
            escapeCsvField(contact.name || ''),
            escapeCsvField(contact.email || ''),
            escapeCsvField(contact.phone || ''),
            contact.role,
            contact.emailVerified ? 'Yes' : 'No',
            contact.createdAt,
            contact.lastSignedIn,
            contact.firstVisitDate || '',
            analytics.totalPageViews,
            analytics.totalSessions,
            queryCount,
          ].join(',');
          
          csvContent += row + '\n';
        }
      } else {
        csvContent = 'Name,Email,Phone,Role,Verified,Signup Date,Last Login\n';
        
        for (const contact of contacts) {
          const row = [
            escapeCsvField(contact.name || ''),
            escapeCsvField(contact.email || ''),
            escapeCsvField(contact.phone || ''),
            contact.role,
            contact.emailVerified ? 'Yes' : 'No',
            contact.createdAt,
            contact.lastSignedIn,
          ].join(',');
          
          csvContent += row + '\n';
        }
      }

      return {
        csv: csvContent,
        filename: `contacts_export_${new Date().toISOString().split('T')[0]}.csv`,
        count: contacts.length,
      };
    }),

  // Get contact statistics
  getContactStats: adminProcedure.query(async () => {
    const database = await getDb();
    if (!database) {
      throw new Error("Database connection not available");
    }

    // Total contacts
    const totalResult = await database
      .select({ count: sql<number>`COUNT(*)` })
      .from(users);
    const total = totalResult[0]?.count || 0;

    // Verified contacts
    const verifiedResult = await database
      .select({ count: sql<number>`COUNT(*)` })
      .from(users)
      .where(eq(users.emailVerified, 1));
    const verified = verifiedResult[0]?.count || 0;

    // By role
    const roleStats = await database
      .select({
        role: users.role,
        count: sql<number>`COUNT(*)`,
      })
      .from(users)
      .groupBy(users.role);

    // New contacts this month
    const firstDayOfMonth = new Date();
    firstDayOfMonth.setDate(1);
    firstDayOfMonth.setHours(0, 0, 0, 0);
    
    const newThisMonthResult = await database
      .select({ count: sql<number>`COUNT(*)` })
      .from(users)
      .where(gte(users.createdAt, firstDayOfMonth.toISOString()));
    const newThisMonth = newThisMonthResult[0]?.count || 0;

    return {
      total,
      verified,
      unverified: total - verified,
      roleStats,
      newThisMonth,
    };
  }),
});

function escapeCsvField(field: string): string {
  if (field.includes(',') || field.includes('"') || field.includes('\n')) {
    return `"${field.replace(/"/g, '""')}"`;
  }
  return field;
}
