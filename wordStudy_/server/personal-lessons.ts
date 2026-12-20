import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool, contentHash, ImportConflictError } from './store.ts';
import { parseLesson, remapPosition, type Lesson } from '../shared/lesson.ts';
import { registrationQuota, RegistrationQuotaError, recordQuotaRejection, consumeRegistration } from './registration-quota.ts';
import type { ImportConfirmation, ImportResponse } from '../shared/import.ts';

export class LessonAccessError extends Error {}
export async function canReadLesson(user: string, id: string, client: Pick<PoolClient, 'query'> = pool) {
  return !!(await client.query('SELECT id FROM lessons WHERE id=$1 AND (is_default OR owner_user_id=$2) FOR SHARE', [id, user])).rowCount;
}

const personalTargetSql = `SELECT * FROM lessons WHERE owner_user_id=$1 AND NOT is_default AND
  (source_name=$2 OR (title=$3 AND COALESCE((SELECT jsonb_agg(c.title ORDER BY ordinal) FROM conversations c WHERE c.lesson_id=lessons.id),'[]')=$4::jsonb))
  ORDER BY (source_name=$2) DESC,id LIMIT 1`;
function targetValues(user: string, lesson: Lesson) {
  return [user, lesson.id, lesson.title, JSON.stringify(lesson.conversations.map(c => c.title ?? null))];
}
// API 우회·과다 요청의 1차 검사. 기존 자료 업데이트는 신규 등록 한도를 소비하지 않는다.
export async function checkRegistrationAtApi(user: string, lesson: Lesson) {
  const quota = await registrationQuota(user);
  const existing = (await pool.query(personalTargetSql, targetValues(user, lesson))).rowCount;
  if (!existing && !quota.remaining) {
    const error = new RegistrationQuotaError(quota, 'api');
    await recordQuotaRejection(user, error);
    throw error;
  }
}

// 같은 파일명·제목의 중복 판정은 한 소유자의 개인 자료 안에서만 수행한다.
export async function importPersonalLesson(user: string, lesson: Lesson, policy: 'skip' | 'update' = 'update', confirmation?: ImportConfirmation, editing = false): Promise<ImportResponse & { revision?: string }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'))");
    const result = editing
      ? await client.query('SELECT * FROM lessons WHERE id=$1 AND owner_user_id=$2 AND NOT is_default FOR UPDATE', [lesson.id, user])
      : await client.query(personalTargetSql + ' FOR UPDATE', targetValues(user, lesson));
    const existing = result.rows[0];
    if (editing && !existing) throw new LessonAccessError('수정할 수 없는 자료입니다. 기본 제공 자료는 수정할 수 없습니다.');
    const id = existing?.id ?? `personal-${randomUUID()}.json`;
    if (editing && confirmation?.revision !== existing.revision) throw new ImportConflictError('자료가 변경되었습니다. 목록을 새로고침해 주세요.');
    if (confirmation && (!existing || confirmation.id !== id || confirmation.revision !== existing.revision)) throw new ImportConflictError('확인하는 동안 자료가 변경되었습니다. 다시 확인해 주세요.');
    const revision = contentHash(lesson);
    let response: ImportResponse & { revision?: string };
    if (existing && policy === 'skip') response = { id, status: 'skipped' };
    else if (existing?.revision === revision) response = { id, status: 'unchanged', revision };
    else if (existing && !confirmation) response = { id, status: 'confirmation_required', existing: { id, title: existing.title, revision: existing.revision } };
    else {
      const oldLines = existing ? (await client.query('SELECT speaker,text FROM lines WHERE lesson_id=$1 ORDER BY conversation_ordinal,ordinal', [id])).rows : [];
      const positions = existing ? (await client.query('SELECT user_id,position FROM progress WHERE lesson_id=$1', [id])).rows : [];
      if (existing) {
        await client.query('UPDATE lessons SET title=$2,description=$3,date=$4,revision=$5 WHERE id=$1', [id, lesson.title, lesson.description, lesson.date ?? existing.date, revision]);
        await client.query('DELETE FROM conversations WHERE lesson_id=$1', [id]);
      } else {
        await consumeRegistration(user, client);
        await client.query('INSERT INTO lessons(id,title,description,date,revision,owner_user_id,source_name) VALUES($1,$2,$3,$4,$5,$6,$7)', [id, lesson.title, lesson.description, lesson.date, revision, user, lesson.id]);
      }
      for (const [ordinal, dialogue] of lesson.conversations.entries()) {
        await client.query('INSERT INTO conversations(lesson_id,ordinal,title,description) VALUES($1,$2,$3,$4)', [id, ordinal, dialogue.title, dialogue.description]);
        for (const [index, line] of dialogue.lines.entries()) await client.query('INSERT INTO lines(lesson_id,conversation_ordinal,ordinal,speaker,text,meaning,key_phrase) VALUES($1,$2,$3,$4,$5,$6,$7)', [id, ordinal, index, line.speaker, line.text, line.meaning, line.keyPhrase ?? []]);
      }
      for (const item of positions) await client.query('UPDATE progress SET position=$3 WHERE user_id=$1 AND lesson_id=$2', [item.user_id, id, remapPosition(oldLines, lesson.conversations.flatMap(c => c.lines), item.position)]);
      response = { id, status: existing ? 'updated' : 'added', revision };
    }
    await client.query('COMMIT');
    return response;
  } catch (error) {
    await client.query('ROLLBACK');
    if (error instanceof RegistrationQuotaError) await recordQuotaRejection(user, error, client);
    throw error;
  }
  finally { client.release(); }
}

export async function deletePersonalLesson(user: string, id: string, revision: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'))");
    const row = (await client.query('SELECT revision FROM lessons WHERE id=$1 AND owner_user_id=$2 AND NOT is_default FOR UPDATE', [id, user])).rows[0];
    if (!row) throw new LessonAccessError('삭제할 수 없는 자료입니다. 기본 제공 자료는 삭제할 수 없습니다.');
    if (row.revision !== revision) throw new ImportConflictError('자료가 변경되었습니다. 목록을 새로고침해 주세요.');
    await client.query('INSERT INTO deleted_lessons(id) VALUES($1) ON CONFLICT DO NOTHING', [id]);
    await client.query('DELETE FROM lessons WHERE id=$1', [id]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export function parsePersonalInput(name: string, data: unknown, modified: number) {
  if (new TextEncoder().encode(JSON.stringify(data)).length > 3 * 1024 * 1024) throw new Error('JSON은 3MB 이하로 등록하세요.');
  return parseLesson(name, data, modified);
}
