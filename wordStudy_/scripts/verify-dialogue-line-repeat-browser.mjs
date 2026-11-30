import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH ?? '/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
try {
  const page = await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    window.spoken=[];
    window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
    Object.defineProperty(window,'speechSynthesis',{value:{paused:false,getVoices:()=>[{name:'English',lang:'en-US',voiceURI:'test'},{name:'British',lang:'en-GB',voiceURI:'british'}],addEventListener(){},removeEventListener(){},cancel(){},resume(){},speak(item){window.spoken.push(item);}}});
  });
  const lesson={id:'repeat.json',title:'Practice',position:0,date:null,description:[],conversations:[
    {title:'첫 번째 대화',description:[],lines:[{speaker:'A',text:'First sentence.',meaning:'첫 문장'},{speaker:'B',text:'Second sentence.',meaning:'둘째 문장'}]},
    {title:'두 번째 대화',description:[],lines:[{speaker:'C',text:'Third sentence.',meaning:'셋째 문장'}]},
  ]};
  await page.route('**/api/lessons',route=>route.fulfill({json:[lesson]}));
  await page.route('**/api/auth/session',route=>route.fulfill({json:{enabled:false,user:null}}));
  await page.goto(process.env.BASE_URL ?? 'http://127.0.0.1:43879'); await page.waitForLoadState('networkidle');
  const first=page.locator('#line-0'), second=page.locator('#line-1'), third=page.locator('#line-2');
  const buttons=page.getByRole('button',{name:/번째 대사 한 문장 반복$/});
  await buttons.first().waitFor();
  assert.equal(await buttons.count(),3);
  const initialColor=await first.locator('p').first().evaluate(el=>getComputedStyle(el).color);
  const speaker=await first.getByRole('button',{name:/여기부터 재생/}).boundingBox();
  const repeat=await buttons.first().boundingBox();
  assert(repeat.y>=speaker.y+speaker.height,'반복 아이콘은 화자 아래');
  const texts=()=>page.evaluate(()=>window.spoken.map(item=>item.text));
  async function end(changeVoice=false) {
    const count=(await texts()).length;
    const previousVoice=await page.evaluate(()=>window.spoken.at(-1).voice.voiceURI);
    await page.evaluate(()=>window.spoken.at(-1).onend());
    await page.waitForFunction(count=>window.spoken.length>count,count);
    if(changeVoice) assert.notEqual(await page.evaluate(()=>window.spoken.at(-1).voice.voiceURI),previousVoice);
  }
  await buttons.first().click();
  await page.waitForFunction(()=>window.spoken.length===1);
  assert.equal((await texts()).at(-1),'First sentence.');
  assert.equal(await buttons.first().getAttribute('aria-pressed'),'true');
  assert.equal(await first.locator('p').first().evaluate(el=>getComputedStyle(el).color),'rgb(138, 90, 36)');
  for(const line of [second,third]) {
    assert.equal(await line.evaluate(el=>getComputedStyle(el).opacity),'0.35');
    assert.equal(await line.evaluate(el=>getComputedStyle(el).filter),'grayscale(1)');
  }
  for(let i=0;i<4;i++) {await end(true);assert.equal((await texts()).at(-1),'First sentence.');}
  if(process.env.SCREENSHOT_PATH) await page.screenshot({path:process.env.SCREENSHOT_PATH,fullPage:true});
  await buttons.first().click();
  assert.equal(await buttons.first().getAttribute('aria-pressed'),'false');
  for(const line of [first,second,third]) assert.equal(await line.evaluate(el=>getComputedStyle(el).opacity),'1');
  assert.equal(await first.locator('p').first().evaluate(el=>getComputedStyle(el).color),initialColor);
  await end();assert.equal((await texts()).at(-1),'Second sentence.');
  await buttons.nth(2).click();
  await page.waitForFunction(()=>window.spoken.at(-1).text==='Third sentence.');
  assert.equal(await buttons.nth(2).getAttribute('aria-pressed'),'true');
  await end(true);assert.equal((await texts()).at(-1),'Third sentence.');
  await page.getByRole('button',{name:'정지',exact:true}).click();
  assert.equal(await buttons.nth(2).getAttribute('aria-pressed'),'false');
  assert.equal(await first.evaluate(el=>getComputedStyle(el).opacity),'1');
  await buttons.nth(1).click();
  await page.waitForFunction(()=>window.spoken.at(-1).text==='Second sentence.');
  await page.getByRole('button',{name:'문장읽기',exact:true}).click();
  const beforeUnmount=(await texts()).length;
  await page.evaluate(()=>window.spoken.at(-1).onend());
  await page.getByRole('button',{name:'대화연습',exact:true}).click();
  assert.equal((await texts()).length,beforeUnmount);
  assert.equal(await buttons.nth(1).getAttribute('aria-pressed'),'false');
  assert.equal(await page.getByRole('combobox',{name:'테마',exact:true}).count(),0);
  const lightColor=await first.locator('p').first().evaluate(el=>getComputedStyle(el).color);
  await buttons.first().click();
  assert.equal(await first.locator('p').first().evaluate(el=>getComputedStyle(el).color),'rgb(138, 90, 36)');
  await buttons.first().click();
  assert.equal(await first.locator('p').first().evaluate(el=>getComputedStyle(el).color),lightColor);
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: 화자 아래 반복 아이콘·반복마다 음성 교체·노란 강조·다른 대화 회색 처리·반복/해제 후 순차 진행·전환/정지·화면 이동 정리');
} finally {await browser.close();}
