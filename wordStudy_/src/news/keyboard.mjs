// 제목(0번)을 제외한 본문을 이동한다. 선택 상자와 속도 슬라이더의 기본 키 동작은 유지한다.
export function handleNewsArrow(event, player) {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.code) || player.mode !== 'one'
    || event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return false;
  const target = event.target;
  if (target?.isContentEditable || target?.closest?.('input, textarea, select, a, [role="textbox"], dialog')) return false;
  event.preventDefault();
  if (!event.repeat) player.moveRepeated(event.code === 'ArrowRight' ? 1 : -1, 1);
  return true;
}
