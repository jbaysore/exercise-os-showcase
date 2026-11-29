PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_goals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`start_date` text,
	`end_date` text,
	`priority` text DEFAULT 'medium' NOT NULL,
	`fields_json` text DEFAULT '{}' NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_goals`("id", "name", "kind", "status", "start_date", "end_date", "priority", "fields_json", "notes", "created_at", "updated_at") SELECT "id", "name", "kind", "status", "start_date", "end_date", CASE WHEN "priority" > 0 THEN 'high' WHEN "priority" < 0 THEN 'low' ELSE 'medium' END, "fields_json", "notes", "created_at", "updated_at" FROM `goals`;--> statement-breakpoint
DROP TABLE `goals`;--> statement-breakpoint
ALTER TABLE `__new_goals` RENAME TO `goals`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `goals_status_idx` ON `goals` (`status`);--> statement-breakpoint
CREATE INDEX `goals_end_date_idx` ON `goals` (`end_date`);