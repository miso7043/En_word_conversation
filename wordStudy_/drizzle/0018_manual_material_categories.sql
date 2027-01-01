-- 기존 배치와 학습 정보는 보존하고 신규 등록부터 사용자가 종류를 선택한다.
SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'));
--> statement-breakpoint
CREATE TEMP TABLE wordstudy_manual_category_audit(table_name text PRIMARY KEY, digest text) ON COMMIT DROP;
--> statement-breakpoint
DO $$
DECLARE name text; value text;
BEGIN
 FOREACH name IN ARRAY ARRAY['words','collocation','lesson_ids','lessons','conversations','lines','progress','personal_memory','study_completions','learning_events','lesson_redirects','news_vocabulary','deleted_lessons'] LOOP
  EXECUTE format('SELECT md5(COALESCE(string_agg((to_jsonb(t)-''category''-''material_category'')::text, chr(10) ORDER BY (to_jsonb(t)-''category''-''material_category'')::text),'''')) FROM %I t',name) INTO value;
  INSERT INTO wordstudy_manual_category_audit VALUES(name,value);
 END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE lesson_ids ADD COLUMN category text NOT NULL DEFAULT 'word' CHECK(category IN ('word','collocation','idiom','proverb'));
--> statement-breakpoint
UPDATE lesson_ids SET category='collocation' WHERE id IN (SELECT id FROM collocation);
--> statement-breakpoint
CREATE TABLE idiom (LIKE words INCLUDING ALL);
--> statement-breakpoint
CREATE TABLE proverb (LIKE words INCLUDING ALL);
--> statement-breakpoint
ALTER TABLE idiom ADD CONSTRAINT idiom_identity FOREIGN KEY(id) REFERENCES lesson_ids(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE proverb ADD CONSTRAINT proverb_identity FOREIGN KEY(id) REFERENCES lesson_ids(id) ON DELETE CASCADE;
--> statement-breakpoint
CREATE OR REPLACE VIEW lessons AS
 SELECT words.*, 'word'::text AS category FROM words
 UNION ALL SELECT collocation.*, 'collocation'::text AS category FROM collocation
 UNION ALL SELECT idiom.*, 'idiom'::text AS category FROM idiom
 UNION ALL SELECT proverb.*, 'proverb'::text AS category FROM proverb;
--> statement-breakpoint
ALTER VIEW lessons ALTER COLUMN category SET DEFAULT 'word';
--> statement-breakpoint
CREATE OR REPLACE FUNCTION wordstudy_write_lesson() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('wordstudy-import'));
 IF TG_OP='DELETE' THEN
  DELETE FROM lesson_ids WHERE id=OLD.id;
  RETURN OLD;
 END IF;
 IF NEW.category IS NULL OR NEW.category NOT IN ('word','collocation','idiom','proverb') THEN
  RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='분류는 word, collocation, idiom, proverb 중에서 선택하세요';
 END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.id<>OLD.id THEN RAISE EXCEPTION '학습 자료 ID는 변경할 수 없습니다'; END IF;
  UPDATE lesson_ids SET title=NEW.title,owner_user_id=NEW.owner_user_id,source_name=NEW.source_name,is_default=NEW.is_default,category=NEW.category WHERE id=OLD.id;
  DELETE FROM words WHERE id=OLD.id;
  DELETE FROM collocation WHERE id=OLD.id;
  DELETE FROM idiom WHERE id=OLD.id;
  DELETE FROM proverb WHERE id=OLD.id;
 ELSE
  INSERT INTO lesson_ids(id,title,owner_user_id,source_name,is_default,category)
   VALUES(NEW.id,NEW.title,NEW.owner_user_id,NEW.source_name,NEW.is_default,NEW.category);
 END IF;
 -- 명시한 종류만 사용한다. 제목·설명은 종류를 결정하지 않는다.
 CASE NEW.category
  WHEN 'word' THEN INSERT INTO words SELECT (jsonb_populate_record(NULL::words,to_jsonb(NEW))).*;
  WHEN 'collocation' THEN INSERT INTO collocation SELECT (jsonb_populate_record(NULL::collocation,to_jsonb(NEW))).*;
  WHEN 'idiom' THEN INSERT INTO idiom SELECT (jsonb_populate_record(NULL::idiom,to_jsonb(NEW))).*;
  WHEN 'proverb' THEN INSERT INTO proverb SELECT (jsonb_populate_record(NULL::proverb,to_jsonb(NEW))).*;
 END CASE;
 RETURN NEW;
END $$;
--> statement-breakpoint
DROP FUNCTION wordstudy_lesson_category(text,text[]);
--> statement-breakpoint
ALTER TABLE learning_events ADD COLUMN material_category text NOT NULL DEFAULT 'word' CHECK(material_category IN ('word','collocation','idiom','proverb'));
--> statement-breakpoint
UPDATE learning_events e SET material_category=l.category FROM lesson_ids l WHERE e.kind='dialogue' AND e.material_id=l.id;
--> statement-breakpoint
-- 구버전 클라이언트가 종류를 보내지 않은 완료 기록에도 현재 저장된 종류를 기록한다.
ALTER TABLE learning_events ALTER COLUMN material_category DROP DEFAULT;
--> statement-breakpoint
CREATE FUNCTION wordstudy_record_material_category() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.material_category IS NULL THEN
  IF NEW.kind='dialogue' THEN SELECT category INTO NEW.material_category FROM lesson_ids WHERE id=NEW.material_id; END IF;
  NEW.material_category := COALESCE(NEW.material_category,'word');
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER learning_events_material_category BEFORE INSERT ON learning_events FOR EACH ROW EXECUTE FUNCTION wordstudy_record_material_category();
--> statement-breakpoint
DO $$
DECLARE item record; value text;
BEGIN
 FOR item IN SELECT * FROM wordstudy_manual_category_audit LOOP
  EXECUTE format('SELECT md5(COALESCE(string_agg((to_jsonb(t)-''category''-''material_category'')::text, chr(10) ORDER BY (to_jsonb(t)-''category''-''material_category'')::text),'''')) FROM %I t',item.table_name) INTO value;
  IF value IS DISTINCT FROM item.digest THEN RAISE EXCEPTION '수동 분류 전환 보존 검사 불일치: %',item.table_name; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM idiom) OR EXISTS(SELECT 1 FROM proverb) THEN RAISE EXCEPTION '신규 분류는 비어 있어야 합니다'; END IF;
 IF (SELECT count(*) FROM lessons)<>(SELECT count(*) FROM lesson_ids)
  OR EXISTS(SELECT 1 FROM lessons l JOIN lesson_ids i USING(id) WHERE l.category<>i.category) THEN
  RAISE EXCEPTION '수동 분류 ID/종류 불일치';
 END IF;
END $$;
