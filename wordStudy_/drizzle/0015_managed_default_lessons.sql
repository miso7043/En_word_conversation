ALTER TABLE lessons DROP CONSTRAINT lessons_default_owner;
--> statement-breakpoint
CREATE FUNCTION wordstudy_lesson_title_key(text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT lower(btrim(regexp_replace(normalize($1,NFKC),'[[:space:]]+',' ','g')))
$$;
--> statement-breakpoint
CREATE UNIQUE INDEX lessons_default_title ON lessons(wordstudy_lesson_title_key(title)) WHERE is_default;
--> statement-breakpoint
CREATE TABLE lesson_redirects (
  old_id text PRIMARY KEY,
  lesson_id text NOT NULL REFERENCES lessons(id) ON DELETE CASCADE
);
