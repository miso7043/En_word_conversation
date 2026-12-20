// Google 관리자 연결 후 명시적으로 실행한다. 원본 기록을 보존하며 재실행해도 중복 이전하지 않는다.
import { initialize } from '../server/initialize.ts';
import { initializePersonalization } from '../server/personalization.ts';
import { pool } from '../server/store.ts';
try {
  await initialize();
  const result = await initializePersonalization({ migrateExisting: true });
  if (result.pendingOwner) throw new Error('Google 관리자 연결이 필요합니다.');
  console.log('기존 자료·학습 기록의 Google 관리자 연결을 확인했습니다.');
} finally { await pool.end(); }
