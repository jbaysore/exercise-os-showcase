CREATE TABLE `circuit_exercises` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workout_id` integer NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`name` text NOT NULL,
	`weight` real,
	`weight_unit` text DEFAULT 'lb' NOT NULL,
	`reps_json` text DEFAULT '[]' NOT NULL,
	`notes` text,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `circuit_exercises_workout_id_idx` ON `circuit_exercises` (`workout_id`);--> statement-breakpoint
CREATE TABLE `circuit_workouts` (
	`workout_id` integer PRIMARY KEY NOT NULL,
	`name` text,
	`work_seconds` integer NOT NULL,
	`rest_seconds` integer DEFAULT 0 NOT NULL,
	`rounds` integer NOT NULL,
	`rounds_completed` integer,
	`round_rest_seconds` integer DEFAULT 0 NOT NULL,
	`duration_seconds` integer,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE cascade
);
