-- 본문·버전·학습 기록은 변경하지 않고 통합 자료의 허용 분류만 확장한다.
SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'));
--> statement-breakpoint
ALTER TABLE materials DROP CONSTRAINT materials_category_check,
  ADD CONSTRAINT materials_category_check CHECK(category IN ('word','collocation','idiom','proverb','metaphor','simile'));
--> statement-breakpoint
ALTER TABLE learning_events DROP CONSTRAINT learning_events_material_category_check,
  ADD CONSTRAINT learning_events_material_category_check CHECK(material_category IN ('word','collocation','idiom','proverb','metaphor','simile'));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION wordstudy_slash_category(value text, selected text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE part text; amount integer;
BEGIN
 IF selected IS NULL OR selected NOT IN ('word','collocation','idiom','proverb','metaphor','simile') THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='잘못된 분류'; END IF;
 IF selected NOT IN ('word','collocation') OR value !~ '[/／]' THEN RETURN selected; END IF;
 FOREACH part IN ARRAY string_to_array(normalize(value,NFKC),'/') LOOP
  part := regexp_replace(part,'\[[^]]*\]','','g');
  part := regexp_replace(part,'\([^)]*\)','','g');
  SELECT count(*) INTO amount FROM regexp_matches(part,'[[:alpha:]]+([-''’][[:alpha:]]+)*','g');
  IF amount>1 THEN RETURN 'collocation'; END IF;
 END LOOP;
 RETURN 'word';
END $$;
