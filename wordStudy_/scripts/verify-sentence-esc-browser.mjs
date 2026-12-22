import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const sample = `If the accusations are proven true, she may be dismissed from her post.
These allegations are utterly false and without foundation.

The court dismissed the allegation as unfounded.

It is alleged that he was involved in the scandal.`;
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [], alerts = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', async dialog => { alerts.push(dialog.message()); await dialog.accept(); });
  await page.addInitScript(() => {
    window.spoken = [];
    window.voicePool = [{ name: 'English', lang: 'en-US', voiceURI: 'test' }];
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    Object.defineProperty(window, 'speechSynthesis', { value: {
      paused: false, getVoices: () => window.voicePool,
      addEventListener() {}, removeEventListener() {}, cancel() {}, resume() {}, pause() {},
      speak(item) { window.spoken.push(item); },
    } });
  });
  await page.route('**/api/lessons', route => route.fulfill({ json: [] }));
  await page.goto(process.env.BASE_URL ?? 'http://127.0.0.1:43879/?tab=sentences'); await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: '문장읽기', exact: true }).click();
  const input = page.getByLabel('영어 문장', { exact: true });
  const option = page.getByRole('checkbox', { name: '한 문장씩 반복', exact: true });
  const controls = page.getByRole('region', { name: '문장 읽기 제어', exact: true });
  await input.fill(sample);
  await option.check();
  const passage = page.getByRole('region', { name: '문장별 반복 읽기', exact: true });
  const sentences = passage.getByRole('button');
  assert.equal(await sentences.count(), 4);
  assert.equal(await passage.getByRole('checkbox').count(), 0);
  assert.equal(await page.locator('textarea').count(), 0);
  const spoken = () => page.evaluate(() => window.spoken.map(item => item.text));
  const highlighted = () => passage.locator('[aria-current="true"]').textContent();
  assert.deepEqual(await spoken(), [sample.split('\n')[0]]);
  assert.equal(await highlighted(), sample.split('\n')[0]);
  await page.keyboard.press('Escape');
  const beforeStop = (await spoken()).length;
  await page.evaluate(() => window.spoken.at(-1).onend());
  assert.equal((await spoken()).length, beforeStop);
  assert.equal(await option.isChecked(), false);
  assert.equal(await input.evaluate(el => el === document.activeElement), true, '정지 후 입력창 편집 초점');
  await controls.getByRole('button', { name: '재생', exact: true }).click();
  assert.equal((await spoken()).at(-1), sample.split('\n')[0]);
  await page.keyboard.press('Escape');
  assert.equal(await input.evaluate(el => el === document.activeElement), true, '전체 재생 Esc도 편집 초점');
  assert.equal(await passage.count(), 0);
  assert.equal(await input.inputValue(), sample);
  await option.check();
  await controls.getByRole('button', { name: '정지', exact: true }).click();
  assert.equal(await option.isChecked(), false);
  assert.equal(await input.inputValue(), sample);
  assert.equal(await input.evaluate(el => el === document.activeElement), true);
  assert.deepEqual(errors, []);
  console.log('PASS: Esc 반복 해제·재생 정지·내용 보존·편집 초점, 전체 재생 Esc, 정지 버튼 공유 동작');
} finally { await browser.close(); }
