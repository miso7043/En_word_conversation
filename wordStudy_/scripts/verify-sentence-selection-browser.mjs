import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const sample = `If the accusations are proven true, she may be dismissed from her post.
These allegations are utterly false and without foundation.

The court dismissed the allegation as unfounded.

It is alleged that he was involved in the scandal.`;
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 850 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.spoken = [];
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    Object.defineProperty(window, 'speechSynthesis', { value: {
      paused: false, getVoices: () => [{ name: 'English', lang: 'en-US', voiceURI: 'test' }],
      addEventListener() {}, removeEventListener() {}, cancel() {}, resume() {}, pause() {},
      speak(item) { window.spoken.push(item); },
    } });
  });
  await page.route('**/api/lessons', route => route.fulfill({ json: [] }));
  await page.goto(process.env.BASE_URL ?? 'http://127.0.0.1:43879');
  await page.getByRole('button', { name: '문장읽기', exact: true }).click();
  const input = page.getByLabel('영어 문장', { exact: true });
  await input.fill(sample);
  const group = page.getByRole('group', { name: '문장 선택', exact: true });
  const boxes = group.getByRole('checkbox');
  await boxes.nth(3).waitFor();
  assert.equal(await boxes.count(), 4);
  assert.equal(await page.locator('fieldset').filter({ hasText: '문장 선택' }).count(), 0);
  const positions = () => boxes.evaluateAll(items => items.map(item => item.getBoundingClientRect().top));
  let tops = await positions();
  assert(tops[2] - tops[1] > tops[1] - tops[0], '빈 줄 간격 반영');
  await boxes.nth(1).check();
  await boxes.nth(3).check();
  await page.getByRole('region', { name: '문장 읽기 제어' }).getByRole('button', { name: '재생', exact: true }).click();
  assert.equal(await page.evaluate(() => window.spoken[0].text), sample.split('\n')[1]);
  await page.evaluate(() => window.spoken[0].onend());
  assert.equal(await page.evaluate(() => window.spoken[1].text), sample.split('\n').at(-1));
  await page.getByRole('button', { name: '정지', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => document.querySelector('.sentence-editor-mirror').clientWidth === document.querySelector('textarea').clientWidth);
  tops = await positions();
  assert(tops[1] - tops[0] > 28, '모바일 자동 줄맞춤에 따라 체크박스 이동');
  if (process.env.SCREENSHOT_PATH) await page.screenshot({ path: process.env.SCREENSHOT_PATH, fullPage: true });
  await input.fill(Array.from({ length: 20 }, (_, i) => `Sentence number ${i + 1} has enough words to wrap on mobile.`).join('\n\n'));
  await boxes.nth(19).waitFor();
  await input.evaluate(el => { el.scrollTop = 0; el.dispatchEvent(new Event('scroll', { bubbles: true })); });
  await page.waitForFunction(() => document.querySelector('.sentence-selection-gutter > div').style.transform === 'translateY(0px)');
  const before = (await positions())[0];
  await input.evaluate(el => { el.scrollTop = 150; el.dispatchEvent(new Event('scroll', { bubbles: true })); });
  await page.waitForFunction(() => document.querySelector('.sentence-selection-gutter > div').style.transform === 'translateY(-150px)');
  assert.equal(Math.round(before - (await positions())[0]), 150, '입력창 스크롤 동기화');
  await input.fill('Hello there. How are you?');
  await page.getByRole('checkbox', { name: '2번 문장 선택: How are you?', exact: true }).waitFor();
  assert.equal(await boxes.count(), 2);
  await input.fill('');
  await page.waitForFunction(() => !document.querySelector('.sentence-selection-row'));
  assert.equal(await boxes.count(), 0);
  assert.deepEqual(errors, []);
  console.log('PASS: 4문장·빈 줄·선택 재생·모바일 줄맞춤·스크롤·문장 편집·빈 입력');
} finally { await browser.close(); }
