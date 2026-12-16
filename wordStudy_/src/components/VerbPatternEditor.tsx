import { useEffect, useRef, useState } from 'react';
import { parseVerbPattern, verbCategories, type VerbPattern, type VerbPatternInput, type VerbUsage } from '../../shared/verb-pattern';
const emptyUsage = (): VerbUsage => ({ label: '예문', meaning: '', enMeaning: '', description: '', enDescription: '', examples: [] });
export function VerbPatternEditor({ initial, onSave, onClose }: {
  initial: VerbPatternInput | VerbPattern; onSave: (item: VerbPatternInput) => Promise<void>; onClose: () => void;
}) {
  const [draft, setDraft] = useState<VerbPatternInput>(structuredClone(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  function field<K extends keyof VerbPatternInput>(key: K, value: VerbPatternInput[K]) { setDraft(v => ({ ...v, [key]: value })); }
  function usage(index: number, patch: Partial<VerbUsage>) { field('usages', draft.usages.map((u, i) => i === index ? { ...u, ...patch } : u)); }
  return <dialog ref={dialog} className="verb-editor" aria-labelledby="verb-editor-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <form onSubmit={async event => {
      event.preventDefault(); setError('');
      let item;
      try { item = parseVerbPattern({ ...draft, usages: draft.usages.map(u => ({ ...u, examples: u.examples.filter(e => e.trim()) })) }); } catch (e) { setError((e as Error).message); return; }
      setBusy(true);
      try { await onSave(item); onClose(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
    }}>
      <div className="flex items-center justify-between gap-4"><h2 id="verb-editor-title" className="text-xl font-bold">{'id' in initial ? '동사 패턴 수정' : '동사 패턴 추가'}</h2><button type="button" disabled={busy} className="control border border-edge" onClick={onClose}>닫기</button></div>
      <fieldset disabled={busy} className="grid gap-4 mt-4">
        <label>분류<select value={draft.category} onChange={e => field('category', e.target.value as VerbPatternInput['category'])}>{Object.entries(verbCategories).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>세부 분류<input required maxLength={200} value={draft.subgroup} onChange={e => field('subgroup', e.target.value)} /></label>
        <label>표시 순서<input required type="number" min={0} max={1000000} step={1} value={draft.ordinal} onChange={e => field('ordinal', e.target.valueAsNumber)} /></label>
        <label>동사·표현<input autoFocus required maxLength={200} value={draft.verb} onChange={e => field('verb', e.target.value)} /></label>
        {([['meaning','한국어 뜻'],['enMeaning','영어 뜻'],['description','설명'],['enDescription','영어 설명']] as const).map(([key,label]) => <label key={key}>{label}<textarea aria-label={label} required={key === 'meaning'} maxLength={4000} rows={2} value={draft[key]} onChange={e => field(key, e.target.value)} /></label>)}
        {draft.usages.map((u,index) => <fieldset key={index} className="verb-usage-editor"><legend>용법 {index + 1}</legend>
          {([['label','용법 이름'],['meaning','용법 뜻'],['enMeaning','용법 영어 뜻'],['description','용법 설명'],['enDescription','용법 영어 설명']] as const).map(([key,label]) => <label key={key}>{label}<textarea aria-label={label} required={key === 'label'} maxLength={key === 'label' ? 200 : 4000} rows={2} value={u[key]} onChange={e => usage(index, { [key]: e.target.value })} /></label>)}
          <label>영어 예문 (한 줄에 하나)<textarea aria-label="영어 예문 (한 줄에 하나)" lang="en" rows={4} value={u.examples.join('\n')} onChange={e => usage(index, { examples: e.target.value.split('\n') })} /></label>
          <button type="button" disabled={draft.usages.length <= 1} className="control border border-edge" onClick={() => field('usages', draft.usages.filter((_,i) => i !== index))}>용법 삭제</button>
        </fieldset>)}
        <button type="button" className="control border border-edge" disabled={draft.usages.length >= 20} onClick={() => field('usages', [...draft.usages, emptyUsage()])}>용법 추가</button>
        <p>예문을 비우면 뜻·설명만 있는 활용 팁으로 저장합니다. 비교할 용법은 한 항목에 추가하세요.</p>
        {error && <p role="alert">{error}</p>}
        <button className="control border border-edge" type="submit">{busy ? '저장 중…' : '저장'}</button>
      </fieldset>
    </form>
  </dialog>;
}
