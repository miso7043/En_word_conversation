import { useRef, useState, type RefObject } from 'react';
import type { Mode, TurnClock, TurnProgress } from './types';

const extraTime = 3000;

// 내 역할의 음소거 발화와 추가 연습 시간을 관리한다.
export function useRoleTurn(state: RefObject<Mode>) {
  const [turnProgress, setTurnProgress] = useState<TurnProgress | null>(null);
  const turn = useRef<TurnClock | null>(null);
  const turnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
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

  function cancelTurn(preserveTurn = false, updateUI = true) {
    if (turnTimer.current !== null) clearTimeout(turnTimer.current);
    turnTimer.current = null;
    if (!preserveTurn) { turn.current = null; if (updateUI) setTurnProgress(null); }
  }

  function createTurn(enabled: boolean, finish: () => void) {
    const clock: TurnClock | null = enabled ? { phase: 'speech', speechMs: 0, remainingMs: extraTime, startedAt: performance.now(), deadline: 0, finish } : null;
    turn.current = clock;
    setTurnProgress(clock ? { phase: 'speech', speechMs: 0, remainingMs: extraTime } : null);
    return clock;
  }

  function startTurn(clock: TurnClock) { clock.startedAt = performance.now(); }

  function finishTurn(clock: TurnClock | null, event: SpeechSynthesisEvent) {
    if (!clock || turn.current !== clock) return false;
    const elapsed = event?.elapsedTime;
    clock.speechMs = typeof elapsed === 'number' && Number.isFinite(elapsed) && elapsed > 0
      ? elapsed * 1000 : Math.max(0, performance.now() - clock.startedAt);
    clock.phase = 'extra'; clock.deadline = performance.now() + extraTime;
    tickExtra(clock);
    return true;
  }

  function pauseTurn() {
    const extra = turn.current?.phase === 'extra' ? turn.current : null;
    if (extra) { extra.remainingMs = Math.max(0, extra.deadline - performance.now()); publishTurn(extra); }
    return !!extra;
  }

  function resumeTurn() {
    const extra = turn.current?.phase === 'extra' ? turn.current : null;
    if (!extra) return false;
    extra.deadline = performance.now() + extra.remainingMs;
    tickExtra(extra);
    return true;
  }

  return { turnProgress, createTurn, startTurn, finishTurn, pauseTurn, resumeTurn, cancelTurn };
}
