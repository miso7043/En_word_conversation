import { useEffect } from 'react';
import { handlePlaybackKeyboard, type PlaybackActions } from '../playback/keyboard.mjs';
export function usePlayerKeyboard(actions: PlaybackActions) {
  useEffect(() => {
    let spaceHandled = false;
    const down = (event: KeyboardEvent) => {
      if (handlePlaybackKeyboard(event, actions) && event.code === 'Space') spaceHandled = true;
    };
    const up = (event: KeyboardEvent) => {
      if (event.code === 'Space' && spaceHandled) { event.preventDefault(); spaceHandled = false; }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [actions]);
}
