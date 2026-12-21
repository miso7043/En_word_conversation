import type { PoolClient } from 'pg';
import { remapPosition } from '../shared/lesson.ts';

export const managedDefaultsMigration = 'managed-default-lessons-v1';
// 기존 기본 사본을 관리자의 실제 원본으로 합친다. 호출자의 가져오기 잠금/트랜잭션을 사용한다.
export async function consolidateManagedDefaults(client: PoolClient, owner: string, admins: string[]) {
  if (!owner || !admins.includes(owner)) return;
  if ((await client.query('SELECT 1 FROM personalization_migrations WHERE id=$1', [managedDefaultsMigration])).rowCount) return;
  const defaults = (await client.query('SELECT * FROM lessons WHERE is_default ORDER BY id FOR UPDATE')).rows;
  for (const old of defaults) {
    const matches = (await client.query(`SELECT * FROM lessons WHERE owner_user_id=$1 AND NOT is_default
      AND wordstudy_lesson_title_key(title)=wordstudy_lesson_title_key($2) ORDER BY id FOR UPDATE`, [owner, old.title])).rows;
    if (matches.length > 1) throw new Error(`기본 자료 통합 대상이 여러 개입니다: ${old.title}`);
    const target = matches[0];
    if (!target) {
      await client.query(`UPDATE lessons SET owner_user_id=$2,source_name=CASE WHEN EXISTS (
        SELECT 1 FROM lessons x WHERE x.owner_user_id=$2 AND x.id<>lessons.id AND x.source_name=lessons.source_name)
        THEN NULL ELSE source_name END WHERE id=$1`, [old.id, owner]);
      continue;
    }
    const oldLines = (await client.query('SELECT speaker,text FROM lines WHERE lesson_id=$1 ORDER BY conversation_ordinal,ordinal', [old.id])).rows;
    const newLines = (await client.query('SELECT speaker,text FROM lines WHERE lesson_id=$1 ORDER BY conversation_ordinal,ordinal', [target.id])).rows;
    for (const progress of (await client.query('SELECT user_id,position FROM progress WHERE lesson_id=$1', [old.id])).rows) {
      await client.query('INSERT INTO progress(user_id,lesson_id,position) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
        [progress.user_id, target.id, remapPosition(oldLines, newLines, progress.position)]);
    }
    await client.query(`INSERT INTO personal_memory(user_id,lesson_id,memorized,checked_at,next_review_at,stage,reviewed_at)
      SELECT user_id,$2,memorized,checked_at,next_review_at,stage,reviewed_at FROM personal_memory WHERE lesson_id=$1
      ON CONFLICT(user_id,lesson_id) DO UPDATE SET memorized=EXCLUDED.memorized,checked_at=EXCLUDED.checked_at,
        next_review_at=EXCLUDED.next_review_at,stage=EXCLUDED.stage,reviewed_at=EXCLUDED.reviewed_at
      WHERE GREATEST(EXCLUDED.reviewed_at,EXCLUDED.checked_at)>GREATEST(personal_memory.reviewed_at,personal_memory.checked_at)
        OR (GREATEST(personal_memory.reviewed_at,personal_memory.checked_at) IS NULL AND GREATEST(EXCLUDED.reviewed_at,EXCLUDED.checked_at) IS NOT NULL)`, [old.id, target.id]);
    await client.query("UPDATE learning_events SET material_id=$2 WHERE kind='dialogue' AND material_id=$1", [old.id, target.id]);
    await client.query('UPDATE study_completions SET lesson_id=$2 WHERE lesson_id=$1', [old.id, target.id]);
    await client.query('UPDATE news_vocabulary SET lesson_id=$2 WHERE lesson_id=$1', [old.id, target.id]);
    await client.query('INSERT INTO lesson_redirects(old_id,lesson_id) VALUES($1,$2)', [old.id, target.id]);
    await client.query('INSERT INTO deleted_lessons(id) VALUES($1) ON CONFLICT DO NOTHING', [old.id]);
    await client.query('DELETE FROM lessons WHERE id=$1', [old.id]);
    await client.query('UPDATE lessons SET is_default=true,study_count=study_count+$2,memorized=memorized OR $3 WHERE id=$1', [target.id, old.study_count, old.memorized]);
  }
  await client.query('INSERT INTO personalization_migrations(id,owner_user_id) VALUES($1,$2)', [managedDefaultsMigration, owner]);
}
