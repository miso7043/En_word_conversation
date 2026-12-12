// 일회용 DB와 새 브라우저 프로필만 사용한다.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { scryptSync } from 'node:crypto';
import pg from 'pg';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const database = `next_http_verify_${Date.now()}`;
const connection = new URL(process.env.DATABASE_URL); connection.pathname = `/${database}`;
const port = Number(process.env.VERIFY_PORT ?? 43876), prefix = process.env.APP_BASE_PATH ?? '';
const origin = `http://127.0.0.1:${port}`, base = `${origin}${prefix}`;
let child, browser, output = '';
async function start() {
  output = '';
  child = spawn(process.execPath, ['--experimental-transform-types', 'server/index.ts'], { env: {
    ...process.env, DATABASE_URL: connection.href, NODE_ENV: 'production', PORT: String(port), PUBLIC_ORIGIN: origin,
    SESSION_SECRET: 'next-test-session-secret-32-characters-minimum', ENABLE_IMPORT: '1', ADMIN_USERNAME: 'next-test',
    ADMIN_PASSWORD_HASH: `salt:${scryptSync('next-test-password', 'salt', 64).toString('hex')}`,
    GOOGLE_CLIENT_ID: 'test-google', GOOGLE_CLIENT_SECRET: 'test-secret', NEXT_TELEMETRY_DISABLED: '1',
  }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', chunk => output += chunk); child.stderr.on('data', chunk => output += chunk);
  for (let i = 0; i < 200; i++) {
    if (child.exitCode !== null) throw new Error(output);
    try { if ((await fetch(`${base}/api/health`)).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`검증 서버 시작 실패: ${output}`);
}
async function stop() { if (!child || child.exitCode !== null) return; const ended = once(child, 'exit'); child.kill('SIGTERM'); await ended; }
await admin.query(`CREATE DATABASE ${database}`);
try {
  await start();
  const google = await fetch(`${base}/api/auth/login`, { redirect: 'manual' });
  assert.equal(google.status, 302);
  const location = new URL(google.headers.get('location'));
  assert.equal(location.origin, 'https://accounts.google.com');
  assert.equal(location.searchParams.get('redirect_uri'), `${base}/api/auth/callback`);
  assert.equal(location.searchParams.get('code_challenge_method'), 'S256');
  assert.match(google.headers.get('set-cookie'), /HttpOnly/);
  const cookie = google.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(`${base}/api/auth/callback?code=test&state=wrong`, { headers: { cookie } })).status, 400);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/administration`);
  await page.getByLabel('아이디', { exact: true }).fill('next-test');
  await page.getByLabel('비밀번호', { exact: true }).fill('next-test-password');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await page.getByRole('button', { name: '로그아웃', exact: true }).waitFor();
  const newsTab = () => page.getByRole('navigation', { name: '자료 관리 메뉴' }).getByRole('button', { name: '영어뉴스', exact: true });
  await newsTab().click();
  await page.getByLabel('뉴스 JSON 업로드', { exact: true }).setInputFiles({ name: 'next-test.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify([
    { id: 'next-news-test', title: 'Next news test', sentences: [{ en: 'Original sentence.', ko: '원래 문장.' }] },
  ])) });
  await page.getByRole('status').filter({ hasText: '1개 등록' }).waitFor();
  await page.getByRole('button', { name: 'Next news test 수정', exact: true }).click();
  await page.getByLabel('영문 제목', { exact: true }).fill('Updated Next news');
  await page.getByLabel('제목 한국어 해석', { exact: true }).fill('수정한 뉴스 제목 해석');
  await page.getByLabel('1번 영문', { exact: true }).fill('Saved through the Next API.');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await page.getByRole('status').filter({ hasText: '저장했습니다.' }).waitFor();
  await page.reload(); await newsTab().click();
  await page.getByRole('button', { name: 'Updated Next news 수정', exact: true }).waitFor();
  const article = (await (await page.request.get(`${base}/api/news/articles`)).json())[0];
  assert.equal(article.sentences[0].en, 'Saved through the Next API.');
  await page.goto(`${base}/?tab=news&article=next-news-test`);
  await page.getByRole('heading', { level: 1, name: 'Updated Next news' }).waitFor();
  await page.locator('.news-title-translation').filter({ hasText: '수정한 뉴스 제목 해석' }).waitFor();
  await page.getByRole('button', { name: '한국어 해석 표시', exact: true }).click();
  assert.equal(await page.locator('.news-title-translation').count(), 0);
  await page.getByRole('button', { name: '한국어 해석 표시', exact: true }).click();
  await page.locator('.news-title-translation').waitFor();
  assert.equal(article.kr_title, '수정한 뉴스 제목 해석');
  assert(!('heading' in article) && !('subtitle' in article));
  await stop(); await start();
  await page.goto(`${base}/administration`);
  await newsTab().click();
  await page.getByRole('button', { name: 'Updated Next news 수정하기', exact: true }).waitFor();
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Updated Next news 삭제', exact: true }).click();
  await page.getByRole('button', { name: 'Updated Next news 삭제', exact: true }).waitFor();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Updated Next news 삭제', exact: true }).click();
  await page.getByRole('status').filter({ hasText: '기사를 삭제했습니다.' }).waitFor();
  assert.deepEqual(await (await page.request.get(`${base}/api/news/articles`)).json(), []);
  await page.getByRole('button', { name: '로그아웃', exact: true }).click();
  await page.getByRole('button', { name: '로그인', exact: true }).waitFor();
  assert.deepEqual(errors, []);
  for (let i = 0; i < 6; i++) {
    const response = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: {
      'content-type': 'application/json', origin, 'x-wordstudy-peer-ip': `fake-${i}`, 'x-forwarded-for': `192.0.2.${i}`,
    }, body: JSON.stringify({ username: 'next-test', password: i === 5 ? 'next-test-password' : 'wrong' }) });
    assert.equal(response.status, i === 5 ? 429 : 401, '전달 헤더 위조로 실제 IP 제한을 우회하지 못한다');
  }
  await stop(); await start();
  assert.deepEqual(await (await fetch(`${base}/api/news/articles`)).json(), []);
  console.log('PASS: 실제 Next HTTP 로그인·쿠키·CSRF·뉴스 업로드/편집/공개/재시작 보존·삭제 취소/승인/재시작 유지·로그아웃·OAuth PKCE/state·IP 헤더 위조 차단');
} finally {
  await browser?.close(); await stop();
  await admin.query(`DROP DATABASE ${database} WITH (FORCE)`); await admin.end();
}
