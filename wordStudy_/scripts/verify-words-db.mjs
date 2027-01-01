// 명시적인 일회용 검증 서버에만 새 DB를 만들며 운영 DB는 읽지 않는다.
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, mkdir, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { classifyLesson, phraseParticles, phraseAdjectives, nounAdjectiveEndings, nonNounCandidates, fixedCollocations } from '../shared/lesson-category.ts';
if (!process.env.WORDS_TEST_DATABASE_URL) throw Error('WORDS_TEST_DATABASE_URL이 필요합니다.');
const admin=new pg.Pool({connectionString:process.env.WORDS_TEST_DATABASE_URL});
const database=`words_verify_${Date.now()}`;
await admin.query(`CREATE DATABASE ${database}`);
const url=new URL(process.env.WORDS_TEST_DATABASE_URL);url.pathname=`/${database}`;process.env.DATABASE_URL=url.href;
const temp=await mkdtemp(join(tmpdir(),'words-db-'));const config=join(temp,'access.json');
await writeFile(config,JSON.stringify({adminGoogleIds:['admin']}));process.env.ACCESS_CONFIG=config;
const store=await import('../server/store.ts');const {pool}=store;
const {migrate}=await import('drizzle-orm/node-postgres/migrator');
try {
 // DB 변경 전의 데이터를 만들고 신규 SQL을 실제 적용한다.
 const journal=JSON.parse(await readFile('drizzle/meta/_journal.json','utf8'));
 const old=join(temp,'old');await mkdir(join(old,'meta'),{recursive:true});
 const oldJournal={...journal,entries:journal.entries.filter(e=>e.idx<17)};
 await writeFile(join(old,'meta/_journal.json'),JSON.stringify(oldJournal));
 for(const entry of oldJournal.entries) await copyFile(`drizzle/${entry.tag}.sql`,join(old,`${entry.tag}.sql`));
 await migrate(store.db,{migrationsFolder:old});
 const titles=['holistic','in exchange for','material weaknesses','camera ready','lead time','give or take','end up','vacate / vacant / vacancy','follow up with someone / on something'];
 for(const [i,title] of titles.entries()){
  await pool.query('INSERT INTO lessons(id,title,description,revision,owner_user_id,study_count,memorized) VALUES($1,$2,$3,$4,$5,$6,true)',[`fixture-${i}`,title,['기존 설명'],`version-${i}`,'admin',i+1]);
  await pool.query('INSERT INTO conversations(lesson_id,ordinal,description) VALUES($1,0,$2)',[`fixture-${i}`,[]]);
  await pool.query("INSERT INTO lines(lesson_id,conversation_ordinal,ordinal,speaker,text) VALUES($1,0,0,'A','Fixture sentence.')",[`fixture-${i}`]);
  await pool.query("INSERT INTO progress(user_id,lesson_id,position) VALUES('admin',$1,0)",[`fixture-${i}`]);
  await pool.query("INSERT INTO personal_memory(user_id,lesson_id,memorized,stage,checked_at) VALUES('admin',$1,true,2,'2026-12-01T00:00:00Z')",[`fixture-${i}`]);
  await pool.query("INSERT INTO study_completions(event_id,lesson_id,completed_at) VALUES(gen_random_uuid(),$1,now())",[`fixture-${i}`]);
  await pool.query("INSERT INTO learning_events(user_id,event_id,kind,material_id,material_title,material_version,sentence_count,method,source,time_basis) VALUES('admin',gen_random_uuid(),'dialogue',$1,$2,$3,1,'continuous','live','client_completion')",[`fixture-${i}`,title,`version-${i}`]);
 }
 await pool.query("INSERT INTO news_articles(id,ordinal,title) VALUES('news-fixture',0,'News fixture')");
 await pool.query("INSERT INTO news_vocabulary(article_id,position,word,lesson_id) VALUES('news-fixture',0,'in exchange for','fixture-1')");
 await pool.query("INSERT INTO lesson_redirects(old_id,lesson_id) VALUES('old-phrase','fixture-1')");
 await pool.query("UPDATE lessons SET tags=ARRAY['preserved-tag'],level='B2',date='2026-12-01T00:00:00Z',source_name='preserved-source' WHERE id='fixture-1'");
 const tables=['news_vocabulary','lesson_redirects','lessons','conversations','lines','progress','personal_memory','study_completions','learning_events'];
 async function snapshot(){const value={};for(const table of tables)value[table]=(await pool.query(`SELECT to_jsonb(x)::text AS data FROM ${table} x ORDER BY to_jsonb(x)::text`)).rows;return value;}
 const before=await snapshot();
 const migration=await readFile('drizzle/0017_words_collocation.sql','utf8');
 const client=await pool.connect();
 try {
  await client.query('BEGIN');
  const damaged=migration.replace('DO $$\nDECLARE item record; value text;', () => "UPDATE lessons SET revision=revision||'-tampered' WHERE id='fixture-0';\nDO $$\nDECLARE item record; value text;");
  assert.notEqual(damaged,migration);
  await assert.rejects(client.query(damaged),/보존 검사 불일치/);
 } finally {await client.query('ROLLBACK');client.release();}
 assert.deepEqual(await snapshot(),before,'보존 검사 실패 시 스키마·자료 전체 롤백');
 await migrate(store.db,{migrationsFolder:'drizzle'});
 assert.deepEqual(await snapshot(),before,'ID·본문·버전·날짜·학습횟수·진도·기억상태·이력 전체 보존');
 await migrate(store.db,{migrationsFolder:'drizzle'});assert.deepEqual(await snapshot(),before,'재실행 시 중복·변경 없음');
 const relations=(await pool.query("SELECT table_name,table_type FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('words','collocation','lessons') ORDER BY table_name")).rows;
 assert.deepEqual(relations,[{table_name:'collocation',table_type:'BASE TABLE'},{table_name:'lessons',table_type:'VIEW'},{table_name:'words',table_type:'BASE TABLE'}]);
 for(const title of [...titles,...fixedCollocations,...nonNounCandidates.map(v=>v+' ready'),...phraseParticles.map(p=>'look '+p),...phraseAdjectives.map(a=>a+' idea'),...nounAdjectiveEndings.map(a=>'camera '+a),'be up for + noun','could have been to','those + 복수명사 + when ~',"That's a great way to put it.",'word／phrase','hands-on','custom phrase','you know the ropes.']) for(const description of [[],['관용구: 예시'],['구동사: 예시'],['형용사 + 명사'],['phrasal','verb'],['형용사','명사']]){
  const result=await pool.query('SELECT wordstudy_lesson_category($1,$2) AS category',[title,description]);
  assert.equal(result.rows[0].category,classifyLesson(title,description),title);
 }
 for(const [i,title] of titles.entries()){
  const table=classifyLesson(title)==='collocation'?'collocation':'words';
  assert.equal((await pool.query(`SELECT id FROM ${table} WHERE id=$1`,[`fixture-${i}`])).rowCount,1,title);
 }
 const personal=await import('../server/personal-lessons.ts');
 const lesson={id:'new.json',title:'strong wind',date:null,description:['강한 바람'],position:0,conversations:[{description:[],lines:[{speaker:'A',text:'A strong wind.'}]}]};
 const added=await personal.importPersonalLesson('admin',lesson);assert.equal(added.status,'added');
 assert.equal((await pool.query('SELECT id FROM collocation WHERE id=$1',[added.id])).rowCount,1);
 let listed=(await store.listLessons('admin')).find(x=>x.id===added.id);assert.equal(listed.category,'collocation');
 await store.saveProgress(added.id,0,'admin');
 const {changeMemory}=await import('../server/dashboard.ts');await changeMemory('admin',added.id,'on');
 const learning=await import('../server/learning-history.ts');
 const event={eventId:'12345678-1234-4123-8123-123456789012',kind:'dialogue',id:added.id,version:listed.revision,sentenceCount:1,method:'continuous',completedAt:new Date().toISOString()};
 await learning.recordLearning('admin',event);await learning.recordLearning('admin',event);
 assert.equal((await learning.studySummaries('admin')).find(x=>x.id===added.id).studyCount,1);
 const {dashboardEvents}=await import('../server/dashboard.ts');
 assert.equal((await dashboardEvents('admin')).find(x=>x.id===added.id).kind,'collocation');
 const memory=(await pool.query('SELECT * FROM personal_memory WHERE lesson_id=$1',[added.id])).rows;
 const changed={...lesson,id:added.id,title:'wind'};
 const updated=await personal.importPersonalLesson('admin',changed,'update',{id:added.id,revision:listed.revision},true);assert.equal(updated.status,'updated');
 assert.equal((await pool.query('SELECT id FROM words WHERE id=$1',[added.id])).rowCount,1);
 assert.equal((await pool.query('SELECT id FROM collocation WHERE id=$1',[added.id])).rowCount,0);
 assert.deepEqual((await pool.query('SELECT * FROM personal_memory WHERE lesson_id=$1',[added.id])).rows,memory);
 assert.equal((await learning.studySummaries('admin')).find(x=>x.id===added.id).studyCount,1);
 assert.equal((await dashboardEvents('admin')).find(x=>x.id===added.id).kind,'dialogue','과거 이력은 현재 분류로 표시');
 await pool.query('UPDATE lessons SET title=$2 WHERE id=$1',[added.id,'wind / strong wind']);
 assert.equal((await pool.query('SELECT id FROM words WHERE id=$1',[added.id])).rowCount,1,'슬래시 우선');
 await pool.query('UPDATE lessons SET title=$2 WHERE id=$1',[added.id,'heavy rain']);
 assert.equal((await pool.query('SELECT id FROM collocation WHERE id=$1',[added.id])).rowCount,1,'단어에서 연어로 이동');
 await pool.query("INSERT INTO lessons(id,title,description,is_default) VALUES('default-fixture','ambiguous phrase',ARRAY[]::text[],true)");
 await assert.rejects(pool.query("INSERT INTO lessons(id,title,description,is_default) VALUES('duplicate-fixture','ambiguous phrase',ARRAY['숙어'],true)"),{code:'23505'});
 assert.equal((await pool.query("SELECT id FROM words WHERE id='default-fixture'")).rowCount,1,'서로 다른 분류의 기본 자료 중복도 차단');
 assert.equal((await pool.query("SELECT id FROM lesson_ids WHERE id='duplicate-fixture'")).rowCount,0,'중복 실패 시 공통 ID도 원자적으로 취소');
 await pool.query("DELETE FROM lessons WHERE id='default-fixture'");
 // 기존 seed 경로도 통합 뷰에 INSERT/UPDATE할 수 있다.
 await store.importLesson({...lesson,id:'seed-word',title:'under pressure'},'update');
 assert.equal((await pool.query("SELECT id FROM collocation WHERE id='seed-word'")).rowCount,1);
 listed=(await store.listLessons('admin')).find(x=>x.id===added.id);
 await personal.deletePersonalLesson('admin',added.id,listed.revision);
 assert.equal((await pool.query('SELECT id FROM lesson_ids WHERE id=$1',[added.id])).rowCount,0);
 assert.equal((await pool.query('SELECT * FROM progress WHERE lesson_id=$1',[added.id])).rowCount,0);
 assert.equal((await learning.studySummaries('admin')).find(x=>x.id===added.id).studyCount,1,'삭제 후 완료 이력 보존');
 if(process.env.WORDS_COMPATIBILITY_SOURCE){
  const source=process.env.WORDS_COMPATIBILITY_SOURCE;
  const moduleUrl=name=>pathToFileURL(join(source,'server',name)).href;
  const code=`
    import assert from 'node:assert/strict';
    import {randomUUID} from 'node:crypto';
    const store=await import(${JSON.stringify(moduleUrl('store.ts'))});
    const personal=await import(${JSON.stringify(moduleUrl('personal-lessons.ts'))});
    const learning=await import(${JSON.stringify(moduleUrl('learning-history.ts'))});
    const memory=await import(${JSON.stringify(moduleUrl('dashboard.ts'))});
    try {
      const source={id:'compatibility.json',title:'keep up with',date:null,description:['기존 릴리스 검증'],position:0,conversations:[{description:[],lines:[{speaker:'A',text:'Keep up with changes.'}]}]};
      const added=await personal.importPersonalLesson('compatibility',source);
      const listed=(await store.listLessons('compatibility')).find(x=>x.id===added.id);
      assert.equal(listed.category,'collocation');
      await store.saveProgress(added.id,0,'compatibility');
      await memory.changeMemory('compatibility',added.id,'on');
      await learning.recordLearning('compatibility',{eventId:randomUUID(),kind:'dialogue',id:added.id,version:listed.revision,sentenceCount:1,method:'continuous',completedAt:new Date().toISOString()});
      assert.equal((await learning.studySummaries('compatibility')).find(x=>x.id===added.id).studyCount,1);
      assert.equal((await store.pool.query('SELECT id FROM collocation WHERE id=$1',[added.id])).rowCount,1);
      await personal.deletePersonalLesson('compatibility',added.id,listed.revision);
      console.log('PASS: 이전 호환 커밋에서 신규 DB 등록·조회·진도·기억·완료·삭제 정상');
    } finally {await store.pool.end();}
  `;
  const child=spawnSync(process.execPath,['--experimental-transform-types','--input-type=module','-e',code],{encoding:'utf8',env:process.env,timeout:30000});
  assert.equal(child.status,0,child.stderr||child.error?.message);console.log(child.stdout.trim());
 }
 console.log('PASS: 실제 SQL 이전 전후 전체 행 동일·물리 words/collocation 분리·SQL/TS 분류 일치·신규/수정 자동 이동·진도/암기/완료 유지·기존 경로 호환·삭제 후 이력 유지');
} finally {await pool.end();await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);await admin.end();await rm(temp,{recursive:true,force:true});}
