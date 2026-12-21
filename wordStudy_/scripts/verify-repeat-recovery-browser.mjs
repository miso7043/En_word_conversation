// 실제 배포 UI에 합성 자료/음성 오류를 주입하며 운영 API 쓰기는 차단한다.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
try {
 for(const width of [1280,390]) {
  const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[],writes=[];
  page.on('pageerror',e=>errors.push(e.message));
  await context.addInitScript(()=>{
   try{localStorage.setItem('study-settings-v1',JSON.stringify({readDescription:false,wake:false}));}catch{}
   window.spoken=[];window.started=[];window.failures=[];
   let native=null;
   window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
   Object.defineProperty(window,'speechSynthesis',{value:{paused:false,
    getVoices:()=>[{name:'English',lang:'en-US',voiceURI:'test'},{name:'British',lang:'en-GB',voiceURI:'british'}],
    addEventListener(){},removeEventListener(){},resume(){},
    cancel(){const old=native;native=null;if(old)setTimeout(()=>old.onerror?.({error:'interrupted'}),20);},
    speak(u){window.spoken.push(u);native=u;const error=window.failures.shift();
     if(error)setTimeout(()=>u.onerror?.({error}),10);else{window.started.push(u);u.onstart?.();}
    },
   }});
  });
  const text=['First sentence.','Second sentence.','Third sentence.'];
  const lesson={id:'repeat-recovery.json',title:'Repeat recovery',position:0,date:null,description:[],conversations:[{title:'Test',description:[],lines:text.map((text,i)=>({speaker:i%2?'B':'A',text}))}]};
  await context.route('**/api/**',route=>{
   const r=route.request();if(r.method()!=='GET'){writes.push(r.url());return route.fulfill({json:{}});}
   const path=new URL(r.url()).pathname;
   return route.fulfill({json:path.endsWith('/lessons')?[lesson]:path.endsWith('/auth/session')?{enabled:false,user:null}:[]});
  });
  await page.goto(process.env.BASE_URL??'http://127.0.0.1:43879');await page.waitForLoadState('networkidle');
  await page.getByRole('button',{name:'A · 1번째 대사 한 문장 반복',exact:true}).click();
  const waitStarted=async(index,before)=>page.waitForFunction(({text,before})=>window.started.length>before&&window.started.at(-1).text===text,{text:text[index],before});
  const repeating=async(index)=>{
   assert.equal(await page.locator('[data-repeating=true]').getAttribute('id'),`line-${index}`);
   assert.equal(await page.locator(`#line-${index} p[lang=en]`).evaluate(el=>getComputedStyle(el).color),'rgb(138, 90, 36)');
  };
  await waitStarted(0,0);let index=0;
  for(let i=0;i<20;i++){
   const count=await page.evaluate(()=>window.started.length);
   await page.evaluate(error=>window.failures=[error],['canceled','interrupted','synthesis-failed','network'][i%4]);
   await page.keyboard.press('ArrowRight');index=(index+1)%3;
   await waitStarted(index,count);await repeating(index);
  }
  // 재시도 중 추가 이동은 이전 문장 예약을 취소한다.
  let count=await page.evaluate(()=>window.spoken.length);
  await page.evaluate(()=>window.failures=['canceled']);await page.keyboard.press('ArrowRight');index=(index+1)%3;
  await page.waitForFunction(n=>window.spoken.length>n,count);await page.waitForTimeout(30);
  const started=await page.evaluate(()=>window.started.length);
  await page.keyboard.press('ArrowRight');index=(index+1)%3;await waitStarted(index,started);await page.waitForTimeout(500);
  assert.equal(await page.evaluate(()=>window.started.length),started+1);await repeating(index);
  // 지속 오류는 반복 표시를 남긴 채 일시정지하고 자동으로 다시 시작하지 않는다.
  count=await page.evaluate(()=>window.spoken.length);await page.evaluate(()=>window.failures=Array(6).fill('interrupted'));
  await page.keyboard.press('ArrowRight');index=(index+1)%3;
  await page.getByText('음성을 재생하지 못했습니다. 한 문장 반복 위치를 유지했습니다. 재개하거나 다른 문장으로 이동해 주세요.',{exact:true}).waitFor();
  await repeating(index);await page.waitForTimeout(600);assert.equal(await page.evaluate(()=>window.spoken.length),count+6);
  const beforeResume=await page.evaluate(()=>window.started.length);await page.keyboard.press('Control+Space');await waitStarted(index,beforeResume);await repeating(index);
  // 예약 재시도 중 Esc와 화면 이동은 늦은 발화를 막는다.
  count=await page.evaluate(()=>window.spoken.length);await page.evaluate(()=>window.failures=['network']);await page.keyboard.press('ArrowRight');
  await page.waitForFunction(n=>window.spoken.length>n,count);await page.waitForTimeout(30);await page.keyboard.press('Escape');
  const stopped=await page.evaluate(()=>window.spoken.length);await page.waitForTimeout(600);
  assert.equal(await page.evaluate(()=>window.spoken.length),stopped);assert.equal(await page.locator('[data-repeating=true]').count(),0);
  await page.getByRole('button',{name:'A · 1번째 대사 한 문장 반복',exact:true}).click();
  await page.waitForTimeout(160);count=await page.evaluate(()=>window.spoken.length);
  await page.evaluate(()=>window.failures=['canceled']);await page.keyboard.press('ArrowRight');
  await page.waitForFunction(n=>window.spoken.length>n,count);await page.waitForTimeout(30);
  await page.getByRole('button',{name:'문장읽기',exact:true}).click();
  const left=await page.evaluate(()=>window.spoken.length);await page.waitForTimeout(600);
  assert.equal(await page.evaluate(()=>window.spoken.length),left);assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  await context.close();
 }
 console.log('PASS: PC/모바일 오류 주입 후 오른쪽 이동 20회씩·노란 반복 표시·최대 5번 재시도/상한·추가 이동·Ctrl+Space 재개·Esc/화면 이동 취소·운영 쓰기 없음');
}finally{await browser.close();}
