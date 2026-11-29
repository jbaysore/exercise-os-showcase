CREATE TABLE `cycle_workouts` (
	`workout_id` integer PRIMARY KEY NOT NULL,
	`distance_miles` real,
	`duration_seconds` integer,
	`elevation_ft` real,
	`cycle_type` text,
	`avg_power` real,
	`avg_hr` real,
	`bike_notes` text,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `garmin_dailies` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`calendar_date` text NOT NULL,
	`steps` integer,
	`resting_hr` real,
	`max_hr` real,
	`avg_stress` real,
	`body_battery_high` real,
	`body_battery_low` real,
	`sleep_seconds` integer,
	`calories` real,
	`raw_json` text DEFAULT '{}' NOT NULL,
	`imported_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `garmin_dailies_date_uidx` ON `garmin_dailies` (`calendar_date`);--> statement-breakpoint
CREATE INDEX `garmin_dailies_date_idx` ON `garmin_dailies` (`calendar_date`);--> statement-breakpoint
CREATE TABLE `soft_workouts` (
	`workout_id` integer PRIMARY KEY NOT NULL,
	`activity_name` text,
	`duration_seconds` integer,
	`intensity` text,
	`detail_json` text DEFAULT '{}' NOT NULL,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE cascade
);
