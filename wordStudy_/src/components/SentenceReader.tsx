import { Icon, useToast } from '../ui';
import { StudyControls, type Settings } from '../study';
import { useSentenceReader } from '../hooks/useSentenceReader';

export function SentenceReader({ settings, changeSettings }: { settings: Settings; changeSettings: (settings: Settings) => void }) {
  const notify = useToast();
  const reader = useSentenceReader(settings);
  const { text, sentences, selected, playing, paused, repeat, wakeStatus, status, stop } = reader;
  return (
    <main className="min-w-0 px-4 pt-4 pb-24 sm:px-8 md:px-10 md:py-10" aria-labelledby="sentence-reader-title">
      <h2 id="sentence-reader-title" className="mb-4 text-3xl font-bold">영어 문장 읽기</h2>
      <label htmlFor="sentence-reader-input" className="mb-2 block text-slate-300">영어 문장</label>
      <textarea id="sentence-reader-input" lang="en" spellCheck={false} rows={12} value={text} onChange={event => {
        reader.changeText(event.target.value);
      }} className="mb-3 w-full rounded-xl border border-edge bg-panel p-3 focus-visible:outline-accent" />
      <section aria-label="문장 읽기 제어" className="playback-panel">
        <div className="playback-row">
          <button className="icon-button bg-accent text-slate-950" aria-label={playing ? paused ? '이어 듣기' : '일시정지' : '재생'} title={playing ? paused ? '이어 듣기' : '일시정지' : '재생'} disabled={!text.trim()} onClick={() => {
            reader.toggle();
          }}><Icon name={playing && !paused ? 'pause' : 'play'} /></button>
          <button className="icon-button border border-edge" aria-label="정지" title="정지" disabled={!playing} onClick={stop}><Icon name="stop" /></button>
          <label className="icon-button repeat-toggle" title="전체 문장 반복"><input type="checkbox" aria-label="반복 재생" disabled={selected.length > 0} checked={selected.length === 0 && repeat} onChange={event => {
            reader.changeRepeat(event.target.checked);
            notify(`반복 재생 ${event.target.checked ? '켬' : '끔'}`);
          }} /></label>
          <StudyControls settings={settings} change={changeSettings} />
        </div>
      </section>
      {sentences.length > 0 && (
        <fieldset className="mt-4 rounded-xl border border-edge bg-panel px-3 pb-2">
          <legend className="px-1 font-semibold">문장 선택</legend>
          <p className="mb-2 text-sm text-slate-300">체크한 문장만 위에서부터 차례로 읽고, 정지할 때까지 반복합니다.</p>
          {sentences.map((sentence, index) => (
            <label key={index} className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-slate-500/10">
              <input className="mt-1 size-4 shrink-0 accent-accent" type="checkbox" checked={selected.includes(index)}
                onChange={event => reader.changeSelection(index, event.target.checked)} />
              <span lang="en" className="min-w-0 wrap-break-word">{sentence}</span>
            </label>
          ))}
        </fieldset>
      )}
      <p role="status">{wakeStatus}</p>
      <p className="mt-2 text-sm text-slate-300" role="status">{status}</p>
    </main>
  );
}
