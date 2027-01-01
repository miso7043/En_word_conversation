// 운영 DB를 읽지 않고 명시한 검증 서버에 일회용 DB를 생성한다.
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,mkdir,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import pg from 'pg';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {lessonCategories,resolveSlashCategory} from '../shared/lesson-category.ts';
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
 for(const [id,title] of [['old-word','holistic'],['old-collocation','end up'],['old-mixed','keep track of / lose track of time']]){
  await pool.query("INSERT INTO lessons(id,title,description,revision,owner_user_id,source_name,study_count,memorized,tags,level,date) VALUES($1,$2,ARRAY['Keep content'],'old-version','learner',$1,7,true,ARRAY['keep'],'B2','2026-12-01')",[id,title]);
  await pool.query('INSERT INTO conversations(lesson_id,ordinal,description) VALUES($1,0,$2)',[id,[]]);
  await pool.query("INSERT INTO lines(lesson_id,conversation_ordinal,ordinal,speaker,text) VALUES($1,0,0,'A','Keep sentence.')",[id]);
  await pool.query("INSERT INTO progress(user_id,lesson_id,position) VALUES('learner',$1,0)",[id]);
  await pool.query("INSERT INTO personal_memory(user_id,lesson_id,memorized,stage,checked_at,next_review_at) VALUES('learner',$1,true,2,'2026-12-01','2026-12-15')",[id]);
  await pool.query("INSERT INTO learning_events(user_id,event_id,kind,material_id,material_title,material_version,sentence_count,method,source,time_basis) VALUES('learner',gen_random_uuid(),'dialogue',$1,$2,'old-version',1,'single','live','client_completion')",[id,title]);
  await pool.query('INSERT INTO study_completions(event_id,lesson_id) VALUES(gen_random_uuid(),$1)',[id]);
 }
 await pool.query("INSERT INTO news_articles(id,ordinal,title) VALUES('news',0,'News')");
 await pool.query("INSERT INTO news_vocabulary(article_id,position,word,lesson_id) VALUES('news',0,'end up','old-collocation')");
 await pool.query("INSERT INTO lesson_redirects VALUES('legacy-collocation','old-collocation')");
 const tables=['lesson_ids','lessons','conversations','lines','progress','personal_memory','learning_events','study_completions','news_vocabulary','lesson_redirects'];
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
 const middle=join(temp,'middle');await mkdir(join(middle,'meta'),{recursive:true});
 const middleJournal={...journal,entries:journal.entries.filter(e=>e.idx<19)};
 await writeFile(join(middle,'meta/_journal.json'),JSON.stringify(middleJournal));for(const e of middleJournal.entries)await copyFile(`drizzle/${e.tag}.sql`,join(middle,`${e.tag}.sql`));
 await migrate(store.db,{migrationsFolder:middle});assert.deepEqual(await snapshot(),before);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM idiom')).rows[0].n,0);assert.equal((await pool.query('SELECT count(*)::int AS n FROM proverb')).rows[0].n,0);
 for(const category of ['idiom','proverb'])await pool.query("INSERT INTO lessons(id,title,description,revision,owner_user_id,category) VALUES($1,$2,ARRAY['Preserve existing four-type data'],'keep-existing','learner',$3)",[`preexisting-${category}`,`Existing ${category}`,category]);
 const beforeMerge=await snapshot();
 const merge=await readFile('drizzle/0019_unified_materials.sql','utf8');const mergeClient=await pool.connect();
 try{await mergeClient.query('BEGIN');const damaged=merge.replace('DO $$\nDECLARE item record; value text;',()=>"UPDATE materials SET revision='tampered' WHERE id='old-word';\nDO $$\nDECLARE item record; value text;");assert.notEqual(damaged,merge);await assert.rejects(mergeClient.query(damaged),/자료 통합 보존 검사 불일치/);}finally{await mergeClient.query('ROLLBACK');mergeClient.release();}
 assert.deepEqual(await snapshot(),beforeMerge,'통합 실패 시 원래 테이블/자료까지 복구');
 assert.equal((await pool.query("SELECT relkind FROM pg_class WHERE oid='words'::regclass")).rows[0].relkind,'r');
 await migrate(store.db,{migrationsFolder:'drizzle'});assert.deepEqual(await snapshot(),beforeMerge);
 await migrate(store.db,{migrationsFolder:'drizzle'});assert.deepEqual(await snapshot(),beforeMerge);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM idiom')).rows[0].n,1);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM proverb')).rows[0].n,1);
 assert.equal((await pool.query("SELECT to_regprocedure('wordstudy_lesson_category(text,text[])') AS fn")).rows[0].fn,null);
 let listed=await store.listLessons('learner');assert.equal(listed.find(x=>x.id==='old-word').category,'word');assert.equal(listed.find(x=>x.id==='old-collocation').category,'collocation');assert.equal(listed.find(x=>x.id==='old-mixed').category,'collocation');
 assert.equal((await pool.query("SELECT material_category FROM learning_events WHERE material_id='old-collocation'")).rows[0].material_category,'collocation');
 const personal=await import('../server/personal-lessons.ts');
 const untouched=(await pool.query("SELECT to_jsonb(x)-'category' AS data FROM lessons x WHERE id='old-collocation'")).rows;
 await personal.changeLessonCategory('learner','old-collocation','idiom','old-version','collocation');
 assert.deepEqual((await pool.query("SELECT to_jsonb(x)-'category' AS data FROM lessons x WHERE id='old-collocation'")).rows,untouched,'분류만 변경 시 날짜·원문·버전 전체 유지');
 await assert.rejects(personal.changeLessonCategory('learner','old-collocation','proverb','old-version','collocation'),/분류가 변경/);
 await assert.rejects(personal.changeLessonCategory('other','old-collocation','word','old-version','idiom'),personal.LessonAccessError);
 await personal.changeLessonCategory('learner','old-collocation','collocation','old-version','idiom');
 const {recordLearning,studySummaries}=await import('../server/learning-history.ts');
 const {changeMemory,dashboardEvents}=await import('../server/dashboard.ts');
 const base=(id,title,category)=>({id,title,category,date:null,position:0,description:['숙어: 자동 분류 금지'],conversations:[{description:[],lines:[{speaker:'A',text:'Example sentence.'}]}]});
 // 생략하면 제목이 숙어·속담이어도 word. 네 분류는 입력값만 따른다.
 const noCategory=await personal.importPersonalLesson('learner',base('default.json','give or take',undefined));
 assert.equal((await store.listLessons('learner')).find(x=>x.id===noCategory.id).category,'word');
 for(const category of lessonCategories){
  const source=base(`new-${category}.json`,`Manual ${category}`,category);
  const added=await personal.importPersonalLesson('learner',source);assert.equal(added.status,'added');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM materials WHERE id=$1 AND category=$2',[added.id,category])).rows[0].n,1);
 }
 // 분류만 바꾸면 버전·진도·기억·횟수는 유지한다.
 const id='old-collocation';await changeMemory('learner',id,'on');
 const protectedBefore=(await pool.query('SELECT * FROM personal_memory WHERE lesson_id=$1',[id])).rows;
 const current=(await store.listLessons('learner')).find(x=>x.id===id);
 const revision=store.contentHash(current);
 await pool.query('UPDATE lessons SET revision=$2 WHERE id=$1',[id,revision]);
 let changed={...current,category:'idiom'};
 const moved=await personal.importPersonalLesson('learner',changed,'update',{id,revision},true);assert.equal(moved.status,'updated');assert.equal(moved.revision,revision);
 assert.equal((await pool.query('SELECT id FROM idiom WHERE id=$1',[id])).rowCount,1);
 assert.deepEqual((await pool.query('SELECT * FROM personal_memory WHERE lesson_id=$1',[id])).rows,protectedBefore);
 assert.equal((await studySummaries('learner')).find(x=>x.id===id).studyCount,1);
 // 같은 내용에서 분류만 바꾸는 파일 재등록도 확인 후 적용된다.
 const proposal=await personal.importPersonalLesson('learner',{...changed,id:current.sourceName,category:'proverb'});
 assert.equal(proposal.status,'confirmation_required');
 await personal.importPersonalLesson('learner',{...changed,id:current.sourceName,category:'proverb'},'update',{id,revision});
 assert.equal((await pool.query('SELECT id FROM proverb WHERE id=$1',[id])).rowCount,1);
 assert.equal((await pool.query('SELECT lesson_id FROM news_vocabulary')).rows[0].lesson_id,id);
 // 종류를 생략한 기존 수정 경로는 현재 종류를 유지한다.
 const edited={...current,title:'different title'};delete edited.category;
 const update=await personal.importPersonalLesson('learner',edited,'update',{id,revision},true);
 assert.equal((await store.listLessons('learner')).find(x=>x.id===id).category,'proverb');
 await recordLearning('learner',{eventId:'12345678-1234-4123-8123-123456789012',kind:'dialogue',id,version:update.revision,sentenceCount:1,method:'continuous',completedAt:new Date().toISOString()});
 assert.equal((await dashboardEvents('learner')).find(x=>x.id===id).kind,'proverb');
 // 삭제 이후에도 완료 당시 분류와 완료 이력은 유지된다.
 await personal.deletePersonalLesson('learner',id,update.revision);
 const deleted=(await dashboardEvents('learner')).filter(x=>x.id===id&&x.exact);assert.equal(deleted[0].kind,'proverb');assert.equal(deleted[0].deleted,true);
 assert.equal((await studySummaries('learner')).find(x=>x.id===id).studyCount,2);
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
      const versions=(await store.pool.query('SELECT previous_study_versions AS versions FROM materials WHERE id=$1',[added.id])).rows[0].versions;
      assert.equal(versions[original.revision].sentenceCount,1);
      await personal.deletePersonalLesson('compatibility',added.id,updated.revision);
      console.log('PASS: 이전 운영 코드의 새 DB 등록·종류 유지 수정·진도·암기·완료·삭제 호환');
    } finally {await store.pool.end();}
  `;
  const child=spawnSync(process.execPath,['--experimental-transform-types','--input-type=module','-e',code],{env:process.env,encoding:'utf8',timeout:30000});
  assert.equal(child.status,0,child.stderr||child.error?.message);console.log(child.stdout.trim());
 }
 // 원본은 한 테이블이며 기존 이름은 데이터 복사 없는 호환 뷰다.
 const relations=(await pool.query("SELECT relname,relkind FROM pg_class WHERE relnamespace='public'::regnamespace AND relname IN ('materials','words','collocation','idiom','proverb','lesson_ids','lessons') ORDER BY relname")).rows;
 assert.equal(relations.find(x=>x.relname==='materials').relkind,'r');assert.ok(relations.filter(x=>x.relname!=='materials').every(x=>x.relkind==='v'));
 const slashCases=['keep track of / lose track of time','holistic / keep track of','keep track of / holistic','vacate / vacant / vacancy','hands-on / résumé','defer [dɪˈfɝː] / grant','word／give or take'];
 for(const title of slashCases)for(const selected of lessonCategories){const sql=(await pool.query('SELECT wordstudy_slash_category($1,$2) AS category',[title,selected])).rows[0].category;assert.equal(sql,resolveSlashCategory(title,selected));}
 const slash=await personal.importPersonalLesson('learner',base('mixed-slash.json','holistic / keep track of','word'));
 assert.equal((await store.listLessons('learner')).find(x=>x.id===slash.id).category,'collocation');

 // 새 분류도 기존 ID/버전과 학습 상태를 유지하며 이동·집계·삭제 이력을 지원한다.
 for(const category of ['metaphor','simile']){
  const user=`new-${category}`,added=await personal.importPersonalLesson(user,base(`private-${category}.json`,`Private ${category}`,category));
  let item=(await store.listLessons(user)).find(x=>x.id===added.id);
  const revision=item.revision,eventId=crypto.randomUUID();
  await recordLearning(user,{kind:'dialogue',id:added.id,version:revision,sentenceCount:1,eventId,completedAt:new Date().toISOString(),method:'single'});
  await changeMemory(user,added.id,'on');await store.saveProgress(added.id,0,user);
  const memory=(await pool.query('SELECT * FROM personal_memory WHERE lesson_id=$1',[added.id])).rows;
  await personal.changeLessonCategory(user,added.id,'word',revision,category);
  await personal.changeLessonCategory(user,added.id,category,revision,'word');
  item=(await store.listLessons(user)).find(x=>x.id===added.id);assert.equal(item.revision,revision);assert.equal(item.studyCount,1);
  assert.deepEqual((await pool.query('SELECT * FROM personal_memory WHERE lesson_id=$1',[added.id])).rows,memory);
  assert.equal((await dashboardEvents(user)).find(x=>x.id===added.id).kind,category);
  const shared=await personal.importPersonalLesson('admin',base(`shared-${category}.json`,`Private ${category}`,category));
  assert((await store.listLessons(user)).some(x=>x.id===added.id));assert(!(await store.listLessons(user)).some(x=>x.id===shared.id));
  const adminFirst=await personal.importPersonalLesson('admin',base(`admin-first-${category}.json`,`First shared ${category}`,category));
  await assert.rejects(personal.importPersonalLesson(user,base(`late-${category}.json`,`First shared ${category}`,category)),/기본 자료가 먼저/);
  await personal.deletePersonalLesson(user,added.id,revision);
  assert.equal((await dashboardEvents(user)).find(x=>x.id===added.id).kind,category);
  assert.equal((await dashboardEvents(user)).find(x=>x.id===added.id).deleted,true);
 }
 // 관리자 idiom/proverb는 원자적으로 기본 자료로 등록된다.
 for(const category of ['idiom','proverb','metaphor','simile']){
  const added=await personal.importPersonalLesson('admin',base(`admin-${category}.json`,`Shared ${category}`,category));
  assert.equal((await store.listLessons()).find(x=>x.id===added.id).isDefault,true);
  await assert.rejects(personal.setDefaultLesson('admin',added.id,false,(await store.listLessons()).find(x=>x.id===added.id).revision,true),personal.LessonAccessError);
 }
 const firstSource=base('first-private.json','First personal example','idiom');
 const first=await personal.importPersonalLesson('learner',firstSource);
 const firstItem=(await store.listLessons('learner')).find(x=>x.id===first.id);
 await store.saveProgress(first.id,0,'learner');await changeMemory('learner',first.id,'on');
 await recordLearning('learner',{eventId:'22345678-1234-4123-8123-123456789012',kind:'dialogue',id:first.id,version:firstItem.revision,sentenceCount:1,method:'single',completedAt:new Date().toISOString()});
 const shared=await personal.importPersonalLesson('admin',base('later-admin.json',' First   personal example ','idiom'));
 const own=(await store.listLessons('learner')).filter(x=>x.title.trim().toLowerCase().includes('first'));
 assert.ok(own.some(x=>x.id===first.id));assert.ok(!own.some(x=>x.id===shared.id));assert.ok(own.find(x=>x.id===first.id).legacyIds.includes(shared.id),'기본 자료 주소도 먼저 등록된 내 자료로 연결');
 assert.ok((await store.listLessons('new-user')).some(x=>x.id===shared.id));
 assert.equal(await store.saveProgress(first.id,0,'learner'),true,'기본 자료 후에도 개인 진도 저장');
 await changeMemory('learner',first.id,'remember');
 assert.equal((await studySummaries('learner')).find(x=>x.id===first.id).studyCount,1);
 assert.equal((await pool.query("SELECT count(*)::int AS n FROM personal_memory WHERE user_id='learner' AND lesson_id=$1",[first.id])).rows[0].n,1);
 const privateUpdate=await personal.importPersonalLesson('learner',{...firstSource,description:['User content remains preferred']},'update',{id:first.id,revision:firstItem.revision,category:'idiom'});
 assert.equal(privateUpdate.id,first.id);
 await assert.rejects(personal.importPersonalLesson('new-user',base('blocked.json','first personal example','word')),/기본 자료가 먼저/);
 assert.equal((await pool.query("SELECT COALESCE(sum(registrations),0)::int AS n FROM dialogue_registration_usage WHERE user_id='new-user'")).rows[0].n,0,'중복 거절은 등록 한도를 소비하지 않음');
 // 기본 자료 선등록이면 신규 개인 등록·다른 자료의 제목 변경을 막는다.
 const adminFirst=await personal.importPersonalLesson('admin',base('admin-first.json','Already shared title','proverb'));
 assert.ok((await store.listLessons()).some(x=>x.id===adminFirst.id));
 await assert.rejects(personal.importPersonalLesson('learner',base('late-user.json','already shared title','proverb')),/기본 자료가 먼저/);
 const unrelated=await personal.importPersonalLesson('learner',base('unrelated.json','Unrelated personal title','word'));
 const unrelatedItem=(await store.listLessons('learner')).find(x=>x.id===unrelated.id);
 await assert.rejects(personal.importPersonalLesson('learner',{...unrelatedItem,title:'Already shared title'},'update',{id:unrelated.id,revision:unrelatedItem.revision},true),/기본 자료가 먼저/);
 // 동시 등록도 가져오기 잠금 순서에 따라 같은 우선순위 규칙을 따른다.
 for(let i=0;i<3;i++){
  const title=`Concurrent title ${i}`;
  const [privateResult,publicResult]=await Promise.allSettled([personal.importPersonalLesson('racer',base(`race-private-${i}.json`,title,'idiom')),personal.importPersonalLesson('admin',base(`race-public-${i}.json`,title,'idiom'))]);
  assert.equal(publicResult.status,'fulfilled');if(privateResult.status==='rejected')assert.match(privateResult.reason.message,/기본 자료가 먼저/);
  const visible=(await store.listLessons('racer')).filter(x=>x.title===title);
  assert.equal(visible.length,1);assert.equal(visible[0].id,privateResult.status==='fulfilled'?privateResult.value.id:publicResult.value.id);
 }
 console.log('PASS: 기존 word/collocation·전체 학습정보 보존, 새 분류 초기 빈 상태·기존 네 분류 통합 보존, 자동 분류 함수 제거, 네 분류 등록/API/기본 word·단일 원본·중복 선후 우선순위·슬래시 혼합, 분류만 수정·재등록·삭제 이력 유지, 실패 롤백·재실행');
}finally{if(pool)await pool.end();await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);await admin.end();await rm(temp,{recursive:true,force:true});}
