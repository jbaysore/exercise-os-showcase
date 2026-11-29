CREATE TABLE `data_export_requests` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`request_id` text NOT NULL,
	`requested_at` text NOT NULL,
	`client_ip` text NOT NULL,
	`request_location` text NOT NULL,
	`forwarded_for` text,
	`real_ip` text,
	`host` text,
	`origin` text,
	`user_agent` text,
	`referer` text,
	`accept_language` text,
	`request_path` text NOT NULL,
	`request_method` text NOT NULL,
	`server_machine_name` text NOT NULL,
	`server_platform` text NOT NULL,
	`server_arch` text NOT NULL,
	`previous_hash` text NOT NULL,
	`record_hash` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `data_export_requests_request_id_uidx` ON `data_export_requests` (`request_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `data_export_requests_record_hash_uidx` ON `data_export_requests` (`record_hash`);--> statement-breakpoint
CREATE INDEX `data_export_requests_requested_at_idx` ON `data_export_requests` (`requested_at`);--> statement-breakpoint
CREATE TRIGGER `data_export_requests_no_update`
BEFORE UPDATE ON `data_export_requests`
BEGIN
	SELECT RAISE(ABORT, 'data export request history is append-only');
END;--> statement-breakpoint
CREATE TRIGGER `data_export_requests_no_delete`
BEFORE DELETE ON `data_export_requests`
BEGIN
	SELECT RAISE(ABORT, 'data export request history is append-only');
END;
