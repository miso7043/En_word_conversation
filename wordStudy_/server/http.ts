import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { basePath } from './paths.ts';
const withoutBase = (path: string) => basePath && path.startsWith(`${basePath}/`) ? path.slice(basePath.length) : path;

type RouteTypes = { Body?: unknown; Params?: unknown; Querystring?: unknown };
export type ApiRequest<T extends RouteTypes = RouteTypes> = {
  body: T['Body']; params: T['Params']; query: T['Querystring'];
  headers: Record<string, string | undefined>; url: string; ip: string;
};
export class ApiReply {
  status = 200;
  headers = new Headers({ 'cache-control': 'no-store' });
  sent = false;
  payload: unknown;
  code(status: number) { this.status = status; return this; }
  header(name: string, value: string) { this.headers.set(name, value); return this; }
  send(payload: unknown) { this.sent = true; this.payload = payload; return this; }
  redirect(url: string, status = 302) { return this.code(status).header('location', url).send(null); }
  response(result?: unknown) {
    const value = this.sent ? this.payload : result;
    if (this.headers.has('location')) return new Response(null, { status: this.status, headers: this.headers });
    this.headers.set('content-type', 'application/json; charset=utf-8');
    return new Response(JSON.stringify(value ?? null), { status: this.status, headers: this.headers });
  }
}
type Handler<T extends RouteTypes> = (request: ApiRequest<T>, reply: ApiReply) => unknown | Promise<unknown>;
type Options = { bodyLimit?: number; schema?: { body: object } };
const ajv = new Ajv({ coerceTypes: 'array', useDefaults: true, removeAdditional: true });
addFormats(ajv);

// URL 선택과 기존 JSON 계약 검증만 담당한다. HTTP 실행은 Next.js Route Handler가 담당한다.
export class ApiRouter {
  private routes: { method: string; path: string; options: Options; handler: Handler<any>; validate?: ReturnType<typeof ajv.compile> }[] = [];
  private register<T extends RouteTypes>(method: string, path: string, options: Options | Handler<T>, handler?: Handler<T>) {
    const opts = typeof options === 'function' ? {} : options;
    this.routes.push({ method, path: withoutBase(path), options: opts, handler: typeof options === 'function' ? options : handler!,
      validate: opts.schema ? ajv.compile(opts.schema.body) : undefined });
  }
  get<T extends RouteTypes = RouteTypes>(path: string, options: Options | Handler<T>, handler?: Handler<T>) { this.register('GET', path, options, handler); }
  post<T extends RouteTypes = RouteTypes>(path: string, options: Options | Handler<T>, handler?: Handler<T>) { this.register('POST', path, options, handler); }
  put<T extends RouteTypes = RouteTypes>(path: string, options: Options | Handler<T>, handler?: Handler<T>) { this.register('PUT', path, options, handler); }
  delete<T extends RouteTypes = RouteTypes>(path: string, options: Options | Handler<T>, handler?: Handler<T>) { this.register('DELETE', path, options, handler); }
  async handle(request: Request): Promise<Response> {
    const reply = new ApiReply();
    try {
      const url = new URL(request.url);
      const segments = withoutBase(url.pathname).split('/');
      let params: Record<string, string> = {};
      const route = this.routes.find(candidate => {
        if (candidate.method !== request.method) return false;
        const template = candidate.path.split('/');
        if (template.length !== segments.length) return false;
        const values: Record<string, string> = {};
        for (let i = 0; i < template.length; i++) {
          if (template[i].startsWith(':')) values[template[i].slice(1)] = decodeURIComponent(segments[i]);
          else if (template[i] !== segments[i]) return false;
        }
        params = values;
        return true;
      });
      if (!route) return reply.code(404).send({ message: '경로를 찾을 수 없습니다.' }).response();
      let body: unknown;
      if (request.body) {
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
          return reply.code(415).send({ message: 'JSON 형식으로 전송해 주세요.' }).response();
        }
        const reader = request.body.getReader();
        const chunks: Uint8Array[] = [];
        let length = 0;
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          length += value.length;
          if (length > (route.options.bodyLimit ?? 1024 * 1024)) {
            await reader.cancel();
            return reply.code(413).send({ message: '요청 본문이 너무 큽니다.' }).response();
          }
          chunks.push(value);
        }
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
        catch { return reply.code(400).send({ message: 'JSON 형식이 올바르지 않습니다.' }).response(); }
      }
      if (route.validate && !route.validate(body)) return reply.code(400).send({ message: '요청 값이 올바르지 않습니다.' }).response();
      const headers = Object.fromEntries(request.headers);
      const result = await route.handler({ body, params, query: Object.fromEntries(url.searchParams), headers,
        url: `${url.pathname}${url.search}`, ip: headers['x-wordstudy-peer-ip'] ?? 'unknown' }, reply);
      return reply.response(result);
    } catch (error) {
      if (error instanceof URIError) return reply.code(400).send({ message: '주소 형식이 올바르지 않습니다.' }).response();
      // 요청 본문·쿠키·DB 접속 정보는 로그에 남기지 않는다.
      console.error('API 처리 실패', error instanceof Error ? error.name : 'Error');
      return reply.code(500).send({ message: '서버 처리 중 오류가 발생했습니다.' }).response();
    }
  }
}
