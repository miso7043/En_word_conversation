-- 기존 세션은 배포 시점부터 유예하고 과거 로그인 시각은 추정하지 않는다.
ALTER TABLE auth_sessions ADD COLUMN last_activity_at timestamptz NOT NULL DEFAULT now();
--> statement-breakpoint
CREATE TABLE user_login_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id text NOT NULL,
  logged_in_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX user_login_history_user_time ON user_login_history(user_id, logged_in_at DESC);
