import { handlePlaybackKeyboard, playbackRate } from '../playback/keyboard.mjs';
export function handleNewsArrow(event, player) {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.code)) return false;
  return handleNewsKeyboard(event, player);
}
export function handleNewsKeyboard(event, player) {
  return handlePlaybackKeyboard(event, { toggle: () => player.toggle(), stop: () => player.stop(),
    move: direction => player.move(direction, 1), speed: direction => { player.rate = playbackRate(player.rate, direction); } });
}
