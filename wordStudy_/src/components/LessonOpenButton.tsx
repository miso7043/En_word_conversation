import { useState } from 'react';
import { openLessonInCurrentTab, openLessonInNewTab } from '../lesson-navigation';

export function LessonOpenButton({ id, children, className = 'text-accent underline' }: {
  id: string; children: React.ReactNode; className?: string;
}) {
  const [blocked, setBlocked] = useState(false);
  return <><button type="button" className={className} onClick={() => setBlocked(!openLessonInNewTab(id))}>{children}</button>
    {blocked && <span role="status"> 새 탭을 열지 못했습니다. <button type="button" className="underline" onClick={() => openLessonInCurrentTab(id)}>현재 탭에서 열기</button></span>}</>;
}
