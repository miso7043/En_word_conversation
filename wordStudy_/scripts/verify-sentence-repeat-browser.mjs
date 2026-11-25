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
  await page.goto(process.env.BASE_URL ?? 'http://127.0.0.1:43879');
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
  const colors = await sentences.evaluateAll(items => items.map(item => getComputedStyle(item).backgroundColor));
  assert.notEqual(colors[0], colors[1]);
  if (process.env.SCREENSHOT_PATH) await page.screenshot({ path: process.env.SCREENSHOT_PATH, fullPage: true });
  await page.evaluate(() => window.spoken.at(-1).onend());
  assert.deepEqual(await spoken(), [sample.split('\n')[0], sample.split('\n')[0]]);
  await page.keyboard.press('Space');
  assert.equal((await spoken()).at(-1), sample.split('\n')[1]);
  assert.equal(await highlighted(), sample.split('\n')[1]);
  const beforeHold = (await spoken()).length;
  await page.keyboard.down('Space');
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  assert.equal((await spoken()).length, beforeHold + 1, '길게 눌러도 한 문장만 이동');
  const beforeStale = (await spoken()).length;
  await page.evaluate(() => window.spoken[0].onend());
  assert.equal((await spoken()).length, beforeStale);
  await sentences.nth(3).click();
  assert.equal((await spoken()).at(-1), sample.split('\n').at(-1));
  // 문장 버튼에 초점이 있을 때 기본 클릭도 막아 다음 문장으로 한 번만 이동한다.
  const beforeSpace = (await spoken()).length;
  await page.keyboard.press('Space');
  assert.equal((await spoken()).length, beforeSpace + 1);
  assert.equal(await highlighted(), sample.split('\n')[0]);
  await controls.getByRole('button', { name: '일시정지', exact: true }).click();
  assert.equal(await controls.getByRole('button', { name: '이어 듣기', exact: true }).count(), 1);
  await page.keyboard.press('Space');
  assert.equal(await highlighted(), sample.split('\n')[1]);
  await controls.getByRole('button', { name: '정지', exact: true }).click();
  const beforeStop = (await spoken()).length;
  await page.evaluate(() => window.spoken.at(-1).onend());
  assert.equal((await spoken()).length, beforeStop);
  assert.equal(await option.isChecked(), false);
  assert.equal(await input.evaluate(el => el === document.activeElement), true, '정지 후 입력창 편집 초점');
  await controls.getByRole('button', { name: '재생', exact: true }).click();
  assert.equal((await spoken()).at(-1), sample);
  await controls.getByRole('button', { name: '정지', exact: true }).click();
  assert.equal(await input.evaluate(el => el === document.activeElement), true, '전체 재생 정지도 편집 초점');
  assert.equal(await passage.count(), 0);
  assert.equal(await input.inputValue(), sample);
  await input.focus();
  const beforeTyping = (await spoken()).length;
  await page.keyboard.press('Space');
  assert.equal((await spoken()).length, beforeTyping);
  await input.fill('New first sentence. New second sentence.');
  await option.check();
  assert.equal((await spoken()).at(-1), 'New first sentence.');
  await option.uncheck();
  await page.evaluate(() => window.voicePool = []);
  await option.check();
  assert.equal(alerts.at(-1), '재생할 목소리가 없습니다.');
  assert.equal(await controls.getByRole('button', { name: '재생', exact: true }).count(), 1);
  await option.uncheck();
  await page.evaluate(() => window.voicePool = [{ name: 'English', lang: 'en-US', voiceURI: 'test' }]);
  await input.fill('Same sentence.\n\nKeep this sentence.\n\nSame sentence.');
  await option.check();
  assert.equal(await page.getByRole('button', { name: '편집', exact: true }).count(), 0);
  await sentences.nth(2).click();
  const beforeRemoval = (await spoken()).length;
  const remove = page.getByRole('button', { name: '한 문장 삭제', exact: true });
  await remove.click();
  assert.equal(await passage.getByRole('button').count(), 2);
  assert.equal(await sentences.nth(0).textContent(), 'Same sentence.', '중복 문장 중 현재 문장만 삭제');
  assert.equal(await sentences.nth(1).textContent(), 'Keep this sentence.');
  assert.equal(await passage.locator('[aria-current="true"]').count(), 0, '정지 후 강조 해제');
  assert.equal(await remove.isDisabled(), true);
  assert.equal(await controls.getByRole('button', { name: '정지', exact: true }).isEnabled(), true, '삭제 후 정지 상태에서도 편집 전환 가능');
  await page.evaluate(() => window.spoken.at(-1).onend());
  assert.equal((await spoken()).length, beforeRemoval, '삭제된 음성의 종료 이벤트로 재생되지 않음');
  assert.equal(await page.evaluate(() => localStorage.getItem('sentence-reader-text')), 'Same sentence.\n\nKeep this sentence.');
  await controls.getByRole('button', { name: '재생', exact: true }).click();
  assert.equal((await spoken()).at(-1), 'Keep this sentence.', '마지막 삭제 후 남은 마지막 문장 재생');
  await controls.getByRole('button', { name: '일시정지', exact: true }).click();
  await remove.click();
  assert.equal(await sentences.count(), 1, '일시정지 중인 문장도 삭제');
  await controls.getByRole('button', { name: '재생', exact: true }).click();
  await remove.click();
  assert.equal(await input.inputValue(), '', '마지막 문장 삭제 시 빈 입력창');
  assert.equal(await option.isChecked(), false);
  assert.equal(await controls.getByRole('button', { name: '재생', exact: true }).isDisabled(), true);
  assert.equal(await option.isDisabled(), true);
  assert.equal(await page.evaluate(() => localStorage.getItem('sentence-reader-text')), '');
  await input.fill('New first sentence. New second sentence.');
  await controls.getByRole('checkbox', { name: '반복 재생', exact: true }).check();
  await controls.getByRole('button', { name: '재생', exact: true }).click();
  assert.equal((await spoken()).at(-1), 'New first sentence. New second sentence.');
  const beforeWholeRepeat = (await spoken()).length;
  await page.evaluate(() => window.spoken.at(-1).onend());
  assert.equal((await spoken()).length, beforeWholeRepeat + 1);
  assert.deepEqual(errors, []);
  console.log('PASS: 첫 문장 반복·강조·Space/클릭 전환·이전 이벤트 무시·일시정지/정지·현재 문장 삭제/자동 정지·음성 없음·전체 반복');
} finally { await browser.close(); }
