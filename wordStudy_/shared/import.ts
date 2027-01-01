import type { LessonCategory } from './lesson-category.ts';
export type ImportConfirmation = { id: string; revision: string; category?: LessonCategory };
export type ImportResponse =
  | { id: string; status: 'added' | 'updated' | 'unchanged' | 'skipped'; category?: LessonCategory }
  | { id: string; status: 'confirmation_required'; existing: ImportConfirmation & { title: string } };
