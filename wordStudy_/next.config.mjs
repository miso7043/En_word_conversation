const basePath = (process.env.APP_BASE_PATH ?? '').replace(/\/$/, '');
if (basePath && !/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(basePath)) throw new Error('APP_BASE_PATH 형식 오류');
export default {
  basePath,
  poweredByHeader: false,
  env: { NEXT_PUBLIC_APP_BASE_PATH: basePath },
};
