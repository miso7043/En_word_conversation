import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const base = process.env.BASE_URL ?? 'http://127.0.0.1:43879';
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.spoken = [];
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    Object.defineProperty(window, 'speechSynthesis', { value: {
      paused: false, getVoices: () => [{ name:'English', lang:'en-US', voiceURI:'test' }],
      addEventListener() {}, removeEventListener() {}, cancel() {}, pause() {}, resume() {},
      speak(item) { window.spoken.push(item); item.onstart?.(); },
    } });
  });
  const lesson = { id:'repeat.json', title:'Repeat test', description:[], position:0,
    conversations:[{ title:'Test', description:[], lines:[{speaker:'A',text:'Hello.'}] }] };
  await page.route('**/api/lessons', route => route.fulfill({json:[lesson]}));
  await page.route('**/api/news/articles', route => route.fulfill({json:[{id:'test-news',title:'News title',sentences:[{en:'News body.',ko:'본문'}]}]}));
  await page.route('**/api/auth/session', route => route.fulfill({json:{enabled:false,user:null}}));
  await page.goto(base); await page.waitForLoadState('networkidle');
  assert.deepEqual(await page.getByRole('navigation',{name:'학습 메뉴'}).getByRole('button').evaluateAll(nodes => nodes.map(n=>n.getAttribute('aria-label'))), ['대화연습','영어뉴스','문장읽기']);
  for (const tab of ['대화연습','영어뉴스','문장읽기']) {
    await page.getByRole('button',{name:tab,exact:true}).click();
    const region = page.locator(tab==='영어뉴스'?'.news-controls':'.playback-panel');
    if (tab==='문장읽기') await page.getByRole('textbox',{name:'영어 문장',exact:true}).fill('First sentence. Second sentence.');
    for (const width of [320,390,768,1440]) {
      await page.setViewportSize({width,height:900});
      const checkbox = region.getByRole('checkbox',{name:'반복 재생',exact:true});
      const button = region.getByRole('button',{name:'반복재생',exact:true});
      if (width<768) {
        assert.equal(await checkbox.isVisible(),true); assert.equal(await button.isVisible(),false);
        const before=await checkbox.isChecked(); await checkbox.setChecked(!before); assert.equal(await checkbox.isChecked(),!before);
        assert.equal(await region.locator('.repeat-desktop').getAttribute('aria-pressed'),String(!before));
      } else {
        assert.equal(await button.isVisible(),true); assert.equal(await checkbox.isVisible(),false);
        const before=await button.getAttribute('aria-pressed'); await button.click(); assert.equal(await button.getAttribute('aria-pressed'),String(before!=='true'));
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${tab} ${width} 가로 넘침`);
      assert.equal(await region.innerText().then(text=>/Space|Esc|스페이스바|방향키/.test(text)),false);
    }
    if (tab==='문장읽기') {
      await page.getByRole('checkbox',{name:'한 문장씩 반복',exact:true}).check();
      assert.equal(await region.getByRole('button',{name:'반복재생',exact:true}).isDisabled(),true);
      assert.equal(await page.locator('#sentence-repeat-help').evaluate(n=>getComputedStyle(n).position), 'absolute');
    }
    await page.screenshot({path:`/tmp/repeat-${tab}-desktop.png`});
    await page.setViewportSize({width:390,height:844});
    await page.screenshot({path:`/tmp/repeat-${tab}-mobile.png`});
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: 세 화면 320/390/768/1440px 반복 제어·상태 공유·메뉴 순서·단축키 안내 숨김·가로 넘침·문장 반복 비활성화');
} finally { await browser.close(); }
