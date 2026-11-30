import assert from 'node:assert/strict';
import { ApiRouter } from '../server/http.ts';
const app = new ApiRouter();
let writes = 0;
app.post('/data/:id', { bodyLimit: 48, schema: { body: { type: 'object', required: ['position'], additionalProperties: false,
  properties: { position: { type: 'integer', minimum: 0 } } } } }, async request => {
  writes++; return { id: request.params.id, position: request.body.position };
});
const request = (body, headers = { 'content-type': 'application/json' }, path = '/data/test') => app.handle(new Request(`http://localhost${path}`, { method: 'POST', headers, body }));
for (const [body, headers, status] of [
  ['{', { 'content-type': 'application/json' }, 400],
  ['{}', { 'content-type': 'application/json' }, 400],
  ['{"position":-1}', { 'content-type': 'application/json' }, 400],
  ['text', { 'content-type': 'text/plain' }, 415],
  [JSON.stringify({ position: 1, extra: '가'.repeat(20) }), { 'content-type': 'application/json' }, 413],
]) {
  const response = await request(body, headers);
  assert.equal(response.status, status); assert.equal(response.headers.get('cache-control'), 'no-store');
}
assert.equal(writes, 0, '잘못된 요청은 저장 로직에 도달하지 않는다');
const good = await request('{"position":"2","extra":"remove"}', undefined, '/data/a%20b');
assert.deepEqual(await good.json(), { id: 'a b', position: 2 });
assert.equal(writes, 1);
assert.equal((await request('{"position":1}', undefined, '/data/%ZZ')).status, 400);
assert.equal((await app.handle(new Request('http://localhost/missing'))).status, 404);
const streaming = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(30)); controller.enqueue(new Uint8Array(30)); controller.close(); } });
const streamed = await app.handle(new Request('http://localhost/data/test', { method: 'POST', headers: { 'content-type': 'application/json' }, body: streaming, duplex: 'half' }));
assert.equal(streamed.status, 413, 'Content-Length가 없어도 바이트 제한 적용');
assert.equal(writes, 1);
app.get('/redirect', async (_request, reply) => reply.header('set-cookie', 'test=value; HttpOnly').redirect('/target'));
const redirect = await app.handle(new Request('http://localhost/redirect'));
assert.equal(redirect.status, 302); assert.equal(redirect.headers.get('location'), '/target');
assert.equal(redirect.headers.get('set-cookie'), 'test=value; HttpOnly');
const logs = [], original = console.error;
app.get('/fail', async () => { throw new Error('secret-test-value'); });
try {
  console.error = (...args) => logs.push(args.join(' '));
  const failed = await app.handle(new Request('http://localhost/fail'));
  assert.equal(failed.status, 500); assert(!JSON.stringify(await failed.json()).includes('secret-test-value'));
} finally { console.error = original; }
assert(!logs.join().includes('secret-test-value'));
console.log('PASS: native API 입력 검증·실제 바이트/스트림 제한·쓰기 차단·파라미터·쿠키/리다이렉트·오류 비밀값 비노출');

const basePath = process.env.APP_BASE_PATH ?? '';
const prefixed = new ApiRouter();
prefixed.get(`${basePath}/api/check`, async () => ({ ok: true }));
for (const path of new Set(['/api/check', `${basePath}/api/check`])) {
  assert.equal((await prefixed.handle(new Request(`http://localhost${path}`))).status, 200);
}
console.log('PASS: Next가 정규화한 API 경로와 하위 경로 직접 요청 호환');
