// 운영 DB 대신 별도 일회용 DB를 만들고 실제 Next 앱으로 검증한다.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile,mkdir} from 'node:fs/promises';
import pg from 'pg';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const connection=new URL(process.env.DATABASE_URL),admin=new pg.Pool({connectionString:connection.href});
const database=`speed_toast_browser_${Date.now()}`,prefix=JSON.parse(await readFile('.next/routes-manifest.json','utf8')).basePath;
const port=43894,origin=`http://127.0.0.1:${port}`,base=origin+prefix,secret='dashboard-browser-fixture-secret-32-characters';
let child,browser,pool,output='';
await admin.query(`CREATE DATABASE ${database}`);
try{
 connection.pathname=`/${database}`;
 child=spawn(process.execPath,['--experimental-transform-types','server/index.ts'],{env:{...process.env,DATABASE_URL:connection.href,APP_BASE_PATH:prefix,PUBLIC_ORIGIN:origin,PORT:String(port),HOSTNAME_BIND:'127.0.0.1',NODE_ENV:'production',SESSION_SECRET:secret,ADMIN_USERNAME:'dashboard-admin',ADMIN_PASSWORD_HASH:'test-only',ENABLE_IMPORT:'1'},stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',c=>output+=c);child.stderr.on('data',c=>output+=c);
 let ready=false;for(let i=0;i<120;i++){if(child.exitCode!==null)throw Error(output);try{if((await fetch(base+'/api/health')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}assert(ready,output);
 process.env.DATABASE_URL=connection.href;
 const store=await import('../server/store.ts');pool=store.pool;
 const {parseLesson}=await import('../shared/lesson.ts');
 for(const name of ['Alpha','Beta','Gamma'])await store.importLesson(parseLesson(`${name}.json`,{title:name,conversations:[{lines:[{speaker:'A',text:'Hello there.'}]}]},0),'skip');
 await(await import('../server/news.ts')).importNews([{id:'dashboard-news',title:'Dashboard news',sentences:[{en:'First news.',ko:'첫째'}],vocabulary:[{word:'Alpha',description:'첫째 단어'}]}]);
 for(const[token,user]of[['a','learner-a'],['b','learner-b']])await pool.query("INSERT INTO auth_sessions(id,user_id,csrf,expires_at)VALUES($1,$2,'fixture-csrf',now()+interval '1 hour')",[createHash('sha256').update(secret).update(token).digest('hex'),user]);
 await pool.query(`INSERT INTO personal_memory(user_id,lesson_id,memorized,checked_at,next_review_at,stage) VALUES('learner-a','Beta.json',true,now()-interval '10 days',now()-interval '7 days',0)`);
 const topics=(await import('../server/expressions.ts')).listExpressions();
 const rememberedExpression=topics[0].items[0];
 await pool.query(`INSERT INTO expression_memory(user_id,expression_id,memorized,checked_at,next_review_at,stage) VALUES('learner-a',$1,true,now()-interval '10 days',now()-interval '7 days',0)`,[rememberedExpression.id]);
 const {recordLearning}=await import('../server/learning-history.ts');
 const lesson=(await store.listLessons()).find(l=>l.id==='Alpha.json');
 await recordLearning('learner-a',{kind:'dialogue',id:lesson.id,version:lesson.revision,sentenceCount:1,eventId:crypto.randomUUID(),completedAt:new Date().toISOString(),method:'single'});
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'no-preference'});
 await context.addInitScript(()=>{
  localStorage.setItem('study-settings-v1',JSON.stringify({readDescription:false,wake:false,rate:1}));
  window.spoken=[];window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
  const synth={paused:false,getVoices:()=>[{voiceURI:'fixture',name:'English adult',lang:'en-US'}],addEventListener(){},removeEventListener(){},cancel(){},pause(){synth.paused=true;},resume(){synth.paused=false;},speak:u=>{window.spoken.push(u);u.onstart?.();}};
  Object.defineProperty(window,'speechSynthesis',{value:synth});
 });
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 async function login(token){await context.clearCookies();if(token)await context.addCookies([{name:'ws_session',value:token,url:origin}]);}
 async function go(path){await page.goto(base+path);await page.waitForLoadState('networkidle');}

 const toast=()=>page.locator('.setting-toast span');
 for(const tab of ['dialogues','news','verb-patterns','expressions','sentences']){
  await go(tab==='dialogues'?'/?lesson=Alpha.json':'/?tab='+tab);
  await page.evaluate(()=>document.activeElement?.blur());
  await page.keyboard.press('ArrowUp');await toast().filter({hasText:'재생 속도 1.05배'}).waitFor();
  assert.equal(await toast().evaluate(el=>getComputedStyle(el).animationName),'toast-rise');
  await page.evaluate(()=>{window.previousToast=document.querySelector('.setting-toast span');});
  await page.keyboard.press('ArrowDown');await toast().filter({hasText:'재생 속도 1.00배'}).waitFor();
  assert.equal(await page.evaluate(()=>window.previousToast.isConnected),false);
  await page.evaluate(()=>{for(let i=0;i<4;i++)window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowUp',bubbles:true,cancelable:true}));});
  await toast().filter({hasText:'재생 속도 1.20배'}).waitFor();
  assert.equal(await toast().count(),1);
  await page.evaluate(()=>{window.previousToast=document.querySelector('.setting-toast span');window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowDown',repeat:true,bubbles:true,cancelable:true}));});
  assert.equal(await page.evaluate(()=>window.previousToast===document.querySelector('.setting-toast span')),true);
  await page.evaluate(()=>{const input=document.createElement('input');input.id='toast-edit-fixture';document.body.append(input);input.focus();});
  await page.keyboard.press('ArrowDown');assert.equal(await toast().innerText(),'재생 속도 1.20배');
  await page.evaluate(()=>document.getElementById('toast-edit-fixture').remove());
  await page.evaluate(()=>{for(let i=0;i<50;i++)window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowUp',bubbles:true,cancelable:true}));});
  await toast().filter({hasText:'재생 속도 1.50배'}).waitFor();
  await page.evaluate(()=>{for(let i=0;i<50;i++)window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowDown',bubbles:true,cancelable:true}));});
  await toast().filter({hasText:'재생 속도 0.50배'}).waitFor();
  await page.evaluate(()=>{window.previousToast=document.querySelector('.setting-toast span');});
  await page.keyboard.press('ArrowDown');await toast().filter({hasText:'재생 속도 0.50배'}).waitFor();
  assert.equal(await page.evaluate(()=>window.previousToast.isConnected),false);
  assert.equal(await toast().count(),1);
  if(tab==='news'){
   await mkdir('/tmp/wordstudy-speed-toast-qa',{recursive:true});
   await page.screenshot({path:'/tmp/wordstudy-speed-toast-qa/desktop.png'});
  }
  await page.waitForFunction(()=>!document.querySelector('.setting-toast span'),undefined,{timeout:4000});
 }
 await page.setViewportSize({width:390,height:844});
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.keyboard.press('ArrowUp');await toast().filter({hasText:'재생 속도 0.55배'}).waitFor();
 assert.equal(await toast().evaluate(el=>getComputedStyle(el).animationName),'none');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.screenshot({path:'/tmp/wordstudy-speed-toast-qa/mobile.png'});
 await login('a');await go('/?tab=dashboard');
 await page.getByRole('tab',{name:'영어표현',exact:true}).click();
 await page.getByRole('button',{name:'여기서 학습',exact:true}).first().click();
 await page.evaluate(()=>document.activeElement?.blur());
 await page.keyboard.press('ArrowUp');await toast().filter({hasText:'재생 속도 1.05배'}).waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS: 대화/뉴스/동사패턴/표현/문장읽기 및 대시보드 표현의 배속 토스트, 연속 4회 누적·이전 DOM 교체·단일 알림, 0.50/1.50 경계, 반복 입력/편집 보호, 2.6초 자동 숨김, 상승 애니메이션·동작 줄이기·390px 표시');
}catch(error){console.error('속도 토스트 진단:',await browser?.contexts()[0]?.pages()[0]?.locator('body').innerText());throw error;}finally{
 await browser?.close();if(child){child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));}
 await pool?.end();await admin.query(`DROP DATABASE ${database} WITH(FORCE)`);await admin.end();
}
