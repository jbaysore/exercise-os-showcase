CREATE TABLE `plan_template_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`template_id` integer NOT NULL,
	`day_offset` integer DEFAULT 0 NOT NULL,
	`title` text NOT NULL,
	`activity_type` text DEFAULT 'other' NOT NULL,
	`detail_json` text DEFAULT '{}' NOT NULL,
	`notes` text,
	`phase` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`template_id`) REFERENCES `plan_templates`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `plan_template_sessions_template_id_idx` ON `plan_template_sessions` (`template_id`);--> statement-breakpoint
CREATE TABLE `plan_templates` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
