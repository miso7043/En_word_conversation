import { useEffect, useRef } from 'react';
import type { usePlayback } from '../usePlayback';

export function usePlaybackKeyboard(player: Pick<ReturnType<typeof usePlayback>, 'canPlay' | 'mode' | 'toggle'>) {
  const spaceHandled = useRef(false);
  useEffect(() => {
    function handleSpace(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.defaultPrevented || event.isComposing
        || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable
        || target.closest('input, textarea, select, a, [role="textbox"], dialog'))) return;
      if (!player.canPlay || player.mode === 'idle') return;
      // Prevent scrolling and the focused button's synthetic click as well.
      event.preventDefault();
      if (!event.repeat) player.toggle();
    }
    function handleSpaceUp(event: KeyboardEvent) {
      if (event.code === 'Space' && spaceHandled.current) {
        event.preventDefault();
        spaceHandled.current = false;
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      handleSpace(event);
      if (event.code === 'Space' && event.defaultPrevented) spaceHandled.current = true;
    }
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleSpaceUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleSpaceUp);
    };
  }, [player.canPlay, player.mode, player.toggle]);
}
