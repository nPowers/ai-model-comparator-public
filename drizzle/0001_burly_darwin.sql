CREATE TABLE `aiModels` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`provider` varchar(50) NOT NULL,
	`modelId` varchar(100) NOT NULL,
	`isActive` boolean NOT NULL DEFAULT true,
	`costPer1kTokens` int DEFAULT 0,
	`maxTokens` int DEFAULT 4096,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `aiModels_id` PRIMARY KEY(`id`),
	CONSTRAINT `aiModels_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
CREATE TABLE `analyses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`queryId` int NOT NULL,
	`summary` text,
	`agreements` json,
	`disagreements` json,
	`rankings` json,
	`estimateResult` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `analyses_id` PRIMARY KEY(`id`),
	CONSTRAINT `analyses_queryId_unique` UNIQUE(`queryId`)
);
--> statement-breakpoint
CREATE TABLE `apiKeys` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`keyHash` varchar(128) NOT NULL,
	`keySalt` varchar(64) NOT NULL,
	`keyPrefix` varchar(16) NOT NULL,
	`name` varchar(255) NOT NULL,
	`lastUsedAt` timestamp,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `apiKeys_id` PRIMARY KEY(`id`),
	CONSTRAINT `apiKeys_keyHash_unique` UNIQUE(`keyHash`)
);
--> statement-breakpoint
CREATE TABLE `errorLogs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int,
	`queryId` int,
	`errorType` varchar(100) NOT NULL,
	`errorMessage` text NOT NULL,
	`stackTrace` text,
	`context` json,
	`resolved` boolean NOT NULL DEFAULT false,
	`aiExplanation` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `errorLogs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `queries` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`prompt` text NOT NULL,
	`slashCommand` varchar(50),
	`selectedModels` json NOT NULL,
	`status` enum('pending','processing','completed','failed') NOT NULL DEFAULT 'pending',
	`totalDurationMs` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`completedAt` timestamp,
	CONSTRAINT `queries_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `rateLimits` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`limitType` varchar(50) NOT NULL,
	`count` int NOT NULL DEFAULT 0,
	`resetAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `rateLimits_id` PRIMARY KEY(`id`),
	CONSTRAINT `user_limit_unique` UNIQUE(`userId`,`limitType`)
);
--> statement-breakpoint
CREATE TABLE `responses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`queryId` int NOT NULL,
	`modelId` int NOT NULL,
	`response` text,
	`status` enum('pending','completed','failed') NOT NULL DEFAULT 'pending',
	`durationMs` int,
	`tokenCount` int,
	`qualityScore` int,
	`errorMessage` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`completedAt` timestamp,
	CONSTRAINT `responses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `systemStats` (
	`id` int AUTO_INCREMENT NOT NULL,
	`date` timestamp NOT NULL,
	`totalQueries` int NOT NULL DEFAULT 0,
	`totalUsers` int NOT NULL DEFAULT 0,
	`activeUsers` int NOT NULL DEFAULT 0,
	`avgResponseTime` int NOT NULL DEFAULT 0,
	`errorCount` int NOT NULL DEFAULT 0,
	`apiCalls` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `systemStats_id` PRIMARY KEY(`id`),
	CONSTRAINT `systemStats_date_unique` UNIQUE(`date`)
);
--> statement-breakpoint
CREATE TABLE `userModelKeys` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`provider` varchar(50) NOT NULL,
	`encryptedKey` text NOT NULL,
	`keyName` varchar(255),
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `userModelKeys_id` PRIMARY KEY(`id`),
	CONSTRAINT `user_provider_unique` UNIQUE(`userId`,`provider`)
);
--> statement-breakpoint
ALTER TABLE `users` MODIFY COLUMN `role` enum('trial','pro','mega','admin') NOT NULL DEFAULT 'trial';--> statement-breakpoint
CREATE INDEX `userId_idx` ON `apiKeys` (`userId`);--> statement-breakpoint
CREATE INDEX `createdAt_idx` ON `errorLogs` (`createdAt`);--> statement-breakpoint
CREATE INDEX `resolved_idx` ON `errorLogs` (`resolved`);--> statement-breakpoint
CREATE INDEX `userId_idx` ON `queries` (`userId`);--> statement-breakpoint
CREATE INDEX `createdAt_idx` ON `queries` (`createdAt`);--> statement-breakpoint
CREATE INDEX `queryId_idx` ON `responses` (`queryId`);