import { createHash } from 'node:crypto';
import type { NewsArticle } from '../shared/news.ts';
import { parseNews } from '../shared/news.ts';
import { pool } from './store.ts';

export async function listNews(): Promise<NewsArticle[]> {
  const { rows } = await pool.query(`SELECT a.id,a.title,a.kr_title,a.publisher,a.published_date,a.source_url,a.source_label,a.summary,a.vocabulary,
    COALESCE((SELECT json_agg(json_build_object('en',s.en,'ko',s.ko) ORDER BY s.position)
    FROM news_sentences s WHERE s.article_id=a.id),'[]'::json) AS sentences
    FROM news_articles a ORDER BY a.ordinal DESC,a.id`);
  return rows.length ? parseNews(rows) : [];
}

export async function importNews(value: unknown) {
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
        (id,ordinal,title,kr_title,publisher,published_date,source_url,source_label,summary,vocabulary)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING RETURNING id`,
        [article.id, ordinal, article.title, article.kr_title, article.publisher, article.published_date, article.source_url, article.source_label, JSON.stringify(article.summary ?? {}), JSON.stringify(article.vocabulary ?? [])]);
      if (!result.rowCount) continue;
      ordinal++; added++;
      for (const [position, sentence] of article.sentences.entries()) {
        await client.query('INSERT INTO news_sentences (article_id,position,en,ko) VALUES ($1,$2,$3,$4)', [article.id,position,sentence.en,sentence.ko]);
      }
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
  return createHash('sha256').update(JSON.stringify(parseNews([article])[0])).digest('hex');
}

export async function deleteNews(id: string, expectedRevision: string): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '5s'");
    const { rows } = await client.query(`SELECT id,title,kr_title,publisher,published_date,source_url,source_label,summary,vocabulary
      FROM news_articles WHERE id=$1 FOR UPDATE`, [id]);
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
export async function updateNews(id: string, expectedRevision: string, article: NewsArticle): Promise<NewsArticle | null> {
  article = parseNews([article])[0];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '5s'");
    const { rows } = await client.query(`SELECT id,title,kr_title,publisher,published_date,source_url,source_label,summary,vocabulary
      FROM news_articles WHERE id=$1 FOR UPDATE`, [id]);
    if (!rows.length) { await client.query('ROLLBACK'); return null; }
    const sentences = await client.query('SELECT position,en,ko FROM news_sentences WHERE article_id=$1 ORDER BY position FOR UPDATE', [id]);
    const current = parseNews([{ ...rows[0], sentences: sentences.rows.map(({ en, ko }) => ({ en, ko })) }])[0];
    if (newsRevision(current) !== expectedRevision) {
      throw new NewsEditConflictError('다른 수정이 반영되어 저장하지 못했습니다. 입력한 내용을 복사해 둔 뒤 목록에서 기사를 다시 열어 주세요.');
    }
    if (article.id !== id || article.sentences.length !== current.sentences.length) {
      throw new NewsEditValidationError('기사 ID와 학습 구간 수는 수정할 수 없습니다. 텍스트만 수정해 주세요.');
    }
    await client.query(`UPDATE news_articles SET title=$2,kr_title=$3,publisher=$4,published_date=$5,source_url=$6,source_label=$7,summary=$8,vocabulary=$9 WHERE id=$1`,
      [article.id, article.title, article.kr_title, article.publisher, article.published_date, article.source_url, article.source_label, JSON.stringify(article.summary ?? {}), JSON.stringify(article.vocabulary ?? [])]);
    for (const [index, sentence] of article.sentences.entries()) {
      await client.query('UPDATE news_sentences SET en=$3,ko=$4 WHERE article_id=$1 AND position=$2',
        [article.id, sentences.rows[index].position, sentence.en, sentence.ko]);
    }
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
