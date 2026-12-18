import { useRef } from 'react';
import { playbackRate } from '../playback/keyboard.mjs';
import { useToast } from '../ui';

// 같은 렌더 안에서 연속 입력돼도 마지막으로 선택한 배속을 기준으로 누적한다.
export function useKeyboardRate(rate: number, change: (rate: number) => void) {
  const current = useRef(rate);
  current.current = rate;
  const notify = useToast();
  return (direction: -1 | 1) => {
    const next = playbackRate(current.current, direction);
    current.current = next;
    change(next);
    notify(`재생 속도 ${next.toFixed(2)}배`);
  };
}
