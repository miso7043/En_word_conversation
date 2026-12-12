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
export function vocabularyLesson(word: string, lessons: { id: string; title: string }[]) {
  const normalize = (text: string) => text.trim().normalize('NFKC').toLowerCase().replace(/[\s_-]+/g, ' ');
  return lessons.find(lesson => normalize(lesson.title) === normalize(word));
}
