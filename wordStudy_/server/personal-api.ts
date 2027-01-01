import { lessonCategories, parseLessonCategory, type LessonCategory } from '../shared/lesson-category.ts';
import type { ApiRouter, ApiReply } from './http.ts';
import { route } from './paths.ts';
import { requireUser, requireAdmin, identity } from './auth.ts';
import { parseLessonEdit } from '../shared/lesson-edit.ts';
import type { ImportConfirmation } from '../shared/import.ts';
import { ImportConflictError } from './store.ts';
import { registrationQuota, RegistrationQuotaError } from './registration-quota.ts';
import { changeLessonCategory, setDefaultLesson, checkRegistrationAtApi, importPersonalLesson, deletePersonalLesson, LessonAccessError, parsePersonalInput } from './personal-lessons.ts';

function quotaReply(error: RegistrationQuotaError, reply: ApiReply) {
  return reply.code(429).header('retry-after', String(Math.max(1, Math.ceil((Date.parse(error.quota.resetAt) - Date.now()) / 1000))))
    .send({ message: error.message, limit: error.quota.limit, remaining: 0, resetAt: error.quota.resetAt });
}
export function registerPersonalLessons(app: ApiRouter) {
  app.get(route('/api/my-lessons/quota'), async (request, reply) => {
    const user = await identity(request);
    if (!user) return reply.code(401).send({ message: '로그인이 필요합니다.' });
    return registrationQuota(user.sub);
  });
  app.put<{ Params: { id: string }; Body: { isDefault: boolean; expectedRevision: string; expectedIsDefault: boolean } }>(route('/api/my-lessons/:id/default'), {
    schema: { body: { type: 'object', required: ['isDefault', 'expectedRevision', 'expectedIsDefault'], additionalProperties: false,
      properties: { isDefault: { type: 'boolean' }, expectedIsDefault: { type: 'boolean' }, expectedRevision: { type: 'string', pattern: '^(?:[a-f0-9]{64})?$' } } } },
  }, async (request, reply) => {
    const user = await requireAdmin(request, reply); if (!user) return;
    try { return await setDefaultLesson(user.sub, request.params.id, request.body.isDefault, request.body.expectedRevision, request.body.expectedIsDefault); }
    catch (error) {
      if (error instanceof LessonAccessError) return reply.code(403).send({ message: error.message });
      if (error instanceof ImportConflictError) return reply.code(409).send({ message: error.message });
      throw error;
    }
  });
  app.put<{ Params: { id: string }; Body: { category: LessonCategory; expectedCategory: LessonCategory; expectedRevision: string } }>(route('/api/my-lessons/:id/category'), {
    schema: { body: { type: 'object', required: ['category','expectedCategory','expectedRevision'], additionalProperties: false,
      properties: { category: { type: 'string', enum: [...lessonCategories] }, expectedCategory: { type: 'string', enum: [...lessonCategories] }, expectedRevision: { type: 'string', pattern: '^(?:[a-f0-9]{64})?$' } } } },
  }, async (request, reply) => {
    const user = await requireUser(request, reply); if (!user) return;
    try { return await changeLessonCategory(user.sub, request.params.id, request.body.category, request.body.expectedRevision, request.body.expectedCategory); }
    catch (error) {
      if (error instanceof LessonAccessError) return reply.code(403).send({ message: error.message });
      if (error instanceof ImportConflictError) return reply.code(409).send({ message: error.message });
      throw error;
    }
  });
  // 구형 URL에도 같은 소유권·관리자 검사를 적용한다.
  for (const prefix of ['/api/my-lessons', '/api/lessons']) {
    app.put<{ Params: { id: string }; Body: { text?: unknown; expectedRevision?: unknown; category?: unknown; expectedCategory?: unknown } }>(route(`${prefix}/:id`), { bodyLimit: 4 * 1024 * 1024 }, async (request, reply) => {
      const user = await requireUser(request, reply); if (!user) return;
      try {
        const { text, expectedRevision } = request.body ?? {};
        if (typeof text !== 'string' || Buffer.byteLength(text) > 3 * 1024 * 1024) return reply.code(400).send({ message: '3MB 이하의 JSON 텍스트를 입력하세요.' });
        if (typeof expectedRevision !== 'string' || !/^(?:[a-f0-9]{64})?$/.test(expectedRevision)) return reply.code(400).send({ message: '수정 원본 정보가 없습니다.' });
        const lesson = parseLessonEdit(request.params.id, text);
        if (request.body.category !== undefined) lesson.category = parseLessonCategory(request.body.category);
        return await importPersonalLesson(user.sub, lesson, 'update', { id: lesson.id, revision: expectedRevision, ...(request.body.expectedCategory === undefined ? {} : { category: parseLessonCategory(request.body.expectedCategory) }) }, true);
      } catch (error) {
        if (error instanceof LessonAccessError) return reply.code(403).send({ message: error.message });
        if (error instanceof RegistrationQuotaError) return quotaReply(error, reply);
      if (error instanceof ImportConflictError) return reply.code(409).send({ message: error.message });
        if (error instanceof Error && !(error as { code?: string }).code) return reply.code(400).send({ message: error.message });
        throw error;
      }
    });
    app.delete<{ Params: { id: string }; Body: { expectedRevision?: unknown } }>(route(`${prefix}/:id`), async (request, reply) => {
      const user = await requireUser(request, reply); if (!user) return;
      const revision = request.body?.expectedRevision;
      if (typeof revision !== 'string' || !/^(?:[a-f0-9]{64})?$/.test(revision)) return reply.code(400).send({ message: '삭제 원본 정보가 없습니다.' });
      try { await deletePersonalLesson(user.sub, request.params.id, revision); return { deleted: true }; }
      catch (error) {
        if (error instanceof LessonAccessError) return reply.code(403).send({ message: error.message });
        if (error instanceof RegistrationQuotaError) return quotaReply(error, reply);
      if (error instanceof ImportConflictError) return reply.code(409).send({ message: error.message });
        throw error;
      }
    });
  }
  for (const path of ['/api/my-lessons', '/api/import']) app.post<{ Body: { name: string; modified: number; data: unknown; policy?: 'skip' | 'update'; category?: LessonCategory; confirmation?: ImportConfirmation } }>(route(path), {
    bodyLimit: 4 * 1024 * 1024,
    schema: { body: { type: 'object', required: ['name', 'modified', 'data'], additionalProperties: false,
      properties: { name: { type: 'string', maxLength: 220 }, modified: { type: 'number' }, data: {}, category: { type: 'string', enum: [...lessonCategories] }, policy: { type: 'string', enum: ['skip', 'update'] },
        confirmation: { type: 'object', required: ['id', 'revision'], additionalProperties: false, properties: { id: { type: 'string', maxLength: 225 }, revision: { type: 'string', pattern: '^(?:[a-f0-9]{64})?$' }, category: { type: 'string', enum: [...lessonCategories] } } } } } },
  }, async (request, reply) => {
    const user = await requireUser(request, reply); if (!user) return;
    let lesson;
    try { lesson = parsePersonalInput(request.body.name, request.body.data, request.body.modified); lesson.category = parseLessonCategory(request.body.category); }
    catch (error) { return reply.code(400).send({ message: (error as Error).message }); }
    try {
      await checkRegistrationAtApi(user.sub, lesson);
      return await importPersonalLesson(user.sub, lesson, request.body.policy, request.body.confirmation);
    }
    catch (error) {
      if (error instanceof LessonAccessError) return reply.code(403).send({ message: error.message });
      if (error instanceof RegistrationQuotaError) return quotaReply(error, reply);
      if (error instanceof ImportConflictError) return reply.code(409).send({ message: error.message });
      throw error;
    }
  });
}
