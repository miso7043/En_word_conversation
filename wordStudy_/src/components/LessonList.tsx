import { Fragment } from 'react';
import type { Lesson } from '../../shared/lesson';
import { LessonListItem, type LessonListItemProps } from './LessonListItem';

export type LessonListProps = {
  lessons: Lesson[]; checkedIds: Set<string>; selectedId?: string; selectionCount: number;
  allChecked: boolean; canManage: boolean; memorizedPending: Set<string>;
  onCheck: LessonListItemProps['onCheck']; onSelect: LessonListItemProps['onSelect'];
  onMemorized: LessonListItemProps['onMemorized']; onCheckAll: (checked: boolean) => void;
  status: string; progressError: string;
};
export function LessonList({ lessons, checkedIds, selectedId, selectionCount, allChecked, canManage,
  memorizedPending, onCheck, onSelect, onMemorized, onCheckAll, status, progressError }: LessonListProps) {
  return <>
    {!!lessons.length && (
      <>
        <div className="mb-2 flex items-center justify-between gap-2 text-sm">
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" className="h-4 w-4 shrink-0 accent-sky-400"
              checked={allChecked}
              ref={input => { if (input) input.indeterminate = selectionCount > 0 && !allChecked; }}
              onChange={event => {
                onCheckAll(event.target.checked);
              }} />
            전체 선택
          </label>
          <span>선택 {selectionCount}개</span>
        </div>
        <p className="mb-2 text-xs text-slate-400">체크: 재생할 자료 선택 · Ctrl+클릭: 개별 선택 · Shift+클릭: 범위 선택</p>
        <nav aria-label="대화 목록" className="lesson-list min-h-0 flex-1 space-y-2 overflow-y-auto p-1">
          {lessons.map((lesson, index) => (
            <Fragment key={lesson.id}>
              {canManage && lesson.memorized && (index === 0 || !lessons[index - 1].memorized) && (
                <div role="separator" aria-label="Memorized" className="flex items-center gap-3 py-3 text-xs text-slate-400">
                  <span className="h-px flex-1 bg-edge" /><span>Memorized</span><span className="h-px flex-1 bg-edge" />
                </div>
              )}
              <LessonListItem lesson={lesson} checked={checkedIds.has(lesson.id)} selected={selectedId === lesson.id}
                canManage={canManage} memorizedPending={memorizedPending.has(lesson.id)}
                onCheck={onCheck} onSelect={onSelect} onMemorized={onMemorized} />
            </Fragment>
          ))}
        </nav>
      </>
    )}
    <div className="mt-2 space-y-2 text-sm">
      {status && <p role="status" className="break-words text-slate-300">{status}</p>}
      {progressError && <p role="status" className="text-amber-300">{progressError}</p>}
    </div>
  </>;
}
