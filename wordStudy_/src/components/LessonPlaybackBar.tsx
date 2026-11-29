import type { Settings } from '../study';
import { StudyControls } from '../study';
import type { usePlayback } from '../usePlayback';
import { Icon, useToast } from '../ui';
import type { PlaybackOrder } from '../types';

export function LessonPlaybackBar({ player, playLabel, count, speakers, selectionCount, startSelected, order, changeOrder, repeat, changeRepeat, settings, changeSettings, wakeStatus }: {
  player: ReturnType<typeof usePlayback>; playLabel: string; count: number; speakers: string[];
  selectionCount: number; startSelected: () => boolean;
  order: PlaybackOrder; changeOrder: (order: PlaybackOrder) => void;
  repeat: boolean; changeRepeat: (repeat: boolean) => void;
  settings: Settings; changeSettings: (settings: Settings) => void; wakeStatus: string;
}) {
  const notify = useToast();
  const nextLabel = player.loopConversation !== null ? '다음 대화 반복' : player.loopLine !== null ? '다음 문장 반복' : '다음 문장';
  return (
    <section aria-label="음성 제어" className="playback-panel">
      <div className="playback-row">
        <button className="icon-button bg-accent text-slate-950" aria-label={playLabel} disabled={!count && !selectionCount} onClick={() => {
          if (player.mode !== 'playing' && !player.checkVoices()) return;
          if (player.mode !== 'idle' || !startSelected()) player.toggle();
        }} aria-keyshortcuts="Space" title={playLabel}>
          <Icon name={player.mode === 'playing' ? 'pause' : 'play'} />
        </button>
        <button className="icon-button border border-edge" aria-label="정지" title="정지" disabled={player.mode === 'idle' && player.position === 0} onClick={() => {
          player.stop();
          requestAnimationFrame(() => document.getElementById('lesson-title')?.scrollIntoView({ block: 'start', behavior: 'instant' }));
        }}><Icon name="stop" /></button>
        <button className="icon-button border border-edge" aria-label={nextLabel} title={nextLabel} disabled={!player.canPlay} onClick={player.nextLine}><Icon name="next" /></button>
        <button className="icon-button border border-edge" aria-label={`연속 재생 방향: ${order === 'reverse' ? '아래에서 위' : '위에서 아래'}`} title={order === 'reverse' ? '아래에서 위 · 방향 바꾸기' : '위에서 아래 · 방향 바꾸기'} onClick={() => {
          const next = order === 'reverse' ? 'forward' : 'reverse';
          changeOrder(next);
          notify(`재생 방향: ${next === 'reverse' ? '아래에서 위' : '위에서 아래'}`);
        }}><Icon name={order === 'reverse' ? 'up' : 'down'} /></button>
        <label className="icon-button repeat-toggle" title="반복 재생"><input type="checkbox" aria-label="반복 재생" checked={repeat} onChange={event => {
          changeRepeat(event.target.checked);
          notify(`반복 재생 ${event.target.checked ? '켬' : '끔'}`);
        }} /></label>
        <StudyControls settings={settings} change={changeSettings} speakers={speakers} count={count} />
      </div>
      <p className="sr-only" role="status">{player.status}</p>
      {wakeStatus && <p className="playback-notice" role="status">{wakeStatus}</p>}
    </section>
  );
}
