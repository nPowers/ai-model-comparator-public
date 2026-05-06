-- Extend notifications table with new columns and indexes
ALTER TABLE `notifications`
  ADD COLUMN `title` varchar(255) NOT NULL DEFAULT '' AFTER `type`,
  ADD COLUMN `message` text NOT NULL AFTER `title`,
  ADD COLUMN `action_url` varchar(512) AFTER `metadata`,
  MODIFY COLUMN `type` enum('query_complete','budget_alert','feature_announcement','info','success','warning','error','feature','billing','system') NOT NULL DEFAULT 'info',
  MODIFY COLUMN `subject` varchar(255) NULL,
  MODIFY COLUMN `body` text NULL;

-- Backfill title and message from existing subject/body data
UPDATE `notifications` SET `title` = COALESCE(`subject`, ''), `message` = COALESCE(`body`, '') WHERE `title` = '';

-- Add indexes
CREATE INDEX `notifications_userId_idx` ON `notifications` (`userId`);
CREATE INDEX `notifications_isRead_idx` ON `notifications` (`isRead`);
CREATE INDEX `notifications_createdAt_idx` ON `notifications` (`createdAt`);
