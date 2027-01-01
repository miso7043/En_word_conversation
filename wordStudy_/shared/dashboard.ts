import type { StudyKind } from './learning-record.ts';
export type MemoryKind = 'dialogue' | 'expression';
export type MemoryRecord = {
    kind: MemoryKind;
    reviewedAt: string | null;
    id: string;
    memorized: boolean;
    checkedAt: string | null;
    nextReviewAt: string | null;
    stage: number;
};
export type DashboardKind = StudyKind | 'collocation' | 'idiom' | 'proverb' | 'metaphor' | 'simile';
export type DashboardEvent = {
    kind: DashboardKind;
    id: string;
    title: string;
    completedAt: string | null;
    exact: boolean;
    deleted: boolean;
};
export function nextMemory(action: 'on' | 'off' | 'remember', stage = 0, now = new Date()) {
    const nextStage = action === 'remember' ? Math.min(stage + 1, 3) : 0;
    return { reviewedAt: action === 'remember' ? now.toISOString() : null, memorized: action !== 'off', stage: nextStage, checkedAt: now.toISOString(), nextReviewAt: action === 'off' ? null : new Date(now.getTime() + [3, 7, 14, 30][nextStage] * 86400000).toISOString() };
}
export function dayKey(time: string | Date) { return new Date(new Date(time).getTime() + 9 * 3600000).toISOString().slice(0, 10); }
export function weekKey(time: string | Date) { const d = new Date(dayKey(time) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); }
export function topicMinimum(ids: string[], count: (id: string) => number) { return ids.length ? Math.min(...ids.map(count)) : 0; }

// 동률은 원래 순서를 유지하고 기억한 자료는 별도 하단 구역에 둔다.
export function orderMemoryGroups<T extends {id:string}>(items:T[], count:(id:string)=>number, last:(id:string)=>string|null, remembered:(id:string)=>boolean):T[] {
 return [...items].sort((a,b)=>Number(remembered(a.id))-Number(remembered(b.id)) || count(a.id)-count(b.id) || (last(a.id)??'').localeCompare(last(b.id)??''));
}
export function visibleReview(memory:MemoryRecord, now=new Date()) {
 return memory.memorized && (!memory.reviewedAt || dayKey(memory.reviewedAt)!==dayKey(now));
}
