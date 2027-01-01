import type { StudyPage } from './types';
export const expressionPages = [
  { page: 'expressions', label: 'Natural English' },
  { page: 'proverbs', label: 'Proverb' },
  { page: 'metaphors', label: 'Metaphor' },
  { page: 'idioms', label: 'Idiom' },
  { page: 'similes', label: 'Simile' },
] as const;
export const primaryPages = [
  { page: 'dashboard', label: '대시보드' },
  { page: 'dialogues', label: 'Word' },
  { page: 'collocations', label: 'Collocation' },
  { page: 'news', label: '영어뉴스' },
  { page: 'verb-patterns', label: '동사 패턴' },
  { page: 'sentences', label: '문장읽기' },
] as const;
export const isExpressionPage = (page: StudyPage) => expressionPages.some(item => item.page === page);
export function pageLabel(page: StudyPage) {
  return [...primaryPages, ...expressionPages].find(item => item.page === page)?.label ?? 'Word';
}
