const arrows = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
function ignored(event) {
  return event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey;
}
function editing(event) {
  const target = event.target;
  return target?.isContentEditable || target?.closest?.('input, textarea, select, [role="textbox"], dialog');
}
// 제목(0번)을 제외한 본문을 반복 모드와 관계없이 이전/다음으로 이동한다.
export function handleNewsArrow(event, player) {
  if (!arrows.includes(event.code) || ignored(event) || editing(event)) return false;
  event.preventDefault();
  if (!event.repeat) player.move(event.code === 'ArrowRight' || event.code === 'ArrowDown' ? 1 : -1, 1);
  return true;
}
export function handleNewsKeyboard(event, player) {
  if (handleNewsArrow(event, player)) return true;
  if (!['Space', 'Escape'].includes(event.code) || ignored(event) || event.target?.closest?.('dialog')) return false;
  if (event.code === 'Space' && (event.target?.isContentEditable || event.target?.closest?.('input:not([type=range]), textarea, select, [role="textbox"]'))) return false;
  event.preventDefault();
  if (!event.repeat) {
    if (event.code === 'Escape') player.stop();
    else player.toggle();
  }
  return true;
}
