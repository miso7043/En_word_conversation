export const lessonCategories = ['word', 'collocation', 'proverb', 'metaphor', 'idiom', 'simile'] as const;
export type LessonCategory = typeof lessonCategories[number];
export const lessonCategoryPages = { word: 'dialogues', collocation: 'collocations', idiom: 'idioms', proverb: 'proverbs', metaphor: 'metaphors', simile: 'similes' } as const;
export type LessonCategoryPage = typeof lessonCategoryPages[LessonCategory];

export function parseLessonCategory(value: unknown): LessonCategory {
  if (value === undefined) return 'word';
  if (typeof value !== 'string' || !lessonCategories.includes(value as LessonCategory)) {
    throw new Error('분류는 word, collocation, proverb, metaphor, idiom, simile 중에서 선택하세요.');
  }
  return value as LessonCategory;
}
export function lessonCategoryOf(lesson: { category?: LessonCategory }): LessonCategory {
  return lesson.category ?? 'word';
}
export function categoryFromPage(page: string): LessonCategory | undefined {
  return lessonCategories.find(category => lessonCategoryPages[category] === page);
}
export function isLessonPage(page: string): page is LessonCategoryPage {
  return categoryFromPage(page) !== undefined;
}

// /로 구분한 항목에 구가 하나라도 있으면 collocation. 명시한 Expressions 하위 분류는 유지한다.
export function resolveSlashCategory(title: string, selected: LessonCategory = 'word'): LessonCategory {
  if ((selected !== 'word' && selected !== 'collocation') || !/[/／]/u.test(title)) return selected;
  const parts = title.normalize('NFKC').split(/[/／]/u);
  const hasPhrase = parts.some(part => {
    const text = part.replace(/\[[^\]]*\]/gu, '').replace(/\([^)]*\)/gu, '');
    return (text.match(/\p{L}+(?:[-'’]\p{L}+)*/gu) ?? []).length > 1;
  });
  return hasPhrase ? 'collocation' : 'word';
}

export const expressionLessonCategories = ['proverb', 'metaphor', 'idiom', 'simile'] as const;
export function isExpressionLessonCategory(value: string): boolean {
  return (expressionLessonCategories as readonly string[]).includes(value);
}
export const lessonCategoryLabels: Record<LessonCategory, string> = { word: 'Word', collocation: 'Collocation', proverb: 'Proverb', metaphor: 'Metaphor', idiom: 'Idiom', simile: 'Simile' };
