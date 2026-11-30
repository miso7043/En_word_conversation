const basePath = (process.env.APP_BASE_PATH ?? '').replace(/\/$/, '');
if (basePath && !/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(basePath)) throw new Error('APP_BASE_PATH 형식 오류');
const apiOrigin = process.env.API_INTERNAL_ORIGIN ?? 'http://127.0.0.1:43870';
export default {
  basePath,
  poweredByHeader: false,
  env: { NEXT_PUBLIC_APP_BASE_PATH: basePath },
  async rewrites() { return [{ source: '/api/:path*', destination: `${apiOrigin}${basePath}/api/:path*` }]; },
};
