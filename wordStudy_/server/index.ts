// 앱 기동 전 마이그레이션·seed를 한 번 실행한다. 요청에서는 실행하지 않는다.
import { createServer } from 'node:http';
import next from 'next';
import { initializeAndClose } from './initialize.ts';
import { basePath } from './paths.ts';
const port = Number(process.env.PORT ?? 43871);
const hostname = process.env.HOSTNAME_BIND ?? '0.0.0.0';
await initializeAndClose();
const application = next({ dev: process.env.NODE_ENV === 'development', hostname, port });
await application.prepare();
const handle = application.getRequestHandler();
const server = createServer((request, response) => {
  // 하위 경로 설치 시 기존 도메인 첫 화면을 유지한다.
  if (basePath && request.url === '/') {
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end('<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>태환 블로그</title></head><body><main><h1>태환 블로그</h1></main></body></html>');
    return;
  }
  // 클라이언트가 보낸 값을 반드시 덮어쓴다. 로그인 제한은 실제 연결 주소를 사용한다.
  request.headers['x-wordstudy-peer-ip'] = request.socket.remoteAddress ?? 'unknown';
  void handle(request, response).catch(() => { response.statusCode = 500; response.end('서버 처리 오류'); });
});
server.listen(port, hostname, () => console.log(`영어 학습 서버 준비 완료 (port ${port})`));
let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => {
  if (closing) return;
  closing = true;
  server.close();
  server.closeAllConnections();
  void application.close().finally(() => process.exit(0));
});
