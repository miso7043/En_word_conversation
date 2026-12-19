const keys = ['Space', 'Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
export function handlePlaybackKeyboard(event, actions) {
  if (!keys.includes(event.code) || event.defaultPrevented || event.isComposing
    || (event.ctrlKey && !(event.code === 'Space' && actions.repeatLine)) || event.altKey || event.metaKey || event.shiftKey
    || event.target?.isContentEditable
    || event.target?.closest?.('input, textarea, select, a, dialog, [role="textbox"]')) return false;
  event.preventDefault();
  if (!event.repeat) {
    if (event.code === 'Space') { if (event.ctrlKey) actions.repeatLine(); else actions.toggle(); }
    else if (event.code === 'Escape') actions.stop();
    else if (event.code === 'ArrowUp' || event.code === 'ArrowDown') actions.speed(event.code === 'ArrowUp' ? 1 : -1);
    else actions.move(event.code === 'ArrowLeft' ? -1 : 1);
  }
  return true;
}
export function playbackRate(rate, direction) {
  return Math.max(0.5, Math.min(1.5, Math.round((rate + direction * 0.05) * 100) / 100));
}
