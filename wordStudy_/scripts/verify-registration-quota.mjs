import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { importPersonalLesson, checkRegistrationAtApi } from '../server/personal-lessons.ts';
import { registrationQuota, RegistrationQuotaError } from '../server/registration-quota.ts';
import { parseLesson } from '../shared/lesson.ts';

export async function verifyRegistrationQuota({ pool, request, owner }) {
  const user = 'quota-student';
  const token = 'quota';
  const digest = createHash('sha256').update(process.env.SESSION_SECRET).update(token).digest('hex');
  await pool.query("INSERT INTO auth_sessions(id,user_id,csrf,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')", [digest, user, `csrf-${token}`]);
  const payload = i => ({ name: `quota-${i}.json`, modified: 0, data: { title: `Quota item ${i}`, conversations: [{ title: 'Quota block', lines: [{ speaker: 'A', text: `Sentence ${i}.` }] }] } });
  assert.equal((await request('my-lessons/quota')).status, 401);
  assert.equal((await request('my-lessons/quota', 'GET', undefined, token)).data.remaining, 30);
  for (let i = 0; i < 29; i++) assert.equal((await request(i % 2 ? 'import' : 'my-lessons', 'POST', payload(i), token)).data.status, 'added');
  assert.equal((await registrationQuota(user)).used, 29);
  const candidates = Array.from({ length: 12 }, (_, i) => parseLesson(`race-${i}.json`, payload(`race-${i}`).data, 0));
  // 모두 1차를 통과한 뒤 저장을 동시에 시작해 저장 직전 검사만으로 초과를 막는지 검증한다.
  for (const lesson of candidates) await checkRegistrationAtApi(user, lesson);
  const races = await Promise.allSettled(candidates.map(lesson => importPersonalLesson(user, lesson)));
  assert.equal(races.filter(result => result.status === 'fulfilled').length, 1);
  const rejected = races.filter(result => result.status === 'rejected'); assert.equal(rejected.length, 11);
  assert(rejected.every(result => result.reason instanceof RegistrationQuotaError && result.reason.stage === 'storage'));
  assert.equal((await registrationQuota(user)).used, 30);
  for (const path of ['my-lessons', 'import']) {
    const denied = await request(path, 'POST', payload('over-limit'), token);
    assert.equal(denied.status, 429); assert.equal(denied.data.remaining, 0); assert(Number(denied.headers.get('retry-after')) > 0);
  }
  const usage = (await pool.query('SELECT * FROM dialogue_registration_usage WHERE user_id=$1', [user])).rows[0];
  assert.equal(usage.api_rejections, 2); assert.equal(usage.storage_rejections, 11);
  const first = (await request('lessons', 'GET', undefined, token)).data.find(item => !item.isDefault);
  const updated = payload('changed').data;
  assert.equal((await request(`my-lessons/${first.id}`, 'PUT', { text: JSON.stringify(updated), expectedRevision: first.revision }, token)).status, 200);
  const fresh = (await request('lessons', 'GET', undefined, token)).data.find(item => item.id === first.id);
  const reimport = { ...payload('changed-again'), name: fresh.sourceName };
  const prompt = await request('my-lessons', 'POST', reimport, token); assert.equal(prompt.data.status, 'confirmation_required');
  assert.equal((await request('my-lessons', 'POST', { ...reimport, confirmation: prompt.data.existing }, token)).data.status, 'updated');
  const latest = (await request('lessons', 'GET', undefined, token)).data.find(item => item.id === first.id);
  assert.equal((await request(`my-lessons/${first.id}`, 'DELETE', { expectedRevision: latest.revision }, token)).status, 200);
  assert.equal((await registrationQuota(user)).used, 30);
  assert.equal((await request('my-lessons', 'POST', payload('after-delete'), token)).status, 429);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM lessons WHERE owner_user_id=$1', [user])).rows[0].n, 29);

  // 관리자는 동일한 30개 한도를 적용하며 기존 자료·기본 자료·뉴스 자동 단어는 개인 신규 등록 수에 섞지 않는다.
  const adminBefore = (await registrationQuota(owner)).used;
  for (let i = adminBefore; i < 30; i++) assert.equal((await request('my-lessons', 'POST', payload(`admin-${i}`), 'admin')).data.status, 'added');
  assert.equal((await request('my-lessons', 'POST', payload('admin-over'), 'admin')).status, 429);
  const other = await registrationQuota('another-student'); assert.equal(other.used, 0);

  const broken = { ...parseLesson('broken.json', payload('broken').data, 0), description: null };
  await assert.rejects(importPersonalLesson('failed-storage', broken));
  assert.equal((await registrationQuota('failed-storage')).used, 0, '저장 실패 시 등록 사용량도 롤백');
  await pool.query("INSERT INTO dialogue_registration_usage(user_id,usage_date,registrations) VALUES('next-day',(clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date-1,30)");
  assert.equal((await registrationQuota('next-day')).remaining, 30);
  await importPersonalLesson('next-day', parseLesson('next-day.json', payload('next-day').data, 0));
  assert.equal((await registrationQuota('next-day')).used, 1);
  const boundary = (await pool.query("SELECT ('2026-12-20T14:59:59Z'::timestamptz AT TIME ZONE 'Asia/Seoul')::date::text AS before,('2026-12-20T15:00:00Z'::timestamptz AT TIME ZONE 'Asia/Seoul')::date::text AS after")).rows[0];
  assert.deepEqual(boundary, { before: '2026-12-20', after: '2026-12-21' });
  console.log('PASS: 한국시간 하루 30개·관리자 동일·API/저장 이중 검사·12개 동시 요청·차단 단계별 감시·구형 API 우회 차단·수정 제외·삭제 미환급·저장 실패 롤백·날짜 경계');
}
