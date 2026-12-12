// 긴 요약과 그 안의 짧은 요약이 겹쳐도 각 라벨과 색을 보존한다.
export function summaryParts(text: string, summary: Record<string, string> = {}) {
  const matches: { start: number; end: number; label: string }[] = [];
  for (const [label, raw] of Object.entries(summary)) {
    const phrase = raw.trim();
    if (!phrase) continue;
    let from = 0;
    while (from < text.length) {
      const start = text.toLowerCase().indexOf(phrase.toLowerCase(), from);
      if (start < 0) break;
      const end = start + phrase.length;
      if (!/[\p{L}\p{N}]/u.test(text[start - 1] ?? '') && !/[\p{L}\p{N}]/u.test(text[end] ?? '')) matches.push({ start, end, label });
      from = end;
    }
  }
  const cuts = [...new Set([0, text.length, ...matches.flatMap(m => [m.start, m.end])])].sort((a, b) => a - b);
  return cuts.slice(0, -1).map((start, i) => ({ start, text: text.slice(start, cuts[i + 1]),
    matches: matches.filter(m => m.start <= start && m.end >= cuts[i + 1]),
    labels: matches.filter(m => m.start === start).map(m => m.label),
  }));
}

export const summaryCategories = [
  { label: 'Who', meaning: '누가' }, { label: 'When', meaning: '언제' },
  { label: 'Where', meaning: '어디서' }, { label: 'What', meaning: '무엇을' },
  { label: 'Why', meaning: '왜' }, { label: 'How', meaning: '어떻게' },
];
// 겹친 부분은 더 짧고 구체적인 표현을 주색으로, 넓은 구간은 밑줄로 표시한다.
export function summaryRoles(matches: { start: number; end: number; label: string }[], charIndex: number) {
  return matches.filter(match => charIndex >= match.start)
    .sort((a, b) => (a.end - a.start) - (b.end - b.start)).map(match => match.label);
}
