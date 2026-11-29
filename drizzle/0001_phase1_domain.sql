CREATE TABLE `garmin_activities` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`garmin_activity_id` text NOT NULL,
	`name` text,
	`activity_type` text,
	`started_at` text,
	`distance_meters` real,
	`duration_seconds` integer,
	`raw_json` text NOT NULL,
	`imported_at` text DEFAULT (datetime('now')) NOT NULL,
	`workout_id` integer,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `garmin_activities_garmin_id_uidx` ON `garmin_activities` (`garmin_activity_id`);--> statement-breakpoint
CREATE INDEX `garmin_activities_started_at_idx` ON `garmin_activities` (`started_at`);--> statement-breakpoint
CREATE TABLE `goals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`start_date` text,
	`end_date` text,
	`priority` integer DEFAULT 0 NOT NULL,
	`fields_json` text DEFAULT '{}' NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `goals_status_idx` ON `goals` (`status`);--> statement-breakpoint
CREATE INDEX `goals_end_date_idx` ON `goals` (`end_date`);--> statement-breakpoint
CREATE TABLE `plan_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`plan_id` integer NOT NULL,
	`scheduled_date` text NOT NULL,
	`title` text NOT NULL,
	`activity_type` text DEFAULT 'other' NOT NULL,
	`detail_json` text DEFAULT '{}' NOT NULL,
	`notes` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `plan_sessions_plan_id_idx` ON `plan_sessions` (`plan_id`);--> statement-breakpoint
CREATE INDEX `plan_sessions_scheduled_date_idx` ON `plan_sessions` (`scheduled_date`);--> statement-breakpoint
CREATE TABLE `plans` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`goal_id` integer NOT NULL,
	`name` text NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `plans_goal_id_idx` ON `plans` (`goal_id`);--> statement-breakpoint
CREATE TABLE `run_workouts` (
	`workout_id` integer PRIMARY KEY NOT NULL,
	`distance_miles` real,
	`duration_seconds` integer,
	`stoppages_json` text DEFAULT '[]' NOT NULL,
	`run_type` text,
	`warmup_notes` text,
	`cooldown_notes` text,
	`stretching` text,
	`shoe_id` integer,
	`insole_notes` text,
	`company` text,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`shoe_id`) REFERENCES `shoes`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `run_workouts_shoe_id_idx` ON `run_workouts` (`shoe_id`);--> statement-breakpoint
CREATE TABLE `shoes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`brand` text,
	`model` text,
	`insole_notes` text,
	`initial_mileage_miles` real DEFAULT 0 NOT NULL,
	`retired` integer DEFAULT false NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `strength_exercises` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workout_id` integer NOT NULL,
	`name` text NOT NULL,
	`setup_notes` text,
	`section` text DEFAULT 'main' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `strength_exercises_workout_id_idx` ON `strength_exercises` (`workout_id`);--> statement-breakpoint
CREATE TABLE `strength_sets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`exercise_id` integer NOT NULL,
	`set_number` integer NOT NULL,
	`reps` integer NOT NULL,
	`weight` real,
	`weight_unit` text DEFAULT 'lb' NOT NULL,
	`notes` text,
	FOREIGN KEY (`exercise_id`) REFERENCES `strength_exercises`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `strength_sets_exercise_id_idx` ON `strength_sets` (`exercise_id`);--> statement-breakpoint
CREATE TABLE `workouts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`type` text NOT NULL,
	`started_at` text NOT NULL,
	`location` text,
	`notes` text,
	`plan_session_id` integer,
	`garmin_activity_id` text,
	`source` text DEFAULT 'manual' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`plan_session_id`) REFERENCES `plan_sessions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `workouts_type_idx` ON `workouts` (`type`);--> statement-breakpoint
CREATE INDEX `workouts_started_at_idx` ON `workouts` (`started_at`);--> statement-breakpoint
CREATE INDEX `workouts_plan_session_id_idx` ON `workouts` (`plan_session_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `workouts_garmin_activity_id_uidx` ON `workouts` (`garmin_activity_id`);