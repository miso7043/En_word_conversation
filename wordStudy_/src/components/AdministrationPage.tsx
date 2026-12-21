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
    onImportFiles: (files: FileList | File[] | null, folder?: boolean) => Promise<void>;
  }) {
  const [editing, setEditing] = useState<Lesson | null>(null);
  const [newsDirty, setNewsDirty] = useState(false);
  const [tab, setTab] = useState<'dialogues' | 'news'>('dialogues');
  const [name, setName] = useState('my-dialogue.json');
  const [text, setText] = useState('');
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
  const dirty = newsDirty || !!text.trim();
  const canLeave = () => !busy && (!dirty || window.confirm('저장하지 않은 내용이 있습니다. 저장하지 않고 이동할까요?'));
  useEffect(() => {
    const leaving = (event: BeforeUnloadEvent) => { if (dirty || busy) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', leaving);
    return () => window.removeEventListener('beforeunload', leaving);
  }, [dirty, busy]);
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
      setStatus(isDefault ? '기본 정보로 공개했습니다. 같은 이름의 개인 자료보다 우선 적용됩니다.' : '기본 정보 공개를 해제했습니다.');
    } catch (error) { setStatus(error instanceof Error ? error.message : '공개 상태를 변경하지 못했습니다.'); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">자료 관리</h1>
      <a className="control border border-edge px-3" href={`${appBaseUrl}?tab=dashboard`} onClick={event => { if (!canLeave()) event.preventDefault(); }}>대시보드로 돌아가기</a></div>
    {!authReady ? <p role="status">인증 상태를 확인하고 있습니다.</p> : !user ? <section className="space-y-3">
      <p>Google 로그인 후 내 대화 자료를 등록하고 관리할 수 있습니다.</p>
      <button className="control border border-edge px-3" disabled={!authEnabled} onClick={() => { location.href = `${appBaseUrl}api/auth/login?returnTo=${encodeURIComponent(appBaseUrl + 'administration')}`; }}>Google 로그인</button>
      {!authEnabled && <p>운영자의 Google 로그인 설정이 필요합니다.</p>}
    </section> : <>
      <button className="control border border-edge px-3" onClick={() => {
        if (!canLeave()) return;
        void api('auth/logout', 'POST', {}).then(() => { window.speechSynthesis?.cancel(); try { localStorage.setItem('auth-refresh-v1', String(Date.now())); } catch { /* 저장소 사용 불가 시에도 로그아웃한다. */ } location.assign(appBaseUrl); }).catch(error => setStatus(error.message));
      }}>로그아웃</button>
      {user.admin && <nav aria-label="자료 관리 메뉴" className="flex gap-2">
        {([['dialogues', '대화 자료'], ['news', '영어뉴스']] as const).map(([value, label]) => <button key={value} className={`control border px-3 ${tab === value ? 'border-accent text-accent' : 'border-edge'}`} aria-current={tab === value ? 'page' : undefined} onClick={() => {
          if (value === tab || !canLeave()) return; setNewsDirty(false); setEditing(null); setTab(value);
        }}>{label}</button>)}
      </nav>}
      {user.admin && tab === 'news' ? <NewsAdministration onImported={onReloadLessons} canImport={canManageNews} onDirtyChange={setNewsDirty} />
        : editing ? <LessonJsonEditor userId={user.sub} key={editing.id} lesson={editing} canEdit={canImport && !!editing.canEdit} onSaved={onReloadLessons} onDirtyChange={setNewsDirty} onBack={() => { setEditing(null); setNewsDirty(false); }} /> : <>
        <section className="space-y-3" aria-label="내 대화 자료 등록">
          <h2 className="text-lg font-semibold">내 대화 자료 등록</h2>
          <p className="text-sm">JSON 파일을 선택하거나 텍스트를 붙여넣으세요. 등록한 자료는 본인에게 보이며, 관리자가 기본 정보로 지정한 자료는 모두에게 공개됩니다.</p>
          <p className="text-sm" role="status">신규 등록은 관리자도 계정당 하루 15개입니다. 한국 시간 자정에 초기화하며 수정은 제외합니다.{quota && ` 오늘 ${quota.used}/${quota.limit}개 등록 · ${quota.remaining}개 남음`}</p>
          <div className="flex flex-wrap gap-3">
            <label className="control cursor-pointer border border-edge px-3">파일 등록<input aria-label="파일 등록" className="sr-only" type="file" accept=".json" multiple disabled={busy || !canImport} onChange={event => { void onImportFiles(event.target.files); event.target.value = ''; }} /></label>
            <label className="control cursor-pointer border border-edge px-3">폴더 등록<input aria-label="폴더 등록" className="sr-only" type="file" {...{ webkitdirectory: '' }} multiple disabled={busy || !canImport} onChange={event => { void onImportFiles(event.target.files, true); event.target.value = ''; }} /></label>
          </div>
          <form className="space-y-3" onSubmit={event => {
            event.preventDefault(); if (busy || !canImport) return;
            void onImportFiles([new File([text], name, { type: 'application/json' })]);
          }}>
            <label className="block">파일 이름<input className="mt-1 block w-full rounded border border-edge bg-panel p-2" aria-label="등록 파일 이름" value={name} maxLength={220} required disabled={busy} onChange={event => setName(event.target.value)} /></label>
            <label className="block">대화 자료 JSON<textarea className="mt-1 block w-full rounded border border-edge bg-panel p-2 font-mono text-sm" aria-label="등록할 대화 JSON" value={text} rows={8} required disabled={busy} placeholder={'{"title":"나의 대화","conversations":[{"lines":[{"speaker":"A","text":"Hello!"}]}]}'} onChange={event => setText(event.target.value)} /></label>
            <button type="submit" className="control border border-edge px-3" disabled={busy || !canImport || !text.trim()}>JSON 등록</button>
            {!!text && <button type="button" className="control ml-2 border border-edge px-3" disabled={busy} onClick={() => { if (window.confirm('입력한 JSON을 비울까요?')) setText(''); }}>입력 비우기</button>}
          </form>
        </section>
        <section><h2 className="mb-2 text-lg">등록된 리스트 ({lessons.length})</h2>
          <p className="mb-3 text-sm text-slate-400">기본 정보는 관리자 원본을 공유합니다. 관리자의 수정은 모두에게 적용되며, 기본 정보와 같은 이름의 개인 자료는 표시하지 않습니다.</p>
          <ul className="space-y-2">{lessons.map(lesson => {
            const disabled = busy || !canImport || !lesson.canEdit;
            const disabledClass = ' disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-60';
            return <li className="rounded border border-edge p-3" key={lesson.id}>
              <span className="break-words">{lesson.title}</span><span className="ml-2 text-xs text-slate-400">{lesson.isDefault ? '기본 제공' : '내 자료'}</span>
              {user.admin && lesson.canEdit && <label className="ml-3 inline-flex items-center gap-2"><input type="checkbox" aria-label={`${lesson.title} 기본 정보`} checked={!!lesson.isDefault} disabled={busy || !canImport} onChange={event => void changeDefault(lesson, event.target.checked)} />기본 정보</label>}
              <div className="mt-2 flex flex-wrap gap-2" title={lesson.isDefault ? '삭제하려면 먼저 기본 정보 체크를 해제하세요.' : undefined}>
                <button type="button" className={'control border border-edge px-3' + disabledClass} disabled={disabled} aria-label={`${lesson.title} JSON 수정`} onClick={() => { if (canLeave()) setEditing(lesson); }}>JSON 수정</button>
                <button type="button" className={'control border border-edge px-3' + disabledClass} disabled={disabled || !!lesson.isDefault} aria-label={`${lesson.title} 삭제`} onClick={() => void removeLesson(lesson)}>삭제</button>
              </div>
            </li>;
          })}</ul>
        </section>
      </>}
    </>}
    {status && <p role="status" className="whitespace-pre-wrap break-words">{status}</p>}
    {(!user?.admin || tab === 'dialogues') && importResult && <ImportSummary result={importResult} close={onCloseImport} />}
  </main>;
}
