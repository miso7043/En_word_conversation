import type { usePlayback } from '../usePlayback';
import type { Settings } from '../study';
import { useKeyboardRate } from './useKeyboardRate';
import { usePlayerKeyboard } from './usePlayerKeyboard';
export function usePlaybackKeyboard(player: ReturnType<typeof usePlayback>, settings: Settings, change: (value: Settings) => void) {
  const changeKeyboardRate = useKeyboardRate(settings.rate, rate => change({ ...settings, rate }));
  usePlayerKeyboard({ toggle: () => { if (player.canPlay) player.toggle(); }, stop: () => player.stop(),
    move: player.moveLine, speed: changeKeyboardRate });
}
