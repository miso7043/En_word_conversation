-- 네 종류의 원본을 하나로 합치며 자료 ID·본문·학습 이력은 보존한다.
SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'));
--> statement-breakpoint
CREATE TEMP TABLE wordstudy_unified_audit(table_name text PRIMARY KEY, digest text) ON COMMIT DROP;
--> statement-breakpoint
DO $$
DECLARE name text; value text;
BEGIN
 FOREACH name IN ARRAY ARRAY['lessons','lesson_ids','conversations','lines','progress','personal_memory','study_completions','learning_events','lesson_redirects','news_vocabulary','deleted_lessons'] LOOP
  EXECUTE format('SELECT md5(COALESCE(string_agg((to_jsonb(t)-''category''-''material_category'')::text, chr(10) ORDER BY (to_jsonb(t)-''category''-''material_category'')::text),'''')) FROM %I t',name) INTO value;
  INSERT INTO wordstudy_unified_audit VALUES(name,value);
 END LOOP;
END $$;
--> statement-breakpoint
CREATE TABLE materials (LIKE words INCLUDING ALL);
--> statement-breakpoint
ALTER TABLE materials ADD COLUMN category text NOT NULL DEFAULT 'word' CHECK(category IN ('word','collocation','idiom','proverb'));
--> statement-breakpoint
INSERT INTO materials
 SELECT words.*, 'word'::text FROM words
 UNION ALL SELECT collocation.*, 'collocation'::text FROM collocation
 UNION ALL SELECT idiom.*, 'idiom'::text FROM idiom
 UNION ALL SELECT proverb.*, 'proverb'::text FROM proverb;
--> statement-breakpoint
CREATE INDEX materials_owner_title ON materials(owner_user_id,wordstudy_lesson_title_key(title)) WHERE NOT is_default;
--> statement-breakpoint
-- 외래키 삭제 동작을 유지한 채 공통 식별자/분리 테이블 참조를 원본 테이블로 연결한다.
DO $$
DECLARE item record;
BEGIN
 FOR item IN SELECT conrelid::regclass AS relation,conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint
  WHERE contype='f' AND confrelid IN ('lesson_ids'::regclass,'words'::regclass,'collocation'::regclass,'idiom'::regclass,'proverb'::regclass)
 LOOP
  EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',item.relation,item.conname);
  EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s',item.relation,item.conname,regexp_replace(item.definition,'REFERENCES [^ (]+\(','REFERENCES materials('));
 END LOOP;
END $$;
--> statement-breakpoint
DROP TRIGGER lessons_write ON lessons;
--> statement-breakpoint
DROP FUNCTION wordstudy_write_lesson();
--> statement-breakpoint
DROP VIEW lessons;
--> statement-breakpoint
DROP TABLE words,collocation,idiom,proverb,lesson_ids;
--> statement-breakpoint
-- 이전 API/실행 릴리스를 위한 별칭이며 원본 행은 materials에만 있다.
CREATE VIEW lessons AS SELECT * FROM materials;
--> statement-breakpoint
CREATE VIEW lesson_ids AS SELECT id,title,owner_user_id,source_name,is_default,category FROM materials;
--> statement-breakpoint
CREATE VIEW words AS SELECT id,title,date,description,tags,level,revision,study_count,memorized,owner_user_id,is_default,source_name FROM materials WHERE category='word' WITH LOCAL CHECK OPTION;
--> statement-breakpoint
CREATE VIEW collocation AS SELECT id,title,date,description,tags,level,revision,study_count,memorized,owner_user_id,is_default,source_name FROM materials WHERE category='collocation' WITH LOCAL CHECK OPTION;
--> statement-breakpoint
CREATE VIEW idiom AS SELECT id,title,date,description,tags,level,revision,study_count,memorized,owner_user_id,is_default,source_name FROM materials WHERE category='idiom' WITH LOCAL CHECK OPTION;
--> statement-breakpoint
CREATE VIEW proverb AS SELECT id,title,date,description,tags,level,revision,study_count,memorized,owner_user_id,is_default,source_name FROM materials WHERE category='proverb' WITH LOCAL CHECK OPTION;
--> statement-breakpoint
CREATE FUNCTION wordstudy_slash_category(value text, selected text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE part text; amount integer;
BEGIN
 IF selected IS NULL OR selected NOT IN ('word','collocation','idiom','proverb') THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='잘못된 분류'; END IF;
 IF selected IN ('idiom','proverb') OR value !~ '[/／]' THEN RETURN selected; END IF;
 FOREACH part IN ARRAY string_to_array(normalize(value,NFKC),'/') LOOP
  part := regexp_replace(part,'\[[^]]*\]','','g');
  part := regexp_replace(part,'\([^)]*\)','','g');
  SELECT count(*) INTO amount FROM regexp_matches(part,'[[:alpha:]]+([-''’][[:alpha:]]+)*','g');
  IF amount>1 THEN RETURN 'collocation'; END IF;
 END LOOP;
 RETURN 'word';
END $$;
--> statement-breakpoint
CREATE FUNCTION wordstudy_resolve_slash_category() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.category := wordstudy_slash_category(NEW.title,NEW.category);
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER materials_slash_category BEFORE INSERT OR UPDATE OF title,category ON materials FOR EACH ROW EXECUTE FUNCTION wordstudy_resolve_slash_category();
--> statement-breakpoint
-- 기존 / 제목 중 복합 구가 섞인 자료만 요청한 규칙에 맞춰 바로잡는다.
UPDATE materials SET category=wordstudy_slash_category(title,category) WHERE category IN ('word','collocation') AND title ~ '[/／]';
--> statement-breakpoint
UPDATE learning_events e SET material_category=m.category FROM materials m WHERE e.kind='dialogue' AND e.material_id=m.id AND e.material_category IN ('word','collocation') AND m.category IN ('word','collocation');
--> statement-breakpoint
DO $$
DECLARE item record; value text;
BEGIN
 FOR item IN SELECT * FROM wordstudy_unified_audit LOOP
  EXECUTE format('SELECT md5(COALESCE(string_agg((to_jsonb(t)-''category''-''material_category'')::text, chr(10) ORDER BY (to_jsonb(t)-''category''-''material_category'')::text),'''')) FROM %I t',item.table_name) INTO value;
  IF value IS DISTINCT FROM item.digest THEN RAISE EXCEPTION '자료 통합 보존 검사 불일치: %',item.table_name; END IF;
 END LOOP;
 IF (SELECT count(*) FROM materials)<>(SELECT count(*) FROM lessons) THEN RAISE EXCEPTION '자료 통합 ID 불일치'; END IF;
END $$;
