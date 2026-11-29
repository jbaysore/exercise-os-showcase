CREATE TABLE `activity_detail_field_preferences` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workout_type` text NOT NULL,
	`field_key` text NOT NULL,
	`prominence` text NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `activity_detail_field_preferences_type_field_uidx` ON `activity_detail_field_preferences` (`workout_type`,`field_key`);