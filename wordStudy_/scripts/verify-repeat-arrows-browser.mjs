import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.spoken = [];
    window.cancellations = 0;
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    Object.defineProperty(window, 'speechSynthesis', { value: {
      paused: false, getVoices: () => [{ name: 'English', lang: 'en-US', voiceURI: 'english' }],
      addEventListener() {}, removeEventListener() {}, resume() {},
      cancel() { window.cancellations++; },
      speak(item) { window.spoken.push(item); item.onstart?.(); },
    } });
  });
  const lesson = { id: 'arrows.json', title: 'Arrows', description: [], position: 0, conversations: [
    { title: 'Test', description: [], lines: [{ speaker: 'A', text: 'First sentence.' }, { speaker: 'B', text: 'Second sentence.' }, { speaker: 'A', text: 'Third sentence.' }] },
  ] };
  await page.route('**/api/lessons', route => route.fulfill({ json: [lesson] }));
  await page.goto(process.env.BASE_URL ?? 'http://127.0.0.1:43879'); await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'A · 1번째 대사 한 문장 반복', exact: true }).click();
  const waitText = text => page.waitForFunction(text => window.spoken.at(-1)?.text === text, text);
  const repeated = () => page.locator('[data-repeating="true"]').getAttribute('id');
  await waitText('First sentence.');
  const canceled = await page.evaluate(() => window.cancellations);
  await page.keyboard.press('ArrowRight');
  await waitText('Second sentence.');
  assert.equal(await repeated(), 'line-1');
  assert.ok(await page.evaluate(() => window.cancellations) > canceled);
  const count = await page.evaluate(() => window.spoken.length);
  await page.evaluate(() => window.spoken[0].onend());
  assert.equal(await page.evaluate(() => window.spoken.length), count);
  await page.evaluate(() => window.spoken.at(-1).onend());
  await page.waitForFunction(count => window.spoken.length === count + 1, count);
  assert.equal(await repeated(), 'line-1');
  await page.keyboard.press('ArrowLeft');
  await waitText('First sentence.');
  await page.keyboard.press('ArrowLeft');
  await waitText('Third sentence.');
  assert.equal(await repeated(), 'line-2');
  await page.keyboard.press('ArrowRight');
  await waitText('First sentence.');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.up('ArrowRight');
  await waitText('Second sentence.');
  assert.equal(await repeated(), 'line-1', '길게 누르기는 한 번만 이동');
  await page.keyboard.press('Shift+ArrowRight');
  assert.equal(await repeated(), 'line-1', '수정키 조합은 처리하지 않음');
  await page.getByRole('region', { name: '음성 제어', exact: true }).getByRole('button', { name: '일시정지', exact: true }).click();
  await page.keyboard.press('ArrowLeft');
  await waitText('First sentence.');
  assert.equal(await repeated(), 'line-0');
  lesson.conversations.push({title:'Next conversation',description:[],lines:[{speaker:'A',text:'Next dialogue first.'},{speaker:'B',text:'Next dialogue last.'}]});
  await page.reload(); await page.waitForLoadState('networkidle');
  await page.getByRole('button',{name:'1번째 대화 반복',exact:true}).click();
  await waitText('First sentence.');
  const activeConversation = () => page.locator('[data-conversation-repeat=true]').locator('button[aria-pressed=true]').getAttribute('aria-label');
  const firstCount=await page.evaluate(()=>window.spoken.length);
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.evaluate(()=>window.spoken.length),firstCount);
  await page.keyboard.press('ArrowRight');
  await waitText('Next dialogue first.');
  assert.equal(await activeConversation(),'2번째 대화 반복');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowDown');
  assert.equal(await activeConversation(),'2번째 대화 반복','위아래 키는 대화 이동에 사용하지 않음');
  const lastCount=await page.evaluate(()=>window.spoken.length);
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(()=>window.spoken.length),lastCount);
  await page.keyboard.press('Shift+ArrowLeft');
  assert.equal(await activeConversation(),'2번째 대화 반복');
  await page.getByRole('button',{name:'일시정지',exact:true}).click();
  await page.keyboard.press('ArrowLeft');
  await waitText('First sentence.');
  assert.equal(await activeConversation(),'1번째 대화 반복');
  await page.getByRole('button',{name:'일시정지',exact:true}).waitFor();
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.up('ArrowRight');
  await waitText('Next dialogue first.');
  assert.equal(await activeConversation(),'2번째 대화 반복');
  await page.evaluate(()=> {
    const input=document.createElement('input');input.id='arrow-input';document.body.append(input);input.focus();
  });
  await page.keyboard.press('ArrowLeft');
  assert.equal(await activeConversation(),'2번째 대화 반복','입력 요소에서는 이동하지 않음');
  console.log('PASS: 대화 반복 ←/→ 구간 이동·즉시 재생·처음/끝 무시·일시정지 중 이동·수정키/입력 요소 제외·길게 누르기');
  await page.locator('#arrow-input').evaluate(el=>el.remove());
  await page.getByRole('button',{name:'1번째 대화 반복',exact:true}).click();
  await waitText('First sentence.');
  await page.getByRole('button',{name:'다음 대화 반복',exact:true}).click();
  await waitText('Next dialogue first.');
  assert.equal(await activeConversation(),'2번째 대화 반복');
  const endCount=await page.evaluate(()=>window.spoken.length);
  await page.getByRole('button',{name:'다음 대화 반복',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.spoken.length),endCount);
  await page.getByRole('button',{name:'A · 1번째 대사 한 문장 반복',exact:true}).click();
  await waitText('First sentence.');
  await page.getByRole('button',{name:'다음 문장 반복',exact:true}).click();
  await waitText('Second sentence.');
  assert.equal(await repeated(),'line-1');
  assert.equal(await page.locator('[data-conversation-repeat=true]').count(),0);
  const repeatedCount=await page.evaluate(()=>window.spoken.length);
  await page.evaluate(()=>window.spoken.at(-1).onend());
  await page.waitForFunction(n=>window.spoken.length===n+1,repeatedCount);
  assert.equal(await page.evaluate(()=>window.spoken.at(-1).text),'Second sentence.');
  console.log('PASS: 재생바 다음 버튼 대화/문장 반복 유지·마지막 대화 무시·접근성 레이블');
  assert.deepEqual(errors, []);
  console.log('PASS: 대사 반복 방향키 이동·음성 취소·반복 유지·처음/끝 순환·늦은 이벤트·길게 누르기·수정키·일시정지 중 이동');
} finally { await browser.close(); }
