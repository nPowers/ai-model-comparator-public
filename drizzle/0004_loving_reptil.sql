CREATE TABLE `userAiApiKeys` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`provider` varchar(50) NOT NULL,
	`encryptedKey` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `userAiApiKeys_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `userAiApiKeys_userId_idx` ON `userAiApiKeys` (`userId`);--> statement-breakpoint
CREATE INDEX `userAiApiKeys_provider_idx` ON `userAiApiKeys` (`provider`);