export type NewsArticle = {
  id: string; title: string; kr_title: string;
  publisher: string; published_date: string; source_url: string; source_label: string;
  summary?: Record<string, string>;
  vocabulary?: { word: string; description: string; lesson_id: string | null }[];
  sentences: { en: string; ko: string }[];
};

export function parseNews(value: unknown): NewsArticle[] {
  if (value && typeof value === 'object' && !Array.isArray(value)) value = [value];
  if (!Array.isArray(value) || !value.length) throw new Error('비어 있지 않은 기사 배열이 필요합니다.');
  const ids = new Set<string>();
  return value.map(item => {
    if (!item || typeof item !== 'object') throw new Error('잘못된 기사입니다.');
    let article = item as Record<string, unknown>;
    if (Array.isArray(article.article)) article = {
      ...article, id: article.id || `news-${encodeURIComponent(String(article.title || '').trim())}`,
      kr_title: article.title_ko ?? '', source_url: article.link ?? '',
      sentences: article.article.map((line: { sentence: string; translation: string }) => ({ en: line.sentence, ko: line.translation })),
    };
    const summary: Record<string, string> = {};
    if (article.summary != null) {
      if (typeof article.summary !== 'object' || Array.isArray(article.summary)) throw new Error('잘못된 summary');
      for (const key of ['Who', 'When', 'Where', 'What', 'Why', 'How']) {
        const text = (article.summary as Record<string, unknown>)[key];
        if (text != null && typeof text !== 'string') throw new Error('잘못된 summary 값');
        if (typeof text === 'string') summary[key] = text;
      }
    }
    if (article.vocabulary != null && !Array.isArray(article.vocabulary)) throw new Error('잘못된 vocabulary');
    const vocabulary = ((article.vocabulary ?? []) as Record<string, unknown>[]).map(word => {
      if (!word || typeof word.word !== 'string' || !word.word.trim()) throw new Error('잘못된 vocabulary 단어');
      const description = word.description ?? word.meaning_in_context ?? '';
      if (typeof description !== 'string') throw new Error('잘못된 vocabulary 설명');
      if (word.lesson_id != null && typeof word.lesson_id !== 'string') throw new Error('잘못된 vocabulary 자료 ID');
      return { word: word.word.trim(), description, lesson_id: typeof word.lesson_id === 'string' ? word.lesson_id : null };
    });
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
      id, title: string('title', true), kr_title: string('kr_title'),
      publisher: string('publisher'), published_date: string('published_date'),
      source_url: string('source_url'), source_label: string('source_label'),
      ...(Object.keys(summary).length ? { summary } : {}),
      ...(vocabulary.length ? { vocabulary } : {}),
      sentences: article.sentences.map(sentence => {
        if (!sentence || typeof sentence.en !== 'string' || !sentence.en.trim() || typeof sentence.ko !== 'string' || !sentence.ko.trim()) throw new Error('영문과 해석이 모두 필요합니다.');
        return { en: sentence.en, ko: sentence.ko };
      }),
    };
  });
}

// 대화 링크는 사용자별로 달라진다. 기사 편집 충돌은 공통 기사 내용으로 비교한다.
export function newsRevisionContent(article: NewsArticle) {
  const normalized = parseNews([article])[0];
  return JSON.stringify({ ...normalized, vocabulary: normalized.vocabulary?.map(word => ({ ...word, lesson_id: null })) });
}
