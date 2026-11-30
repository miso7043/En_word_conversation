import { useRef, useState, type RefObject } from 'react';
import type { Settings } from '../study';
import type { Mode, IntroPhase, IntroductionRun, VoiceAssignments } from './types';

// 영어 제목 → 한국어 설명 → 대사 순서를 관리한다.
export function useIntroduction({ synth, settings, active, pending, state, speak }: {
  synth: SpeechSynthesis | undefined;
  settings: RefObject<Settings | undefined>;
  active: RefObject<SpeechSynthesisUtterance | null>;
  pending: RefObject<ReturnType<typeof setTimeout> | null>;
  state: RefObject<Mode>;
  speak: (index: number, assignments: VoiceAssignments) => void;
}) {
  const [introPhase, setIntroPhase] = useState<IntroPhase | null>(null);
  const introRun = useRef<IntroductionRun | null>(null);
  function clearIntroduction() { introRun.current = null; setIntroPhase(null); }

  function speakIntroduction(run: IntroductionRun) {
    const isTitle = run.phase === 'title';
    const utterance = new SpeechSynthesisUtterance(isTitle ? run.title : run.text);
    const voice = isTitle ? run.voice : synth?.getVoices().find(voice => /^ko(?:[-_]|$)/i.test(voice.lang));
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
      if (synth?.paused) synth?.resume();
      synth?.speak(utterance);
    }, 120);
  }

  return { introPhase, introRun, setIntroPhase, clearIntroduction, speakIntroduction };
}
