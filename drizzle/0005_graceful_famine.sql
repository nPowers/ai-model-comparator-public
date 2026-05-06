ALTER TABLE `queries` ADD `publicId` varchar(36) NOT NULL;--> statement-breakpoint
ALTER TABLE `queries` ADD CONSTRAINT `queries_publicId_unique` UNIQUE(`publicId`);