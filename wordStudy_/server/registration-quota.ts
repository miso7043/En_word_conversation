import type { PoolClient } from 'pg';
import { pool } from './store.ts';

export const DAILY_DIALOGUE_LIMIT = 30;
export type RegistrationQuota = { day: string; used: number; limit: number; remaining: number; resetAt: string };
export class RegistrationQuotaError extends Error {
  constructor(public quota: RegistrationQuota, public stage: 'api' | 'storage') {
    super(`자료 신규 등록은 계정당 하루 ${DAILY_DIALOGUE_LIMIT}개까지 가능합니다. 한국 시간 자정 이후 다시 등록해 주세요. 기존 자료는 수정할 수 있습니다.`);
  }
}
const daySql = "(clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date";
function snapshot(row: { day: string; used: number; reset_at: Date }): RegistrationQuota {
  return { day: row.day, used: row.used, limit: DAILY_DIALOGUE_LIMIT, remaining: Math.max(0, DAILY_DIALOGUE_LIMIT - row.used), resetAt: row.reset_at.toISOString() };
}
export async function registrationQuota(user: string, client: Pick<PoolClient, 'query'> = pool): Promise<RegistrationQuota> {
  const row = (await client.query(`WITH today AS MATERIALIZED (SELECT ${daySql} AS day)
    SELECT today.day::text AS day,COALESCE(u.registrations,0) AS used,
      (today.day+1)::timestamp AT TIME ZONE 'Asia/Seoul' AS reset_at
    FROM today LEFT JOIN dialogue_registration_usage u ON u.user_id=$1 AND u.usage_date=today.day`, [user])).rows[0];
  return snapshot(row);
}

export async function recordQuotaRejection(user: string, error: RegistrationQuotaError, client: Pick<PoolClient, 'query'> = pool) {
  const column = error.stage === 'api' ? 'api_rejections' : 'storage_rejections';
  await client.query(`INSERT INTO dialogue_registration_usage(user_id,usage_date,${column}) VALUES($1,$2,1)
    ON CONFLICT(user_id,usage_date) DO UPDATE SET ${column}=dialogue_registration_usage.${column}+1`, [user, error.quota.day]);
}

// 실제 INSERT와 같은 트랜잭션에서 실행한다. 롤백된 저장은 한도를 소비하지 않는다.
export async function consumeRegistration(user: string, client: Pick<PoolClient, 'query'>) {
  const row = (await client.query(`WITH today AS MATERIALIZED (SELECT ${daySql} AS day), consumed AS (
    INSERT INTO dialogue_registration_usage(user_id,usage_date,registrations) SELECT $1,day,1 FROM today
    ON CONFLICT(user_id,usage_date) DO UPDATE SET registrations=dialogue_registration_usage.registrations+1
      WHERE dialogue_registration_usage.registrations<$2
    RETURNING registrations)
    SELECT today.day::text AS day,(SELECT registrations FROM consumed) AS used,
      (today.day+1)::timestamp AT TIME ZONE 'Asia/Seoul' AS reset_at FROM today`, [user, DAILY_DIALOGUE_LIMIT])).rows[0];
  if (row.used === null) throw new RegistrationQuotaError(snapshot({ ...row, used: DAILY_DIALOGUE_LIMIT }), 'storage');
}
