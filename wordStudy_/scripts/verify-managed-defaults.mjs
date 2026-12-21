// 별도 일회용 PostgreSQL만 사용한다. 실제 계정·운영 데이터·외부 인증을 사용하지 않는다.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, writeFile, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
if (!process.env.DEFAULTS_TEST_DATABASE_URL) throw Error('독립 검증 DB의 DEFAULTS_TEST_DATABASE_URL이 필요합니다.');
const admin = new pg.Pool({ connectionString: process.env.DEFAULTS_TEST_DATABASE_URL });
const database = `managed_defaults_${Date.now()}`, temp = await mkdtemp(join(tmpdir(), 'managed-defaults-'));
let pool, child, browser;
await admin.query(`CREATE DATABASE ${database}`);
try {
  const url = new URL(process.env.DEFAULTS_TEST_DATABASE_URL); url.pathname = `/${database}`;
  const config = join(temp, 'access.json'), owner = 'managed-admin', a = 'managed-user-a', b = 'managed-user-b';
  await writeFile(config, JSON.stringify({ adminGoogleIds: [owner] }));
  Object.assign(process.env, { DATABASE_URL: url.href, ACCESS_CONFIG: config, GOOGLE_CLIENT_ID: 'fixture-google', GOOGLE_CLIENT_SECRET: 'fixture-secret',
    SESSION_SECRET: 'managed-default-fixture-secret-at-least-32-characters', PUBLIC_ORIGIN: 'http://127.0.0.1:43901', ENABLE_IMPORT: '1', APP_BASE_PATH: '' });
  const store = await import('../server/store.ts'); pool = store.pool;
  const { migrate } = await import('drizzle-orm/node-postgres/migrator');
  const old = join(temp, 'old'); await mkdir(join(old, 'meta'), { recursive: true });
  const journal = JSON.parse(await readFile('drizzle/meta/_journal.json', 'utf8')); journal.entries = journal.entries.filter(e => e.idx < 15);
  await writeFile(join(old, 'meta/_journal.json'), JSON.stringify(journal));
  for (const e of journal.entries) await copyFile(`drizzle/${e.tag}.sql`, join(old, `${e.tag}.sql`));
  await migrate(store.db, { migrationsFolder: old });
  const { parseLesson } = await import('../shared/lesson.ts');
  const files = (await readdir('default-lessons')).filter(f => f.endsWith('.json')).sort(); assert.equal(files.length, 6);
  const fixtures = [];
  async function insert(lesson, ownerId, isDefault, source) {
    await pool.query('INSERT INTO lessons(id,title,description,revision,owner_user_id,is_default,source_name) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [lesson.id, lesson.title, lesson.description, store.contentHash(lesson), ownerId, isDefault, source]);
    for (const [i, c] of lesson.conversations.entries()) {
      await pool.query('INSERT INTO conversations(lesson_id,ordinal,title,description) VALUES($1,$2,$3,$4)', [lesson.id, i, c.title, c.description]);
      for (const [j, l] of c.lines.entries()) await pool.query('INSERT INTO lines(lesson_id,conversation_ordinal,ordinal,speaker,text,meaning,key_phrase) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [lesson.id, i, j, l.speaker, l.text, l.meaning, l.keyPhrase ?? []]);
    }
  }
  for (const file of files) {
    const data = JSON.parse(await readFile(`default-lessons/${file}`, 'utf8'));
    const oldLesson = parseLesson(`default-${file}`, data, NaN), canonical = parseLesson(`owner-${file}`, data, NaN);
    canonical.conversations[0].lines[0].text = `Admin original ${file}.`;
    await insert(oldLesson, null, true, file); await insert(canonical, owner, false, file);
    fixtures.push({ old: oldLesson, canonical });
  }
  const f = fixtures[0], eventIds = [randomUUID(), randomUUID()];
  for (const [i, id] of [f.old.id, f.canonical.id].entries()) await pool.query(`INSERT INTO learning_events(user_id,event_id,kind,material_id,material_title,material_version,sentence_count,method,completed_at,source,time_basis)
    VALUES($1,$2,'dialogue',$3,$4,'old-version',20,'single',now(),'live','client_completion')`, [a, eventIds[i], id, f.old.title]);
  await pool.query('INSERT INTO progress VALUES($1,$2,1),($3,$2,2),($3,$4,3)', [a, f.old.id, b, f.canonical.id]);
  await pool.query("INSERT INTO personal_memory(user_id,lesson_id,memorized,stage,checked_at) VALUES($1,$2,true,2,'2026-12-20'),($1,$3,false,0,'2026-12-19')", [a, f.old.id, f.canonical.id]);
  await pool.query('INSERT INTO study_completions VALUES($1,$2,now())', [randomUUID(), f.old.id]);
  await pool.query("INSERT INTO personalization_migrations(id,owner_user_id) VALUES('google-personal-lessons-v1',$1)", [owner]);
  const eventsBefore = (await pool.query('SELECT * FROM learning_events ORDER BY event_id')).rows;
  await migrate(store.db, { migrationsFolder: 'drizzle' });
  // 후반 통합 중 오류가 나도 전체 트랜잭션을 되돌린다.
  const duplicate = { ...fixtures.at(-1).canonical, id: 'ambiguous-fixture.json' };
  await insert(duplicate, owner, false, 'ambiguous-fixture.json');
  const { initializePersonalization } = await import('../server/personalization.ts');
  await assert.rejects(initializePersonalization(), /통합 대상이 여러 개/);
  assert.equal(Number((await pool.query('SELECT count(*) FROM lessons WHERE is_default')).rows[0].count), 6);
  assert.deepEqual((await pool.query('SELECT * FROM learning_events ORDER BY event_id')).rows, eventsBefore);
  await pool.query('DELETE FROM lessons WHERE id=$1', [duplicate.id]);
  await initializePersonalization(); await initializePersonalization();
  assert.equal(Number((await pool.query('SELECT count(*) FROM lessons')).rows[0].count), 6);
  assert.equal(Number((await pool.query('SELECT count(*) FROM lesson_redirects')).rows[0].count), 6);
  for (const user of ['', owner, a, b]) {
    const visible = await store.listLessons(user); assert.equal(visible.length, 6);
    for (const fixture of fixtures) {
      const l = visible.find(l => l.id === fixture.canonical.id); assert(l?.isDefault);
      assert.equal(l.canEdit, user === owner); assert(l.legacyIds.includes(fixture.old.id));
      assert.equal(l.conversations[0].lines[0].text, fixture.canonical.conversations[0].lines[0].text);
    }
  }
  assert.deepEqual((await pool.query('SELECT * FROM learning_events ORDER BY event_id')).rows, eventsBefore.map(e => ({ ...e, material_id: f.canonical.id })));
  assert.equal((await store.listLessons(a)).find(l => l.id === f.canonical.id).studyCount, 2);
  assert.equal((await pool.query('SELECT position FROM progress WHERE user_id=$1 AND lesson_id=$2', [b, f.canonical.id])).rows[0].position, 3);
  assert.equal((await pool.query('SELECT stage FROM personal_memory WHERE user_id=$1 AND lesson_id=$2', [a, f.canonical.id])).rows[0].stage, 2);
  assert.equal((await pool.query('SELECT lesson_id FROM study_completions')).rows[0].lesson_id, f.canonical.id);
  console.log('PASS: 기본 6개 관리자 원본 통합·본문 우선·통합 오류 전체 롤백·이력/진도/암기 보존·재시작 멱등·이전 ID 연결');
  const { apiRouter } = await import('../server/api.ts');
  for (const user of [owner, a, b]) {
    const digest = createHash('sha256').update(process.env.SESSION_SECRET).update(user).digest('hex');
    await pool.query("INSERT INTO auth_sessions(id,user_id,csrf,expires_at) VALUES($1,$2,$2,now()+interval '1 hour')", [digest, user]);
  }
  async function request(path, method = 'GET', body, user) {
    const r = await apiRouter.handle(new Request(`${process.env.PUBLIC_ORIGIN}/api/${path}`, { method, headers: {
      origin: process.env.PUBLIC_ORIGIN, ...(body ? { 'content-type': 'application/json' } : {}),
      ...(user ? { cookie: `ws_session=${user}`, 'x-csrf-token': user, 'x-study-user': user } : {}),
    }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
    return { status: r.status, data: await r.json() };
  }
  const input = (name, title, text = 'Private original.') => ({ name, modified: 0, data: { title, conversations: [{ lines: [{ speaker: 'A', text }] }] } });
  const upload = (user, name, title, text) => request('my-lessons', 'POST', input(name, title, text), user);
  const publish = (l, value, user = owner) => request(`my-lessons/${encodeURIComponent(l.id)}/default`, 'PUT', { isDefault: value, expectedIsDefault: !!l.isDefault, expectedRevision: l.revision }, user);
  const privateA = await upload(a, 'a.json', 'shared word'); assert.equal(privateA.status, 200);
  const privateB = await upload(b, 'b.json', 'shared word'); assert.equal(privateB.status, 200);
  assert.notEqual(privateA.data.id, privateB.data.id);
  assert.equal((await upload(a, 'a-other.json', '  SHARED   WORD ')).status, 409);
  const publicUpload = await upload(owner, 'public.json', 'shared word', 'Admin shared original.'); assert.equal(publicUpload.status, 200);
  let shared = (await store.listLessons(owner)).find(l => l.id === publicUpload.data.id);
  assert.equal((await publish(shared, true, a)).status, 403);
  assert.equal((await publish(shared, true)).status, 200);
  assert.equal((await publish(shared, true)).status, 409);
  shared = (await store.listLessons(owner)).find(l => l.id === shared.id);
  for (const user of [a, b]) {
    const rows = (await request('lessons', 'GET', undefined, user)).data.filter(l => l.title === 'shared word');
    assert.equal(rows.length, 1); assert.equal(rows[0].id, shared.id);
    assert(rows[0].legacyIds.includes(user === a ? privateA.data.id : privateB.data.id));
    assert.equal((await upload(user, 'same-default.json', 'ＳＨＡＲＥＤ  word')).status, 409);
    const hidden = user === a ? privateA.data.id : privateB.data.id;
    assert.equal((await request('progress', 'PUT', { id: hidden, position: 0 }, user)).status, 404);
    assert.equal((await request('memory', 'PUT', { id: hidden, action: 'on' }, user)).status, 404);
    assert.equal((await request('study-completions', 'POST', { id: hidden, kind: 'dialogue', eventId: randomUUID(), version: 'fixture', sentenceCount: 1, method: 'single', completedAt: new Date().toISOString() }, user)).status, 404);
  }
  assert.equal((await request(`my-lessons/${shared.id}`, 'PUT', { text: JSON.stringify(input('x.json', shared.title).data), expectedRevision: shared.revision }, a)).status, 403);
  const edit = await request(`my-lessons/${shared.id}`, 'PUT', { text: JSON.stringify(input('x.json', shared.title, 'Updated for everyone.').data), expectedRevision: shared.revision }, owner);
  assert.equal(edit.status, 200);
  for (const user of ['', a, b]) assert.equal((await store.listLessons(user)).find(l => l.id === shared.id).conversations[0].lines[0].text, 'Updated for everyone.');
  shared = (await store.listLessons(owner)).find(l => l.id === shared.id);
  const { importNews, listNews } = await import('../server/news.ts');
  await importNews({ id: 'default-policy-news', title: 'Policy news', sentences: [{ en: 'News.', ko: '뉴스.' }], vocabulary: [{ word: 'shared word', description: '단어', lesson_id: privateA.data.id }] }, owner);
  await pool.query('UPDATE news_vocabulary SET lesson_id=$1 WHERE article_id=$2', [privateA.data.id, 'default-policy-news']);
  assert.equal((await listNews(a)).find(n => n.id === 'default-policy-news').vocabulary[0].lesson_id, shared.id);
  assert.equal((await publish(shared, false)).status, 200);
  for (const [user, id] of [[a, privateA.data.id], [b, privateB.data.id]]) assert.equal((await store.listLessons(user)).find(l => l.title === 'shared word').id, id);
  assert.equal(Number((await pool.query('SELECT count(*) FROM lessons WHERE id=ANY($1::text[])', [[privateA.data.id, privateB.data.id]])).rows[0].count), 2);
  // 기존 기본 자료도 공개 해제 후 재시작 때 사본이 재생성되지 않는다.
  const base = (await store.listLessons(owner)).find(l => l.id === f.canonical.id);
  assert.equal((await publish(base, false)).status, 200); await initializePersonalization();
  assert.equal((await store.listLessons()).some(l => l.id === base.id), false);
  assert.equal((await publish({ ...base, isDefault: false }, true)).status, 200);
  assert.equal((await request('progress', 'PUT', { id: f.old.id, position: 0 }, a)).status, 200);
  await writeFile(config, JSON.stringify({ adminGoogleIds: [] }));
  assert.equal((await upload(owner, files[0], 'renamed after admin removal')).status, 403);
  await writeFile(config, JSON.stringify({ adminGoogleIds: [owner] }));
  const racing = await Promise.all([upload(a, 'race-a.json', 'race word'), upload(a, 'race-b.json', 'RACE word')]);
  assert.deepEqual(racing.map(r => r.status).sort(), [200, 409]);
  console.log('PASS: 실제 API 관리자 전용 체크/수정·모든 사용자 반영·일반 기본/본인 중복 거절·다른 사용자끼리 허용·개인 자료 우선순위/보존·뉴스/진도/완료 일관성·동시 등록·낙관적 잠금');
  if (process.env.PLAYWRIGHT_MODULE) {
    const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
    shared = (await store.listLessons(owner)).find(l => l.id === shared.id);
    assert.equal((await publish(shared, true)).status, 200);
    let output = '';
    child = spawn(process.execPath, ['--experimental-transform-types', 'server/index.ts'], { env: {
      ...process.env, NODE_ENV: 'production', PORT: '43901', HOSTNAME_BIND: '127.0.0.1',
    }, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', d => output += d); child.stderr.on('data', d => output += d);
    let ready = false;
    for (let i = 0; i < 150; i++) {
      if (child.exitCode !== null) throw Error(output);
      try { if ((await fetch(process.env.PUBLIC_ORIGIN + '/api/health')).ok) { ready = true; break; } } catch {}
      await new Promise(r => setTimeout(r, 100));
    }
    assert(ready, output);
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
    for (const width of [1280, 390]) {
      const adminContext = await browser.newContext({ viewport: { width, height: 900 } });
      const userContext = await browser.newContext({ viewport: { width, height: 900 } });
      const errors = [];
      for (const [ctx, user] of [[adminContext, owner], [userContext, a]]) {
        await ctx.addCookies([{ name: 'ws_session', value: user, url: process.env.PUBLIC_ORIGIN }]);
        ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
      }
      const adminPage = await adminContext.newPage(), userPage = await userContext.newPage();
      await adminPage.goto(process.env.PUBLIC_ORIGIN + '/administration');
      const checkbox = adminPage.getByRole('checkbox', { name: 'shared word 기본 정보', exact: true });
      await checkbox.waitFor(); assert.equal(await checkbox.isChecked(), true);
      const baseTitle = fixtures.find(f => f.canonical.title === 'in a row').canonical.title;
      assert.equal(await adminPage.getByRole('checkbox', { name: `${baseTitle} 기본 정보`, exact: true }).count(), 1);
      assert.equal(await adminPage.getByRole('button', { name: `${baseTitle} JSON 수정`, exact: true }).isEnabled(), true);
      assert.equal(await adminPage.getByRole('button', { name: `${baseTitle} 삭제`, exact: true }).isDisabled(), true);
      await userPage.goto(process.env.PUBLIC_ORIGIN + '/?lesson=' + encodeURIComponent(privateA.data.id));
      await userPage.waitForFunction(id => document.querySelector('#lesson-title')?.textContent === 'shared word' && history.state?.studyLesson === id && !location.search.includes('lesson='), shared.id);
      await userPage.getByText('Updated for everyone.', { exact: true }).waitFor();
      await adminPage.getByRole('button', { name: 'shared word JSON 수정', exact: true }).click();
      const editor = adminPage.getByRole('textbox', { name: '학습 자료 JSON', exact: true });
      const data = JSON.parse(await editor.inputValue()); data.conversations[0].lines[0].text = `Shared browser update ${width}.`;
      await editor.fill(JSON.stringify(data));
      await adminPage.getByRole('button', { name: '저장', exact: true }).click();
      await adminPage.getByText('저장했습니다.', { exact: true }).waitFor();
      await userPage.reload(); await userPage.getByText(data.conversations[0].lines[0].text, { exact: true }).waitFor();
      await adminPage.getByRole('button', { name: '목록으로', exact: true }).click();
      await checkbox.click();
      await adminPage.getByText('기본 정보 공개를 해제했습니다.', { exact: true }).waitFor();
      await userPage.goto(process.env.PUBLIC_ORIGIN + '/?lesson=' + encodeURIComponent(privateA.data.id));
      await userPage.getByText('Private original.', { exact: true }).waitFor();
      await checkbox.click();
      await adminPage.getByText('기본 정보로 공개했습니다. 같은 이름의 개인 자료보다 우선 적용됩니다.', { exact: true }).waitFor();
      await userPage.reload(); await userPage.getByText(data.conversations[0].lines[0].text, { exact: true }).waitFor();
      await userPage.goto(process.env.PUBLIC_ORIGIN + '/administration');
      await userPage.getByRole('button', { name: 'shared word JSON 수정', exact: true }).waitFor();
      assert.equal(await userPage.getByRole('button', { name: 'shared word JSON 수정', exact: true }).isDisabled(), true);
      assert.equal(await userPage.getByRole('checkbox', { name: /기본 정보$/ }).count(), 0);
      assert.deepEqual(errors, []);
      await adminContext.close(); await userContext.close();
      // 다음 화면 크기도 동일한 초기 본문으로 검증한다.
      shared = (await store.listLessons(owner)).find(l => l.id === shared.id);
      assert.equal((await request(`my-lessons/${shared.id}`, 'PUT', { text: JSON.stringify(input('x.json', shared.title, 'Updated for everyone.').data), expectedRevision: shared.revision }, owner)).status, 200);
    }
    console.log('PASS: 실제 PC/모바일 관리자 기본 정보 체크·기본 자료 수정·일반 사용자 실시간 재조회·기존 개인 ID 자동 기본 선택·공개 해제 시 개인 원본 복구·일반 사용자 UI 권한');
  }

} finally {
  if (browser) await browser.close();
  if (child && child.exitCode === null) { child.kill('SIGTERM'); await once(child, 'exit'); }
  if (pool) await pool.end();
  await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`); await admin.end();
  await rm(temp, { recursive: true, force: true });
}
