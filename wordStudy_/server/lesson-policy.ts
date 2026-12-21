import { readFile } from 'node:fs/promises';
import type { PoolClient } from 'pg';

export async function isLessonAdmin(user: string) {
  if (!user) return false;
  const config = JSON.parse(await readFile(process.env.ACCESS_CONFIG ?? 'config/access.json', 'utf8').catch(() => '{}'));
  return Array.isArray(config.adminGoogleIds) && config.adminGoogleIds.includes(user);
}

// 기본 정보가 있으면 동명 개인 자료는 읽기·진도·완료·뉴스 연결에서 함께 제외한다.
export function visibleLessonSql(alias: string, viewer: string) {
  return `(${alias}.is_default OR (${alias}.owner_user_id=${viewer} AND NOT EXISTS (
    SELECT 1 FROM lessons shared WHERE shared.is_default AND
    wordstudy_lesson_title_key(shared.title)=wordstudy_lesson_title_key(${alias}.title))))`;
}
export async function canonicalLessonId(client: Pick<PoolClient, 'query'>, id: string): Promise<string> {
  return (await client.query('SELECT lesson_id FROM lesson_redirects WHERE old_id=$1', [id])).rows[0]?.lesson_id ?? id;
}
