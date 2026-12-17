import type { usePlayback } from '../usePlayback';
import type { Settings } from '../study';
import { playbackRate } from '../playback/keyboard.mjs';
import { usePlayerKeyboard } from './usePlayerKeyboard';
export function usePlaybackKeyboard(player: ReturnType<typeof usePlayback>, settings: Settings, change: (value: Settings) => void) {
  usePlayerKeyboard({ toggle: () => { if (player.canPlay) player.toggle(); }, stop: () => player.stop(),
    move: player.moveLine, speed: direction => change({ ...settings, rate: playbackRate(settings.rate, direction) }) });
}
