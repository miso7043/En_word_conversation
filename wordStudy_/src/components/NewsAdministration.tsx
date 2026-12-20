import { NewsEditor } from './NewsEditor';
import { useEffect, useState } from 'react';
import { newsRevisionContent, parseNews, type NewsArticle } from '../../shared/news';
import { api } from '../api';

export function NewsAdministration({ canImport, onDirtyChange, onImported }: { onImported?: () => Promise<unknown>; canImport: boolean; onDirtyChange: (dirty: boolean) => void }) {
  const [selectedId, setSelectedId] = useState('');
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    void api<NewsArticle[]>('news/articles').then(items => { if (active) setArticles(items); })
      .catch(() => { if (active) setError('뉴스 목록을 불러오지 못했습니다. 새로고침해 주세요.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function upload(file: File) {
    setBusy(true); setMessage(''); setError('');
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error('4MB 이하 JSON 파일을 선택하세요.');
      let raw: unknown;
      try { raw = JSON.parse((await file.text()).replace(/^\uFEFF/, '')); }
      catch { throw new Error('JSON 파일을 읽지 못했습니다. 파일 내용을 확인하세요.'); }
      const parsedArticles = parseNews(raw);
      const result = await api<{ added: number; skipped: number }>('news/import', 'POST', parsedArticles);
      setMessage(`${file.name}: ${result.added}개 등록 · ${result.skipped}개 건너뛰기`);
      try { setArticles(await api<NewsArticle[]>('news/articles')); await onImported?.(); }
      catch { setError('저장은 완료했지만 목록을 갱신하지 못했습니다. 새로고침해 주세요.'); }
    } catch (failure) { setError(failure instanceof Error ? failure.message : '뉴스를 저장하지 못했습니다.'); }
    finally { setBusy(false); }
  }

  const selected = articles.find(article => article.id === selectedId);
  async function remove(article: NewsArticle) {
    if (busy || !canImport || !window.confirm(`“${article.title}” 기사를 삭제할까요? 본문과 한국어 해석도 함께 삭제됩니다.`)) return;
    setBusy(true); setMessage(''); setError('');
    try {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(newsRevisionContent(article)));
      const expectedRevision = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      await api(`news/articles/${encodeURIComponent(article.id)}`, 'DELETE', { expectedRevision });
      setArticles(items => items.filter(item => item.id !== article.id));
      setMessage('기사를 삭제했습니다.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : '기사를 삭제하지 못했습니다.'); }
    finally { setBusy(false); }
  }
  if (selected) return <NewsEditor key={selected.id} article={selected} canEdit={canImport} onDirtyChange={onDirtyChange}
    onBack={() => { setSelectedId(''); setMessage(''); setError(''); }}
    onSaved={saved => setArticles(items => items.map(article => article.id === saved.id ? saved : article))} />;

  return <section aria-busy={busy || loading} className="space-y-4" aria-labelledby="news-management-title">
    <h2 id="news-management-title" className="text-lg font-semibold">영어뉴스 관리</h2>
    <p className="text-sm text-slate-300">영문·한국어 해석이 담긴 뉴스 JSON 파일을 선택하면 저장합니다. 파일명과 관계없이 같은 기사 ID는 건너뛰며 기존 내용을 보존합니다.</p>
    {canImport ? <label className={`control inline-flex border border-edge ${busy || loading ? 'opacity-50' : 'cursor-pointer'}`}>
      {busy ? '뉴스 저장 중…' : '뉴스 JSON 업로드'}
      <input type="file" accept=".json,application/json" className="sr-only" aria-label="뉴스 JSON 업로드" disabled={busy || loading} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void upload(file);
      }} />
    </label> : <p>뉴스 등록이 비활성화되어 있습니다.</p>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {loading ? <p role="status">뉴스 목록을 불러오는 중입니다.</p> : <>
      <h3>등록된 뉴스 ({articles.length})</h3>
      <ul className="space-y-2">{articles.map(article => <li className="rounded border border-edge p-3" key={article.id}>
        <button type="button" className="w-full text-left text-accent underline" disabled={busy} onClick={() => setSelectedId(article.id)} aria-label={`${article.title} 수정`}>{article.title}</button>
        <p className="break-all text-sm text-slate-300">{article.id} · {article.sentences.length}개 학습 구간</p>
        <div className="mt-2 flex gap-2">
          <button type="button" className="control border border-edge" disabled={busy} onClick={() => setSelectedId(article.id)} aria-label={`${article.title} 수정하기`}>수정</button>
          {canImport && <button type="button" className="control border border-edge" disabled={busy} onClick={() => void remove(article)} aria-label={`${article.title} 삭제`}>삭제</button>}
        </div>
      </li>)}</ul>
    </>}
  </section>;
}
