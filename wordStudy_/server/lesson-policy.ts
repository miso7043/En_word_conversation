import { readFile } from 'node:fs/promises';
import type { PoolClient } from 'pg';

export async function isLessonAdmin(user: string) {
  if (!user) return false;
  const config = JSON.parse(await readFile(process.env.ACCESS_CONFIG ?? 'config/access.json', 'utf8').catch(() => '{}'));
  return Array.isArray(config.adminGoogleIds) && config.adminGoogleIds.includes(user);
}

// 개인 자료가 먼저 존재하면 개인 자료를 표시한다. 기본 자료 선등록 후 개인 신규 등록은 저장 단계에서 차단한다.
export function visibleLessonSql(alias: string, viewer: string) {
  return `((${alias}.owner_user_id=${viewer} AND NOT ${alias}.is_default) OR
    (${alias}.is_default AND NOT EXISTS (SELECT 1 FROM lessons owned
      WHERE owned.owner_user_id=${viewer} AND NOT owned.is_default AND
      wordstudy_lesson_title_key(owned.title)=wordstudy_lesson_title_key(${alias}.title))))`;
}
export async function canonicalLessonId(client: Pick<PoolClient, 'query'>, id: string): Promise<string> {
  return (await client.query('SELECT lesson_id FROM lesson_redirects WHERE old_id=$1', [id])).rows[0]?.lesson_id ?? id;
}
