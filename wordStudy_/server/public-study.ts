import { isLessonPage } from '../shared/lesson-category.ts';
import { listExpressions } from './expressions.ts';
import { listVerbPatterns } from './verb-patterns.ts';
import { cache } from 'react';
import type { InitialStudyData, StudyPage } from '../src/types.ts';
import { listLessons } from './store.ts';
import { listNews } from './news.ts';

// React cache는 같은 서버 렌더의 메타데이터/본문 조회만 합친다. 페이지는 force-dynamic이다.
export const loadPublicStudy = cache(async (page: StudyPage, lessonId: string, articleId: string): Promise<InitialStudyData> => {
  if (page === 'expressions') return { page, expressions: listExpressions() };
  if (page === 'verb-patterns') return { page, verbPatterns: await listVerbPatterns() };
  if (page === 'news') return { page, articles: await listNews(), articleId };
  if (isLessonPage(page)) {
    const lessons = (await listLessons()).map(({ studyCount: _count, memorized: _memorized, ...lesson }) => ({ ...lesson, position: 0 }));
    return { page, lessons, lessonId };
  }
  return { page };
});
