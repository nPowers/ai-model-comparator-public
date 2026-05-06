/**
 * Identity Resolution System
 * Links anonymous visitor sessions to user accounts upon signup/login
 */

import { getDb } from "./db";
import { visitorSessions, pageViews, visitorEvents, users } from "../drizzle/schema";
import { eq, and, isNull } from "drizzle-orm";

export interface IdentityResolutionResult {
  sessionsLinked: number;
  pageViewsLinked: number;
  eventsLinked: number;
  firstVisitDate: string | null;
}

/**
 * Link anonymous sessions to a user account based on fingerprint
 * Called after signup or login
 */
export async function linkAnonymousSessionsToUser(
  userId: number,
  fingerprint: string
): Promise<IdentityResolutionResult> {
  const database = await getDb();
  if (!database) {
    throw new Error("Database connection not available");
  }

  const result: IdentityResolutionResult = {
    sessionsLinked: 0,
    pageViewsLinked: 0,
    eventsLinked: 0,
    firstVisitDate: null,
  };

  try {
    // Find all anonymous sessions with this fingerprint
    const anonymousSessions = await database
      .select()
      .from(visitorSessions)
      .where(
        and(
          eq(visitorSessions.fingerprint, fingerprint),
          isNull(visitorSessions.userId)
        )
      );

    if (anonymousSessions.length === 0) {
      return result;
    }

    // Get the earliest visit date
    const earliestSession = anonymousSessions.reduce((earliest, session) => {
      return new Date(session.firstSeen) < new Date(earliest.firstSeen)
        ? session
        : earliest;
    });
    result.firstVisitDate = earliestSession.firstSeen;

    // Link all sessions to the user
    const sessionIds = anonymousSessions.map(s => s.id);
    
    for (const sessionId of sessionIds) {
      await database
        .update(visitorSessions)
        .set({ userId })
        .where(eq(visitorSessions.id, sessionId));
      result.sessionsLinked++;
    }

    // Link all page views from these sessions
    for (const sessionId of sessionIds) {
      const pageViewsResult = await database
        .update(pageViews)
        .set({ userId })
        .where(
          and(
            eq(pageViews.sessionId, sessionId),
            isNull(pageViews.userId)
          )
        );
      result.pageViewsLinked += (pageViewsResult as any).rowsAffected || 0;
    }

    // Link all events from these sessions
    for (const sessionId of sessionIds) {
      const eventsResult = await database
        .update(visitorEvents)
        .set({ userId })
        .where(
          and(
            eq(visitorEvents.sessionId, sessionId),
            isNull(visitorEvents.userId)
          )
        );
      result.eventsLinked += (eventsResult as any).rowsAffected || 0;
    }

    // Update user record with fingerprint and first visit date
    await database
      .update(users)
      .set({
        fingerprint,
        firstVisitDate: result.firstVisitDate,
      })
      .where(eq(users.id, userId));

    return result;
  } catch (error) {
    console.error("Error linking anonymous sessions to user:", error);
    throw error;
  }
}

/**
 * Get user analytics including anonymous session data
 */
export async function getUserAnalytics(userId: number) {
  const database = await getDb();
  if (!database) {
    throw new Error("Database connection not available");
  }

  // Get all sessions for this user
  const sessions = await database
    .select()
    .from(visitorSessions)
    .where(eq(visitorSessions.userId, userId));

  // Get all page views for this user
  const allPageViews = await database
    .select()
    .from(pageViews)
    .where(eq(pageViews.userId, userId));

  // Get all events for this user
  const events = await database
    .select()
    .from(visitorEvents)
    .where(eq(visitorEvents.userId, userId));

  // Calculate analytics
  const totalPageViews = allPageViews.length;
  const totalSessions = sessions.length;
  const firstVisit = sessions.length > 0
    ? sessions.reduce((earliest, s) => 
        new Date(s.firstSeen) < new Date(earliest.firstSeen) ? s : earliest
      ).firstSeen
    : null;
  const lastVisit = sessions.length > 0
    ? sessions.reduce((latest, s) => 
        new Date(s.lastSeen) > new Date(latest.lastSeen) ? s : latest
      ).lastSeen
    : null;

  // Calculate average time on page
  const pagesWithTime = allPageViews.filter(pv => pv.timeOnPage && pv.timeOnPage > 0);
  const avgTimeOnPage = pagesWithTime.length > 0
    ? Math.round(
        pagesWithTime.reduce((sum, pv) => sum + (pv.timeOnPage || 0), 0) / pagesWithTime.length
      )
    : 0;

  // Get most visited pages
  const pageVisitCounts: { [key: string]: number } = {};
  allPageViews.forEach(pv => {
    pageVisitCounts[pv.pageUrl] = (pageVisitCounts[pv.pageUrl] || 0) + 1;
  });
  const mostVisitedPages = Object.entries(pageVisitCounts)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 10)
    .map(([url, count]) => ({ url, count }));

  // Get event type counts
  const eventTypeCounts: { [key: string]: number } = {};
  events.forEach(e => {
    eventTypeCounts[e.eventType] = (eventTypeCounts[e.eventType] || 0) + 1;
  });

  return {
    totalPageViews,
    totalSessions,
    firstVisit,
    lastVisit,
    avgTimeOnPage,
    mostVisitedPages,
    eventTypeCounts,
    totalEvents: events.length,
  };
}

/**
 * Clean up expired sessions (older than 90 days)
 */
export async function cleanupExpiredSessions(): Promise<number> {
  const database = await getDb();
  if (!database) {
    throw new Error("Database connection not available");
  }

  const now = new Date();
  
  // Delete expired sessions
  const result = await database
    .delete(visitorSessions)
    .where(
      and(
        eq(visitorSessions.expiresAt, now.toISOString()),
        isNull(visitorSessions.userId) // Only delete anonymous sessions
      )
    );

  return (result as any).rowsAffected || 0;
}
