import { randomUUID } from 'node:crypto';
import { pool } from './store.ts';
import { parseVerbPattern, type VerbPattern } from '../shared/verb-pattern.ts';
import { requireAdmin } from './auth.ts';
import { route } from './paths.ts';
import type { ApiRouter } from './http.ts';
const columns = 'id, category, subgroup, ordinal, verb, meaning, en_meaning AS "enMeaning", description, en_description AS "enDescription", usages, revision';
export async function listVerbPatterns(): Promise<VerbPattern[]> {
  return (await pool.query(`SELECT ${columns} FROM verb_patterns ORDER BY ordinal,id`)).rows;
}
export function registerVerbPatterns(app: ApiRouter) {
  app.get(route('/api/verb-patterns'), async () => listVerbPatterns());
  app.post<{ Body: { item?: unknown } }>(route('/api/verb-patterns'), async (request, reply) => {
    if (!await requireAdmin(request, reply)) return;
    let item;
    try { item = parseVerbPattern(request.body?.item); }
    catch (error) { return reply.code(400).send({ message: (error as Error).message }); }
    const result = await pool.query(`INSERT INTO verb_patterns (id,category,subgroup,ordinal,verb,meaning,en_meaning,description,en_description,usages)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${columns}`,
    [randomUUID(),item.category,item.subgroup,item.ordinal,item.verb,item.meaning,item.enMeaning,item.description,item.enDescription,JSON.stringify(item.usages)]);
    return reply.code(201).send(result.rows[0]);
  });
  for (const method of ['put', 'delete'] as const) app[method]<{ Params: { id: string }; Body: { item?: unknown; expectedRevision?: unknown } }>(route('/api/verb-patterns/:id'), async (request, reply) => {
    if (!await requireAdmin(request, reply)) return;
    const revision = request.body?.expectedRevision;
    if (typeof revision !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(revision)) return reply.code(400).send({ message: '원본 수정 정보가 없습니다. 목록을 새로고침해 주세요.' });
    if (method === 'delete') {
      const result = await pool.query('DELETE FROM verb_patterns WHERE id=$1 AND revision=$2 RETURNING id', [request.params.id,revision]);
      return result.rowCount ? { deleted: true } : reply.code(409).send({ message: '자료가 변경되었거나 삭제되었습니다. 목록을 새로고침해 주세요.' });
    }
    let item;
    try { item = parseVerbPattern(request.body?.item); }
    catch (error) { return reply.code(400).send({ message: (error as Error).message }); }
    const result = await pool.query(`UPDATE verb_patterns SET category=$3,subgroup=$4,ordinal=$5,verb=$6,meaning=$7,en_meaning=$8,description=$9,en_description=$10,usages=$11,revision=gen_random_uuid()::text
      WHERE id=$1 AND revision=$2 RETURNING ${columns}`,
    [request.params.id,revision,item.category,item.subgroup,item.ordinal,item.verb,item.meaning,item.enMeaning,item.description,item.enDescription,JSON.stringify(item.usages)]);
    return result.rowCount ? result.rows[0] : reply.code(409).send({ message: '자료가 변경되었거나 삭제되었습니다. 입력은 유지됩니다. 목록을 새로고침한 뒤 다시 열어 주세요.' });
  });
}
