export type Mode = 'idle' | 'playing' | 'paused';
export type IntroPhase = 'title' | 'description';
export type TurnProgress = { phase: 'speech' | 'extra'; speechMs: number; remainingMs: number };
export type TurnClock = TurnProgress & { startedAt: number; deadline: number; finish: () => void };

export type VoiceAssignments = Map<string, SpeechSynthesisVoice>[];
export type IntroductionRun = { text: string; title: string; phase: IntroPhase; voice: SpeechSynthesisVoice; index: number; assignments: VoiceAssignments };
