CREATE TABLE `calendar_photo_batches` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`filename` text NOT NULL,
	`media_type` text NOT NULL,
	`byte_size` integer NOT NULL,
	`month` text,
	`month_source` text DEFAULT 'model' NOT NULL,
	`model` text,
	`read_notes` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `calendar_photo_batches_status_idx` ON `calendar_photo_batches` (`status`);--> statement-breakpoint
CREATE TABLE `calendar_photo_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`batch_id` integer NOT NULL,
	`entry_date` text NOT NULL,
	`raw_text` text NOT NULL,
	`activity_text` text NOT NULL,
	`workout_type` text NOT NULL,
	`title` text NOT NULL,
	`note` text,
	`confidence` real DEFAULT 0 NOT NULL,
	`needs_review` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`workout_id` integer,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`batch_id`) REFERENCES `calendar_photo_batches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `calendar_photo_entries_batch_idx` ON `calendar_photo_entries` (`batch_id`);--> statement-breakpoint
CREATE INDEX `calendar_photo_entries_status_idx` ON `calendar_photo_entries` (`status`);