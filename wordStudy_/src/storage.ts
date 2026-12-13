import type { Lesson, Line } from '../shared/lesson';
export function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key); if (raw === null) return fallback;
    const value = JSON.parse(raw);
    if (fallback !== null && (Array.isArray(fallback) ? !Array.isArray(value) : typeof value !== typeof fallback || typeof fallback === 'object' && (!value || Array.isArray(value)))) return fallback;
    return value;
  } catch { return fallback; }
}
export function writeStored(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
export type Bookmark = { position: number; revision?: string; line?: Line };
export function bookmark(lesson: Lesson, position: number): Bookmark {
  return { position, revision: lesson.revision, line: lesson.conversations.flatMap(group => group.lines)[position] };
}
export function restore(lesson: Lesson, saved?: Bookmark) {
  if (!saved || !Number.isInteger(saved.position) || saved.position < 0) return lesson.position;
  const lines = lesson.conversations.flatMap(group => group.lines);
  if (saved.revision !== lesson.revision && saved.line) {
    const indices = lines.flatMap((line, i) => line.speaker === saved.line!.speaker && line.text === saved.line!.text ? [i] : []);
    if (indices.length) return indices.reduce((a, b) => Math.abs(a - saved.position) <= Math.abs(b - saved.position) ? a : b);
  }
  return Math.max(0, Math.min(saved.position, lines.length - 1));
}

const selectionLifetime = 30 * 60 * 1000;
export function readSelection(scope: string): string[] {
  const key = `selection-v1:${scope}`;
  const saved = readStored<{ ids?: unknown; expiresAt?: unknown } | null>(key, null);
  if (!saved || !Array.isArray(saved.ids) || typeof saved.expiresAt !== 'number'
    || !Number.isFinite(saved.expiresAt) || saved.expiresAt <= Date.now()) {
    try { localStorage.removeItem(key); } catch { /* 저장소 사용 불가 시 빈 선택 */ }
    return [];
  }
  return saved.ids.filter((id): id is string => typeof id === 'string');
}
export function writeSelection(scope: string, ids: Set<string>) {
  return writeStored(`selection-v1:${scope}`, { ids: [...ids], expiresAt: Date.now() + selectionLifetime });
}
