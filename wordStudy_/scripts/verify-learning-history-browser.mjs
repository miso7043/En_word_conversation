// 일회용 DB와 실제 로컬 앱/API를 사용한다. 음성 종료 이벤트만 모의 엔진으로 제어한다.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const connection=new URL(process.env.DATABASE_URL),admin=new pg.Pool({connectionString:connection.href});
const database=`history_browser_${Date.now()}`,prefix=JSON.parse(await readFile('.next/routes-manifest.json','utf8')).basePath;
const port=43890,origin=`http://127.0.0.1:${port}`,base=origin+prefix,secret='history-browser-fixture-secret-32-characters';
let child,browser,pool,output='';
await admin.query(`CREATE DATABASE ${database}`);
try{
 connection.pathname=`/${database}`;
 child=spawn(process.execPath,['--experimental-transform-types','server/index.ts'],{env:{...process.env,DATABASE_URL:connection.href,APP_BASE_PATH:prefix,PUBLIC_ORIGIN:origin,PORT:String(port),HOSTNAME_BIND:'127.0.0.1',NODE_ENV:'production',SESSION_SECRET:secret,ADMIN_USERNAME:'history-admin',ADMIN_PASSWORD_HASH:'test-only',ENABLE_IMPORT:'1'},stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',c=>output+=c);child.stderr.on('data',c=>output+=c);
 let ready=false;for(let i=0;i<120;i++){if(child.exitCode!==null)throw Error(output);try{if((await fetch(base+'/api/health')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}assert(ready,'검증 서버 기동 시간 초과');
 process.env.DATABASE_URL=connection.href;
 const store=await import('../server/store.ts');pool=store.pool;
 const {parseLesson}=await import('../shared/lesson.ts');
 await store.importLesson(parseLesson('history-fixture.json',{title:'History fixture',conversations:[{title:'세 문장',lines:[{speaker:'A',text:'First dialogue.'},{speaker:'B',text:'Second dialogue.'},{speaker:'C',text:'Last dialogue.'}]}]},0),'skip');
 await(await import('../server/news.ts')).importNews([{id:'history-news',title:'History news title',sentences:[{en:'First news.',ko:'첫째'},{en:'Second news.',ko:'둘째'},{en:'Last news.',ko:'셋째'}]}]);
 for(const[token,user]of[['a','learner-a'],['b','learner-b']])await pool.query("INSERT INTO auth_sessions(id,user_id,csrf,expires_at)VALUES($1,$2,'fixture-csrf',now()+interval '1 hour')",[createHash('sha256').update(secret).update(token).digest('hex'),user]);
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:1280,height:900}});
 await context.addInitScript(()=>{
  localStorage.setItem('study-settings-v1',JSON.stringify({readDescription:false,wake:false,rate:1}));
  window.spoken=[];window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
  const synth={paused:false,getVoices:()=>[{voiceURI:'fixture',name:'English adult',lang:'en-US'}],addEventListener(){},removeEventListener(){},cancel(){},pause(){synth.paused=true;},resume(){synth.paused=false;},speak:u=>{window.spoken.push(u);u.onstart?.();}};
  Object.defineProperty(window,'speechSynthesis',{value:synth});
 });
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 async function login(token){await context.clearCookies();if(token)await context.addCookies([{name:'ws_session',value:token,url:origin}]);}
 async function go(path){await page.goto(base+path);await page.waitForLoadState('networkidle');}
 async function repeatDialogue(index,times){
  await page.getByRole('button',{name:new RegExp(`· ${index+1}번째 대사 한 문장 반복$`)}).click();
  await page.waitForFunction(text=>window.spoken.at(-1)?.text===text,['First dialogue.','Second dialogue.','Last dialogue.'][index]);
  for(let i=0;i<times;i++){
   const length=await page.evaluate(()=>window.spoken.length);await page.evaluate(()=>window.spoken.at(-1).onend({elapsedTime:.1}));
   await page.waitForFunction(length=>window.spoken.length>length,length);
  }
 }
 async function events(owner,kind,id){return Number((await pool.query('SELECT count(*) FROM learning_events WHERE user_id=$1 AND kind=$2 AND material_id=$3',[owner,kind,id])).rows[0].count);}
 await login('a');await go('/?lesson=history-fixture.json');
 await page.getByText('학습 0회',{exact:true}).waitFor();assert.equal(await page.getByRole('checkbox',{name:/Memorized/}).count(),0);
 await repeatDialogue(0,5);await repeatDialogue(1,2);assert.equal(await events('learner-a','dialogue','history-fixture.json'),0);
 await repeatDialogue(2,1);await page.getByText('학습 1회',{exact:true}).waitFor();
 await page.getByRole('button',{name:'정지',exact:true}).click();const length=await page.evaluate(()=>window.spoken.length);await page.evaluate(()=>window.spoken.at(-1).onend());assert.equal(await page.evaluate(()=>window.spoken.length),length);
 await repeatDialogue(0,1);await page.reload();await page.waitForLoadState('networkidle');
 await repeatDialogue(1,1);assert.equal(await events('learner-a','dialogue','history-fixture.json'),1);await repeatDialogue(2,1);await page.getByText('학습 2회',{exact:true}).waitFor();
 await page.getByRole('button',{name:'정지',exact:true}).click();await page.setViewportSize({width:390,height:844});await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/tmp/learning-history-dialogue-mobile.png'});
 await login('b');await go('/?lesson=history-fixture.json');await page.getByText('학습 0회',{exact:true}).waitFor();await repeatDialogue(2,1);assert.equal(await events('learner-b','dialogue','history-fixture.json'),0);await repeatDialogue(0,1);await repeatDialogue(1,1);await page.getByText('학습 1회',{exact:true}).waitFor();
 await login('a');await go('/?tab=news&article=history-news');
 await page.getByText('학습 0회',{exact:true}).waitFor();await page.getByRole('button',{name:'한 문장 반복',exact:true}).click();
 await page.locator('.news-title-play').click();for(let i=0;i<3;i++)await page.evaluate(()=>window.spoken.at(-1).onend());assert.equal(await events('learner-a','news','history-news'),0);
 for(const[index,times]of[[0,5],[1,2]]){await page.locator('.news-english').nth(index).click();for(let i=0;i<times;i++)await page.evaluate(()=>window.spoken.at(-1).onend());}
 assert.equal(await events('learner-a','news','history-news'),0);
 await page.getByRole('button',{name:'대화연습',exact:true}).click();await page.getByRole('button',{name:'영어뉴스',exact:true}).click();await page.waitForLoadState('networkidle');
 await page.locator('.news-english').nth(2).click();await page.evaluate(()=>window.spoken.at(-1).onend());await page.getByText('학습 1회',{exact:true}).waitFor();
 await page.getByRole('button',{name:'정지',exact:true}).click();await page.getByRole('button',{name:'재생',exact:true}).click();
 for(let i=0;i<4;i++)await page.evaluate(()=>window.spoken.at(-1).onend());await page.getByText('학습 2회',{exact:true}).waitFor();
 await page.getByRole('button',{name:'동사 패턴',exact:true}).click();await page.getByRole('searchbox').fill('decide');
 await page.locator('.verb-card').getByText('학습 0회',{exact:true}).waitFor();
 for(let i=0;i<5;i++){await page.locator('.verb-example').first().click();await page.evaluate(()=>window.spoken.at(-1).onend());}
 assert.equal(await events('learner-a','verb-pattern','to-1'),0);
 await page.locator('.verb-example').nth(1).click();await page.evaluate(()=>window.spoken.at(-1).onend());await page.locator('.verb-card').getByText('학습 1회',{exact:true}).waitFor();
 await page.getByRole('button',{name:'전체 재생',exact:true}).click();await page.evaluate(()=>window.spoken.at(-1).onend());await page.evaluate(()=>window.spoken.at(-1).onend());await page.locator('.verb-card').getByText('학습 2회',{exact:true}).waitFor();
 await page.setViewportSize({width:1280,height:900});await page.screenshot({path:'/tmp/learning-history-verb-desktop.png'});
 // 전송 중 추가 완료가 생겨도 다음 주기까지 기다리지 않고 모든 이력을 전송한다.
 await page.route('**/api/study-completions',async route=>{await new Promise(r=>setTimeout(r,100));await route.continue();});
 await page.getByLabel('전체 반복',{exact:true}).check();await page.getByRole('button',{name:'전체 재생',exact:true}).click();
 await page.evaluate(()=>{for(let i=0;i<4;i++)window.spoken.at(-1).onend();});await page.getByRole('button',{name:'정지',exact:true}).click();
 await page.locator('.verb-card').getByText('학습 4회',{exact:true}).waitFor({timeout:10000});await page.unroute('**/api/study-completions');
 // 단어 단독 재생에서 전체로 전환할 때 원래 문장의 완료를 정확한 카드에 기록한다.
 await page.getByRole('searchbox').fill('계획 및 결정');
 await page.getByRole('button',{name:'choose 재생',exact:true}).click();await page.evaluate(()=>window.spoken.at(-1).onend());
 const convertingLength=await page.evaluate(()=>window.spoken.length);await page.getByRole('button',{name:'전체 재생',exact:true}).click();assert.equal(await page.evaluate(()=>window.spoken.length),convertingLength);
 await page.evaluate(()=>window.spoken.at(-1).onend());await page.locator('.verb-card').filter({has:page.getByRole('heading',{name:'choose',exact:true})}).getByText('학습 1회',{exact:true}).waitFor();await page.getByRole('button',{name:'정지',exact:true}).click();
 assert.equal((await pool.query("SELECT method FROM learning_events WHERE user_id='learner-a' AND kind='verb-pattern' AND material_id='to-3'")).rows[0].method,'mixed');
 await page.getByRole('button',{name:'둘 다 가능',exact:true}).click();await page.getByRole('searchbox').fill('Remember');
 for(let i=0;i<3;i++){await page.locator('.verb-example').nth(i).click();await page.evaluate(()=>window.spoken.at(-1).onend());}
 await page.locator('.verb-card').getByText('학습 0회',{exact:true}).waitFor();await page.locator('.verb-example').nth(3).click();await page.evaluate(()=>window.spoken.at(-1).onend());await page.locator('.verb-card').getByText('학습 1회',{exact:true}).waitFor();
 // 서버 저장은 성공했지만 응답이 끊어진 경우에도 같은 완료 ID를 재전송하여 한 번만 집계한다.
 let lost=false;await page.route('**/api/study-completions',async route=>{if(!lost&&route.request().postDataJSON().id==='to-2'){lost=true;await route.fetch();await route.abort('failed');}else await route.continue();});
 await page.getByRole('button',{name:'to부정사',exact:true}).click();await page.getByRole('searchbox').fill('plan');
 // 소망·설명에 plan이 포함된 다른 카드는 제외하고 정확한 동사 카드만 선택한다.
 const plan=page.locator('.verb-card').filter({has:page.getByRole('heading',{name:'plan',exact:true})});
 await plan.locator('.verb-example').first().click();await page.evaluate(()=>window.spoken.at(-1).onend());await plan.locator('.verb-example').nth(1).click();await page.evaluate(()=>window.spoken.at(-1).onend());
 await page.getByRole('button',{name:'학습 기록 재시도',exact:true}).waitFor();assert.equal(await events('learner-a','verb-pattern','to-2'),1);
 await page.reload();await page.waitForLoadState('networkidle');await page.getByRole('searchbox').fill('plan');await page.locator('.verb-card').filter({has:page.getByRole('heading',{name:'plan',exact:true})}).getByText('학습 1회',{exact:true}).waitFor();
 assert.equal(await events('learner-a','verb-pattern','to-2'),1);
 const state=await page.evaluate(()=>JSON.parse(localStorage.getItem('learning-history-v1:learner-a')));assert.equal(state.pending.length,0);
 // 비로그인 듣기는 어느 사용자에게도 기록하지 않는다.
 const total=Number((await pool.query('SELECT count(*) FROM learning_events')).rows[0].count);
 await login('');await go('/?lesson=history-fixture.json');assert.equal(await page.getByText(/학습 \d+회/).count(),0);
 for(let i=0;i<3;i++)await repeatDialogue(i,1);
 assert.equal(Number((await pool.query('SELECT count(*) FROM learning_events')).rows[0].count),total);
 const rows=(await pool.query('SELECT user_id,kind,method,sentence_count,completed_at,recorded_at,source FROM learning_events')).rows;
 assert(rows.every(r=>r.completed_at instanceof Date&&r.recorded_at instanceof Date&&r.source==='live'));
 assert(rows.some(r=>r.user_id==='learner-b'&&r.kind==='dialogue'));assert(rows.some(r=>r.kind==='news'));assert(rows.some(r=>r.kind==='verb-pattern'&&r.sentence_count===4));
 assert.deepEqual(errors,[]);
 console.log('PASS: 실제 앱/API/DB로 대화 첫 문장5회·둘째2회·마지막 완료/초기화, 재시작·화면 전환 누적, 일반 사용자별 분리, 뉴스 제목 제외·개별/전체 완료, 동사 카드 2/4예문 완료·횟수, 응답 유실 후 중복 없는 재전송·새로고침, 비로그인 제외·완료 시각 저장');
}finally{
 await browser?.close();if(child&&child.exitCode===null){child.kill('SIGTERM');await Promise.race([once(child,'exit'),new Promise(r=>setTimeout(r,5000))]);if(child.exitCode===null){child.kill('SIGKILL');await once(child,'exit');}}
 await pool?.end();await admin.query(`DROP DATABASE ${database} WITH(FORCE)`);await admin.end();
}
