-- 기존 공통 횟수/이벤트는 이관 원본으로 보존한다. 과거 날짜 복제는 initialize의 1회 이관에서 처리한다.
CREATE TABLE learning_events (
 user_id text NOT NULL,
 event_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('dialogue','news','verb-pattern')),
 material_id text NOT NULL,
 material_title text NOT NULL,
 material_version text NOT NULL DEFAULT '',
 sentence_count integer NOT NULL CHECK (sentence_count >= 0),
 method text NOT NULL CHECK (method IN ('continuous','single','mixed','legacy')),
 completed_at timestamptz,
 recorded_at timestamptz NOT NULL DEFAULT now(),
 source text NOT NULL CHECK (source IN ('live','legacy')),
 time_basis text NOT NULL CHECK (time_basis IN ('client_completion','last_material_completion','latest_global_completion','unknown')),
 PRIMARY KEY (user_id,event_id)
);
--> statement-breakpoint
CREATE INDEX learning_events_user_time ON learning_events(user_id,completed_at DESC);
--> statement-breakpoint
CREATE INDEX learning_events_material ON learning_events(user_id,kind,material_id,completed_at DESC);
--> statement-breakpoint
CREATE TABLE learning_history_imports (
 id text PRIMARY KEY,
 user_id text NOT NULL,
 imported_count integer NOT NULL,
 imported_at timestamptz NOT NULL DEFAULT now()
);
