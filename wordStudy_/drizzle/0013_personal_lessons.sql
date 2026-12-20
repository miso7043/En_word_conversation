ALTER TABLE lessons ADD COLUMN owner_user_id text, ADD COLUMN is_default boolean NOT NULL DEFAULT false, ADD COLUMN source_name text;
--> statement-breakpoint
CREATE UNIQUE INDEX lessons_owner_source ON lessons(owner_user_id, source_name) WHERE owner_user_id IS NOT NULL AND source_name IS NOT NULL;
--> statement-breakpoint
CREATE INDEX lessons_visibility ON lessons(owner_user_id, is_default);
--> statement-breakpoint
ALTER TABLE lessons ADD CONSTRAINT lessons_default_owner CHECK (NOT is_default OR owner_user_id IS NULL);
--> statement-breakpoint
ALTER TABLE auth_sessions ADD COLUMN return_to text NOT NULL DEFAULT '/';
--> statement-breakpoint
CREATE TABLE personalization_migrations (id text PRIMARY KEY, owner_user_id text NOT NULL, source_user_id text, created_at timestamptz NOT NULL DEFAULT now());
