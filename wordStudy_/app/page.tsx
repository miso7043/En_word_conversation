import Client from './client';
import { loadPublicStudy } from '../server/public-study';
import type { StudyPage } from '../src/types';
export const dynamic = 'force-dynamic';
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] ?? '' : value ?? '';
async function initialData(searchParams: Props['searchParams']) {
  const query = await searchParams;
  const tab = first(query.tab);
  const page: StudyPage = tab === 'metaphors' || tab === 'similes' || tab === 'idioms' || tab === 'proverbs' || tab === 'collocations' || tab === 'dashboard' || tab === 'news' || tab === 'sentences' || tab === 'verb-patterns' || tab === 'expressions' ? tab : 'dialogues';
  return loadPublicStudy(page, first(query.lesson), first(query.article));
}
export async function generateMetadata({ searchParams }: Props) {
  const initial = await initialData(searchParams);
  const article = initial.articles?.find(item => item.id === initial.articleId) ?? initial.articles?.[0];
  const lesson = initial.lessonId ? initial.lessons?.find(item => item.id === initial.lessonId || item.legacyIds?.includes(initial.lessonId ?? '')) : undefined;
  return {
    title: initial.page === 'expressions' ? 'Natural English · 영어 학습' : initial.page === 'verb-patterns' ? '동사 패턴 · 영어 학습' : article?.title || lesson?.title ? `${article?.title || lesson?.title} · 영어 학습` : '영어 학습',
    description: initial.page === 'expressions' ? '자연스러운 영어 표현 비교와 설명, 한국어 해석이 있는 상황별 대화 듣기' : initial.page === 'verb-patterns' ? 'to부정사·동명사·동사원형의 쓰임과 예문을 비교하고 듣는 학습 자료' : (article?.kr_title || article?.sentences[0]?.en || lesson?.description.join(' ') || '영어 대화·문장·뉴스 학습').slice(0, 160),
  };
}
export default async function Page({ searchParams }: Props) {
  return <Client initial={await initialData(searchParams)} />;
}
