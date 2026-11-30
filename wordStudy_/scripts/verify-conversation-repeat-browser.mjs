import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('study-settings-v1', JSON.stringify({ readDescription:false, repeat:3, role:'A' }));
    window.spoken = [];
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    Object.defineProperty(window, 'speechSynthesis', { value: {
      paused:false, getVoices:()=>[{name:'English',lang:'en-US',voiceURI:'test'},{name:'British',lang:'en-GB',voiceURI:'british'}],
      addEventListener(){}, removeEventListener(){}, cancel(){}, resume(){},
      speak(item){ window.spoken.push(item); item.onstart?.(); },
    }});
  });
  if (process.env.USE_FIXTURE === '1') {
    await page.route('**/api/lessons', route => route.fulfill({json:[{
      id:'conversation-repeat.json', title:'Conversation repeat', position:0, description:[],
      conversations:[{title:'First dialogue', description:[], lines:[{speaker:'A',text:'Hello.'},{speaker:'B',text:'Good morning.'}]},
        {title:'Second dialogue', description:[], lines:[{speaker:'A',text:'Another conversation.'}]}],
    }]}));
  }
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:844});
    await page.goto(process.env.BASE_URL ?? 'http://127.0.0.1:43879'); await page.waitForLoadState('networkidle');
    const card = page.locator('.conversation-card').first();
    const repeat = card.getByRole('button',{name:'1번째 대화 반복',exact:true});
    await repeat.waitFor();
    const texts = await card.locator('p[lang=en]').allTextContents();
    assert.ok(texts.length > 1);
    const background = await card.evaluate(el=>getComputedStyle(el).backgroundColor);
    await card.getByRole('button',{name:/한 문장 반복$/}).first().click();
    await page.waitForFunction(()=>window.spoken.length===1);
    await repeat.click();
    await page.waitForFunction(()=>window.spoken.length===2);
    assert.equal(await card.locator('button[aria-pressed=true]').count(),1);
    assert.equal(await repeat.getAttribute('aria-pressed'),'true');
    assert.notEqual(await card.evaluate(el=>getComputedStyle(el).backgroundColor),background);
    const firstVoice = await page.evaluate(()=>window.spoken.at(-1).voice.voiceURI);
    const firstCast = await card.locator('p').filter({hasText:' · '}).first().innerText();
    for(let i=0;i<texts.length*2;i++) {
      if(i===texts.length) {
        assert.notEqual(await page.evaluate(()=>window.spoken.at(-1).voice.voiceURI),firstVoice);
        assert.notEqual(await card.locator('p').filter({hasText:' · '}).first().innerText(),firstCast);
      }
      assert.equal(await page.evaluate(()=>window.spoken.at(-1).text),texts[i%texts.length]);
      assert.equal(await page.evaluate(()=>window.spoken.at(-1).volume),1);
      const count=await page.evaluate(()=>window.spoken.length);
      await page.evaluate(()=>window.spoken.at(-1).onend());
      await page.waitForFunction(n=>window.spoken.length===n+1,count);
    }
    await page.keyboard.press('Space');
    await page.getByRole('button',{name:'이어 듣기',exact:true}).waitFor();
    assert.equal(await repeat.getAttribute('aria-pressed'),'true');
    await page.keyboard.press('Space');
    await page.getByRole('button',{name:'일시정지',exact:true}).waitFor();
    await repeat.click();
    assert.equal(await repeat.getAttribute('aria-pressed'),'false');
    assert.equal(await card.getAttribute('data-conversation-repeat'),null);
    assert.equal(await card.evaluate(el=>getComputedStyle(el).backgroundColor),background);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:`/tmp/conversation-repeat-${width}.png`});
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: 데스크톱·모바일 대화 박스 색상·문장 반복 해제·두 차례 구간 순환·재시작 음성 변경/표시 갱신·일시정지/재개·해제·가로 넘침 없음');
} finally { await browser.close(); }
