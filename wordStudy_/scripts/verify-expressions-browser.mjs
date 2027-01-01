// 실제 서버/API/임시 DB를 사용하고 음성 합성의 종료 이벤트만 제어한다.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const connection=new URL(process.env.DATABASE_URL),admin=new pg.Pool({connectionString:connection.href});
const database=`expressions_browser_${Date.now()}`,prefix=JSON.parse(await readFile('.next/routes-manifest.json','utf8')).basePath;
const port=43891,origin=`http://127.0.0.1:${port}`,base=origin+prefix,secret='expressions-browser-fixture-secret-32-characters';
let child,browser,pool,output='';
await admin.query(`CREATE DATABASE ${database}`);
try {
  connection.pathname=`/${database}`;
  child=spawn(process.execPath,['--experimental-transform-types','server/index.ts'],{env:{...process.env,DATABASE_URL:connection.href,APP_BASE_PATH:prefix,PUBLIC_ORIGIN:origin,PORT:String(port),HOSTNAME_BIND:'127.0.0.1',NODE_ENV:'production',SESSION_SECRET:secret,ADMIN_USERNAME:'fixture',ADMIN_PASSWORD_HASH:'test-only',ENABLE_IMPORT:'0'},stdio:['ignore','pipe','pipe']});
  child.stdout.on('data',c=>output+=c);child.stderr.on('data',c=>output+=c);
  let ready=false;for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error(output);try{if((await fetch(base+'/api/health')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}assert(ready,'검증 서버 기동 시간 초과');
  process.env.DATABASE_URL=connection.href;pool=(await import('../server/store.ts')).pool;
  for(const token of ['a','b']) await pool.query("INSERT INTO auth_sessions(id,user_id,csrf,expires_at)VALUES($1,$2,'fixture-csrf',now()+interval '1 hour')",[createHash('sha256').update(secret).update(token).digest('hex'),`learner-${token}`]);
  const html=await(await fetch(base+'/?tab=expressions')).text();assert(html.includes('Describing an Accident'));assert(html.includes('Natural English · 영어 학습'));
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:1280,height:900}});
  await context.addInitScript(()=>{
    localStorage.setItem('study-settings-v1',JSON.stringify({wake:false,rate:1.2,readDescription:false}));
    window.spoken=[];window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
    const synth={paused:false,getVoices:()=>[{voiceURI:'fixture',name:'English test',lang:'en-US'}],addEventListener(){},removeEventListener(){},cancel(){},pause(){synth.paused=true;},resume(){synth.paused=false;},speak:u=>{window.spoken.push(u);u.onstart?.();}};
    Object.defineProperty(window,'speechSynthesis',{value:synth});
  });
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const card=(n)=>page.locator(`[data-expression-id="expression-${n}"]`);
  async function go(){await page.goto(base+'/?tab=expressions');await page.waitForLoadState('networkidle');}
  async function login(token){await context.clearCookies();if(token)await context.addCookies([{name:'ws_session',value:token,url:origin}]);await go();}
  async function finish(count=1){await page.evaluate(count=>{for(let i=0;i<count;i++)window.spoken.at(-1).onend();},count);}
  async function events(owner,id){return Number((await pool.query("SELECT count(*) FROM learning_events WHERE user_id=$1 AND kind='expression' AND material_id=$2",[owner,id])).rows[0].count);}
  await go();assert.equal(await page.getByRole('combobox',{name:'주제',exact:true}).locator('option').count(),7);
  assert.equal(await page.getByText(/학습 \d+회/).count(),0);
  assert.equal(await page.locator('.expression-translation').count(),60);
  await page.getByLabel('한국어 해석 표시').uncheck();assert.equal(await page.locator('.expression-translation').count(),0);await page.getByLabel('한국어 해석 표시').check();
  await card(1).getByRole('button',{name:'Describing an Accident 재생',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.spoken.at(-1).rate),1.2);
  await finish(29);assert.equal(await events('learner-a','expression-1'),0);
  assert(await page.evaluate(()=>window.spoken.every(u=>!/[가-힣]/.test(u.text))));
  await login('a');await card(1).getByText('학습 0회',{exact:true}).waitFor();
  await card(1).getByRole('button',{name:'Describing an Accident 재생',exact:true}).click();
  assert.equal(await card(1).locator('[aria-current="true"]').count(),1);
  await page.getByRole('button',{name:'일시정지',exact:true}).click();assert.equal(await page.evaluate(()=>speechSynthesis.paused),true);
  await page.getByRole('button',{name:'이어 듣기',exact:true}).click();
  await finish(28);assert.equal(await events('learner-a','expression-1'),0);await finish();await card(1).getByText('학습 1회',{exact:true}).waitFor();
  // 반복되는 같은 구간은 한 번만 누적하고, 새로고침 후 나머지를 들으면 두 번째 회차를 완료한다.
  for(let i=0;i<3;i++){await card(1).locator('.expression-speech').nth(0).click();await finish();}
  assert.equal(await events('learner-a','expression-1'),1);
  await page.reload();await page.waitForLoadState('networkidle');
  for(let i=1;i<29;i++){await card(1).locator('.expression-speech').nth(i).click();await finish();}
  await card(1).getByText('학습 2회',{exact:true}).waitFor();
  await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:'/tmp/expressions-desktop.png'});
  await page.setViewportSize({width:390,height:844});await page.evaluate(()=>scrollTo(0,0));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await page.locator('.expression-comparison').first().evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),1);
  await page.screenshot({path:'/tmp/expressions-mobile.png'});
  await page.setViewportSize({width:1280,height:900});
  // 저장 후 응답이 유실되어도 새로고침 재전송은 동일한 이벤트로 처리한다.
  let lost=false;await page.route('**/api/study-completions',async route=>{if(!lost&&route.request().postDataJSON().id==='expression-2'){lost=true;await route.fetch();await route.abort('failed');}else await route.continue();});
  await card(2).getByRole('button',{name:'Describing General Illness 재생',exact:true}).click();await finish(29);
  await page.getByRole('button',{name:'학습 기록 재시도',exact:true}).waitFor();assert.equal(await events('learner-a','expression-2'),1);
  await page.reload();await page.waitForLoadState('networkidle');await card(2).getByText('학습 1회',{exact:true}).waitFor();
  assert.equal(await events('learner-a','expression-2'),1);await page.unroute('**/api/study-completions');
  // 주제 변경과 탭 변경 뒤 도착한 음성 종료 이벤트를 무시한다.
  await page.getByRole('button',{name:'주제 전체 재생',exact:true}).click();await page.evaluate(()=>window.oldSpeech=window.spoken.at(-1));
  await page.getByRole('combobox',{name:'주제',exact:true}).selectOption('topic-2');await page.evaluate(()=>window.oldSpeech.onend());
  assert.equal(await page.locator('.expression-speech[aria-current="true"]').count(),0);assert.equal(await events('learner-a','expression-1'),2);
  await page.getByRole('button',{name:'주제 전체 재생',exact:true}).click();await page.evaluate(()=>window.oldSpeech=window.spoken.at(-1));
  await page.getByRole('button',{name:'문장읽기',exact:true}).click();const length=await page.evaluate(()=>window.spoken.length);await page.evaluate(()=>window.oldSpeech.onend());assert.equal(await page.evaluate(()=>window.spoken.length),length);
  await page.getByRole('button',{name:'Natural English',exact:true}).click();await page.waitForLoadState('networkidle');await card(1).getByText('학습 2회',{exact:true}).waitFor();
  await login('b');await card(1).getByText('학습 0회',{exact:true}).waitFor();
  await card(1).getByRole('button',{name:'Describing an Accident 재생',exact:true}).click();await finish(29);await card(1).getByText('학습 1회',{exact:true}).waitFor();
  assert.equal(await events('learner-a','expression-1'),2);
  await login('');await card(1).getByRole('button',{name:'Describing an Accident 재생',exact:true}).click();await finish(29);assert.equal(await events('learner-b','expression-1'),1);
  // 음성 선택 변경은 현재 재생을 멈추고, 전체 해제 상태에서는 발화를 시작하지 않는다.
  await page.getByRole('button',{name:'학습 설정',exact:true}).click();
  await page.getByLabel(/목소리 전체 선택/).uncheck();
  await page.getByRole('button',{name:'닫기',exact:true}).click();
  const beforeMuted=await page.evaluate(()=>window.spoken.length);
  await card(1).getByRole('button',{name:'Describing an Accident 재생',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.spoken.length),beforeMuted);
  await page.getByText('재생할 영어 목소리가 없습니다.',{exact:false}).waitFor();
  await page.getByRole('button',{name:'학습 설정',exact:true}).click();
  await page.getByLabel(/목소리 전체 선택/).check();
  await page.getByRole('button',{name:'닫기',exact:true}).click();
  await card(1).getByRole('button',{name:'Describing an Accident 재생',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.spoken.length),beforeMuted+1);
  await page.getByRole('button',{name:'정지',exact:true}).click();
  assert.deepEqual(errors,[]);
  console.log('PASS: 실제 SSR/API/DB, 제목만 있는 7개 콤보박스, 해석 전환·영어 전용 재생·속도·강조·일시정지, 29구간 완료·반복/새로고침 누적·계정 분리·익명 제외·응답 유실 재전송, 주제/탭 전환 취소, PC/모바일 스크린샷·가로 넘침 없음');
} finally {
  await browser?.close();if(child&&child.exitCode===null){child.kill('SIGTERM');await Promise.race([once(child,'exit'),new Promise(r=>setTimeout(r,5000))]);if(child.exitCode===null){child.kill('SIGKILL');await once(child,'exit');}}
  await pool?.end();await admin.query(`DROP DATABASE ${database}`);await admin.end();
}
