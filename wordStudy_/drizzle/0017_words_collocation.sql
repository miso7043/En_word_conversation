-- 학습 상태·자료는 복사하지 않고 해시만 비교하여 이전 트랜잭션 안에서 보존을 강제한다.
SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'));
--> statement-breakpoint
CREATE TEMP TABLE wordstudy_category_audit(table_name text PRIMARY KEY, digest text) ON COMMIT DROP;
--> statement-breakpoint
DO $$
DECLARE name text; value text;
BEGIN
 FOREACH name IN ARRAY ARRAY['lessons','conversations','lines','progress','personal_memory','study_completions','learning_events','lesson_redirects','news_vocabulary','deleted_lessons'] LOOP
  EXECUTE format('SELECT md5(COALESCE(string_agg(to_jsonb(t)::text, chr(10) ORDER BY to_jsonb(t)::text),'''')) FROM %I t',name) INTO value;
  INSERT INTO wordstudy_category_audit VALUES(name,value);
 END LOOP;
END $$;
--> statement-breakpoint
-- 물리 자료는 words/collocation, 공통 ID와 전역 고유성은 lesson_ids에서 보존한다.
CREATE FUNCTION wordstudy_lesson_category(value text, descriptions text[] DEFAULT '{}') RETURNS text
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE clean text; tokens text[];
 adjectives text[] := ARRAY['acute','adverse','annual','bitter','broad','close','common','complete','comprehensive','critical','crucial','deep','direct','economic','effective','environmental','financial','full','general','great','heavy','high','holistic','human','key','large','last','light','little','long','low','major','material','mental','mutual','national','natural','new','old','personal','political','positive','potential','public','quick','rapid','real','recent','regular','serious','severe','short','significant','slight','small','social','stark','steady','strong','substantial','sustainable','systematic','tight','total','traditional','ultimate','vast','weak','artificial','automatic','available','basic','beautiful','best','big','central','clear','comfortable','competitive','complex','cultural','custom','daily','different','digital','domestic','early','easy','efficient','essential','external','final','free','fresh','global','good','happy','healthy','important','individual','industrial','internal','international','late','latest','leading','lead','local','modern','natural','necessary','next','normal','nuclear','official','operational','original','powerful','practical','previous','primary','professional','proper','relevant','reliable','right','scientific','second','senior','simple','single','special','specific','standard','strategic','successful','technical','top','typical','useful','various','wide','wrong','aware','based','bound','conscious','dependent','driven','exempt','free','friendly','ready','related','responsible','specific'];
 non_nouns text[] := ARRAY['a','an','the','and','or','but','nor','so','yet','be','is','are','was','were','am','been','being','do','does','did','have','has','had','can','could','would','should','will','may','might','must','shall','i','you','he','she','it','we','they','my','your','his','her','its','our','their','this','that','these','those','someone','something','make','get','go','come','take','give','put','set','keep','feel','look','seem','become','remain','address','meet','draw','raise','undergo','foot','hit'];
BEGIN
 IF value ~ '[/／]' THEN RETURN 'word'; END IF;
 clean := lower(normalize(value,NFKC));
 clean := regexp_replace(clean,'\[[^]]*\]','','g');
 clean := regexp_replace(clean,'\([^)]*\)','','g');
 clean := btrim(regexp_replace(regexp_replace(clean,'[~+]',' ','g'),'[[:space:]]+',' ','g'));
 tokens := string_to_array(clean,' ');
 IF cardinality(tokens)<2 THEN RETURN 'word'; END IF;
 IF regexp_replace(clean,'[.!?]+$','')=ANY(ARRAY['address a concern','bear in mind','be due','be underway','draw a conclusion','feel the pinch','foot the bill','get the best deal','give or take','hit someone hard','lead time','make an assumption','meet expectations','news broke','nothing but','pose a challenge','pose a threat','raise an issue','reach a turning point','stock market','undergo changes','customer service','traffic jam','climate change','language learning','you are in for a treat']) THEN RETURN 'collocation'; END IF;
 IF clean ~ '[^a-z[:space:]''’.,!?:-]' OR clean ~ '\m(vs|versus|preposition|collocations|word pairs|noun-verb)\M' THEN RETURN 'word'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(descriptions) d WHERE d ~* '(^|[\n(（])[[:space:]]*(구동사|동사구|숙어|관용구|관용 표현|고정 표현|idiom|phrasal verb)[[:space:]]*[:：]') THEN RETURN 'collocation'; END IF;
 IF clean ~ '[.!?:,]' OR cardinality(tokens)>8 OR clean ~ '^(i|i''m|i’ve|i''ve|you|we|they|this|that|that''s|those|what|when|it|could|would|should)\M' THEN RETURN 'word'; END IF;
 IF tokens && ARRAY['about','above','across','after','against','along','amid','among','around','as','at','before','behind','below','beneath','beside','between','beyond','by','despite','down','during','except','for','from','in','inside','into','like','near','of','off','on','onto','out','outside','over','past','through','throughout','to','toward','towards','under','underneath','until','up','upon','via','with','within','without','apart','away','back','together'] THEN RETURN 'collocation'; END IF;
 IF cardinality(tokens)=2 THEN
  IF (tokens[1]=ANY(adjectives) AND NOT tokens[2]=ANY(non_nouns) AND NOT tokens[2]=ANY(adjectives))
   OR (tokens[2]=ANY(adjectives) AND NOT tokens[1]=ANY(non_nouns) AND NOT tokens[1]=ANY(adjectives)) THEN RETURN 'collocation'; END IF;
  IF EXISTS(SELECT 1 FROM unnest(descriptions) d WHERE d ~* '형용사[[:space:]]*[+·-]?[[:space:]]*명사|명사[[:space:]]*[+·-]?[[:space:]]*형용사|adjective[- +]*noun|noun[- +]*adjective') THEN RETURN 'collocation'; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM unnest(descriptions) d WHERE d ~* '연어|숙어|관용[구적]|구동사|collocation|idiom|phrasal verb') THEN RETURN 'collocation'; END IF;
 RETURN 'word';
END $$;
--> statement-breakpoint
ALTER TABLE lessons RENAME TO words;
--> statement-breakpoint
CREATE TABLE lesson_ids (
 id text PRIMARY KEY, title text NOT NULL, owner_user_id text, source_name text, is_default boolean NOT NULL DEFAULT false
);
--> statement-breakpoint
INSERT INTO lesson_ids(id,title,owner_user_id,source_name,is_default)
 SELECT id,title,owner_user_id,source_name,is_default FROM words;
--> statement-breakpoint
CREATE UNIQUE INDEX lesson_ids_owner_source ON lesson_ids(owner_user_id,source_name) WHERE owner_user_id IS NOT NULL AND source_name IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX lesson_ids_default_title ON lesson_ids(wordstudy_lesson_title_key(title)) WHERE is_default;
--> statement-breakpoint
-- 기존 외래키의 삭제 동작은 그대로 유지하고 참조 대상만 공통 ID로 바꾼다.
DO $$
DECLARE item record;
BEGIN
 FOR item IN SELECT conrelid::regclass AS relation,conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE contype='f' AND confrelid='words'::regclass LOOP
  EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',item.relation,item.conname);
  EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s',item.relation,item.conname,regexp_replace(item.definition,'REFERENCES [^ (]+\(','REFERENCES lesson_ids('));
 END LOOP;
END $$;
--> statement-breakpoint
CREATE TABLE collocation (LIKE words INCLUDING ALL);
--> statement-breakpoint
ALTER TABLE words ADD CONSTRAINT words_identity FOREIGN KEY(id) REFERENCES lesson_ids(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE collocation ADD CONSTRAINT collocation_identity FOREIGN KEY(id) REFERENCES lesson_ids(id) ON DELETE CASCADE;
--> statement-breakpoint
INSERT INTO collocation SELECT * FROM words WHERE wordstudy_lesson_category(title,description)='collocation';
--> statement-breakpoint
DELETE FROM words WHERE id IN (SELECT id FROM collocation);
--> statement-breakpoint
-- 구버전 주소·API·호환 릴리스는 동일한 통합 뷰를 사용한다. 물리 lessons 테이블은 더 이상 없다.
CREATE VIEW lessons AS SELECT * FROM words UNION ALL SELECT * FROM collocation;
--> statement-breakpoint
DO $$
DECLARE item record;
BEGIN
 FOR item IN SELECT a.attname,pg_get_expr(d.adbin,d.adrelid) AS expression FROM pg_attribute a JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid='words'::regclass LOOP
  EXECUTE format('ALTER VIEW lessons ALTER COLUMN %I SET DEFAULT %s',item.attname,item.expression);
 END LOOP;
END $$;
--> statement-breakpoint
CREATE FUNCTION wordstudy_write_lesson() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 -- 모든 등록·수정·분류 이동은 같은 잠금과 트랜잭션에서 처리한다.
 PERFORM pg_advisory_xact_lock(hashtext('wordstudy-import'));
 IF TG_OP='DELETE' THEN
  DELETE FROM lesson_ids WHERE id=OLD.id;
  RETURN OLD;
 END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.id<>OLD.id THEN RAISE EXCEPTION '학습 자료 ID는 변경할 수 없습니다'; END IF;
  UPDATE lesson_ids SET title=NEW.title,owner_user_id=NEW.owner_user_id,source_name=NEW.source_name,is_default=NEW.is_default WHERE id=OLD.id;
  DELETE FROM words WHERE id=OLD.id;
  DELETE FROM collocation WHERE id=OLD.id;
 ELSE
  INSERT INTO lesson_ids(id,title,owner_user_id,source_name,is_default) VALUES(NEW.id,NEW.title,NEW.owner_user_id,NEW.source_name,NEW.is_default);
 END IF;
 IF wordstudy_lesson_category(NEW.title,NEW.description)='collocation' THEN INSERT INTO collocation SELECT NEW.*;
 ELSE INSERT INTO words SELECT NEW.*;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER lessons_write INSTEAD OF INSERT OR UPDATE OR DELETE ON lessons FOR EACH ROW EXECUTE FUNCTION wordstudy_write_lesson();

--> statement-breakpoint
DO $$
DECLARE item record; value text;
BEGIN
 FOR item IN SELECT * FROM wordstudy_category_audit LOOP
  EXECUTE format('SELECT md5(COALESCE(string_agg(to_jsonb(t)::text, chr(10) ORDER BY to_jsonb(t)::text),'''')) FROM %I t',item.table_name) INTO value;
  IF value IS DISTINCT FROM item.digest THEN RAISE EXCEPTION '자료 분리 보존 검사 불일치: %',item.table_name; END IF;
 END LOOP;
 IF (SELECT count(*) FROM lessons)<>(SELECT count(*) FROM lesson_ids) OR EXISTS(SELECT id FROM words INTERSECT SELECT id FROM collocation) THEN
  RAISE EXCEPTION '자료 분리 ID 불일치';
 END IF;
END $$;
