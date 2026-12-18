ALTER TABLE personal_memory ADD COLUMN reviewed_at timestamptz;
UPDATE personal_memory SET reviewed_at=checked_at WHERE stage>0;
CREATE TABLE expression_memory (
 user_id text NOT NULL, expression_id text NOT NULL,
 memorized boolean NOT NULL DEFAULT false, checked_at timestamptz,
 next_review_at timestamptz, reviewed_at timestamptz,
 stage integer NOT NULL DEFAULT 0 CHECK(stage BETWEEN 0 AND 3),
 PRIMARY KEY(user_id,expression_id)
);
