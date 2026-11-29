CREATE TABLE `walk_workouts` (
	`workout_id` integer PRIMARY KEY NOT NULL,
	`distance_miles` real,
	`duration_seconds` integer,
	`steps` integer,
	`terrain` text,
	`shoe_id` integer,
	`company` text,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`shoe_id`) REFERENCES `shoes`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `walk_workouts_shoe_id_idx` ON `walk_workouts` (`shoe_id`);--> statement-breakpoint
CREATE TABLE `equipment` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`category` text DEFAULT 'other' NOT NULL,
	`brand` text,
	`model` text,
	`initial_mileage_miles` real DEFAULT 0 NOT NULL,
	`retired` integer DEFAULT false NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `equipment_category_idx` ON `equipment` (`category`);--> statement-breakpoint
CREATE TABLE `workout_equipment` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workout_id` integer NOT NULL,
	`equipment_id` integer NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workout_equipment_uidx` ON `workout_equipment` (`workout_id`,`equipment_id`);--> statement-breakpoint
CREATE INDEX `workout_equipment_workout_idx` ON `workout_equipment` (`workout_id`);--> statement-breakpoint
CREATE INDEX `workout_equipment_equipment_idx` ON `workout_equipment` (`equipment_id`);--> statement-breakpoint
CREATE TABLE `sleep_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`night_of` text NOT NULL,
	`started_at` text,
	`ended_at` text,
	`duration_seconds` integer,
	`quality` text,
	`source` text DEFAULT 'manual' NOT NULL,
	`notes` text,
	`raw_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sleep_sessions_night_of_idx` ON `sleep_sessions` (`night_of`);--> statement-breakpoint
CREATE INDEX `sleep_sessions_source_idx` ON `sleep_sessions` (`source`);--> statement-breakpoint
CREATE TABLE `step_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entry_date` text NOT NULL,
	`steps` integer NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `step_entries_date_uidx` ON `step_entries` (`entry_date`);--> statement-breakpoint
CREATE TABLE `weigh_ins` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`measured_at` text NOT NULL,
	`weight_lb` real,
	`body_fat_pct` real,
	`source` text DEFAULT 'manual' NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `weigh_ins_measured_at_idx` ON `weigh_ins` (`measured_at`);
