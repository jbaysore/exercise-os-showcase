ALTER TABLE `garmin_activities` ADD `review_status` text DEFAULT 'ok' NOT NULL;--> statement-breakpoint
ALTER TABLE `garmin_activities` ADD `review_reason` text;--> statement-breakpoint
CREATE INDEX `garmin_activities_review_status_idx` ON `garmin_activities` (`review_status`);--> statement-breakpoint
CREATE TABLE `garmin_type_mappings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`garmin_type` text NOT NULL,
	`workout_type` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX `garmin_type_mappings_type_uidx` ON `garmin_type_mappings` (`garmin_type`);--> statement-breakpoint
UPDATE `garmin_activities`
SET `review_status` = 'needs_review',
    `review_reason` = 'unknown_type'
WHERE `workout_id` IS NULL
  AND (`activity_type` IS NOT NULL AND `activity_type` != '');
