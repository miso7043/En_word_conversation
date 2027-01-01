import { classifyLesson } from '../shared/lesson-category.ts';
import { visibleLessonSql, canonicalLessonId } from './lesson-policy.ts';
import { pool } from './store.ts';
import { listExpressions } from './expressions.ts';
import { nextMemory } from '../shared/dashboard.ts';
export async function memoryRecords(user: string) {
 return (await pool.query(`SELECT 'dialogue' AS kind,lesson_id AS id,memorized,checked_at AS "checkedAt",next_review_at AS "nextReviewAt",reviewed_at AS "reviewedAt",stage FROM personal_memory WHERE user_id=$1
 UNION ALL SELECT 'expression' AS kind,expression_id AS id,memorized,checked_at AS "checkedAt",next_review_at AS "nextReviewAt",reviewed_at AS "reviewedAt",stage FROM expression_memory WHERE user_id=$1`,[user])).rows;
}
export async function changeMemory(user:string,id:string,action:'on'|'off'|'remember',kind:'dialogue'|'expression'='dialogue') {
 const client=await pool.connect();
 // 테이블/열은 검증된 종류에서만 정하며 사용자 입력을 SQL 식별자로 쓰지 않는다.
 const table=kind==='expression'?'expression_memory':'personal_memory';
 const column=kind==='expression'?'expression_id':'lesson_id';
 try {
  await client.query('BEGIN');
  if(kind==='dialogue') await client.query("SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'))");
  if(kind==='dialogue') id=await canonicalLessonId(client,id);
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[`memory:${user}:${kind}:${id}`]);
  const exists=kind==='expression'?listExpressions().some(t=>t.items.some(i=>i.id===id)):(await client.query(`SELECT l.id FROM lessons l WHERE id=$1 AND ${visibleLessonSql('l', '$2')}`,[id,user])).rowCount;
  if(!exists){await client.query('ROLLBACK');return null;}
  const old=(await client.query(`SELECT * FROM ${table} WHERE user_id=$1 AND ${column}=$2`,[user,id])).rows[0];
  if(action==='remember'&&!old?.memorized){await client.query('ROLLBACK');return null;}
  const value=action==='on'&&old?.memorized?{memorized:true,stage:old.stage,checkedAt:old.checked_at,nextReviewAt:old.next_review_at,reviewedAt:old.reviewed_at}:nextMemory(action,old?.stage);
  await client.query(`INSERT INTO ${table}(user_id,${column},memorized,checked_at,next_review_at,stage,reviewed_at) VALUES($1,$2,$3,$4,$5,$6,$7)
   ON CONFLICT(user_id,${column}) DO UPDATE SET memorized=$3,checked_at=$4,next_review_at=$5,stage=$6,reviewed_at=$7`,[user,id,value.memorized,value.checkedAt,value.nextReviewAt,value.stage,value.reviewedAt]);
  await client.query('COMMIT');return {kind,id,...value};
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
export async function dashboardEvents(user: string) {
    const expressions = new Set(listExpressions().flatMap(t => t.items.map(i => i.id)));
    const rows = (await pool.query(`SELECT COALESCE(current_lesson.title,e.material_title) AS classification_title,current_lesson.description AS classification_description,e.kind,e.material_id AS id,e.material_title AS title,e.completed_at AS "completedAt",
  (e.source='live' AND e.completed_at IS NOT NULL) AS exact,
  CASE e.kind WHEN 'dialogue' THEN NOT EXISTS(SELECT 1 FROM lessons l WHERE id=e.material_id AND ${visibleLessonSql('l', '$1')})
  WHEN 'news' THEN NOT EXISTS(SELECT 1 FROM news_articles WHERE id=e.material_id)
  WHEN 'verb-pattern' THEN NOT EXISTS(SELECT 1 FROM verb_patterns WHERE id=e.material_id) ELSE false END AS deleted
  FROM learning_events e LEFT JOIN lessons current_lesson ON e.kind='dialogue' AND current_lesson.id=e.material_id WHERE e.user_id=$1 ORDER BY e.completed_at DESC NULLS LAST,e.event_id`, [user])).rows;
    return rows.map(({ classification_title, classification_description, ...row }) => ({ ...row, kind: row.kind === 'dialogue' && classifyLesson(classification_title, classification_description ?? []) === 'collocation' ? 'collocation' : row.kind, deleted: row.kind === 'expression' ? !expressions.has(row.id) : row.deleted }));
}
