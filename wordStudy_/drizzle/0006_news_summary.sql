ALTER TABLE news_articles ADD COLUMN summary jsonb NOT NULL DEFAULT '{}'::jsonb;
--> statement-breakpoint
ALTER TABLE news_articles ADD COLUMN vocabulary jsonb NOT NULL DEFAULT '[]'::jsonb;
