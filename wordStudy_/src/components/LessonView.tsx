import { useLayoutEffect } from 'react';
import type { Lesson } from '../../shared/lesson';
import { usePlayback } from '../usePlayback';
import { useWakeLock, type Settings } from '../study';
import { usePlaybackKeyboard } from '../hooks/usePlaybackKeyboard';
import { Paragraphs } from './Paragraphs';
import { LessonPlaybackBar } from './LessonPlaybackBar';
import { ConversationCard } from './ConversationCard';

export function LessonView({ lesson, save, startSelected, autoPlay, onComplete, selectionCount, order, changeOrder, settings, changeSettings, repeat, changeRepeat, onSentenceHeard, showStudyCount, isSentenceHeard }: {
  isSentenceHeard?: (index: number) => boolean;
  onSentenceHeard?: (index: number, method: 'single' | 'continuous') => void; showStudyCount: boolean;
  repeat: boolean; changeRepeat: (repeat: boolean) => void;
  lesson: Lesson; save: (position: number) => void;
  startSelected: () => boolean;
  autoPlay: boolean; onComplete: () => void;
  selectionCount: number; order: 'reverse' | 'forward'; changeOrder: (order: 'reverse' | 'forward') => void; settings: Settings; changeSettings: (s: Settings) => void;
}) {
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [lesson.id]);

  const player = usePlayback(lesson, save, { autoPlay, onComplete, settings, onSentenceHeard });
  const wakeStatus = useWakeLock(settings.wake);
  const flat = lesson.conversations.flatMap(group => group.lines);
  usePlaybackKeyboard(player, settings, changeSettings);
  const playLabel = player.mode === 'playing' ? '일시정지' : player.mode === 'paused' || player.position > 0 ? '이어 듣기' : '재생';
  let offset = 0;

  return (
    <main data-line-repeat={player.loopLine !== null || undefined} className="lesson-content min-w-0 px-4 pb-24 pt-1 sm:px-8 md:px-10 md:pt-10">
      <div className="mb-6 break-words">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id="lesson-title" aria-current={player.mode !== 'idle' && player.introPhase ? 'true' : undefined}
            className={`min-w-0 text-3xl font-bold tracking-tight sm:text-4xl ${player.mode !== 'idle' && player.introPhase ? 'text-accent' : ''}`}>{lesson.title}</h2>
          {showStudyCount && <p className="ml-auto shrink-0 text-right text-sm text-slate-300" aria-live="polite">학습 {lesson.studyCount ?? 0}회</p>}
        </div>
        <Paragraphs values={lesson.description} />
      </div>
      <LessonPlaybackBar player={player} playLabel={playLabel} count={flat.length}
        speakers={[...new Set(flat.map(line => line.speaker))]} selectionCount={selectionCount}
        startSelected={startSelected} order={order} changeOrder={changeOrder} repeat={repeat}
        changeRepeat={changeRepeat} settings={settings} changeSettings={changeSettings} wakeStatus={wakeStatus} />
      {lesson.conversations.map((dialogue, group) => {
        const start = offset;
        offset += dialogue.lines.length;
        return <ConversationCard key={group} dialogue={dialogue} group={group} start={start}
          player={player} playLabel={playLabel} settings={settings} lessonTitle={lesson.title} isSentenceHeard={isSentenceHeard} />;
      })}
    </main>
  );
}
