export type User = { sub: string; admin: boolean; csrf: string };
export type StudyPage = 'dialogues' | 'sentences' | 'news';
export type PlaybackOrder = 'reverse' | 'forward';
export type SelectionModifiers = { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean };
export type ImportResult = Record<'added' | 'updated' | 'unchanged' | 'skipped' | 'failed', string[]>;
