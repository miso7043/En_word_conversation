import { repeatStep, sequentialStep, type ConversationTarget } from './playback/repeat-policy';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Settings } from './study';
import type { Lesson } from '../shared/lesson';
import type { Mode } from './playback/types';
import { availableVoices, assignVoices, voiceKey, changeConversationVoices, changeLineVoice } from './playback/voices';
import { useRoleTurn } from './playback/useRoleTurn';
import { useIntroduction } from './playback/useIntroduction';

const maxLineSpeechRetries = 5;

function scrollPlaybackTargetIntoView(target: HTMLElement | null) {
  if (!target) return;
  const bounds = target.getBoundingClientRect();
  const margin = window.innerHeight * 0.05;
  if (bounds.top >= margin && bounds.bottom <= window.innerHeight - margin) return;
  window.scrollTo({
    top: Math.max(0, window.scrollY + bounds.top - window.innerHeight * 0.3),
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });
}

export function usePlayback(lesson: Lesson, save: (position: number) => void,
  options: { autoPlay?: boolean; onComplete?: () => void; onSentenceHeard?: (index: number, method: 'single' | 'continuous') => void; settings?: Settings } = {}) {
  const settings = useRef(options.settings);
  settings.current = options.settings;
  const repeats = useRef(0);
  const manualSentence = useRef(false);
  const repeatedHeard = useRef(new Set<number>());
  const sentenceHeard = useRef(options.onSentenceHeard);
  sentenceHeard.current = options.onSentenceHeard;
  const synth = typeof window === 'undefined' ? undefined : window.speechSynthesis;
  const flat = useMemo(() => lesson.conversations.flatMap((dialogue, group) =>
    dialogue.lines.map(line => ({ ...line, group })),
  ), [lesson]);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voicesReady, setVoicesReady] = useState(false);
  const [mode, setMode] = useState<Mode>('idle');
  const [loopLine, setLoopLine] = useState<number | null>(null);
  const loopTarget = useRef<number | null>(null);
  const [loopConversation, setLoopConversation] = useState<number | null>(null);
  const conversationTarget = useRef<ConversationTarget | null>(null);
  const [message, setMessage] = useState('');
  const [position, setPosition] = useState(lesson.position < flat.length ? lesson.position : 0);
  const [cast, setCast] = useState<ReturnType<typeof assignVoices>>([]);
  const title = lesson.title?.trim() ?? '';
  const description = lesson.description?.join('\n\n').trim() ?? '';
  const active = useRef<SpeechSynthesisUtterance | null>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const current = useRef(position);
  const state = useRef<Mode>('idle');
  const { turnProgress, createTurn, startTurn, finishTurn, pauseTurn, resumeTurn, cancelTurn } = useRoleTurn(state);
  const previous = useRef<string[]>([]);
  const completion = useRef(options.onComplete);
  completion.current = options.onComplete;
  const autoStarted = useRef(false);
  const { introPhase, introRun, setIntroPhase, clearIntroduction, speakIntroduction } = useIntroduction({
    synth, settings, active, pending, state, speak,
  });

  useEffect(() => {
    if (!options.autoPlay || autoStarted.current || !voices.length || !flat.length) return;
    autoStarted.current = true;
    const line = document.getElementById(settings.current?.readDescription !== false && (title || description) ? 'lesson-title' : 'line-0');
    scrollPlaybackTargetIntoView(line);
    // Wait until the viewport has settled, then leave a quiet gap before speech.
    let previousTop = line?.getBoundingClientRect().top;
    let stableSince = performance.now();
    function waitForScroll() {
      const top = line?.getBoundingClientRect().top;
      if (top !== previousTop) { previousTop = top; stableSince = performance.now(); }
      if (performance.now() - stableSince < 300) {
        pending.current = setTimeout(waitForScroll, 50);
        return;
      }
      pending.current = null;
      start(0, true);
    }
    pending.current = setTimeout(waitForScroll, 50);
  }, [options.autoPlay, voices, flat]);

  useEffect(() => {
    let lastReport: string | undefined;
    function refresh() {
      const eligible = availableVoices(synth, settings.current?.excludedVoiceKeys);
      const report = eligible.map(({ name, lang }) => ({ name, lang }));
      const signature = JSON.stringify(report);
      if (signature !== lastReport) {
        console.info(`[영어 대화 연습] 재생 가능 음성 ${report.length}개`);
        if (report.length) console.table(report);
        lastReport = signature;
      }
      setVoices(eligible);
      setVoicesReady(true);
    }
    function cancel() { clearConversationRepeat(); clearLineRepeat(); clearIntroduction(); changeMode('idle'); cancelSpeech(); }
    refresh();
    synth?.addEventListener('voiceschanged', refresh);
    window.addEventListener('pagehide', cancel);
    return () => {
      synth?.removeEventListener('voiceschanged', refresh);
      window.removeEventListener('pagehide', cancel);
      state.current = 'idle';
      loopTarget.current = null;
      conversationTarget.current = null;
      cancelSpeech(false, false);
    };
  }, [synth]);

  const excludedVoiceSignature = JSON.stringify(options.settings?.excludedVoiceKeys ?? []);
  const previousExcludedVoices = useRef(excludedVoiceSignature);
  useEffect(() => {
    if (previousExcludedVoices.current === excludedVoiceSignature) return;
    previousExcludedVoices.current = excludedVoiceSignature;
    if (state.current !== 'idle') stop('목소리 선택이 변경되었습니다. 다시 재생해 주세요.', true);
    setVoices(availableVoices(synth, settings.current?.excludedVoiceKeys));
  }, [excludedVoiceSignature, synth]);

  useEffect(() => {
    if (mode !== 'playing') return;
    scrollPlaybackTargetIntoView(document.getElementById(introPhase ? 'lesson-title' : `line-${position}`));
  }, [mode, position, introPhase]);

  function changeMode(next: Mode) {
    state.current = next;
    setMode(next);
  }

  function move(next: number) {
    current.current = next;
    setPosition(next);
    save(next);
  }

  function stop(label = '재생을 정지했습니다.', preservePosition = false) {
    clearConversationRepeat();
    clearLineRepeat();
    clearIntroduction();
    changeMode('idle');
    cancelSpeech();
    if (!preservePosition) move(0);
    setMessage(label);
  }

  function cancelSpeech(preserveTurn = false, updateUI = true) {
    if (pending.current !== null) clearTimeout(pending.current);
    pending.current = null;
    cancelTurn(preserveTurn, updateUI);
    active.current = null;
    synth?.cancel();
    if (synth?.paused) synth?.resume();
  }

  function finishLine(index: number, assignments: typeof cast) {
    const repeating = loopTarget.current !== null || conversationTarget.current !== null;
    // 완료 시 학습 회차가 초기화되어도 같은 반복의 재청취를 다음 회차에 넣지 않는다.
    if (repeating ? !repeatedHeard.current.has(index) : repeats.current === 0) {
      if (repeating) repeatedHeard.current.add(index);
      sentenceHeard.current?.(index, manualSentence.current || repeating ? 'single' : 'continuous');
    }
    manualSentence.current = false;
    const step = repeatStep(index, loopTarget.current, conversationTarget.current);
    if (step) {
      if (state.current !== 'playing') return;
      const pool = availableVoices(synth, settings.current?.excludedVoiceKeys);
      if (!pool.length) { stop('재생할 목소리가 없습니다.'); return; }
      let nextAssignments = assignments;
      if (step.voice === 'conversation') {
        const group = conversationTarget.current!.group;
        nextAssignments = changeConversationVoices(assignments, group, pool);
        const firstVoice = nextAssignments[group].values().next().value;
        previous.current[group] = firstVoice ? voiceKey(firstVoice) : '';
      } else if (step.voice === 'line') {
        const line = flat[index];
        nextAssignments = changeLineVoice(assignments, line.group, line.speaker, pool);
      }
      if (nextAssignments !== assignments) setCast(nextAssignments);
      speak(step.index, nextAssignments);
      return;
    }
    const nextStep = sequentialStep(index, repeats.current, settings.current?.repeat ?? 1);
    repeats.current = nextStep.repeats;
    const next = nextStep.index;
    if (next >= flat.length) finishLesson();
    else if (state.current === 'playing') speak(next, assignments);
    else move(next);
  }

  function finishLesson() {
    stop('재생이 끝났습니다.');
    pending.current = setTimeout(() => {
      pending.current = null;
      completion.current?.();
    }, 300);
  }

  function speak(index: number, assignments: typeof cast, retry = 0) {
    const line = flat[index];
    if (!line) {
      stop('재생이 끝났습니다.');
      return;
    }
    const myTurn = conversationTarget.current === null && loopTarget.current === null && !!settings.current?.role && line.speaker === settings.current.role;
    const voice = assignments[line.group].get(line.speaker);
    if (!voice) return;
    move(index);
    setMessage('');
    const utterance = new SpeechSynthesisUtterance(line.text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = settings.current?.rate ?? 0.95;
    utterance.volume = myTurn ? 0 : 1;
    const clock = createTurn(myTurn, () => finishLine(index, assignments));
    active.current = utterance;
    utterance.onstart = () => { if (active.current === utterance && clock) startTurn(clock); };
    utterance.onend = event => {
      if (active.current !== utterance) return;
      active.current = null;
      if (!finishTurn(clock, event)) finishLine(index, assignments);
    };
    utterance.onerror = (event) => {
      if (active.current !== utterance) return;
      const repeatingLine = loopTarget.current !== null;
      cancelSpeech();
      console.warn('[영어 대화 연습] 음성 재생 오류:', event.error);
      // 취소 직후 다음 발화까지 중단되는 경우에도 사용자가 선택한 반복 모드는 유지한다.
      // 새 사용자 동작은 cancelSpeech로 이 대기를 취소하고, 같은 발화는 최초 시도 외에 최대 5번 재시도한다.
      if (repeatingLine && retry < maxLineSpeechRetries && state.current === 'playing'
        && ['canceled', 'interrupted', 'synthesis-failed', 'network'].includes(event.error)) {
        pending.current = setTimeout(() => {
          pending.current = null;
          if (state.current === 'playing') speak(index, assignments, retry + 1);
        }, 300);
        return;
      }
      if (repeatingLine) {
        changeMode('paused');
        setMessage('음성을 재생하지 못했습니다. 한 문장 반복 위치를 유지했습니다. 재개하거나 다른 문장으로 이동해 주세요.');
      } else {
        clearConversationRepeat();
        clearLineRepeat();
        changeMode('idle');
        setMessage('음성 재생 중 오류가 발생했습니다.');
      }
    };
    // Let cancellation settle and coalesce rapid clicks before calling the engine.
    pending.current = setTimeout(() => {
      pending.current = null;
      if (active.current !== utterance || state.current !== 'playing') return;
      if (synth?.paused) synth?.resume();
      if (clock) startTurn(clock);
      synth?.speak(utterance);
    }, 120);
  }

  function checkVoices() {
    if (availableVoices(synth, settings.current?.excludedVoiceKeys).length) return true;
    window.alert('재생할 목소리가 없습니다.');
    return false;
  }

  function start(index: number, withDescription = false) {
    if (!flat[index] || !checkVoices()) return;
    const currentVoices = availableVoices(synth, settings.current?.excludedVoiceKeys);
    setVoices(currentVoices);
    cancelSpeech();
    clearIntroduction();
    repeats.current = 0;
    const assignments = assignVoices(lesson, currentVoices, previous.current);
    previous.current = assignments.map(group => {
      const first = group.values().next().value;
      return first ? voiceKey(first) : '';
    });
    setCast(assignments);
    changeMode('playing');
    if (withDescription && settings.current?.readDescription !== false && (title || description)) {
      const run: NonNullable<typeof introRun.current> = { text: description, title, phase: title ? 'title' : 'description', voice: currentVoices[0], index, assignments };
      introRun.current = run;
      setIntroPhase(run.phase);
      speakIntroduction(run);
    } else speak(index, assignments);
  }

  function toggle() {
    if (state.current === 'playing') {
      const preserveTurn = pauseTurn();
      setMessage('');
      changeMode('paused');
      // Native pause/resume can leave the speech engine stuck after rapid toggles.
      // Keep the sentence position and restart it when playback resumes.
      cancelSpeech(preserveTurn);
    } else if (state.current === 'paused') {
      if (!checkVoices()) return;
      changeMode('playing');
      if (!resumeTurn()) {
        if (introRun.current) speakIntroduction(introRun.current);
        else speak(current.current, cast);
      }
    } else start(current.current, true);
  }

  function nextLine() { moveLine(1); }
  function moveLine(direction: -1 | 1) {
    if (conversationTarget.current !== null) {
      moveRepeatedConversation(direction);
      return;
    }
    if (loopTarget.current !== null) {
      moveRepeatedLine(direction);
      return;
    }
    const next = introRun.current?.index ?? Math.max(0, current.current + direction);
    clearIntroduction();
    cancelSpeech(); repeats.current = 0;
    if (next >= flat.length) { finishLesson(); return; }
    if (!cast.length) { start(next); return; }
    changeMode('playing'); speak(next, cast);
  }
  function moveRepeatedLine(direction: number) {
    if (loopTarget.current === null || !flat.length || !checkVoices()) return;
    const index = (loopTarget.current + direction + flat.length) % flat.length;
    loopTarget.current = index;
    setLoopLine(index);
    start(index);
  }
  function clearLineRepeat() {
    if (loopTarget.current === null) return;
    loopTarget.current = null;
    setLoopLine(null);
    repeats.current = 0;
  }

  function toggleLineRepeat(index: number) {
    if (loopTarget.current === index) {
      clearLineRepeat();
      return;
    }
    if (!flat[index] || !checkVoices()) return;
    if (loopTarget.current === null && conversationTarget.current === null) repeatedHeard.current.clear();
    clearConversationRepeat();
    loopTarget.current = index;
    setLoopLine(index);
    start(index);
  }

  function clearConversationRepeat() {
    conversationTarget.current = null;
    setLoopConversation(null);
  }

  function toggleConversationRepeat(group: number) {
    if (conversationTarget.current?.group === group) {
      stop('대화 반복을 해제했습니다.');
      return;
    }
    const dialogue = lesson.conversations[group];
    if (!dialogue?.lines.length || !checkVoices()) return;
    const startIndex = lesson.conversations.slice(0, group).reduce((sum, item) => sum + item.lines.length, 0);
    if (loopTarget.current === null && conversationTarget.current === null) repeatedHeard.current.clear();
    clearLineRepeat();
    conversationTarget.current = { group, start: startIndex, end: startIndex + dialogue.lines.length };
    setLoopConversation(group);
    start(startIndex);
  }

  function moveRepeatedConversation(direction: -1 | 1) {
    const target = conversationTarget.current;
    if (!target) return;
    const group = target.group + direction;
    if (group < 0 || group >= lesson.conversations.length) return;
    toggleConversationRepeat(group);
  }

  const voiceStatus = !voicesReady ? '' : !synth ? '이 브라우저는 음성 재생을 지원하지 않습니다.'
    : !voices.length ? '재생할 영어 목소리가 없습니다. 학습 설정에서 목소리를 선택해 주세요.'
    : lesson.conversations.some(group => new Set(group.lines.map(line => line.speaker)).size > voices.length)
      ? '일부 화자가 같은 목소리를 사용합니다.' : '';

  return {
    loopConversation, toggleConversationRepeat, moveRepeatedConversation,
    cast, mode, position, introPhase, toggle, stop, nextLine, moveLine, turnProgress, checkVoices, loopLine, toggleLineRepeat, moveRepeatedLine,
    canPlay: !!voices.length && !!flat.length,
    playLine: (index: number) => {
      manualSentence.current = true;
      clearConversationRepeat();
      if (loopTarget.current !== null && loopTarget.current !== index) clearLineRepeat();
      if (!introRun.current && state.current !== 'idle' && current.current === index) toggle();
      else start(index);
    },
    status: mode === 'playing' ? introPhase ? introPhase === 'title' ? '영어 단어를 읽는 중' : '한국어 설명을 읽는 중' : turnProgress ? (turnProgress.phase === 'speech' ? '내 차례 · 음소거로 연습 중' : '내 차례 · 추가 3초 연습 중') : `${loopConversation !== null ? '대화 반복 · ' : ''}읽는 중 · ${position + 1} / ${flat.length}`
      : mode === 'paused' ? message || '일시정지됨' : message || voiceStatus,
  };
}
