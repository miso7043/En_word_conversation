import { parseLesson, type Lesson } from './lesson.ts';

export function lessonEditData(lesson: Lesson) {
  return { title: lesson.title, description: lesson.description, conversations: lesson.conversations,
    ...(lesson.date ? { date: lesson.date } : {}) };
}

export function parseLessonEdit(id: string, text: string): Lesson {
  let value: unknown;
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch (error) { throw new Error(`JSON 문법 오류: ${error instanceof Error ? error.message : '쉼표와 따옴표를 확인하세요.'}`); }
  if (value && typeof value === 'object' && 'id' in value && value.id !== id) throw new Error('자료 ID는 변경할 수 없습니다.');
  try { return parseLesson(id, value, NaN); }
  catch (error) { throw new Error(`JSON 형식 오류: ${error instanceof Error ? error.message : '학습 자료 형식을 확인하세요.'}`); }
}
