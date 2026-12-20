import type { User } from './types';
import { restoreLearningState } from './learning-coverage';

// 서버가 확인한 이전 원본만 복사한다. 기존 키는 보존하고 재실행 시 중복 합치지 않는다.
export function adoptLegacyBrowserRecords(user: User) {
  if (!user.legacySource || user.legacySource === user.sub) return;
  const marker = `google-records-adopted-v1:${encodeURIComponent(user.sub)}:${encodeURIComponent(user.legacySource)}`;
  try {
    if (localStorage.getItem(marker)) return;
    const key = (owner: string) => `learning-history-v1:${encodeURIComponent(owner)}`;
    const source = restoreLearningState(localStorage.getItem(key(user.legacySource)));
    const target = restoreLearningState(localStorage.getItem(key(user.sub)));
    const ids = new Set(target.pending.map(event => event.eventId));
    target.pending.push(...source.pending.filter(event => !ids.has(event.eventId)));
    target.coverage = { ...source.coverage, ...target.coverage };
    localStorage.setItem(key(user.sub), JSON.stringify(target));
    const readBookmarks = (owner: string) => {
      const raw = JSON.parse(localStorage.getItem(`progress-v1:${owner}`) ?? '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    };
    localStorage.setItem(`progress-v1:${user.sub}`, JSON.stringify({ ...readBookmarks(user.legacySource), ...readBookmarks(user.sub) }));
    const selected = localStorage.getItem(`selection-v1:${user.legacySource}`);
    if (selected && !localStorage.getItem(`selection-v1:${user.sub}`)) localStorage.setItem(`selection-v1:${user.sub}`, selected);
    localStorage.setItem(marker, '1');
  } catch { /* 원본은 보존한다. 저장소가 다시 사용 가능해지면 재시도한다. */ }
}
