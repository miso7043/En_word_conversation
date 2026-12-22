import { usePlayerKeyboard } from '../hooks/usePlayerKeyboard';
import { useKeyboardRate } from '../hooks/useKeyboardRate';
import { RepeatControl } from './RepeatControl';
import { useEffect, useRef } from 'react';
import { Icon } from '../ui';
import { StudyControls, type Settings } from '../study';
import { useSentenceReader } from '../hooks/useSentenceReader';

export function SentenceReader({ settings, changeSettings }: { settings: Settings; changeSettings: (settings: Settings) => void }) {
  const reader = useSentenceReader(settings);
  const { text, sentences, singleRepeat, sentenceIndex, playing, paused, repeat, wakeStatus, status } = reader;
  const reading = singleRepeat || playing;
  const passage = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const focusEditor = useRef(false);
  useEffect(() => {
    if (reading) passage.current?.focus();
    else if (focusEditor.current) {
      focusEditor.current = false;
      input.current?.focus();
    }
  }, [reading]);
  const changeKeyboardRate = useKeyboardRate(settings.rate, rate => changeSettings({ ...settings, rate }));
  usePlayerKeyboard({ toggle: reader.toggle, repeatLine: () => reader.changeSingleRepeat(true, sentenceIndex), stop: stopForEditing, move: reader.moveSentence,
    speed: changeKeyboardRate });
  useEffect(() => {
    if (reading) passage.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [reading, sentenceIndex]);
  function stopForEditing() {
    focusEditor.current = true;
    reader.changeSingleRepeat(false);
    if (!reading) {
      focusEditor.current = false;
      input.current?.focus();
    }
  }
  let cursor = 0;
  const lines = sentences.map((sentence, index) => {
    const start = text.indexOf(sentence, cursor);
    const prefix = text.slice(cursor, start);
    cursor = start + sentence.length;
    return <span key={index}>{prefix}<button type="button" className="reader-sentence" data-repeating={singleRepeat && playing && sentenceIndex === index ? '' : undefined} aria-current={playing && sentenceIndex === index ? 'true' : undefined}
      aria-label={`${index + 1}번 문장 반복: ${sentence}`} onClick={() => reader.playSentence(index)}>{sentence}</button></span>;
  });
  return (
    <main className="min-w-0 px-4 pt-1 pb-24 sm:px-8 md:px-10" aria-labelledby="sentence-reader-title">
      <h2 id="sentence-reader-title" className="mb-3 text-xl font-semibold">영어 문장 읽기</h2>
      <div className="mb-3 flex flex-nowrap items-center justify-between gap-3">
        <label className="flex shrink-0 items-center gap-2 whitespace-nowrap">
          <input type="checkbox" checked={singleRepeat} disabled={!sentences.length} onChange={event => reader.changeSingleRepeat(event.target.checked)} />
          한 문장씩 반복
        </label>
        <button type="button" className="control shrink-0 whitespace-nowrap border border-edge" disabled={!singleRepeat || !playing} onClick={reader.deleteCurrentSentence}>한 문장 삭제</button>
      </div>
      {reading ? (
        <>
          <p id="sentence-repeat-help" className="sr-only" title="문장 클릭·좌우 방향키로 읽을 문장을 바꿉니다. Ctrl+Space로 현재 문장을 반복합니다. 처음과 마지막 문장은 서로 이어집니다.">문장 클릭·좌우 방향키로 읽을 문장을 바꿉니다. Ctrl+Space로 현재 문장을 반복합니다. 처음과 마지막 문장은 서로 이어집니다.</p>
          <div ref={passage} tabIndex={-1} lang="en" className="sentence-passage" role="region" aria-label="문장별 반복 읽기" aria-describedby="sentence-repeat-help">
            {lines}{text.slice(cursor)}
          </div>
        </>
      ) : (
        <>
          <textarea ref={input} aria-label="영어 문장" id="sentence-reader-input" lang="en" spellCheck={false} rows={12} value={text}
            onChange={event => reader.changeText(event.target.value)} className="mb-3 w-full rounded-xl border border-edge bg-panel p-3 focus-visible:outline-accent" />
        </>
      )}
      <section aria-label="문장 읽기 제어" className="playback-panel">
        <div className="playback-row">
          <button className="icon-button bg-accent text-slate-950" aria-label={playing ? paused ? '이어 듣기' : '일시정지' : '재생'} title={playing ? paused ? '이어 듣기' : '일시정지' : '재생'} disabled={!text.trim()} onClick={() => {
            reader.toggle();
          }}><Icon name={playing && !paused ? 'pause' : 'play'} /></button>
          <button className="icon-button border border-edge" aria-label="정지" title="정지" disabled={!playing && !singleRepeat} onClick={stopForEditing}><Icon name="stop" /></button>
          <RepeatControl disabled={singleRepeat} checked={!singleRepeat && repeat} onChange={reader.changeRepeat} />
          {singleRepeat && <button className="icon-button border border-edge" aria-label="다음 문장" title="다음 문장" onClick={reader.nextSentence}><Icon name="next" /></button>}
          <StudyControls settings={settings} change={changeSettings} />
        </div>
      </section>
      <p role="status">{wakeStatus}</p>
      <p className="mt-2 text-sm text-slate-300" role="status">{status}</p>
    </main>
  );
}
