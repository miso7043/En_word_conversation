import type { Player } from '../news/player.mjs';
export type VerbExample = { en: string; key: string };
export class VerbPatternPlayer {
  constructor(synth: SpeechSynthesis | undefined, createUtterance: (text: string) => SpeechSynthesisUtterance,
    changed: (player: VerbPatternPlayer, message: string) => void,
    sentenceEnded?: (key: string, method: 'single' | 'continuous') => void);
  engine: Player;
  scope: 'all' | 'card' | 'single';
  readonly state: 'playing' | 'paused' | 'stopped';
  readonly key: string;
  cursorKey: string;
  load(examples: VerbExample[]): void;
  stop(): void;
  cancel(): void;
  move(direction: -1 | 1): void;
  toggle(): void;
  readOne(repeat?: boolean, example?: VerbExample): void;
  setRepeat(value: boolean): void;
  playAll(): void;
  playCard(examples: VerbExample[]): void;
  playExample(example: VerbExample): void;
}
