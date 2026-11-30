import type { NewsArticle } from '../shared/news.ts';
import { parseNews } from '../shared/news.ts';
import { pool } from './store.ts';

export async function listNews(): Promise<NewsArticle[]> {
  const { rows } = await pool.query(`SELECT a.id,a.title,a.heading,a.subtitle,a.publisher,a.published_date,a.source_url,a.source_label,
    COALESCE((SELECT json_agg(json_build_object('en',s.en,'ko',s.ko) ORDER BY s.position)
    FROM news_sentences s WHERE s.article_id=a.id),'[]'::json) AS sentences
    FROM news_articles a ORDER BY a.ordinal DESC,a.id`);
  return rows;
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
        (id,ordinal,title,heading,subtitle,publisher,published_date,source_url,source_label)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING RETURNING id`,
        [article.id, ordinal, article.title, article.heading, article.subtitle, article.publisher, article.published_date, article.source_url, article.source_label]);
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
