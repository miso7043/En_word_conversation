// 운영 DB를 수정하지 않고 별도 임시 DB에서 뉴스 이관을 검증한다.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import pg from 'pg';
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const database = `news_verify_${Date.now()}`;
const connection = new URL(process.env.DATABASE_URL); connection.pathname = `/${database}`;
let pool;
await admin.query(`CREATE DATABASE ${database}`);
try {
  process.env.DATABASE_URL = connection.href;
  const store = await import('../server/store.ts'); pool = store.pool;
  const { migrate } = await import('drizzle-orm/node-postgres/migrator');
  await migrate(store.db, { migrationsFolder: 'drizzle' });
  const { importNews, listNews, updateNews, newsRevision, NewsEditConflictError } = await import('../server/news.ts');
  const { parseNews } = await import('../shared/news.ts');
  const raw = JSON.parse(await readFile('news/source/articles.json', 'utf8'));
  const articles = parseNews(raw);
  const newestFirst = [...articles].reverse();
  assert.deepEqual(await importNews(raw), { added: 3, skipped: 0 });
  assert.deepEqual(await listNews(), newestFirst);
  assert.deepEqual(await importNews(raw), { added: 0, skipped: 3 });
  const edited = structuredClone(raw); edited[0].title = '덮어쓰면 안 되는 제목'; edited[0].sentences[0].en = 'Changed';
  await importNews(edited); assert.deepEqual(await listNews(), newestFirst);
  await assert.rejects(importNews([...raw, {id:'invalid',title:'invalid',sentences:[{en:'',ko:''}]}]));
  assert.deepEqual(await listNews(), newestFirst);
  const newest = {...articles[0],id:'newest-import',published_date:'2000-01-01'};
  assert.deepEqual(await importNews([newest]), {added:1,skipped:0});
  newestFirst.unshift(newest);
  assert.deepEqual(await listNews(), newestFirst);
  await importNews([articles[0]]);
  assert.deepEqual(await listNews(), newestFirst); // 재업로드는 등록 순서를 바꾸지 않는다.
  await pool.query(`CREATE FUNCTION reject_news_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'rollback test'; END $$`);
  await pool.query('CREATE TRIGGER reject_news_test BEFORE INSERT ON news_sentences FOR EACH ROW EXECUTE FUNCTION reject_news_test()');
  await assert.rejects(importNews([{...raw[0],id:'rollback-test'}]), /rollback test/);
  assert.equal((await pool.query("SELECT count(*) FROM news_articles WHERE id='rollback-test'")).rows[0].count, '0');
  assert.deepEqual(await listNews(), newestFirst);
  await pool.query('CREATE TRIGGER reject_news_update BEFORE UPDATE ON news_sentences FOR EACH ROW WHEN (NEW.position=1) EXECUTE FUNCTION reject_news_test()');
  const editAttempt=structuredClone(newest); editAttempt.title='Must roll back'; editAttempt.sentences[0]={en:'Changed first.',ko:'수정 해석'};
  await assert.rejects(updateNews(newest.id,newsRevision(newest),editAttempt), /rollback test/);
  assert.deepEqual(await listNews(),newestFirst);
  await pool.query('DROP TRIGGER reject_news_update ON news_sentences');
  const blocker=await pool.connect();
  try {
    await blocker.query('BEGIN');
    await blocker.query('SELECT id FROM news_articles WHERE id=$1 FOR UPDATE',[newest.id]);
    await assert.rejects(updateNews(newest.id,newsRevision(newest),editAttempt),NewsEditConflictError);
  } finally { await blocker.query('ROLLBACK'); blocker.release(); }
  assert.deepEqual(await listNews(),newestFirst);
  console.log('PASS: 뉴스 수정 중간 실패 시 제목·앞선 문장까지 전체 롤백, 수동 DB 편집 잠금 대기 제한');
  const verification = spawnSync(process.execPath, ['--experimental-transform-types','scripts/import-news.mjs','verify','news/source/articles.json'], { encoding:'utf8', env:process.env });
  assert.equal(verification.status, 0, verification.stderr);
  console.log('PASS: 기사·문장·메타데이터·문장 순서 일치, 최근 등록 우선·재업로드 순서 보존, 재이관 중복 없음, 기존 수정 보존, 실패 시 전체 롤백, CLI 검증');
} finally {
  await pool?.end();
  await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);
  await admin.end();
}
