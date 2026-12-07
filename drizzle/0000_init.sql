CREATE TABLE `covers` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`author` text,
	`file` text,
	`text` text,
	`book_id` text,
	`progress` integer,
	`position` integer NOT NULL,
	`added_at` text NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `covers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `displays` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`group_id` text DEFAULT 'standard' NOT NULL,
	`rotation` text DEFAULT 'device' NOT NULL,
	`reported_rotation` integer,
	`width` integer,
	`height` integer,
	`last_seen` text,
	`battery` integer,
	FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON UPDATE no action ON DELETE set default
);
--> statement-breakpoint
CREATE TABLE `group_covers` (
	`group_id` text NOT NULL,
	`cover_id` text NOT NULL,
	PRIMARY KEY(`group_id`, `cover_id`),
	FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`cover_id`) REFERENCES `covers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `groups` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`all_covers` integer DEFAULT true NOT NULL,
	`interval_minutes` integer DEFAULT 60 NOT NULL,
	`paused` integer DEFAULT false NOT NULL,
	`show_caption` integer DEFAULT false NOT NULL,
	`shuffle` integer DEFAULT false NOT NULL,
	`current_id` text,
	`current_since` text,
	FOREIGN KEY (`current_id`) REFERENCES `covers`(`id`) ON UPDATE no action ON DELETE set null
);
