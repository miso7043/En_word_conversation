// 운영 DB를 수정하지 않고 별도 임시 DB에서 뉴스 이관을 검증한다.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import pg from 'pg';
import { createHash } from 'node:crypto';
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const database = `news_verify_${Date.now()}`;
const connection = new URL(process.env.DATABASE_URL); connection.pathname = `/${database}`;
let pool;
await admin.query(`CREATE DATABASE ${database}`);
try {
  process.env.DATABASE_URL = connection.href;
  const store = await import('../server/store.ts'); pool = store.pool;
  const { migrate } = await import('drizzle-orm/node-postgres/migrator');
  const { mkdtemp, mkdir, writeFile, copyFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const oldMigrations = await mkdtemp(join(tmpdir(), 'news-old-'));
  try {
    await mkdir(join(oldMigrations, 'meta'));
    const journal = JSON.parse(await readFile('drizzle/meta/_journal.json', 'utf8'));
    journal.entries = journal.entries.filter(entry => entry.idx < 5);
    await writeFile(join(oldMigrations, 'meta/_journal.json'), JSON.stringify(journal));
    for (const entry of journal.entries) await copyFile(`drizzle/${entry.tag}.sql`, join(oldMigrations, `${entry.tag}.sql`));
    await migrate(store.db, { migrationsFolder: oldMigrations });
    await pool.query(`INSERT INTO news_articles(id,ordinal,title,heading,subtitle) VALUES
      ('upgrade-test',0,'The AI Resource Drain','Different reading heading','English subtitle'),
      ('upgrade-custom',1,'Custom title','Custom heading','사용자 부제')`);
    await pool.query("INSERT INTO news_sentences(article_id,position,en,ko) VALUES ('upgrade-test',0,'Keep this sentence.','본문 유지')");
    await migrate(store.db, { migrationsFolder: 'drizzle' });
    const upgraded = (await pool.query('SELECT id,title,kr_title,ordinal FROM news_articles ORDER BY ordinal')).rows;
    assert.deepEqual(upgraded, [
      {id:'upgrade-test',title:'The AI Resource Drain',kr_title:'AI 자원 고갈',ordinal:0},
      {id:'upgrade-custom',title:'Custom title',kr_title:'사용자 부제',ordinal:1},
    ]);
    assert.equal((await pool.query('SELECT en FROM news_sentences')).rows[0].en, 'Keep this sentence.');
    const columns = (await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name='news_articles'")).rows.map(row=>row.column_name);
    assert(columns.includes('kr_title') && !columns.includes('heading') && !columns.includes('subtitle'));
    await migrate(store.db, { migrationsFolder: 'drizzle' });
    assert.deepEqual((await pool.query('SELECT id,title,kr_title,ordinal FROM news_articles ORDER BY ordinal')).rows, upgraded);
    await pool.query('DELETE FROM news_articles');
    console.log('PASS: 기존 DB 이관·제목/본문/순서 보존·제목 해석 보완·기존 열 삭제·재시작 이관 중복 없음');
  } finally { await rm(oldMigrations, {recursive:true,force:true}); }
  const { importNews, listNews, updateNews, deleteNews, newsRevision, NewsEditConflictError } = await import('../server/news.ts');
  const { parseNews } = await import('../shared/news.ts');
  // 뉴스 복수형을 단수형 대화로 업데이트: 단어별 확인, 확인 전 보존, 연결·학습 상태 보존.
  for (const [title, plural] of [['fluctuation', 'fluctuations'], ['valuation', 'valuations'], ['company', 'companies'], ['box', 'boxes']]) {
    const article = { id: `noun-${title}`, title: '명사 연결 검증', sentences: [{ en: 'Test.', ko: '검증' }], vocabulary: [{ word: plural }] };
    await importNews([article]);
    const before = (await listNews()).find(item => item.id === article.id);
    const id = before.vocabulary[0].lesson_id;
    await pool.query('UPDATE lessons SET study_count=7,memorized=true WHERE id=$1', [id]);
    const lesson = { id: `${title}.json`, title, description: ['설명'], conversations: [{ title: '새 대화', description: [], lines: [{speaker:'A',text:'Test.'}] }] };
    const prompt = await store.importLesson(lesson, 'update');
    assert.equal(prompt.status, 'confirmation_required');
    assert.equal(prompt.id, id);
    assert.equal((await listNews()).find(item => item.id === article.id).vocabulary[0].word, plural);
    assert.equal((await pool.query('SELECT count(*) FROM lines WHERE lesson_id=$1',[id])).rows[0].count,'0');
    const updated = await store.importLesson(lesson, 'update', {id, revision:prompt.existing.revision});
    assert.equal(updated.status, 'updated');
    assert.deepEqual((await pool.query('SELECT study_count,memorized FROM lessons WHERE id=$1',[id])).rows[0], {study_count:7,memorized:true});
    const after = (await listNews()).find(item => item.id === article.id);
    assert.equal(after.vocabulary[0].word, title);
    assert.equal(after.vocabulary[0].lesson_id, id);
    assert.equal((await store.importLesson(lesson, 'update')).status, 'unchanged');
    await pool.query('DELETE FROM news_articles WHERE id=$1', [article.id]);
    await pool.query('DELETE FROM lessons WHERE id=$1', [id]);
  }
  console.log('PASS: 단수·복수 뉴스 단어별 업데이트 확인, 확인 전 보존, 뉴스 연결·학습 상태 유지');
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
  await assert.rejects(deleteNews(newest.id, '0'.repeat(64)), NewsEditConflictError);
  assert.deepEqual(await listNews(), newestFirst);
  await pool.query('CREATE TRIGGER reject_news_delete BEFORE DELETE ON news_sentences FOR EACH ROW EXECUTE FUNCTION reject_news_test()');
  await assert.rejects(deleteNews(newest.id, newsRevision(newest)), /rollback test/);
  assert.deepEqual(await listNews(), newestFirst);
  await pool.query('DROP TRIGGER reject_news_delete ON news_sentences');
  process.env.ENABLE_IMPORT = '1';
  process.env.ADMIN_USERNAME = 'news-delete-test';
  process.env.ADMIN_PASSWORD_HASH = 'test-only';
  process.env.SESSION_SECRET = 'news-delete-test-secret-at-least-32-characters';
  process.env.PUBLIC_ORIGIN = 'http://localhost:43871';
  process.env.APP_BASE_PATH = '';
  const { apiRouter } = await import('../server/api.ts');
  for (const [token, user] of [['admin-test', 'local:news-delete-test'], ['user-test', 'ordinary-user']]) {
    const hash = createHash('sha256').update(process.env.SESSION_SECRET).update(token).digest('hex');
    await pool.query("INSERT INTO auth_sessions(id,user_id,csrf,expires_at) VALUES ($1,$2,'test-csrf',now()+interval '1 hour')", [hash, user]);
  }
  const requestDelete = (token, revision = newsRevision(newest), extra = {}) => apiRouter.handle(new Request(`http://localhost:43871/api/news/articles/${newest.id}`, {
    method: 'DELETE', headers: { 'content-type': 'application/json', origin: 'http://localhost:43871',
      cookie: `ws_session=${token}`, 'x-csrf-token': 'test-csrf', ...extra }, body: JSON.stringify({ expectedRevision: revision }),
  }));
  assert.equal((await requestDelete('')).status, 401);
  assert.equal((await requestDelete('user-test')).status, 403);
  assert.equal((await requestDelete('admin-test', undefined, { 'x-csrf-token': 'wrong' })).status, 403);
  assert.equal((await requestDelete('admin-test', undefined, { origin: 'https://other.example' })).status, 403);
  assert.equal((await requestDelete('admin-test', 'invalid')).status, 400);
  assert.equal((await requestDelete('admin-test', '0'.repeat(64))).status, 409);
  assert.deepEqual(await listNews(), newestFirst);
  assert.equal((await requestDelete('admin-test')).status, 200);
  assert.equal((await pool.query('SELECT count(*) FROM news_sentences WHERE article_id=$1', [newest.id])).rows[0].count, '0');
  assert.deepEqual(await listNews(), newestFirst.slice(1));
  assert.equal((await requestDelete('admin-test')).status, 404);
  console.log('PASS: 뉴스 삭제 관리자·CSRF·Origin 검사, 원본 충돌, 본문 동시 삭제·다른 기사 보존, 삭제 실패 전체 롤백, 없는 기사 404');
} finally {
  await pool?.end();
  await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);
  await admin.end();
}
