// 일회용 DB에 합성 자료만 만들고 초기 HTML·선택 주소·공개 데이터 경계를 검증한다.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import pg from 'pg';
const sourceConnection = process.env.DATABASE_URL;
const admin = new pg.Pool({ connectionString: sourceConnection });
const database = `ssr_verify_${Date.now()}`;
const connection = new URL(sourceConnection); connection.pathname = `/${database}`;
const port = Number(process.env.VERIFY_PORT ?? 43879), prefix = process.env.APP_BASE_PATH ?? '';
const base = `http://127.0.0.1:${port}${prefix}`;
let child, browser, pool, output = '';
const stripScripts = html => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
async function html(path = '/') {
  const response = await fetch(base + path);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  return response.text();
}
await admin.query(`CREATE DATABASE ${database}`);
try {
  process.env.DATABASE_URL = connection.href;
  const store = await import('../server/store.ts'); pool = store.pool;
  await (await import('../server/initialize.ts')).initialize();
  const { parseLesson } = await import('../shared/lesson.ts');
  for (const id of ['a', 'b']) await store.importLesson(parseLesson(`ssr-${id}.json`, {
    title: `SSR dialogue ${id}`, description: ['<script>window.ssrAttack=2</script>'],
    conversations: [{ title: 'SSR conversation', description: ['서버 대화 설명'], lines: [
      { speaker: 'A', text: `SSR ${id} dialogue sentence one.`, meaning: '첫 대사 해석.' },
      { speaker: 'B', text: `SSR ${id} dialogue sentence two.`, meaning: '둘째 대사 해석.' },
    ] }],
  }, 0), 'skip');
  await pool.query("UPDATE lessons SET study_count=9,memorized=true,is_default=true,owner_user_id=NULL,date='2100-01-01' WHERE id IN ('ssr-a.json','ssr-b.json')");
  await pool.query("INSERT INTO progress(user_id,lesson_id,position) VALUES ('private-user','ssr-b.json',1)");
  await (await import('../server/news.ts')).importNews(['a', 'b'].map(id => ({
    id: `ssr-news-${id}`, title: `SSR news ${id}`,
    kr_title: '서버 기사 제목 해석', sentences: [
      { en: `SSR ${id} news sentence one.`, ko: '서버 기사 첫 해석.' },
      { en: '<script>window.ssrAttack=1</script>', ko: '태그는 텍스트로 표시한다.' },
    ],
  })));
  child = spawn(process.execPath, ['--experimental-transform-types', 'server/index.ts'], { env: {
    ...process.env, HOSTNAME_BIND: '127.0.0.1', DATABASE_URL: connection.href, PORT: String(port), NODE_ENV: 'production',
    PUBLIC_ORIGIN: `http://127.0.0.1:${port}`, ADMIN_USERNAME: '', ADMIN_PASSWORD_HASH: '',
    GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', SESSION_SECRET: '', NEXT_TELEMETRY_DISABLED: '1',
  }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', data => output += data); child.stderr.on('data', data => output += data);
  let ready = false;
  for (let i = 0; i < 200; i++) {
    if (child.exitCode !== null) throw new Error(output);
    try { if ((await fetch(base + '/api/health')).ok) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert(ready, output);
  const root = await html();
  assert(root.includes('<title>영어 학습</title>'));
  assert(stripScripts(root).includes('SSR a dialogue sentence one.'));
  const dialogue = await html('/?lesson=ssr-b.json');
  assert(stripScripts(dialogue).includes('SSR b dialogue sentence one.'));
  assert(stripScripts(dialogue).includes('둘째 대사 해석.'));
  assert.equal((dialogue.match(/class="dialogue-line /g) ?? []).length, 2);
  assert(dialogue.includes('<title>SSR dialogue b · 영어 학습</title>'));
  assert((await html('/?lesson=missing-private.json')).includes('<title>영어 학습</title>'));
  assert(!dialogue.includes('studyCount') && !dialogue.includes('memorized'));
  assert(!dialogue.includes('private-user'));
  const news = await html('/?tab=news&article=ssr-news-b');
  assert(stripScripts(news).includes('SSR b news sentence one.'));
  assert(stripScripts(news).includes('서버 기사 첫 해석.'));
  assert(stripScripts(news).includes('서버 기사 제목 해석'));
  assert.equal((news.match(/class="news-sentence /g) ?? []).length, 2);
  assert(news.includes('<title>SSR news b · 영어 학습</title>'));
  assert(stripScripts(news).includes('&lt;script&gt;window.ssrAttack=1&lt;/script&gt;'));
  await pool.query("UPDATE news_sentences SET en='SSR fresh database sentence.' WHERE article_id='ssr-news-b' AND position=0");
  assert(stripScripts(await html('/?tab=news&article=ssr-news-b')).includes('SSR fresh database sentence.'));
  assert(stripScripts(await html('/?tab=news&article=unknown')).includes('SSR fresh database sentence.'));
  console.log('PASS: 초기 HTML 대화/기사·영문/해석·선택 URL·메타데이터·태그 이스케이프·관리 정보 비노출·DB 갱신 즉시 반영');
  if (process.env.PLAYWRIGHT_MODULE) {
    const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
    const noJS = await browser.newContext({ javaScriptEnabled: false });
    const reader = await noJS.newPage();
    await reader.goto(base + '/?lesson=ssr-b.json');
    assert.equal(await reader.locator('#lesson-title').textContent(), 'SSR dialogue b');
    assert.equal(await reader.locator('.dialogue-line').count(), 2);
    assert.equal(await reader.locator('a[href*="lesson="]').count(), 0);
    await reader.getByText('자료 선택과 새 탭 학습에는 JavaScript가 필요합니다.', { exact: true }).waitFor();
    await reader.goto(base + '/?tab=news&article=ssr-news-b');
    assert.equal(await reader.locator('#news-title').textContent(), 'SSR news b');
    assert.equal(await reader.locator('.news-sentence').count(), 2);
    await noJS.close();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const lesson = (await (await fetch(base + '/api/lessons')).json()).find(item => item.id === 'ssr-b.json');
    const preferences = { rate: 1.2, repeat: 2, hideEnglish: true, hideMeaning: true, wake: false, readDescription: false };
    await context.addInitScript(({ preferences, revision }) => {
      localStorage.setItem('study-settings-v1', JSON.stringify(preferences));
      localStorage.setItem('sidebar-collapsed-v1', 'true'); localStorage.setItem('playlist-order-v1', '"forward"');
      localStorage.setItem('progress-v1:anonymous', JSON.stringify({ 'ssr-b.json': { position: 1, revision } }));
      localStorage.setItem('sentence-reader-text', 'Private browser sentence for hydration.');
    }, { preferences, revision: lesson.revision });
    const page = await context.newPage(); const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && /hydration|Minified React error #418/i.test(message.text())) errors.push(message.text()); });
    await page.goto(base + '/?lesson=ssr-b.json'); await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: '목록 펼치기', exact: true }).waitFor();
    await page.getByRole('button', { name: '영어 보기', exact: true }).first().waitFor();
    assert.equal(await page.getByRole('region', { name: '음성 제어', exact: true }).getByRole('button', { name: '이어 듣기', exact: true }).count(), 1);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('study-settings-v1')));
    for (const [key, value] of Object.entries(preferences)) assert.equal(saved[key], value);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('playlist-order-v1'))), 'forward');
    assert.equal(await page.evaluate(() => window.ssrAttack), undefined);
    await page.getByRole('button', { name: '문장읽기', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('textarea[aria-label="영어 문장"]')?.value === 'Private browser sentence for hydration.');
    assert(!dialogue.includes('Private browser sentence for hydration.'));
    await page.goto(base + '/?tab=sentences'); await page.waitForLoadState('networkidle');
    assert.equal(await page.getByLabel('영어 문장', { exact: true }).inputValue(), 'Private browser sentence for hydration.');
    assert.deepEqual(errors, []); await context.close();
    console.log('PASS: JavaScript 비활성 본문/링크·hydration 오류 없음·저장 설정/익명 진도/입력문 보존·스크립트 실행 방지');
  }
} finally {
  await browser?.close();
  if (child && child.exitCode === null) { const ended = once(child, 'exit'); child.kill('SIGTERM'); await ended; }
  await pool?.end(); await admin.query(`DROP DATABASE ${database} WITH (FORCE)`); await admin.end();
}
