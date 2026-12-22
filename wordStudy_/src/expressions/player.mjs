import { VerbPatternPlayer } from '../verb-patterns/player.mjs';

// 표현/문장 버튼은 현재 전체 재생과 관계없이 해당 범위만 재생한다.
export class ExpressionPlayer extends VerbPatternPlayer {
  constructor(...args) {
    super(...args);
    this.dialogueVoices = new Map();
    this.engine.voiceForSentence = (sentence, voices) => {
      // 한 문장 반복은 기존 엔진의 회차별 목소리 교체를 사용한다.
      if (this.engine.mode === 'one' || !sentence.dialogueId || !sentence.speaker) return null;
      const id = voice => voice.voiceURI || `${voice.name}:${voice.lang}`;
      const pool = [...new Map(voices.map(voice => [id(voice), voice])).values()];
      let pair = this.dialogueVoices.get(sentence.dialogueId);
      if (!pair || [...pair.values()].some(voice => !pool.some(candidate => id(candidate) === id(voice)))) {
        const first = pool[Math.floor(Math.random() * pool.length)];
        const alternatives = pool.filter(voice => id(voice) !== id(first));
        const second = alternatives[Math.floor(Math.random() * alternatives.length)] ?? first;
        pair = new Map([['A', first], ['B', second]]);
        this.dialogueVoices.set(sentence.dialogueId, pair);
      }
      const assigned = pair.get(sentence.speaker);
      return pool.find(voice => id(voice) === id(assigned)) ?? null;
    };
  }
  load(examples) {
    this.dialogueVoices.clear();
    super.load(examples);
  }
  playCard(examples) {
    if (this.scope === 'card' && this.state !== 'stopped' && examples.some(item => item.key === this.key)) {
      this.toggle();
      return;
    }
    this.start(examples, 'card');
  }
  playExample(example) { this.start([example], 'single'); }
}
