CREATE TABLE `garmin_json_inbox` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`original_name` text NOT NULL,
	`content_hash` text NOT NULL,
	`byte_size` integer NOT NULL,
	`classification` text NOT NULL,
	`confidence` real NOT NULL,
	`recommendation` text NOT NULL,
	`summary` text NOT NULL,
	`detected_record_count` integer DEFAULT 0 NOT NULL,
	`targets_json` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`raw_json` text,
	`result_json` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`decided_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `garmin_json_inbox_hash_uidx` ON `garmin_json_inbox` (`content_hash`);--> statement-breakpoint
CREATE INDEX `garmin_json_inbox_status_idx` ON `garmin_json_inbox` (`status`);--> statement-breakpoint
CREATE INDEX `garmin_json_inbox_created_at_idx` ON `garmin_json_inbox` (`created_at`);--> statement-breakpoint
CREATE TABLE `heart_rate_samples` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`captured_at` text NOT NULL,
	`bpm` real NOT NULL,
	`source` text DEFAULT 'garmin' NOT NULL,
	`raw_json` text DEFAULT '{}' NOT NULL,
	`imported_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `heart_rate_samples_source_time_uidx` ON `heart_rate_samples` (`source`,`captured_at`);--> statement-breakpoint
CREATE INDEX `heart_rate_samples_captured_at_idx` ON `heart_rate_samples` (`captured_at`);
