// Google 전용 인증·개인 자료·뉴스 관리자 권한을 격리 DB와 실제 Next.js 화면에서 검증한다.
process.env.PERSONAL_BROWSER_VERIFY = '1';
await import('./verify-personal-lessons.mjs');
