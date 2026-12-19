export type PlaybackActions = { repeatLine?: () => void; toggle: () => void; stop: () => void; move: (direction: -1 | 1) => void; speed: (direction: -1 | 1) => void };
export function handlePlaybackKeyboard(event: KeyboardEvent, actions: PlaybackActions): boolean;
export function playbackRate(rate: number, direction: number): number;
