PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_plan_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`plan_id` integer NOT NULL,
	`scheduled_date` text,
	`week_start` text NOT NULL,
	`title` text NOT NULL,
	`activity_type` text DEFAULT 'other' NOT NULL,
	`detail_json` text DEFAULT '{}' NOT NULL,
	`notes` text,
	`progress_check_id` integer,
	`phase` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`progress_check_id`) REFERENCES `progress_checks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_plan_sessions`("id", "plan_id", "scheduled_date", "week_start", "title", "activity_type", "detail_json", "notes", "progress_check_id", "phase", "sort_order", "created_at", "updated_at") SELECT "id", "plan_id", "scheduled_date", CASE strftime('%w', "scheduled_date") WHEN '0' THEN date("scheduled_date", '-6 days') ELSE date("scheduled_date", '-' || (CAST(strftime('%w', "scheduled_date") AS integer) - 1) || ' days') END, "title", "activity_type", "detail_json", "notes", "progress_check_id", "phase", "sort_order", "created_at", "updated_at" FROM `plan_sessions`;--> statement-breakpoint
DROP TABLE `plan_sessions`;--> statement-breakpoint
ALTER TABLE `__new_plan_sessions` RENAME TO `plan_sessions`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `plan_sessions_plan_id_idx` ON `plan_sessions` (`plan_id`);--> statement-breakpoint
CREATE INDEX `plan_sessions_scheduled_date_idx` ON `plan_sessions` (`scheduled_date`);--> statement-breakpoint
CREATE INDEX `plan_sessions_week_start_idx` ON `plan_sessions` (`week_start`);--> statement-breakpoint
CREATE TABLE `__new_plan_template_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`template_id` integer NOT NULL,
	`day_offset` integer,
	`title` text NOT NULL,
	`activity_type` text DEFAULT 'other' NOT NULL,
	`detail_json` text DEFAULT '{}' NOT NULL,
	`notes` text,
	`phase` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`template_id`) REFERENCES `plan_templates`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_plan_template_sessions`("id", "template_id", "day_offset", "title", "activity_type", "detail_json", "notes", "phase", "sort_order") SELECT "id", "template_id", "day_offset", "title", "activity_type", "detail_json", "notes", "phase", "sort_order" FROM `plan_template_sessions`;--> statement-breakpoint
DROP TABLE `plan_template_sessions`;--> statement-breakpoint
ALTER TABLE `__new_plan_template_sessions` RENAME TO `plan_template_sessions`;--> statement-breakpoint
CREATE INDEX `plan_template_sessions_template_id_idx` ON `plan_template_sessions` (`template_id`);--> statement-breakpoint
ALTER TABLE `plans` ADD `block_week_count` integer;