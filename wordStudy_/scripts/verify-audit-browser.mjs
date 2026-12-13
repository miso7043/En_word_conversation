import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({executablePath:'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
const base = process.env.BASE_URL ?? 'http://127.0.0.1:43879';
const prepare = async page => page.addInitScript(() => {
  window.spoken=[];window.canceled=0;
  window.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
  Object.defineProperty(window,'speechSynthesis',{value:{paused:false,
    getVoices:()=>[{name:'English',lang:'en-US',voiceURI:'mock'}],addEventListener(){},removeEventListener(){},
    cancel(){window.canceled++;},pause(){},resume(){},speak(u){window.spoken.push(u);u.onstart?.();}}});
});
try {
  const page=await browser.newPage();
  let admin=true, allow=false, requests=0;
  await page.route('**/api/auth/session',r=>r.fulfill({json:{enabled:true,user:admin?{sub:'test-admin',admin:true,csrf:'test'}:null}}));
  await page.route('**/api/lessons',r=>r.fulfill({json:[]}));
  await page.route('**/api/config',r=>{requests++;return r.fulfill(allow?{json:{canImport:true}}:{status:503,json:{message:'test offline'}});});
  await page.goto(`${base}/administration`);await page.waitForLoadState('networkidle');
  await page.getByRole('alert').filter({hasText:'관리자 설정을 불러오지 못했습니다.'}).waitFor();
  assert.equal(await page.getByLabel('파일 등록',{exact:true}).count(),0);
  allow=true;
  await page.getByRole('button',{name:'관리자 설정 다시 시도',exact:true}).click();
  await page.getByLabel('파일 등록',{exact:true}).waitFor({state:'attached'});
  await page.getByRole('alert').filter({hasText:'관리자 설정을 불러오지 못했습니다.'}).waitFor({state:'hidden'});
  const before=requests;admin=false;
  await page.goto(`${base}/administration`);await page.waitForLoadState('networkidle');
  assert.equal(requests,before);
  assert.equal(await page.getByLabel('파일 등록',{exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'관리자 설정 다시 시도',exact:true}).count(),0);
  console.log('PASS: 관리자 설정 실패 노출·등록 차단·목록 조회와 오류 분리·재시도 복구·비관리자 권한 분리');
  await page.close();
  const defaults=readFileSync(new URL('../../htmlVersion/default-lessons.js',import.meta.url),'utf8');
  const data=JSON.parse(defaults.slice(defaults.indexOf('=')+1).trim().replace(/;$/,''))[0].data;
  for (const url of [new URL('../../htmlVersion/conversation.html',import.meta.url).href,'http://127.0.0.1:43880/conversation.html']) {
    const p=await browser.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));await prepare(p);
    if(url.startsWith('http')) {
      await p.route('**/lessons.json',r=>r.fulfill({json:['fixture.json']}));
      await p.route('**/json/fixture.json',r=>r.fulfill({json:data}));
    }
    await p.goto(url);await p.locator('#content h2').waitFor();
    assert.equal(await p.evaluate(()=>typeof window.study.dialogue.stop),'function');
    assert.equal(await p.locator('link[rel=stylesheet]').evaluate(n=>!!n.sheet),true);
    await p.locator('#play').click();await p.waitForFunction(()=>window.spoken.length>0);
    await p.locator('#reader-tab').click();
    assert.equal(await p.locator('#dialogue-panel').isVisible(),false);
    assert.equal(await p.locator('#play').getAttribute('aria-label'),'재생');
    await p.locator('#reader-text').fill('Static reader still works.');
    const count=await p.evaluate(()=>window.spoken.length);
    await p.locator('#reader-play').click();await p.waitForFunction(n=>window.spoken.length>n,count);
    await p.locator('#dialogue-tab').click();
    assert.equal(await p.locator('#reader-stop').isDisabled(),true);
    assert.deepEqual(errors,[]);
    await p.close();
  }
  console.log('PASS: 정적 앱 file://·HTTP 일반 스크립트/스타일 로드·내장/서버 자료·두 화면 재생 및 전환 취소');
} finally {await browser.close();}
