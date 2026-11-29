CREATE TABLE `external_activities` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source` text NOT NULL,
	`external_id` text NOT NULL,
	`name` text,
	`activity_type` text,
	`started_at` text,
	`raw_json` text NOT NULL,
	`imported_at` text DEFAULT (datetime('now')) NOT NULL,
	`workout_id` integer,
	`import_status` text DEFAULT 'imported' NOT NULL,
	`notes` text,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `external_activities_source_ext_uidx` ON `external_activities` (`source`,`external_id`);--> statement-breakpoint
CREATE INDEX `external_activities_started_at_idx` ON `external_activities` (`started_at`);--> statement-breakpoint
CREATE INDEX `external_activities_source_idx` ON `external_activities` (`source`);--> statement-breakpoint
CREATE TABLE `nutrition_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source` text DEFAULT 'cronometer' NOT NULL,
	`entry_date` text NOT NULL,
	`external_id` text,
	`calories` real,
	`protein_g` real,
	`carbs_g` real,
	`fat_g` real,
	`fiber_g` real,
	`raw_json` text DEFAULT '{}' NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `nutrition_entries_date_idx` ON `nutrition_entries` (`entry_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `nutrition_entries_source_ext_uidx` ON `nutrition_entries` (`source`,`external_id`);--> statement-breakpoint
CREATE TABLE `qualitative_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`period_start` text,
	`period_end` text,
	`sport` text,
	`seriousness` text,
	`body` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `qualitative_history_period_idx` ON `qualitative_history` (`period_start`);--> statement-breakpoint
CREATE INDEX `qualitative_history_sport_idx` ON `qualitative_history` (`sport`);--> statement-breakpoint
CREATE TABLE `workout_drafts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_text` text NOT NULL,
	`proposed_type` text NOT NULL,
	`proposed_json` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`workout_id` integer,
	`parser_notes` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `workout_drafts_status_idx` ON `workout_drafts` (`status`);