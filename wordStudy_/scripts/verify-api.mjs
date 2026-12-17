// 기존 운영 DB는 읽지 않고 별도 임시 DB에서 검증한다.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const database = `wordstudy_verify_${Date.now()}`;
const connection = new URL(process.env.DATABASE_URL); connection.pathname = `/${database}`;
const db = new pg.Pool({ connectionString: connection.href });
const base = 'http://127.0.0.1:43872/api/', origin = 'http://localhost:43872';
const secret = 'test-only-session-secret-at-least-32-characters';
const temp = await mkdtemp(join(tmpdir(), 'wordstudy-api-'));
await writeFile(join(temp, 'access.json'), JSON.stringify({ adminGoogleIds: ['admin'] }));
let child, output = '', who = '', csrf = 'test-csrf';
async function start(enabled = '1') {
  output = '';
  child = spawn(process.execPath, ['--experimental-transform-types', 'server/index.ts'], {
    env: { ...process.env, DATABASE_URL: connection.href, PORT: '43872', SERVE_WEB: '0', ENABLE_IMPORT: enabled,
      PUBLIC_ORIGIN: origin, GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret', SESSION_SECRET: secret,
      ACCESS_CONFIG: join(temp,'access.json') }, stdio: ['ignore','pipe','pipe'],
  });
  child.stdout.on('data', chunk => output += chunk); child.stderr.on('data', chunk => output += chunk);
  for(let i=0;i<150;i++) { if(child.exitCode!==null)throw new Error(output);try{if((await fetch(`${base}health`)).ok)return;}catch{}await new Promise(resolve=>setTimeout(resolve,100)); }
  throw new Error(`검증 서버 시작 실패: ${output}`);
}
async function stop() { if(!child||child.exitCode!==null)return;const ended=once(child,'exit');child.kill('SIGTERM');await ended; }
async function request(path, method='GET', body, expected=200, headers={}) {
  const response=await fetch(`${base}${path}`,{method,headers:{...(body?{'content-type':'application/json','origin':origin,'x-csrf-token':csrf}:{}),...(who?{cookie:`ws_session=${who}`} : {}),...headers},body:body?JSON.stringify(body):undefined});
  const text=await response.text();assert.equal(response.status,expected,`${method} ${path}: ${text}`);return text?JSON.parse(text):null;
}
async function confirmedImport(payload) {
  const response = await request('import','POST',payload);
  if (response.status !== 'confirmation_required') return response;
  return request('import','POST',{...payload,confirmation:{id:response.existing.id,revision:response.existing.revision}});
}
async function session(token, sub, expired=false) {
  await db.query(`INSERT INTO auth_sessions (id,user_id,csrf,expires_at) VALUES ($1,$2,$3,now()+$4::interval)`,[createHash('sha256').update(secret).update(token).digest('hex'),sub,csrf,expired?'-1 hour':'1 hour']);
}
await admin.query(`CREATE DATABASE ${database}`);
try {
  // 이전 마이그레이션만 적용된 실제 구형 DB를 만든 뒤 새 서버로 업그레이드한다.
  const initial = await readFile('drizzle/0000_initial.sql', 'utf8');
  await db.query(initial);
  await db.query('CREATE SCHEMA drizzle');
  await db.query('CREATE TABLE drizzle.__drizzle_migrations (id serial PRIMARY KEY, hash text NOT NULL, created_at bigint)');
  await db.query('INSERT INTO drizzle.__drizzle_migrations (hash,created_at) VALUES ($1,$2)', [createHash('sha256').update(initial).digest('hex'),1794643200000]);
  await db.query("INSERT INTO lessons VALUES ('legacy.json','기존 자료',NULL,'{}')");
  await db.query("INSERT INTO conversations VALUES ('legacy.json',0,'기존 대화','{}')");
  await db.query("INSERT INTO lines VALUES ('legacy.json',0,0,'A','Existing one.',NULL), ('legacy.json',0,1,'B','Existing two.',NULL)");
  await db.query("INSERT INTO progress VALUES ('local','legacy.json',1), ('admin','legacy.json',1)");
  await start();
  assert.deepEqual(await request('news/articles'), []);
  const legacy = (await request('lessons')).find(l => l.id === 'legacy.json');
  assert.equal(legacy.studyCount,undefined);assert.equal((await db.query("SELECT study_count FROM lessons WHERE id='legacy.json'")).rows[0].study_count,1);assert.equal(legacy.title, '기존 자료');assert.equal(legacy.conversations[0].lines.length, 2);assert.equal('tags' in legacy,false);assert.equal('level' in legacy,false);
  assert.equal((await db.query("SELECT position FROM progress WHERE user_id='local' AND lesson_id='legacy.json'")).rows[0].position,1);
  const seedFiles=(await readdir('seed')).filter(name=>/\.json$/i.test(name));
  const expectedSeeds=await Promise.all(seedFiles.map(async name=>JSON.parse((await readFile(join('seed',name),'utf8')).replace(/^\uFEFF/,''))));
  const seeds=(await request('lessons')).filter(l=>l.id!=='legacy.json');
  assert.equal(seeds.length,expectedSeeds.length);
  assert.equal(seeds.flatMap(l=>l.conversations).length,expectedSeeds.flatMap(l=>l.conversations).length);
  assert.equal(seeds.flatMap(l=>l.conversations.flatMap(c=>c.lines)).length,expectedSeeds.flatMap(l=>l.conversations.flatMap(c=>c.lines)).length);
  assert.deepEqual(await request('config'),{canImport:false});
  const name='verification-only.json',data={title:'검증 자료',tags:['greeting'],level:'A1',conversations:[{lines:[{speaker:'A',text:'Hello.',meaning:'안녕하세요.',keyPhrase:'Hello'},{speaker:'B',text:'Hi.'}]}]};
  const payload=()=>({name,modified:0,data});
  await request('import','POST',payload(),401);await request('progress','PUT',{id:name,position:0},401);
  await session('member-token','member');await session('admin-token','admin');await session('expired-token','admin',true);
  who='member-token';await request('import','POST',payload(),403);assert.equal((await request('auth/session')).user.admin,false);
  who='expired-token';await request('import','POST',payload(),401);
  who='admin-token';csrf='wrong';await request('import','POST',payload(),403);csrf='test-csrf';
  await request('import','POST',payload(),403,{origin:'https://evil.example'});
  assert.deepEqual(await request('config'),{canImport:true});
  const news = [{id:'news-api-test',title:'News API test',kr_title:'뉴스 API 검증',publisher:'CBC News',published_date:'2026-11-29',source_url:'https://example.com/news',source_label:'Source',sentences:[{en:'First sentence.',ko:'첫 문장입니다.'},{en:'Second sentence.',ko:'두 번째 문장입니다.'}]}];
  for (const [token, code] of [['',401],['member-token',403],['expired-token',401]]) {
    who=token; await request('news/import','POST',news,code);
  }
  who='admin-token'; csrf='wrong'; await request('news/import','POST',news,403); csrf='test-csrf';
  await request('news/import','POST',news,403,{origin:'https://evil.example'});
  assert.deepEqual(await request('news/articles'),[]);
  for (const invalid of [[],{},[...news,news[0]],[...news,{id:'invalid-news',title:'Bad',sentences:[{en:'Text',ko:''}]}]]) {
    await request('news/import','POST',invalid,400);
    assert.deepEqual(await request('news/articles'),[]);
  }
  await request('news/import','POST',[{...news[0],title:'x'.repeat(4*1024*1024)}],413);
  assert.deepEqual(await request('news/import','POST',news),{added:1,skipped:0});
  assert.deepEqual(await request('news/articles'),news);
  const editedNews=structuredClone(news); editedNews[0].title='Existing content must survive';
  assert.deepEqual(await request('news/import','POST',editedNews),{added:0,skipped:1});
  assert.deepEqual(await request('news/articles'),news);
  const editPath='news/articles/'+encodeURIComponent(news[0].id);
  const changedNews=structuredClone(news[0]);
  changedNews.title="Canada's edited title"; changedNews.kr_title='수정된 제목 해석';
  changedNews.source_label='수정한 출처'; changedNews.sentences[0]={en:"I haven't changed the order.",ko:'수정한 해석'};
  const hashNews=article=>createHash('sha256').update(JSON.stringify(article)).digest('hex');
  const editBody={expectedRevision:hashNews(news[0]),article:changedNews};
  for (const [token,code] of [['',401],['member-token',403],['expired-token',401]]) {
    who=token; await request(editPath,'PUT',editBody,code);
  }
  who='admin-token'; csrf='wrong'; await request(editPath,'PUT',editBody,403); csrf='test-csrf';
  await request(editPath,'PUT',editBody,403,{origin:'https://evil.example'});
  for (const invalid of [{},{...editBody,article:{...changedNews,id:'changed-id'}},{...editBody,article:{...changedNews,sentences:changedNews.sentences.slice(1)}},{...editBody,article:{...changedNews,sentences:[{en:'',ko:'해석'},changedNews.sentences[1]]}}]) {
    await request(editPath,'PUT',invalid,400);
    assert.deepEqual(await request('news/articles'),news);
  }
  await request(editPath,'PUT',{...editBody,expectedRevision:'invalid'},400);
  await request(editPath,'PUT',{...editBody,article:{...changedNews,title:'x'.repeat(4*1024*1024)}},413);
  await request('news/articles/missing-news','PUT',{expectedRevision:hashNews({...news[0],id:'missing-news'}),article:{...changedNews,id:'missing-news'}},404);
  const ordinalBefore=(await db.query('SELECT ordinal FROM news_articles WHERE id=$1',[news[0].id])).rows[0].ordinal;
  assert.deepEqual(await request(editPath,'PUT',editBody),changedNews);
  assert.deepEqual(await request('news/articles'),[changedNews]);
  assert.equal((await db.query('SELECT ordinal FROM news_articles WHERE id=$1',[news[0].id])).rows[0].ordinal,ordinalBefore);
  await request(editPath,'PUT',{expectedRevision:hashNews(news[0]),article:{...changedNews,title:'stale overwrite'}},409);
  assert.deepEqual(await request('news/articles'),[changedNews]);
  assert.deepEqual(await request('news/import','POST',news),{added:0,skipped:1});
  assert.deepEqual(await request('news/articles'),[changedNews]);
  const concurrentEdits=await Promise.all(['Concurrent A','Concurrent B'].map(async title => {
    const response=await fetch(base+editPath,{method:'PUT',headers:{'content-type':'application/json',origin,'x-csrf-token':csrf,cookie:`ws_session=${who}`},body:JSON.stringify({expectedRevision:hashNews(changedNews),article:{...changedNews,title}})});
    await response.text(); return response.status;
  }));
  assert.deepEqual(concurrentEdits.sort(),[200,409]);
  const editedStored=(await request('news/articles'))[0];
  assert.ok(['Concurrent A','Concurrent B'].includes(editedStored.title));
  console.log('PASS: 뉴스 수정 API 인증·권한·CSRF·Origin·검증·없는 기사·한국어 제목·인용문·문장 수정·등록 순서 유지·오래된/동시 편집 차단·재업로드 보존');
  const parallelNews=[{...news[0],id:'parallel-news'}];
  const newsResults=await Promise.all([request('news/import','POST',parallelNews),request('news/import','POST',parallelNews)]);
  assert.equal(newsResults.reduce((sum,result)=>sum+result.added,0),1);
  assert.equal((await request('news/articles')).length,2);
  assert.equal((await request('news/articles'))[0].id,'parallel-news');
  console.log('PASS: 뉴스 JSON 업로드 API 관리자 인증·권한·CSRF·Origin·4MB 제한·잘못된 묶음 무변경·저장/읽기·재업로드 보존·동시 중복 방지');

  assert.equal((await request('import','POST',payload())).status,'added');
  assert.equal((await request('import','POST',{...payload(),name:'renamed.json'})).status,'unchanged');
  assert.equal((await request('lessons')).some(l=>l.id==='renamed.json'),false);
  const changedTitles={...data,conversations:[{...data.conversations[0],title:'다른 대화'}]};
  assert.equal((await request('import','POST',{...payload(),name:'different-title.json',data:changedTitles})).status,'added');
  const extraDialogue={...data,conversations:[...data.conversations,{title:'추가 대화',lines:[]}]};
  assert.equal((await request('import','POST',{...payload(),name:'extra-dialogue.json',data:extraDialogue})).status,'added');
  await request('progress','PUT',{id:name,position:1});
  const find=async()=> (await request('lessons')).find(l=>l.id===name);
  assert.equal((await find()).position,1);
  assert.equal((await find()).studyCount,0);
  assert.equal((await find()).memorized,false);
  await request('memory','PUT',{id:name,action:'on'},403,{origin:'https://evil.example'});
  await request('memory','PUT',{id:'missing.json',action:'on'},404);
  await request('memory','PUT',{id:name},400);
  assert.equal((await request('memory','PUT',{id:name,action:'on'})).memorized,true);
  assert.equal((await find()).memorized,true);
  const eventId='00000000-0000-4000-8000-000000000001';
  const completion={id:name,eventId,kind:'dialogue',version:(await find()).revision,sentenceCount:(await find()).conversations.flatMap(c=>c.lines).length,completedAt:new Date().toISOString(),method:'continuous'};
  for (const [token, code] of [['',401],['expired-token',401]]) {
    who=token;
    await request('study-completions','POST',completion,code);
    await request('memory','PUT',{id:name,action:'off'},code);
    const publicLesson=await find();
    assert.equal('studyCount' in publicLesson,false);assert.equal('memorized' in publicLesson,false);
  }
  assert.equal((await db.query('SELECT study_count,memorized FROM lessons WHERE id=$1',[name])).rows[0].study_count,0);
  assert.equal((await db.query('SELECT memorized FROM lessons WHERE id=$1',[name])).rows[0].memorized,false);
  assert.equal((await db.query('SELECT memorized FROM personal_memory WHERE lesson_id=$1',[name])).rows[0].memorized,true);
  assert.equal((await db.query('SELECT count(*)::int AS count FROM study_completions WHERE lesson_id=$1',[name])).rows[0].count,0);
  who='member-token';assert.equal((await request('study-completions','POST',completion)).studyCount,1);assert.equal((await find()).studyCount,1);assert.equal((await find()).memorized,false);
  who='admin-token';csrf='wrong';
  await request('study-completions','POST',completion,403);
  await request('memory','PUT',{id:name,action:'off'},403);csrf='test-csrf';
  await request('study-completions','POST',completion,403,{origin:'https://evil.example'});
  await request('study-completions','POST',completion,403,{origin:'http://127.0.0.1:43872'});
  assert.equal((await request('study-completions','POST',completion)).studyCount,1);
  assert.equal((await request('study-completions','POST',completion)).studyCount,1);
  await request('study-completions','POST',{...completion,eventId:'invalid'},400);
  await request('study-completions','POST',{...completion,id:'missing.json',eventId:'00000000-0000-4000-8000-000000000099'},404);
  await Promise.all([2,3,4].map(n=>request('study-completions','POST',{...completion,eventId:`00000000-0000-4000-8000-00000000000${n}`})));
  assert.equal((await find()).studyCount,4);
  who='admin-token';
  assert.deepEqual((await find()).conversations[0].lines[0].keyPhrase,['Hello']);
  assert.equal((await request('import','POST',{...payload(),modified:123456})).status,'unchanged');
  data.level='retired-field';data.tags=['ignored'];
  assert.equal((await request('import','POST',payload())).status,'unchanged');assert.equal('level' in await find(),false);
  // 제목이 같은 내용 변경은 확인 전에는 쓰지 않고, 승인 후 기존 ID·학습 기록을 보존한다.
  const original=await find();
  const changed={...payload(),name:'renamed-update.json',data:{...data,description:['수정한 설명']}};
  const prompt=await request('import','POST',changed);
  assert.equal(prompt.status,'confirmation_required');assert.equal(prompt.existing.id,name);
  assert.deepEqual(await find(),original);
  const approval={id:prompt.existing.id,revision:prompt.existing.revision};
  await request('import','POST',{...changed,confirmation:{...approval,revision:'0'.repeat(64)}},409);
  who='member-token';await request('import','POST',{...changed,confirmation:approval},403);who='admin-token';
  const approved=await request('import','POST',{...changed,confirmation:approval});
  assert.equal(approved.status,'updated');assert.equal(approved.id,name);
  assert.deepEqual((await find()).description,['수정한 설명']);
  assert.equal((await find()).studyCount,4);assert.equal((await find()).memorized,true);assert.equal((await find()).position,1);
  assert.equal((await request('lessons')).some(l=>l.id==='renamed-update.json'),false);
  await request('import','POST',{...changed,data:{...changed.data,description:['뒤늦은 덮어쓰기']},confirmation:approval},409);
  assert.deepEqual((await find()).description,['수정한 설명']);
  assert.equal((await request('import','POST',changed)).status,'unchanged');
  data.title='수정 자료';
  assert.equal((await request('import','POST',{...payload(),policy:'skip'})).status,'skipped');assert.equal((await find()).title,'검증 자료');
  data.conversations[0].lines.unshift({speaker:'A',text:'Inserted.'});
  assert.equal((await confirmedImport(payload())).status,'updated');assert.equal((await find()).position,2);assert.equal((await find()).studyCount,4);
  who='member-token';assert.equal((await find()).position,0);await request('progress','PUT',{id:name,position:1});
  who='admin-token';assert.equal((await find()).position,2);
  data.conversations[0].title='남은 대화';
  data.conversations[0].lines=[{speaker:'A',text:'Only remaining.'}];await confirmedImport(payload());assert.equal((await find()).position,0);
  await request('progress','PUT',{id:name,position:1},404);await request('progress','PUT',{id:name,position:-1},400);
  await request('import','POST',{...payload(),data:{title:42}},400);assert.equal((await find()).title,'수정 자료');
  const concurrent=await Promise.all(Array.from({length:3},()=>request('import','POST',{...payload(),name:`concurrent-${Math.random()}.json`,data:{...data,title:'동시 등록'}})));
  assert.equal(concurrent.filter(r=>r.status==='added').length,1);assert.equal(concurrent.filter(r=>r.status==='unchanged').length,2);
  // DB 제약 실패가 자료 교체 전체를 롤백하는지 확인한다.
  await db.query(`ALTER TABLE lines ADD CONSTRAINT verification_text CHECK (text <> 'reject-me')`);
  const before=await find();
  const rejected={...payload(),data:{...data,conversations:[{title:'롤백 검증',lines:[{speaker:'A',text:'reject-me'}]}]}};
  const rejectionPrompt=await request('import','POST',rejected);
  assert.equal(rejectionPrompt.status,'confirmation_required');
  await request('import','POST',{...rejected,confirmation:{id:rejectionPrompt.existing.id,revision:rejectionPrompt.existing.revision}},500);
  assert.deepEqual(await find(),before);
  await db.query('ALTER TABLE lines DROP CONSTRAINT verification_text');
  await db.query("INSERT INTO progress VALUES ('local',$1,0)",[name]);
  assert.equal((await request('admin/claim-progress','POST',{})).copied,true);assert.equal((await request('admin/claim-progress','POST',{})).copied,false);
  assert.equal((await db.query("SELECT count(*) FROM progress WHERE user_id='local'")).rows[0].count,'2');
  const login=await fetch(`${base}auth/login`,{redirect:'manual'});assert.equal(login.status,302);assert.ok(login.headers.get('set-cookie').includes('HttpOnly'));assert.ok(new URL(login.headers.get('location')).searchParams.get('code_challenge'));
  await request('auth/callback?code=invalid&state=invalid','GET',undefined,400);
  await stop();await start();assert.equal((await request('news/articles')).length,2);assert.deepEqual((await request('news/articles')).find(item=>item.id===editedStored.id),editedStored);assert.equal((await find()).memorized,true);await request('memory','PUT',{id:name,action:'off'});assert.equal((await find()).memorized,false);assert.equal((await find()).title,'수정 자료');assert.equal((await find()).studyCount,4);assert.equal((await request('lessons')).find(l=>l.id==='legacy.json').studyCount,1);
  for (const path of ['audio', 'audio/old/file', 'audio/old/export']) await request(path,'GET',undefined,404);
  await request('admin/audio','POST',{},404);
  await request('auth/logout','POST',{});await request('import','POST',payload(),401);
  await stop();await start('0');assert.deepEqual(await request('config'),{canImport:false});await request('import','POST',payload(),404);await request('news/import','POST',news,404);await request(editPath,'PUT',editBody,404);
  console.log('PASS: 업데이트 확인 전 무변경·승인 갱신·기존 ID/기록 보존·오래된 확인 거부·학습 횟수 기존 1/신규 0·로그인 사용자별 완료 저장·익명/만료 쓰기 차단·공개 관리 필드 숨김·중복/동시 요청·갱신/재시작 보존, 구형 DB 마이그레이션·기존 seed·진도 보존, 관리자/일반/익명/만료 권한, CSRF, 변경 해시, 갱신·문장 이동·보정, 동시 가져오기, 롤백, 공동 진도 복사, 음성 생성 API 제거, 로그아웃, 가져오기 기본 차단');
} finally { await stop();await db.end();await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);await admin.end();await rm(temp,{recursive:true,force:true}); }
