import type { ReactNode } from 'react';
import { Icon } from '../ui';

export function LessonSidebar({ sidebarCollapsed, onToggle, children }: { sidebarCollapsed: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <aside className="desktop-lessons md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:border-r md:border-edge md:bg-panel">
      <div className="sidebar-toggle-row"><button className="icon-button border border-edge" aria-label={sidebarCollapsed ? '목록 펼치기' : '목록 접기'} title={sidebarCollapsed ? '목록 펼치기' : '목록 접기'} aria-expanded={!sidebarCollapsed} aria-controls="desktop-lesson-list" onClick={() => onToggle()}><Icon name={sidebarCollapsed ? 'expand' : 'collapse'} /></button></div>
      <div id="desktop-lesson-list" className="sidebar-list-content" hidden={sidebarCollapsed}>{children}</div>
    </aside>
  );
}
