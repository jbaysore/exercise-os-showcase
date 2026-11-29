CREATE TABLE `body_metrics` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`measured_at` text NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`label` text NOT NULL,
	`weight_kg` real,
	`body_fat_pct` real,
	`lean_mass_kg` real,
	`bone_density` real,
	`notes` text,
	`fields_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `body_metrics_measured_at_idx` ON `body_metrics` (`measured_at`);--> statement-breakpoint
CREATE INDEX `body_metrics_source_idx` ON `body_metrics` (`source`);--> statement-breakpoint
CREATE TABLE `coach_proposals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`goal_id` integer,
	`plan_id` integer,
	`title` text NOT NULL,
	`summary` text NOT NULL,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`resolved_at` text,
	FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `coach_proposals_status_idx` ON `coach_proposals` (`status`);--> statement-breakpoint
CREATE INDEX `coach_proposals_kind_idx` ON `coach_proposals` (`kind`);