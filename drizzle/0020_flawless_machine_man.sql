-- ON DELETE clauses are written out by hand: drizzle omits them from ADD COLUMN,
-- and without them deleting a check with a scheduled retest would fail the
-- foreign key instead of cascading. Removing a scheduled retest must never take
-- the measurement it collected with it, hence SET NULL on the result side.
ALTER TABLE `plan_sessions` ADD `progress_check_id` integer REFERENCES progress_checks(id) ON DELETE cascade;--> statement-breakpoint
ALTER TABLE `progress_check_results` ADD `plan_session_id` integer REFERENCES plan_sessions(id) ON DELETE set null;
