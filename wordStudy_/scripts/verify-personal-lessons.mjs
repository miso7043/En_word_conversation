// 운영 DATABASE_URL 대신 명시한 별도 검증 서버에 임시 DB를 만들고 제거한다.
import assert from 'node:assert/strict';
import { createHash, randomUUID, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
if (!process.env.PERSONAL_TEST_DATABASE_URL) throw Error('별도 검증용 PERSONAL_TEST_DATABASE_URL이 필요합니다.');
const admin = new pg.Pool({ connectionString: process.env.PERSONAL_TEST_DATABASE_URL });
const database = `personal_verify_${Date.now()}`, temp = await mkdtemp(join(tmpdir(), 'personal-lessons-'));
let pool;
await admin.query(`CREATE DATABASE ${database}`);
try {
  const url = new URL(process.env.PERSONAL_TEST_DATABASE_URL); url.pathname = `/${database}`; process.env.DATABASE_URL = url.href;
  const owner='111111111111111111111',a='222222222222222222222',b='333333333333333333333',source='local:personal-fixture';
  const config=join(temp,'access.json');await writeFile(config,JSON.stringify({adminGoogleIds:[]}));
  Object.assign(process.env,{ACCESS_CONFIG:config,GOOGLE_CLIENT_ID:'fixture-google',GOOGLE_CLIENT_SECRET:'fixture-google-secret',SESSION_SECRET:'fixture-personal-secret-at-least-32-characters',PUBLIC_ORIGIN:'http://localhost:43889',APP_BASE_PATH:'',ENABLE_IMPORT:'1',LEGACY_STUDY_USER_ID:'',LESSON_OWNER_GOOGLE_ID:''});
  const store=await import('../server/store.ts');pool=store.pool;
  const {migrate}=await import('drizzle-orm/node-postgres/migrator');
  const old=join(temp,'old');await mkdir(join(old,'meta'),{recursive:true});
  const journal=JSON.parse(await readFile('drizzle/meta/_journal.json','utf8'));journal.entries=journal.entries.filter(e=>e.idx<13);
  await writeFile(join(old,'meta/_journal.json'),JSON.stringify(journal));for(const e of journal.entries)await copyFile(`drizzle/${e.tag}.sql`,join(old,`${e.tag}.sql`));
  await migrate(store.db,{migrationsFolder:old});
  await pool.query("INSERT INTO lessons(id,title,description,revision) VALUES('legacy-private.json','Legacy private',ARRAY['Keep original'],'original')");
  await pool.query("INSERT INTO conversations(lesson_id,ordinal,title,description) VALUES('legacy-private.json',0,'Original',ARRAY[]::text[])");
  await pool.query("INSERT INTO lines(lesson_id,conversation_ordinal,ordinal,speaker,text) VALUES('legacy-private.json',0,0,'A','Original private sentence.')");
  await pool.query("INSERT INTO learning_events(user_id,event_id,kind,material_id,material_title,material_version,sentence_count,method,completed_at,source,time_basis) VALUES($1,$2,'dialogue','legacy-private.json','Legacy private','original',1,'single',now(),'live','client_completion')",[source,randomUUID()]);
  await pool.query("INSERT INTO progress VALUES($1,'legacy-private.json',0)",[source]);
  await pool.query("INSERT INTO personal_memory(user_id,lesson_id,memorized,stage) VALUES($1,'legacy-private.json',true,2)",[source]);
  const before=(await pool.query('SELECT * FROM learning_events WHERE user_id=$1',[source])).rows.map(row=>({...row,material_category:'word'}));
  await migrate(store.db,{migrationsFolder:'drizzle'});
  const {initializePersonalization}=await import('../server/personalization.ts');
  assert.equal((await initializePersonalization()).pendingOwner,true);assert.equal((await store.listLessons()).length,6);
  await assert.rejects(initializePersonalization({migrateExisting:true}),/Google 관리자/);
  await writeFile(config,JSON.stringify({adminGoogleIds:[owner]}));
  await assert.rejects(initializePersonalization({migrateExisting:true}),/먼저 로그인/);
  await pool.query("INSERT INTO auth_sessions(id,user_id,csrf,expires_at) VALUES('migration-google-fixture',$1,'migration-csrf',now()+interval '1 hour')",[owner]);
  await pool.query("INSERT INTO lessons(id,title,description,owner_user_id,source_name) VALUES('personal-existing-fixture.json','Already owned',ARRAY[]::text[],$1,'legacy-private.json')",[owner]);
  await initializePersonalization({migrateExisting:true});await initializePersonalization({migrateExisting:true});
  assert.equal((await pool.query("SELECT source_name FROM lessons WHERE id='legacy-private.json'")).rows[0].source_name,null,'이전 전 등록한 같은 파일명 개인 자료를 덮어쓰지 않는다');
  assert.deepEqual((await pool.query('SELECT * FROM learning_events WHERE user_id=$1',[source])).rows,before);
  assert.deepEqual((await pool.query('SELECT * FROM learning_events WHERE user_id=$1',[owner])).rows,before.map(r=>({...r,user_id:owner})));
  assert.equal((await pool.query('SELECT stage FROM personal_memory WHERE user_id=$1',[owner])).rows[0].stage,2);
  assert.equal((await store.listLessons(owner)).length,8);assert.equal((await store.listLessons(a)).length,6);
  console.log('PASS: 구버전 DB 이전·관리자 설정 전 비공개 보존·기본 6개·명시적 Google 이전·원본 보존·재실행 중복 없음');
  const {apiRouter}=await import('../server/api.ts');const {safeReturnTo}=await import('../server/auth.ts');
  for(const value of ['https://evil.invalid/','//evil.invalid/','/\\evil.invalid/','/\ninvalid'])assert.equal(safeReturnTo(value),'/');
  assert.equal(safeReturnTo('/?tab=news'),'/?tab=news');
  for(const [token,user]of [['admin',owner],['a',a],['b',b],['old-local',source]]){
    const digest=createHash('sha256').update(process.env.SESSION_SECRET).update(token).digest('hex');
    await pool.query("INSERT INTO auth_sessions(id,user_id,csrf,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')",[digest,user,`csrf-${token}`]);
  }
  async function request(path,method='GET',body,token,expectedUser){
    const response=await apiRouter.handle(new Request(`${process.env.PUBLIC_ORIGIN}/api/${path}`,{method,headers:{origin:process.env.PUBLIC_ORIGIN,...(body?{'content-type':'application/json'}:{}),...(token?{cookie:`ws_session=${token}`,'x-csrf-token':`csrf-${token}`} : {}),...(expectedUser?{'x-study-user':expectedUser}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})}));
    return {status:response.status,headers:response.headers,data:response.headers.has('location')?null:await response.json()};
  }
  const sessionDigest=createHash('sha256').update(process.env.SESSION_SECRET).update('a').digest('hex');
  await pool.query("UPDATE auth_sessions SET last_activity_at=now()-interval '90 minutes' WHERE id=$1",[sessionDigest]);
  const activityBefore=(await pool.query('SELECT last_activity_at FROM auth_sessions WHERE id=$1',[sessionDigest])).rows[0].last_activity_at;
  assert.ok((await request('auth/session','GET',undefined,'a')).data.user);
  assert.deepEqual((await pool.query('SELECT last_activity_at FROM auth_sessions WHERE id=$1',[sessionDigest])).rows[0].last_activity_at,activityBefore,'상태 확인은 활동을 연장하지 않는다');
  assert.equal((await request('auth/activity','POST',{},'a')).status,200);
  const activityAfter=(await pool.query('SELECT last_activity_at FROM auth_sessions WHERE id=$1',[sessionDigest])).rows[0].last_activity_at;
  assert.ok(activityAfter>activityBefore);
  await request('auth/activity','POST',{},'a');
  assert.deepEqual((await pool.query('SELECT last_activity_at FROM auth_sessions WHERE id=$1',[sessionDigest])).rows[0].last_activity_at,activityAfter,'1분 내 중복 쓰기 없음');
  await pool.query("UPDATE auth_sessions SET last_activity_at=now()-interval '2 hours' WHERE id=$1",[sessionDigest]);
  assert.equal((await request('auth/session','GET',undefined,'a')).data.user,null);
  assert.equal((await request('auth/activity','POST',{},'a')).status,401,'만료 세션 재활성화 차단');
  assert.ok((await request('auth/session','GET',undefined,'b')).data.user,'다른 세션 보존');
  await pool.query('UPDATE auth_sessions SET last_activity_at=now() WHERE id=$1',[sessionDigest]);
  console.log('PASS: 2시간 만료·상태 확인 미연장·활동 갱신·1분 쓰기 제한·만료 복구 차단·세션 격리');
  assert.equal((await request('auth/login','POST',{username:'old',password:'old'})).status,404);
  assert.equal((await request('auth/session','GET',undefined,'old-local')).data.user,null);
  assert.equal((await request('auth/session','GET',undefined,'admin')).data.user.legacySource,source);
  const login=await request('auth/login?returnTo=%2Fadministration');assert.equal(login.status,302);assert.equal(new URL(login.headers.get('location')).origin,'https://accounts.google.com');
  assert.equal((await pool.query('SELECT return_to FROM auth_sessions WHERE user_id IS NULL')).rows[0].return_to,'/administration');
  assert.equal((await request('lessons')).data.length,6);assert.equal((await request('config','GET',undefined,'a')).data.canImport,true);assert.equal((await request('config','GET',undefined,'a')).data.canManageNews,false);
  // Google의 응답만 fixture로 대체하고 코드 교환·서명 검증·세션·복귀 경로는 실제 경로를 검증한다.
  const pendingGoogle=(await pool.query('SELECT * FROM auth_sessions WHERE user_id IS NULL')).rows[0];
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const now=Math.floor(Date.now()/1000);
  const encoded=[{alg:'RS256',kid:'personal-verify-key'},{sub:a,iss:'https://accounts.google.com',aud:process.env.GOOGLE_CLIENT_ID,iat:now,exp:now+3600,nonce:pendingGoogle.nonce}].map(v=>Buffer.from(JSON.stringify(v)).toString('base64url')).join('.');
  const idToken=encoded+'.'+sign('RSA-SHA256',Buffer.from(encoded),privateKey).toString('base64url');
  const originalFetch=globalThis.fetch;
  const callbackCookie=login.headers.get('set-cookie').split(';')[0];
  try{
    globalThis.fetch=async(target,options)=>{
      if(String(target)==='https://oauth2.googleapis.com/token'){
        assert.equal(options.body.get('code_verifier'),pendingGoogle.verifier);
        return new Response(JSON.stringify({id_token:idToken}));
      }
      assert.equal(String(target),'https://www.googleapis.com/oauth2/v3/certs');
      return new Response(JSON.stringify({keys:[{...publicKey.export({format:'jwk'}),kid:'personal-verify-key'}]}));
    };
    const callbackRequest=()=>new Request(process.env.PUBLIC_ORIGIN+'/api/auth/callback?code=fixture&state='+encodeURIComponent(pendingGoogle.state),{headers:{cookie:callbackCookie}});
    const callback=await apiRouter.handle(callbackRequest());assert.equal(callback.status,302);assert.equal(callback.headers.get('location'),'/administration');
    const session=await apiRouter.handle(new Request(process.env.PUBLIC_ORIGIN+'/api/auth/session',{headers:{cookie:callback.headers.get('set-cookie').split(';')[0]}}));
    assert.equal((await session.json()).user.sub,a);
    assert.equal(Number((await pool.query('SELECT count(*) FROM user_login_history')).rows[0].count),1,'성공한 로그인만 별도 이력 저장');
    assert.equal((await apiRouter.handle(callbackRequest())).status,400,'소비한 Google 로그인 요청 재사용 차단');
  }finally{globalThis.fetch=originalFetch;}
  const payload={name:'same.json',modified:0,data:{title:'Private same',ownerUserId:owner,isDefault:true,conversations:[{title:'Own block',lines:[{speaker:'A',text:'Private line.'}]}]}};
  const addedA=await request('my-lessons','POST',payload,'a'),addedB=await request('my-lessons','POST',payload,'b');
  assert.equal(addedA.status,200,JSON.stringify(addedA));assert.equal(addedA.data.status,'added');assert.notEqual(addedA.data.id,addedB.data.id);
  const listA=(await request('lessons','GET',undefined,'a')).data,listB=(await request('lessons','GET',undefined,'b')).data;
  assert.equal(listA.length,7);assert.equal(listB.length,7);assert(!JSON.stringify(listA).includes(addedB.data.id));assert(!JSON.stringify(listB).includes(addedA.data.id));
  const privateA=listA.find(l=>l.id===addedA.data.id),basic=listA.find(l=>l.isDefault);
  assert.equal(privateA.canEdit,true);assert.equal(privateA.isDefault,false);assert.equal(basic.canEdit,false);
  const basicBefore=(await pool.query('SELECT * FROM lessons WHERE id=$1',[basic.id])).rows;
  for(const token of ['a','admin'])for(const prefix of ['my-lessons','lessons']){
    const data=token==='admin'?{title:basic.title,description:basic.description,conversations:basic.conversations,...(basic.date?{date:basic.date}:{})}:payload.data;
    assert.equal((await request(`${prefix}/${basic.id}`,'PUT',{text:JSON.stringify(data),expectedRevision:basic.revision},token)).status,token==='admin'?200:403);
    assert.equal((await request(`${prefix}/${basic.id}`,'DELETE',{expectedRevision:basic.revision},token)).status,403);
  }
  assert.deepEqual((await pool.query('SELECT * FROM lessons WHERE id=$1',[basic.id])).rows,basicBefore);
  const ownBasic=await request('my-lessons','POST',{name:basic.id,modified:0,data:{title:basic.title,conversations:[{lines:[{speaker:'A',text:'My version of the same word.'}]}]}},'a');
  assert.equal(ownBasic.status,409);
  assert.deepEqual((await pool.query('SELECT * FROM lessons WHERE id=$1',[basic.id])).rows,basicBefore);
  assert.equal((await request(`my-lessons/${privateA.id}`,'DELETE',{expectedRevision:privateA.revision},'b')).status,403);
  assert.equal((await request('progress','PUT',{id:privateA.id,position:0},'b')).status,404);
  assert.equal((await request('memory','PUT',{id:privateA.id,action:'on'},'b')).status,404);
  const completion={id:privateA.id,eventId:randomUUID(),kind:'dialogue',version:privateA.revision,sentenceCount:1,completedAt:new Date().toISOString(),method:'single'};
  assert.equal((await request('study-completions','POST',completion,'b',a)).status,401);
  assert.equal((await request('study-completions','POST',completion,'b')).status,404);assert.equal((await request('study-completions','POST',completion,'a')).data.studyCount,1);assert.equal((await request('study-records','GET',undefined,'b')).data.length,0);
  const sameEvent={...completion,id:basic.id,version:basic.revision,sentenceCount:basic.conversations.flatMap(c=>c.lines).length,eventId:randomUUID()};
  assert.equal((await request('study-completions','POST',sameEvent,'a')).data.studyCount,1);assert.equal((await request('study-completions','POST',sameEvent,'b')).data.studyCount,1);
  const changed={...payload,data:{...payload.data,title:'Changed private'}};
  const duplicate=await request('my-lessons','POST',changed,'a');assert.equal(duplicate.data.status,'confirmation_required');
  assert.equal((await request('my-lessons','POST',{...changed,confirmation:duplicate.data.existing},'a')).data.status,'updated');
  assert.equal((await request(`my-lessons/${privateA.id}`,'PUT',{text:JSON.stringify(payload.data),expectedRevision:privateA.revision},'a')).status,409);
  assert.equal((await request('my-lessons','POST',{...payload,name:'../bad.json'},'a')).status,400);assert.equal((await request('my-lessons','POST',payload)).status,401);
  console.log('PASS: Google 전용 경로·복귀·사용자별 등록/중복/수정·기본 관리자만 변경·기본 동명 등록 차단·타인 진도/이력/기억 차단·동일 이벤트 사용자 격리');
  const article={id:'personal-news',title:'Public news',kr_title:'',publisher:'',published_date:'',source_url:'',source_label:'',sentences:[{en:'Public sentence.',ko:'공개 문장'}],vocabulary:[{word:'Private same',description:'Public definition',lesson_id:null}]};
  assert.equal((await request('news/import','POST',[article],'a')).status,403);assert.equal((await request('news/import','POST',[article],'admin')).status,200);
  const anonymousNews=(await request('news/articles')).data;assert.equal(anonymousNews[0].vocabulary[0].lesson_id,null);
  assert.equal((await request('news/articles','GET',undefined,'b')).data[0].vocabulary[0].lesson_id,addedB.data.id);
  const {loadPublicStudy}=await import('../server/public-study.ts');assert.equal((await loadPublicStudy('dialogues',privateA.id,'')).lessons.length,6);
  assert(!JSON.stringify(anonymousNews).includes(addedB.data.id));assert.equal((await request('study-dashboard')).status,401);
  assert.equal((await request('auth/logout','POST',{},'b')).status,200);assert.equal((await request('auth/session','GET',undefined,'b')).data.user,null);
  console.log('PASS: 뉴스 관리자 권한·개인 대화 링크·공개 SSR 비노출·대시보드 인증·로그아웃');
  if(process.env.PERSONAL_QUOTA_VERIFY==='1'){
    const {verifyRegistrationQuota}=await import('./verify-registration-quota.mjs');await verifyRegistrationQuota({pool,request,owner});
  }
  if(process.env.PERSONAL_BROWSER_VERIFY==='1'){
    const {verifyPersonalBrowser}=await import('./verify-personal-browser.mjs');await verifyPersonalBrowser({databaseUrl:url.href,config,users:{owner,a,b,source},pool});
  }
}finally{
  if(pool)await pool.end();
  // 닫히는 연결을 강제로 끊지 않고 실제 연결 종료를 기다린다.
  for(let attempt=0;;attempt++){
    try{await admin.query(`DROP DATABASE ${database}`);break;}
    catch(error){if(error.code!=='55006'||attempt>=50)throw error;await new Promise(resolve=>setTimeout(resolve,100));}
  }
  await admin.end();await rm(temp,{recursive:true,force:true});
}
