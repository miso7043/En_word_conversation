import { isLessonPage } from '../../shared/lesson-category';
import { Icon } from '../ui';
import type { StudyPage, User } from '../types';
import { appBaseUrl } from '../basePath';

export function StudyHeader({ page, user, authReady, authEnabled, onLogout, onChangePage, onOpenPicker }: {
  page: StudyPage; user: User | null; authReady: boolean; authEnabled: boolean; onLogout: () => void;
  onChangePage: (page: StudyPage) => void; onOpenPicker: () => void;
}) {
  const buttonClass = 'menu-button border border-edge';
  return (
    <header className="study-header">
      <nav aria-label="학습 메뉴" className="flex min-w-0 flex-wrap gap-1">
        {([['dialogues', '단어', 'chat'], ['collocations', 'collocation', 'link'], ['idioms', 'idiom', 'quote'], ['proverbs', 'proverb', 'read'], ['news', '영어뉴스', 'news'], ['verb-patterns', '동사 패턴', 'patterns'], ['expressions', '영어 표현', 'read'], ['sentences', '문장읽기', 'read']] as const).map(([value, label, icon]) => (
          <button key={value} aria-label={label} title={label} aria-current={page === value ? 'page' : undefined}
            onClick={() => onChangePage(value)} className={`menu-button border ${page === value ? 'border-accent bg-sky-950 text-accent' : 'border-edge'}`}><Icon name={icon} /><span className="hidden md:inline">{label}</span></button>
        ))}
        {!authReady ? <button className={buttonClass} disabled aria-label="로그인 확인 중">확인 중…</button> : user ? <>
          <button className={`menu-button border ${page === 'dashboard' ? 'border-accent bg-sky-950 text-accent' : 'border-edge'}`} aria-label="대시보드" title="대시보드" aria-current={page === 'dashboard' ? 'page' : undefined} onClick={() => onChangePage('dashboard')}><Icon name="chart" /><span className="hidden md:inline">대시보드</span></button>
          <button className={buttonClass} aria-label="로그아웃" title="로그아웃" onClick={onLogout}><Icon name="logout" /><span className="hidden md:inline">로그아웃</span></button>
        </> : <button className={buttonClass} disabled={!authEnabled} aria-label="로그인" title={authEnabled ? 'Google 로그인' : 'Google 로그인 설정이 필요합니다.'}
          onClick={() => { location.href = `${appBaseUrl}api/auth/login?returnTo=${encodeURIComponent(location.pathname + location.search)}`; }}><Icon name="login" /><span className="hidden md:inline">로그인</span></button>}
      </nav>
      <div className="study-header-actions ml-auto flex shrink-0 items-center gap-1">
        {isLessonPage(page) && <button className="icon-button mobile-picker-trigger border border-edge" aria-label="자료 선택" title="자료 선택" aria-haspopup="dialog" onClick={onOpenPicker}><Icon name="list" /></button>}
      </div>
    </header>
  );
}
