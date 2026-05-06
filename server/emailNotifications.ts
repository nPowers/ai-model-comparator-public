/**
 * Email Notification System
 * Sends notifications for query completion, budget alerts, and feature announcements
 */

import { notifyOwner } from './_core/notification';

export interface EmailNotification {
  userId: number;
  type: 'query_complete' | 'budget_alert' | 'feature_announcement';
  subject: string;
  body: string;
  metadata?: Record<string, any>;
}

/**
 * Send query completion notification
 */
export async function sendQueryCompleteNotification(
  userId: number,
  queryId: number,
  prompt: string,
  modelCount: number,
  executionTime: number
): Promise<boolean> {
  const subject = `Query #${queryId} Complete - ${modelCount} Models Compared`;
  
  const body = `
Your AI model comparison query has completed successfully!

**Query ID:** ${queryId}
**Prompt:** ${prompt.substring(0, 100)}${prompt.length > 100 ? '...' : ''}
**Models Compared:** ${modelCount}
**Execution Time:** ${(executionTime / 1000).toFixed(2)}s

View full results: ${process.env.VITE_APP_URL || 'http://localhost:3000'}/history?query=${queryId}

---
AI Model Comparator
  `.trim();

  try {
    // For now, send to owner as notification
    // In production, integrate with email service (SendGrid, AWS SES, etc.)
    await notifyOwner({
      title: subject,
      content: body,
    });
    
    // Store notification in database
    await storeNotification(userId, 'query_complete', subject, body, {
      queryId,
      modelCount,
      executionTime,
    });
    
    return true;
  } catch (error) {
    console.error('[Email] Failed to send query complete notification:', error);
    return false;
  }
}

/**
 * Send budget alert notification
 */
export async function sendBudgetAlertNotification(
  userId: number,
  percentUsed: number,
  spent: number,
  budget: number,
  remaining: number
): Promise<boolean> {
  const alertLevel = percentUsed >= 90 ? 'Critical' : percentUsed >= 75 ? 'Warning' : 'Notice';
  const subject = `${alertLevel}: Budget Alert - ${percentUsed.toFixed(0)}% Used`;
  
  const body = `
Your AI Model Comparator budget is running low.

**Alert Level:** ${alertLevel}
**Budget Used:** ${percentUsed.toFixed(1)}%
**Amount Spent:** $${spent.toFixed(4)}
**Total Budget:** $${budget.toFixed(2)}
**Remaining:** $${remaining.toFixed(4)}

${percentUsed >= 90 ? '⚠️ You are approaching your budget limit. Consider upgrading your plan or adding your own API keys to continue using the service.' : ''}

View cost dashboard: ${process.env.VITE_APP_URL || 'http://localhost:3000'}/cost

---
AI Model Comparator
  `.trim();

  try {
    await notifyOwner({
      title: subject,
      content: body,
    });
    
    await storeNotification(userId, 'budget_alert', subject, body, {
      percentUsed,
      spent,
      budget,
      remaining,
    });
    
    return true;
  } catch (error) {
    console.error('[Email] Failed to send budget alert notification:', error);
    return false;
  }
}

/**
 * Send feature announcement notification
 */
export async function sendFeatureAnnouncementNotification(
  userId: number,
  featureName: string,
  featureDescription: string,
  featureUrl?: string
): Promise<boolean> {
  const subject = `New Feature: ${featureName}`;
  
  const body = `
We've just released a new feature in AI Model Comparator!

**${featureName}**

${featureDescription}

${featureUrl ? `Learn more: ${featureUrl}` : ''}

Check it out: ${process.env.VITE_APP_URL || 'http://localhost:3000'}

---
AI Model Comparator
  `.trim();

  try {
    await notifyOwner({
      title: subject,
      content: body,
    });
    
    await storeNotification(userId, 'feature_announcement', subject, body, {
      featureName,
      featureDescription,
      featureUrl,
    });
    
    return true;
  } catch (error) {
    console.error('[Email] Failed to send feature announcement:', error);
    return false;
  }
}

/**
 * Store notification in database for user's notification history
 */
async function storeNotification(
  userId: number,
  type: EmailNotification['type'],
  subject: string,
  body: string,
  metadata?: Record<string, any>
): Promise<void> {
  const { getDb } = await import('./db');
  const db = await getDb();
  
  if (!db) {
    console.warn('[Email] Database not available, skipping notification storage');
    return;
  }

  try {
    const connection = (db as any).connection || db;
    await connection.execute(
      `INSERT INTO notifications (userId, type, subject, body, metadata, isRead, createdAt)
       VALUES (?, ?, ?, ?, ?, false, NOW())`,
      [userId, type, subject, body, JSON.stringify(metadata || {})]
    );
  } catch (error) {
    console.error('[Email] Failed to store notification in database:', error);
  }
}

/**
 * Get user's notification preferences
 */
export async function getUserNotificationPreferences(userId: number): Promise<{
  queryComplete: boolean;
  budgetAlerts: boolean;
  featureAnnouncements: boolean;
  emailEnabled: boolean;
}> {
  const { getDb } = await import('./db');
  const db = await getDb();
  
  if (!db) {
    // Default preferences if database not available
    return {
      queryComplete: true,
      budgetAlerts: true,
      featureAnnouncements: true,
      emailEnabled: true,
    };
  }

  try {
    const connection = (db as any).connection || db;
    const [rows] = await connection.execute(
      `SELECT * FROM notification_preferences WHERE userId = ? LIMIT 1`,
      [userId]
    ) as any;
    
    if (rows && rows.length > 0) {
      const prefs = rows[0];
      return {
        queryComplete: Boolean(prefs.queryComplete),
        budgetAlerts: Boolean(prefs.budgetAlerts),
        featureAnnouncements: Boolean(prefs.featureAnnouncements),
        emailEnabled: Boolean(prefs.emailEnabled),
      };
    }
    
    // Return defaults if no preferences found
    return {
      queryComplete: true,
      budgetAlerts: true,
      featureAnnouncements: true,
      emailEnabled: true,
    };
  } catch (error) {
    console.error('[Email] Failed to get notification preferences:', error);
    return {
      queryComplete: true,
      budgetAlerts: true,
      featureAnnouncements: true,
      emailEnabled: true,
    };
  }
}

/**
 * Update user's notification preferences
 */
export async function updateNotificationPreferences(
  userId: number,
  preferences: Partial<{
    queryComplete: boolean;
    budgetAlerts: boolean;
    featureAnnouncements: boolean;
    emailEnabled: boolean;
  }>
): Promise<boolean> {
  const { getDb } = await import('./db');
  const db = await getDb();
  
  if (!db) {
    return false;
  }

  try {
    const fields = Object.keys(preferences).map(key => `${key} = ?`).join(', ');
    const values = [...Object.values(preferences), userId];
    
    const connection = (db as any).connection || db;
    await connection.execute(
      `INSERT INTO notification_preferences (userId, queryComplete, budgetAlerts, featureAnnouncements, emailEnabled, updatedAt)
       VALUES (?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE ${fields}, updatedAt = NOW()`,
      values
    );
    
    return true;
  } catch (error) {
    console.error('[Email] Failed to update notification preferences:', error);
    return false;
  }
}

/**
 * Get user's unread notifications
 */
export async function getUnreadNotifications(userId: number, limit: number = 50): Promise<any[]> {
  const { getDb } = await import('./db');
  const db = await getDb();
  
  if (!db) {
    return [];
  }

  try {
    const connection = (db as any).connection || db;
    const [rows] = await connection.execute(
      `SELECT * FROM notifications 
       WHERE userId = ? AND isRead = false 
       ORDER BY createdAt DESC 
       LIMIT ?`,
      [userId, limit]
    ) as any;
    
    return rows || [];
  } catch (error) {
    console.error('[Email] Failed to get unread notifications:', error);
    return [];
  }
}

/**
 * Mark notification as read
 */
export async function markNotificationAsRead(notificationId: number): Promise<boolean> {
  const { getDb } = await import('./db');
  const db = await getDb();
  
  if (!db) {
    return false;
  }

  try {
    const connection = (db as any).connection || db;
    await connection.execute(
      `UPDATE notifications SET isRead = true, readAt = NOW() WHERE id = ?`,
      [notificationId]
    );
    return true;
  } catch (error) {
    console.error('[Email] Failed to mark notification as read:', error);
    return false;
  }
}
