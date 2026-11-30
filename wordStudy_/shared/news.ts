export type NewsArticle = {
  id: string; title: string; heading: string; subtitle: string;
  publisher: string; published_date: string; source_url: string; source_label: string;
  sentences: { en: string; ko: string }[];
};

export function parseNews(value: unknown): NewsArticle[] {
  if (!Array.isArray(value) || !value.length) throw new Error('비어 있지 않은 기사 배열이 필요합니다.');
  const ids = new Set<string>();
  return value.map(item => {
    if (!item || typeof item !== 'object') throw new Error('잘못된 기사입니다.');
    const article = item as Record<string, unknown>;
    const string = (key: string, required = false) => {
      const field = article[key] ?? '';
      if (typeof field !== 'string' || (required && !field.trim())) throw new Error(`잘못된 기사 필드: ${key}`);
      return field;
    };
    const id = string('id', true);
    if (ids.has(id)) throw new Error(`중복 기사 ID: ${id}`);
    ids.add(id);
    if (!Array.isArray(article.sentences) || !article.sentences.length) throw new Error('기사 문장이 필요합니다.');
    return {
      id, title: string('title', true), heading: string('heading'), subtitle: string('subtitle'),
      publisher: string('publisher'), published_date: string('published_date'),
      source_url: string('source_url'), source_label: string('source_label'),
      sentences: article.sentences.map(sentence => {
        if (!sentence || typeof sentence.en !== 'string' || !sentence.en.trim() || typeof sentence.ko !== 'string' || !sentence.ko.trim()) throw new Error('영문과 해석이 모두 필요합니다.');
        return { en: sentence.en, ko: sentence.ko };
      }),
    };
  });
}
