import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.wakeTest = { locks: [], requests: 0, reject: false, pending: false, resolve: null, visibility: 'visible' };
    Object.defineProperty(document, 'visibilityState', { get: () => window.wakeTest.visibility });
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { async request(type) {
      if (type !== 'screen') throw new Error('잘못된 잠금 종류');
      const state = window.wakeTest;
      state.requests++;
      if (state.reject) throw new Error('denied');
      if (state.pending) await new Promise(resolve => { state.resolve = resolve; });
      const lock = new EventTarget();
      lock.released = false;
      lock.release = async () => { if (!lock.released) { lock.released = true; lock.dispatchEvent(new Event('release')); } };
      state.locks.push(lock);
      return lock;
    } } });
  });
  await page.route('**/api/lessons', route => route.fulfill({ json: [] }));
  await page.goto(process.env.BASE_URL ?? 'http://127.0.0.1:43879'); await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: '문장읽기', exact: true }).click();
  await page.waitForFunction(() => window.wakeTest.locks.some(lock => !lock.released));
  const activeCount = () => page.evaluate(() => window.wakeTest.locks.filter(lock => !lock.released).length);
  assert.equal(await activeCount(), 1, '재생 없이도 화면 유지');
  const requests = await page.evaluate(() => window.wakeTest.requests);
  await page.getByRole('heading', { name: '영어 문장 읽기', exact: true }).click();
  assert.equal(await page.evaluate(() => window.wakeTest.requests), requests, '이미 보유한 잠금은 중복 요청하지 않음');
  await page.evaluate(() => { window.wakeTest.visibility = 'hidden'; document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForFunction(() => window.wakeTest.locks.every(lock => lock.released));
  await page.evaluate(() => { window.wakeTest.visibility = 'visible'; document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForFunction(() => window.wakeTest.requests > 1);
  assert.equal(await activeCount(), 1, '화면 복귀 시 재획득');
  await page.evaluate(() => window.wakeTest.locks.at(-1).release());
  await page.getByRole('heading', { name: '영어 문장 읽기', exact: true }).click();
  await page.waitForFunction(() => window.wakeTest.locks.filter(lock => !lock.released).length === 1);
  await page.evaluate(() => { window.wakeTest.reject = true; return window.wakeTest.locks.at(-1).release(); });
  await page.getByRole('heading', { name: '영어 문장 읽기', exact: true }).click();
  await page.getByText('화면 유지 요청이 거부되었습니다. 화면을 누르면 다시 시도합니다.', { exact: true }).waitFor();
  await page.evaluate(() => window.wakeTest.reject = false);
  await page.getByRole('heading', { name: '영어 문장 읽기', exact: true }).click();
  assert.equal(await activeCount(), 1, '거절 후 클릭 재시도');
  async function settings() {
    await page.getByRole('button', { name: '학습 설정', exact: true }).click();
    return page.getByRole('dialog');
  }
  let dialog = await settings();
  await dialog.getByRole('checkbox', { name: '화면 유지', exact: true }).uncheck();
  assert.equal(await activeCount(), 0, '옵션 해제 시 반환');
  await dialog.getByRole('button', { name: '닫기', exact: true }).click();
  await page.reload(); await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: '문장읽기', exact: true }).click();
  assert.equal(await activeCount(), 0, '저장한 끄기 설정 유지');
  dialog = await settings();
  await dialog.getByRole('checkbox', { name: '화면 유지', exact: true }).check();
  assert.equal(await activeCount(), 1);
  // 비동기 획득 도중 옵션을 끄면 나중에 도착한 잠금도 반환한다.
  await page.evaluate(() => { window.wakeTest.pending = true; return window.wakeTest.locks.at(-1).release(); });
  await page.getByRole('dialog').getByRole('heading', { name: '학습 설정', exact: true }).click();
  await page.waitForFunction(() => !!window.wakeTest.resolve);
  const beforePendingClick = await page.evaluate(() => window.wakeTest.requests);
  await page.getByRole('dialog').getByRole('heading', { name: '학습 설정', exact: true }).click();
  assert.equal(await page.evaluate(() => window.wakeTest.requests), beforePendingClick, '진행 중 중복 요청 차단');
  await dialog.getByRole('checkbox', { name: '화면 유지', exact: true }).uncheck();
  await page.evaluate(() => { window.wakeTest.pending = false; window.wakeTest.resolve(); });
  await page.waitForFunction(() => window.wakeTest.locks.every(lock => lock.released));
  await dialog.getByRole('button', { name: '닫기', exact: true }).click();
  await page.evaluate(() => Object.defineProperty(navigator, 'wakeLock', { value: undefined, configurable: true }));
  dialog = await settings();
  await dialog.getByRole('checkbox', { name: '화면 유지', exact: true }).check();
  await dialog.getByRole('button', { name: '닫기', exact: true }).click();
  await page.getByText('이 환경에서는 화면 유지를 지원하지 않습니다.', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS: 기본 화면 유지·중복 차단·복귀 재획득·해제/거절 후 클릭 재시도·설정 저장·늦은 잠금 반환·미지원');
} finally { await browser.close(); }
