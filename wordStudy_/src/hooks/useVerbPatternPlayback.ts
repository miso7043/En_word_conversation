import { useEffect, useRef, useState } from 'react';
import { Player } from '../news/player.mjs';
import { isVoiceSelected } from '../playback/voices';
import type { Settings } from '../study';
type Example = { en: string; key: string };
export function useVerbPatternPlayback(examples: Example[], settings: Settings, onExampleEnd?: (key: string, method: 'single' | 'continuous') => void) {
  const heard = useRef(onExampleEnd); heard.current = onExampleEnd;
  const player = useRef<Player | null>(null);
  const queue = useRef<Example[]>([]);
  const kind = useRef<'all' | 'single'>('all');
  const looping = useRef(false);
  const [repeat, setRepeat] = useState(false);
  const [snapshot, setSnapshot] = useState({ state: 'stopped', key: '', message: '' });
  useEffect(() => {
    const p = new Player(window.speechSynthesis, text => new SpeechSynthesisUtterance(text), (value, message) => {
      setSnapshot({ state: value.state, key: value.state === 'stopped' ? '' : queue.current[value.index]?.key ?? '', message });
    });
    p.onSentenceEnd = index => { const example = queue.current[index]; if (example) heard.current?.(example.key, kind.current === 'single' ? 'single' : 'continuous'); };
    p.mode = 'none'; player.current = p;
    const stop = () => p.stop();
    window.addEventListener('pagehide', stop);
    if (!window.speechSynthesis) setSnapshot({ state: 'stopped', key: '', message: '이 브라우저는 음성 재생을 지원하지 않습니다.' });
    return () => { p.cancel(); player.current = null; window.removeEventListener('pagehide', stop); };
  }, []);
  useEffect(() => { player.current?.stop(); queue.current = examples; player.current?.load(examples); }, [examples]);
  useEffect(() => { if (player.current) player.current.rate = settings.rate; }, [settings.rate]);
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    p.stop(); p.voiceAllowed = voice => isVoiceSelected(voice, settings.excludedVoiceKeys);
  }, [settings.excludedVoiceKeys]);
  function available() {
    if (typeof window.speechSynthesis !== 'undefined') return true;
    setSnapshot({ state: 'stopped', key: '', message: '이 브라우저는 음성 재생을 지원하지 않습니다.' }); return false;
  }
  function playAll() {
    const p = player.current;
    if (!p || !available() || !examples.length) return;
    kind.current = 'all'; queue.current = examples; p.load(examples); p.mode = looping.current ? 'all' : 'none';
    p.toggle();
  }
  function playExample(example: Example) {
    const p = player.current;
    if (!p || !available()) return;
    kind.current = 'single'; queue.current = [example]; p.load([example]); p.mode = 'none'; p.toggle();
  }
  function changeRepeat(value: boolean) {
    looping.current = value; setRepeat(value);
    if (player.current && kind.current === 'all') player.current.mode = value ? 'all' : 'none';
  }
  return { ...snapshot, repeat, playAll, playExample, changeRepeat, stop: () => player.current?.stop(),
    toggle: () => { if (available()) player.current?.toggle(); } };
}
