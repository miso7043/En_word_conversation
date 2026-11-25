import { SentenceSelectionInput } from './SentenceSelectionInput';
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
      <SentenceSelectionInput text={text} sentences={sentences} selected={selected}
        changeText={reader.changeText} changeSelection={reader.changeSelection} />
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
      <p role="status">{wakeStatus}</p>
      <p className="mt-2 text-sm text-slate-300" role="status">{status}</p>
    </main>
  );
}
