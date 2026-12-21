import { visibleLessonSql } from './lesson-policy.ts';
import { nounForms } from '../shared/word-forms.ts';
import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { NewsArticle } from '../shared/news.ts';
import { parseNews, newsRevisionContent } from '../shared/news.ts';
import { pool } from './store.ts';

const vocabularySelect = `COALESCE((SELECT json_agg(json_build_object('word',v.word,'description',v.description,'lesson_id',v.lesson_id) ORDER BY v.position)
  FROM news_vocabulary v WHERE v.article_id=a.id),'[]'::json) AS vocabulary`;

async function saveVocabulary(client: PoolClient, article: NewsArticle, owner?: string) {
  // 일반 자료 등록과도 직렬화하여 같은 단어의 중복 생성을 막는다.
  await client.query("SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'))");
  await client.query('DELETE FROM news_vocabulary WHERE article_id=$1', [article.id]);
  owner ||= (await client.query("SELECT owner_user_id FROM personalization_migrations WHERE id='google-personal-lessons-v1'")).rows[0]?.owner_user_id;
  for (const [position, item] of (article.vocabulary ?? []).entries()) {
    const existing = await client.query(`SELECT l.id FROM lessons l
      WHERE wordstudy_word_key(l.title)=ANY($1::text[]) AND ${visibleLessonSql('l', '$3')}
      ORDER BY l.is_default DESC,EXISTS(SELECT 1 FROM lines WHERE lesson_id=l.id) DESC,(wordstudy_word_key(l.title)=wordstudy_word_key($2)) DESC,l.id LIMIT 1`, [nounForms(item.word), item.word, owner ?? null]);
    let id = existing.rows[0]?.id;
    while (!id) {
      const hash = randomUUID();
      const inserted = await client.query(`INSERT INTO lessons(id,title,date,description,owner_user_id,source_name) VALUES($1,$2,now(),$3,$4,$1)
        ON CONFLICT DO NOTHING RETURNING id`, [`news-vocabulary-${hash}.json`, item.word, item.description ? [item.description] : [], owner ?? null]);
      id = inserted.rows[0]?.id;
      if (id) await client.query('DELETE FROM deleted_lessons WHERE id=$1', [id]);
    }
    await client.query(`INSERT INTO news_vocabulary(article_id,position,word,description,lesson_id) VALUES($1,$2,$3,$4,$5)`,
      [article.id, position, item.word, item.description, id]);
  }
}

const visibleVocabularySelect = `COALESCE((SELECT json_agg(json_build_object('word',v.word,'description',v.description,'lesson_id',
  (SELECT l.id FROM lessons l WHERE ${visibleLessonSql('l', '$1')} AND
    (l.id=v.lesson_id OR wordstudy_word_key(l.title)=wordstudy_word_key(v.word))
    ORDER BY l.is_default DESC,(l.id=v.lesson_id) DESC,(l.owner_user_id=$1) DESC NULLS LAST,l.id LIMIT 1)) ORDER BY v.position)
  FROM news_vocabulary v WHERE v.article_id=a.id),'[]'::json) AS vocabulary`;

export async function listNews(user = ''): Promise<NewsArticle[]> {
  const { rows } = await pool.query(`SELECT a.id,a.title,a.kr_title,a.publisher,a.published_date,a.source_url,a.source_label,a.summary,${visibleVocabularySelect},
    COALESCE((SELECT json_agg(json_build_object('en',s.en,'ko',s.ko) ORDER BY s.position)
    FROM news_sentences s WHERE s.article_id=a.id),'[]'::json) AS sentences
    FROM news_articles a ORDER BY a.ordinal DESC,a.id`, [user]);
  return rows.length ? parseNews(rows) : [];
}

export async function importNews(value: unknown, owner?: string) {
  const articles = parseNews(value);
  const client = await pool.connect();
  let added = 0;
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('wordstudy-news-import'))");
    const { rows } = await client.query('SELECT COALESCE(MAX(ordinal),-1)+1 AS next FROM news_articles');
    let ordinal = rows[0].next;
    for (const article of articles) {
      const result = await client.query(`INSERT INTO news_articles
        (id,ordinal,title,kr_title,publisher,published_date,source_url,source_label,summary)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING RETURNING id`,
        [article.id, ordinal, article.title, article.kr_title, article.publisher, article.published_date, article.source_url, article.source_label, JSON.stringify(article.summary ?? {})]);
      if (!result.rowCount) continue;
      ordinal++; added++;
      for (const [position, sentence] of article.sentences.entries()) {
        await client.query('INSERT INTO news_sentences (article_id,position,en,ko) VALUES ($1,$2,$3,$4)', [article.id,position,sentence.en,sentence.ko]);
      }
      await saveVocabulary(client, article, owner);
    }
    await client.query('COMMIT');
    return { added, skipped: articles.length - added };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

export class NewsEditConflictError extends Error {}
export class NewsEditValidationError extends Error {}
export function newsRevision(article: NewsArticle) {
  return createHash('sha256').update(newsRevisionContent(article)).digest('hex');
}

export async function deleteNews(id: string, expectedRevision: string): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '5s'");
    const { rows } = await client.query(`SELECT id,title,kr_title,publisher,published_date,source_url,source_label,summary,${vocabularySelect}
      FROM news_articles a WHERE id=$1 FOR UPDATE`, [id]);
    if (!rows.length) { await client.query('ROLLBACK'); return false; }
    const sentences = await client.query('SELECT en,ko FROM news_sentences WHERE article_id=$1 ORDER BY position FOR UPDATE', [id]);
    if (newsRevision({ ...rows[0], sentences: sentences.rows }) !== expectedRevision) {
      throw new NewsEditConflictError('다른 수정이 반영되어 삭제하지 못했습니다. 목록을 새로고침한 뒤 다시 확인해 주세요.');
    }
    // 외래 키의 ON DELETE CASCADE로 해당 기사의 본문만 함께 삭제한다.
    await client.query('DELETE FROM news_articles WHERE id=$1', [id]);
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '55P03') {
      throw new NewsEditConflictError('다른 작업에서 기사를 수정 중입니다. 잠시 후 다시 삭제해 주세요.');
    }
    throw error;
  } finally { client.release(); }
}

// 기사 행과 문장을 함께 잠그고 원본을 비교해 동시 편집의 덮어쓰기를 막는다.
export async function updateNews(id: string, expectedRevision: string, article: NewsArticle, owner?: string): Promise<NewsArticle | null> {
  article = parseNews([article])[0];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '5s'");
    const { rows } = await client.query(`SELECT id,title,kr_title,publisher,published_date,source_url,source_label,summary,${vocabularySelect}
      FROM news_articles a WHERE id=$1 FOR UPDATE`, [id]);
    if (!rows.length) { await client.query('ROLLBACK'); return null; }
    const sentences = await client.query('SELECT position,en,ko FROM news_sentences WHERE article_id=$1 ORDER BY position FOR UPDATE', [id]);
    const current = parseNews([{ ...rows[0], sentences: sentences.rows.map(({ en, ko }) => ({ en, ko })) }])[0];
    if (newsRevision(current) !== expectedRevision) {
      throw new NewsEditConflictError('다른 수정이 반영되어 저장하지 못했습니다. 입력한 내용을 복사해 둔 뒤 목록에서 기사를 다시 열어 주세요.');
    }
    if (article.id !== id || article.sentences.length !== current.sentences.length) {
      throw new NewsEditValidationError('기사 ID와 학습 구간 수는 수정할 수 없습니다. 텍스트만 수정해 주세요.');
    }
    await client.query(`UPDATE news_articles SET title=$2,kr_title=$3,publisher=$4,published_date=$5,source_url=$6,source_label=$7,summary=$8 WHERE id=$1`,
      [article.id, article.title, article.kr_title, article.publisher, article.published_date, article.source_url, article.source_label, JSON.stringify(article.summary ?? {})]);
    for (const [index, sentence] of article.sentences.entries()) {
      await client.query('UPDATE news_sentences SET en=$3,ko=$4 WHERE article_id=$1 AND position=$2',
        [article.id, sentences.rows[index].position, sentence.en, sentence.ko]);
    }
    await saveVocabulary(client, article, owner);
    const linked = await client.query(`SELECT ${vocabularySelect} FROM news_articles a WHERE a.id=$1`, [id]);
    article = parseNews([{ ...article, vocabulary: linked.rows[0].vocabulary }])[0];
    await client.query('COMMIT');
    return article;
  } catch (error) {
    await client.query('ROLLBACK');
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '55P03') {
      throw new NewsEditConflictError('다른 작업에서 기사를 수정 중입니다. 입력 내용은 유지되니 잠시 후 다시 저장해 주세요.');
    }
    throw error;
  } finally { client.release(); }
}
