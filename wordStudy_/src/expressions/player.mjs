import { VerbPatternPlayer } from '../verb-patterns/player.mjs';

// 표현/문장 버튼은 현재 전체 재생과 관계없이 해당 범위만 재생한다.
export class ExpressionPlayer extends VerbPatternPlayer {
  playCard(examples) {
    if (this.scope === 'card' && this.state !== 'stopped' && examples.some(item => item.key === this.key)) {
      this.toggle();
      return;
    }
    this.start(examples, 'card');
  }
  playExample(example) { this.start([example], 'single'); }
}
