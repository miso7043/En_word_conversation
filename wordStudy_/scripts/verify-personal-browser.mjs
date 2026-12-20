import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';

export async function verifyPersonalBrowser({ databaseUrl, config, users, pool }) {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
  const port = Number(process.env.PERSONAL_VERIFY_PORT ?? 43882), origin = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['--experimental-transform-types', 'server/index.ts'], { env: {
    ...process.env, DATABASE_URL: databaseUrl, ACCESS_CONFIG: config, PUBLIC_ORIGIN: origin, PORT: String(port), HOSTNAME_BIND: '127.0.0.1', NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
  }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '', browser;
  child.stdout.on('data', value => output += value); child.stderr.on('data', value => output += value);
  try {
    let ready = false;
    for (let i = 0; i < 150; i++) {
      if (child.exitCode !== null) throw Error(output);
      try { if ((await fetch(origin + '/api/health')).ok) { ready = true; break; } } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert(ready, output);
    for (const [token, id] of [['browser-a', users.a], ['browser-b', users.b], ['browser-admin', users.owner]]) {
      const digest = createHash('sha256').update(process.env.SESSION_SECRET).update(token).digest('hex');
      await pool.query("INSERT INTO auth_sessions(id,user_id,csrf,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')", [digest, id, `csrf-${token}`]);
    }
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
    const errors = [];
    async function context(token) {
      const context = await browser.newContext();
      if (token) await context.addCookies([{ name: 'ws_session', value: token, url: origin, httpOnly: true, sameSite: 'Lax' }]);
      const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => {
        localStorage.setItem('study-settings-v1', JSON.stringify({ readDescription: false }));
        window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
        Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [{ name: 'English fixture', lang: 'en-US', voiceURI: 'fixture' }], addEventListener() {}, removeEventListener() {}, cancel() {}, resume() {}, speak() {} } });
      });
      return { context, page };
    }
    const anonymous = await context();
    await anonymous.page.goto(origin); await anonymous.page.getByRole('button', { name: '로그인', exact: true }).waitFor();
    assert.deepEqual(await anonymous.page.getByRole('navigation', { name: '학습 메뉴', exact: true }).locator('button').evaluateAll(buttons => buttons.map(b => b.getAttribute('aria-label'))), ['대화연습', '영어뉴스', '동사 패턴', '영어 표현', '문장읽기', '로그인']);
    const publicHtml = await (await fetch(origin)).text(); assert(!publicHtml.includes('Original private sentence.')); assert(!publicHtml.includes('Changed private'));
    await anonymous.page.goto(origin + '/administration'); await anonymous.page.getByRole('button', { name: 'Google 로그인', exact: true }).waitFor();
    assert.equal(await anonymous.page.locator('input[type=password]').count(), 0);
    await anonymous.page.goto(origin + '/?tab=dashboard'); await anonymous.page.getByText('Google 로그인 후 대시보드를 이용할 수 있습니다.', { exact: true }).waitFor();
    assert.equal(await anonymous.page.getByRole('link', { name: '자료 관리', exact: true }).count(), 0);
    const learner = await context('browser-a'); const page = learner.page;
    await page.goto(origin); await page.getByRole('button', { name: '로그아웃', exact: true }).waitFor();
    assert.deepEqual(await page.getByRole('navigation', { name: '학습 메뉴', exact: true }).locator('button').evaluateAll(buttons => buttons.map(b => b.getAttribute('aria-label'))), ['대화연습', '영어뉴스', '동사 패턴', '영어 표현', '문장읽기', '대시보드', '로그아웃']);
    await page.getByRole('button', { name: '대시보드', exact: true }).first().click();
    const manage = page.getByRole('link', { name: '자료 관리', exact: true }); await manage.waitFor();
    await page.getByText('대화연습 자료를 JSON 파일이나 텍스트로 등록하고, 내 자료를 수정·삭제합니다.', { exact: true }).waitFor();
    await manage.click(); await page.getByRole('heading', { name: '내 대화 자료 등록', exact: true }).waitFor();
    assert.equal(await page.getByRole('navigation', { name: '자료 관리 메뉴' }).count(), 0);
    await page.getByText(/신규 등록은 관리자도 계정당 하루 15개입니다/).waitFor();
    await page.getByText(/오늘 .*15개 등록/).waitFor();
    assert.equal(await page.getByRole('button', { name: '영어뉴스', exact: true }).count(), 0);
    const defaultIds = (await pool.query('SELECT title FROM lessons WHERE is_default ORDER BY id')).rows.map(row => row.title);
    for (const title of defaultIds) {
      assert(await page.locator('li').filter({hasText:'기본 제공'}).getByRole('button', { name: `${title} JSON 수정`, exact: true }).isDisabled());
      assert(await page.locator('li').filter({hasText:'기본 제공'}).getByRole('button', { name: `${title} 삭제`, exact: true }).isDisabled());
    }
    assert(await page.getByRole('button', { name: 'Changed private JSON 수정', exact: true }).isEnabled());
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({ path: `/tmp/personal-management-${width}.png`, fullPage: true });
    }
    await page.getByLabel('등록 파일 이름', { exact: true }).fill('browser-created.json');
    await page.getByLabel('등록할 대화 JSON', { exact: true }).fill(JSON.stringify({ title: 'Browser created', conversations: [{ lines: [{ speaker: 'A', text: 'Browser private line.' }] }] }));
    await page.getByRole('button', { name: 'JSON 등록', exact: true }).click();
    await page.getByRole('button', { name: 'Browser created JSON 수정', exact: true }).waitFor();
    await page.getByRole('dialog').getByRole('button', { name: '확인', exact: true }).click();
    page.on('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: '입력 비우기', exact: true }).click();
    await page.getByRole('button', { name: 'Browser created JSON 수정', exact: true }).click();
    const editor = page.getByLabel('학습 자료 JSON', { exact: true }); await editor.waitFor();
    await editor.fill(JSON.stringify({ title: 'Browser edited', conversations: [{ lines: [{ speaker: 'A', text: 'Updated line.' }] }] }));
    await page.getByRole('button', { name: '저장', exact: true }).click(); await page.getByText('저장했습니다.', { exact: true }).waitFor();
    await page.getByRole('button', { name: '목록으로', exact: true }).click();
    const remove = page.getByRole('button', { name: 'Browser edited 삭제', exact: true }); await remove.waitFor(); await remove.click(); await remove.waitFor({ state: 'detached' });
    // 같은 브라우저 프로필에서 계정이 바뀌면 과거 개인 자료가 사라진다.
    await page.getByLabel('등록할 대화 JSON', { exact: true }).fill('Private unfinished draft A');
    await learner.context.addCookies([{ name: 'ws_session', value: 'browser-b', url: origin, httpOnly: true, sameSite: 'Lax' }]);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.getByRole('button', { name: 'Private same JSON 수정', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Changed private JSON 수정', exact: true }).count(), 0);
    assert.equal(await page.getByLabel('등록할 대화 JSON', { exact: true }).inputValue(), '');
    await page.getByRole('button', { name: '로그아웃', exact: true }).click();
    await page.getByRole('button', { name: '로그인', exact: true }).waitFor();
    const admin = await context('browser-admin');
    const basic=(await pool.query('SELECT id,revision FROM lessons WHERE is_default ORDER BY id LIMIT 1')).rows[0];
    await admin.page.addInitScript(({owner,source,basic})=>{
      localStorage.setItem(`learning-history-v1:${encodeURIComponent(source)}`,JSON.stringify({coverage:{['dialogue:'+basic.id]:{version:basic.revision,sentenceCount:20,heard:[0],methods:['single']}},pending:[]}));
    },{owner:users.owner,source:users.source,basic});
    await admin.page.goto(origin + '/administration');
    await admin.page.getByRole('button', { name: '대화 자료', exact: true }).waitFor();
    assert.equal(await admin.page.evaluate(({owner,basic})=>JSON.parse(localStorage.getItem(`learning-history-v1:${encodeURIComponent(owner)}`)).coverage['dialogue:'+basic.id].heard.length,{owner:users.owner,basic}),1);
    await admin.page.getByRole('button', { name: '영어뉴스', exact: true }).click();
    await admin.page.getByRole('heading', { name: /영어뉴스/ }).waitFor();
    // 통계 요청이 실패해도 자료 관리 진입 버튼은 남는다.
    await admin.page.route('**/api/study-dashboard', route => route.fulfill({ status: 500, json: { message: 'fixture error' } }));
    await admin.page.goto(origin + '/?tab=dashboard'); await admin.page.getByRole('link', { name: '자료 관리', exact: true }).waitFor();
    await admin.page.getByText('통계를 불러오지 못했습니다.', { exact: false }).waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS: 실제 서버 PC/모바일·Google 로그인 메뉴·대시보드 관리 링크/오류·일반 사용자 탭 없음·기본 6개 회색 비활성·JSON 등록/수정/삭제·계정 전환·로그아웃·관리자 뉴스');
  } finally {
    if (browser) await browser.close();
    child.kill('SIGTERM'); if (child.exitCode === null) await once(child, 'exit');
  }
}
