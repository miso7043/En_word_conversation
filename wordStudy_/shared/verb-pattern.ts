export const verbCategories = { to: 'to부정사', gerund: '동명사', both: '둘 다 가능', bare: '동사원형' } as const;
export type VerbCategory = keyof typeof verbCategories;
export type VerbUsage = { label: string; meaning: string; enMeaning: string; description: string; enDescription: string; examples: string[] };
export type VerbPatternInput = { category: VerbCategory; subgroup: string; ordinal: number; verb: string; meaning: string; enMeaning: string; description: string; enDescription: string; usages: VerbUsage[] };
export type VerbPattern = VerbPatternInput & { id: string; revision: string };
export function parseVerbPattern(raw: unknown): VerbPatternInput {
  function object(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('자료 형식이 올바르지 않습니다.');
    return value as Record<string, unknown>;
  }
  function text(value: unknown, label: string, required = false, max = 4000) {
    if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw new Error(`${label}: ${required ? '내용을 입력하고 ' : ''}${max}자 이하로 작성해 주세요.`);
    return value.trim();
  }
  const v = object(raw);
  if (typeof v.category !== 'string' || !Object.hasOwn(verbCategories, v.category)) throw new Error('분류를 선택해 주세요.');
  if (!Number.isSafeInteger(v.ordinal) || (v.ordinal as number) < 0 || (v.ordinal as number) > 1000000) throw new Error('순서는 0~1000000 사이 정수여야 합니다.');
  if (!Array.isArray(v.usages) || !v.usages.length || v.usages.length > 20) throw new Error('용법은 1~20개로 작성해 주세요.');
  const usages = v.usages.map(rawUsage => {
    const u = object(rawUsage);
    if (!Array.isArray(u.examples) || u.examples.length > 50) throw new Error('용법별 예문은 50개 이하로 작성해 주세요.');
    const examples = u.examples.map(example => text(example, '예문', true, 2000));
    const description = text(u.description, '용법 설명');
    const meaning = text(u.meaning, '용법 뜻');
    if (!examples.length && !description && !meaning) throw new Error('용법에 뜻·설명 또는 예문을 입력해 주세요.');
    return { label: text(u.label, '용법 이름', true, 200), meaning, enMeaning: text(u.enMeaning, '영어 뜻'), description, enDescription: text(u.enDescription, '영어 설명'), examples };
  });
  return { category: v.category as VerbCategory, subgroup: text(v.subgroup, '세부 분류', true, 200), ordinal: v.ordinal as number,
    verb: text(v.verb, '동사·표현', true, 200), meaning: text(v.meaning, '한국어 뜻', true), enMeaning: text(v.enMeaning, '영어 뜻'),
    description: text(v.description, '설명'), enDescription: text(v.enDescription, '영어 설명'), usages };
}
export function filterVerbPatterns(items: VerbPattern[], category: VerbCategory, search: string) {
  const term = search.trim().toLocaleLowerCase();
  return items.filter(item => item.category === category && (!term || [item.verb, item.meaning, item.enMeaning, item.description, item.enDescription, item.subgroup,
    ...item.usages.flatMap(u => [u.label, u.meaning, u.enMeaning, u.description, u.enDescription, ...u.examples])].join('\n').toLocaleLowerCase().includes(term)))
    .sort((a, b) => a.ordinal - b.ordinal || a.id.localeCompare(b.id));
}
export function verbPatternExamples(items: VerbPattern[]) {
  return items.flatMap(item => item.usages.flatMap((usage, usageIndex) => usage.examples.map((en, exampleIndex) => ({ en, key: `${item.id}:${item.revision}:${usageIndex}:${exampleIndex}` }))));
}
