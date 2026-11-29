CREATE TABLE `golf_holes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workout_id` integer NOT NULL,
	`hole_number` integer NOT NULL,
	`par` integer,
	`strokes` integer,
	`putts` integer,
	`fairway_hit` integer,
	`green_in_regulation` integer,
	`penalties` integer,
	`notes` text,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `golf_holes_workout_idx` ON `golf_holes` (`workout_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `golf_holes_workout_hole_idx` ON `golf_holes` (`workout_id`,`hole_number`);--> statement-breakpoint
CREATE TABLE `golf_rounds` (
	`workout_id` integer PRIMARY KEY NOT NULL,
	`course_name` text NOT NULL,
	`tees` text,
	`holes_played` integer DEFAULT 18 NOT NULL,
	`transport` text,
	`duration_seconds` integer,
	`distance_miles` real,
	`course_par` integer,
	`total_score` integer,
	`total_putts` integer,
	`fairways_hit` integer,
	`fairway_attempts` integer,
	`greens_in_regulation` integer,
	`penalties` integer,
	`weather` text,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `golf_rounds_course_idx` ON `golf_rounds` (`course_name`);