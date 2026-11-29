CREATE TABLE `progress_checks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`goal_id` integer NOT NULL,
	`name` text NOT NULL,
	`unit` text,
	`direction` text DEFAULT 'higher' NOT NULL,
	`target_value` real,
	`notes` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `progress_checks_goal_id_idx` ON `progress_checks` (`goal_id`);--> statement-breakpoint
CREATE TABLE `progress_check_results` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`check_id` integer NOT NULL,
	`measured_on` text NOT NULL,
	`value` real NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`check_id`) REFERENCES `progress_checks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `progress_check_results_check_id_idx` ON `progress_check_results` (`check_id`);--> statement-breakpoint
CREATE INDEX `progress_check_results_measured_on_idx` ON `progress_check_results` (`measured_on`);
