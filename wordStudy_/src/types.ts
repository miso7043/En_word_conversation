import type { ExpressionTopic } from '../shared/expression';
import type { VerbPattern } from '../shared/verb-pattern';
import type { Lesson } from '../shared/lesson';
import type { NewsArticle } from '../shared/news';
export type User = { sub: string; admin: boolean; csrf: string; legacySource?: string };
export type StudyPage = 'dashboard' | 'dialogues' | 'collocations' | 'idioms' | 'proverbs' | 'metaphors' | 'similes' | 'sentences' | 'news' | 'verb-patterns' | 'expressions';
export type PlaybackOrder = 'reverse' | 'forward';
export type SelectionModifiers = { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean };
export type ImportResult = Record<'added' | 'updated' | 'unchanged' | 'skipped' | 'failed', string[]>;

// 서버에서 전달하는 공개 스냅샷. 사용자 진도·인증 정보는 포함하지 않는다.
export type InitialStudyData = {
  page?: StudyPage; administration?: boolean; lessons?: Lesson[]; lessonId?: string;
  expressions?: ExpressionTopic[]; verbPatterns?: VerbPattern[]; articles?: NewsArticle[]; articleId?: string;
};
