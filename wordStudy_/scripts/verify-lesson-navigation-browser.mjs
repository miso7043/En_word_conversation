// 일회용 브라우저와 합성 API 응답을 사용한다. 실제 학습 자료와 이력은 쓰지 않는다.
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const base = (process.env.BASE_URL ?? 'http://127.0.0.1:43879').replace(/\/$/, '');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
try {
  for (const width of [1280, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    await context.addInitScript(() => {
      try { localStorage.setItem('study-settings-v1', JSON.stringify({ readDescription: false, wake: false })); } catch { /* 새 탭의 초기 about:blank */ }
      window.spoken = [];
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
      Object.defineProperty(window, 'speechSynthesis', { value: {
        paused: false, getVoices: () => [{ name: 'English', lang: 'en-US', voiceURI: 'fixture' }],
        addEventListener() {}, removeEventListener() {}, cancel() {}, resume() {}, pause() {},
        speak(item) { window.spoken.push(item); item.onstart?.(); },
      } });
    });
    const errors = [], writes = [];
    context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
    const lessons = ['touchy', 'second'].map(title => ({ id: `${title}.json`, title, date: null, description: [], position: 0,
      canEdit: true, revision: 'fixture', conversations: [{ description: [], lines: [{ speaker: 'A', text: 'Hello.' }] }] }));
    await context.route('**/api/**', async route => {
      const request = route.request(), path = new URL(request.url()).pathname.split('/api/')[1];
      if (request.method() !== 'GET') { writes.push(path); return route.fulfill({ json: {} }); }
      const data = path === 'auth/session' ? { enabled: true, user: { sub: 'navigation-fixture', admin: true, csrf: 'fixture' } }
        : path === 'config' ? { canImport: true, canManageNews: true }
        : path === 'lessons' ? lessons
        : path === 'news/articles' ? [{ id: 'navigation-news', title: 'Navigation news', kr_title: '', publisher: '', published_date: '', source_url: '', source_label: '',
          sentences: [{ en: 'Hello.', ko: '안녕.' }], vocabulary: [{ word: 'touchy', description: '예민한', lesson_id: 'touchy.json' }] }]
        : path === 'my-lessons/quota' ? { used: 0, limit: 15, remaining: 15 } : [];
      await route.fulfill({ json: data });
    });
    const page = await context.newPage();
    const selected = async (target, title) => {
      await target.waitForFunction(title => document.querySelector('#lesson-title')?.textContent === title && document.title === `${title} · 영어 학습` && !new URL(location.href).searchParams.has('lesson'), title);
      assert.equal(new URL(target.url()).searchParams.has('lesson'), false);
    };
    await page.goto(`${base}/?lesson=touchy.json`);
    await selected(page, 'touchy');
    await page.reload(); await selected(page, 'touchy');
    // 실제 목록 버튼으로 선택하고 방문 기록을 왕복한다.
    if (width < 600) await page.getByRole('button', { name: '자료 선택', exact: true }).click();
    await page.locator('button[aria-current]:visible').filter({ hasText: 'second' }).first().click();
    if (width < 600) await page.keyboard.press('Escape');
    await selected(page, 'second');
    await page.goBack(); await selected(page, 'touchy');
    await page.goForward(); await selected(page, 'second');
    if (width < 600) await page.getByRole('button', { name: '자료 선택', exact: true }).click();
    await page.getByRole('checkbox', { name: '전체 선택', exact: true }).check();
    if (width < 600) await page.getByRole('button', { name: '선택 닫기', exact: true }).click();
    await page.getByRole('region', { name: '음성 제어', exact: true }).getByRole('button', { name: '재생', exact: true }).click();
    await selected(page, 'second');
    await page.waitForFunction(() => window.spoken.length > 0);
    await page.evaluate(() => window.spoken.at(-1).onend());
    await selected(page, 'touchy');
    await page.getByRole('button', { name: '정지', exact: true }).click();
    await page.reload(); await selected(page, 'touchy');
    await page.getByRole('button', { name: '영어뉴스', exact: true }).click();
    const word = page.getByRole('region', { name: '뉴스 단어' }).getByRole('button', { name: 'touchy', exact: true });
    const [popup] = await Promise.all([context.waitForEvent('page'), word.click()]);
    await selected(popup, 'touchy');
    assert.equal(await popup.evaluate(() => window.opener), null);
    await popup.reload(); await selected(popup, 'touchy'); await popup.close();
    // 차단된 새 탭의 대체 동작.
    await page.evaluate(() => { window.open = () => null; });
    await word.click();
    await page.getByRole('button', { name: '현재 탭에서 열기', exact: true }).click();
    await selected(page, 'touchy');
    await page.goto(`${base}/administration`);
    await page.getByRole('button', { name: 'touchy JSON 수정', exact: true }).click();
    const [editorPopup] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: '학습 화면 보기', exact: true }).click()]);
    await selected(editorPopup, 'touchy'); await editorPopup.close();
    await page.goto(`${base}/?lesson=missing-private.json`);
    await page.getByText('자료를 찾을 수 없습니다. 내 자료 또는 기본 제공 자료를 선택해 주세요.', { exact: true }).waitFor();
    await page.waitForFunction(() => document.title === '영어 학습');
    assert.equal(new URL(page.url()).searchParams.has('lesson'), false);
    assert.deepEqual(errors, []); assert(writes.every(path => ['progress', 'study-completions'].includes(path))); // 위치 저장도 위 route에서 차단한다.
    await context.close();
  }
  console.log('PASS: PC·모바일 기존 링크 정리·제목 동기화·새로고침·뒤/앞 이동·연속 재생 전환·뉴스/관리 새 탭·opener 해제·팝업 차단 대체·없는 자료·실제 API 쓰기 없음');
} finally { await browser.close(); }
