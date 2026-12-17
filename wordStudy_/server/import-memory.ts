import { readFile } from 'node:fs/promises';
import { pool } from './store.ts';
export async function importLegacyMemory() {
    const client = await pool.connect();
    let owner: string | undefined;
    try {
        await client.query('BEGIN');
        await client.query("SELECT pg_advisory_xact_lock(hashtext('personal-memory-import-v1'))");
        if ((await client.query("SELECT 1 FROM learning_history_imports WHERE id='personal-memory-v1'")).rowCount) {
            await client.query('COMMIT');
            return;
        }
        const pending = Number((await client.query('SELECT count(*) FROM lessons WHERE memorized')).rows[0].count);
        if (!pending) {
            await client.query('COMMIT');
            return;
        }
        if (!owner) {
            owner = process.env.LEGACY_STUDY_USER_ID || (process.env.ADMIN_USERNAME ? `local:${process.env.ADMIN_USERNAME}` : '');
            if (!owner) {
                const config = JSON.parse(await readFile(process.env.ACCESS_CONFIG ?? 'config/access.json', 'utf8').catch(() => '{}'));
                if (Array.isArray(config.adminGoogleIds) && config.adminGoogleIds.length === 1 && typeof config.adminGoogleIds[0] === 'string')
                    owner = config.adminGoogleIds[0];
            }
        }
        if (!owner)
            throw new Error('기존 학습 이력의 관리자 귀속에 LEGACY_STUDY_USER_ID 또는 관리자 인증 설정이 필요합니다.');
        const result = await client.query(`INSERT INTO personal_memory(user_id,lesson_id,memorized,checked_at,next_review_at,stage)
 SELECT $1,id,true,now(),now()+interval '3 days',0 FROM lessons WHERE memorized ON CONFLICT DO NOTHING`, [owner]);
        await client.query("INSERT INTO learning_history_imports(id,user_id,imported_count) VALUES('personal-memory-v1',$1,$2)", [owner, result.rowCount]);
        await client.query('COMMIT');
    }
    catch (e) {
        await client.query('ROLLBACK');
        throw e;
    }
    finally {
        client.release();
    }
}
