import assert from 'node:assert/strict';
import { listExpressions } from '../server/expressions.ts';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
try {
 const page = await browser.newPage({viewport:{width:390,height:844}}), errors=[];
 page.on('pageerror', error=>errors.push(error.message));
 await page.addInitScript(()=>{
  window.spoken=[];
  window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
  Object.defineProperty(window,'speechSynthesis',{value:{paused:false,getVoices:()=>[{voiceURI:'fixture',name:'English',lang:'en-US'},{voiceURI:'alternate',name:'English alternate',lang:'en-GB'}],addEventListener(){},removeEventListener(){},cancel(){},pause(){this.paused=true;},resume(){this.paused=false;},speak(u){window.spoken.push(u);}}});
 });
 const article={id:'fixture-news',title:'Fixture news',sentences:[{en:'First body.',ko:'첫 문장'},{en:'Last body.',ko:'끝 문장'}],vocabulary:[]};
 const pattern={id:'fixture-pattern',revision:'fixture',category:'to',subgroup:'기타',ordinal:1,verb:'want',meaning:'원하다',description:'',usages:[{label:'예문',meaning:'',description:'',examples:['First example.','Last example.']}]};
 for(const [path,json] of [['lessons',[]],['news/articles',[article]],['verb-patterns',[pattern]],['expressions',listExpressions()]]) {
  await page.route(`**/api/${path}`,route=>route.fulfill({json}));
 }
 await page.goto(process.env.BASE_URL ?? 'http://127.0.0.1:43879/?tab=sentences');
 await page.waitForLoadState('networkidle');
 const spoken=()=>page.evaluate(()=>window.spoken.at(-1)?.text);
 const length=()=>page.evaluate(()=>window.spoken.length);
 const end=()=>page.evaluate(()=>window.spoken.at(-1).onend());
 for(const [tab,selector,control,first,last] of [
  ['영어뉴스','.news-english','뉴스 재생','First body.','Last body.'],
  ['동사 패턴','.verb-example','동사 패턴 재생 제어','First example.','Last example.'],
  ['영어 표현','.expression-speech','영어 표현 재생 제어',null,null],
 ]) {
  await page.getByRole('button',{name:tab,exact:true}).click();
  await page.locator(selector).first().waitFor();
  const controls=page.getByLabel(control,{exact:true});
  await page.locator(selector).first().click();
  const selected=await spoken(); if(first)assert.equal(selected,first);
  const normalColor=tab==='영어 표현' ? await page.locator('.expression-speech[aria-current=true]').evaluate(el=>getComputedStyle(el).backgroundColor) : null;
  await page.keyboard.press('Control+Space');
  const repeat=controls.getByRole('button',{name:'한 문장 반복',exact:true});
  assert.equal(await repeat.getAttribute('aria-pressed'),'true',`${tab} 단축키와 버튼 상태 공유`);
  if(normalColor)assert.notEqual(await page.locator('.expression-speech[aria-current=true]').evaluate(el=>getComputedStyle(el).backgroundColor),normalColor,'영어 표현 반복 강조색 구분');
  await end();assert.equal(await spoken(),selected);
  await page.keyboard.press('Control+Space');
  assert.equal(await controls.getByRole('button',{name:'이어 듣기',exact:true}).count(),1);
  await page.keyboard.press('Control+Space');
  await page.keyboard.press('ArrowLeft');
  if(last)assert.equal(await spoken(),last);
  else assert.equal(await spoken(),await page.locator(selector).last().textContent());
  assert.equal(await repeat.getAttribute('aria-pressed'),'true');
  await page.keyboard.press('ArrowRight');assert.equal(await spoken(),selected);
  await page.keyboard.press('Space');assert.equal(await repeat.getAttribute('aria-pressed'),'false');
  if(normalColor)assert.equal(await page.locator('.expression-speech[aria-current=true]').evaluate(el=>getComputedStyle(el).backgroundColor),normalColor);
  await end();assert.notEqual(await spoken(),selected);
  await page.keyboard.press('ArrowLeft');assert.equal(await spoken(),selected);
  await page.keyboard.press('ArrowRight');assert.notEqual(await spoken(),selected);
  await controls.getByRole('button',{name:'한 문장 읽기',exact:true}).click();
  const before=await length();await end();assert.equal(await length(),before,`${tab} 한 문장 읽기 종료`);
  await page.keyboard.press('Control+Space');
  await page.keyboard.press('Escape');assert.equal(await repeat.getAttribute('aria-pressed'),'false');
  const stopped=await length();await end();assert.equal(await length(),stopped);
  // 입력/선택 영역에서는 공통 단축키를 가로채지 않는다.
  const field=page.locator('main input, main select').first();
  if(await field.count()) {await field.focus();await page.keyboard.press('Control+Space');assert.equal(await length(),stopped);}
  if(tab==='영어 표현') {
   await page.locator('.expression-turn .expression-speech').first().click();
   await page.keyboard.press('Control+Space');
   for(let round=0;round<3;round++) {
    const voice=await page.evaluate(()=>window.spoken.at(-1).voice.voiceURI);
    await end();assert.notEqual(await page.evaluate(()=>window.spoken.at(-1).voice.voiceURI),voice,'A/B 반복 회차별 목소리 교체');
   }
   await page.keyboard.press('Escape');
  }

 }
 assert.deepEqual(errors,[]);
 console.log('PASS: 영어뉴스·동사패턴·영어표현 Ctrl+Space 반복/일시정지/재개·버튼 상태 공유·좌우 순환·Space 일반 전환·한 문장 읽기 종료·Esc·입력 보호');
} finally {await browser.close();}
