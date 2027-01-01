export const lessonCategories = ['word', 'collocation', 'idiom', 'proverb'] as const;
export type LessonCategory = typeof lessonCategories[number];
export const lessonCategoryPages = { word: 'dialogues', collocation: 'collocations', idiom: 'idioms', proverb: 'proverbs' } as const;
export type LessonCategoryPage = typeof lessonCategoryPages[LessonCategory];

export function parseLessonCategory(value: unknown): LessonCategory {
  if (value === undefined) return 'word';
  if (typeof value !== 'string' || !lessonCategories.includes(value as LessonCategory)) {
    throw new Error('분류는 word, collocation, idiom, proverb 중에서 선택하세요.');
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
