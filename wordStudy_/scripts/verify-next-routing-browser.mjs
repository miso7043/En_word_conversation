// 로컬의 일회용 프로필만 사용한다. 실제 사용자 저장소는 변경하지 않는다.
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const base = (process.env.BASE_URL ?? 'http://127.0.0.1:43871').replace(/\/$/, '');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const path of ['/', '/administration', '/?tab=sentences', '/?tab=news&article=missing']) {
    const response = await page.goto(`${base}${path}`); await page.waitForLoadState('networkidle');
    assert.equal(response.status(), 200);
    await page.getByRole('button', { name: '관리자', exact: true }).count();
    assert.equal(await page.locator('html').getAttribute('lang'), 'ko');
  }
  await page.goto(`${base}/?tab=sentences`); await page.waitForLoadState('networkidle');
  const input = page.getByLabel('영어 문장', { exact: true });
  await input.fill('My saved migration sentence.');
  await page.reload(); await page.waitForLoadState('networkidle');
  assert.equal(await input.inputValue(), 'My saved migration sentence.');
  const response = await page.request.get(`${base}/api/health`);
  assert.equal(response.status(), 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.match(response.headers()['cache-control'], /no-store/);
  if (new URL(base).pathname !== '/') {
    const root = new URL(base).origin;
    assert.equal((await page.request.get(`${root}/api/health`)).status(), 404);
    assert.match(await (await page.request.get(`${root}/`)).text(), /태환 블로그/);
  }
  assert.deepEqual(errors, []);
  console.log('PASS: 직접 진입·쿼리·새로고침·브라우저 입력 보존·실제 health API·클라이언트 오류 없음');
} finally { await browser.close(); }
