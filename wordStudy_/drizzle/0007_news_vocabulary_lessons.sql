CREATE FUNCTION wordstudy_word_key(value text) RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$
 SELECT lower(regexp_replace(normalize(btrim(value), NFKC), '[[:space:]_-]+', ' ', 'g'))
$$;
--> statement-breakpoint
CREATE INDEX lessons_word_key_idx ON lessons (wordstudy_word_key(title));
--> statement-breakpoint
CREATE TABLE news_vocabulary (
 article_id text NOT NULL REFERENCES news_articles(id) ON DELETE CASCADE,
 position integer NOT NULL,
 word text NOT NULL,
 description text NOT NULL DEFAULT '',
 lesson_id text REFERENCES lessons(id) ON DELETE SET NULL,
 PRIMARY KEY (article_id, position)
);
--> statement-breakpoint
CREATE INDEX news_vocabulary_lesson_idx ON news_vocabulary(lesson_id);
--> statement-breakpoint
DO $$
DECLARE item record; target text; candidate text; attempt integer;
BEGIN
 FOR item IN SELECT a.id, v.ordinality::integer - 1 AS position,
   btrim(v.value->>'word') AS word, COALESCE(v.value->>'description',v.value->>'meaning_in_context','') AS description
   FROM news_articles a CROSS JOIN LATERAL jsonb_array_elements(a.vocabulary) WITH ORDINALITY v(value,ordinality)
 LOOP
   SELECT l.id INTO target FROM lessons l WHERE wordstudy_word_key(l.title)=wordstudy_word_key(item.word)
     ORDER BY EXISTS (SELECT 1 FROM lines WHERE lesson_id=l.id) DESC,l.id LIMIT 1;
   IF target IS NULL THEN
     attempt := 0;
     LOOP
       candidate := 'news-vocabulary-' || md5(wordstudy_word_key(item.word) || CASE WHEN attempt=0 THEN '' ELSE ':' || attempt END) || '.json';
       INSERT INTO lessons(id,title,date,description) VALUES(candidate,item.word,now(),CASE WHEN item.description='' THEN ARRAY[]::text[] ELSE ARRAY[item.description] END)
         ON CONFLICT DO NOTHING RETURNING id INTO target;
       EXIT WHEN target IS NOT NULL;
       attempt := attempt + 1;
     END LOOP;
   END IF;
   INSERT INTO news_vocabulary(article_id,position,word,description,lesson_id) VALUES(item.id,item.position,item.word,item.description,target);
 END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE news_articles DROP COLUMN vocabulary;
--> statement-breakpoint
CREATE TABLE deleted_lessons (id text PRIMARY KEY, deleted_at timestamptz NOT NULL DEFAULT now());
