import { LessonCategorySelect } from './LessonCategorySelect';
import { expressionLessonCategories, isExpressionLessonCategory, lessonCategoryLabels, lessonCategoryOf, type LessonCategory } from '../../shared/lesson-category';
import { LessonJsonEditor } from './LessonJsonEditor';
import { useEffect, useState } from 'react';
import { NewsAdministration } from './NewsAdministration';
import type { Lesson } from '../../shared/lesson';
import type { User, ImportResult } from '../types';
import { api } from '../api';
import { appBaseUrl } from '../basePath';
import { ImportSummary } from './ImportSummary';

export function AdministrationPage({ user, authReady, authEnabled, lessons, canImport, canManageNews, busy, setBusy,
  status, setStatus, importResult, onCloseImport, onImportFiles, onDeleteLesson, onReloadLessons }: {
    user: User | null; authReady: boolean; authEnabled: boolean; lessons: Lesson[]; canImport: boolean; canManageNews: boolean;
    busy: boolean; setBusy: (busy: boolean) => void; status: string; setStatus: (status: string) => void;
    importResult: ImportResult | null; onCloseImport: () => void;
    onReloadLessons: () => Promise<number>; onDeleteLesson: (lesson: Lesson) => Promise<void>;
    onImportFiles: (files: FileList | File[] | null, folder?: boolean, category?: LessonCategory) => Promise<void>;
  }) {
  const [editing, setEditing] = useState<Lesson | null>(null);
  const [newsDirty, setNewsDirty] = useState(false);
  const [tab, setTab] = useState<LessonCategory | 'news'>('word');
  const [category, setCategory] = useState<LessonCategory>('word');
  const [search, setSearch] = useState('');
  const searchTerm = search.trim().toLocaleLowerCase();
  const categoryLessons = lessons.filter(lesson => lessonCategoryOf(lesson) === tab);
  const visibleLessons = categoryLessons.filter(lesson => lesson.title.toLocaleLowerCase().includes(searchTerm));
  const [quota, setQuota] = useState<{ used: number; limit: number; remaining: number } | null>(null);
  useEffect(() => {
    let active = true;
    const owner = user?.sub;
    if (!owner) { setQuota(null); return; }
    const refresh = () => { void api<{ used: number; limit: number; remaining: number }>('my-lessons/quota', 'GET', undefined, owner)
      .then(value => { if (active) setQuota(value); }).catch(() => { if (active) setQuota(null); }); };
    refresh();
    window.addEventListener('focus', refresh);
    const timer = setInterval(refresh, 60000);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [user?.sub, lessons.length, importResult]);
  const dirty = newsDirty;
  const canLeave = () => !busy && (!dirty || window.confirm('저장하지 않은 내용이 있습니다. 저장하지 않고 이동할까요?'));
  useEffect(() => {
    const leaving = (event: BeforeUnloadEvent) => { if (dirty || busy) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', leaving);
    return () => window.removeEventListener('beforeunload', leaving);
  }, [dirty, busy]);
  function changeTab(value: LessonCategory | 'news') {
    if ((value === 'news' && !user?.admin) || value === tab || !canLeave()) return;
    setNewsDirty(false); setEditing(null); setSearch(''); setTab(value);
    if (value !== 'news') setCategory(value);
  }
  async function changeCategory(lesson: Lesson, target: LessonCategory) {
    if (busy || !canImport || !lesson.canEdit || target === lessonCategoryOf(lesson)) return;
    setBusy(true); setStatus('');
    try {
      const result = await api<{category: LessonCategory}>(`my-lessons/${encodeURIComponent(lesson.id)}/category`, 'PUT', {
        category: target, expectedCategory: lessonCategoryOf(lesson), expectedRevision: lesson.revision ?? '',
      }, user?.sub);
      try { await onReloadLessons(); setStatus(`“${lesson.title}” 자료를 ${result.category ?? target}으로 변경했습니다.`); }
      catch { setStatus('분류는 변경했지만 목록을 갱신하지 못했습니다. 새로고침해 주세요.'); }
    } catch (error) { setStatus(error instanceof Error ? error.message : '분류를 변경하지 못했습니다.'); }
    finally { setBusy(false); }
  }
  async function removeLesson(lesson: Lesson) {
    if (busy || !canImport || !lesson.canEdit || lesson.isDefault || !window.confirm(`“${lesson.title}” 자료를 삭제할까요? 대화·이어 듣기 위치·기억 상태는 삭제되고 과거 완료 이력은 남습니다.`)) return;
    setBusy(true); setStatus('');
    try { await onDeleteLesson(lesson); setStatus('자료를 삭제했습니다.'); }
    catch (error) { setStatus(error instanceof Error ? error.message : '삭제하지 못했습니다.'); }
    finally { setBusy(false); }
  }
  async function changeDefault(lesson: Lesson, isDefault: boolean) {
    if (!user?.admin || !canLeave()) return;
    setBusy(true); setStatus('');
    try {
      await api(`my-lessons/${encodeURIComponent(lesson.id)}/default`, 'PUT', {
        isDefault, expectedRevision: lesson.revision ?? '', expectedIsDefault: !!lesson.isDefault,
      }, user.sub);
      await onReloadLessons();
      setStatus(isDefault ? '기본 정보로 공개했습니다. 먼저 등록된 개인 자료는 유지됩니다.' : '기본 정보 공개를 해제했습니다.');
    } catch (error) { setStatus(error instanceof Error ? error.message : '공개 상태를 변경하지 못했습니다.'); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">자료 관리</h1>
      <a className="control border border-edge px-3" href={`${appBaseUrl}?tab=dashboard`} onClick={event => { if (!canLeave()) event.preventDefault(); }}>대시보드로 돌아가기</a></div>
    {!authReady ? <p role="status">인증 상태를 확인하고 있습니다.</p> : !user ? <section className="space-y-3">
      <p>Google 로그인 후 내 학습 자료를 등록하고 관리할 수 있습니다.</p>
      <button className="control border border-edge px-3" disabled={!authEnabled} onClick={() => { location.href = `${appBaseUrl}api/auth/login?returnTo=${encodeURIComponent(appBaseUrl + 'administration')}`; }}>Google 로그인</button>
      {!authEnabled && <p>운영자의 Google 로그인 설정이 필요합니다.</p>}
    </section> : <>
      <button className="control border border-edge px-3" onClick={() => {
        if (!canLeave()) return;
        void api('auth/logout', 'POST', {}).then(() => { window.speechSynthesis?.cancel(); try { localStorage.setItem('auth-refresh-v1', String(Date.now())); } catch { /* 저장소 사용 불가 시에도 로그아웃한다. */ } location.assign(appBaseUrl); }).catch(error => setStatus(error.message));
      }}>로그아웃</button>
      <nav aria-label="자료 관리 메뉴" className="admin-navigation">
        {(['word','collocation'] as const).map(value => <button key={value} className="control border border-edge px-3" aria-current={tab === value ? 'page' : undefined} disabled={busy} onClick={() => changeTab(value)}>{lessonCategoryLabels[value]}</button>)}
        <details open className="admin-expression-group"><summary>Expressions</summary><div className="navigation-children">
          <a className="control border border-edge px-3" href={`${appBaseUrl}?tab=expressions`} onClick={event => { if (!canLeave()) event.preventDefault(); }} title="기존 제공 콘텐츠 학습">Natural English ↗</a>
          {expressionLessonCategories.map(value => <button key={value} className="control border border-edge px-3" aria-current={tab === value ? 'page' : undefined} disabled={busy} onClick={() => changeTab(value)}>{lessonCategoryLabels[value]}</button>)}
        </div><p className="px-2 text-xs">Natural English는 기존 제공 콘텐츠를 사용합니다.</p></details>
        <button className="control border border-edge px-3" aria-current={tab === 'news' ? 'page' : undefined} disabled={busy || !user.admin} title={!user.admin ? '영어뉴스 관리는 관리자만 이용할 수 있습니다.' : undefined} onClick={() => changeTab('news')}>영어뉴스</button>
      </nav>
      {user.admin && tab === 'news' ? <NewsAdministration onImported={onReloadLessons} canImport={canManageNews} onDirtyChange={setNewsDirty} />
        : editing ? <LessonJsonEditor userId={user.sub} key={editing.id} lesson={editing} canEdit={canImport && !!editing.canEdit} onSaved={onReloadLessons} onDirtyChange={setNewsDirty} onBack={() => { setEditing(null); setNewsDirty(false); }} /> : <>
        <section className="space-y-3" aria-label="내 학습 자료 등록">
          <h2 className="text-lg font-semibold">내 학습 자료 등록</h2>
          <p className="text-sm">JSON 파일이나 폴더를 선택하세요. 선택한 분류를 이번에 등록하는 모든 파일에 적용합니다. 처음에는 Word로 시작하며 선택한 메뉴의 분류를 사용합니다. /로 연결한 항목이 모두 단일 단어면 word, 구가 하나라도 있으면 collocation으로 처리합니다. 직접 선택한 Expressions 하위 분류는 유지합니다. 등록한 자료는 본인에게 보이며, 관리자가 기본 정보로 지정한 자료는 모두에게 공개됩니다.</p>
          <p className="text-sm" role="status">신규 등록은 관리자도 계정당 하루 30개입니다. 한국 시간 자정에 초기화하며 수정은 제외합니다.{quota && ` 오늘 ${quota.used}/${quota.limit}개 등록 · ${quota.remaining}개 남음`}</p>
          {user.admin && isExpressionLessonCategory(category) && <p className="text-sm">관리자가 등록하는 Proverb·Metaphor·Idiom·Simile는 기본 자료로 공개됩니다.</p>}
          <LessonCategorySelect value={category} onChange={changeTab} disabled={busy || !canImport} />
          <div className="flex flex-wrap gap-3">
            <label className="control cursor-pointer border border-edge px-3">파일 등록<input aria-label="파일 등록" className="sr-only" type="file" accept=".json" multiple disabled={busy || !canImport} onChange={event => { void onImportFiles(event.target.files, false, category); event.target.value = ''; }} /></label>
            <label className="control cursor-pointer border border-edge px-3">폴더 등록<input aria-label="폴더 등록" className="sr-only" type="file" {...{ webkitdirectory: '' }} multiple disabled={busy || !canImport} onChange={event => { void onImportFiles(event.target.files, true, category); event.target.value = ''; }} /></label>
          </div>
          <label className="block text-sm">
            단어 검색
            <input type="search" value={search} onChange={event => setSearch(event.target.value)}
              placeholder="단어·표현 제목 검색" className="mt-1 min-h-11 w-full rounded-xl border border-edge bg-panel px-3 text-slate-100" />
          </label>
        </section>
        <section aria-label={`${tab} 자료 목록`}><h2 className="mb-2 text-lg">{tab} 등록된 리스트 ({categoryLessons.length})</h2>
          <p className="mb-3 text-sm text-slate-400">기본 정보는 관리자 원본을 공유합니다. 관리자의 수정은 모두에게 적용되며, 기본 정보와 같은 이름의 개인 자료가 먼저 있으면 내 자료를 우선 표시합니다. 기본 자료가 먼저 있으면 동일 제목의 새 개인 등록은 할 수 없습니다.</p>
          {searchTerm && <p role="status" className="mb-2 text-xs text-slate-400">검색 결과 {visibleLessons.length}개 / 전체 {categoryLessons.length}개</p>}
          {!searchTerm && !visibleLessons.length && <p className="py-3 text-sm text-slate-300">등록된 {tab} 자료가 없습니다.</p>}
          {searchTerm && !visibleLessons.length && <p className="py-3 text-sm text-slate-300">검색 결과가 없습니다.</p>}
          <ul className="space-y-2">{visibleLessons.map(lesson => {
            const disabled = busy || !canImport || !lesson.canEdit;
            const disabledClass = ' disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-60';
            return <li className="rounded border border-edge p-3" key={lesson.id}>
              <span className="break-words">{lesson.title}</span><span className="ml-2 text-xs">{lessonCategoryOf(lesson)}</span><span className="ml-2 text-xs text-slate-400">{lesson.isDefault ? '기본 제공' : '내 자료'}</span>
              {user.admin && lesson.canEdit && <label className="ml-3 inline-flex items-center gap-2"><input type="checkbox" aria-label={`${lesson.title} 기본 정보`} checked={!!lesson.isDefault} disabled={busy || !canImport || isExpressionLessonCategory(lessonCategoryOf(lesson))} onChange={event => void changeDefault(lesson, event.target.checked)} />기본 정보</label>}
              <LessonCategorySelect value={lessonCategoryOf(lesson)} onChange={value => void changeCategory(lesson,value)} label="분류" ariaLabel={`${lesson.title} 분류 변경`} disabled={disabled} />
              <div className="mt-2 flex flex-wrap gap-2" title={lesson.isDefault ? (isExpressionLessonCategory(lessonCategoryOf(lesson)) ? '다른 분류로 변경한 뒤 기본 공개를 해제할 수 있습니다.' : '삭제하려면 먼저 기본 정보 체크를 해제하세요.') : undefined}>
                <button type="button" className={'control border border-edge px-3' + disabledClass} disabled={disabled} aria-label={`${lesson.title} JSON 수정`} onClick={() => { if (canLeave()) setEditing(lesson); }}>JSON 수정</button>
                <button type="button" className={'control border border-edge px-3' + disabledClass} disabled={disabled || !!lesson.isDefault} aria-label={`${lesson.title} 삭제`} onClick={() => void removeLesson(lesson)}>삭제</button>
              </div>
            </li>;
          })}</ul>
        </section>
      </>}
    </>}
    {status && <p role="status" className="whitespace-pre-wrap break-words">{status}</p>}
    {tab !== 'news' && importResult && <ImportSummary result={importResult} close={onCloseImport} />}
  </main>;
}
