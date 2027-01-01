import { LessonCategorySelect } from './LessonCategorySelect';
import { lessonCategoryOf, type LessonCategory } from '../../shared/lesson-category';
import { useEffect, useState } from 'react';
import type { Lesson } from '../../shared/lesson';
import { lessonEditData, parseLessonEdit } from '../../shared/lesson-edit';
import { api } from '../api';
import { LessonOpenButton } from './LessonOpenButton';

export function LessonJsonEditor({ lesson, canEdit, onSaved, onBack, onDirtyChange, userId }: {
  userId: string;
  lesson: Lesson; canEdit: boolean; onSaved: () => Promise<unknown>;
  onBack: () => void; onDirtyChange: (dirty: boolean) => void;
}) {
  const [category, setCategory] = useState<LessonCategory>(() => lessonCategoryOf(lesson));
  const [originalCategory, setOriginalCategory] = useState(category);
  const [original, setOriginal] = useState(() => JSON.stringify(lessonEditData(lesson), null, 2));
  const [text, setText] = useState(original);
  const [revision, setRevision] = useState(lesson.revision ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const dirty = text !== original || category !== originalCategory;
  useEffect(() => {
    onDirtyChange(dirty);
    const leaving = (event: BeforeUnloadEvent) => { if (dirty || saving) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', leaving);
    return () => { onDirtyChange(false); window.removeEventListener('beforeunload', leaving); };
  }, [dirty, saving, onDirtyChange]);
  async function save() {
    setError(''); setMessage('');
    try { parseLessonEdit(lesson.id, text); }
    catch (failure) { setError((failure as Error).message); return; }
    if (new TextEncoder().encode(text).length > 3 * 1024 * 1024) { setError('JSON은 3MB 이하로 입력하세요.'); return; }
    setSaving(true);
    try {
      const categoryOnly = text === original;
      const result = await api<{ revision: string; category?: LessonCategory }>(`my-lessons/${encodeURIComponent(lesson.id)}${categoryOnly ? '/category' : ''}`, 'PUT',
        categoryOnly ? { category, expectedCategory: originalCategory, expectedRevision: revision } : { text, category, expectedCategory: originalCategory, expectedRevision: revision }, userId);
      setRevision(result.revision); setOriginal(text); setCategory(result.category ?? category); setOriginalCategory(result.category ?? category); setMessage('저장했습니다.');
      try { await onSaved(); }
      catch { setMessage('저장은 완료했지만 목록을 갱신하지 못했습니다. 새로고침해 주세요.'); }
    } catch (failure) { setError(failure instanceof Error ? failure.message : '저장하지 못했습니다.'); }
    finally { setSaving(false); }
  }
  function back() {
    if (saving || (dirty && !window.confirm('저장하지 않은 JSON 수정 내용이 있습니다. 목록으로 돌아갈까요?'))) return;
    onBack();
  }
  return <form className="space-y-4" aria-labelledby="lesson-json-title" onSubmit={event => { event.preventDefault(); if (!saving && canEdit) void save(); }}>
    <h2 id="lesson-json-title" className="text-xl font-semibold">학습 자료 JSON 수정</h2>
    <p className="break-all">{lesson.title} · {lesson.id}</p>
    {lesson.isDefault && <p>기본 정보입니다. 저장한 수정 내용은 모든 사용자에게 적용됩니다.</p>}
    <LessonCategorySelect value={category} onChange={value => { setCategory(value); setError(''); setMessage(''); }} disabled={saving || !canEdit} />
    <p>JSON 전체를 붙여넣고 저장하세요. title은 필수이며 description과 conversations를 추가하거나 수정할 수 있습니다.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="control border border-edge" disabled={saving} onClick={back}>목록으로</button>
      <button type="submit" className="control border border-edge" disabled={!canEdit || saving}>{saving ? '저장 중…' : '저장'}</button>
      <LessonOpenButton className="control underline" id={lesson.id}>학습 화면 보기</LessonOpenButton>
    </div>
    {error && <p role="alert" className="whitespace-pre-wrap break-words">{error}</p>}
    {message && <p role="status">{message}</p>}
    <label className="block">학습 자료 JSON<textarea aria-label="학습 자료 JSON" className="mt-2 block w-full rounded-lg border border-edge bg-panel p-3 font-mono text-sm" rows={22} spellCheck={false} value={text} disabled={saving || !canEdit} onChange={event => { setText(event.target.value); setError(''); setMessage(''); }} /></label>
  </form>;
}
