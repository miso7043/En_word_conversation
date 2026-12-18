// 운영 DB 대신 별도 일회용 DB를 만들고 실제 Next 앱으로 검증한다.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile,mkdir} from 'node:fs/promises';
import pg from 'pg';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const connection=new URL(process.env.DATABASE_URL),admin=new pg.Pool({connectionString:connection.href});
const database=`dashboard_browser_${Date.now()}`,prefix=JSON.parse(await readFile('.next/routes-manifest.json','utf8')).basePath;
const port=43892,origin=`http://127.0.0.1:${port}`,base=origin+prefix,secret='dashboard-browser-fixture-secret-32-characters';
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
 await pool.query(`INSERT INTO personal_memory VALUES('learner-a','Beta.json',true,now()-interval '10 days',now()-interval '7 days',0)`);
 const {recordLearning}=await import('../server/learning-history.ts');
 const lesson=(await store.listLessons()).find(l=>l.id==='Alpha.json');
 await recordLearning('learner-a',{kind:'dialogue',id:lesson.id,version:lesson.revision,sentenceCount:1,eventId:crypto.randomUUID(),completedAt:new Date().toISOString(),method:'single'});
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
 await login('a');await go('/?tab=dashboard');
 await page.getByRole('heading',{name:'학습 대시보드',exact:true}).waitFor();
 assert.equal(await page.getByRole('img',{name:/최근 .* 학습/}).count(),2);
 const menu=page.getByRole('navigation',{name:'학습 메뉴'});
 assert.deepEqual(await menu.getByRole('button').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label'))),['대시보드','대화연습','영어뉴스','동사 패턴','영어 표현','문장읽기']);
 const unlearned=page.locator('section').filter({has:page.getByRole('heading',{name:/^미학습/})});
 assert.equal(await unlearned.getByRole('button',{name:'Gamma',exact:true}).count(),1);
 assert.equal(await unlearned.getByRole('button',{name:'Alpha',exact:true}).count(),0);
 await page.getByRole('button',{name:'기억나요',exact:true}).click();
 await page.waitForFunction(()=>!document.querySelector('button[disabled]'));
 assert.equal((await pool.query("SELECT stage FROM personal_memory WHERE user_id='learner-a' AND lesson_id='Beta.json'")).rows[0].stage,1);
 await mkdir('/tmp/wordstudy-dashboard-qa',{recursive:true});
 await page.screenshot({path:'/tmp/wordstudy-dashboard-qa/desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});
 await page.waitForFunction(()=>[...document.querySelectorAll('.dashboard-chart')].every(el=>el.scrollLeft>0));
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.screenshot({path:'/tmp/wordstudy-dashboard-qa/mobile.png',fullPage:true});
 // 대화 아이콘 토글/새로고침/실패와 읽기 전용 뉴스 표시
 await go('/?lesson=Alpha.json');await page.getByRole('button',{name:'자료 선택',exact:true}).click();
 const dialog=page.getByRole('dialog');
 const toggle=dialog.getByRole('button',{name:'Alpha: 기억하기',exact:true});await toggle.click();
 await dialog.getByRole('button',{name:'Alpha: 기억 중, 해제',exact:true}).waitFor();
 assert.equal(await dialog.getByRole('checkbox',{name:'Alpha 연속 재생 선택'}).count(),1);
 await go('/?tab=news&article=dashboard-news');
 const vocabulary=page.getByRole('region',{name:'뉴스 단어'});
 await vocabulary.getByRole('img',{name:'기억 중'}).waitFor();
 assert.equal(await vocabulary.getByRole('button').count(),0);
 assert.equal(await vocabulary.getByLabel('학습 1회').innerText(),'1');
 await login('b');await go('/?tab=news&article=dashboard-news');assert.equal(await vocabulary.getByRole('img',{name:'기억 중'}).count(),0);assert.equal(await vocabulary.getByLabel('학습 0회').innerText(),'0');
 await go('/?tab=dashboard');await page.getByText('이번 주 완료 0회',{exact:true}).waitFor();assert.equal(await page.getByText('이번 주 완료 0회',{exact:true}).innerText(),'이번 주 완료 0회');
 await login('a');
 // 기록 로딩 실패가 0회가 되지 않고 재시도되는지 확인
 await page.route('**/api/study-records',route=>route.fulfill({status:500,json:{message:'fixture'}}));
 await go('/?tab=dashboard');await page.getByRole('button',{name:'학습 기록 재시도'}).waitFor();assert.equal(await page.getByText('이번 주 완료 0회').count(),0);
 await page.unroute('**/api/study-records');await page.getByRole('button',{name:'학습 기록 재시도'}).click();await page.getByText('이번 주 완료 1회').waitFor();
 // 학습 기록이 늦게 도착해도 재생 중인 주제와 재생 순서는 고정한다.
 const topics=(await import('../server/expressions.ts')).listExpressions();
 const summaries=topics.flatMap((t,ti)=>t.items.map((item,ii)=>({kind:'expression',id:item.id,studyCount:ti===4&&ii===0?1:2,lastStudiedAt:new Date().toISOString()})));
 let pendingRecords;
 await page.route('**/api/study-records',route=>{pendingRecords=route;});
 await page.goto(base+'/?tab=expressions',{waitUntil:'domcontentloaded'});
 const topicSelect=page.getByRole('combobox');
 await page.getByRole('button',{name:/표현 재생$| 재생$/}).first().waitFor();
 await page.getByRole('button',{name:/ 재생$/}).first().click();
 await page.waitForFunction(()=>window.spoken.length>0);
 await pendingRecords.fulfill({json:summaries});
 await page.getByText('학습 2회',{exact:true}).first().waitFor();
 assert.equal(await topicSelect.inputValue(),topics[0].id);
 assert.deepEqual(await topicSelect.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value)),topics.map(t=>t.id));
 await page.getByRole('button',{name:'정지',exact:true}).click();
 await page.waitForFunction(id=>document.querySelector('select')?.value===id,topics[4].id);
 assert.equal(await topicSelect.locator('option').first().getAttribute('value'),topics[4].id);
 await page.unroute('**/api/study-records');
 // 각 분류 안에서 동사패턴 횟수 오름차순, 동률은 기존 순서
 const {filterVerbPatterns}=await import('../shared/verb-pattern.ts');
 const patterns=await(await import('../server/verb-patterns.ts')).listVerbPatterns();
 const patternCounts=patterns.map((p,index)=>({kind:'verb-pattern',id:p.id,studyCount:index%3,lastStudiedAt:new Date().toISOString()}));
 await page.route('**/api/study-records',route=>route.fulfill({json:patternCounts}));
 await go('/?tab=verb-patterns');
 const categoryButtons=page.getByRole('navigation',{name:'동사 패턴 분류'}).getByRole('button');
 const categories=Object.keys((await import('../shared/verb-pattern.ts')).verbCategories);
 for(let i=0;i<categories.length;i++){
  await categoryButtons.nth(i).click();
  const expected=filterVerbPatterns(patterns,categories[i],'').sort((a,b)=>patternCounts.find(r=>r.id===a.id).studyCount-patternCounts.find(r=>r.id===b.id).studyCount).map(p=>p.id);
  assert.deepEqual(await page.locator('[data-pattern-id]').evaluateAll(nodes=>nodes.map(n=>n.dataset.patternId)),expected);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS: 실제 앱/API·개인별 통계·데스크톱/390px 그래프·메뉴 순서·미학습 목록·기억 재확인·아이콘 토글·재생 체크박스 유지·뉴스 읽기 전용 아이콘/숫자·사용자 격리·로딩 실패/재시도·7개 표현 주제 최소 횟수 정렬·재생 중 로딩으로 순서 변경 방지·동사패턴 분류별 정렬·런타임 오류 없음');
}catch(error){console.error('브라우저 진단:',await browser?.contexts()[0]?.pages()[0]?.locator('body').innerText());throw error;}finally{
 await browser?.close();if(child){child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));}
 await pool?.end();await admin.query(`DROP DATABASE ${database} WITH(FORCE)`);await admin.end();
}
