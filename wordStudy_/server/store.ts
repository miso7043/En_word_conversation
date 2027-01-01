import { resolveSlashCategory } from '../shared/lesson-category.ts';

import { isLessonAdmin, canonicalLessonId } from './lesson-policy.ts';
import { nounForms } from '../shared/word-forms.ts';
import type { ImportConfirmation, ImportResponse } from '../shared/import.ts';
import { and, asc, eq, sql, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { createHash } from 'node:crypto';
import { remapPosition } from '../shared/lesson.ts';
import type { Lesson } from '../shared/lesson.ts';
import { conversations, lessons, lines, progress } from './schema.ts';

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
export const db = drizzle(pool);
export function contentHash(lesson: Lesson) {
  const { id, position, revision, date, sourceDate, studyCount, memorized, isDefault, canEdit, sourceName, legacyIds, category, ...content } = lesson;
  return createHash('sha256').update(JSON.stringify({ ...content, sourceDate: sourceDate ?? null })).digest('hex');
}
function visibleLessonCondition(userId: string) {
  return sql`((${lessons.ownerUserId}=${userId} AND NOT ${lessons.isDefault}) OR
    (${lessons.isDefault} AND NOT EXISTS (SELECT 1 FROM lessons owned WHERE owned.owner_user_id=${userId} AND NOT owned.is_default
      AND wordstudy_lesson_title_key(owned.title)=wordstudy_lesson_title_key(${lessons.title}))))`;
}
export class ImportConflictError extends Error {}
export async function importLesson(lesson: Lesson, policy: 'skip' | 'update', confirmation?: ImportConfirmation, editing = false): Promise<ImportResponse & { revision?: string }> {
  const { title, description } = lesson;
  const revision = contentHash(lesson);
  return db.transaction(async tx => {
    // 파일명이 다른 동일 자료의 동시 등록도 직렬화한다.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'))`);
    const [sameFile] = await tx.select().from(lessons).where(eq(lessons.id, lesson.id));
    if (editing && (!sameFile || confirmation?.revision !== sameFile.revision)) throw new ImportConflictError('자료가 변경되었거나 삭제되었습니다. 목록을 새로고침한 뒤 다시 수정해 주세요.');
    const duplicate = await tx.execute<{ id: string }>(sql`
      SELECT l.id FROM lessons l WHERE l.title = ${title}
      AND COALESCE((SELECT jsonb_agg(c.title ORDER BY c.ordinal)
        FROM conversations c WHERE c.lesson_id = l.id), '[]'::jsonb)
        = ${JSON.stringify(lesson.conversations.map(dialogue => dialogue.title ?? null))}::jsonb
      ORDER BY l.id LIMIT 1`);
    // 뉴스에서 만든 단어는 대화가 없으므로 대화 제목 비교로 찾을 수 없다.
    const forms = nounForms(title);
    const newsMatch = editing ? { rows: [] } : await tx.execute<{ id: string }>(sql`
      SELECT l.id FROM lessons l
      WHERE wordstudy_word_key(l.title) = ANY(ARRAY[${sql.join(forms.map(form => sql`${form}`), sql`, `)}]::text[])
        AND EXISTS (SELECT 1 FROM news_vocabulary v WHERE v.lesson_id=l.id)
      ORDER BY (wordstudy_word_key(l.title)=wordstudy_word_key(${title})) DESC,
        EXISTS(SELECT 1 FROM lines WHERE lesson_id=l.id) DESC,l.id LIMIT 1`);
    const targetId = sameFile?.id ?? duplicate.rows[0]?.id ?? newsMatch.rows[0]?.id;
    const [existing] = targetId ? await tx.select().from(lessons).where(eq(lessons.id, targetId)) : [];
    const id = existing?.id ?? lesson.id;
    if (existing && policy === 'skip') return { id, status: 'skipped' };
    const category = resolveSlashCategory(title, lesson.category ?? existing?.category ?? 'word');
    if (existing?.revision === revision && existing.category === category) return { id, status: 'unchanged', ...(editing ? { revision } : {}) };
    if (confirmation && (!existing || confirmation.id !== id || confirmation.revision !== existing.revision || (confirmation.category !== undefined && confirmation.category !== existing.category))) {
      throw new ImportConflictError('확인하는 동안 기존 자료가 변경되었습니다. 파일을 다시 등록해 최신 내용을 확인하세요.');
    }
    if (existing && !confirmation) return {
      id, status: 'confirmation_required', existing: { id, title: existing.title, revision: existing.revision, category: existing.category },
    };
    const oldLines = existing ? await tx.select().from(lines).where(eq(lines.lessonId, id))
      .orderBy(asc(lines.conversationOrdinal), asc(lines.ordinal)) : [];
    const oldProgress = existing ? await tx.select().from(progress).where(eq(progress.lessonId, id)) : [];
    await tx.execute(sql`DELETE FROM deleted_lessons WHERE id = ${id}`);
    const values = { id, title, description, category, date: lesson.date ? new Date(lesson.date) : editing ? existing?.date ?? null : null, revision };
    // 가져오기 잠금으로 등록·수정·삭제를 직렬화한다. 호환 뷰에서도 쓸 수 있게 UPSERT를 분리한다.
    if (existing) await tx.update(lessons).set(values).where(eq(lessons.id, id));
    else await tx.insert(lessons).values(values);
    if (existing) await tx.delete(conversations).where(eq(conversations.lessonId, id));
    for (const [ordinal, dialogue] of lesson.conversations.entries()) {
      await tx.insert(conversations).values({ lessonId: id, ordinal, title: dialogue.title, description: dialogue.description });
      if (dialogue.lines.length) await tx.insert(lines).values(dialogue.lines.map((line, index) => ({
        ...line, keyPhrase: line.keyPhrase ?? [], lessonId: id, conversationOrdinal: ordinal, ordinal: index,
      })));
    }
    // 같은 파일이 먼저 등록된 경우에도 뉴스의 복수형 연결을 새 표제어로 맞춘다.
    await tx.execute(sql`UPDATE news_vocabulary SET lesson_id=${id}, word=${title}
      WHERE wordstudy_word_key(word) = ANY(ARRAY[${sql.join(forms.map(form => sql`${form}`), sql`, `)}]::text[])`);
    const newLines = lesson.conversations.flatMap(group => group.lines);
    for (const item of oldProgress) await tx.update(progress).set({
      position: remapPosition(oldLines, newLines, item.position),
    }).where(and(eq(progress.userId, item.userId), eq(progress.lessonId, id)));
    return { id, status: existing ? 'updated' : 'added', ...(editing ? { revision } : {}) };
  });
}

export async function listLessons(userId = ''): Promise<Lesson[]> {
  const admin = await isLessonAdmin(userId);
  return db.transaction(async tx => {
    const rows = await tx.select().from(lessons).leftJoin(progress, and(
      eq(progress.lessonId, lessons.id), eq(progress.userId, userId),
    )).where(userId ? visibleLessonCondition(userId) : eq(lessons.isDefault, true)).orderBy(sql`${lessons.date} DESC NULLS LAST`, asc(lessons.id));
    const ids = rows.map(row => row.lessons.id);
    if (!ids.length) return [];
    const dialogueRows = await tx.select().from(conversations).where(inArray(conversations.lessonId, ids)).orderBy(asc(conversations.ordinal));
    const lineRows = await tx.select().from(lines).where(inArray(lines.lessonId, ids)).orderBy(asc(lines.ordinal));
    const counts = userId ? await tx.execute<{ material_id: string; count: number }>(sql`SELECT material_id,count(*)::integer AS count FROM learning_events WHERE user_id=${userId} AND kind='dialogue' GROUP BY material_id`) : { rows: [] };
    const personalCounts = new Map(counts.rows.map(row => [row.material_id,row.count]));
    const aliases = (await tx.execute<{ old_id: string; lesson_id: string }>(sql`SELECT old_id,lesson_id FROM lesson_redirects UNION ALL
      SELECT shared.id AS old_id,personal.id AS lesson_id FROM lessons personal JOIN lessons shared
        ON shared.is_default AND wordstudy_lesson_title_key(shared.title)=wordstudy_lesson_title_key(personal.title)
      WHERE personal.owner_user_id=${userId} AND NOT personal.is_default`)).rows;
    const byId = new Map<string, Lesson>();
    for (const row of rows) {
      byId.set(row.lessons.id, {
        category: row.lessons.category,
        id: row.lessons.id, title: row.lessons.title, description: row.lessons.description, revision: row.lessons.revision,
        isDefault: row.lessons.isDefault, canEdit: !!userId && (row.lessons.isDefault ? admin : row.lessons.ownerUserId === userId), legacyIds: aliases.filter(a => a.lesson_id === row.lessons.id).map(a => a.old_id), sourceName: row.lessons.sourceName, ...(userId ? { studyCount: personalCounts.get(row.lessons.id) ?? 0 } : {}), date: row.lessons.date?.toISOString() ?? null, position: row.progress?.position ?? 0, conversations: [],
      });
    }
    for (const row of dialogueRows) {
      byId.get(row.lessonId)?.conversations.push({
        title: row.title ?? undefined, description: row.description, lines: [],
      });
    }
    for (const row of lineRows) {
      byId.get(row.lessonId)?.conversations[row.conversationOrdinal]?.lines.push({
        speaker: row.speaker, text: row.text, meaning: row.meaning ?? undefined, keyPhrase: row.keyPhrase,
      });
    }
    return [...byId.values()];
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

export async function saveProgress(id: string, position: number, userId: string) {
  id = await canonicalLessonId(pool, id);
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'))`);
    const [lesson] = await tx.select({ id: lessons.id }).from(lessons).where(and(eq(lessons.id, id), visibleLessonCondition(userId)));
    if (!lesson) return false;
    const count = await tx.$count(lines, eq(lines.lessonId, id));
    if (position >= count && position !== 0) return false;
    await tx.insert(progress).values({ userId, lessonId: id, position }).onConflictDoUpdate({
      target: [progress.userId, progress.lessonId], set: { position },
    });
    return true;
  });
}

export async function claimLegacyProgress(userId: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const claim = await client.query('INSERT INTO legacy_progress_claims VALUES ($1) ON CONFLICT DO NOTHING RETURNING user_id', [userId]);
    if (claim.rowCount) await client.query(`INSERT INTO progress (user_id, lesson_id, position)
      SELECT $1, lesson_id, position FROM progress WHERE user_id = 'local' ON CONFLICT DO NOTHING`, [userId]);
    await client.query('COMMIT');
    return !!claim.rowCount;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function saveMemorized(id: string, memorized: boolean) {
  const rows = await db.update(lessons).set({ memorized }).where(eq(lessons.id, id)).returning({ id: lessons.id });
  return rows.length > 0;
}

export class LessonDeleteConflictError extends Error {}
export async function deleteLesson(id: string, expectedRevision: string): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'))");
    const { rows } = await client.query('SELECT revision FROM lessons WHERE id=$1', [id]);
    if (!rows.length) { await client.query('ROLLBACK'); return false; }
    if (rows[0].revision !== expectedRevision) throw new LessonDeleteConflictError('자료가 변경되었습니다. 목록을 새로고침한 뒤 다시 삭제해 주세요.');
    await client.query('INSERT INTO deleted_lessons(id) VALUES($1) ON CONFLICT DO NOTHING', [id]);
    await client.query('DELETE FROM lessons WHERE id=$1', [id]);
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '55P03') throw new LessonDeleteConflictError('자료를 수정 중입니다. 잠시 후 다시 삭제해 주세요.');
    throw error;
  } finally { client.release(); }
}
