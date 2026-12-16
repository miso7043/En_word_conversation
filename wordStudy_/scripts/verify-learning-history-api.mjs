// 기존 DB는 읽거나 수정하지 않고 별도 임시 DB에서 검증한다.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import pg from 'pg';
const connection=new URL(process.env.DATABASE_URL),admin=new pg.Pool({connectionString:connection.href});
const name=`history_verify_${Date.now()}`,old=await mkdtemp(join(tmpdir(),'history-old-'));
let pool;
await admin.query(`CREATE DATABASE ${name}`);
try{
 connection.pathname=`/${name}`;process.env.DATABASE_URL=connection.href;
 Object.assign(process.env,{ADMIN_USERNAME:'history-admin',ADMIN_PASSWORD_HASH:'test-only',SESSION_SECRET:'history-fixture-secret-32-characters-or-more',PUBLIC_ORIGIN:'http://localhost:43889',APP_BASE_PATH:'',ENABLE_IMPORT:'1'});
 const store=await import('../server/store.ts');pool=store.pool;
 const {migrate}=await import('drizzle-orm/node-postgres/migrator');
 const journal=JSON.parse(await readFile('drizzle/meta/_journal.json','utf8'));journal.entries=journal.entries.filter(e=>e.idx<9);
 await mkdir(join(old,'meta'));await writeFile(join(old,'meta/_journal.json'),JSON.stringify(journal));
 for(const e of journal.entries)await copyFile(`drizzle/${e.tag}.sql`,join(old,`${e.tag}.sql`));
 await migrate(store.db,{migrationsFolder:old});
 const {parseLesson}=await import('../shared/lesson.ts');
 for(const id of ['legacy-a','legacy-b','zero'])await store.importLesson(parseLesson(`${id}.json`,{title:id,conversations:[{lines:[{speaker:'A',text:'First.'},{speaker:'B',text:'Second.'}]}]},0),'skip');
 await pool.query("UPDATE lessons SET study_count=CASE id WHEN 'legacy-a.json' THEN 4 WHEN 'legacy-b.json' THEN 3 ELSE 0 END");
 await pool.query("INSERT INTO study_completions(event_id,lesson_id,completed_at) VALUES ($1,'legacy-a.json','2026-12-01T01:00:00Z'),($2,'legacy-a.json','2026-12-02T02:00:00Z'),($3,'zero.json','2026-12-03T03:00:00Z')",[randomUUID(),randomUUID(),randomUUID()]);
 await pool.query("INSERT INTO progress(user_id,lesson_id,position) VALUES ('old-user','legacy-a.json',1)");
 const before=(await pool.query('SELECT * FROM lessons ORDER BY id')).rows;
 await migrate(store.db,{migrationsFolder:'drizzle'});
 const {importLegacyLearning,studySummaries}=await import('../server/learning-history.ts');
 await Promise.all([importLegacyLearning(),importLegacyLearning()]);
 assert.deepEqual((await pool.query('SELECT * FROM lessons ORDER BY id')).rows,before);
 assert.equal((await pool.query('SELECT count(*) FROM study_completions')).rows[0].count,'3');
 assert.equal((await pool.query("SELECT position FROM progress WHERE user_id='old-user'")).rows[0].position,1);
 const legacy=(await pool.query('SELECT user_id,material_id,completed_at,source,time_basis FROM learning_events ORDER BY material_id')).rows;
 assert.equal(legacy.length,7);assert(legacy.every(r=>r.user_id==='local:history-admin'&&r.source==='legacy'));
 assert(legacy.filter(r=>r.material_id==='legacy-a.json').every(r=>r.completed_at.toISOString()==='2026-12-02T02:00:00.000Z'&&r.time_basis==='last_material_completion'));
 assert(legacy.filter(r=>r.material_id==='legacy-b.json').every(r=>r.completed_at.toISOString()==='2026-12-03T03:00:00.000Z'&&r.time_basis==='latest_global_completion'));
 assert.equal((await pool.query('SELECT count(*) FROM learning_history_imports')).rows[0].count,'1');
 const {importNews}=await import('../server/news.ts');
 await importNews([{id:'news-fixture',title:'News fixture',sentences:[{en:'News one.',ko:'하나'},{en:'News two.',ko:'둘'}]}]);
 const card=(await pool.query('SELECT id,revision,usages FROM verb_patterns ORDER BY ordinal LIMIT 1')).rows[0];
 for(const [token,user]of [['admin','local:history-admin'],['ordinary','learner-b']]){
  const digest=createHash('sha256').update(process.env.SESSION_SECRET).update(token).digest('hex');
  await pool.query("INSERT INTO auth_sessions(id,user_id,csrf,expires_at)VALUES($1,$2,'fixture-csrf',now()+interval '1 hour')",[digest,user]);
 }
 const {apiRouter}=await import('../server/api.ts');
 async function request(path,method='GET',body,token='admin',csrf=true){
  const response=await apiRouter.handle(new Request(process.env.PUBLIC_ORIGIN+'/api/'+path,{method,headers:{'content-type':'application/json',origin:process.env.PUBLIC_ORIGIN,...(token?{cookie:`ws_session=${token}`} : {}),...(csrf?{'x-csrf-token':'fixture-csrf'}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})}));
  return{status:response.status,data:await response.json()};
 }
 const lesson=(await store.listLessons()).find(l=>l.id==='legacy-a.json');
 const event={kind:'dialogue',id:lesson.id,version:lesson.revision,sentenceCount:2,eventId:randomUUID(),completedAt:'2026-12-16T00:01:02.000Z',method:'single'};
 assert.equal((await request('study-records','GET',undefined,'')).status,401);
 assert.equal((await request('study-completions','POST',event,'')).status,401);
 assert.equal((await request('study-completions','POST',event,'admin',false)).status,403);
 assert.equal((await request('study-completions','POST',{...event,kind:'invalid'})).status,400);
 assert.equal((await request('study-completions','POST',{...event,completedAt:'2999-01-01T00:00:00Z'})).status,400);
 assert.equal((await request('study-completions','POST',{...event,sentenceCount:999})).status,409);
 assert.equal((await request('study-completions','POST',{...event,version:'stale'})).status,409);
 const same=await Promise.all([request('study-completions','POST',event),request('study-completions','POST',event)]);assert(same.every(r=>r.status===200&&r.data.studyCount===5));
 assert.equal((await request('study-completions','POST',{...event,userId:'local:history-admin'},'ordinary')).data.studyCount,1);
 assert.equal((await request('study-completions','POST',{...event,id:'missing',eventId:randomUUID()})).status,404);
 assert.equal((await request('study-completions','POST',{...event,id:'legacy-b.json'})).status,409);
 const news={...event,kind:'news',id:'news-fixture',version:JSON.stringify(['News one.','News two.']),eventId:randomUUID(),method:'mixed'};
 assert.equal((await request('study-completions','POST',news,'ordinary')).data.studyCount,1);
 const verb={...event,kind:'verb-pattern',id:card.id,version:card.revision,eventId:randomUUID(),sentenceCount:card.usages.flatMap(u=>u.examples).length,method:'continuous'};
 assert.equal((await request('study-completions','POST',verb,'ordinary')).data.studyCount,1);
 const summaries=(await request('study-records','GET',undefined,'ordinary')).data;assert.equal(summaries.length,3);assert(summaries.every(s=>s.studyCount===1&&s.lastStudiedAt===event.completedAt));
 const ordinaryLessons=(await request('lessons','GET',undefined,'ordinary')).data;
 assert.equal(ordinaryLessons.find(l=>l.id===lesson.id).studyCount,1);assert(!ordinaryLessons.some(l=>'memorized'in l));
 const publicLessons=(await request('lessons','GET',undefined,'')).data;assert(publicLessons.every(l=>!('studyCount'in l)));
 const saved=(await pool.query("SELECT * FROM learning_events WHERE source='live'")).rows;
 assert.equal(saved.length,4);assert(saved.every(r=>r.completed_at.toISOString()===event.completedAt&&r.recorded_at instanceof Date&&r.time_basis==='client_completion'&&r.material_title));
 await pool.query('DELETE FROM lessons WHERE id=$1',[lesson.id]);await pool.query("DELETE FROM news_articles WHERE id='news-fixture'");await pool.query('DELETE FROM verb_patterns WHERE id=$1',[card.id]);
 assert.equal((await studySummaries('learner-b')).length,3);
 assert.equal((await request('study-completions','POST',verb,'ordinary')).data.studyCount,1,'삭제 후에도 완료 이벤트 재전송을 중복 집계하지 않는다');
 await importLegacyLearning('another-user');await migrate(store.db,{migrationsFolder:'drizzle'});assert.equal((await pool.query('SELECT count(*) FROM learning_events')).rows[0].count,'11');
 console.log('PASS: 기존 4회를 마지막 시각으로 4건 복원·기록 없는 자료는 전체 최신 시각·관리자 귀속·기존 자료/진도/원기록 보존·재이관 방지·일반 사용자별 기록·인증/CSRF·동시/중복 전송 방지·3종 자료·시각/버전/문장 수/방법·삭제 후 통계 보존');
}finally{await pool?.end();await admin.query(`DROP DATABASE ${name} WITH(FORCE)`);await admin.end();await rm(old,{recursive:true,force:true});}
