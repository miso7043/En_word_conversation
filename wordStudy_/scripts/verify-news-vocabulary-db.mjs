// 별도 임시 DB만 수정한다. 운영 DATABASE_URL은 임시 DB 생성·삭제에만 사용한다.
import assert from 'node:assert/strict';
import pg from 'pg';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,readFile,writeFile,copyFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const admin=new pg.Pool({connectionString:process.env.DATABASE_URL});
const name=`vocabulary_verify_${Date.now()}`;
const url=new URL(process.env.DATABASE_URL);url.pathname=`/${name}`;
let pool;
await admin.query(`CREATE DATABASE ${name}`);
try {
 process.env.DATABASE_URL=url.href;
 const store=await import('../server/store.ts');pool=store.pool;
 const {migrate}=await import('drizzle-orm/node-postgres/migrator');
 const dir=await mkdtemp(join(tmpdir(),'vocabulary-migrations-'));
 try {
  await mkdir(join(dir,'meta'));
  const journal=JSON.parse(await readFile('drizzle/meta/_journal.json','utf8'));
  journal.entries=journal.entries.filter(e=>e.idx<7);
  await writeFile(join(dir,'meta/_journal.json'),JSON.stringify(journal));
  for(const e of journal.entries) await copyFile(`drizzle/${e.tag}.sql`,join(dir,`${e.tag}.sql`));
  await migrate(store.db,{migrationsFolder:dir});
 } finally {await rm(dir,{recursive:true,force:true});}
 await pool.query("INSERT INTO lessons(id,title,description,revision) VALUES('existing.json','Celestial',ARRAY['기존 설명'],'old-revision')");
 await pool.query("INSERT INTO conversations(lesson_id,ordinal,title,description) VALUES('existing.json',0,'Existing',ARRAY[]::text[])");
 await pool.query("INSERT INTO lines(lesson_id,conversation_ordinal,ordinal,speaker,text) VALUES('existing.json',0,0,'A','Keep me.')");
 await pool.query(`INSERT INTO news_articles(id,ordinal,title,vocabulary) VALUES('legacy',0,'Legacy',$1)`,[JSON.stringify([{word:'celestial',meaning_in_context:'천체의'},{word:'dormant',meaning_in_context:'휴면'}])]);
 await pool.query("INSERT INTO news_sentences(article_id,position,en,ko) VALUES('legacy',0,'News.','뉴스.')");
 await migrate(store.db,{migrationsFolder:'drizzle'});
 const {importNews,listNews,updateNews,deleteNews,newsRevision}=await import('../server/news.ts');
 const {parseLesson}=await import('../shared/lesson.ts');
 let legacy=(await listNews())[0];
 assert.equal(legacy.vocabulary[0].lesson_id,'existing.json');
 assert(legacy.vocabulary[1].lesson_id);
 assert.equal((await store.listLessons()).length,2);
 assert.equal((await store.listLessons()).find(l=>l.id==='existing.json').conversations[0].lines[0].text,'Keep me.');
 assert.deepEqual((await store.listLessons()).find(l=>l.id==='existing.json').description,['기존 설명']);
 const raw={title:'New',article:[{sentence:'New news.',translation:'새 뉴스.'}],vocabulary:[{word:' CELESTIAL ',description:'다른 문맥'},{word:'dormant'},{word:'new-word',description:'새 단어'}]};
 assert.deepEqual(await importNews(raw),{added:1,skipped:0});
 const article=(await listNews())[0];
 assert.equal(article.vocabulary[0].lesson_id,'existing.json');
 assert.equal(article.vocabulary[1].lesson_id,legacy.vocabulary[1].lesson_id);
 assert.equal((await store.listLessons()).length,3);
 assert.deepEqual(await importNews(raw),{added:0,skipped:1});
 await importNews({...raw,title:'Another',vocabulary:[{word:'new_word'}]});
 assert.equal((await store.listLessons()).length,3);
 const updated=await updateNews(article.id,newsRevision(article),{...article,title:'Updated'});
 assert.deepEqual(updated.vocabulary,article.vocabulary);
 // 일반 자료 등록과의 동시 중복도 같은 잠금으로 처리한다.
 await Promise.all([importNews({...raw,title:'Concurrent one',vocabulary:[{word:'concurrent'}]}),importNews({...raw,title:'Concurrent two',vocabulary:[{word:'Concurrent'}]})]);
 assert.equal((await store.listLessons()).filter(l=>l.title.toLowerCase()==='concurrent').length,1);
 await assert.rejects(store.deleteLesson('existing.json','stale'),store.LessonDeleteConflictError);
 await pool.query("INSERT INTO progress(user_id,lesson_id,position) VALUES('test','existing.json',0)");
 assert.equal(await store.deleteLesson('existing.json','old-revision'),true);
 assert.equal((await pool.query("SELECT count(*) FROM lines WHERE lesson_id='existing.json'")).rows[0].count,'0');
 assert.equal((await pool.query("SELECT count(*) FROM progress WHERE lesson_id='existing.json'")).rows[0].count,'0');
 assert.equal((await listNews()).find(a=>a.id==='legacy').vocabulary[0].lesson_id,null);
 assert.equal((await pool.query("SELECT count(*) FROM deleted_lessons WHERE id='existing.json'")).rows[0].count,'1');
 assert.equal(await store.deleteLesson('existing.json','old-revision'),false);
 // 재시작 초기화에서도 삭제된 seed를 되살리지 않는다.
 const seedDir=await mkdtemp(join(tmpdir(),'deleted-seed-'));
 const before=process.cwd();
 try {
  await mkdir(join(seedDir,'seed'));
  await symlink(join(before,'drizzle'),join(seedDir,'drizzle'),'dir');
  await writeFile(join(seedDir,'seed/existing.json'),JSON.stringify({title:'Celestial',conversations:[]}));
  process.chdir(seedDir);
  const {initialize}=await import('../server/initialize.ts');await initialize();
  assert(!(await store.listLessons()).some(l=>l.id==='existing.json'));
 } finally {process.chdir(before);await rm(seedDir,{recursive:true,force:true});}
 const restored=parseLesson('existing.json',{title:'Celestial'},Date.now());
 assert.deepEqual(restored.conversations,[]);
 await store.importLesson(restored,'update');
 assert.equal((await pool.query("SELECT count(*) FROM deleted_lessons WHERE id='existing.json'")).rows[0].count,'0');
 // 단어 등록 실패 시 기사와 새 학습 자료도 남기지 않는다.
 await pool.query(`CREATE FUNCTION reject_vocabulary() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'rollback vocabulary'; END $$`);
 await pool.query('CREATE TRIGGER reject_vocabulary BEFORE INSERT ON news_vocabulary FOR EACH ROW EXECUTE FUNCTION reject_vocabulary()');
 await assert.rejects(importNews({...raw,title:'Rollback',vocabulary:[{word:'rollbackword'}]}),/rollback vocabulary/);
 assert.equal((await store.listLessons()).filter(l=>l.title==='rollbackword').length,0);
 assert(!(await listNews()).some(a=>a.title==='Rollback'));
 await pool.query('DROP TRIGGER reject_vocabulary ON news_vocabulary');
 assert.equal(await deleteNews(updated.id,newsRevision((await listNews()).find(a=>a.id===updated.id))),true);
 assert((await store.listLessons()).some(l=>l.title==='new-word'));
 // 삭제 API 권한·CSRF·Origin·원본 충돌과 실제 삭제를 확인한다.
 process.env.ENABLE_IMPORT='1';process.env.ADMIN_USERNAME='vocabulary-test';
 process.env.ADMIN_PASSWORD_HASH='test-only';process.env.SESSION_SECRET='vocabulary-test-secret-at-least-32-characters';
 process.env.PUBLIC_ORIGIN='http://localhost:43871';process.env.APP_BASE_PATH='';
 const {apiRouter}=await import('../server/api.ts');
 for(const [token,user] of [['admin-test','local:vocabulary-test'],['user-test','ordinary-user']]) {
  const hash=createHash('sha256').update(process.env.SESSION_SECRET).update(token).digest('hex');
  await pool.query("INSERT INTO auth_sessions(id,user_id,csrf,expires_at) VALUES($1,$2,'test-csrf',now()+interval '1 hour')",[hash,user]);
 }
 const current=(await store.listLessons()).find(l=>l.id==='existing.json');
 const requestDelete=(token,revision=current.revision,extra={})=>apiRouter.handle(new Request('http://localhost:43871/api/lessons/existing.json',{
  method:'DELETE',headers:{'content-type':'application/json',origin:'http://localhost:43871',cookie:`ws_session=${token}`,'x-csrf-token':'test-csrf',...extra},body:JSON.stringify({expectedRevision:revision}),
 }));
 assert.equal((await requestDelete('')).status,401);
 assert.equal((await requestDelete('user-test')).status,403);
 assert.equal((await requestDelete('admin-test',undefined,{'x-csrf-token':'wrong'})).status,403);
 assert.equal((await requestDelete('admin-test',undefined,{origin:'https://other.example'})).status,403);
 assert.equal((await requestDelete('admin-test','invalid')).status,400);
 assert.equal((await requestDelete('admin-test','0'.repeat(64))).status,409);
 assert.equal((await requestDelete('admin-test')).status,200);
 assert.equal((await requestDelete('admin-test')).status,404);
 await migrate(store.db,{migrationsFolder:'drizzle'});
 console.log('PASS: 기존 형식 이관·기존 단어/대화 보존·ID 재사용·설명 생략·동시 등록·수정 보존·삭제 충돌/연결 해제/진도 삭제·재등록·실패 롤백');
} finally {
 if(pool) await pool.end();
 await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
 await admin.end();
}
