ALTER TABLE `plans` ADD `block_end_date` text;
--> statement-breakpoint
UPDATE `plans`
SET `block_end_date` = (SELECT `end_date` FROM `goals` WHERE `goals`.`id` = `plans`.`goal_id`)
WHERE `block_week_count` IS NOT NULL;
