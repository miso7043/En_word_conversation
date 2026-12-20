import { MemoryIcon } from './MemoryIcon';
import type { Lesson } from '../../shared/lesson';
import type { SelectionModifiers } from '../types';

const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul',
});

export type LessonListItemProps = {
  lesson: Lesson; checked: boolean; selected: boolean; canManage: boolean; memorizedPending: boolean;
  onCheck: (id: string, event: SelectionModifiers) => void; onSelect: (id: string) => void;
  onMemorized: (id: string, memorized: boolean) => Promise<void>;
};
export function LessonListItem({ lesson, checked, selected, canManage, memorizedPending, onCheck, onSelect, onMemorized }: LessonListItemProps) {
  return (
    <div className={`flex items-center gap-2 rounded-xl border px-2 ${checked ? 'border-accent bg-sky-950' : 'border-edge'}`}>
      <input type="checkbox" className="h-4 w-4 shrink-0 accent-sky-400"
        aria-label={`${lesson.title} 연속 재생 선택`} checked={checked}
        onChange={() => { }} onClick={event => onCheck(lesson.id, event)} />
      <button aria-current={selected}
        className="min-w-0 flex-1 select-none rounded-xl border border-transparent px-2 py-2 text-left hover:border-accent aria-[current=true]:border-accent"
        onClick={event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey) onCheck(lesson.id, event);
          else onSelect(lesson.id);
        }}>
        {lesson.title}
        <span className="ml-2 text-xs text-slate-400">{lesson.isDefault ? '기본 제공' : '내 자료'}</span>
        {lesson.date && <span className="mt-1 block text-xs text-slate-400">{dateFormat.format(new Date(lesson.date))}</span>}
      </button>
      {canManage && <button type="button" className="icon-button memory-toggle border border-edge" aria-label={`${lesson.title}: ${lesson.memorized?'기억 중, 해제':'기억하기'}`} title={lesson.memorized?'기억 중':'기억하기'} aria-pressed={!!lesson.memorized} disabled={memorizedPending}
        onClick={()=>void onMemorized(lesson.id,!lesson.memorized)}><MemoryIcon active={!!lesson.memorized} /></button>}
    </div>
  );
}
