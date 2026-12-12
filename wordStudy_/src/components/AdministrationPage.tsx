import { LessonJsonEditor } from './LessonJsonEditor';
import { useState } from 'react';
import { NewsAdministration } from './NewsAdministration';
import type { Lesson } from '../../shared/lesson';
import type { User, ImportResult } from '../types';
import { api } from '../api';
import { ImportSummary } from './ImportSummary';

export function AdministrationPage({ user, authReady, authEnabled, lessons, canImport, busy, setBusy,
  status, setStatus, importResult, onCloseImport, onImportFiles, onDeleteLesson, onReloadLessons }: {
    user: User | null; authReady: boolean; authEnabled: boolean; lessons: Lesson[]; canImport: boolean;
    busy: boolean; setBusy: (busy: boolean) => void; status: string; setStatus: (status: string) => void;
    importResult: ImportResult | null; onCloseImport: () => void;
    onReloadLessons: () => Promise<number>;
    onDeleteLesson: (lesson: Lesson) => Promise<void>;
    onImportFiles: (files: FileList | null, folder?: boolean) => Promise<void>;
  }) {
  async function removeLesson(lesson: Lesson) {
    if (busy || !canImport || !window.confirm(`“${lesson.title}” 자료를 삭제할까요? 대화·진도도 함께 삭제되며 뉴스 단어의 연결이 해제됩니다.`)) return;
    setBusy(true); setStatus('');
    try { await onDeleteLesson(lesson); setStatus('자료를 삭제했습니다.'); }
    catch (error) { setStatus(error instanceof Error ? error.message : '삭제하지 못했습니다.'); }
    finally { setBusy(false); }
  }
  const [editing, setEditing] = useState<Lesson | null>(null);
  const [newsDirty, setNewsDirty] = useState(false);
  const canLeave = () => !newsDirty || window.confirm('저장하지 않은 수정 내용이 있습니다. 저장하지 않고 이동할까요?');
  const [tab, setTab] = useState<'dialogues' | 'news'>('dialogues');
  return (
    <main className="mx-auto max-w-3xl space-y-5 p-6">
      <h1 className="text-2xl font-bold">자료 관리</h1>
      {!authReady ? <p role="status">인증 상태를 확인하고 있습니다.</p> : !user?.admin ?
        <form className="space-y-4" onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setBusy(true); setStatus('');
          void api('auth/login', 'POST', { username: data.get('username'), password: data.get('password') })
            .then(() => location.reload()).catch(error => setStatus(error.message)).finally(() => setBusy(false));
        }}>
          <h2>관리자 인증</h2>
          <label className="block">아이디<input className="ml-3 border p-2" name="username" autoComplete="username" required maxLength={255} /></label>
          <label className="block">비밀번호<input className="ml-3 border p-2" name="password" type="password" autoComplete="current-password" required maxLength={1024} /></label>
          <button className="control border" disabled={busy || !authEnabled}>로그인</button>
          {!authEnabled && <p>서버의 관리자 인증 설정이 필요합니다.</p>}
        </form> : <>
          <button className="control border" onClick={() => { if (!canLeave()) return; void api('auth/logout', 'POST', {}).then(() => location.reload()).catch(error => setStatus(error.message)); }}>로그아웃</button>
          <nav aria-label="자료 관리 메뉴" className="flex gap-2">
            {([['dialogues', '대화 자료'], ['news', '영어뉴스']] as const).map(([value, label]) => <button key={value} className={`control border ${tab === value ? 'border-accent text-accent' : 'border-edge'}`} aria-current={tab === value ? 'page' : undefined} onClick={() => { if (value === tab || !canLeave()) return; setNewsDirty(false); setEditing(null); setTab(value); }}>{label}</button>)}
          </nav>
          {tab === 'news' ? <NewsAdministration onImported={onReloadLessons} canImport={canImport} onDirtyChange={setNewsDirty} /> : editing ? <LessonJsonEditor key={editing.id} lesson={editing} canEdit={canImport} onSaved={onReloadLessons} onDirtyChange={setNewsDirty} onBack={() => { setEditing(null); setNewsDirty(false); }} /> : <>
            {canImport && <div className="flex flex-wrap gap-3">
              <label className="control cursor-pointer border">파일 등록<input aria-label="파일 등록" className="sr-only" type="file" accept=".json" multiple disabled={busy} onChange={event => { void onImportFiles(event.target.files); event.target.value = ''; }} /></label>
              <label className="control cursor-pointer border">폴더 등록<input aria-label="폴더 등록" className="sr-only" type="file" {...{ webkitdirectory: '' }} multiple disabled={busy} onChange={event => { void onImportFiles(event.target.files, true); event.target.value = ''; }} /></label>
            </div>}
            <section><h2 className="mb-3 text-lg">등록된 리스트 ({lessons.length})</h2>
              <ul className="space-y-2">{lessons.map(lesson => <li className="rounded border border-edge p-3" key={lesson.id}>{lesson.id} · {lesson.title}{canImport && <button type="button" className="control ml-3 border border-edge" disabled={busy} aria-label={`${lesson.title} JSON 수정`} onClick={() => setEditing(lesson)}>JSON 수정</button>}{canImport && <button type="button" className="control ml-3 border border-edge" disabled={busy} aria-label={`${lesson.title} 삭제`} onClick={() => void removeLesson(lesson)}>삭제</button>}</li>)}</ul>
            </section>
          </>}
        </>}
      {status && <p role="status">{status}</p>}
      {tab === 'dialogues' && importResult && <ImportSummary result={importResult} close={() => onCloseImport()} />}
    </main>
  );

}
