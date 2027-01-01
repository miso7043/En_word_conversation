import { visibleLessonSql, canonicalLessonId } from './lesson-policy.ts';
import { listExpressions } from './expressions.ts';
import { expressionSpeech } from '../shared/expression.ts';
import { readFile } from 'node:fs/promises';
import { pool } from './store.ts';
import type { StudyEvent, StudySummary } from '../shared/learning-record.ts';
export class StudyConflictError extends Error {}
export class StudyMaterialChangedError extends Error {}

// 기존 공통 횟수를 관리자 소유의 이력으로 정확히 N개 복원한다. 기존 이벤트와 횟수는 감사 원본으로 보존한다.
export async function importLegacyLearning(owner?: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('learning-history-import-v1'))");
    if ((await client.query("SELECT 1 FROM learning_history_imports WHERE id='legacy-counts-v1'")).rowCount) { await client.query('COMMIT'); return; }
    const pending = Number((await client.query('SELECT count(*) FROM lessons WHERE study_count>0')).rows[0].count);
    if (!pending) { await client.query('COMMIT'); return; }
    if (!owner) {
      owner = process.env.LEGACY_STUDY_USER_ID || (process.env.ADMIN_USERNAME ? `local:${process.env.ADMIN_USERNAME}` : '');
      if (!owner) {
        const config = JSON.parse(await readFile(process.env.ACCESS_CONFIG ?? 'config/access.json','utf8').catch(() => '{}'));
        if (Array.isArray(config.adminGoogleIds) && config.adminGoogleIds.length === 1 && typeof config.adminGoogleIds[0] === 'string') owner = config.adminGoogleIds[0];
      }
    }
    if (!owner) throw new Error('기존 학습 이력의 관리자 귀속에 LEGACY_STUDY_USER_ID 또는 관리자 인증 설정이 필요합니다.');
    const result = await client.query(`INSERT INTO learning_events
      (user_id,event_id,kind,material_id,material_title,material_version,sentence_count,method,completed_at,source,time_basis,material_category)
      SELECT $1,gen_random_uuid(),'dialogue',l.id,l.title,l.revision,
        (SELECT count(*) FROM lines WHERE lesson_id=l.id),'legacy',COALESCE(c.last_at,g.last_at),'legacy',
        CASE WHEN c.last_at IS NOT NULL THEN 'last_material_completion' WHEN g.last_at IS NOT NULL THEN 'latest_global_completion' ELSE 'unknown' END,l.category
      FROM lessons l LEFT JOIN LATERAL (SELECT max(completed_at) last_at FROM study_completions WHERE lesson_id=l.id) c ON true
      CROSS JOIN (SELECT max(completed_at) last_at FROM study_completions) g
      CROSS JOIN LATERAL generate_series(1,l.study_count) n
      WHERE l.study_count>0`,[owner]);
    await client.query("INSERT INTO learning_history_imports(id,user_id,imported_count) VALUES ('legacy-counts-v1',$1,$2)",[owner,result.rowCount]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}

export async function studySummaries(userId: string): Promise<StudySummary[]> {
  return (await pool.query(`SELECT kind,material_id AS id,count(*)::integer AS "studyCount",max(completed_at) AS "lastStudiedAt"
    FROM learning_events WHERE user_id=$1 GROUP BY kind,material_id`,[userId])).rows.map(row=>({...row,lastStudiedAt:row.lastStudiedAt?.toISOString() ?? null}));
}
export async function recordLearning(userId: string, event: StudyEvent) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (event.kind === 'dialogue') await client.query("SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'))");
    if (event.kind === 'dialogue') event = { ...event, id: await canonicalLessonId(client, event.id) };
    // 같은 사용자·이벤트의 재전송을 직렬화하고 다른 자료에 이벤트 ID를 재사용하지 못하게 한다.
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[`${userId}:${event.eventId}`]);
    const existing = (await client.query('SELECT kind,material_id FROM learning_events WHERE user_id=$1 AND event_id=$2',[userId,event.eventId])).rows[0];
    if (existing && (existing.kind !== event.kind || existing.material_id !== event.id)) throw new StudyConflictError('같은 완료 ID를 다른 자료에 사용할 수 없습니다.');
    if (!existing) {
      let material;
      if (event.kind === 'dialogue') material = (await client.query(`SELECT id,title,category,revision AS version,(SELECT count(*)::integer FROM lines WHERE lesson_id=l.id) AS size,(SELECT previous_study_versions->$3::text FROM materials WHERE id=l.id) AS previous FROM lessons l WHERE id=$1 AND ${visibleLessonSql('l', '$2')}`,[event.id,userId,event.version])).rows[0];
      if (event.kind === 'news') material = (await client.query(`SELECT id,title,(SELECT jsonb_agg(en ORDER BY position)::text FROM news_sentences WHERE article_id=a.id) AS content,(SELECT count(*)::integer FROM news_sentences WHERE article_id=a.id) AS size FROM news_articles a WHERE id=$1 FOR SHARE`,[event.id])).rows[0];
      if (event.kind === 'verb-pattern') material = (await client.query(`SELECT id,verb AS title,revision AS version,usages FROM verb_patterns WHERE id=$1 FOR SHARE`,[event.id])).rows[0];
      if (event.kind === 'expression') {
        const item = listExpressions().flatMap(topic => topic.items).find(item => item.id === event.id);
        if (item) material = { id: item.id, title: item.title, version: item.version, size: expressionSpeech(item).length };
      }
      if (!material) { await client.query('ROLLBACK'); return undefined; }
      if (event.kind === 'verb-pattern') material.size = material.usages.reduce((sum: number,u: {examples:string[]})=>sum+u.examples.length,0);
      // 뉴스는 공개 revision이 없으므로 실제로 들은 영문 배열을 버전으로 대조한다.
      if (event.kind === 'news') material.version = JSON.stringify(JSON.parse(material.content ?? '[]'));
      const currentMatches = material.size > 0 && material.size === event.sentenceCount && material.version === event.version;
      const previousMatches = event.kind === 'dialogue' && material.previous?.sentenceCount > 0 && material.previous.sentenceCount === event.sentenceCount;
      if (!currentMatches && !previousMatches) throw new StudyMaterialChangedError('학습 중 자료가 변경되었습니다. 최신 자료를 열어 다시 학습해 주세요.');
      if (!currentMatches && previousMatches) material.title = material.previous.title;
      await client.query(`INSERT INTO learning_events (user_id,event_id,kind,material_id,material_title,material_version,sentence_count,method,completed_at,source,time_basis,material_category)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'live','client_completion',$10)`,[userId,event.eventId,event.kind,event.id,material.title,event.version,event.sentenceCount,event.method,event.completedAt,material.category ?? 'word']);
    }
    const row = (await client.query(`SELECT count(*)::integer AS "studyCount",max(completed_at) AS "lastStudiedAt" FROM learning_events WHERE user_id=$1 AND kind=$2 AND material_id=$3`,[userId,event.kind,event.id])).rows[0];
    await client.query('COMMIT');
    return { ...row,lastStudiedAt:row.lastStudiedAt?.toISOString() ?? null };
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}
