// 반드시 별도 임시 DB를 만들고 삭제한다. 기존 DB의 자료·볼륨은 수정하지 않는다.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, mkdtemp, mkdir, copyFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
const connection = new URL(process.env.DATABASE_URL);
const admin = new pg.Pool({ connectionString: connection.href });
const database = `verb_patterns_verify_${Date.now()}`;
let pool;
await admin.query(`CREATE DATABASE ${database}`);
const oldDir = await mkdtemp(join(tmpdir(),'verb-old-migrations-'));
try {
  connection.pathname = `/${database}`; process.env.DATABASE_URL = connection.href;
  process.env.APP_BASE_PATH = ''; process.env.PUBLIC_ORIGIN = 'http://localhost:43889';
  process.env.ADMIN_USERNAME = 'verb-admin'; process.env.ADMIN_PASSWORD_HASH = 'test-only';
  process.env.SESSION_SECRET = 'verb-pattern-verification-secret-at-least-32';
  // 동사 자료 편집은 기존 뉴스 가져오기 기능의 ENABLE_IMPORT 설정과 독립적이다.
  process.env.ENABLE_IMPORT = '0';
  const store = await import('../server/store.ts'); pool = store.pool;
  const { migrate } = await import('drizzle-orm/node-postgres/migrator');
  const journal = JSON.parse(await readFile('drizzle/meta/_journal.json','utf8'));
  journal.entries = journal.entries.filter(e => e.idx < 8);
  await mkdir(join(oldDir,'meta'));
  await writeFile(join(oldDir,'meta/_journal.json'),JSON.stringify(journal));
  for (const e of journal.entries) await copyFile(`drizzle/${e.tag}.sql`,join(oldDir,`${e.tag}.sql`));
  await migrate(store.db,{migrationsFolder:oldDir});
  await pool.query("INSERT INTO lessons(id,title,description,study_count,memorized) VALUES ('preserve','기존 자료',ARRAY['설명'],7,true)");
  await pool.query("INSERT INTO progress(user_id,lesson_id,position) VALUES ('existing-user','preserve',0)");
  await pool.query("INSERT INTO news_articles(id,ordinal,title,kr_title) VALUES ('preserve-news',0,'Existing news','기존 뉴스')");
  const before = {};
  for (const table of ['lessons','progress','news_articles']) before[table] = (await pool.query(`SELECT * FROM ${table}`)).rows;
  await migrate(store.db,{migrationsFolder:'drizzle'});
  for (const table of Object.keys(before)) assert.deepEqual((await pool.query(`SELECT * FROM ${table}`)).rows,before[table]);
  const { apiRouter } = await import('../server/api.ts');
  const seed = JSON.parse(await readFile('verb-patterns/initial.json','utf8')).items;
  const token = 'verb-fixture-token', csrf = 'verb-fixture-csrf';
  const digest = createHash('sha256').update(process.env.SESSION_SECRET).update(token).digest('hex');
  await pool.query("INSERT INTO auth_sessions(id,user_id,csrf,expires_at) VALUES ($1,'local:verb-admin',$2,now()+interval '1 hour')",[digest,csrf]);
  async function request(path='', method='GET', body, mode='admin') {
    const headers = { 'content-type':'application/json',origin:process.env.PUBLIC_ORIGIN };
    if (mode !== 'anonymous') headers.cookie = `ws_session=${token}`;
    if (mode !== 'no-csrf') headers['x-csrf-token'] = csrf;
    const response = await apiRouter.handle(new Request(`${process.env.PUBLIC_ORIGIN}/api/verb-patterns${path}`,{method,headers,...(body === undefined ? {} : {body:JSON.stringify(body)})}));
    return {status:response.status,data:await response.json()};
  }
  let result = await request('', 'GET', undefined, 'anonymous');
  assert.equal(result.status,200); assert.equal(result.data.length,150);
  for (const source of seed) {
    const saved = result.data.find(item => item.id === source.id);
    const {revision,...content} = saved;
    assert.match(revision,/^[a-f0-9-]{36}$/); assert.deepEqual(content,source);
  }
  const original=result.data[0];
  assert.equal((await request('','POST',{item:original},'anonymous')).status,401);
  assert.equal((await request('','POST',{item:original},'no-csrf')).status,403);
  await pool.query("UPDATE auth_sessions SET user_id='ordinary-user' WHERE id=$1",[digest]);
  for (const [method,path] of [['POST',''],['PUT',`/${original.id}`],['DELETE',`/${original.id}`]]) assert.equal((await request(path,method,{item:original,expectedRevision:original.revision})).status,403);
  await pool.query("UPDATE auth_sessions SET user_id='local:verb-admin' WHERE id=$1",[digest]);
  for (const [method,path] of [['PUT',`/${original.id}`],['DELETE',`/${original.id}`]]) {
    assert.equal((await request(path,method,{item:original,expectedRevision:original.revision},'anonymous')).status,401);
    assert.equal((await request(path,method,{item:original,expectedRevision:original.revision},'no-csrf')).status,403);
  }
  assert.equal((await request('','POST',{item:{...original,category:'invalid'}})).status,400);
  result=await request('','POST',{item:{...original,verb:'Admin new entry'}}); assert.equal(result.status,201);
  let added=result.data;
  assert.equal((await request(`/${added.id}`,'PUT',{item:{...added,verb:''},expectedRevision:added.revision})).status,400);
  result=await request(`/${added.id}`,'PUT',{item:{...added,verb:'Admin changed entry'},expectedRevision:added.revision});assert.equal(result.status,200);
  assert.notEqual(result.data.revision,added.revision);
  assert.equal((await request(`/${added.id}`,'PUT',{item:added,expectedRevision:added.revision})).status,409);
  assert.equal((await request(`/${added.id}`,'DELETE',{expectedRevision:added.revision})).status,409);
  added=result.data;
  // 같은 버전으로 동시 저장하면 정확히 한 요청만 성공한다.
  const concurrent = await Promise.all(['A','B'].map(verb => request(`/${added.id}`,'PUT',{item:{...added,verb},expectedRevision:added.revision})));
  assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
  added=concurrent.find(r=>r.status===200).data;
  assert.equal((await request(`/${added.id}`,'DELETE',{expectedRevision:added.revision})).status,200);
  assert.equal((await request(`/${added.id}`,'DELETE',{expectedRevision:added.revision})).status,409);
  result=await request(`/${original.id}`,'PUT',{item:{...original,meaning:'관리자가 바꾼 뜻'},expectedRevision:original.revision});assert.equal(result.status,200);
  const deleted=seed.at(-1), savedDeleted=(await request()).data.find(i=>i.id===deleted.id);
  assert.equal((await request(`/${deleted.id}`,'DELETE',{expectedRevision:savedDeleted.revision})).status,200);
  await migrate(store.db,{migrationsFolder:'drizzle'});
  const after=(await request()).data;
  assert.equal(after.length,149); assert.equal(after.find(i=>i.id===original.id).meaning,'관리자가 바꾼 뜻'); assert(!after.some(i=>i.id===deleted.id));
  assert.equal((await pool.query('SELECT count(*) FROM verb_pattern_imports')).rows[0].count,'1');
  for (const table of Object.keys(before)) assert.deepEqual((await pool.query(`SELECT * FROM ${table}`)).rows,before[table]);
  console.log('PASS: 기존 자료·진도 보존, 최초 이관 150개 전체 대조, 공개 조회, 관리자 CRUD, 미인증·비관리자·CSRF 거부, 검증 오류, 동시 수정·삭제 충돌, 재이관 시 수정·삭제 보존');
} finally {
  await pool?.end();
  await admin.query(`DROP DATABASE ${database} WITH (FORCE)`); await admin.end();
  await rm(oldDir,{recursive:true,force:true});
}
