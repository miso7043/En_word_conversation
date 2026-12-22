import { Player } from '../news/player.mjs';

// 예문·단어 카드·전체 목록의 재생 범위와 이어 읽을 위치를 관리한다.
export class VerbPatternPlayer {
  constructor(synth, createUtterance, changed, sentenceEnded = () => {}) {
    this.examples = []; this.queue = []; this.scope = 'all'; this.cursorKey = ''; this.repeat = false;
    this.engine = new Player(synth, createUtterance, (_player, message) => {
      if (this.state !== 'stopped') this.cursorKey = this.key;
      changed(this, message);
    });
    this.engine.mode = 'none';
    this.engine.onSentenceEnd = (index, _method, sentence) => {
      const example = sentence?.key ? this.examples.find(item => item.key === sentence.key) : this.queue[index];
      if (!example) return;
      const globalIndex = this.examples.findIndex(item => item.key === example.key);
      this.cursorKey = this.examples[globalIndex + 1]?.key ?? this.examples[0]?.key ?? '';
      sentenceEnded(example.key, this.scope === 'all' && this.engine.mode !== 'one' && this.engine.mode !== 'once' ? 'continuous' : 'single');
    };
  }
  get state() { return this.engine.state; }
  get key() { return this.state === 'stopped' ? '' : this.queue[this.engine.index]?.key ?? ''; }
  load(examples) {
    this.examples = examples; this.queue = examples; this.scope = 'all'; this.cursorKey = examples[0]?.key ?? '';
    this.engine.load(examples); this.engine.mode = this.repeat ? 'all' : 'none';
  }
  stop() { this.load(this.examples); }
  cancel() { this.engine.cancel(); }
  move(direction) {
    if (this.scope !== 'single') { this.engine.move(direction); return; }
    if (!this.examples.length) return;
    const key = this.key || (this.engine.mode === 'once' ? this.queue[this.engine.index]?.key : this.cursorKey);
    const index = Math.max(0, this.examples.findIndex(item => item.key === key));
    const next = this.examples[(index + direction + this.examples.length) % this.examples.length];
    if (this.engine.mode === 'one' || this.engine.mode === 'once') this.readOne(this.engine.mode === 'one', next);
    else this.playExample(next);
  }
  toggle() { this.engine.toggle(); }
  readOne(repeat = false, example) {
    const target = example ?? this.examples.find(item => item.key === (this.key || this.cursorKey)) ?? this.examples[0];
    if (!target) return;
    if (!example && repeat && this.engine.mode === 'one' && this.key === target.key && this.state !== 'stopped') { this.engine.readOne(this.engine.index, true); return; }
    this.queue = [target]; this.scope = 'single'; this.cursorKey = target.key;
    this.engine.load(this.queue);
    this.engine.readOne(0, repeat);
  }
  setRepeat(value) {
    this.repeat = value;
    if (this.scope === 'all') this.engine.mode = value ? 'all' : 'none';
    this.engine.emit(value ? '전체 반복 켜짐' : '전체 반복 꺼짐');
  }
  start(queue, scope, key = queue[0]?.key) {
    if (!queue.length) return;
    this.queue = queue; this.scope = scope; this.cursorKey = key ?? '';
    this.engine.load(queue); this.engine.mode = scope === 'all' && this.repeat ? 'all' : 'none';
    const index = Math.max(0, queue.findIndex(item => item.key === key));
    this.engine.click(index);
  }
  playAll() {
    if (!this.examples.length) return;
    if (this.scope === 'all' && this.state !== 'stopped') { this.toggle(); return; }
    if (this.state !== 'stopped') {
      // 현재 발화는 그대로 두고 종료 후 이어질 목록만 전체 범위로 바꾼다.
      const index = this.examples.findIndex(item => item.key === this.key);
      if (index >= 0) {
        this.queue = this.examples; this.scope = 'all'; this.engine.sentences = this.examples; this.engine.index = index;
        this.engine.mode = this.repeat ? 'all' : 'none';
        if (this.state === 'paused') this.toggle();
        else this.engine.emit('현재 위치부터 전체 이어 읽는 중');
        return;
      }
    }
    this.start(this.examples, 'all', this.key || this.cursorKey);
  }
  playCard(examples) {
    if (!examples.length) return;
    const active = examples.some(item => item.key === this.key);
    if (active && this.state !== 'stopped' && (this.scope === 'all' || this.scope === 'card')) { this.toggle(); return; }
    if (this.scope === 'all' && this.state !== 'stopped') {
      const index = this.examples.findIndex(item => item.key === examples[0].key);
      if (index >= 0) this.engine.click(index);
      return;
    }
    this.start(examples, 'card');
  }
  playExample(example) {
    if (this.scope === 'all' && this.state !== 'stopped') {
      const index = this.examples.findIndex(item => item.key === example.key);
      if (index >= 0) this.engine.click(index);
      return;
    }
    this.start([example], 'single');
  }
}
