ALTER TABLE `queries` ADD `optimizationEnabled` boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE `queries` ADD `originalPrompt` text;--> statement-breakpoint
ALTER TABLE `queries` ADD `tokensSaved` int DEFAULT 0;