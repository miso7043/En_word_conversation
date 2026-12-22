export type SpeechSentence = { en: string; key?: string; dialogueId?: string; speaker?: string };
export class Player {
  constructor(synth: SpeechSynthesis | undefined, createUtterance: (text: string) => SpeechSynthesisUtterance, changed: (player: Player, message: string) => void);
  voiceForSentence: ((sentence: SpeechSentence, voices: SpeechSynthesisVoice[]) => SpeechSynthesisVoice | null) | null;
  onSentenceEnd: ((index: number, method: 'single' | 'continuous', sentence?: {en: string; key?: string}) => void) | null;
  sentences: SpeechSentence[];
  index: number;
  charIndex: number;
  run: number;
  mode: 'all' | 'one' | 'none' | 'once';
  state: 'playing' | 'paused' | 'stopped';
  rate: number;
  voiceAllowed: (voice: SpeechSynthesisVoice) => boolean;
  load(sentences: {en: string}[]): void;
  stop(): void;
  cancel(): void;
  click(index: number): void;
  toggle(whole?: boolean): void;
  readOne(index?: number, repeat?: boolean): void;
  move(direction: number, first?: number): void;
  moveRepeated(direction: number, first?: number): void;
  setMode(mode: 'all' | 'one'): void;
}
