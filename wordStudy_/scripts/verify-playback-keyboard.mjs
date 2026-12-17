import assert from 'node:assert/strict';
import { handlePlaybackKeyboard, playbackRate } from '../src/playback/keyboard.mjs';
const calls = [];
const actions = Object.fromEntries(['toggle', 'stop', 'move', 'speed'].map(name => [name, direction => calls.push([name, direction])]));
const key = (code, extra = {}) => ({ code, preventDefault() { this.defaultPrevented = true; }, ...extra });
for (const [code, expected] of [['Space', ['toggle', undefined]], ['Escape', ['stop', undefined]], ['ArrowLeft', ['move', -1]], ['ArrowRight', ['move', 1]], ['ArrowUp', ['speed', 1]], ['ArrowDown', ['speed', -1]]]) {
  const event = key(code);
  assert.equal(handlePlaybackKeyboard(event, actions), true);
  assert.equal(event.defaultPrevented, true);
  assert.deepEqual(calls.pop(), expected);
  handlePlaybackKeyboard(key(code, { repeat: true }), actions);
  assert.equal(calls.length, 0);
  for (const extra of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true }, { isComposing: true }, { defaultPrevented: true }, { target: { isContentEditable: true } }, { target: { closest: () => ({}) } }]) {
    assert.equal(handlePlaybackKeyboard(key(code, extra), actions), false);
    assert.equal(calls.length, 0);
  }
}
assert.equal(playbackRate(1.5, 1), 1.5);
assert.equal(playbackRate(.5, -1), .5);
assert.equal(playbackRate(.95, 1), 1);
assert.equal(playbackRate(1, -1), .95);
console.log('PASS: 공통 재생 키 6개, 반복 입력·편집·조합키 보호, 속도 간격과 상하한');
