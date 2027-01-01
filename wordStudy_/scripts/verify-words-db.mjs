// 운영 DB를 읽지 않고 명시한 검증 서버에 일회용 DB를 생성한다.
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,mkdir,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import pg from 'pg';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {lessonCategories} from '../shared/lesson-category.ts';
if(!process.env.WORDS_TEST_DATABASE_URL)throw Error('WORDS_TEST_DATABASE_URL이 필요합니다.');
const admin=new pg.Pool({connectionString:process.env.WORDS_TEST_DATABASE_URL});
const database=`manual_category_verify_${Date.now()}`,temp=await mkdtemp(join(tmpdir(),'manual-category-'));
let pool;
await admin.query(`CREATE DATABASE ${database}`);
try{
 const url=new URL(process.env.WORDS_TEST_DATABASE_URL);url.pathname=`/${database}`;process.env.DATABASE_URL=url.href;
 const config=join(temp,'access.json');await writeFile(config,JSON.stringify({adminGoogleIds:['admin']}));process.env.ACCESS_CONFIG=config;
 const store=await import('../server/store.ts');pool=store.pool;
 const {migrate}=await import('drizzle-orm/node-postgres/migrator');
 const journal=JSON.parse(await readFile('drizzle/meta/_journal.json','utf8'));
 const old=join(temp,'old');await mkdir(join(old,'meta'),{recursive:true});
 const oldJournal={...journal,entries:journal.entries.filter(e=>e.idx<18)};
 await writeFile(join(old,'meta/_journal.json'),JSON.stringify(oldJournal));
 for(const e of oldJournal.entries)await copyFile(`drizzle/${e.tag}.sql`,join(old,`${e.tag}.sql`));
 await migrate(store.db,{migrationsFolder:old});
 // 실제 직전 스키마에 word/collocation과 모든 학습 상태를 만든다.
 for(const [id,title] of [['old-word','holistic'],['old-collocation','end up']]){
  await pool.query("INSERT INTO lessons(id,title,description,revision,owner_user_id,source_name,study_count,memorized,tags,level,date) VALUES($1,$2,ARRAY['Keep content'],'old-version','admin',$1,7,true,ARRAY['keep'],'B2','2026-12-01')",[id,title]);
  await pool.query('INSERT INTO conversations(lesson_id,ordinal,description) VALUES($1,0,$2)',[id,[]]);
  await pool.query("INSERT INTO lines(lesson_id,conversation_ordinal,ordinal,speaker,text) VALUES($1,0,0,'A','Keep sentence.')",[id]);
  await pool.query("INSERT INTO progress(user_id,lesson_id,position) VALUES('admin',$1,0)",[id]);
  await pool.query("INSERT INTO personal_memory(user_id,lesson_id,memorized,stage,checked_at,next_review_at) VALUES('admin',$1,true,2,'2026-12-01','2026-12-15')",[id]);
  await pool.query("INSERT INTO learning_events(user_id,event_id,kind,material_id,material_title,material_version,sentence_count,method,source,time_basis) VALUES('admin',gen_random_uuid(),'dialogue',$1,$2,'old-version',1,'single','live','client_completion')",[id,title]);
  await pool.query('INSERT INTO study_completions(event_id,lesson_id) VALUES(gen_random_uuid(),$1)',[id]);
 }
 await pool.query("INSERT INTO news_articles(id,ordinal,title) VALUES('news',0,'News')");
 await pool.query("INSERT INTO news_vocabulary(article_id,position,word,lesson_id) VALUES('news',0,'end up','old-collocation')");
 await pool.query("INSERT INTO lesson_redirects VALUES('legacy-collocation','old-collocation')");
 const tables=['words','collocation','lesson_ids','lessons','conversations','lines','progress','personal_memory','learning_events','study_completions','news_vocabulary','lesson_redirects'];
 async function snapshot(){const result={};for(const t of tables)result[t]=(await pool.query(`SELECT (to_jsonb(x)-'category'-'material_category')::text AS value FROM ${t} x ORDER BY value`)).rows;return result;}
 const before=await snapshot();
 // 보존 검사 실패 시 스키마까지 원자적으로 되돌아가는지 확인한다.
 const migration=await readFile('drizzle/0018_manual_material_categories.sql','utf8');
 const client=await pool.connect();try{
  await client.query('BEGIN');
  const damaged=migration.replace('DO $$\nDECLARE item record; value text;',()=>"UPDATE lessons SET revision='tampered' WHERE id='old-word';\nDO $$\nDECLARE item record; value text;");
  assert.notEqual(damaged,migration);await assert.rejects(client.query(damaged),/보존 검사 불일치/);
 }finally{await client.query('ROLLBACK');client.release();}
 assert.deepEqual(await snapshot(),before);
 await migrate(store.db,{migrationsFolder:'drizzle'});assert.deepEqual(await snapshot(),before);
 await migrate(store.db,{migrationsFolder:'drizzle'});assert.deepEqual(await snapshot(),before);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM idiom')).rows[0].n,0);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM proverb')).rows[0].n,0);
 assert.equal((await pool.query("SELECT to_regprocedure('wordstudy_lesson_category(text,text[])') AS fn")).rows[0].fn,null);
 let listed=await store.listLessons('admin');assert.equal(listed.find(x=>x.id==='old-word').category,'word');assert.equal(listed.find(x=>x.id==='old-collocation').category,'collocation');
 assert.equal((await pool.query("SELECT material_category FROM learning_events WHERE material_id='old-collocation'")).rows[0].material_category,'collocation');
 const personal=await import('../server/personal-lessons.ts');
 const untouched=(await pool.query("SELECT to_jsonb(x)-'category' AS data FROM lessons x WHERE id='old-collocation'")).rows;
 await personal.changeLessonCategory('admin','old-collocation','idiom','old-version','collocation');
 assert.deepEqual((await pool.query("SELECT to_jsonb(x)-'category' AS data FROM lessons x WHERE id='old-collocation'")).rows,untouched,'분류만 변경 시 날짜·원문·버전 전체 유지');
 await assert.rejects(personal.changeLessonCategory('admin','old-collocation','proverb','old-version','collocation'),/분류가 변경/);
 await assert.rejects(personal.changeLessonCategory('other','old-collocation','word','old-version','idiom'),personal.LessonAccessError);
 await personal.changeLessonCategory('admin','old-collocation','collocation','old-version','idiom');
 const {recordLearning,studySummaries}=await import('../server/learning-history.ts');
 const {changeMemory,dashboardEvents}=await import('../server/dashboard.ts');
 const base=(id,title,category)=>({id,title,category,date:null,position:0,description:['숙어: 자동 분류 금지'],conversations:[{description:[],lines:[{speaker:'A',text:'Example sentence.'}]}]});
 // 생략하면 제목이 숙어·속담이어도 word. 네 분류는 입력값만 따른다.
 const noCategory=await personal.importPersonalLesson('admin',base('default.json','give or take',undefined));
 assert.equal((await store.listLessons('admin')).find(x=>x.id===noCategory.id).category,'word');
 for(const category of lessonCategories){
  const source=base(`new-${category}.json`,`Manual ${category}`,category);
  const added=await personal.importPersonalLesson('admin',source);assert.equal(added.status,'added');
  const table=category==='word'?'words':category;
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE id=$1`,[added.id])).rows[0].n,1);
 }
 // 분류만 바꾸면 버전·진도·기억·횟수는 유지한다.
 const id='old-collocation';await changeMemory('admin',id,'on');
 const protectedBefore=(await pool.query('SELECT * FROM personal_memory WHERE lesson_id=$1',[id])).rows;
 const current=(await store.listLessons('admin')).find(x=>x.id===id);
 const revision=store.contentHash(current);
 await pool.query('UPDATE lessons SET revision=$2 WHERE id=$1',[id,revision]);
 let changed={...current,category:'idiom'};
 const moved=await personal.importPersonalLesson('admin',changed,'update',{id,revision},true);assert.equal(moved.status,'updated');assert.equal(moved.revision,revision);
 assert.equal((await pool.query('SELECT id FROM idiom WHERE id=$1',[id])).rowCount,1);
 assert.deepEqual((await pool.query('SELECT * FROM personal_memory WHERE lesson_id=$1',[id])).rows,protectedBefore);
 assert.equal((await studySummaries('admin')).find(x=>x.id===id).studyCount,1);
 // 같은 내용에서 분류만 바꾸는 파일 재등록도 확인 후 적용된다.
 const proposal=await personal.importPersonalLesson('admin',{...changed,id:current.sourceName,category:'proverb'});
 assert.equal(proposal.status,'confirmation_required');
 await personal.importPersonalLesson('admin',{...changed,id:current.sourceName,category:'proverb'},'update',{id,revision});
 assert.equal((await pool.query('SELECT id FROM proverb WHERE id=$1',[id])).rowCount,1);
 assert.equal((await pool.query('SELECT lesson_id FROM news_vocabulary')).rows[0].lesson_id,id);
 // 종류를 생략한 기존 수정 경로는 현재 종류를 유지한다.
 const edited={...current,title:'different title'};delete edited.category;
 const update=await personal.importPersonalLesson('admin',edited,'update',{id,revision},true);
 assert.equal((await store.listLessons('admin')).find(x=>x.id===id).category,'proverb');
 await recordLearning('admin',{eventId:'12345678-1234-4123-8123-123456789012',kind:'dialogue',id,version:update.revision,sentenceCount:1,method:'continuous',completedAt:new Date().toISOString()});
 assert.equal((await dashboardEvents('admin')).find(x=>x.id===id).kind,'proverb');
 // 삭제 이후에도 완료 당시 분류와 완료 이력은 유지된다.
 await personal.deletePersonalLesson('admin',id,update.revision);
 const deleted=(await dashboardEvents('admin')).filter(x=>x.id===id&&x.exact);assert.equal(deleted[0].kind,'proverb');assert.equal(deleted[0].deleted,true);
 assert.equal((await studySummaries('admin')).find(x=>x.id===id).studyCount,2);
 // SQL 기본값·제목 변경도 자동 분류하지 않으며 잘못된 종류는 거절한다.
 await pool.query("INSERT INTO lessons(id,title,description) VALUES('sql-default','end up',ARRAY['숙어'])");
 assert.equal((await pool.query("SELECT id FROM words WHERE id='sql-default'")).rowCount,1);
 await pool.query("UPDATE lessons SET title='foot the bill' WHERE id='sql-default'");
 assert.equal((await pool.query("SELECT id FROM words WHERE id='sql-default'")).rowCount,1);
 await assert.rejects(pool.query("INSERT INTO lessons(id,title,description,category) VALUES('invalid','Invalid',ARRAY[]::text[],'other')"),{code:'23514'});
 // API는 선택한 종류를 저장하고 임의의 종류·타인 수정을 차단한다.
 Object.assign(process.env,{GOOGLE_CLIENT_ID:'fixture',GOOGLE_CLIENT_SECRET:'fixture',SESSION_SECRET:'fixture-secret-at-least-32-characters',PUBLIC_ORIGIN:'http://localhost:43889',ENABLE_IMPORT:'1'});
 const {createHash}=await import('node:crypto');const token='category-fixture';
 const digest=createHash('sha256').update(process.env.SESSION_SECRET).update(token).digest('hex');
 await pool.query("INSERT INTO auth_sessions(id,user_id,csrf,expires_at) VALUES($1,'api-user','fixture-csrf',now()+interval '1 hour')",[digest]);
 const {apiRouter}=await import('../server/api.ts');
 async function request(body,path='my-lessons',method='POST'){const response=await apiRouter.handle(new Request('http://localhost:43889/api/'+path,{method,headers:{'content-type':'application/json',origin:'http://localhost:43889',cookie:`ws_session=${token}`,'x-csrf-token':'fixture-csrf'},body:JSON.stringify(body)}));return {status:response.status,data:await response.json()};}
 const payload={name:'api.json',modified:0,data:{title:'in exchange for',category:'proverb',description:['구동사: 예시']}};
 const apiDefault=await request(payload);assert.equal(apiDefault.status,200);assert.equal((await store.listLessons('api-user')).find(x=>x.id===apiDefault.data.id).category,'word');
 for(const category of lessonCategories){const value=await request({...payload,name:`api-${category}.json`,category,data:{title:`API ${category}`}});assert.equal(value.status,200);assert.equal((await store.listLessons('api-user')).find(x=>x.id===value.data.id).category,category);}
 assert.equal((await request({...payload,category:'invalid'})).status,400);
 const apiItem=(await store.listLessons('api-user')).find(x=>x.id===apiDefault.data.id);
 const categoryChange={category:'idiom',expectedCategory:'word',expectedRevision:apiItem.revision};
 const result=await request(categoryChange,`my-lessons/${apiItem.id}/category`,'PUT');assert.equal(result.status,200);assert.equal(result.data.revision,apiItem.revision);
 assert.equal((await request({...categoryChange,category:'proverb'},`my-lessons/${apiItem.id}/category`,'PUT')).status,409,'같은 버전의 오래된 분류 변경 차단');
 assert.equal((await request({...categoryChange,category:'other'},`my-lessons/${apiItem.id}/category`,'PUT')).status,400);
 assert.equal((await request({...categoryChange,category:'word'},'my-lessons/old-word/category','PUT')).status,403);
 const legacyEvent=await pool.query("INSERT INTO learning_events(user_id,event_id,kind,material_id,material_title,sentence_count,method,source,time_basis) VALUES('legacy-writer',gen_random_uuid(),'dialogue',$1,'Legacy',1,'single','live','client_completion') RETURNING material_category",[apiItem.id]);
 assert.equal(legacyEvent.rows[0].material_category,'idiom','구버전 기록 경로도 현재 저장 종류 사용');
 if(process.env.WORDS_COMPATIBILITY_SOURCE){
  const moduleUrl=name=>pathToFileURL(join(process.env.WORDS_COMPATIBILITY_SOURCE,'server',name)).href;
  const code=`
    import assert from 'node:assert/strict';
    import {randomUUID} from 'node:crypto';
    const store=await import(${JSON.stringify(moduleUrl('store.ts'))});
    const personal=await import(${JSON.stringify(moduleUrl('personal-lessons.ts'))});
    const learning=await import(${JSON.stringify(moduleUrl('learning-history.ts'))});
    const memory=await import(${JSON.stringify(moduleUrl('dashboard.ts'))});
    try {
      const source={id:'compatibility.json',title:'Compatibility input',date:null,description:[],position:0,conversations:[{description:[],lines:[{speaker:'A',text:'Keep original.'}]}]};
      const added=await personal.importPersonalLesson('compatibility',source);
      const original=(await store.listLessons('compatibility')).find(x=>x.id===added.id);
      assert.equal((await store.pool.query('SELECT category FROM lessons WHERE id=$1',[added.id])).rows[0].category,'word');
      await store.pool.query("UPDATE lessons SET category='idiom' WHERE id=$1",[added.id]);
      const updated=await personal.importPersonalLesson('compatibility',{...source,id:added.id,title:'Compatibility revised'},'update',{id:added.id,revision:original.revision},true);
      assert.equal((await store.pool.query('SELECT category FROM lessons WHERE id=$1',[added.id])).rows[0].category,'idiom');
      await store.saveProgress(added.id,0,'compatibility');await memory.changeMemory('compatibility',added.id,'on');
      await learning.recordLearning('compatibility',{eventId:randomUUID(),kind:'dialogue',id:added.id,version:updated.revision,sentenceCount:1,method:'continuous',completedAt:new Date().toISOString()});
      assert.equal((await store.pool.query("SELECT material_category FROM learning_events WHERE user_id='compatibility'")).rows[0].material_category,'idiom');
      await personal.deletePersonalLesson('compatibility',added.id,updated.revision);
      console.log('PASS: 이전 운영 코드의 새 DB 등록·종류 유지 수정·진도·암기·완료·삭제 호환');
    } finally {await store.pool.end();}
  `;
  const child=spawnSync(process.execPath,['--experimental-transform-types','--input-type=module','-e',code],{env:process.env,encoding:'utf8',timeout:30000});
  assert.equal(child.status,0,child.stderr||child.error?.message);console.log(child.stdout.trim());
 }
 console.log('PASS: 기존 word/collocation·전체 학습정보 보존, idiom/proverb 빈 테이블, 자동 분류 함수 제거, 네 분류 등록/API/기본 word, 분류만 수정·재등록·삭제 이력 유지, 실패 롤백·재실행');
}finally{if(pool)await pool.end();await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);await admin.end();await rm(temp,{recursive:true,force:true});}
