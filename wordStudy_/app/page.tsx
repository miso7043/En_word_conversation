import Client from './client';
import { loadPublicStudy } from '../server/public-study';
import type { StudyPage } from '../src/types';
export const dynamic = 'force-dynamic';
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] ?? '' : value ?? '';
async function initialData(searchParams: Props['searchParams']) {
  const query = await searchParams;
  const tab = first(query.tab);
  const page: StudyPage = tab === 'news' || tab === 'sentences' ? tab : 'dialogues';
  return loadPublicStudy(page, first(query.lesson), first(query.article));
}
export async function generateMetadata({ searchParams }: Props) {
  const initial = await initialData(searchParams);
  const article = initial.articles?.find(item => item.id === initial.articleId) ?? initial.articles?.[0];
  const lesson = initial.lessons?.find(item => item.id === initial.lessonId) ?? initial.lessons?.[0];
  return {
    title: `${article?.heading || article?.title || lesson?.title || '영어 학습'} · 영어 학습`,
    description: (article?.subtitle || article?.sentences[0]?.en || lesson?.description.join(' ') || '영어 대화·문장·뉴스 학습').slice(0, 160),
  };
}
export default async function Page({ searchParams }: Props) {
  return <Client initial={await initialData(searchParams)} />;
}
