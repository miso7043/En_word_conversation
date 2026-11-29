import { useEffect, useMemo, useRef, useState } from 'react';
import type { Settings } from './study';
import type { Lesson } from '../shared/lesson';

const locales = ['en-us', 'en-ca', 'en-gb', 'en-au', 'en-in'];
const childVoice = /\b(?:child(?:ren)?|kid(?:s)?|junior|teen(?:ager)?|boy|girl|zippy|bahh|boing|bubbles|jester|good news|bad news|superstar)\b/i;
const locale = (voice: SpeechSynthesisVoice) => voice.lang.replaceAll('_', '-').toLowerCase();
const voiceKey = (voice: SpeechSynthesisVoice) => `${locale(voice)}:${voice.voiceURI || voice.name}`;
const isEligibleVoice = (voice: SpeechSynthesisVoice) => locales.includes(locale(voice)) && !childVoice.test(voice.name);

function availableVoices(synth: SpeechSynthesis | undefined) {
  const found = new Map<string, SpeechSynthesisVoice>();
  for (const voice of synth?.getVoices() ?? []) {
    if (isEligibleVoice(voice) && !found.has(voiceKey(voice))) found.set(voiceKey(voice), voice);
  }
  return [...found.values()];
}

function shuffle<T>(items: T[]): T[] {
  for (let index = items.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [items[index], items[other]] = [items[other], items[index]];
  }
  return items;
}

function assignVoices(lesson: Lesson, voices: SpeechSynthesisVoice[], previous: string[]) {
  return lesson.conversations.map((dialogue, index) => {
    const regions = locales.map(region => shuffle(voices.filter(voice => locale(voice) === region)));
    const pool: SpeechSynthesisVoice[] = [];
    while (regions.some(region => region.length)) {
      for (const region of shuffle(regions)) {
        const voice = region.pop();
        if (voice) pool.push(voice);
      }
    }
    if (pool.length > 1 && voiceKey(pool[0]) === previous[index]) {
      [pool[0], pool[1]] = [pool[1], pool[0]];
    }
    const speakers = [...new Set(dialogue.lines.map(line => line.speaker))];
    return new Map(speakers.map((speaker, offset) => [speaker, pool[offset % pool.length]]));
  });
}

type Mode = 'idle' | 'playing' | 'paused';
type IntroPhase = 'title' | 'description';
type TurnProgress = { phase: 'speech' | 'extra'; speechMs: number; remainingMs: number };
type TurnClock = TurnProgress & { startedAt: number; deadline: number; finish: () => void };
const extraTime = 3000;

export function usePlayback(lesson: Lesson, save: (position: number) => void,
  options: { autoPlay?: boolean; onComplete?: () => void; onStudied?: () => void; settings?: Settings } = {}) {
  const settings = useRef(options.settings);
  settings.current = options.settings;
  const repeats = useRef(0);
  const coverage = useRef<number | null>(null);
  const studied = useRef(options.onStudied);
  studied.current = options.onStudied;
  const [turnProgress, setTurnProgress] = useState<TurnProgress | null>(null);
  const turn = useRef<TurnClock | null>(null);
  const turnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const synth = window.speechSynthesis;
  const flat = useMemo(() => lesson.conversations.flatMap((dialogue, group) =>
    dialogue.lines.map(line => ({ ...line, group })),
  ), [lesson]);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [mode, setMode] = useState<Mode>('idle');
  const [loopLine, setLoopLine] = useState<number | null>(null);
  const loopTarget = useRef<number | null>(null);
  const [loopConversation, setLoopConversation] = useState<number | null>(null);
  const conversationTarget = useRef<{ group: number; start: number; end: number } | null>(null);
  const [message, setMessage] = useState('');
  const [position, setPosition] = useState(lesson.position < flat.length ? lesson.position : 0);
  const [cast, setCast] = useState<ReturnType<typeof assignVoices>>([]);
  const title = lesson.title?.trim() ?? '';
  const description = lesson.description?.join('\n\n').trim() ?? '';
  const [introPhase, setIntroPhase] = useState<IntroPhase | null>(null);
  const introRun = useRef<{ text: string; title: string; phase: IntroPhase; voice: SpeechSynthesisVoice; index: number; assignments: typeof cast } | null>(null);
  const active = useRef<SpeechSynthesisUtterance | null>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const current = useRef(position);
  const state = useRef<Mode>('idle');
  const previous = useRef<string[]>([]);
  const completion = useRef(options.onComplete);
  completion.current = options.onComplete;
  const autoStarted = useRef(false);

  useEffect(() => {
    if (!options.autoPlay || autoStarted.current || !voices.length || !flat.length) return;
    autoStarted.current = true;
    const line = document.getElementById(settings.current?.readDescription !== false && (title || description) ? 'lesson-title' : 'line-0');
    line?.scrollIntoView({ block: 'center',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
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
      const eligible = availableVoices(synth);
      const report = eligible.map(({ name, lang }) => ({ name, lang }));
      const signature = JSON.stringify(report);
      if (signature !== lastReport) {
        console.info(`[영어 대화 연습] 재생 가능 음성 ${report.length}개`);
        if (report.length) console.table(report);
        lastReport = signature;
      }
      setVoices(eligible);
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

  useEffect(() => {
    if (mode !== 'playing') return;
    document.getElementById(introPhase ? 'lesson-title' : `line-${position}`)?.scrollIntoView({
      block: 'center',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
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

  function clearIntroduction() { introRun.current = null; setIntroPhase(null); }

  function stop(label = '재생을 정지했습니다.') {
    clearConversationRepeat();
    clearLineRepeat();
    clearIntroduction();
    coverage.current = null;
    changeMode('idle');
    cancelSpeech();
    move(0);
    setMessage(label);
  }

  function cancelSpeech(preserveTurn = false, updateUI = true) {
    if (pending.current !== null) clearTimeout(pending.current);
    pending.current = null;
    if (turnTimer.current !== null) clearTimeout(turnTimer.current);
    turnTimer.current = null;
    if (!preserveTurn) { turn.current = null; if (updateUI) setTurnProgress(null); }
    active.current = null;
    synth?.cancel();
    if (synth?.paused) synth.resume();
  }

  function publishTurn(clock: TurnClock) {
    setTurnProgress({ phase: clock.phase, speechMs: clock.speechMs, remainingMs: clock.remainingMs });
  }

  function tickExtra(clock: TurnClock) {
    if (turn.current !== clock || state.current !== 'playing') return;
    clock.remainingMs = Math.max(0, clock.deadline - performance.now());
    publishTurn(clock);
    if (clock.remainingMs <= 0) {
      turnTimer.current = null; turn.current = null; setTurnProgress(null); clock.finish(); return;
    }
    turnTimer.current = setTimeout(() => tickExtra(clock), Math.min(50, clock.remainingMs));
  }

  function finishLine(index: number, assignments: typeof cast) {
    const conversation = conversationTarget.current;
    if (conversation) {
      if (state.current === 'playing') {
        const pool = availableVoices(synth);
        if (!pool.length) { stop('재생할 목소리가 없습니다.'); return; }
        if (index + 1 < conversation.end) {
          speak(index + 1, assignments);
        } else {
          // Rotate the eligible voices so every existing speaker changes voice together.
          shuffle(pool);
          const shift = pool.length > 1 ? 1 + Math.floor(Math.random() * (pool.length - 1)) : 0;
          const nextGroup = new Map([...assignments[conversation.group]].map(([speaker, lastVoice], offset) => {
            const previousIndex = pool.findIndex(voice => voiceKey(voice) === voiceKey(lastVoice));
            return [speaker, pool[((previousIndex < 0 ? offset : previousIndex) + shift) % pool.length]];
          }));
          const nextAssignments = assignments.map((group, groupIndex) => groupIndex === conversation.group ? nextGroup : group);
          setCast(nextAssignments);
          const firstVoice = nextGroup.values().next().value;
          previous.current[conversation.group] = firstVoice ? voiceKey(firstVoice) : '';
          speak(conversation.start, nextAssignments);
        }
      }
      return;
    }
    if (loopTarget.current === index) {
      if (state.current === 'playing') {
        const pool = availableVoices(synth);
        if (!pool.length) { stop('재생할 목소리가 없습니다.'); return; }
        const line = flat[index];
        const lastVoice = assignments[line.group].get(line.speaker);
        const alternatives = pool.filter(voice => !lastVoice || voiceKey(voice) !== voiceKey(lastVoice));
        const choices = alternatives.length ? alternatives : pool;
        const nextVoice = choices[Math.floor(Math.random() * choices.length)];
        const nextAssignments = assignments.map((group, groupIndex) => groupIndex === line.group
          ? new Map(group).set(line.speaker, nextVoice) : group);
        setCast(nextAssignments);
        speak(index, nextAssignments);
      }
      return;
    }
    repeats.current++;
    let next = index + 1;
    if (repeats.current < (settings.current?.repeat ?? 1)) next = index;
    else {
      repeats.current = 0;
      if (coverage.current === index) {
        coverage.current = index + 1;
        if (coverage.current === flat.length) {
          coverage.current = null;
          studied.current?.();
        }
      }
    }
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

  function speak(index: number, assignments: typeof cast) {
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
    const clock: TurnClock | null = myTurn ? { phase: 'speech', speechMs: 0, remainingMs: extraTime, startedAt: performance.now(), deadline: 0, finish: () => finishLine(index, assignments) } : null;
    turn.current = clock;
    setTurnProgress(clock ? { phase: 'speech', speechMs: 0, remainingMs: extraTime } : null);
    active.current = utterance;
    utterance.onstart = () => { if (active.current === utterance && clock) clock.startedAt = performance.now(); };
    utterance.onend = event => {
      if (active.current !== utterance) return;
      active.current = null;
      if (clock && turn.current === clock) {
        const elapsed = event?.elapsedTime;
        clock.speechMs = typeof elapsed === 'number' && Number.isFinite(elapsed) && elapsed > 0
          ? elapsed * 1000 : Math.max(0, performance.now() - clock.startedAt);
        clock.phase = 'extra'; clock.deadline = performance.now() + extraTime;
        tickExtra(clock);
      } else finishLine(index, assignments);
    };
    utterance.onerror = (event) => {
      if (active.current !== utterance) return;
      clearConversationRepeat();
      clearLineRepeat();
      cancelSpeech();
      changeMode('idle');
      console.warn('[영어 대화 연습] 음성 재생 오류:', event.error);
      setMessage('음성 재생 중 오류가 발생했습니다.');
    };
    // Let cancellation settle and coalesce rapid clicks before calling the engine.
    pending.current = setTimeout(() => {
      pending.current = null;
      if (active.current !== utterance || state.current !== 'playing') return;
      if (synth.paused) synth.resume();
      if (clock) clock.startedAt = performance.now();
      synth.speak(utterance);
    }, 120);
  }

  function speakIntroduction(run: NonNullable<typeof introRun.current>) {
    const isTitle = run.phase === 'title';
    const utterance = new SpeechSynthesisUtterance(isTitle ? run.title : run.text);
    const voice = isTitle ? run.voice : synth.getVoices().find(voice => /^ko(?:[-_]|$)/i.test(voice.lang));
    if (voice) utterance.voice = voice;
    utterance.lang = isTitle ? run.voice.lang : 'ko-KR';
    utterance.rate = settings.current?.rate ?? 0.95;
    utterance.volume = 1;
    active.current = utterance;
    function advanceIntro() {
      if (active.current !== utterance) return;
      active.current = null;
      if (isTitle && run.text) {
        run.phase = 'description';
        setIntroPhase('description');
        speakIntroduction(run);
      } else {
        clearIntroduction();
        speak(run.index, run.assignments);
      }
    }
    utterance.onend = advanceIntro;
    utterance.onerror = event => {
      if (active.current !== utterance) return;
      console.warn('[영어 대화 연습] 제목·설명 재생 오류:', event.error);
      advanceIntro();
    };
    pending.current = setTimeout(() => {
      pending.current = null;
      if (active.current !== utterance || state.current !== 'playing') return;
      if (synth.paused) synth.resume();
      synth.speak(utterance);
    }, 120);
  }

  function checkVoices() {
    if (availableVoices(synth).length) return true;
    window.alert('재생할 목소리가 없습니다.');
    return false;
  }

  function start(index: number, withDescription = false) {
    if (!flat[index] || !checkVoices()) return;
    const currentVoices = availableVoices(synth);
    setVoices(currentVoices);
    cancelSpeech();
    clearIntroduction();
    repeats.current = 0;
    coverage.current = conversationTarget.current === null && loopTarget.current === null && index === 0 ? 0 : null;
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
      const extra = turn.current?.phase === 'extra' ? turn.current : null;
      if (extra) { extra.remainingMs = Math.max(0, extra.deadline - performance.now()); publishTurn(extra); }
      changeMode('paused');
      // Native pause/resume can leave the speech engine stuck after rapid toggles.
      // Keep the sentence position and restart it when playback resumes.
      cancelSpeech(!!extra);
    } else if (state.current === 'paused') {
      if (!checkVoices()) return;
      changeMode('playing');
      const extra = turn.current?.phase === 'extra' ? turn.current : null;
      if (extra) { extra.deadline = performance.now() + extra.remainingMs; tickExtra(extra); }
      else if (introRun.current) speakIntroduction(introRun.current);
      else speak(current.current, cast);
    } else start(current.current, true);
  }

  function nextLine() {
    if (conversationTarget.current !== null) {
      moveRepeatedConversation(1);
      return;
    }
    if (loopTarget.current !== null) {
      moveRepeatedLine(1);
      return;
    }
    const skippingDescription = !!introRun.current;
    if (!skippingDescription) coverage.current = null;
    const next = introRun.current?.index ?? current.current + 1;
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
    clearConversationRepeat();
    loopTarget.current = index;
    setLoopLine(index);
    coverage.current = null;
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
    clearLineRepeat();
    conversationTarget.current = { group, start: startIndex, end: startIndex + dialogue.lines.length };
    setLoopConversation(group);
    coverage.current = null;
    start(startIndex);
  }

  function moveRepeatedConversation(direction: -1 | 1) {
    const target = conversationTarget.current;
    if (!target) return;
    const group = target.group + direction;
    if (group < 0 || group >= lesson.conversations.length) return;
    toggleConversationRepeat(group);
  }

  const voiceStatus = !synth ? '이 브라우저는 음성 재생을 지원하지 않습니다.'
    : !voices.length ? '사용 가능한 미국·캐나다·영국·호주·인도 영어 음성이 없습니다.'
    : lesson.conversations.some(group => new Set(group.lines.map(line => line.speaker)).size > voices.length)
      ? '일부 화자가 같은 목소리를 사용합니다.' : '';

  return {
    loopConversation, toggleConversationRepeat, moveRepeatedConversation,
    cast, mode, position, toggle, stop, nextLine, turnProgress, checkVoices, loopLine, toggleLineRepeat, moveRepeatedLine,
    canPlay: !!voices.length && !!flat.length,
    playLine: (index: number) => {
      clearConversationRepeat();
      if (loopTarget.current !== null && loopTarget.current !== index) clearLineRepeat();
      if (!introRun.current && state.current !== 'idle' && current.current === index) toggle();
      else start(index);
    },
    status: mode === 'playing' ? introPhase ? introPhase === 'title' ? '영어 단어를 읽는 중' : '한국어 설명을 읽는 중' : turnProgress ? (turnProgress.phase === 'speech' ? '내 차례 · 음소거로 연습 중' : '내 차례 · 추가 3초 연습 중') : `${loopConversation !== null ? '대화 반복 · ' : ''}읽는 중 · ${position + 1} / ${flat.length}`
      : mode === 'paused' ? '일시정지됨' : message || voiceStatus,
  };
}
