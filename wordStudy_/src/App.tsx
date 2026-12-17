import { ExpressionReader } from './components/ExpressionReader';
import { VerbPatternReader } from './components/VerbPatternReader';
import { AdminConfigNotice } from './components/AdminConfigNotice';
import type { InitialStudyData } from './types';
import { NewsReader } from './components/NewsReader';
import { ImportUpdateDialog } from './components/ImportUpdateDialog';
import { useRef } from 'react';
import { useStudyApp } from './hooks/useStudyApp';
import { AdministrationPage } from './components/AdministrationPage';
import { StudyHeader } from './components/StudyHeader';
import { LessonSidebar } from './components/LessonSidebar';
import { LessonPicker } from './components/LessonPicker';
import { LessonList, type LessonListProps } from './components/LessonList';
import { LessonView } from './components/LessonView';
import { SentenceReader } from './components/SentenceReader';
import { ImportSummary } from './components/ImportSummary';

export function App({ initial = {} }: { initial?: InitialStudyData }) {
  const app = useStudyApp(initial);
  const picker = useRef<HTMLDialogElement>(null);
  const { page, selected, settings, changeSettings } = app;
  const listProps: LessonListProps = {
    lessons: app.visibleLessons, search: app.lessonSearch, onSearch: app.setLessonSearch, totalCount: app.lessons.length, checkedIds: app.checkedIds, selectedId: selected?.id,
    selectionCount: app.playlist.length, allChecked: app.allChecked, canManage: !!app.user?.admin,
    memorizedPending: app.memorizedPending, onCheck: app.checkLesson, onCheckAll: app.checkAll,
    onSelect: id => { app.selectLesson(id); picker.current?.close(); },
    onMemorized: app.toggleMemorized, status: app.status, progressError: app.progressError,
  };
  const configNotice = <AdminConfigNotice error={app.configError} loading={app.configLoading} retry={app.retryConfig} />;
  if (app.administration) return <>{configNotice}<AdministrationPage user={app.user} authReady={app.authReady}
    authEnabled={app.authEnabled} lessons={app.lessons} canImport={app.canImport}
    busy={app.busy} setBusy={app.setBusy} status={app.status} setStatus={app.setStatus}
    importResult={app.importResult} onCloseImport={() => app.setImportResult(null)} onImportFiles={app.importFiles} onDeleteLesson={app.deleteLesson} onReloadLessons={app.reload} /><ImportUpdateDialog prompt={app.updatePrompt} resolve={app.resolveUpdate} /></>;

  return (
    <div className={`mx-auto max-w-6xl ${page === 'news' ? 'news-layout' : ''}`}>
      {configNotice}
      {app.learning.error && <div role="alert" className="p-4">{app.learning.error}<button className="control border border-edge ml-2" onClick={app.learning.retry}>학습 기록 재시도</button></div>}
      <StudyHeader page={page}
        onOpenPicker={() => picker.current?.showModal()} onChangePage={value => {
          app.setAutoPlay(false); app.setPage(value); window.scrollTo(0, 0);
        }} />
      {page === 'dialogues' && (app.status || app.progressError) && <p role="status" className="mobile-message px-4 text-sm text-slate-300">{app.progressError || app.status}</p>}
      <div className={`study-layout ${page === 'dialogues' ? `has-lessons ${app.sidebarCollapsed ? 'sidebar-collapsed' : ''}` : 'reader-layout'}`}>
        {page === 'dialogues' && <LessonSidebar sidebarCollapsed={app.sidebarCollapsed}
          onToggle={() => app.setSidebarCollapsed(value => !value)}><LessonList {...listProps} /></LessonSidebar>}
        <LessonPicker dialogRef={picker}>{page === 'dialogues' && <LessonList {...listProps} />}</LessonPicker>
        <div className="min-w-0">
          {app.importResult && <ImportSummary result={app.importResult} close={() => app.setImportResult(null)} />}
          {page === 'expressions' && <ExpressionReader key={app.user?.sub ?? 'anonymous'} user={app.user} learning={app.learning} settings={settings} changeSettings={changeSettings} initialTopics={initial.expressions} />}
          {page === 'verb-patterns' && <VerbPatternReader key={app.user?.sub ?? 'anonymous'} user={app.user} learning={app.learning} settings={settings} changeSettings={changeSettings} canManage={!!app.user?.admin} initialItems={initial.verbPatterns} />}
          {page === 'news' && <NewsReader key={app.user?.sub ?? 'anonymous'} user={app.user} learning={app.learning} settings={settings} initialArticles={initial.articles} initialArticleId={initial.articleId} />}
          {page === 'sentences' && <SentenceReader settings={settings} changeSettings={changeSettings} />}
          {page === 'dialogues' && selected && !app.busy && (selected.conversations.some(group => group.lines.length) ? <LessonView key={`${app.user?.sub ?? 'anonymous'}:${selected.id}-${app.session}`}
            lesson={{ ...selected, studyCount: app.learning.count('dialogue', selected.id), position: app.positions.current.get(selected.id) ?? selected.position }}
            startSelected={app.startSelected} repeat={app.repeat} changeRepeat={app.setRepeat}
            selectionCount={app.playlist.length} order={app.order} changeOrder={app.setOrder}
            settings={settings} changeSettings={changeSettings} autoPlay={app.autoPlay}
            onComplete={app.playPreviousLesson} showStudyCount={!!app.user}
            onSentenceHeard={app.user ? (index, method) => app.learning.heard({ kind: 'dialogue', id: selected.id, version: selected.revision ?? '', sentenceCount: selected.conversations.reduce((count, group) => count + group.lines.length, 0) }, index, method) : undefined}
            save={position => app.save(selected.id, position)} /> : <main className="lesson-content min-w-0 px-4 py-6 sm:px-8"><h2 id="lesson-title" className="text-3xl font-bold">{selected.title}</h2></main>)}
        </div>
      </div>
    </div>
  );
}
