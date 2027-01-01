import { useEffect, useRef, useState } from 'react';
import { isLessonPage } from '../../shared/lesson-category';
import { Icon } from '../ui';
import type { StudyPage, User } from '../types';
import { appBaseUrl } from '../basePath';
import { expressionPages, primaryPages, isExpressionPage, pageLabel } from '../navigation';

export function StudyHeader({ page, user, authReady, authEnabled, onLogout, onChangePage, onOpenPicker }: {
  page: StudyPage; user: User | null; authReady: boolean; authEnabled: boolean; onLogout: () => void;
  onChangePage: (page: StudyPage) => void; onOpenPicker: () => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [expressionsOpen, setExpressionsOpen] = useState(isExpressionPage(page));
  const drawer = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const desktopTrigger = useRef<HTMLButtonElement>(null);
  function restoreMenuFocus() { (window.matchMedia('(min-width: 768px)').matches ? desktopTrigger.current : trigger.current)?.focus(); }
  useEffect(() => { if (isExpressionPage(page)) setExpressionsOpen(true); }, [page]);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    const close = () => { if (media.matches) drawer.current?.close(); };
    media.addEventListener('change', close);
    return () => media.removeEventListener('change', close);
  }, []);
  function closeDrawer() { drawer.current?.close(); restoreMenuFocus(); }
  function choose(value: StudyPage) { onChangePage(value); if (drawer.current?.open) closeDrawer(); }
  function navigation(mobile = false) {
    const item = (value: StudyPage, label: string) => <button key={value} type="button" aria-label={label}
      aria-current={page === value ? 'page' : undefined} onClick={() => choose(value)} className="navigation-item">{label}</button>;
    return <nav aria-label={mobile ? '모바일 학습 메뉴' : '학습 메뉴'} className="navigation-tree">
      {primaryPages.slice(0, 3).map(({ page, label }) => item(page, label))}
      <button type="button" className="navigation-item navigation-group" aria-expanded={expressionsOpen}
        aria-controls={mobile ? 'mobile-expression-menu' : 'expression-menu'} onClick={() => setExpressionsOpen(value => !value)}>
        <span>Expressions</span><span aria-hidden="true">{expressionsOpen ? '▾' : '▸'}</span>
      </button>
      <div id={mobile ? 'mobile-expression-menu' : 'expression-menu'} className="navigation-children" hidden={!expressionsOpen}>
        {expressionPages.map(({ page, label }) => item(page, label))}
      </div>
      {primaryPages.slice(3).map(({ page, label }) => item(page, label))}
    </nav>;
  }
  return <header className="study-header" data-navigation-collapsed={collapsed}>
    <aside className="desktop-navigation" aria-label="전체 메뉴" hidden={collapsed}>
      <p className="navigation-brand">영어 학습</p>{navigation()}
    </aside>
    <button ref={trigger} type="button" className="control border border-edge navigation-trigger" aria-label="메뉴 열기"
      aria-haspopup="dialog" onClick={() => { trigger.current?.focus(); drawer.current?.showModal(); }}>☰</button>
    <button ref={desktopTrigger} type="button" className="control border border-edge desktop-navigation-toggle" aria-label={collapsed ? '메뉴 펼치기' : '메뉴 접기'}
      aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}>☰</button>
    <p className="navigation-location" aria-label="현재 위치">{isExpressionPage(page) && <span>Expressions <span aria-hidden="true">› </span></span>}<strong>{pageLabel(page)}</strong></p>
    <div className="study-header-actions ml-auto flex shrink-0 items-center gap-1">
      {isLessonPage(page) && <button className="icon-button mobile-picker-trigger border border-edge" aria-label="자료 선택" title="자료 선택" aria-haspopup="dialog" onClick={onOpenPicker}><Icon name="list" /></button>}
      {!authReady ? <span role="status" className="text-sm">확인 중…</span> : user ? <button className="control border border-edge px-3" onClick={onLogout}>로그아웃</button>
        : <button className="control border border-edge px-3" disabled={!authEnabled} title={authEnabled ? 'Google 로그인' : 'Google 로그인 설정이 필요합니다.'}
          onClick={() => { location.href = `${appBaseUrl}api/auth/login?returnTo=${encodeURIComponent(location.pathname + location.search)}`; }}>로그인</button>}
    </div>
    <dialog ref={drawer} className="navigation-drawer" aria-label="전체 메뉴" onClose={restoreMenuFocus}
      onClick={event => { if (event.target === event.currentTarget) { const box = event.currentTarget.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeDrawer(); } }}>
      <div className="flex items-center justify-between gap-2 p-3"><strong>영어 학습</strong><button type="button" autoFocus className="control border border-edge px-3" aria-label="메뉴 닫기" onClick={closeDrawer}>닫기</button></div>
      {navigation(true)}
    </dialog>
  </header>;
}
