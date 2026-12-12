// 별도 임시 DB만 수정하며 종료 시 삭제한다.
import assert from 'node:assert/strict';
import pg from 'pg';
import {createHash} from 'node:crypto';
const admin=new pg.Pool({connectionString:process.env.DATABASE_URL});
const name=`lesson_edit_verify_${Date.now()}`;
const connection=new URL(process.env.DATABASE_URL);connection.pathname=`/${name}`;
let pool;
await admin.query(`CREATE DATABASE ${name}`);
try {
 process.env.DATABASE_URL=connection.href;
 process.env.ENABLE_IMPORT='1';process.env.ADMIN_USERNAME='edit-test';process.env.ADMIN_PASSWORD_HASH='test-only';
 process.env.SESSION_SECRET='lesson-edit-test-secret-at-least-32-characters';process.env.PUBLIC_ORIGIN='http://localhost:43871';process.env.APP_BASE_PATH='';
 const store=await import('../server/store.ts');pool=store.pool;
 const {migrate}=await import('drizzle-orm/node-postgres/migrator');await migrate(store.db,{migrationsFolder:'drizzle'});
 const {importNews,listNews}=await import('../server/news.ts');
 await importNews({title:'Example',article:[{sentence:'An observatory.',translation:'관측소.'}],vocabulary:[{word:'observatory'}]});
 let article=(await listNews())[0];const id=article.vocabulary[0].lesson_id;
 const target=()=>store.listLessons().then(items=>items.find(item=>item.id===id));
 await pool.query('UPDATE lessons SET memorized=true,study_count=7 WHERE id=$1',[id]);
 await pool.query("INSERT INTO progress(user_id,lesson_id,position) VALUES('learner',$1,0)",[id]);
 const before=await target();
 const {apiRouter}=await import('../server/api.ts');
 for(const [token,user] of [['admin','local:edit-test'],['ordinary','ordinary-user']]) {
  const hash=createHash('sha256').update(process.env.SESSION_SECRET).update(token).digest('hex');
  await pool.query("INSERT INTO auth_sessions(id,user_id,csrf,expires_at) VALUES($1,$2,'test-csrf',now()+interval '1 hour')",[hash,user]);
 }
 const edit=(text,revision=before.revision,token='admin',headers={},targetId=id)=>apiRouter.handle(new Request(`http://localhost:43871/api/lessons/${encodeURIComponent(targetId)}`,{method:'PUT',headers:{'content-type':'application/json',origin:'http://localhost:43871',cookie:`ws_session=${token}`,'x-csrf-token':'test-csrf',...headers},body:JSON.stringify({text,expectedRevision:revision})}));
 const data={title:'observatory',description:['관측소 설명'],conversations:[{title:'Visit',lines:[{speaker:'A',text:'First.'},{speaker:'B',text:'Keep this.'}]}]};
 const text=JSON.stringify(data);
 assert.equal((await edit(text,undefined,'')).status,401);
 assert.equal((await edit(text,undefined,'ordinary')).status,403);
 assert.equal((await edit(text,undefined,'admin',{'x-csrf-token':'wrong'})).status,403);
 assert.equal((await edit(text,undefined,'admin',{origin:'https://other.example'})).status,403);
 for(const invalid of ['{','[]','{"title":""}','{"title":"x","conversations":{}}','{"title":"x","conversations":[{"lines":[{"speaker":"A","text":""}]}]}']) {
  const response=await edit(invalid);assert.equal(response.status,400);assert((await response.json()).message);
  assert.deepEqual(await target(),before);
 }
 assert.equal((await edit(text,'0'.repeat(64))).status,409);
 const response=await edit(text);assert.equal(response.status,200);const result=await response.json();
 let saved=await target();assert.equal(result.revision,saved.revision);
 assert.equal(saved.id,id);assert.deepEqual(saved.description,data.description);assert.equal(saved.conversations[0].lines.length,2);
 assert.equal(saved.studyCount,7);assert.equal(saved.memorized,true);assert.equal(saved.date,before.date);
 assert.equal((await listNews())[0].vocabulary[0].lesson_id,id);
 assert.equal((await edit(text,before.revision)).status,409); // 같은 본문이어도 오래된 원본으로 덮어쓰지 않는다.
 await pool.query("UPDATE progress SET position=1 WHERE lesson_id=$1",[id]);
 const moved={...data,conversations:[{title:'Visit',lines:[{speaker:'B',text:'Keep this.'},{speaker:'A',text:'First.'}]}]};
 assert.equal((await edit(JSON.stringify(moved),saved.revision)).status,200);
 assert.equal((await pool.query('SELECT position FROM progress WHERE lesson_id=$1',[id])).rows[0].position,0);
 saved=await target();
 const missing=await edit(text,saved.revision,'admin',{},'missing.json');assert.equal(missing.status,409);assert.equal((await store.listLessons()).length,1);
 await pool.query(`CREATE FUNCTION reject_edit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'rollback edit'; END $$`);
 await pool.query('CREATE TRIGGER reject_edit BEFORE INSERT ON lines FOR EACH ROW EXECUTE FUNCTION reject_edit()');
 assert.equal((await edit(text,saved.revision)).status,500);assert.deepEqual(await target(),saved);
 await pool.query('DROP TRIGGER reject_edit ON lines');
 assert.equal((await edit('{"title":"observatory"}',saved.revision)).status,200);
 saved=await target();assert.deepEqual(saved.conversations,[]);assert.equal(saved.studyCount,7);
 assert.equal((await pool.query('SELECT position FROM progress WHERE lesson_id=$1',[id])).rows[0].position,0);
 console.log('PASS: JSON 편집 API 권한·CSRF·Origin·오류 시 무변경·ID/뉴스 링크/횟수/암기/날짜 보존·진도 보정·원본 충돌·삭제 자료 재생성 차단·실패 롤백');
} finally {if(pool) await pool.end();await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);await admin.end();}
