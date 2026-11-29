CREATE TABLE `custom_workout_types` (
	`slug` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `custom_workout_types_name_uidx` ON `custom_workout_types` (`name`);--> statement-breakpoint
CREATE INDEX `custom_workout_types_archived_idx` ON `custom_workout_types` (`archived`);
