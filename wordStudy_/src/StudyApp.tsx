import { App } from './App';
import { ToastProvider } from './ui';
import { appBaseUrl } from './basePath';
import type { InitialStudyData } from './types';
export default function StudyApp({ initial = {} }: { initial?: InitialStudyData }) {
  return <ToastProvider><App initial={initial} />{!initial.administration && <noscript>
    <nav aria-label="JavaScript 없이 학습 이동">
      <a href={appBaseUrl}>대화연습</a>{' · '}<a href={`${appBaseUrl}?tab=news`}>영어뉴스</a>{' · '}<a href={`${appBaseUrl}?tab=verb-patterns`}>동사 패턴</a>{' · '}<a href={`${appBaseUrl}?tab=expressions`}>영어 표현</a>
      {initial.lessons && <ul>{initial.lessons.map(lesson => <li key={lesson.id}><a href={`${appBaseUrl}?lesson=${encodeURIComponent(lesson.id)}`}>{lesson.title}</a></li>)}</ul>}
      {initial.articles && <ul>{initial.articles.map(article => <li key={article.id}><a href={`${appBaseUrl}?tab=news&article=${encodeURIComponent(article.id)}`}>{article.title}</a></li>)}</ul>}
    </nav>
  </noscript>}</ToastProvider>;
}
