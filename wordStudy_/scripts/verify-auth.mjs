import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
process.env.GOOGLE_CLIENT_ID='test-client';
process.env.GOOGLE_CLIENT_SECRET='test-secret';
process.env.SESSION_SECRET='test-session-secret-at-least-32-characters';
const { publicKey, privateKey }=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'test-key',alg:'RS256'};
const originalFetch=globalThis.fetch;
globalThis.fetch=async url=>{assert.equal(String(url),'https://www.googleapis.com/oauth2/v3/certs');return new Response(JSON.stringify({keys:[jwk]}));};
const { verifyGoogleToken, registerAuth }=await import('../server/auth.ts');
const { ApiRouter }=await import('../server/http.ts');
const { pool }=await import('../server/store.ts');
const { publicOrigin, route }=await import('../server/paths.ts');
const now=Math.floor(Date.now()/1000), claims={sub:'google-sub',iss:'https://accounts.google.com',aud:'test-client',exp:now+3600,iat:now,nonce:'nonce'};
function token(value=claims,header={alg:'RS256',kid:'test-key'}) { const encoded=[header,value].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.');return `${encoded}.${sign('RSA-SHA256',Buffer.from(encoded),privateKey).toString('base64url')}`; }
try {
  assert.equal(await verifyGoogleToken(token(),'nonce'),'google-sub');
  for(const change of [{aud:'wrong'},{iss:'https://evil.example'},{exp:now-1},{iat:now+3600},{nonce:'wrong'},{sub:''},{exp:'not-number'}])await assert.rejects(verifyGoogleToken(token({...claims,...change}),'nonce'));
  await assert.rejects(verifyGoogleToken(token(claims,{alg:'none',kid:'test-key'}),'nonce'));
  await assert.rejects(verifyGoogleToken(token(claims,{alg:'RS256',kid:'wrong'}),'nonce'));
  const bad=token().split('.');bad[2]=Buffer.from('invalid signature').toString('base64url');await assert.rejects(verifyGoogleToken(bad.join('.'),'nonce'));
  console.log('PASS: Google RS256 서명·발급자·대상·만료·nonce·발급시각·sub 검증');
} finally { globalThis.fetch=originalFetch; }

// 실제 로그인 라우트를 실행하되 DB는 대체하여 운영 데이터에 접근하지 않는다.
const originalQuery=pool.query;
const queries=[];
pool.query=async (sql, values)=>{queries.push({sql,values});return {rows:[],rowCount:0};};
try {
  const app=new ApiRouter();registerAuth(app);
  const attempts=[];
  for (const cookie of ['', 'ws_session=expired-session']) {
    const response=await app.handle(new Request(`${publicOrigin}${route('/api/auth/login')}?returnTo=${encodeURIComponent(route('/?tab=news'))}`,{headers:{cookie}}));
    assert.equal(response.status,302);
    const url=new URL(response.headers.get('location'));
    assert.equal(url.origin,'https://accounts.google.com');
    assert.equal(url.pathname,'/o/oauth2/v2/auth');
    assert.equal(url.searchParams.get('prompt'),'select_account');
    assert.equal(url.searchParams.get('response_type'),'code');
    assert.equal(url.searchParams.get('scope'),'openid');
    assert.equal(url.searchParams.get('code_challenge_method'),'S256');
    for (const name of ['state','nonce','code_challenge']) assert.ok(url.searchParams.get(name));
    assert.match(response.headers.get('set-cookie'),/^ws_session=.+; HttpOnly; SameSite=Lax;/);
    const pending=queries.at(-1);
    assert.match(pending.sql,/INSERT INTO auth_sessions/);
    assert.doesNotMatch(pending.sql,/user_id|user_login_history/);
    assert.equal(pending.values[2],url.searchParams.get('state'));
    assert.equal(pending.values[3],url.searchParams.get('nonce'));
    assert.equal(pending.values[5],route('/?tab=news'));
    attempts.push(url);
  }
  for (const name of ['state','nonce','code_challenge']) assert.notEqual(attempts[0].searchParams.get(name),attempts[1].searchParams.get(name));
  console.log('PASS: 신규·만료 세션 로그인은 매번 Google 계정 선택 요청, 별도 인증 대기 세션 생성');
} finally { pool.query=originalQuery; await pool.end(); }
