import { useEffect, useId, useRef, useState } from 'react';
import { readStored, writeStored } from './storage';
import { Icon, useToast } from './ui';
import { highlightParts } from './highlight';
import { VoiceSettings } from './components/VoiceSettings';
export type Settings = { rate: number; repeat: number; hideEnglish: boolean; hideMeaning: boolean;
  role: string; wake: boolean; readDescription: boolean; excludedVoiceKeys?: string[] };
const defaults: Settings = { rate: .95, repeat: 1, hideEnglish: false, hideMeaning: false, role: '', wake: true, readDescription: true, excludedVoiceKeys: [] };
export function useSettings() {
  function loadSettings(): Settings {
    const raw = readStored<Partial<Settings>>('study-settings-v1', {});
    return { ...defaults, rate: clamp(raw?.rate, .5, 1.5, .95), repeat: Math.round(clamp(raw?.repeat, 1, 10, 1)),
      excludedVoiceKeys: Array.isArray(raw.excludedVoiceKeys) ? [...new Set(raw.excludedVoiceKeys.filter((key): key is string => typeof key === 'string'))] : [],
      readDescription: raw.readDescription !== false,
      hideEnglish: raw.hideEnglish === true, hideMeaning: raw.hideMeaning === true, wake: raw.wake !== false };
  }
  const [settings, setSettings] = useState<Settings>(defaults);
  const [ready, setReady] = useState(false);
  useEffect(() => { setSettings(loadSettings()); setReady(true); }, []);
  useEffect(() => {
    if (ready) writeStored('study-settings-v1', { ...settings, role: '' });
  }, [settings, ready]);
  return [settings, setSettings] as const;
}
function clamp(value: unknown, min: number, max: number, fallback: number) { return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback; }
export function StudyControls({ settings: s, change, speakers = [], count = 0 }: { settings: Settings; change: (next: Settings) => void; speakers?: string[]; count?: number }) {
  const notify = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  return <div className="study-settings-trigger ml-auto shrink-0">
    <button className="icon-button border border-edge" type="button" aria-label="학습 설정" title="학습 설정" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}><Icon name="settings" /></button>
    <dialog ref={dialog} aria-labelledby={title} className="study-controls m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-edge bg-panel p-5 text-slate-100 backdrop:bg-black/60" onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) event.currentTarget.close();
    }}>
      <div className="mb-5 flex items-center justify-between gap-3"><h2 id={title} className="text-xl font-bold">학습 설정</h2><form method="dialog"><button autoFocus className="control border border-edge">닫기</button></form></div>
      <div className="grid gap-5">
        <label className="flex items-center justify-between gap-3">속도 <input aria-label="재생 속도" type="number" min="0.5" max="1.5" step="0.05" value={s.rate} onChange={e => change({ ...s, rate: clamp(+e.target.value, .5, 1.5, .95) })} /></label>
        {!!count && <label className="flex items-center justify-between gap-3">문장 반복 <input type="number" min="1" max="10" value={s.repeat} onChange={e => change({ ...s, repeat: Math.round(clamp(+e.target.value, 1, 10, 1)) })} /></label>}
        {(['readDescription', 'hideEnglish', 'hideMeaning', 'wake'] as const).filter(key => count > 0 || key === 'wake').map(key => <label key={key} className="flex items-center gap-2"><input type="checkbox" checked={s[key]} onChange={e => { change({ ...s, [key]: e.target.checked }); notify(`${({ readDescription: '한국어 설명 읽기', hideEnglish: '영어 가리기', hideMeaning: '해석 가리기', wake: '화면 유지' })[key]} ${e.target.checked ? '켬' : '끔'}`); }} /> {({ readDescription: '한국어 설명 읽기', hideEnglish: '영어 가리기', hideMeaning: '해석 가리기', wake: '화면 유지' })[key]}</label>)}
        {!!count && <label className="flex items-center justify-between gap-3">내 역할 <select aria-label="내 역할" value={s.role} onChange={e => change({ ...s, role: e.target.value })}><option value="">모두 읽기</option>{speakers.map(speaker => <option key={speaker}>{speaker}</option>)}</select></label>}
        <VoiceSettings settings={s} change={change} dialogue={count > 0} />
      </div>
    </dialog>
  </div>;
}

export function Concealed({ text, hidden, phrases = [], label }: { text: string; hidden: boolean; phrases?: string[]; label: '영어 보기' | '해석 보기' }) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [hidden, text]);
  if (hidden && !open) return <button className="control border border-edge" onClick={() => setOpen(true)}>{label}</button>;
  return <>{highlightParts(text, phrases).map((part, i) => part.highlighted ? <mark key={i}>{part.text}</mark> : part.text)}</>;
}
export function useWakeLock(enabled: boolean) {
  const [status, setStatus] = useState('');
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let disposed = false;
    let acquiring = false;
    const wake = navigator.wakeLock;
    async function release() {
      const previous = lock;
      lock = undefined;
      try { await previous?.release(); } catch { /* 브라우저가 이미 해제한 잠금은 무시 */ }
    }
    async function acquire() {
      if (disposed || !enabled || document.visibilityState !== 'visible') return;
      if (acquiring || lock && !lock.released) return;
      if (!window.isSecureContext) { setStatus('화면 유지는 HTTPS 접속에서 사용할 수 있습니다.'); return; }
      if (!wake) { setStatus('이 환경에서는 화면 유지를 지원하지 않습니다.'); return; }
      acquiring = true;
      try {
        const next = await wake.request('screen');
        if (disposed || document.visibilityState !== 'visible') { await next.release(); return; }
        lock = next;
        setStatus('');
        next.addEventListener('release', () => {
          if (disposed || lock !== next) return;
          lock = undefined;
          setStatus('화면 유지가 해제되었습니다. 화면을 누르면 다시 시도합니다.');
        }, { once: true });
      } catch {
        if (!disposed) setStatus('화면 유지 요청이 거부되었습니다. 화면을 누르면 다시 시도합니다.');
      } finally { acquiring = false; }
    }
    function visibilityChanged() {
      if (document.visibilityState === 'visible') void acquire();
      else void release();
    }
    setStatus('');
    void acquire();
    // 최초 요청이 거부되거나 OS에서 해제했을 때 사용자 동작으로 재시도한다.
    document.addEventListener('click', acquire);
    document.addEventListener('visibilitychange', visibilityChanged);
    window.addEventListener('pagehide', release);
    window.addEventListener('pageshow', acquire);
    return () => {
      disposed = true;
      void release();
      document.removeEventListener('click', acquire);
      document.removeEventListener('visibilitychange', visibilityChanged);
      window.removeEventListener('pagehide', release);
      window.removeEventListener('pageshow', acquire);
    };
  }, [enabled]);
  return status;
}
