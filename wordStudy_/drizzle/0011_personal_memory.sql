CREATE TABLE personal_memory (
 user_id text NOT NULL, lesson_id text NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
 memorized boolean NOT NULL DEFAULT false, checked_at timestamptz, next_review_at timestamptz,
 stage integer NOT NULL DEFAULT 0 CHECK(stage BETWEEN 0 AND 3), PRIMARY KEY(user_id,lesson_id)
);
