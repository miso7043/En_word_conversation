import { appBaseUrl } from './basePath';

const storageKey = 'active-lesson-v1';
const stateKey = 'studyLesson';

// 선택은 방문 기록과 탭 내부에만 보관한다. 기존 Next.js history 필드는 유지한다.
export function saveLessonSelection(id: string, push = false, url = new URL(location.href)) {
  url.searchParams.delete('lesson');
  const state = { ...history.state, [stateKey]: id };
  if (push) history.pushState(state, '', url);
  else history.replaceState(state, '', url);
  try { sessionStorage.setItem(storageKey, id); } catch { /* 저장소 차단 시 현재 방문 기록만 사용한다. */ }
}

export function restoreLessonSelection(initial = '', fromHistory = false): string {
  const legacy = new URL(location.href).searchParams.get('lesson');
  const entry = history.state?.[stateKey];
  let saved = '';
  if (!fromHistory) {
    try { saved = sessionStorage.getItem(storageKey) ?? ''; } catch { /* 저장소 차단 */ }
  }
  const id = legacy ?? (typeof entry === 'string' ? entry : fromHistory ? '' : initial || saved);
  saveLessonSelection(id);
  return id;
}

export function openLessonInCurrentTab(id: string) {
  saveLessonSelection(id);
  location.assign(appBaseUrl);
}

export function openLessonInNewTab(id: string): boolean {
  // about:blank는 같은 출처를 상속한다. 이동 전에 새 탭의 저장소에만 선택을 전달한다.
  const target = window.open('about:blank', '_blank');
  if (!target) return false;
  try {
    target.sessionStorage.setItem(storageKey, id);
    target.opener = null;
    target.location.replace(appBaseUrl);
    return true;
  } catch {
    target.close();
    return false;
  }
}
