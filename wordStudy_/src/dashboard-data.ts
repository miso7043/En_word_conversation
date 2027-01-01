import { dayKey, weekKey, type DashboardEvent } from '../shared/dashboard.ts';
import type { DashboardKind } from '../shared/dashboard.ts';

export const dashboardKinds: { kind: DashboardKind; label: string; color: string }[] = [
  { kind: 'dialogue', label: '단어', color: '#2563eb' },
  { kind: 'collocation', label: 'collocation', color: '#0891b2' },
  { kind: 'idiom', label: 'idiom', color: '#c026d3' },
  { kind: 'proverb', label: 'proverb', color: '#dc2626' },
  { kind: 'news', label: '영어뉴스', color: '#15803d' },
  { kind: 'verb-pattern', label: '동사패턴', color: '#b45309' },
  { kind: 'expression', label: '영어표현', color: '#9333ea' },
];

export function chartSeries(keys: string[], events: DashboardEvent[], weekly = false) {
  const positions = new Map(keys.map((key, index) => [key, index]));
  const series = dashboardKinds.map(item => ({ ...item, values: keys.map(() => 0) }));
  for (const event of events) {
    if (!event.exact || !event.completedAt) continue;
    const index = positions.get(weekly ? weekKey(event.completedAt) : dayKey(event.completedAt));
    const target = series.find(item => item.kind === event.kind);
    if (index !== undefined && target) target.values[index]++;
  }
  return series;
}

export function weeklyMaterials(events: DashboardEvent[], week: string) {
  const grouped = new Map<string, { event: DashboardEvent; count: number }>();
  for (const event of events) {
    if (!event.exact || !event.completedAt || weekKey(event.completedAt) !== week) continue;
    const key = `${event.kind}:${event.id}`;
    const previous = grouped.get(key);
    if (previous) {
      previous.count++;
      if (event.completedAt > previous.event.completedAt!) previous.event = event;
    } else grouped.set(key, { event, count: 1 });
  }
  return [...grouped.values()].sort((a, b) => b.event.completedAt!.localeCompare(a.event.completedAt!));
}
