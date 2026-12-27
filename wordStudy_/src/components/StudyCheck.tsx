export function StudyCheck({ complete }: { complete: boolean }) {
  return complete ? <span className="study-check" role="img" aria-label="이번 회차 학습 완료">✓</span> : null;
}
