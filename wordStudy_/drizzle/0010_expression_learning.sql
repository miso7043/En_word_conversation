-- 기존 완료 이력과 인덱스를 보존하며 표현 학습 종류만 허용한다.
ALTER TABLE learning_events DROP CONSTRAINT learning_events_kind_check;
--> statement-breakpoint
ALTER TABLE learning_events ADD CONSTRAINT learning_events_kind_check
  CHECK (kind IN ('dialogue','news','verb-pattern','expression'));
