CREATE TABLE `swim_workouts` (
	`workout_id` integer PRIMARY KEY NOT NULL,
	`distance_meters` real,
	`duration_seconds` integer,
	`swim_type` text,
	`avg_hr` real,
	`pool_length` text,
	`notes` text,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE cascade
);
