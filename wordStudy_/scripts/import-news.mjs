import { readFile } from 'node:fs/promises';
import { importNews, listNews } from '../server/news.ts';
import { parseNews } from '../shared/news.ts';
import { pool } from '../server/store.ts';
import assert from 'node:assert/strict';
try {
  const [mode, path] = process.argv.slice(2);
  if (!['import', 'verify'].includes(mode) || !path) throw Error('사용법: node --experimental-transform-types scripts/import-news.mjs import|verify 기사.json');
  const articles = parseNews(JSON.parse(await readFile(path, 'utf8')));
  if (mode === 'import') console.log(await importNews(articles));
  else {
    const actual = await listNews();
    const byId = new Map(actual.map(article => [article.id, article]));
    assert.deepEqual(articles.map(article => byId.get(article.id)), articles);
    console.log(`PASS: ${articles.length}개 기사와 ${articles.reduce((sum, article) => sum + article.sentences.length, 0)}개 문장·메타데이터·순서 일치`);
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { await pool.end(); }
