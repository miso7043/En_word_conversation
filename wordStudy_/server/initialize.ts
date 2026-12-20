import { initializePersonalization } from './personalization.ts';
import { importLegacyMemory } from './import-memory.ts';
import { importLegacyLearning } from './learning-history.ts';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { parseLesson } from '../shared/lesson.ts';
import { db, pool, importLesson } from './store.ts';
export async function initialize() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL이 필요합니다.');
  await migrate(db, { migrationsFolder: 'drizzle' });
  await importLegacyLearning();
  await importLegacyMemory();
  const deleted = new Set((await pool.query('SELECT id FROM deleted_lessons')).rows.map(row => row.id));
  for (const entry of await readdir('seed', { withFileTypes: true })) {
    if (!entry.isFile() || !/\.json$/i.test(entry.name)) continue;
    if (deleted.has(entry.name)) continue;
    const path = join('seed', entry.name);
    const [raw, info] = await Promise.all([readFile(path, 'utf8'), stat(path)]);
    try {
      await importLesson(parseLesson(entry.name, JSON.parse(raw.replace(/^\uFEFF/, '')), info.mtimeMs), 'skip');
    } catch (error) {
      throw new Error(`${entry.name} 가져오기 실패`, { cause: error });
    }
  }
  const ownership = await initializePersonalization();
  if (ownership.pendingOwner) console.info('기존 자료는 Google 관리자 연결 전까지 비공개로 보존됩니다.');
}
export async function initializeAndClose() { try { await initialize(); } finally { await pool.end(); } }
