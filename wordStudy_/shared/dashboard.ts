import type { StudyKind } from './learning-record.ts';
export type MemoryRecord = {
    id: string;
    memorized: boolean;
    checkedAt: string | null;
    nextReviewAt: string | null;
    stage: number;
};
export type DashboardEvent = {
    kind: StudyKind;
    id: string;
    title: string;
    completedAt: string | null;
    exact: boolean;
    deleted: boolean;
};
export function nextMemory(action: 'on' | 'off' | 'remember', stage = 0, now = new Date()) {
    const nextStage = action === 'remember' ? Math.min(stage + 1, 3) : 0;
    return { memorized: action !== 'off', stage: nextStage, checkedAt: now.toISOString(), nextReviewAt: action === 'off' ? null : new Date(now.getTime() + [3, 7, 14, 30][nextStage] * 86400000).toISOString() };
}
export function dayKey(time: string | Date) { return new Date(new Date(time).getTime() + 9 * 3600000).toISOString().slice(0, 10); }
export function weekKey(time: string | Date) { const d = new Date(dayKey(time) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); }
export function topicMinimum(ids: string[], count: (id: string) => number) { return ids.length ? Math.min(...ids.map(count)) : 0; }
