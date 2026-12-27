import { StudyCheck } from './StudyCheck';
import { useIdleCounts } from '../hooks/useIdleCounts';
import { usePlayerKeyboard } from '../hooks/usePlayerKeyboard';
import { useKeyboardRate } from '../hooks/useKeyboardRate';
import { Icon } from '../ui';
import type { LearningRecords } from '../hooks/useLearningRecords';
import type { User } from '../types';
import { useEffect, useMemo, useState } from 'react';
import { filterVerbPatterns, verbPatternExamples, verbCategories, type VerbCategory, type VerbPattern, type VerbPatternInput } from '../../shared/verb-pattern';
import { api } from '../api';
import { StudyControls, useWakeLock, type Settings } from '../study';
import { useVerbPatternPlayback } from '../hooks/useVerbPatternPlayback';
import { VerbPatternEditor } from './VerbPatternEditor';
export function VerbPatternReader({ initialItems = [], canManage, settings, changeSettings, user, learning }: {
  user?: User | null; learning?: LearningRecords; initialItems?: VerbPattern[]; canManage: boolean; settings: Settings; changeSettings: (value: Settings) => void;
}) {
  const [items, setItems] = useState(initialItems);
  const [category, setCategory] = useState<VerbCategory>('to');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editor, setEditor] = useState<VerbPatternInput | VerbPattern | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VerbPattern | null>(null);
  const counts=useIdleCounts(learning);
  const visible = useMemo(() => filterVerbPatterns(items, category, search).sort((a,b)=>(counts.items.find(r=>r.kind==='verb-pattern'&&r.id===a.id)?.studyCount??0)-(counts.items.find(r=>r.kind==='verb-pattern'&&r.id===b.id)?.studyCount??0)), [items, category, search,counts.items]);
  const examples = useMemo(() => verbPatternExamples(visible), [visible]);
  const exampleTargets = useMemo(() => new Map(items.flatMap(item => verbPatternExamples([item]).map((example,index,array) => [example.key, {target:{kind:'verb-pattern' as const,id:item.id,version:item.revision,sentenceCount:array.length},index}] as const))), [items]);
  const playback = useVerbPatternPlayback(examples, settings, (key,method) => { const found = exampleTargets.get(key); if (found) learning?.heard(found.target, found.index, method); }, undefined, counts.active);
  useEffect(()=>counts.sync(playback.state),[playback.state,learning?.items]);
  const changeKeyboardRate = useKeyboardRate(settings.rate, rate => changeSettings({ ...settings, rate }));
  usePlayerKeyboard({ toggle: playback.playAll, repeatLine: () => playback.readOne(true), stop: playback.stop, move: playback.move,
    speed: changeKeyboardRate });
  const wakeStatus = useWakeLock(settings.wake);
  async function reload() {
    setLoading(true);
    try { setItems(await api<VerbPattern[]>('verb-patterns')); setError(''); }
    catch { setError('자료를 불러오지 못했습니다. 목록 새로고침으로 다시 시도해 주세요.'); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    let canceled = false;
    setLoading(true);
    void api<VerbPattern[]>('verb-patterns').then(data => { if (!canceled) setItems(data); })
      .catch(() => { if (!canceled) setError('자료를 불러오지 못했습니다. 목록 새로고침으로 다시 시도해 주세요.'); })
      .finally(() => { if (!canceled) setLoading(false); });
    return () => { canceled = true; };
  }, []);
  useEffect(()=>{const id=new URL(location.href).searchParams.get('material');const item=items.find(i=>i.id===id);if(item)setCategory(item.category);},[items]);
  useEffect(()=>{const id=new URL(location.href).searchParams.get('material');if(id)requestAnimationFrame(()=>document.querySelector(`[data-pattern-id=${CSS.escape(id)}]`)?.scrollIntoView({block:'center'}));},[category,items]);
  function edit(item?: VerbPattern) {
    playback.stop(); setDeleteTarget(null);
    setEditor(item ?? { category, subgroup: '기타', ordinal: Math.min(1000000, Math.max(0, ...items.map(v => v.ordinal)) + 1), verb: '', meaning: '', enMeaning: '', description: '', enDescription: '',
      usages: [{ label: '예문', meaning: '', enMeaning: '', description: '', enDescription: '', examples: [] }] });
  }
  // 연속된 세부 분류만 묶어 검색 결과의 표시 순서와 재생 순서를 일치시킨다.
  const groups: { name: string; items: VerbPattern[] }[] = [];
  for (const item of visible) {
    if (groups.at(-1)?.name !== item.subgroup) groups.push({ name: item.subgroup, items: [] });
    groups.at(-1)!.items.push(item);
  }
  return <main ref={playback.readerRef} className="verb-pattern-reader min-w-0 px-4 py-4 sm:px-8" aria-labelledby="verb-pattern-title">
    <div className="flex flex-wrap items-center justify-between gap-3 mb-3"><h2 id="verb-pattern-title" className="text-2xl font-bold">동사 패턴</h2>
      <div className="flex gap-2"><button className="control border border-edge" disabled={loading} onClick={() => { playback.stop(); void reload(); }}>목록 새로고침</button>{canManage && <button className="control border border-edge" onClick={() => edit()}>자료 추가</button>}</div>
    </div>
    <p className="mb-4">to부정사·동명사·동사원형의 쓰임을 비교해 보세요. 문맥에 따라 의미가 달라질 수 있습니다.</p>
    <nav aria-label="동사 패턴 분류" className="verb-categories">{Object.entries(verbCategories).map(([key,label]) => <button key={key} type="button" className="control border border-edge" aria-pressed={category === key} onClick={() => { playback.stop(); setCategory(key as VerbCategory); }}>{label}</button>)}</nav>
    <label className="verb-search">현재 분류에서 검색<input type="search" value={search} placeholder="동사, 뜻, 설명, 예문" onChange={e => { playback.stop(); setSearch(e.target.value); }} /></label>
    <p role="status" className="my-3">{verbCategories[category]} · {visible.length}개 항목 · {examples.length}개 예문{loading ? ' · 불러오는 중…' : ''}</p>
    {error && <p role="alert">{error}</p>}
    {canManage && deleteTarget && <section className="verb-delete" aria-label="동사 패턴 삭제 확인"><p><strong>{deleteTarget.verb}</strong> — {deleteTarget.meaning}</p><p>{deleteTarget.subgroup} · {deleteTarget.usages.flatMap(u => u.examples).join(' / ')}</p><p>이 항목의 설명과 예문을 모두 삭제할까요?</p><div className="flex gap-2 mt-3">
      <button className="control border border-edge" disabled={deleting} onClick={async () => {
        setDeleting(true); setError('');
        try { await api(`verb-patterns/${encodeURIComponent(deleteTarget.id)}`, 'DELETE', { expectedRevision: deleteTarget.revision }); setItems(values => values.filter(v => v.id !== deleteTarget.id)); setDeleteTarget(null); await reload(); }
        catch (e) { setError((e as Error).message); } finally { setDeleting(false); }
      }}>{deleting ? '삭제 중…' : '삭제 확인'}</button><button className="control border border-edge" disabled={deleting} onClick={() => setDeleteTarget(null)}>취소</button>
    </div></section>}
    {!loading && !visible.length && <p className="py-8">{search.trim() ? '검색 결과가 없습니다.' : '등록된 자료가 없습니다.'}</p>}
    {groups.map((group,groupIndex) => <section key={`${group.name}:${groupIndex}`} className="verb-group"><h3 className="text-lg font-bold mb-3">{group.name}</h3><div className="verb-card-grid">
      {group.items.map(item => {
        const cardExamples = verbPatternExamples([item]);
        const active = playback.scope !== 'single' && cardExamples.some(example => example.key === playback.key);
        const label = active ? playback.state === 'paused' ? '이어 듣기' : '일시정지' : '재생';
        return <article data-pattern-id={item.id} key={item.id} className={`verb-card ${item.usages.length > 1 ? 'verb-comparison' : ''}`}><header className="flex flex-wrap justify-between items-start gap-3"><div><h4 lang="en" className="text-xl font-bold">{item.verb}</h4><p>{item.meaning}</p>{user && learning?.ready && <p className="text-sm" aria-live="polite">학습 {learning?.count('verb-pattern', item.id) ?? 0}회</p>}{item.enMeaning && <p lang="en" className="verb-secondary">{item.enMeaning}</p>}</div>
        <div className="flex flex-wrap gap-2"><button type="button" className="control border border-edge gap-2" aria-label={`${item.verb} ${label}`} title={`${item.verb} ${label}`} aria-pressed={active} disabled={!cardExamples.length} onClick={() => playback.playCard(cardExamples)}><Icon name={active && playback.state === 'playing' ? 'pause' : 'play'} /><span>{label}</span></button>
        {canManage && <><button className="control border border-edge" onClick={() => edit(item)}>수정</button><button className="control border border-edge" onClick={() => { playback.stop(); setEditor(null); setError(''); setDeleteTarget(item); }}>삭제</button></>}</div>
      </header>{item.description && <p className="mt-3 whitespace-pre-wrap">{item.description}</p>}{item.enDescription && <p lang="en" className="verb-secondary mt-2">{item.enDescription}</p>}
        <div className="verb-usages">{item.usages.map((usage,ui) => <section key={ui} className="verb-usage"><h5 className="font-semibold">{usage.label}</h5>{usage.meaning && usage.meaning !== item.meaning && <p>{usage.meaning}</p>}{usage.enMeaning && usage.enMeaning !== item.enMeaning && <p lang="en" className="verb-secondary">{usage.enMeaning}</p>}{usage.description && <p className="whitespace-pre-wrap mt-2">{usage.description}</p>}{usage.enDescription && <p lang="en" className="verb-secondary mt-2">{usage.enDescription}</p>}
          {usage.examples.map((en,ei) => { const key = `${item.id}:${item.revision}:${ui}:${ei}`; const found = exampleTargets.get(key); const complete = !!found && !!learning?.isHeard(found.target, found.index); return <button key={ei} type="button" lang="en" className="verb-example" data-study-complete={complete || undefined} aria-label={`예문 재생: ${en}${complete ? ' · 이번 회차 학습 완료' : ''}`} aria-current={playback.key === key ? 'true' : undefined} onClick={() => playback.playExample({ en, key })}>{en}<span aria-hidden="true"> ▶</span><StudyCheck complete={complete} /></button>; })}
        </section>)}</div>
      </article>; })}
    </div></section>)}
    <section aria-label="동사 패턴 재생 제어" className="verb-player"><div className="flex flex-wrap items-center gap-3">
      <button className="control border border-edge" disabled={!examples.length} onClick={playback.playAll}>{playback.scope === 'all' && playback.state !== 'stopped' ? playback.state === 'paused' ? '전체 이어 듣기' : '전체 일시정지' : '전체 재생'}</button>
      {playback.scope !== 'all' && playback.state !== 'stopped' && <button className="control border border-edge" onClick={playback.toggle}>{playback.state === 'paused' ? '이어 듣기' : '일시정지'}</button>}
      <button className="control border border-edge" disabled={playback.state === 'stopped'} onClick={playback.stop}>정지</button>
      <label className="flex gap-2 items-center"><input type="checkbox" checked={playback.repeat} onChange={e => playback.changeRepeat(e.target.checked)} />전체 반복</label>
      <button className="control border border-edge" disabled={!examples.length} onClick={() => playback.readOne()}>한 문장 읽기</button>
      <button className="control border border-edge" disabled={!examples.length} aria-pressed={playback.singleRepeat} onClick={() => playback.readOne(true)}>한 문장 반복</button>
      <StudyControls settings={settings} change={changeSettings} />
    </div><p role="status" className="mt-2 text-sm">{playback.message}</p>{wakeStatus && <p className="text-sm">{wakeStatus}</p>}</section>
    {canManage && editor && <VerbPatternEditor initial={editor} onClose={() => setEditor(null)} onSave={async item => {
      const editing = 'id' in editor;
      const saved = await api<VerbPattern>(editing ? `verb-patterns/${encodeURIComponent(editor.id)}` : 'verb-patterns', editing ? 'PUT' : 'POST', { item, ...(editing ? { expectedRevision: editor.revision } : {}) });
      setItems(values => [...values.filter(v => v.id !== saved.id), saved]); setCategory(saved.category); setSearch(''); await reload();
    }} />}
  </main>;
}
