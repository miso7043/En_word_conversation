export class Player {
  constructor(synth: SpeechSynthesis | undefined, createUtterance: (text: string) => SpeechSynthesisUtterance, changed: (player: Player, message: string) => void);
  onSentenceEnd: ((index: number, method: 'single' | 'continuous', sentence?: {en: string; key?: string}) => void) | null;
  sentences: {en: string; key?: string}[];
  index: number;
  charIndex: number;
  run: number;
  mode: 'all' | 'one' | 'none';
  state: 'playing' | 'paused' | 'stopped';
  rate: number;
  voiceAllowed: (voice: SpeechSynthesisVoice) => boolean;
  load(sentences: {en: string}[]): void;
  stop(): void;
  cancel(): void;
  click(index: number): void;
  toggle(): void;
  move(direction: number, first?: number): void;
  moveRepeated(direction: number, first?: number): void;
  setMode(mode: 'all' | 'one'): void;
}
