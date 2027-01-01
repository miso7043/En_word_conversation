-- 이전 앱의 lessons 호환 뷰와 기존 자료/학습 행은 그대로 유지한다.
SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'));
--> statement-breakpoint
ALTER TABLE materials ADD COLUMN previous_study_versions jsonb NOT NULL DEFAULT '{}'::jsonb
  CHECK (jsonb_typeof(previous_study_versions)='object');
--> statement-breakpoint
-- 본문 교체 직전 서버에 있던 revision과 문장 수만 보관한다. 분류 변경은 대상이 아니다.
CREATE FUNCTION wordstudy_keep_study_version() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE amount integer;
BEGIN
 IF OLD.revision IS DISTINCT FROM NEW.revision AND OLD.revision<>'' THEN
  SELECT count(*)::integer INTO amount FROM lines WHERE lesson_id=OLD.id;
  IF amount>0 THEN
   NEW.previous_study_versions := OLD.previous_study_versions || jsonb_build_object(
    OLD.revision,jsonb_build_object('sentenceCount',amount,'title',OLD.title));
  END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER materials_keep_study_version BEFORE UPDATE OF revision ON materials
 FOR EACH ROW EXECUTE FUNCTION wordstudy_keep_study_version();
