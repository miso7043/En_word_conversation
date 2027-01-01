-- 기존 사용량은 유지하고 계정별 일일 등록 상한만 확장한다.
ALTER TABLE dialogue_registration_usage
  DROP CONSTRAINT dialogue_registration_usage_registrations_check,
  ADD CONSTRAINT dialogue_registration_usage_registrations_check
    CHECK (registrations BETWEEN 0 AND 30);
