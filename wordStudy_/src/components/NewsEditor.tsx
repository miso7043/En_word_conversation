import { appBaseUrl } from '../basePath';
import { useEffect, useState } from 'react';
import { newsRevisionContent, parseNews, type NewsArticle } from '../../shared/news';
import { api } from '../api';
import { summaryCategories } from '../news/summary';

export function NewsEditor({ article, canEdit, onSaved, onBack, onDirtyChange }: {
  article: NewsArticle; canEdit: boolean; onSaved: (article: NewsArticle) => void;
  onBack: () => void; onDirtyChange: (dirty: boolean) => void;
}) {
  const [draft, setDraft] = useState<NewsArticle>(() => structuredClone(article));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [newWord, setNewWord] = useState('');
  const dirty = JSON.stringify(article) !== JSON.stringify(draft) || !!newWord.trim();
  useEffect(() => {
    onDirtyChange(dirty);
    const leaving = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault(); event.returnValue = '';
    };
    window.addEventListener('beforeunload', leaving);
    return () => { onDirtyChange(false); window.removeEventListener('beforeunload', leaving); };
  }, [dirty, onDirtyChange]);

  function change(key: Exclude<keyof NewsArticle, 'id' | 'sentences' | 'summary' | 'vocabulary'>, value: string) {
    setDraft(current => ({ ...current, [key]: value })); setMessage('');
  }
  function changeSentence(index: number, key: 'en' | 'ko', value: string) {
    setDraft(current => ({ ...current, sentences: current.sentences.map((sentence, i) => i === index ? { ...sentence, [key]: value } : sentence) }));
    setMessage('');
  }
  function addWord() {
    const word = newWord.trim();
    if (!word) return;
    if (draft.vocabulary?.some(item => item.word.toLowerCase() === word.toLowerCase())) {
      setError('이미 등록된 단어입니다.'); return;
    }
    setDraft(current => ({ ...current, vocabulary: [...(current.vocabulary ?? []), { word, description: '', lesson_id: null }] }));
    setNewWord(''); setMessage(''); setError('');
  }
  async function save() {
    setSaving(true); setMessage(''); setError('');
    try {
      if (newWord.trim()) throw new Error('입력 중인 단어의 추가 버튼을 누르거나 입력란을 비운 뒤 저장해 주세요.');
      const validated = parseNews([draft])[0];
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(newsRevisionContent(article)));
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
    <p className="text-sm text-slate-300">영문 제목은 목록 표시와 제목 읽기에 함께 사용합니다.</p>
    <fieldset disabled={saving || !canEdit} className="grid min-w-0 gap-4">
      <label className="block">영문 제목<input className="mt-1 block w-full" required value={draft.title} onChange={event => change('title', event.target.value)} /></label>
      <label className="block">제목 한국어 해석<textarea className="mt-1 block w-full rounded-lg border border-edge bg-panel p-2" rows={3} value={draft.kr_title} onChange={event => change('kr_title', event.target.value)} /></label>
      <p className="text-sm text-slate-300">제목 해석은 학습 화면의 해석 표시를 켜면 나타납니다. 비우면 숨깁니다.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">매체명<input className="mt-1 block w-full" value={draft.publisher} onChange={event => change('publisher', event.target.value)} /></label>
        <label className="block">발행일<input className="mt-1 block w-full" placeholder="YYYY-MM-DD" value={draft.published_date} onChange={event => change('published_date', event.target.value)} /></label>
        <label className="block">원문 URL<input type="url" className="mt-1 block w-full" value={draft.source_url} onChange={event => change('source_url', event.target.value)} /></label>
        <label className="block">출처 링크 표시 이름<input className="mt-1 block w-full" value={draft.source_label} onChange={event => change('source_label', event.target.value)} /></label>
      </div>
      <section className="space-y-3" aria-label="6하원칙 수정">
        <h3 className="text-lg font-semibold">6하원칙</h3>
        <p className="text-sm text-slate-300">본문에서 강조할 영어 표현을 입력하세요. 빈 항목은 사용하지 않습니다.</p>
        {summaryCategories.map(item => <label key={item.label} className="block">{item.label} · {item.meaning}
          <textarea lang="en" className="mt-1 block w-full rounded-lg border border-edge bg-panel p-2" rows={2} value={draft.summary?.[item.label] ?? ''} onChange={event => {
            const value = event.target.value;
            setDraft(current => ({ ...current, summary: { ...current.summary, [item.label]: value } })); setMessage('');
          }} />
        </label>)}
      </section>
      <section className="space-y-3" aria-label="뉴스 단어 수정">
        <h3 className="text-lg font-semibold">단어 ({draft.vocabulary?.length ?? 0}개)</h3>
        <p className="text-sm text-slate-300">단어를 추가하거나 이 기사에서 삭제할 수 있습니다. 변경 후 저장을 눌러 주세요.</p>
        <ul className="space-y-2">{draft.vocabulary?.map((item, index) => <li className="flex min-w-0 items-center gap-2" key={index}>
          <span className="min-w-0 flex-1 break-words" lang="en">{item.word}</span>
          <button type="button" className="control shrink-0 border border-edge" aria-label={`${item.word} 단어 삭제`} onClick={() => {
            setDraft(current => ({ ...current, vocabulary: current.vocabulary?.filter((_, i) => i !== index) })); setMessage('');
          }}>삭제</button>
        </li>)}</ul>
        <label className="block">추가할 단어<input lang="en" className="mt-1 block w-full" value={newWord} onChange={event => { setNewWord(event.target.value); setMessage(''); }} onKeyDown={event => {
          if (event.key === 'Enter') { event.preventDefault(); addWord(); }
        }} /></label>
        <button type="button" className="control border border-edge" disabled={!newWord.trim()} onClick={addWord}>단어 추가</button>
      </section>
      <h3 className="mt-3 text-lg font-semibold">본문 영문·한국어 해석 ({draft.sentences.length}개)</h3>
      {draft.sentences.map((sentence, index) => <section className="space-y-3 rounded-lg border border-edge p-3" key={index} aria-label={`${index + 1}번 학습 구간`}>
        <h4>{index + 1}번</h4>
        <label className="block">영문<textarea lang="en" aria-label={`${index + 1}번 영문`} required className="mt-1 block w-full rounded-lg border border-edge bg-panel p-2" rows={3} value={sentence.en} onChange={event => changeSentence(index, 'en', event.target.value)} /></label>
        <label className="block">한국어 해석<textarea lang="ko" aria-label={`${index + 1}번 한국어 해석`} required className="mt-1 block w-full rounded-lg border border-edge bg-panel p-2" rows={3} value={sentence.ko} onChange={event => changeSentence(index, 'ko', event.target.value)} /></label>
      </section>)}
    </fieldset>
  </form>;
}
