import { useEffect, useMemo, useRef, useState } from 'react';
import { useWakeLock, type Settings } from '../study';
import { isVoiceSelected } from '../playback/voices';

const sentenceSegmenter = new Intl.Segmenter('en', { granularity: 'sentence' });

export function useSentenceReader(settings: Settings) {
  const [paused, setPaused] = useState(false);
  const config = useRef(settings); config.current = settings;
  const [text, setText] = useState('');
  useEffect(() => { try { setText(localStorage.getItem('sentence-reader-text') ?? ''); } catch { /* 저장소 접근 실패 시 빈 입력 유지 */ } }, []);
  const sentences = useMemo(() => text.split(/\r?\n/).flatMap(line =>
    Array.from(sentenceSegmenter.segment(line), part => part.segment.trim()).filter(Boolean)
  ), [text]);
  const [singleRepeat, setSingleRepeat] = useState(false);
  const singleRepeating = useRef(false);
  const [sentenceIndex, setSentenceIndex] = useState(0);
  const currentSentence = useRef(0);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voicesReady, setVoicesReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState('');
  const [repeat, setRepeat] = useState(false);
  const repeating = useRef(false);
  const active = useRef<SpeechSynthesisUtterance | null>(null);
  const previousVoice = useRef('');
  const synth = typeof window === 'undefined' ? undefined : window.speechSynthesis;
  const voiceKey = (voice: SpeechSynthesisVoice) => voice.voiceURI || `${voice.name}:${voice.lang}`;

  useEffect(() => {
    function refresh() {
      const found = new Map<string, SpeechSynthesisVoice>();
      for (const voice of synth?.getVoices() ?? []) {
        if (/^en(?:[-_]|$)/i.test(voice.lang)) found.set(voiceKey(voice), voice);
      }
      setVoices([...found.values()]);
      setVoicesReady(true);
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

  useEffect(() => {
    if (active.current) stop();
  }, [settings.excludedVoiceKeys]);

  function stop() {
    active.current = null;
    synth?.cancel();
    setPlaying(false);
    setPaused(false);
    setMessage('재생을 정지했습니다.');
  }

  function speak(content: string) {
    const available = (synth?.getVoices() ?? []).filter(voice => /^en(?:[-_]|$)/i.test(voice.lang) && isVoiceSelected(voice, config.current.excludedVoiceKeys));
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
    const utterance = new SpeechSynthesisUtterance(content);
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
      if (singleRepeating.current) speak(content);
      else if (currentSentence.current + 1 < sentences.length) {
        currentSentence.current++; setSentenceIndex(currentSentence.current); speak(sentences[currentSentence.current]);
      } else if (repeating.current) { currentSentence.current = 0; setSentenceIndex(0); speak(sentences[0]); }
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
    if (synth?.paused) synth?.resume();
    synth?.speak(utterance);
  }

  const wakeStatus = useWakeLock(settings.wake);
  const selectedVoiceCount = voices.filter(voice => isVoiceSelected(voice, settings.excludedVoiceKeys)).length;
  const status = paused ? '일시정지됨' : message || (!voicesReady ? '' : !synth ? '이 브라우저는 음성 재생을 지원하지 않습니다.'
    : selectedVoiceCount ? `선택한 영어 목소리 ${selectedVoiceCount}개 · 재생할 때 무작위로 선택합니다.`
      : '사용 가능한 영어 목소리가 없습니다. 학습 설정에서 목소리를 선택해 주세요.');

  function toggle(keepSingleRepeat = false) {
    if (!keepSingleRepeat && singleRepeating.current) {
      singleRepeating.current = false;
      setSingleRepeat(false);
      playSentence(currentSentence.current);
      return;
    }
    if ((!playing || paused) && !(synth?.getVoices() ?? []).some(voice => /^en(?:[-_]|$)/i.test(voice.lang) && isVoiceSelected(voice, config.current.excludedVoiceKeys))) {
      window.alert('재생할 목소리가 없습니다.');
      return;
    }
    if (playing) {
      if (paused) synth?.resume(); else synth?.pause();
      setPaused(!paused);
    } else {
      if (singleRepeating.current) playSentence(currentSentence.current);
      else if (sentences.length) playSentence(currentSentence.current);
    }
  }
  function changeText(value: string) {
    stop();
    currentSentence.current = 0;
    setSentenceIndex(0);
    setText(value);
    try { localStorage.setItem('sentence-reader-text', value); } catch { /* 저장 실패 시에도 입력 유지 */ }
  }
  function changeRepeat(value: boolean) { repeating.current = value; setRepeat(value); }
  function playSentence(index: number) {
    if (!sentences[index]) return;
    // cancel()의 늦은 종료 이벤트가 이전 문장을 다시 시작하지 못하게 한다.
    active.current = null;
    synth?.cancel();
    currentSentence.current = index;
    setSentenceIndex(index);
    if (!(synth?.getVoices() ?? []).some(voice => /^en(?:[-_]|$)/i.test(voice.lang) && isVoiceSelected(voice, config.current.excludedVoiceKeys))) {
      setPlaying(false);
      setPaused(false);
      setMessage('재생할 목소리가 없습니다.');
      window.alert('재생할 목소리가 없습니다.');
      return;
    }
    speak(sentences[index]);
  }
  function changeSingleRepeat(value: boolean, index = 0) {
    if (value && singleRepeating.current) { toggle(true); return; }
    singleRepeating.current = value;
    setSingleRepeat(value);
    if (value) playSentence(index);
    else stop();
  }
  function deleteCurrentSentence() {
    if (!singleRepeating.current || !active.current) return;
    const index = currentSentence.current;
    let start = 0;
    for (let i = 0; i <= index; i++) {
      start = text.indexOf(sentences[i], start);
      if (start < 0) return;
      if (i < index) start += sentences[i].length;
    }
    const value = (text.slice(0, start) + text.slice(start + sentences[index].length)).trim();
    changeText(value);
    const next = Math.max(0, Math.min(index, sentences.length - 2));
    currentSentence.current = next;
    setSentenceIndex(next);
    if (!value) {
      singleRepeating.current = false;
      setSingleRepeat(false);
    }
    setMessage('현재 문장을 삭제하고 재생을 정지했습니다.');
  }
  function moveSentence(direction: number) {
    if (sentences.length) playSentence((currentSentence.current + direction + sentences.length) % sentences.length);
  }
  function nextSentence() { moveSentence(1); }
  return { text, sentences, singleRepeat, sentenceIndex, playSentence, nextSentence, moveSentence, changeSingleRepeat, deleteCurrentSentence,
    playing, paused, repeat, status, wakeStatus, toggle, stop, changeText, changeRepeat };
}
