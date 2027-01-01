import { sql } from 'drizzle-orm';
import { bigint, date, check, uniqueIndex, index, uuid, jsonb, boolean, foreignKey, integer, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';

// 이전 코드의 ID 조회를 위한 호환 뷰. 실제 원본과 외래키 대상은 materials다.
export const lessonIds = pgTable('lesson_ids', {
  id: text().primaryKey(), title: text().notNull(), ownerUserId: text('owner_user_id'),
  sourceName: text('source_name'), isDefault: boolean('is_default').notNull().default(false),
  category: text().$type<import('../shared/lesson-category.ts').LessonCategory>().notNull().default('word'),
}, table => [
  uniqueIndex('lesson_ids_owner_source').on(table.ownerUserId, table.sourceName).where(sql`${table.ownerUserId} IS NOT NULL AND ${table.sourceName} IS NOT NULL`),
  uniqueIndex('lesson_ids_default_title').on(sql`wordstudy_lesson_title_key(${table.title})`).where(sql`${table.isDefault}`),
]);
const materialColumns = () => ({
  id: text().primaryKey(),
  ownerUserId: text('owner_user_id'),
  isDefault: boolean('is_default').notNull().default(false),
  sourceName: text('source_name'),
  title: text().notNull(),
  date: timestamp({ withTimezone: true, mode: 'date' }),
  description: text().array().notNull(),
  revision: text().notNull().default(''),
  memorized: boolean().notNull().default(false),
  studyCount: integer('study_count').notNull().default(0),
});
export const materials = pgTable('materials', { ...materialColumns(), category: text().$type<import('../shared/lesson-category.ts').LessonCategory>().notNull().default('word'),
  previousStudyVersions: jsonb('previous_study_versions').$type<Record<string, {sentenceCount: number; title: string}>>().notNull().default(sql`'{}'::jsonb`),
});
// 기존 API를 유지하는 쓰기 가능한 통합 뷰. Drizzle의 INSERT/UPDATE 인터페이스를 사용한다.
// 실제 원본은 materials에만 있으며 아래 분류별 이름도 호환 뷰다.
export const lessons = pgTable('lessons', { ...materialColumns(), category: text().$type<import('../shared/lesson-category.ts').LessonCategory>().notNull().default('word') });
export const words = pgTable('words', {
  ...materialColumns(), id: text().primaryKey(),
});
export const collocation = pgTable('collocation', {
  ...materialColumns(), id: text().primaryKey(),
});

export const idiom = pgTable('idiom', {
  ...materialColumns(), id: text().primaryKey(),
});
export const proverb = pgTable('proverb', {
  ...materialColumns(), id: text().primaryKey(),
});

export const lessonRedirects = pgTable('lesson_redirects', {
  oldId: text('old_id').primaryKey(),
  lessonId: text('lesson_id').notNull().references(() => materials.id, { onDelete: 'cascade' }),
});

export const conversations = pgTable('conversations', {
  lessonId: text('lesson_id').notNull().references(() => materials.id, { onDelete: 'cascade' }),
  ordinal: integer().notNull(),
  title: text(),
  description: text().array().notNull(),
}, table => [primaryKey({ columns: [table.lessonId, table.ordinal] })]);

export const lines = pgTable('lines', {
  lessonId: text('lesson_id').notNull(),
  conversationOrdinal: integer('conversation_ordinal').notNull(),
  ordinal: integer().notNull(),
  speaker: text().notNull(),
  text: text().notNull(),
  meaning: text(),
  keyPhrase: text('key_phrase').array().notNull().default([]),
}, table => [
  primaryKey({ columns: [table.lessonId, table.conversationOrdinal, table.ordinal] }),
  foreignKey({
    columns: [table.lessonId, table.conversationOrdinal],
    foreignColumns: [conversations.lessonId, conversations.ordinal],
  }).onDelete('cascade'),
]);

export const progress = pgTable('progress', {
  userId: text('user_id').notNull(),
  lessonId: text('lesson_id').notNull().references(() => materials.id, { onDelete: 'cascade' }),
  position: integer().notNull(),
}, table => [primaryKey({ columns: [table.userId, table.lessonId] })]);

// 동사 패턴은 기존 학습 자료·진도와 독립적으로 관리한다.
export const verbPatterns = pgTable('verb_patterns', {
  id: text().primaryKey(), category: text().notNull(), subgroup: text().notNull(), ordinal: integer().notNull(),
  verb: text().notNull(), meaning: text().notNull(), enMeaning: text('en_meaning').notNull().default(''),
  description: text().notNull().default(''), enDescription: text('en_description').notNull().default(''),
  usages: jsonb().$type<import('../shared/verb-pattern.ts').VerbUsage[]>().notNull(),
  revision: text().notNull().default(sql`gen_random_uuid()::text`),
});
export const verbPatternImports = pgTable('verb_pattern_imports', {
  id: text().primaryKey(), importedAt: timestamp('imported_at', { withTimezone: true }).notNull().defaultNow(),
});

// 이력은 자료 삭제 후에도 통계를 위해 유지한다. 계정 ID는 인증 주체(sub)와 동일하다.
export const learningEvents = pgTable('learning_events', {
  userId: text('user_id').notNull(), eventId: uuid('event_id').notNull(), kind: text().notNull(),
  materialCategory: text('material_category').$type<import('../shared/lesson-category.ts').LessonCategory>().notNull(),
  materialId: text('material_id').notNull(), materialTitle: text('material_title').notNull(), materialVersion: text('material_version').notNull().default(''),
  sentenceCount: integer('sentence_count').notNull(), method: text().notNull(),
  completedAt: timestamp('completed_at', {withTimezone:true}), recordedAt: timestamp('recorded_at', {withTimezone:true}).notNull().defaultNow(),
  source: text().notNull(), timeBasis: text('time_basis').notNull(),
}, table => [primaryKey({columns:[table.userId,table.eventId]}), index('learning_events_user_time').on(table.userId,table.completedAt.desc()), index('learning_events_material').on(table.userId,table.kind,table.materialId,table.completedAt.desc())]);
export const learningHistoryImports = pgTable('learning_history_imports', {
  id:text().primaryKey(), userId:text('user_id').notNull(), importedCount:integer('imported_count').notNull(),
  importedAt:timestamp('imported_at',{withTimezone:true}).notNull().defaultNow(),
});

// 기존 공통 memorized 원본은 보존하고 로그인 사용자별 복습 상태를 관리한다.
export const personalMemory = pgTable('personal_memory', {
  userId: text('user_id').notNull(),
  lessonId: text('lesson_id').notNull().references(() => materials.id, { onDelete: 'cascade' }),
  memorized: boolean().notNull().default(false),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  checkedAt: timestamp('checked_at', { withTimezone: true }),
  nextReviewAt: timestamp('next_review_at', { withTimezone: true }),
  stage: integer().notNull().default(0),
}, table => [primaryKey({ columns: [table.userId, table.lessonId] })]);

// 영어표현은 파일 자료이므로 API에서 현존 ID를 검증한다.
export const expressionMemory = pgTable('expression_memory', {
 userId:text('user_id').notNull(), expressionId:text('expression_id').notNull(),
 memorized:boolean().notNull().default(false), stage:integer().notNull().default(0),
 checkedAt:timestamp('checked_at',{withTimezone:true}), nextReviewAt:timestamp('next_review_at',{withTimezone:true}),
 reviewedAt:timestamp('reviewed_at',{withTimezone:true}),
},table=>[primaryKey({columns:[table.userId,table.expressionId]})]);

// 삭제와 무관하게 한국 날짜별 등록 사용량과 차단 단계별 시도 횟수를 보존한다.
export const dialogueRegistrationUsage = pgTable('dialogue_registration_usage', {
  userId: text('user_id').notNull(),
  usageDate: date('usage_date').notNull(),
  registrations: integer().notNull().default(0),
  apiRejections: integer('api_rejections').notNull().default(0),
  storageRejections: integer('storage_rejections').notNull().default(0),
}, table => [
  primaryKey({ columns: [table.userId, table.usageDate] }),
  check('dialogue_registration_usage_registrations_check', sql`${table.registrations} BETWEEN 0 AND 30`),
  check('dialogue_registration_usage_api_rejections_check', sql`${table.apiRejections} >= 0`),
  check('dialogue_registration_usage_storage_rejections_check', sql`${table.storageRejections} >= 0`),
]);

// 세션 만료·삭제 후에도 성공한 로그인 시각은 사용자 이력으로 보존한다.
export const userLoginHistory = pgTable('user_login_history', {
  id: bigint({ mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
  userId: text('user_id').notNull(),
  loggedInAt: timestamp('logged_in_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [index('user_login_history_user_time').on(table.userId, table.loggedInAt.desc())]);
