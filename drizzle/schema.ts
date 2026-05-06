import { mysqlTable, mysqlSchema, AnyMySqlColumn, index, int, varchar, timestamp, text, json, foreignKey, mysqlEnum, tinyint, float, bigint } from "drizzle-orm/mysql-core"
import { sql } from "drizzle-orm"

export const aiModels = mysqlTable("aiModels", {
	id: int().autoincrement().notNull(),
	name: varchar({ length: 100 }).notNull(),
	provider: varchar({ length: 50 }).notNull(),
	modelId: varchar({ length: 100 }).notNull(),
	isActive: tinyint().default(1).notNull(),
	costPer1KTokens: int().default(0),
	maxTokens: int().default(4096),
	consecutiveErrors: int().default(0).notNull(),
	// Skills support flags
	supportsSkills: tinyint().default(1).notNull(), // 1 = supports system prompt / skills
	skillFormat: varchar({ length: 50 }).default('system_prompt'), // system_prompt | custom_instructions | none
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("aiModels_name_unique").on(table.name),
]);

export const analyses = mysqlTable("analyses", {
	id: int().autoincrement().notNull(),
	queryId: int().notNull(),
	summary: text(),
	agreements: json(),
	disagreements: json(),
	rankings: json(),
	estimateResult: json(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("analyses_queryId_unique").on(table.queryId),
]);

export const apiKeys = mysqlTable("apiKeys", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	keyHash: varchar({ length: 128 }).notNull(),
	keySalt: varchar({ length: 64 }).notNull(),
	keyPrefix: varchar({ length: 16 }).notNull(),
	name: varchar({ length: 255 }).notNull(),
	lastUsedAt: timestamp({ mode: 'string' }),
	isActive: tinyint().default(1).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("apiKeys_keyHash_unique").on(table.keyHash),
	index("userId_idx").on(table.userId),
]);

export const comparisonProfiles = mysqlTable("comparison_profiles", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	name: varchar({ length: 255 }).notNull(),
	description: text(),
	modelIds: text().notNull(),
	systemPrompt: text(),
	settings: text(),
	isPublic: tinyint().default(0).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
});

export const errorLogs = mysqlTable("errorLogs", {
	id: int().autoincrement().notNull(),
	level: varchar({ length: 20 }).default('error').notNull(),
	userId: int(),
	queryId: int(),
	errorType: varchar({ length: 100 }).notNull(),
	errorMessage: text().notNull(),
	stackTrace: text(),
	endpoint: varchar({ length: 255 }),
	method: varchar({ length: 10 }),
	statusCode: int(),
	userAgent: text(),
	ipAddress: varchar({ length: 45 }),
	context: json(),
	resolved: tinyint().default(0).notNull(),
	resolvedAt: timestamp({ mode: 'string' }),
	resolvedBy: int(),
	notes: text(),
	aiExplanation: text(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("createdAt_idx").on(table.createdAt),
	index("resolved_idx").on(table.resolved),
	index("level_idx").on(table.level),
]);

export const modelPresets = mysqlTable("model_presets", {
	id: int().autoincrement().notNull(),
	name: varchar({ length: 255 }).notNull(),
	description: text(),
	category: varchar({ length: 100 }).notNull(),
	modelIds: text().notNull(),
	systemPrompt: text(),
	isPublic: int().default(1).notNull(),
	userId: int().references(() => users.id, { onDelete: "cascade" } ),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
});

export const notificationPreferences = mysqlTable("notification_preferences", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	queryComplete: tinyint().default(1).notNull(),
	budgetAlerts: tinyint().default(1).notNull(),
	featureAnnouncements: tinyint().default(1).notNull(),
	emailEnabled: tinyint().default(1).notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("notification_preferences_userId_unique").on(table.userId),
]);

export const notifications = mysqlTable("notifications", {
	id: int().autoincrement().primaryKey(),
	userId: int().notNull(),
	type: mysqlEnum(['query_complete','budget_alert','feature_announcement','info','success','warning','error','feature','billing','system']).notNull().default('info'),
	title: varchar({ length: 255 }).notNull(),
	message: text().notNull(),
	subject: varchar({ length: 255 }),   // kept for backward compat
	body: text(),                         // kept for backward compat
	actionUrl: varchar({ length: 512 }), // optional deep-link
	metadata: text(),
	isRead: tinyint().default(0).notNull(),
	readAt: timestamp({ mode: 'string' }),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
}, (table) => [
	index("notifications_userId_idx").on(table.userId),
	index("notifications_isRead_idx").on(table.isRead),
	index("notifications_createdAt_idx").on(table.createdAt),
]);

export const queries = mysqlTable("queries", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	prompt: text().notNull(),
	slashCommand: varchar({ length: 50 }),
	selectedModels: json().notNull(),
	status: mysqlEnum(['pending','processing','completed','failed']).default('pending').notNull(),
	totalDurationMs: int(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	completedAt: timestamp({ mode: 'string' }),
	publicId: varchar({ length: 36 }).notNull(),
	optimizationEnabled: tinyint().default(0),
	originalPrompt: text(),
	tokensSaved: int().default(0),
	skillId: int(), // set when query is a skill-test run
	skillTitle: varchar({ length: 255 }), // display label for the skill
	promptHash: varchar({ length: 64 }), // SHA-256 hash of {prompt, modelIds sorted} for cache lookup
},
(table) => [
	index("userId_idx").on(table.userId),
	index("createdAt_idx").on(table.createdAt),
]);

export const rateLimits = mysqlTable("rateLimits", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	limitType: varchar({ length: 50 }).notNull(),
	count: int().default(0).notNull(),
	resetAt: timestamp({ mode: 'string' }).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("user_limit_unique").on(table.userId, table.limitType),
]);

export const responses = mysqlTable("responses", {
	id: int().autoincrement().notNull(),
	queryId: int().notNull(),
	modelId: int().notNull(),
	response: text(),
	status: mysqlEnum(['pending','completed','failed']).default('pending').notNull(),
	durationMs: int(),
	tokenCount: int(),
	qualityScore: int(),
	errorMessage: text(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	completedAt: timestamp({ mode: 'string' }),
	promptTokens: int(),
	completionTokens: int(),
		estimatedCost: int(),
	// Smart Shaping: stores the per-model shaped prompt and profile label
	shaped_prompt: text(),
	shaping_profile: varchar({ length: 100 }),
},
(table) => [
	index("queryId_idx").on(table.queryId),
]);
export const sharedQueries = mysqlTable("shared_queries", {
	id: int().autoincrement().notNull(),
	queryId: int().notNull(),
	shareToken: varchar({ length: 64 }).notNull(),
	createdBy: int().notNull(),
	expiresAt: timestamp({ mode: 'string' }),
	viewCount: int().default(0).notNull(),
	isPublic: tinyint().default(1).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("shared_queries_shareToken_unique").on(table.shareToken),
]);

export const systemStats = mysqlTable("systemStats", {
	id: int().autoincrement().notNull(),
	date: timestamp({ mode: 'string' }).notNull(),
	totalQueries: int().default(0).notNull(),
	totalUsers: int().default(0).notNull(),
	activeUsers: int().default(0).notNull(),
	avgResponseTime: int().default(0).notNull(),
	errorCount: int().default(0).notNull(),
	apiCalls: int().default(0).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("systemStats_date_unique").on(table.date),
]);

export const systemConfig = mysqlTable("system_config", {
	id: int().autoincrement().notNull(),
	key: varchar({ length: 255 }).notNull(),
	value: text().notNull(),
	description: text(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
	updatedBy: int().references(() => users.id),
},
(table) => [
	index("system_config_key_unique").on(table.key),
]);

export const userAiApiKeys = mysqlTable("userAiApiKeys", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	provider: varchar({ length: 50 }).notNull(),
	encryptedKey: text().notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userAiApiKeys_userId_idx").on(table.userId),
	index("userAiApiKeys_provider_idx").on(table.provider),
]);

export const userModelKeys = mysqlTable("userModelKeys", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	provider: varchar({ length: 50 }).notNull(),
	encryptedKey: text().notNull(),
	keyName: varchar({ length: 255 }),
	isActive: tinyint().default(1).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("user_provider_unique").on(table.userId, table.provider),
]);

export const userPasswords = mysqlTable("user_passwords", {
	id: int().autoincrement().notNull(),
	userId: int().notNull().references(() => users.id, { onDelete: "cascade" } ),
	passwordHash: varchar({ length: 255 }).notNull(),
	salt: varchar({ length: 64 }).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
});

export const userSystemPrompts = mysqlTable("user_system_prompts", {
	id: int().autoincrement().notNull(),
	userId: int().notNull().references(() => users.id, { onDelete: "cascade" } ),
	name: varchar({ length: 255 }).notNull(),
	prompt: text().notNull(),
	isDefault: int().default(0).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
});

export const users = mysqlTable("users", {
	id: int().autoincrement().notNull(),
	openId: varchar({ length: 64 }).notNull(),
	name: text(),
	email: varchar({ length: 320 }),
	password: varchar({ length: 255 }), // bcrypt hashed password (nullable, optional)
	emailVerified: tinyint().default(0).notNull(), // 0 = not verified, 1 = verified
	emailVerifiedAt: timestamp({ mode: 'string' }), // timestamp when email was verified
	lastVerificationReminderSent: timestamp({ mode: 'string' }), // timestamp when last reminder was sent
	loginMethod: varchar({ length: 64 }),
	role: mysqlEnum(['trial','pro','mega','admin']).default('trial').notNull(),
	// Visitor tracking fields
	fingerprint: varchar({ length: 64 }), // browser fingerprint for identity resolution
	trackingConsent: varchar({ length: 20 }).default('not_set'), // opted_in, opted_out, not_set
	firstVisitDate: timestamp({ mode: 'string' }), // migrated from anonymous session
	phone: varchar({ length: 20 }), // optional phone number
	// Rate limiting fields
	queryCount: int().default(0).notNull(), // number of queries used in current period
	lastQueryReset: timestamp({ mode: 'string' }), // when query count was last reset
	// Onboarding & personalization
	onboardingCompleted: tinyint().default(0).notNull(), // 0 = not done, 1 = completed
	persona: varchar({ length: 64 }), // e.g. 'developer', 'legal', 'teacher'
	referralSource: varchar({ length: 255 }), // landing page slug or 'direct'
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
	lastSignedIn: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("users_openId_unique").on(table.openId),
]);

export const workspaceMembers = mysqlTable("workspace_members", {
	id: int().autoincrement().notNull(),
	workspaceId: int().notNull(),
	userId: int().notNull(),
	role: mysqlEnum(['owner','admin','member','viewer']).notNull(),
	joinedAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
});

export const workspaces = mysqlTable("workspaces", {
	id: int().autoincrement().notNull(),
	name: varchar({ length: 255 }).notNull(),
	description: text(),
	ownerId: int().notNull(),
	settings: text(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
});

export const responseRatings = mysqlTable("responseRatings", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	responseId: int().notNull(),
	rating: int().notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_responseId_idx").on(table.userId, table.responseId),
]);

export const promptComparisons = mysqlTable("promptComparisons", {
	id: int().autoincrement().notNull(),
	publicId: varchar({ length: 36 }).notNull().unique(),
	userId: int().notNull(),
	queryId: int().notNull(),
	originalPublicId: varchar({ length: 36 }),
	rewrittenPublicId: varchar({ length: 36 }),
	originalPrompt: text().notNull(),
	rewrittenPrompt: text().notNull(),
	rewriteType: varchar({ length: 50 }),
	originalTokens: int(),
	rewrittenTokens: int(),
	originalCost: int(),
	rewrittenCost: int(),
	originalDuration: int(),
	rewrittenDuration: int(),
	originalAvgResponseTime: int(),
	rewrittenAvgResponseTime: int(),
	costSaved: int(),
	insightsGenerated: tinyint().default(0).notNull(),
	qualityImprovement: text(),
	performanceAnalysis: text(),
	recommendations: text(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("queryId_idx").on(table.queryId),
	index("userId_idx").on(table.userId),
	index("publicId_idx").on(table.publicId),
]);

export type InsertPromptComparison = typeof promptComparisons.$inferInsert;

export const userInvitations = mysqlTable("user_invitations", {
	id: int().autoincrement().notNull(),
	inviterId: int().notNull().references(() => users.id, { onDelete: "cascade" }),
	email: varchar({ length: 320 }).notNull(),
	token: varchar({ length: 64 }).notNull().unique(),
	status: varchar({ length: 20 }).default('pending').notNull(), // pending, accepted, expired
	expiresAt: timestamp({ mode: 'string' }).notNull(),
	acceptedAt: timestamp({ mode: 'string' }),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("email_idx").on(table.email),
	index("token_idx").on(table.token),
	index("status_idx").on(table.status),
]);

export type InsertUserInvitation = typeof userInvitations.$inferInsert;

export const magicLinkCodes = mysqlTable("magic_link_codes", {
	id: int().autoincrement().primaryKey(),
	email: varchar({ length: 255 }).notNull(),
	codeHash: varchar({ length: 255 }).notNull(),
	expiresAt: timestamp({ mode: 'string' }).notNull(),
	used: tinyint().default(0).notNull(),
	attempts: int().default(0).notNull(),
	reminderSent: tinyint().default(0).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("email_idx").on(table.email),
	index("code_hash_idx").on(table.codeHash),
	index("expires_idx").on(table.expiresAt),
]);

export type InsertMagicLinkCode = typeof magicLinkCodes.$inferInsert;


export const passwordResetTokens = mysqlTable("password_reset_tokens", {
	id: int().autoincrement().notNull(),
	email: varchar({ length: 320 }).notNull(),
	tokenHash: varchar({ length: 128 }).notNull(), // bcrypt hashed token
	expiresAt: timestamp({ mode: 'string' }).notNull(),
	used: tinyint().default(0).notNull(), // 0 = unused, 1 = used
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("email_idx").on(table.email),
	index("tokenHash_idx").on(table.tokenHash),
]);

export const emailVerificationTokens = mysqlTable("email_verification_tokens", {
	id: int().autoincrement().notNull(),
	email: varchar({ length: 320 }).notNull(),
	tokenHash: varchar({ length: 128 }).notNull(), // bcrypt hashed token
	expiresAt: timestamp({ mode: 'string' }).notNull(),
	used: tinyint().default(0).notNull(), // 0 = unused, 1 = used
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("email_idx").on(table.email),
	index("tokenHash_idx").on(table.tokenHash),
]);

// Prompt Library Tables
export const userPrompts = mysqlTable("user_prompts", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	promptText: text().notNull(),
	isFavorite: tinyint().default(0).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("user_prompts_userId_idx").on(table.userId),
	index("user_prompts_isFavorite_idx").on(table.isFavorite),
]);

export const promptResults = mysqlTable("prompt_results", {
	id: int().autoincrement().notNull(),
	userPromptId: int().notNull(),
	modelName: varchar({ length: 100 }).notNull(),
	responseText: text().notNull(),
	qualityScore: int(),
	responseTime: int(), // milliseconds
	tokensUsed: int(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("prompt_results_userPromptId_idx").on(table.userPromptId),
]);

export const promptTags = mysqlTable("prompt_tags", {
	id: int().autoincrement().notNull(),
	name: varchar({ length: 50 }).notNull(),
	isActive: tinyint().default(1).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("prompt_tags_name_unique").on(table.name),
]);

export const marketplacePrompts = mysqlTable("marketplace_prompts", {
	id: int().autoincrement().notNull(),
	originalPromptId: int().notNull(), // reference to user_prompts
	userId: int().notNull(), // author user ID
	authorName: varchar({ length: 100 }).notNull(), // "Firstname L." format
	promptText: text().notNull(),
	categoryTags: json(), // array of tag IDs
	likeCount: int().default(0).notNull(),
	viewCount: int().default(0).notNull(),
	publishedAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	status: mysqlEnum(['active', 'under_review', 'removed']).default('active').notNull(),
},
(table) => [
	index("marketplace_prompts_userId_idx").on(table.userId),
	index("marketplace_prompts_likeCount_idx").on(table.likeCount),
	index("marketplace_prompts_viewCount_idx").on(table.viewCount),
]);

export const marketplaceResults = mysqlTable("marketplace_results", {
	id: int().autoincrement().notNull(),
	marketplacePromptId: int().notNull(),
	modelName: varchar({ length: 100 }).notNull(),
	responseText: text().notNull(),
	qualityScore: int(),
	responseTime: int(), // milliseconds
	tokensUsed: int(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("marketplace_results_marketplacePromptId_idx").on(table.marketplacePromptId),
]);

export const promptBookmarks = mysqlTable("prompt_bookmarks", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	marketplacePromptId: int().notNull(),
	bookmarkedAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("prompt_bookmarks_userId_idx").on(table.userId),
	index("prompt_bookmarks_marketplacePromptId_idx").on(table.marketplacePromptId),
]);

export const promptLikes = mysqlTable("prompt_likes", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	marketplacePromptId: int().notNull(),
	likedAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("prompt_likes_userId_marketplacePromptId_unique").on(table.userId, table.marketplacePromptId),
]);

// User Feedback Table
export const userFeedback = mysqlTable("user_feedback", {
	id: int().autoincrement().notNull(),
	userId: int(), // nullable - allow anonymous feedback
	email: varchar({ length: 255 }), // optional email for follow-up
	feedbackType: varchar({ length: 50 }).default('suggestion').notNull(), // suggestion, bug, feature, other
	message: text().notNull(),
	page: varchar({ length: 255 }), // which page the feedback was submitted from
	userAgent: text(),
	status: varchar({ length: 50 }).default('new').notNull(), // new, reviewed, resolved, closed
	adminNotes: text(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("user_feedback_userId_idx").on(table.userId),
	index("user_feedback_status_idx").on(table.status),
	index("user_feedback_createdAt_idx").on(table.createdAt),
]);


// Visitor Tracking Tables
export const visitorSessions = mysqlTable("visitor_sessions", {
	id: int().autoincrement().notNull(),
	fingerprint: varchar({ length: 64 }).notNull(), // browser fingerprint
	userId: int(), // null for anonymous, set when user signs up
	firstSeen: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	lastSeen: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	pageViews: int().default(0).notNull(),
	userAgent: text(),
	ipAddress: varchar({ length: 45 }),
	country: varchar({ length: 2 }),
	city: varchar({ length: 100 }),
	device: varchar({ length: 50 }), // desktop, mobile, tablet
	browser: varchar({ length: 50 }),
	os: varchar({ length: 50 }),
	referrer: varchar({ length: 500 }),
	utmSource: varchar({ length: 100 }),
	utmMedium: varchar({ length: 100 }),
	utmCampaign: varchar({ length: 100 }),
	trackingConsent: varchar({ length: 20 }).default('not_set'), // opted_in, opted_out, not_set
	expiresAt: timestamp({ mode: 'string' }).notNull(), // 90 days from lastSeen
},
(table) => [
	index("visitor_sessions_fingerprint_idx").on(table.fingerprint),
	index("visitor_sessions_userId_idx").on(table.userId),
	index("visitor_sessions_expiresAt_idx").on(table.expiresAt),
]);

export const pageViews = mysqlTable("page_views", {
	id: int().autoincrement().notNull(),
	sessionId: int().notNull(),
	userId: int(), // null for anonymous, set when session is linked
	pageUrl: varchar({ length: 500 }).notNull(),
	pageTitle: varchar({ length: 255 }),
	timeOnPage: int(), // seconds
	scrollDepth: int(), // percentage (0-100)
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("page_views_sessionId_idx").on(table.sessionId),
	index("page_views_userId_idx").on(table.userId),
	index("page_views_createdAt_idx").on(table.createdAt),
]);

export const visitorEvents = mysqlTable("visitor_events", {
	id: int().autoincrement().notNull(),
	sessionId: int().notNull(),
	userId: int(), // null for anonymous, set when session is linked
	eventType: varchar({ length: 50 }).notNull(), // click, form_submit, video_play, etc.
	eventTarget: varchar({ length: 255 }), // button ID, link text, etc.
	eventData: json(), // additional event metadata
	pageUrl: varchar({ length: 500 }),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("visitor_events_sessionId_idx").on(table.sessionId),
	index("visitor_events_userId_idx").on(table.userId),
	index("visitor_events_eventType_idx").on(table.eventType),
	index("visitor_events_createdAt_idx").on(table.createdAt),
]);

export type InsertVisitorSession = typeof visitorSessions.$inferInsert;
export type InsertPageView = typeof pageViews.$inferInsert;
export type InsertVisitorEvent = typeof visitorEvents.$inferInsert;

export const trustedDevices = mysqlTable("trusted_devices", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	deviceToken: varchar({ length: 64 }).notNull(), // secure random token
	deviceFingerprint: varchar({ length: 128 }).notNull(), // browser fingerprint
	deviceName: varchar({ length: 255 }), // user-friendly name (e.g., "Chrome on MacOS")
	lastUsedAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	expiresAt: timestamp({ mode: 'string' }).notNull(), // 30 days from creation
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("trusted_devices_userId_idx").on(table.userId),
	index("trusted_devices_deviceToken_idx").on(table.deviceToken),
	index("trusted_devices_expiresAt_idx").on(table.expiresAt),
]);

export const loginAttempts = mysqlTable("login_attempts", {
	id: int().autoincrement().notNull(),
	email: varchar({ length: 255 }).notNull(),
	ipAddress: varchar({ length: 45 }).notNull(), // supports IPv6
	success: tinyint().default(0).notNull(), // 0 = failed, 1 = success
	failureReason: varchar({ length: 100 }), // invalid_code, expired_code, etc.
	attemptedAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("login_attempts_email_idx").on(table.email),
	index("login_attempts_ipAddress_idx").on(table.ipAddress),
	index("login_attempts_attemptedAt_idx").on(table.attemptedAt),
]);

export type InsertTrustedDevice = typeof trustedDevices.$inferInsert;
export type InsertLoginAttempt = typeof loginAttempts.$inferInsert;

// ─── Stripe / Billing ────────────────────────────────────────────────────────

export const subscriptions = mysqlTable("subscriptions", {
  id: int().autoincrement().notNull(),
  userId: int().notNull(),
  stripeCustomerId: varchar({ length: 64 }).notNull(),
  stripeSubscriptionId: varchar({ length: 64 }),
  stripePriceId: varchar({ length: 64 }),
  stripeProductId: varchar({ length: 64 }),
  plan: mysqlEnum(['trial', 'pro', 'mega']).default('trial').notNull(),
  status: varchar({ length: 32 }).default('inactive').notNull(), // active, canceled, past_due, trialing, inactive
  currentPeriodStart: timestamp({ mode: 'string' }),
  currentPeriodEnd: timestamp({ mode: 'string' }),
  cancelAtPeriodEnd: tinyint().default(0).notNull(),
  canceledAt: timestamp({ mode: 'string' }),
  // Card metadata — last4 and brand only, never full card data
  cardLast4: varchar({ length: 4 }),
  cardBrand: varchar({ length: 20 }), // visa, mastercard, amex, etc.
  createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
  updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
}, (table) => [
  index("subscriptions_userId_idx").on(table.userId),
  index("subscriptions_stripeCustomerId_idx").on(table.stripeCustomerId),
  index("subscriptions_stripeSubscriptionId_idx").on(table.stripeSubscriptionId),
]);

export const paymentHistory = mysqlTable("payment_history", {
  id: int().autoincrement().notNull(),
  userId: int().notNull(),
  stripePaymentIntentId: varchar({ length: 64 }),
  stripeInvoiceId: varchar({ length: 64 }),
  stripeCustomerId: varchar({ length: 64 }),
  amountCents: int().notNull(), // amount in cents (e.g., 999 = $9.99)
  currency: varchar({ length: 3 }).default('usd').notNull(),
  status: varchar({ length: 32 }).notNull(), // succeeded, failed, refunded, pending
  plan: varchar({ length: 20 }), // which plan this payment was for
  // Card metadata — last4 and brand only
  cardLast4: varchar({ length: 4 }),
  cardBrand: varchar({ length: 20 }),
  description: varchar({ length: 255 }),
  paidAt: timestamp({ mode: 'string' }),
  createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
}, (table) => [
  index("payment_history_userId_idx").on(table.userId),
  index("payment_history_stripePaymentIntentId_idx").on(table.stripePaymentIntentId),
]);

export type InsertSubscription = typeof subscriptions.$inferInsert;
export type InsertPaymentHistory = typeof paymentHistory.$inferInsert;

// ─── Event / Audit Log ───────────────────────────────────────────────────────
export const eventLogs = mysqlTable("event_logs", {
  id: int().autoincrement().notNull(),
  userId: int(), // null for anonymous/system events
  eventType: varchar({ length: 64 }).notNull(), // e.g. "user.login", "plan.upgrade", "admin.model_created"
  category: varchar({ length: 32 }).notNull().default('system'), // user | admin | payment | security | system
  description: varchar({ length: 512 }).notNull(),
  metadata: text(), // JSON string for extra context
  ipAddress: varchar({ length: 64 }),
  userAgent: varchar({ length: 512 }),
  severity: varchar({ length: 16 }).notNull().default('info'), // info | warning | error | critical
  createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
}, (table) => [
  index("event_logs_userId_idx").on(table.userId),
  index("event_logs_eventType_idx").on(table.eventType),
  index("event_logs_category_idx").on(table.category),
  index("event_logs_createdAt_idx").on(table.createdAt),
]);
export type InsertEventLog = typeof eventLogs.$inferInsert;

export type InsertNotification = typeof notifications.$inferInsert;
export type SelectNotification = typeof notifications.$inferSelect;

// ─── Changelog ────────────────────────────────────────────────────────────────
export const changelog = mysqlTable("changelog", {
  id: int().autoincrement().primaryKey(),
  version: varchar({ length: 20 }).notNull(),
  title: varchar({ length: 255 }).notNull(),
  body: text().notNull(),
  category: varchar({ length: 50 }).notNull().default("improvement"),
  isPublished: tinyint().notNull().default(0),
  publishedAt: timestamp({ mode: "string" }),
  createdAt: timestamp({ mode: "string" }).notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp({ mode: "string" }).notNull().default(sql`CURRENT_TIMESTAMP`),
});

export type InsertChangelog = typeof changelog.$inferInsert;
export type SelectChangelog = typeof changelog.$inferSelect;

// ─── Extension Alpha Signups ─────────────────────────────────────────────────
export const extensionSignups = mysqlTable("extension_signups", {
  id: int().autoincrement().primaryKey(),
  email: varchar({ length: 255 }).notNull(),
  name: varchar({ length: 255 }),
  notes: text(),
  browser: varchar({ length: 50 }),
  referredByUserId: int(), // user ID of the person who shared the signup link
  referralCode: varchar({ length: 16 }), // the referral code used
  createdAt: timestamp({ mode: "string" }).notNull().default(sql`CURRENT_TIMESTAMP`),
});
export type InsertExtensionSignup = typeof extensionSignups.$inferInsert;
export type SelectExtensionSignup = typeof extensionSignups.$inferSelect;

// ─── Shared type aliases for server code ──────────────────────────────────────
export type User = typeof users.$inferSelect;
export type UserPassword = typeof userPasswords.$inferSelect;
export type UserSystemPrompt = typeof userSystemPrompts.$inferSelect;
export type ModelPreset = typeof modelPresets.$inferSelect;
export type SystemConfig = typeof systemConfig.$inferSelect;
export type UserAiApiKey = typeof userAiApiKeys.$inferSelect;
export type InsertErrorLog = typeof errorLogs.$inferInsert;

// ─── Skills Feature Tables ────────────────────────────────────────────────────

/** Personal skill library — one row per skill per user */
export const userSkills = mysqlTable("user_skills", {
  id: int().autoincrement().primaryKey(),
  userId: int().notNull(),
  title: varchar({ length: 200 }).notNull(),
  skillText: text().notNull(),
  targetModel: varchar({ length: 100 }), // NULL = universal; set = model-specific variant
  isFavorite: tinyint().default(0).notNull(),
  isPublic: tinyint().default(0).notNull(), // true = eligible for marketplace
  categoryTags: json(), // array of promptTags IDs (shared tag pool)
  installInstructions: text(), // author-written notes on top of static platform guides
  parentSkillId: int(), // set when this is an optimized variant of another skill
  createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
  updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
}, (table) => [
  index("user_skills_userId_idx").on(table.userId),
  index("user_skills_isFavorite_idx").on(table.isFavorite),
  index("user_skills_isPublic_idx").on(table.isPublic),
  index("user_skills_parentSkillId_idx").on(table.parentSkillId),
]);

export type InsertUserSkill = typeof userSkills.$inferInsert;
export type SelectUserSkill = typeof userSkills.$inferSelect;

/** Results from testing a skill against a model */
export const skillTestResults = mysqlTable("skill_test_results", {
  id: int().autoincrement().primaryKey(),
  userSkillId: int().notNull(),
  modelName: varchar({ length: 100 }).notNull(),
  testPrompt: text().notNull(),
  responseText: text().notNull(),
  qualityScore: int(), // 0-100 AI-rated score
  responseTime: int(), // ms
  tokensUsed: int(),
  createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
}, (table) => [
  index("skill_test_results_userSkillId_idx").on(table.userSkillId),
]);

export type InsertSkillTestResult = typeof skillTestResults.$inferInsert;
export type SelectSkillTestResult = typeof skillTestResults.$inferSelect;

/** Community-shared skills in the marketplace */
export const marketplaceSkills = mysqlTable("marketplace_skills", {
  id: int().autoincrement().primaryKey(),
  originalSkillId: int().notNull(), // reference to user_skills
  userId: int().notNull(),
  authorName: varchar({ length: 100 }).notNull(), // "Firstname L." format
  title: varchar({ length: 200 }).notNull(),
  skillText: text().notNull(),
  targetModel: varchar({ length: 100 }), // NULL = universal
  categoryTags: json(),
  installInstructions: text(),
  likeCount: int().default(0).notNull(),
  viewCount: int().default(0).notNull(),
  publishedAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
  status: mysqlEnum(['active', 'under_review', 'removed']).default('active').notNull(),
}, (table) => [
  index("marketplace_skills_userId_idx").on(table.userId),
  index("marketplace_skills_likeCount_idx").on(table.likeCount),
  index("marketplace_skills_viewCount_idx").on(table.viewCount),
  index("marketplace_skills_publishedAt_idx").on(table.publishedAt),
]);

export type InsertMarketplaceSkill = typeof marketplaceSkills.$inferInsert;
export type SelectMarketplaceSkill = typeof marketplaceSkills.$inferSelect;

/** Likes on marketplace skills */
export const skillLikes = mysqlTable("skill_likes", {
  id: int().autoincrement().primaryKey(),
  userId: int().notNull(),
  marketplaceSkillId: int().notNull(),
  likedAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
}, (table) => [
  index("skill_likes_userId_marketplaceSkillId_unique").on(table.userId, table.marketplaceSkillId),
]);

export type InsertSkillLike = typeof skillLikes.$inferInsert;

/** Bookmarks on marketplace skills */
export const skillBookmarks = mysqlTable("skill_bookmarks", {
  id: int().autoincrement().primaryKey(),
  userId: int().notNull(),
  marketplaceSkillId: int().notNull(),
  bookmarkedAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
}, (table) => [
  index("skill_bookmarks_userId_idx").on(table.userId),
  index("skill_bookmarks_marketplaceSkillId_idx").on(table.marketplaceSkillId),
]);

export type InsertSkillBookmark = typeof skillBookmarks.$inferInsert;

/** Content Reports (DMCA / abuse reports for marketplace prompts and skills) */
export const contentReports = mysqlTable("content_reports", {
  id: int().autoincrement().primaryKey(),
  reporterId: int(), // nullable — allow logged-out reports
  contentType: mysqlEnum(['prompt', 'skill']).notNull(),
  contentId: int().notNull(), // marketplacePromptId or marketplaceSkillId
  reason: mysqlEnum(['copyright_dmca', 'stolen_content', 'harmful_malicious', 'spam_duplicate', 'other']).notNull(),
  description: text(), // optional free-text detail
  reporterEmail: varchar({ length: 255 }), // required for DMCA, optional otherwise
  status: mysqlEnum(['pending', 'under_review', 'resolved_removed', 'resolved_kept']).default('pending').notNull(),
  reviewedBy: int(), // admin userId who resolved it
  reviewNotes: text(), // admin notes on resolution
  reviewedAt: timestamp({ mode: 'string' }),
  createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
}, (table) => [
  index("content_reports_contentType_contentId_idx").on(table.contentType, table.contentId),
  index("content_reports_status_idx").on(table.status),
  index("content_reports_reporterId_idx").on(table.reporterId),
]);
export type InsertContentReport = typeof contentReports.$inferInsert;
export type SelectContentReport = typeof contentReports.$inferSelect;

/** Referral Links (per share-event unique codes for viral credit tracking) */
export const referralLinks = mysqlTable("referral_links", {
  id: int().autoincrement().primaryKey(),
  sharerId: int().notNull(),
  code: varchar({ length: 16 }).notNull().unique(),
  sharedResultId: int(), // nullable — links to a query id
  sharedPrompt: text(),
  clickCount: int().notNull().default(0),
  creditsAwarded: float().notNull().default(0),
  createdAt: bigint({ mode: 'number' }).notNull(),
}, (table) => [
  index("referral_links_sharerId_idx").on(table.sharerId),
  index("referral_links_code_idx").on(table.code),
]);
export type InsertReferralLink = typeof referralLinks.$inferInsert;
export type SelectReferralLink = typeof referralLinks.$inferSelect;

/** Referral Clicks (tracks each visitor who clicked a referral link) */
export const referralClicks = mysqlTable("referral_clicks", {
  id: int().autoincrement().primaryKey(),
  referralLinkId: int().notNull(),
  visitorIp: varchar({ length: 64 }),
  visitedAt: bigint({ mode: 'number' }).notNull(),
  convertedUserId: int(), // set when visitor creates an account
}, (table) => [
  index("referral_clicks_linkId_idx").on(table.referralLinkId),
  index("referral_clicks_convertedUser_idx").on(table.convertedUserId),
]);
export type InsertReferralClick = typeof referralClicks.$inferInsert;

/** User Category Weights (behavioral personalization — tracks category interaction frequency) */
export const userCategoryWeights = mysqlTable("user_category_weights", {
  id: int().autoincrement().primaryKey(),
  userId: int().notNull(),
  category: varchar({ length: 128 }).notNull(),
  weight: float().notNull().default(1.0),
  interactionCount: int().notNull().default(1),
  lastInteractedAt: bigint({ mode: 'number' }).notNull(),
}, (table) => [
  index("ucw_userId_idx").on(table.userId),
  index("ucw_userId_category_idx").on(table.userId, table.category),
]);
export type InsertUserCategoryWeight = typeof userCategoryWeights.$inferInsert;

/** User Model Preferences (tracks which models users select as winners) */
export const userModelPreferences = mysqlTable("user_model_preferences", {
  id: int().autoincrement().primaryKey(),
  userId: int().notNull(),
  modelId: varchar({ length: 128 }).notNull(),
  winCount: int().notNull().default(0),
  totalTests: int().notNull().default(0),
  lastSelectedAt: bigint({ mode: 'number' }).notNull(),
}, (table) => [
  index("ump_userId_idx").on(table.userId),
  index("ump_userId_modelId_idx").on(table.userId, table.modelId),
]);
export type InsertUserModelPreference = typeof userModelPreferences.$inferInsert;

/** For You Feedback (explicit user feedback on personalized prompt recommendations) */
export const forYouFeedback = mysqlTable("for_you_feedback", {
  id: int().autoincrement().primaryKey(),
  userId: int().notNull(),
  promptId: int().notNull(),
  signal: mysqlEnum(['like', 'dislike', 'dismiss']).notNull(),
  category: varchar({ length: 128 }),
  createdAt: bigint({ mode: 'number' }).notNull(),
}, (table) => [
  index("fyf_userId_idx").on(table.userId),
  index("fyf_userId_promptId_idx").on(table.userId, table.promptId),
  index("fyf_userId_signal_idx").on(table.userId, table.signal),
]);
export type InsertForYouFeedback = typeof forYouFeedback.$inferInsert;
