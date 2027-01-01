import { resolveSlashCategory, type LessonCategory } from '../shared/lesson-category.ts';
import { isLessonAdmin, canonicalLessonId, visibleLessonSql } from './lesson-policy.ts';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool, contentHash, ImportConflictError } from './store.ts';
import { parseLesson, remapPosition, type Lesson } from '../shared/lesson.ts';
import { registrationQuota, RegistrationQuotaError, recordQuotaRejection, consumeRegistration } from './registration-quota.ts';
import type { ImportConfirmation, ImportResponse } from '../shared/import.ts';

export class LessonAccessError extends Error {}
export async function canReadLesson(user: string, id: string, client: Pick<PoolClient, 'query'> = pool) {
  id = await canonicalLessonId(client, id);
  return !!(await client.query(`SELECT l.id FROM lessons l WHERE id=$1 AND ${visibleLessonSql('l', '$2')}`, [id, user])).rowCount;
}

const personalTargetSql = `SELECT * FROM lessons WHERE owner_user_id=$1 AND
  (source_name=$2 OR wordstudy_lesson_title_key(title)=wordstudy_lesson_title_key($3))
  ORDER BY (source_name=$2) DESC,id LIMIT 1`;
function targetValues(user: string, lesson: Lesson) {
  return [user, lesson.id, lesson.title];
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

// 다른 사용자의 개인 자료는 독립적이며 기본 이름과 본인 이름은 중복 등록하지 않는다.
export async function importPersonalLesson(user: string, lesson: Lesson, policy: 'skip' | 'update' = 'update', confirmation?: ImportConfirmation, editing = false): Promise<ImportResponse & { revision?: string }> {
  const admin = await isLessonAdmin(user);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'))");
    const result = editing
      ? await client.query('SELECT * FROM lessons WHERE id=$1 AND ((owner_user_id=$2 AND NOT is_default) OR ($3 AND is_default))', [lesson.id, user, admin])
      : await client.query(personalTargetSql + '', targetValues(user, lesson));
    const existing = result.rows[0];
    if ((editing && !existing) || (!admin && existing?.is_default)) throw new LessonAccessError('수정할 수 없는 자료입니다. 기본 정보는 관리자만 수정할 수 있습니다.');
    if (!admin && (await client.query('SELECT 1 FROM lessons WHERE is_default AND wordstudy_lesson_title_key(title)=wordstudy_lesson_title_key($1) AND ($2::text IS NULL OR wordstudy_lesson_title_key($2)<>wordstudy_lesson_title_key($1))', [lesson.title, existing?.title ?? null])).rowCount) throw new ImportConflictError('같은 이름의 기본 자료가 먼저 등록되어 있어 새로 등록할 수 없습니다. 기본 자료를 이용해 주세요.');
    if (!admin && !editing && existing && existing.source_name !== lesson.id) throw new ImportConflictError('같은 이름의 내 자료가 있습니다. 기존 자료를 수정해 주세요.');
    if (existing?.is_default && (await client.query('SELECT 1 FROM lessons WHERE is_default AND id<>$1 AND wordstudy_lesson_title_key(title)=wordstudy_lesson_title_key($2)', [existing.id, lesson.title])).rowCount) throw new ImportConflictError('같은 이름의 기본 정보가 이미 있습니다.');
    const id = existing?.id ?? `personal-${randomUUID()}.json`;
    if (editing && (confirmation?.revision !== existing.revision || (confirmation?.category !== undefined && confirmation.category !== existing.category))) throw new ImportConflictError('자료가 변경되었습니다. 목록을 새로고침해 주세요.');
    if (confirmation && (!existing || confirmation.id !== id || confirmation.revision !== existing.revision || (confirmation.category !== undefined && confirmation.category !== existing.category))) throw new ImportConflictError('확인하는 동안 자료가 변경되었습니다. 다시 확인해 주세요.');
    const revision = contentHash(lesson);
    const category = resolveSlashCategory(lesson.title, lesson.category ?? existing?.category ?? 'word');
    const isDefault = !!existing?.is_default || (admin && (category === 'idiom' || category === 'proverb'));
    if (isDefault && (await client.query('SELECT 1 FROM lessons WHERE is_default AND id<>$1 AND wordstudy_lesson_title_key(title)=wordstudy_lesson_title_key($2)', [id, lesson.title])).rowCount) throw new ImportConflictError('같은 이름의 기본 자료가 이미 있습니다. 기존 기본 자료를 수정해 주세요.');
    let response: ImportResponse & { revision?: string };
    if (existing && policy === 'skip') response = { id, status: 'skipped' };
    else if (existing?.revision === revision && existing.category === category && existing.is_default === isDefault) response = { id, status: 'unchanged', revision, category };
    else if (existing && !confirmation) response = { id, status: 'confirmation_required', existing: { id, title: existing.title, revision: existing.revision, category: existing.category } };
    else {
      const oldLines = existing ? (await client.query('SELECT speaker,text FROM lines WHERE lesson_id=$1 ORDER BY conversation_ordinal,ordinal', [id])).rows : [];
      const positions = existing ? (await client.query('SELECT user_id,position FROM progress WHERE lesson_id=$1', [id])).rows : [];
      if (existing) {
        await client.query('UPDATE lessons SET title=$2,description=$3,date=$4,revision=$5,category=$6,is_default=$7 WHERE id=$1', [id, lesson.title, lesson.description, lesson.date ?? existing.date, revision, category, isDefault]);
        await client.query('DELETE FROM conversations WHERE lesson_id=$1', [id]);
      } else {
        await consumeRegistration(user, client);
        await client.query('INSERT INTO lessons(id,title,description,date,revision,owner_user_id,source_name,category,is_default) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, lesson.title, lesson.description, lesson.date, revision, user, lesson.id, category, isDefault]);
      }
      for (const [ordinal, dialogue] of lesson.conversations.entries()) {
        await client.query('INSERT INTO conversations(lesson_id,ordinal,title,description) VALUES($1,$2,$3,$4)', [id, ordinal, dialogue.title, dialogue.description]);
        for (const [index, line] of dialogue.lines.entries()) await client.query('INSERT INTO lines(lesson_id,conversation_ordinal,ordinal,speaker,text,meaning,key_phrase) VALUES($1,$2,$3,$4,$5,$6,$7)', [id, ordinal, index, line.speaker, line.text, line.meaning, line.keyPhrase ?? []]);
      }
      for (const item of positions) await client.query('UPDATE progress SET position=$3 WHERE user_id=$1 AND lesson_id=$2', [item.user_id, id, remapPosition(oldLines, lesson.conversations.flatMap(c => c.lines), item.position)]);
      response = { id, status: existing ? 'updated' : 'added', revision, category };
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
    const row = (await client.query('SELECT revision FROM lessons WHERE id=$1 AND owner_user_id=$2 AND NOT is_default', [id, user])).rows[0];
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

export async function setDefaultLesson(user: string, id: string, isDefault: boolean, revision: string, expectedIsDefault: boolean) {
  if (!await isLessonAdmin(user)) throw new LessonAccessError('기본 정보는 관리자만 지정할 수 있습니다.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'))");
    const row = (await client.query('SELECT * FROM lessons WHERE id=$1 AND (owner_user_id=$2 OR is_default)', [id, user])).rows[0];
    if (!row) throw new LessonAccessError('내 자료만 기본 정보로 지정할 수 있습니다.');
    if (!isDefault && (row.category === 'idiom' || row.category === 'proverb')) throw new LessonAccessError('관리자가 등록한 idiom과 proverb는 기본 자료로 공개합니다.');
    if (row.revision !== revision || row.is_default !== expectedIsDefault) throw new ImportConflictError('자료가 변경되었습니다. 목록을 새로고침해 주세요.');
    if (isDefault && (await client.query('SELECT 1 FROM lessons WHERE is_default AND id<>$1 AND wordstudy_lesson_title_key(title)=wordstudy_lesson_title_key($2)', [id, row.title])).rowCount) throw new ImportConflictError('같은 이름의 기본 정보가 이미 있습니다.');
    await client.query('UPDATE lessons SET is_default=$2 WHERE id=$1', [id, isDefault]);
    await client.query('COMMIT');
    return { id, isDefault, revision };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}


// 분류만 바꿀 때 원문·날짜·학습 버전은 건드리지 않는다.
export async function changeLessonCategory(user: string, id: string, category: LessonCategory, expectedRevision: string, expectedCategory: LessonCategory) {
  const admin = await isLessonAdmin(user);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'))");
    const row = (await client.query('SELECT title,revision,category,is_default FROM lessons WHERE id=$1 AND ((owner_user_id=$2 AND NOT is_default) OR ($3 AND is_default))', [id,user,admin])).rows[0];
    if (!row) throw new LessonAccessError('수정할 수 없는 자료입니다.');
    if (row.revision !== expectedRevision || row.category !== expectedCategory) throw new ImportConflictError('자료 또는 분류가 변경되었습니다. 목록을 새로고침해 주세요.');
    const actualCategory = resolveSlashCategory(row.title, category);
    const isDefault = row.is_default || (admin && (actualCategory === 'idiom' || actualCategory === 'proverb'));
    if (isDefault && (await client.query('SELECT 1 FROM lessons WHERE is_default AND id<>$1 AND wordstudy_lesson_title_key(title)=wordstudy_lesson_title_key($2)', [id,row.title])).rowCount) throw new ImportConflictError('같은 이름의 기본 자료가 이미 있습니다.');
    await client.query('UPDATE lessons SET category=$2,is_default=$3 WHERE id=$1', [id,actualCategory,isDefault]);
    await client.query('COMMIT');
    return { id, revision: row.revision, category: actualCategory, status: row.category === actualCategory && row.is_default === isDefault ? 'unchanged' : 'updated' };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
