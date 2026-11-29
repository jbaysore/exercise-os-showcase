CREATE TABLE `injuries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`body_part` text NOT NULL,
	`title` text NOT NULL,
	`severity` text DEFAULT 'moderate' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`onset_date` text,
	`resolved_date` text,
	`notes` text,
	`activity_constraints` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `injuries_status_idx` ON `injuries` (`status`);--> statement-breakpoint
CREATE INDEX `injuries_body_part_idx` ON `injuries` (`body_part`);