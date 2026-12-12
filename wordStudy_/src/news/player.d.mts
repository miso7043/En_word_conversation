export class Player {
  constructor(synth: SpeechSynthesis | undefined, createUtterance: (text: string) => SpeechSynthesisUtterance, changed: (player: Player, message: string) => void);
  index: number;
  charIndex: number;
  run: number;
  mode: 'all' | 'one' | 'none';
  state: 'playing' | 'paused' | 'stopped';
  rate: number;
  load(sentences: {en: string}[]): void;
  stop(): void;
  cancel(): void;
  click(index: number): void;
  toggle(): void;
  moveRepeated(direction: number, first?: number): void;
  setMode(mode: 'all' | 'one'): void;
}
