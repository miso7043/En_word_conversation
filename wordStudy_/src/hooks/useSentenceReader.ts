import { useEffect, useRef, useState } from 'react';
import { useWakeLock, type Settings } from '../study';

const sentenceSegmenter = new Intl.Segmenter('en', { granularity: 'sentence' });

export function useSentenceReader(settings: Settings) {
  const [paused, setPaused] = useState(false);
  const config = useRef(settings); config.current = settings;
  const [text, setText] = useState(() => { try { return localStorage.getItem('sentence-reader-text') ?? ''; } catch { return ''; } });
  const [selected, setSelected] = useState<number[]>([]);
  const sentences = text.split(/\r?\n/).flatMap(line =>
    Array.from(sentenceSegmenter.segment(line), part => part.segment.trim()).filter(Boolean)
  );
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState('');
  const [repeat, setRepeat] = useState(false);
  const repeating = useRef(false);
  const active = useRef<SpeechSynthesisUtterance | null>(null);
  const previousVoice = useRef('');
  const synth = window.speechSynthesis;
  const voiceKey = (voice: SpeechSynthesisVoice) => voice.voiceURI || `${voice.name}:${voice.lang}`;

  useEffect(() => {
    function refresh() {
      const found = new Map<string, SpeechSynthesisVoice>();
      for (const voice of synth?.getVoices() ?? []) {
        if (/^en(?:[-_]|$)/i.test(voice.lang)) found.set(voiceKey(voice), voice);
      }
      setVoices([...found.values()]);
    }
    function cancel() {
      if (active.current) {
        active.current = null;
        synth?.cancel();
      }
    }
    refresh();
    synth?.addEventListener('voiceschanged', refresh);
    window.addEventListener('pagehide', cancel);
    return () => {
      synth?.removeEventListener('voiceschanged', refresh);
      window.removeEventListener('pagehide', cancel);
      cancel();
    };
  }, [synth]);

  function stop() {
    active.current = null;
    synth?.cancel();
    setPlaying(false);
    setPaused(false);
    setMessage('재생을 정지했습니다.');
  }

  function speak(queue: string[], index = 0, loopSelection = false) {
    const available = (synth?.getVoices() ?? []).filter(voice => /^en(?:[-_]|$)/i.test(voice.lang));
    const alternatives = available.filter(voice => voiceKey(voice) !== previousVoice.current);
    const pool = alternatives.length ? alternatives : available;
    const voice = pool[Math.floor(Math.random() * pool.length)];
    if (!voice) {
      active.current = null;
      setPlaying(false);
      setPaused(false);
      setMessage('재생할 목소리가 없습니다.');
      return;
    }
    previousVoice.current = voiceKey(voice);
    const utterance = new SpeechSynthesisUtterance(queue[index]);
    utterance.voice = voice;
    utterance.lang = voice.lang.replaceAll('_', '-');
    utterance.rate = config.current.rate;
    active.current = utterance;
    setPlaying(true);
    setPaused(false);
    const label = `${voice.name} (${voice.lang})`;
    setMessage(`재생 중 · ${label}`);
    utterance.onend = () => {
      if (active.current !== utterance) return;
      if (loopSelection || repeating.current) speak(queue, (index + 1) % queue.length, loopSelection);
      else {
        active.current = null;
        setPlaying(false);
        setMessage(`재생 완료 · ${label}`);
      }
    };
    utterance.onerror = () => {
      if (active.current !== utterance) return;
      active.current = null;
      setPlaying(false);
      setPaused(false);
      setMessage('음성 재생 중 오류가 발생했습니다.');
    };
    if (synth.paused) synth.resume();
    synth.speak(utterance);
  }

  const wakeStatus = useWakeLock(playing, settings.wake);
  const status = paused ? '일시정지됨' : message || (!synth ? '이 브라우저는 음성 재생을 지원하지 않습니다.'
    : voices.length ? `사용 가능한 영어 목소리 ${voices.length}개 · 재생할 때 무작위로 선택합니다.`
      : '사용 가능한 영어 목소리가 아직 없습니다.');

  function toggle() {
    if ((!playing || paused) && !(synth?.getVoices() ?? []).some(voice => /^en(?:[-_]|$)/i.test(voice.lang))) {
      window.alert('재생할 목소리가 없습니다.');
      return;
    }
    if (playing) {
      if (paused) synth.resume(); else synth.pause();
      setPaused(!paused);
    } else {
      const queue = sentences.filter((_, index) => selected.includes(index));
      if (queue.length) speak(queue, 0, true);
      else if (text.trim()) speak([text.trim()]);
    }
  }
  function changeText(value: string) {
    if (active.current) stop();
    setSelected([]);
    setText(value);
    try { localStorage.setItem('sentence-reader-text', value); } catch { /* 저장 실패 시에도 입력 유지 */ }
  }
  function changeRepeat(value: boolean) { repeating.current = value; setRepeat(value); }
  function changeSelection(index: number, checked: boolean) {
    if (active.current) stop();
    setSelected(current => checked ? [...current, index] : current.filter(item => item !== index));
  }
  return { text, sentences, selected, changeSelection, playing, paused, repeat, status, wakeStatus, toggle, stop, changeText, changeRepeat };
}
