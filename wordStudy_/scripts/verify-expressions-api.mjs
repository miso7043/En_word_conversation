// 반드시 별도 검증 DB를 생성한다. 기존 학습 DB/볼륨은 변경하지 않는다.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
const connection = new URL(process.env.DATABASE_URL), admin = new pg.Pool({connectionString:connection.href});
const name = `expressions_verify_${Date.now()}`, old = await mkdtemp(join(tmpdir(),'expressions-migrations-'));
let pool;
await admin.query(`CREATE DATABASE ${name}`);
try {
  connection.pathname = `/${name}`; process.env.DATABASE_URL = connection.href;
  Object.assign(process.env,{PUBLIC_ORIGIN:'http://localhost:43889',APP_BASE_PATH:'',SESSION_SECRET:'expressions-fixture-secret-32-characters',ADMIN_USERNAME:'fixture',ADMIN_PASSWORD_HASH:'test-only'});
  const store = await import('../server/store.ts'); pool = store.pool;
  const {migrate} = await import('drizzle-orm/node-postgres/migrator');
  const journal = JSON.parse(await readFile('drizzle/meta/_journal.json','utf8'));
  journal.entries = journal.entries.filter(entry => entry.idx < 10);
  await mkdir(join(old,'meta')); await writeFile(join(old,'meta/_journal.json'),JSON.stringify(journal));
  for (const entry of journal.entries) await copyFile(`drizzle/${entry.tag}.sql`,join(old,`${entry.tag}.sql`));
  await migrate(store.db,{migrationsFolder:old});
  for (const kind of ['dialogue','news','verb-pattern']) await pool.query(`INSERT INTO learning_events(user_id,event_id,kind,material_id,material_title,sentence_count,method,source,time_basis) VALUES ('existing-user',$1,$2,'existing-material','Preserve me',1,'single','live','client_completion')`,[randomUUID(),kind]);
  const before = (await pool.query('SELECT * FROM learning_events ORDER BY kind')).rows;
  await migrate(store.db,{migrationsFolder:'drizzle'}); await migrate(store.db,{migrationsFolder:'drizzle'});
  assert.deepEqual((await pool.query('SELECT * FROM learning_events ORDER BY kind')).rows,before);
  for (const token of ['a','b']) await pool.query("INSERT INTO auth_sessions(id,user_id,csrf,expires_at) VALUES($1,$2,'fixture-csrf',now()+interval '1 hour')",[createHash('sha256').update(process.env.SESSION_SECRET).update(token).digest('hex'),`learner-${token}`]);
  const {apiRouter} = await import('../server/api.ts');
  async function request(path,method='GET',body,token='a',csrf=true) {
    const response=await apiRouter.handle(new Request(process.env.PUBLIC_ORIGIN+'/api/'+path,{method,headers:{'content-type':'application/json',origin:process.env.PUBLIC_ORIGIN,...(token?{cookie:`ws_session=${token}`} : {}),...(csrf?{'x-csrf-token':'fixture-csrf'}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})}));
    return {status:response.status,data:await response.json()};
  }
  const publicData=await request('expressions','GET',undefined,''); assert.equal(publicData.status,200); assert.equal(publicData.data.length,7);
  const item=publicData.data[0].items[0];
  const event={kind:'expression',id:item.id,version:item.version,sentenceCount:29,eventId:randomUUID(),completedAt:new Date().toISOString(),method:'mixed'};
  assert.equal((await request('study-completions','POST',event,'')).status,401);
  assert.equal((await request('study-completions','POST',event,'a',false)).status,403);
  for (const patch of [{version:'old'},{sentenceCount:25},{sentenceCount:28}]) assert.equal((await request('study-completions','POST',{...event,...patch})).status,409);
  assert.equal((await request('study-completions','POST',{...event,id:'missing-expression'})).status,404);
  const repeated=await Promise.all([request('study-completions','POST',event),request('study-completions','POST',event)]);
  assert(repeated.every(r=>r.status===200&&r.data.studyCount===1));
  assert.equal((await request('study-completions','POST',event)).data.studyCount,1);
  assert.equal((await request('study-completions','POST',{...event,id:'expression-2'})).status,409);
  assert.equal((await request('study-completions','POST',{...event,eventId:randomUUID()})).data.studyCount,2);
  assert.equal((await request('study-completions','POST',event,'b')).data.studyCount,1);
  assert.equal((await request('study-records','GET',undefined,'a')).data.find(r=>r.kind==='expression').studyCount,2);
  assert.equal((await request('study-records','GET',undefined,'b')).data.find(r=>r.kind==='expression').studyCount,1);
  assert.equal((await pool.query("SELECT count(*) FROM learning_events WHERE user_id='existing-user'")).rows[0].count,'3');
  console.log('PASS: 공개 표현 API, 인증·CSRF, 서버 자료/버전/필수 구간 수 검증, 동시/응답 유실 재전송 중복 제외, 계정별 집계, 마이그레이션 재실행·기존 3종 이력 보존');
} finally {
  await pool?.end(); await admin.query(`DROP DATABASE ${name}`); await admin.end(); await rm(old,{recursive:true,force:true});
}
