import { useEffect, useRef, useState } from 'react';
import { VerbPatternPlayer, type VerbExample } from '../verb-patterns/player.mjs';
import { isVoiceSelected } from '../playback/voices';
import type { Settings } from '../study';
export function useVerbPatternPlayback(examples: VerbExample[], settings: Settings, onExampleEnd?: (key: string, method: 'single' | 'continuous') => void, PlayerClass: typeof VerbPatternPlayer = VerbPatternPlayer) {
  const heard = useRef(onExampleEnd); heard.current = onExampleEnd;
  const player = useRef<VerbPatternPlayer | null>(null);
  const [repeat, setRepeat] = useState(false);
  const [snapshot, setSnapshot] = useState({ state: 'stopped', key: '', scope: 'all', message: '' });
  useEffect(() => {
    const p = new PlayerClass(window.speechSynthesis, text => new SpeechSynthesisUtterance(text), (value, message) => {
      setSnapshot({ state: value.state, key: value.key, scope: value.scope, message });
    }, (key, method) => heard.current?.(key, method));
    player.current = p;
    const stop = () => p.stop(); window.addEventListener('pagehide', stop);
    return () => { p.cancel(); player.current = null; window.removeEventListener('pagehide', stop); };
  }, [PlayerClass]);
  useEffect(() => { player.current?.load(examples); }, [examples]);
  useEffect(() => { if (player.current) player.current.engine.rate = settings.rate; }, [settings.rate]);
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    p.stop(); p.engine.voiceAllowed = voice => isVoiceSelected(voice, settings.excludedVoiceKeys);
  }, [settings.excludedVoiceKeys]);
  function available() {
    if (typeof window.speechSynthesis !== 'undefined') return true;
    setSnapshot(value => ({ ...value, state: 'stopped', key: '', message: '이 브라우저는 음성 재생을 지원하지 않습니다.' })); return false;
  }
  function changeRepeat(value: boolean) { setRepeat(value); player.current?.setRepeat(value); }
  return { ...snapshot, repeat, changeRepeat, stop: () => player.current?.stop(),
    playAll: () => { if (available()) player.current?.playAll(); },
    playCard: (card: VerbExample[]) => { if (available()) player.current?.playCard(card); },
    playExample: (example: VerbExample) => { if (available()) player.current?.playExample(example); },
    toggle: () => { if (available()) player.current?.toggle(); } };
}
