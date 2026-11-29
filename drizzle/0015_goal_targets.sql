CREATE TABLE `goal_targets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`goal_id` integer NOT NULL,
	`tier` integer DEFAULT 0 NOT NULL,
	`description` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `goal_targets_goal_id_idx` ON `goal_targets` (`goal_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `goal_targets_goal_tier_uidx` ON `goal_targets` (`goal_id`,`tier`);