import { consolidateManagedDefaults, managedDefaultsMigration } from './managed-defaults.ts';
import { readFile, readdir } from 'node:fs/promises';
import { pool, contentHash } from './store.ts';
import { parseLesson } from '../shared/lesson.ts';

export async function initializePersonalization({ migrateExisting = false } = {}) {
  const config = JSON.parse(await readFile(process.env.ACCESS_CONFIG ?? 'config/access.json', 'utf8').catch(() => '{}'));
  const admins: string[] = Array.isArray(config.adminGoogleIds) ? config.adminGoogleIds.filter((id: unknown) => typeof id === 'string' && !!id && !id.startsWith('local:')) : [];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('wordstudy-import'))");
    const previous = (await client.query("SELECT * FROM personalization_migrations WHERE id='google-personal-lessons-v1' FOR UPDATE")).rows[0];
    if (migrateExisting && previous && process.env.LESSON_OWNER_GOOGLE_ID && previous.owner_user_id !== process.env.LESSON_OWNER_GOOGLE_ID) throw new Error('이미 연결한 Google 관리자와 요청 대상이 다릅니다. 자동 재귀속하지 않습니다.');
    const unassigned = Number((await client.query('SELECT count(*) FROM lessons WHERE NOT is_default AND owner_user_id IS NULL')).rows[0].count);
    const localOwners = (await client.query(`SELECT DISTINCT user_id FROM (
      SELECT user_id FROM learning_events UNION SELECT user_id FROM progress UNION SELECT user_id FROM personal_memory UNION SELECT user_id FROM expression_memory
      ) u WHERE user_id LIKE 'local:%'`)).rows.map(row => row.user_id as string);
    const candidate = process.env.LESSON_OWNER_GOOGLE_ID || (admins.includes(process.env.LEGACY_STUDY_USER_ID ?? '') ? process.env.LEGACY_STUDY_USER_ID : '') || (admins.length === 1 ? admins[0] : '');
    const owner = previous?.owner_user_id || (migrateExisting ? candidate : '');
    if (migrateExisting && (unassigned || (!previous && localOwners.length)) && (!owner || !admins.includes(owner))) throw new Error('기존 자료 이전 대상인 Google 관리자를 먼저 지정하세요. 관리자 1명 또는 LESSON_OWNER_GOOGLE_ID 설정이 필요합니다.');
    if (migrateExisting && !previous && owner) {
      const signedIn = await client.query('SELECT 1 FROM auth_sessions WHERE user_id=$1 AND expires_at>now() LIMIT 1', [owner]);
      if (!signedIn.rowCount) throw new Error('이전 대상 Google 계정으로 먼저 로그인한 뒤 관리자 연결을 확인하세요.');
      const source = process.env.LEGACY_STUDY_USER_ID?.startsWith('local:') ? process.env.LEGACY_STUDY_USER_ID : (localOwners.length === 1 ? localOwners[0] : '');
      if (localOwners.length > 1) throw new Error('이전할 로컬 관리자 계정이 여러 개입니다. 계정별 이전을 먼저 확인하세요.');
      if (source && localOwners.length && !localOwners.includes(source)) throw new Error('기존 학습 기록 계정과 이전 원본 설정이 다릅니다.');
      if (source) {
        const conflict = await client.query(`SELECT 1 FROM learning_events s JOIN learning_events t ON t.user_id=$2 AND t.event_id=s.event_id
          WHERE s.user_id=$1 AND (to_jsonb(s)-'user_id')<>(to_jsonb(t)-'user_id') LIMIT 1`, [source, owner]);
        if (conflict.rowCount) throw new Error('이전 대상에 다른 내용의 동일 학습 이벤트가 있습니다. 자동 이전을 중단합니다.');
        await client.query(`INSERT INTO learning_events(user_id,event_id,kind,material_id,material_title,material_version,sentence_count,method,completed_at,recorded_at,source,time_basis,material_category)
          SELECT $2,event_id,kind,material_id,material_title,material_version,sentence_count,method,completed_at,recorded_at,source,time_basis,material_category FROM learning_events WHERE user_id=$1 ON CONFLICT DO NOTHING`, [source, owner]);
        await client.query('INSERT INTO progress(user_id,lesson_id,position) SELECT $2,lesson_id,position FROM progress WHERE user_id=$1 ON CONFLICT DO NOTHING', [source, owner]);
        for (const [table, column] of [['personal_memory', 'lesson_id'], ['expression_memory', 'expression_id']]) await client.query(`INSERT INTO ${table}(user_id,${column},memorized,reviewed_at,checked_at,next_review_at,stage)
          SELECT $2,${column},memorized,reviewed_at,checked_at,next_review_at,stage FROM ${table} WHERE user_id=$1 ON CONFLICT DO NOTHING`, [source, owner]);
      }
      await client.query("INSERT INTO personalization_migrations(id,owner_user_id,source_user_id) VALUES('google-personal-lessons-v1',$1,$2)", [owner, source || null]);
    }
    if (unassigned && owner) await client.query(`UPDATE lessons l SET owner_user_id=$1,source_name=CASE
      WHEN EXISTS(SELECT 1 FROM lessons owned WHERE owned.owner_user_id=$1 AND owned.id<>l.id AND owned.source_name=COALESCE(l.source_name,l.id)) THEN NULL
      ELSE COALESCE(l.source_name,l.id) END WHERE NOT l.is_default AND l.owner_user_id IS NULL`, [owner]);
    // 관리자 원본 통합 후에는 파일 기본 사본을 다시 만들지 않는다.
    const managed = (await client.query('SELECT 1 FROM personalization_migrations WHERE id=$1', [managedDefaultsMigration])).rowCount;
    if (!managed) for (const file of (await readdir('default-lessons')).filter(file => file.endsWith('.json')).sort()) {
      const lesson = parseLesson(`default-${file}`, JSON.parse(await readFile(`default-lessons/${file}`, 'utf8')), NaN);
      const added = await client.query('INSERT INTO lessons(id,title,description,date,revision,is_default,source_name) SELECT $1,$2,$3,$4,$5,true,$6 WHERE NOT EXISTS (SELECT 1 FROM lessons WHERE id=$1 OR (is_default AND wordstudy_lesson_title_key(title)=wordstudy_lesson_title_key($2))) RETURNING id', [lesson.id, lesson.title, lesson.description, lesson.date, contentHash(lesson), file]);
      if (!added.rowCount) continue;
      for (const [ordinal, dialogue] of lesson.conversations.entries()) {
        await client.query('INSERT INTO conversations(lesson_id,ordinal,title,description) VALUES($1,$2,$3,$4)', [lesson.id, ordinal, dialogue.title, dialogue.description]);
        for (const [index, line] of dialogue.lines.entries()) await client.query('INSERT INTO lines(lesson_id,conversation_ordinal,ordinal,speaker,text,meaning,key_phrase) VALUES($1,$2,$3,$4,$5,$6,$7)', [lesson.id, ordinal, index, line.speaker, line.text, line.meaning, line.keyPhrase ?? []]);
      }
    }
    await consolidateManagedDefaults(client, owner, admins);
    await client.query('COMMIT');
    return { pendingOwner: unassigned > 0 && !owner };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
