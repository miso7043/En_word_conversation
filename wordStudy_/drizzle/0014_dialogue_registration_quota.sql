CREATE TABLE dialogue_registration_usage (
  user_id text NOT NULL,
  usage_date date NOT NULL,
  registrations integer NOT NULL DEFAULT 0 CHECK (registrations BETWEEN 0 AND 15),
  api_rejections integer NOT NULL DEFAULT 0 CHECK (api_rejections >= 0),
  storage_rejections integer NOT NULL DEFAULT 0 CHECK (storage_rejections >= 0),
  PRIMARY KEY (user_id, usage_date)
);
