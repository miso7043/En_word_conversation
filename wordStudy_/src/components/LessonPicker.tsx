import { useEffect, type RefObject, type ReactNode } from 'react';
import { Icon } from '../ui';

export function LessonPicker({ dialogRef, children }: { dialogRef: RefObject<HTMLDialogElement | null>; children: ReactNode }) {
  useEffect(() => {
    const wide = matchMedia('(min-width: 768px)');
    const close = () => { if (wide.matches) dialogRef.current?.close(); };
    wide.addEventListener('change', close);
    return () => wide.removeEventListener('change', close);
  }, [dialogRef]);
  return (
    <dialog ref={dialogRef} aria-labelledby="lesson-picker-title" className="lesson-picker study-controls m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-edge bg-panel p-4 text-slate-100 backdrop:bg-black/60" onClick={event => {
      if (event.target === event.currentTarget) {
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) event.currentTarget.close();
      }
    }}>
      <div className="mb-3 flex items-center justify-between gap-3"><h2 id="lesson-picker-title" className="text-xl font-bold">자료 선택</h2><form method="dialog"><button className="icon-button border border-edge" aria-label="선택 닫기" title="닫기"><Icon name="close" /></button></form></div>
      {children}
    </dialog>
  );
}
