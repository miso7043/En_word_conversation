import { memoryRecords, changeMemory, dashboardEvents } from './dashboard.ts';
import { recordLearning, studySummaries, StudyConflictError, StudyMaterialChangedError } from './learning-history.ts';
import type { StudyEvent } from '../shared/learning-record.ts';
import { listExpressions } from './expressions.ts';
import { registerVerbPatterns } from './verb-patterns.ts';
import { parseLessonEdit } from '../shared/lesson-edit.ts';
import { ApiRouter } from './http.ts';
import { parseNews } from '../shared/news.ts';
import { importNews, listNews, updateNews, deleteNews, NewsEditConflictError, NewsEditValidationError } from './news.ts';
import type { ImportConfirmation } from '../shared/import.ts';
import { route } from './paths.ts';
import { parseLesson } from '../shared/lesson.ts';
import { identity, registerAuth, requireUser, requireAdmin } from './auth.ts';
import { listLessons, pool, saveProgress, importLesson, ImportConflictError, deleteLesson, LessonDeleteConflictError } from './store.ts';

export const apiRouter = new ApiRouter();
const app = apiRouter;
registerAuth(app);
registerVerbPatterns(app);
app.get(route('/api/expressions'), async () => listExpressions());
app.get(route('/api/news/articles'), async (_request, reply) => reply.header('cache-control', 'no-store').send(await listNews()));

app.get(route('/api/health'), async () => {
  await pool.query('SELECT 1');
  return { ok: true };
});
app.get(route('/api/lessons'), async (request, reply) => {
  const user = await identity(request);
  const items = await listLessons(user?.sub);
  const memories = user ? new Map((await memoryRecords(user.sub)).filter(m=>m.kind==='dialogue').map(m => [m.id,m.memorized])) : new Map<string,boolean>();
  return reply.header('cache-control', 'no-store').send(items.map(({ memorized: _legacy, studyCount, ...lesson }) => ({...lesson,...(user ? {studyCount,memorized:memories.get(lesson.id) ?? false}: {})})));
});

app.put<{ Body: { id: string; position: number } }>(route('/api/progress'), {
  schema: { body: {
    type: 'object', required: ['id', 'position'], additionalProperties: false,
    properties: { id: { type: 'string', maxLength: 225 }, position: { type: 'integer', minimum: 0 } },
  } },
}, async (request, reply) => {
  const user = await requireUser(request, reply);
  if (!user) return;
  const { id, position } = request.body;
  if (!await saveProgress(id, position, user.sub)) return reply.code(404).send({ message: '대사 위치를 찾을 수 없습니다.' });
  return { ok: true };
});

// 로그인한 사용자 본인의 완료 이력만 기록·조회한다. 사용자 ID는 요청 본문에서 받지 않는다.
app.get(route('/api/study-records'), async (request, reply) => {
  const user = await identity(request);
  if (!user) return reply.code(401).send({ message: '로그인이 필요합니다.' });
  return studySummaries(user.sub);
});
app.post<{ Body: StudyEvent }>(route('/api/study-completions'), {
  schema: { body: {
    type: 'object', required: ['id','eventId','kind','version','sentenceCount','completedAt','method'], additionalProperties: false,
    properties: { id: {type:'string',minLength:1,maxLength:1000},eventId:{type:'string',format:'uuid'},kind:{type:'string',enum:['dialogue','news','verb-pattern','expression']},
      version:{type:'string',maxLength:800000},sentenceCount:{type:'integer',minimum:1,maximum:100000},completedAt:{type:'string',format:'date-time'},method:{type:'string',enum:['continuous','single','mixed']} },
  } },
}, async (request, reply) => {
  const user = await requireUser(request,reply);
  if (!user) return;
  const completedAt = Date.parse(request.body.completedAt);
  if (!Number.isFinite(completedAt) || completedAt > Date.now()+300000 || completedAt < Date.UTC(2000,0,1)) return reply.code(400).send({message:'학습 완료 시각이 올바르지 않습니다. 기기의 날짜·시간을 확인해 주세요.'});
  try {
    const saved = await recordLearning(user.sub,request.body);
    return saved ?? reply.code(404).send({message:'학습 자료를 찾을 수 없습니다.'});
  } catch(error) {
    if (error instanceof StudyConflictError || error instanceof StudyMaterialChangedError) return reply.code(409).send({message:error.message});
    throw error;
  }
});

app.get(route('/api/memory'),async(request,reply)=>{const user=await identity(request);if(!user)return reply.code(401).send({message:'로그인이 필요합니다.'});return reply.header('cache-control','no-store').send(await memoryRecords(user.sub));});
app.get(route('/api/study-dashboard'),async(request,reply)=>{const user=await identity(request);if(!user)return reply.code(401).send({message:'로그인이 필요합니다.'});return reply.header('cache-control','no-store').send(await dashboardEvents(user.sub));});
app.put<{Body:{id:string;action:'on'|'off'|'remember';kind?:'dialogue'|'expression'}}>(route('/api/memory'),{schema:{body:{type:'object',required:['id','action'],additionalProperties:false,properties:{kind:{type:'string',enum:['dialogue','expression']},id:{type:'string',minLength:1,maxLength:225},action:{type:'string',enum:['on','off','remember']}}}}},async(request,reply)=>{
 const user=await requireUser(request,reply);if(!user)return;
 const value=await changeMemory(user.sub,request.body.id,request.body.action,request.body.kind);
 return value??reply.code(404).send({message:'자료 또는 기억 상태를 찾을 수 없습니다.'});
});

app.get(route('/api/config'), async request => ({ canImport: process.env.ENABLE_IMPORT === '1' && !!(await identity(request))?.admin }));
if (process.env.ENABLE_IMPORT === '1') {
  app.put<{ Params: { id: string }; Body: { text?: unknown; expectedRevision?: unknown } }>(route('/api/lessons/:id'), { bodyLimit: 4 * 1024 * 1024 }, async (request, reply) => {
    if (!await requireAdmin(request, reply)) return;
    const { text, expectedRevision } = request.body ?? {};
    let lesson;
    try {
      if (typeof text !== 'string' || new TextEncoder().encode(text).length > 3 * 1024 * 1024) throw new Error('3MB 이하의 JSON 텍스트를 입력하세요.');
      if (typeof expectedRevision !== 'string' || !/^(?:[a-f0-9]{64})?$/.test(expectedRevision)) throw new Error('수정 원본 정보가 없습니다. 목록을 새로고침해 주세요.');
      lesson = parseLessonEdit(request.params.id, text);
    } catch (error) { return reply.code(400).send({ message: (error as Error).message }); }
    try {
      const saved = await importLesson(lesson, 'update', { id: request.params.id, revision: expectedRevision as string }, true);
      return { revision: saved.revision };
    } catch (error) {
      if (error instanceof ImportConflictError) return reply.code(409).send({ message: error.message });
      throw error;
    }
  });
  app.delete<{ Params: { id: string }; Body: { expectedRevision?: unknown } }>(route('/api/lessons/:id'), async (request, reply) => {
    if (!await requireAdmin(request, reply)) return;
    const revision = request.body?.expectedRevision;
    if (typeof revision !== 'string' || !/^(?:[a-f0-9]{64})?$/.test(revision)) return reply.code(400).send({ message: '삭제 원본 정보가 없습니다. 목록을 새로고침해 주세요.' });
    try {
      if (!await deleteLesson(request.params.id, revision)) return reply.code(404).send({ message: '자료를 찾을 수 없습니다.' });
      return { deleted: true };
    } catch (error) {
      if (error instanceof LessonDeleteConflictError) return reply.code(409).send({ message: error.message });
      throw error;
    }
  });
  app.delete<{ Params: { id: string }; Body: { expectedRevision?: unknown } }>(route('/api/news/articles/:id'), async (request, reply) => {
    if (!await requireAdmin(request, reply)) return;
    const revision = request.body?.expectedRevision;
    if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)) {
      return reply.code(400).send({ message: '삭제 원본 정보가 없습니다. 목록을 새로고침해 주세요.' });
    }
    try {
      if (!await deleteNews(request.params.id, revision)) return reply.code(404).send({ message: '기사를 찾을 수 없습니다.' });
      return { deleted: true };
    } catch (error) {
      if (error instanceof NewsEditConflictError) return reply.code(409).send({ message: error.message });
      throw error;
    }
  });
  app.put<{ Params: { id: string }; Body: { expectedRevision?: unknown; article?: unknown } }>(route('/api/news/articles/:id'), { bodyLimit: 4 * 1024 * 1024 }, async (request, reply) => {
    if (!await requireAdmin(request, reply)) return;
    let article: ReturnType<typeof parseNews>[number];
    try {
      article = parseNews([request.body?.article])[0];
      if (article.id !== request.params.id) throw new Error('기사 ID는 변경할 수 없습니다.');
      if (typeof request.body.expectedRevision !== 'string' || !/^[a-f0-9]{64}$/.test(request.body.expectedRevision)) throw new Error('수정 원본 정보가 없습니다. 목록에서 기사를 다시 열어 주세요.');
    } catch (error) { return reply.code(400).send({ message: (error as Error).message }); }
    try {
      const saved = await updateNews(request.params.id, request.body.expectedRevision as string, article);
      if (!saved) return reply.code(404).send({ message: '기사를 찾을 수 없습니다.' });
      return saved;
    } catch (error) {
      if (error instanceof NewsEditValidationError) return reply.code(400).send({ message: error.message });
      if (error instanceof NewsEditConflictError) return reply.code(409).send({ message: error.message });
      throw error;
    }
  });

  app.post<{ Body: unknown }>(route('/api/news/import'), { bodyLimit: 4 * 1024 * 1024 }, async (request, reply) => {
    if (!await requireAdmin(request, reply)) return;
    let articles: ReturnType<typeof parseNews>;
    try { articles = parseNews(request.body); }
    catch (error) { return reply.code(400).send({ message: (error as Error).message }); }
    return importNews(articles);
  });
  app.post<{ Body: { name: string; modified: number; data: unknown; policy?: 'skip' | 'update'; confirmation?: ImportConfirmation } }>(route('/api/import'), {
    bodyLimit: 4 * 1024 * 1024,
    schema: { body: {
      type: 'object', required: ['name', 'modified', 'data'], additionalProperties: false,
      properties: { name: { type: 'string' }, modified: { type: 'number' }, data: {}, policy: { type: 'string', enum: ['skip', 'update'] },
        confirmation: { type: 'object', required: ['id', 'revision'], additionalProperties: false, properties: { id: { type: 'string', maxLength: 225 }, revision: { type: 'string', pattern: '^(?:[a-f0-9]{64})?$' } } } },
    } },
  }, async (request, reply) => {
    if (!await requireAdmin(request, reply)) return;
    const { name, modified, data, policy, confirmation } = request.body;
    let lesson;
    try {
      lesson = parseLesson(name, data, modified);
    } catch (error) {
      return reply.code(400).send({ message: (error as Error).message });
    }
    try {
      return await importLesson(lesson, policy ?? 'update', confirmation);
    } catch (error) {
      if (error instanceof ImportConflictError) return reply.code(409).send({ message: error.message });
      throw error;
    }
  });
}
