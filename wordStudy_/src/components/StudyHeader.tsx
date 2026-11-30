import { Icon } from '../ui';
import type { Settings } from '../study';
import type { StudyPage } from '../types';
import { ThemeControls } from './ThemeControls';

export function StudyHeader({ page, onChangePage, onOpenPicker, settings, changeSettings }: {
  page: StudyPage; onChangePage: (page: StudyPage) => void; onOpenPicker: () => void;
  settings: Settings; changeSettings: (settings: Settings) => void;
}) {
  return (
    <header className="study-header">
      <nav aria-label="학습 메뉴" className="flex shrink-0 gap-1">
        {([['dialogues', '대화연습', 'chat'], ['sentences', '문장읽기', 'read'], ['news', '영어뉴스', 'news']] as const).map(([value, label, icon]) => (
          <button key={value} aria-label={label} title={label} aria-current={page === value ? 'page' : undefined} onClick={() => {
            onChangePage(value);
          }} className={`menu-button border ${page === value ? 'border-accent bg-sky-950 text-accent' : 'border-edge'}`}><Icon name={icon} /><span className="hidden md:inline">{label}</span></button>
        ))}
      </nav>
      <div className="study-header-actions ml-auto flex shrink-0 items-center gap-1">
        {page === 'dialogues' && <button className="icon-button mobile-picker-trigger border border-edge" aria-label="자료 선택" title="자료 선택" aria-haspopup="dialog" onClick={onOpenPicker}><Icon name="list" /></button>}
        <ThemeControls settings={settings} changeSettings={changeSettings} />
      </div>
    </header>
  );
}
