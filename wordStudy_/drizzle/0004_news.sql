CREATE TABLE news_articles (
  id text PRIMARY KEY,
  ordinal integer NOT NULL,
  title text NOT NULL,
  heading text NOT NULL DEFAULT '',
  subtitle text NOT NULL DEFAULT '',
  publisher text NOT NULL DEFAULT '',
  published_date text NOT NULL DEFAULT '',
  source_url text NOT NULL DEFAULT '',
  source_label text NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE TABLE news_sentences (
  article_id text NOT NULL REFERENCES news_articles(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  en text NOT NULL,
  ko text NOT NULL,
  PRIMARY KEY (article_id, position)
);
