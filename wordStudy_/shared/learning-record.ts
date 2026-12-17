export type StudyKind = 'dialogue' | 'news' | 'verb-pattern' | 'expression';
export type PlaybackMethod = 'continuous' | 'single' | 'mixed';
export type StudyTarget = { kind: StudyKind; id: string; version: string; sentenceCount: number };
export type StudyEvent = StudyTarget & { eventId: string; completedAt: string; method: PlaybackMethod };
export type StudySummary = { kind: StudyKind; id: string; studyCount: number; lastStudiedAt: string | null };
export type SentenceHeard = (target: StudyTarget, index: number, method: Exclude<PlaybackMethod, 'mixed'>) => void;
export function studyKey(kind: StudyKind, id: string) { return `${kind}:${id}`; }
