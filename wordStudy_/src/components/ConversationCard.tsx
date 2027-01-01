import { StudyCheck } from './StudyCheck';
import { phoneticParts } from '../phonetics/stress.mjs';
import type { Lesson } from '../../shared/lesson';
import type { Settings } from '../study';
import { Concealed } from '../study';
import type { usePlayback } from '../usePlayback';
import { Icon } from '../ui';
import { Paragraphs } from './Paragraphs';

export function ConversationCard({ dialogue, group, start, player, playLabel, settings, lessonTitle, isSentenceHeard }: {
  isSentenceHeard?: (index: number) => boolean;
  dialogue: Lesson['conversations'][number]; group: number; start: number;
  player: ReturnType<typeof usePlayback>; playLabel: string; settings: Settings; lessonTitle: string;
}) {
  return (
    <article data-conversation-repeat={player.loopConversation === group || undefined} className="conversation-card mb-4 rounded-2xl border border-edge bg-panel p-4 sm:p-6">
      <div className="mb-3 flex flex-col items-start gap-2 md:mb-2 md:flex-row md:justify-between md:gap-3">
        <h3 className="min-w-0 break-words text-base font-semibold md:text-xl">{phoneticParts(dialogue.title ?? '').map((part, index) => part.stressed
          ? <strong key={index} style={{ color: '#ef4444', fontWeight: 700 }}>{part.text}</strong>
          : part.text)}</h3>
        <button type="button" className="control flex shrink-0 items-center gap-2 border border-edge bg-panel px-3 text-sm text-accent md:text-base"
          disabled={!player.canPlay || !dialogue.lines.length} aria-pressed={player.loopConversation === group}
          aria-label={`${group + 1}번째 대화 반복`} onClick={() => player.toggleConversationRepeat(group)}>
          <Icon name="repeat" />{player.loopConversation === group ? '대화 반복 해제' : '대화 반복'}
        </button>
      </div>
      <Paragraphs values={dialogue.description} />
      {player.cast[group] && (
        <p className="mb-3 text-xs leading-relaxed text-slate-400">
          {[...player.cast[group]].map(([speaker, voice]) => `${speaker} · ${voice.name} (${voice.lang})`).join(' / ')}
        </p>
      )}
      <div className="grid gap-2">
        {dialogue.lines.map((line, index) => {
          const position = start + index;
          const complete = !!isSentenceHeard?.(position);
          const active = player.mode !== 'idle' && !player.introPhase && player.position === position;
          return (
            <div key={index} id={`line-${position}`} data-study-complete={complete || undefined} data-repeating={player.loopLine === position || undefined} className={`dialogue-line flex flex-col scroll-mt-28 items-start gap-2 md:flex-row md:gap-3 rounded-xl border p-2 sm:p-3 ${active ? 'border-accent bg-sky-950' : 'border-transparent bg-canvas'}`}>
              <div className="flex shrink-0 flex-row items-center gap-1 md:flex-col">
                <button className="control min-w-11 border border-edge bg-panel px-2 text-accent" disabled={!player.canPlay} onClick={() => player.playLine(position)}
                  aria-label={`${line.speaker} · ${index + 1}번째 대사 · ${active ? playLabel : '여기부터 재생'}`}>{line.speaker}</button>
                <button type="button" className="icon-button border border-edge" disabled={!player.canPlay}
                  aria-label={`${line.speaker} · ${position + 1}번째 대사 한 문장 반복`} aria-pressed={player.loopLine === position}
                  title={player.loopLine === position ? '한 문장 반복 해제' : '한 문장 반복'} onClick={() => player.toggleLineRepeat(position)}>
                  <Icon name="repeat" />
                </button>
              </div>
              <div className="min-w-0 w-full break-words py-1 md:w-auto md:flex-1">
                <p lang="en" className="leading-relaxed"><StudyCheck complete={complete} /><Concealed label="영어 보기" text={line.text} hidden={settings.hideEnglish} phrases={line.keyPhrase?.length ? line.keyPhrase : [lessonTitle]} /></p>
                {line.meaning && <p className="mt-1 text-sm leading-relaxed text-slate-300"><Concealed label="해석 보기" text={line.meaning} hidden={settings.hideMeaning} /></p>}
                {player.turnProgress && player.position === position && <div className="mt-3 role-progress">
                  <progress aria-label="내 역할 연습 진행" max={player.turnProgress.speechMs + 3000} value={player.turnProgress.phase === 'extra' ? player.turnProgress.speechMs + 3000 - player.turnProgress.remainingMs : undefined} />
                  <p className="mt-1 text-sm text-slate-300">{player.mode === 'paused' ? '일시정지됨' : player.turnProgress.phase === 'speech' ? '내 차례 · 음소거로 연습 중' : `내 차례 · 추가 시간 ${(player.turnProgress.remainingMs / 1000).toFixed(1)}초`}</p>
                </div>}
              </div>
            </div>
          );
        })}
      </div>
    </article>
  );
}
