import type { usePlayback } from '../usePlayback';
import type { Settings } from '../study';
import { useKeyboardRate } from './useKeyboardRate';
import { usePlayerKeyboard } from './usePlayerKeyboard';
export function usePlaybackKeyboard(player: ReturnType<typeof usePlayback>, settings: Settings, change: (value: Settings) => void) {
  const changeKeyboardRate = useKeyboardRate(settings.rate, rate => change({ ...settings, rate }));
  usePlayerKeyboard({ repeatLine: () => {
    if (!player.canPlay) return;
    if (player.loopLine === player.position) player.toggle();
    else player.toggleLineRepeat(player.position);
  }, toggle: () => { if (!player.canPlay) return;
      if (player.mode !== 'playing') {
        if (player.loopLine !== null) player.toggleLineRepeat(player.loopLine);
        if (player.loopConversation !== null) player.toggleConversationRepeat(player.loopConversation);
      }
      player.toggle(); }, stop: () => player.stop(),
    move: player.moveLine, speed: changeKeyboardRate });
}
