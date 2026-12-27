import { StudyDashboard } from './components/StudyDashboard';
import { useEffect, useState } from 'react';
import type { StudyKind } from '../shared/learning-record';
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
import { appBaseUrl } from './basePath';
import { ImportSummary } from './components/ImportSummary';

export function App({ initial = {} }: { initial?: InitialStudyData }) {
  const app = useStudyApp(initial);
  const [dashboard,setDashboard]=useState(false);
  useEffect(()=>setDashboard(false),[app.page]);
  const kind=({dialogues:'dialogue',news:'news','verb-patterns':'verb-pattern',expressions:'expression'} as const)[app.page as 'dialogues'|'news'|'verb-patterns'|'expressions'];
  function openMaterial(kind:StudyKind,id:string){
    if(kind==='dialogue'){app.setPage('dialogues');app.selectLesson(id);setDashboard(false);return;}
    const tab=kind==='verb-pattern'?'verb-patterns':kind==='expression'?'expressions':'news';
    const url=new URL(location.href);url.search='';url.searchParams.set('tab',tab);if(kind==='news')url.searchParams.set('article',id);else url.searchParams.set('material',id);location.assign(url);
  }
  const picker = useRef<HTMLDialogElement>(null);
  const { page, selected, settings, changeSettings } = app;
  const listProps: LessonListProps = {
    lessons: app.visibleLessons, search: app.lessonSearch, onSearch: app.setLessonSearch, totalCount: app.lessons.length, checkedIds: app.checkedIds, selectedId: selected?.id,
    selectionCount: app.playlist.length, allChecked: app.allChecked, canManage: !!app.user && app.learning.memoryReady,
    memorizedPending: app.memorizedPending, onCheck: app.checkLesson, onCheckAll: app.checkAll,
    onSelect: id => { app.selectLesson(id); picker.current?.close(); },
    onMemorized: app.toggleMemorized, status: app.status, progressError: app.progressError,
  };
  const configNotice = <AdminConfigNotice error={app.configError} loading={app.configLoading} retry={app.retryConfig} />;
  if (app.administration) return <>{configNotice}<AdministrationPage key={app.user?.sub ?? 'anonymous'} user={app.user} authReady={app.authReady}
    authEnabled={app.authEnabled} lessons={app.lessons} canImport={app.canImport} canManageNews={app.canManageNews}
    busy={app.busy} setBusy={app.setBusy} status={app.status} setStatus={app.setStatus}
    importResult={app.importResult} onCloseImport={() => app.setImportResult(null)} onImportFiles={app.importFiles} onDeleteLesson={app.deleteLesson} onReloadLessons={app.reload} /><ImportUpdateDialog prompt={app.updatePrompt} resolve={app.resolveUpdate} /></>;

  return (
    <div className={`mx-auto max-w-6xl ${page === 'news' ? 'news-layout' : ''}`}>
      {configNotice}
      {app.learning.error && <div role="alert" className="p-4">{app.learning.error}<button className="control border border-edge ml-2" onClick={app.learning.retry}>학습 기록 재시도</button></div>}
      {app.learning.memoryError && <div role="alert" className="p-4">{app.learning.memoryError}<button className="control border border-edge ml-2" onClick={()=>void app.learning.refreshMemory()}>기억 상태 재시도</button></div>}
      <StudyHeader page={page} user={app.user} authReady={app.authReady} authEnabled={app.authEnabled} onLogout={() => void app.logout()}
        onOpenPicker={() => picker.current?.showModal()} onChangePage={value => {
          setDashboard(false); app.setAutoPlay(false); app.setPage(value); window.scrollTo(0, 0);
        }} />
      {kind && app.user && <nav aria-label="표시 방식" className="flex gap-2 p-4"><button className="control border border-edge" aria-pressed={!dashboard} onClick={()=>setDashboard(false)}>학습</button><button className="control border border-edge" aria-pressed={dashboard} onClick={()=>{app.setAutoPlay(false);setDashboard(true);}}>대시보드</button></nav>}
      {(page==='dashboard'||dashboard)&&app.user&&<section className="m-4 rounded-xl border border-edge p-4 sm:mx-8"><a className="control border border-edge px-3 text-accent" href={`${appBaseUrl}administration`}>자료 관리</a><p className="mt-2 text-sm">대화연습 자료를 JSON 파일이나 텍스트로 등록하고, 내 자료를 수정·삭제합니다.</p>{app.user.admin&&<p className="mt-1 text-sm text-slate-400">관리자는 이곳에서 영어뉴스도 관리할 수 있습니다.</p>}</section>}
      {(page==='dashboard'||dashboard)&&!app.user&&<p role="status" className="p-6">{app.authReady?'Google 로그인 후 대시보드를 이용할 수 있습니다.':'로그인 상태를 확인하고 있습니다.'}</p>}
      {(page==='dashboard'||dashboard)&&app.user&&<StudyDashboard key={`${app.user?.sub}:${page}`} userId={app.user?.sub} user={app.user} settings={settings} changeSettings={changeSettings} kind={page==='dashboard'?undefined:kind} learning={app.learning} lessons={app.lessons} lessonsReady={app.lessonsReady} lessonError={app.status.includes('불러올 수 없습니다')?app.status:''} retryLessons={()=>void app.reload().catch(()=>app.setStatus('대화 목록을 불러올 수 없습니다. 다시 시도해 주세요.'))} onOpen={openMaterial}/>}
      {page === 'dialogues' && app.user && <div className="px-4 pt-3"><a className="control border border-edge px-3" href={`${appBaseUrl}administration`}>내 자료 등록</a></div>}
      {page === 'dialogues' && !selected && app.lessonsReady && <p role="status" className="p-6">자료를 찾을 수 없습니다. 내 자료 또는 기본 제공 자료를 선택해 주세요.</p>}
      {page === 'dialogues' && (app.status || app.progressError) && <p role="status" className="mobile-message px-4 text-sm text-slate-300">{app.progressError || app.status}</p>}
      {!dashboard && page!=='dashboard' && <div className={`study-layout ${page === 'dialogues' ? `has-lessons ${app.sidebarCollapsed ? 'sidebar-collapsed' : ''}` : 'reader-layout'}`}>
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
            onComplete={app.playPreviousLesson} showStudyCount={!!app.user && app.learning.ready}
            isSentenceHeard={index => app.learning.isHeard({kind:'dialogue',id:selected.id,version:selected.revision??'',sentenceCount:selected.conversations.reduce((count,group)=>count+group.lines.length,0)},index)}
            onSentenceHeard={app.user ? (index, method) => app.learning.heard({ kind: 'dialogue', id: selected.id, version: selected.revision ?? '', sentenceCount: selected.conversations.reduce((count, group) => count + group.lines.length, 0) }, index, method) : undefined}
            save={position => app.save(selected.id, position)} /> : <main className="lesson-content min-w-0 px-4 py-6 sm:px-8"><h2 id="lesson-title" className="text-3xl font-bold">{selected.title}</h2></main>)}
        </div>
      </div>}
    </div>
  );
}
