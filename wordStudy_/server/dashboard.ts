import { pool } from './store.ts';
import { listExpressions } from './expressions.ts';
import { nextMemory } from '../shared/dashboard.ts';
export async function memoryRecords(user: string) {
    return (await pool.query(`SELECT lesson_id AS id,memorized,checked_at AS "checkedAt",next_review_at AS "nextReviewAt",stage FROM personal_memory WHERE user_id=$1`, [user])).rows;
}
export async function changeMemory(user: string, id: string, action: 'on' | 'off' | 'remember') {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`memory:${user}:${id}`]);
        if (!(await client.query('SELECT id FROM lessons WHERE id=$1 FOR SHARE', [id])).rowCount) {
            await client.query('ROLLBACK');
            return null;
        }
        const old = (await client.query('SELECT * FROM personal_memory WHERE user_id=$1 AND lesson_id=$2', [user, id])).rows[0];
        if (action === 'remember' && !old?.memorized) {
            await client.query('ROLLBACK');
            return null;
        }
        const value = action === 'on' && old?.memorized ? { memorized: true, stage: old.stage, checkedAt: old.checked_at, nextReviewAt: old.next_review_at } : nextMemory(action, old?.stage);
        await client.query(`INSERT INTO personal_memory(user_id,lesson_id,memorized,checked_at,next_review_at,stage) VALUES($1,$2,$3,$4,$5,$6)
   ON CONFLICT(user_id,lesson_id) DO UPDATE SET memorized=$3,checked_at=$4,next_review_at=$5,stage=$6`, [user, id, value.memorized, value.checkedAt, value.nextReviewAt, value.stage]);
        await client.query('COMMIT');
        return { id, ...value };
    }
    catch (e) {
        await client.query('ROLLBACK');
        throw e;
    }
    finally {
        client.release();
    }
}
export async function dashboardEvents(user: string) {
    const expressions = new Set(listExpressions().flatMap(t => t.items.map(i => i.id)));
    const rows = (await pool.query(`SELECT e.kind,e.material_id AS id,e.material_title AS title,e.completed_at AS "completedAt",
  (e.source='live' AND e.completed_at IS NOT NULL) AS exact,
  CASE e.kind WHEN 'dialogue' THEN NOT EXISTS(SELECT 1 FROM lessons WHERE id=e.material_id)
  WHEN 'news' THEN NOT EXISTS(SELECT 1 FROM news_articles WHERE id=e.material_id)
  WHEN 'verb-pattern' THEN NOT EXISTS(SELECT 1 FROM verb_patterns WHERE id=e.material_id) ELSE false END AS deleted
  FROM learning_events e WHERE e.user_id=$1 ORDER BY e.completed_at DESC NULLS LAST,e.event_id`, [user])).rows;
    return rows.map(row => ({ ...row, deleted: row.kind === 'expression' ? !expressions.has(row.id) : row.deleted }));
}
