import { lessonCategoryOf, categoryFromPage } from '../shared/lesson-category';
import { App } from './App';
import { ToastProvider } from './ui';
import { appBaseUrl } from './basePath';
import type { InitialStudyData } from './types';
export default function StudyApp({ initial = {} }: { initial?: InitialStudyData }) {
  return <ToastProvider><App initial={initial} />{!initial.administration && <noscript>
    <nav aria-label="JavaScript 없이 학습 이동">
      <a href={appBaseUrl}>단어</a>{' · '}<a href={`${appBaseUrl}?tab=collocations`}>collocation</a>{' · '}<a href={`${appBaseUrl}?tab=idioms`}>idiom</a>{' · '}<a href={`${appBaseUrl}?tab=proverbs`}>proverb</a>{' · '}<a href={`${appBaseUrl}?tab=news`}>영어뉴스</a>{' · '}<a href={`${appBaseUrl}?tab=verb-patterns`}>동사 패턴</a>{' · '}<a href={`${appBaseUrl}?tab=expressions`}>영어 표현</a>
      <p>자료 선택과 새 탭 학습에는 JavaScript가 필요합니다.</p>
      {initial.lessons && <ul>{initial.lessons.filter(lesson => lessonCategoryOf(lesson) === (categoryFromPage(initial.page ?? '') ?? 'word')).map(lesson => <li key={lesson.id}>{lesson.title}</li>)}</ul>}
      {initial.articles && <ul>{initial.articles.map(article => <li key={article.id}><a href={`${appBaseUrl}?tab=news&article=${encodeURIComponent(article.id)}`}>{article.title}</a></li>)}</ul>}
    </nav>
  </noscript>}</ToastProvider>;
}
