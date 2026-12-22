import { useEffect, useRef, useState } from 'react';
import { VerbPatternPlayer, type VerbExample } from '../verb-patterns/player.mjs';
import { isVoiceSelected } from '../playback/voices';
import type { Settings } from '../study';
export function useVerbPatternPlayback(examples: VerbExample[], settings: Settings, onExampleEnd?: (key: string, method: 'single' | 'continuous') => void, PlayerClass: typeof VerbPatternPlayer = VerbPatternPlayer, activity?: { current: boolean }) {
  const readerRef = useRef<HTMLElement>(null);
  const heard = useRef(onExampleEnd); heard.current = onExampleEnd;
  const player = useRef<VerbPatternPlayer | null>(null);
  const [repeat, setRepeat] = useState(false);
  const [snapshot, setSnapshot] = useState({ state: 'stopped', key: '', scope: 'all', singleRepeat: false, message: '' });
  useEffect(() => {
    const p = new PlayerClass(window.speechSynthesis, text => new SpeechSynthesisUtterance(text), (value, message) => {
      // 학습 기록 응답과 재생 시작이 같은 렌더에 도착해도 순서를 고정한다.
      if (activity) activity.current = value.state !== 'stopped';
      setSnapshot({ state: value.state, key: value.key, scope: value.scope, singleRepeat: value.engine.mode === 'one', message });
    }, (key, method) => heard.current?.(key, method));
    player.current = p;
    const stop = () => p.stop(); window.addEventListener('pagehide', stop);
    return () => { p.cancel(); player.current = null; window.removeEventListener('pagehide', stop); };
  }, [PlayerClass, activity]);
  useEffect(() => { player.current?.load(examples); }, [examples]);
  useEffect(() => { if (player.current) player.current.engine.rate = settings.rate; }, [settings.rate]);
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    p.stop(); p.engine.voiceAllowed = voice => isVoiceSelected(voice, settings.excludedVoiceKeys);
  }, [settings.excludedVoiceKeys]);
  // 강조 구간이 재생바에 가려지지 않도록, 문장이 바뀔 때만 화면 안으로 이동한다.
  useEffect(() => {
    if (snapshot.state !== 'playing' || !snapshot.key) return;
    const frame = requestAnimationFrame(() => {
      const reader = readerRef.current;
      const current = reader?.querySelector<HTMLElement>('[aria-current="true"]');
      if (!current) return;
      const playerHeight = reader?.querySelector('.verb-player')?.getBoundingClientRect().height ?? 0;
      const top = 16, bottom = window.innerHeight - playerHeight - 16;
      const bounds = current.getBoundingClientRect();
      if (bounds.top >= top && bounds.bottom <= bottom) return;
      const availableHeight = Math.max(0, bottom - top);
      const offset = top + Math.max(0, (availableHeight - bounds.height) / 2);
      window.scrollTo({ top: window.scrollY + bounds.top - offset,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    });
    return () => cancelAnimationFrame(frame);
  }, [snapshot.key, snapshot.state]);
  function available() {
    if (typeof window.speechSynthesis !== 'undefined') return true;
    setSnapshot(value => ({ ...value, state: 'stopped', key: '', message: '이 브라우저는 음성 재생을 지원하지 않습니다.' })); return false;
  }
  function changeRepeat(value: boolean) { setRepeat(value); player.current?.setRepeat(value); }
  return { ...snapshot, readerRef, repeat, changeRepeat, stop: () => player.current?.stop(),
    move: (direction: -1 | 1) => player.current?.move(direction),
    readOne: (repeat = false) => { if (available()) player.current?.readOne(repeat); },
    playAll: () => { if (available()) player.current?.playAll(); },
    playCard: (card: VerbExample[]) => { if (available()) player.current?.playCard(card); },
    playExample: (example: VerbExample) => { if (available()) player.current?.playExample(example); },
    toggle: () => { if (available()) player.current?.toggle(); } };
}
