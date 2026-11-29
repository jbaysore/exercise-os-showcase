CREATE TABLE `sync_connections` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`provider` text NOT NULL,
	`status` text DEFAULT 'disconnected' NOT NULL,
	`last_sync_at` text,
	`last_error` text,
	`last_result_json` text DEFAULT '{}' NOT NULL,
	`config_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sync_connections_provider_uidx` ON `sync_connections` (`provider`);--> statement-breakpoint
CREATE INDEX `sync_connections_status_idx` ON `sync_connections` (`status`);
