CREATE TABLE `circuit_blocks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workout_id` integer NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`section` text DEFAULT 'main' NOT NULL,
	`name` text,
	`work_seconds` integer NOT NULL,
	`rest_seconds` integer DEFAULT 0 NOT NULL,
	`rounds` integer NOT NULL,
	`rounds_completed` integer,
	`round_rest_seconds` integer DEFAULT 0 NOT NULL,
	`duration_seconds` integer,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `circuit_blocks_workout_id_idx` ON `circuit_blocks` (`workout_id`);--> statement-breakpoint
ALTER TABLE `circuit_exercises` ADD `block_id` integer REFERENCES circuit_blocks(id) ON DELETE cascade;--> statement-breakpoint
CREATE INDEX `circuit_exercises_block_id_idx` ON `circuit_exercises` (`block_id`);--> statement-breakpoint
INSERT INTO `circuit_blocks` (`workout_id`, `sort_order`, `section`, `name`, `work_seconds`, `rest_seconds`, `rounds`, `rounds_completed`, `round_rest_seconds`, `duration_seconds`)
SELECT `workout_id`, 0, 'main', `name`, `work_seconds`, `rest_seconds`, `rounds`, `rounds_completed`, `round_rest_seconds`, `duration_seconds` FROM `circuit_workouts`;--> statement-breakpoint
UPDATE `circuit_exercises` SET `block_id` = (SELECT `id` FROM `circuit_blocks` WHERE `circuit_blocks`.`workout_id` = `circuit_exercises`.`workout_id`);
