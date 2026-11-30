import { appBaseUrl } from '../basePath';
import { useEffect, useState } from 'react';
import { parseNews, type NewsArticle } from '../../shared/news';
import { api } from '../api';

export function NewsEditor({ article, canEdit, onSaved, onBack, onDirtyChange }: {
  article: NewsArticle; canEdit: boolean; onSaved: (article: NewsArticle) => void;
  onBack: () => void; onDirtyChange: (dirty: boolean) => void;
}) {
  const [draft, setDraft] = useState<NewsArticle>(() => structuredClone(article));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const dirty = JSON.stringify(article) !== JSON.stringify(draft);
  useEffect(() => {
    onDirtyChange(dirty);
    const leaving = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault(); event.returnValue = '';
    };
    window.addEventListener('beforeunload', leaving);
    return () => { onDirtyChange(false); window.removeEventListener('beforeunload', leaving); };
  }, [dirty, onDirtyChange]);

  function change(key: Exclude<keyof NewsArticle, 'id' | 'sentences'>, value: string) {
    setDraft(current => ({ ...current, [key]: value })); setMessage('');
  }
  function changeSentence(index: number, key: 'en' | 'ko', value: string) {
    setDraft(current => ({ ...current, sentences: current.sentences.map((sentence, i) => i === index ? { ...sentence, [key]: value } : sentence) }));
    setMessage('');
  }
  async function save() {
    setSaving(true); setMessage(''); setError('');
    try {
      const validated = parseNews([draft])[0];
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(parseNews([article])[0])));
      const expectedRevision = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      const saved = await api<NewsArticle>(`news/articles/${encodeURIComponent(article.id)}`, 'PUT', { expectedRevision, article: validated });
      setDraft(structuredClone(saved)); onSaved(saved); setMessage('저장했습니다. 학습 화면을 새로고침하면 반영됩니다.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : '저장하지 못했습니다. 입력한 내용은 유지됩니다.'); }
    finally { setSaving(false); }
  }
  function back() {
    if (dirty && !window.confirm('저장하지 않은 수정 내용이 있습니다. 저장하지 않고 목록으로 돌아갈까요?')) return;
    onBack();
  }

  return <form className="space-y-5" aria-labelledby="news-editor-title" aria-busy={saving} onSubmit={event => { event.preventDefault(); if (!saving && dirty && canEdit) void save(); }}>
    <div className="sticky top-0 z-10 space-y-2 border-b border-edge bg-panel py-3">
      <h2 id="news-editor-title" className="text-xl font-semibold">영어뉴스 수정</h2>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="control border border-edge" disabled={saving} onClick={back}>목록으로</button>
        <button type="submit" className="control bg-accent text-slate-950" disabled={!canEdit || !dirty || saving}>{saving ? '저장 중…' : '저장'}</button>
        <a className="control text-accent underline" href={`${appBaseUrl}?tab=news&article=${encodeURIComponent(article.id)}`} target="_blank" rel="noopener noreferrer">학습 화면 보기</a>
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
    <p className="break-all text-sm text-slate-300">기사 ID: {article.id}</p>
    {!canEdit && <p role="status">관리자 저장 기능이 비활성화되어 있습니다.</p>}
    <p className="text-sm text-slate-300">제목을 바꿀 때는 목록 제목과 본문 제목을 함께 확인하세요.</p>
    <fieldset disabled={saving || !canEdit} className="grid min-w-0 gap-4">
      <label className="block">목록 제목<input className="mt-1 block w-full" required value={draft.title} onChange={event => change('title', event.target.value)} /></label>
      <label className="block">본문 제목 · 제목 읽기<input className="mt-1 block w-full" placeholder="비워 두면 목록 제목을 사용합니다" value={draft.heading} onChange={event => change('heading', event.target.value)} /></label>
      <label className="block">부제 · 제목 아래 설명<textarea className="mt-1 block w-full rounded-lg border border-edge bg-panel p-2" rows={3} value={draft.subtitle} onChange={event => change('subtitle', event.target.value)} /></label>
      <p className="text-sm text-slate-300">부제를 비우면 제목 아래 설명을 숨깁니다. 부제와 본문 문장의 해석은 별도로 저장됩니다.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">매체명<input className="mt-1 block w-full" value={draft.publisher} onChange={event => change('publisher', event.target.value)} /></label>
        <label className="block">발행일<input className="mt-1 block w-full" placeholder="YYYY-MM-DD" value={draft.published_date} onChange={event => change('published_date', event.target.value)} /></label>
        <label className="block">원문 URL<input type="url" className="mt-1 block w-full" value={draft.source_url} onChange={event => change('source_url', event.target.value)} /></label>
        <label className="block">출처 링크 표시 이름<input className="mt-1 block w-full" value={draft.source_label} onChange={event => change('source_label', event.target.value)} /></label>
      </div>
      <h3 className="mt-3 text-lg font-semibold">본문 영문·한국어 해석 ({draft.sentences.length}개)</h3>
      {draft.sentences.map((sentence, index) => <section className="space-y-3 rounded-lg border border-edge p-3" key={index} aria-label={`${index + 1}번 학습 구간`}>
        <h4>{index + 1}번</h4>
        <label className="block">영문<textarea lang="en" aria-label={`${index + 1}번 영문`} required className="mt-1 block w-full rounded-lg border border-edge bg-panel p-2" rows={3} value={sentence.en} onChange={event => changeSentence(index, 'en', event.target.value)} /></label>
        <label className="block">한국어 해석<textarea lang="ko" aria-label={`${index + 1}번 한국어 해석`} required className="mt-1 block w-full rounded-lg border border-edge bg-panel p-2" rows={3} value={sentence.ko} onChange={event => changeSentence(index, 'ko', event.target.value)} /></label>
      </section>)}
    </fieldset>
  </form>;
}
