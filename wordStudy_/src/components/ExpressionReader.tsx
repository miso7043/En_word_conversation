import { topicMinimum } from '../../shared/dashboard';
import { useIdleCounts } from '../hooks/useIdleCounts';
import { usePlayerKeyboard } from '../hooks/usePlayerKeyboard';
import { playbackRate } from '../playback/keyboard.mjs';
import { useEffect, useMemo, useState } from 'react';
import { expressionSpeech, type ExpressionTopic } from '../../shared/expression';
import { api } from '../api';
import type { LearningRecords } from '../hooks/useLearningRecords';
import { useVerbPatternPlayback } from '../hooks/useVerbPatternPlayback';
import { ExpressionPlayer } from '../expressions/player.mjs';
import { StudyControls, useWakeLock, type Settings } from '../study';
import type { User } from '../types';

export function ExpressionReader({ initialTopics, user, learning, settings, changeSettings }: {
  initialTopics?: ExpressionTopic[]; user: User | null; learning: LearningRecords;
  settings: Settings; changeSettings: (value: Settings) => void;
}) {
  const [topics, setTopics] = useState(initialTopics ?? []);
  const [topicId, setTopicId] = useState('');
  const [showTranslation, setShowTranslation] = useState(true);
  const [loading, setLoading] = useState(!initialTopics);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const counts=useIdleCounts(learning);
  const orderedTopics=useMemo(()=>[...topics].sort((a,b)=>topicMinimum(a.items.map(i=>i.id),id=>counts.items.find(r=>r.kind==='expression'&&r.id===id)?.studyCount??0)-topicMinimum(b.items.map(i=>i.id),id=>counts.items.find(r=>r.kind==='expression'&&r.id===id)?.studyCount??0)),[topics,counts.items]);
  const topic = topics.find(item => item.id === topicId) ?? orderedTopics[0];
  const cards = useMemo(() => (topic?.items ?? []).map(item => ({ item, speech: expressionSpeech(item) })), [topic]);
  const speech = useMemo(() => cards.flatMap(card => card.speech), [cards]);
  const targets = useMemo(() => new Map(cards.flatMap(({ item, speech }) => speech.map((segment, index) => [segment.key, {
    target: { kind: 'expression' as const, id: item.id, version: item.version, sentenceCount: speech.length }, index,
  }] as const))), [cards]);
  const playback = useVerbPatternPlayback(speech, settings, (key, method) => {
    const found = targets.get(key);
    if (found) learning.heard(found.target, found.index, method);
  }, ExpressionPlayer, counts.active);
  useEffect(()=>counts.sync(playback.state),[playback.state,learning.items]);
  usePlayerKeyboard({ toggle: playback.toggle, stop: playback.stop, move: playback.move,
    speed: direction => changeSettings({ ...settings, rate: playbackRate(settings.rate, direction) }) });
  const wakeStatus = useWakeLock(settings.wake && playback.state === 'playing');
  useEffect(() => {
    if (initialTopics && !attempt) return;
    let canceled = false;
    setLoading(true); setError('');
    void api<ExpressionTopic[]>('expressions').then(items => { if (!canceled) setTopics(items); })
      .catch(() => { if (!canceled) setError('표현 자료를 불러오지 못했습니다. 다시 시도해 주세요.'); })
      .finally(() => { if (!canceled) setLoading(false); });
    return () => { canceled = true; };
  }, [initialTopics, attempt]);
  useEffect(()=>{const id=new URL(location.href).searchParams.get('material');if(id){const t=topics.find(t=>t.items.some(i=>i.id===id));if(t)setTopicId(t.id);}},[topics]);
  useEffect(()=>{const id=new URL(location.href).searchParams.get('material');if(id)requestAnimationFrame(()=>document.querySelector(`[data-expression-id=${CSS.escape(id)}]`)?.scrollIntoView({block:'center'}));},[topic?.id]);
  function segmentButton(index: number, segments: typeof speech, text: string) {
    const segment = segments[index];
    return <button type="button" lang="en" className="expression-speech" aria-label={`영어 재생: ${text}`}
      aria-current={playback.key === segment.key ? 'true' : undefined} onClick={() => playback.playExample(segment)}>{text}</button>;
  }
  return <main ref={playback.readerRef} className="expression-reader lesson-content min-w-0 px-4 py-6 sm:px-8">
    <h1 className="text-2xl font-bold mb-4" lang="en">Natural English Expressions</h1>
    <div className="expression-toolbar">
      <label className="expression-topic">주제<select value={topic?.id ?? ''} onChange={event => { playback.stop(); setTopicId(event.target.value); }} disabled={!topics.length}>
        {orderedTopics.map(item => <option key={item.id} value={item.id} lang="en">{item.title}</option>)}
      </select></label>
      <label className="flex gap-2 items-center"><input type="checkbox" checked={showTranslation} onChange={event => setShowTranslation(event.target.checked)} />한국어 해석 표시</label>
    </div>
    {!user && <p className="text-sm mt-3">로그인하면 표현별 학습 횟수가 저장됩니다.</p>}
    {loading && <p role="status" className="py-4">표현 자료를 불러오는 중입니다.</p>}
    {error && <p role="alert" className="py-4">{error}<button className="control border border-edge ml-2" onClick={() => setAttempt(value => value + 1)}>다시 시도</button></p>}
    {!loading && !error && !topics.length && <p className="py-4">등록된 표현이 없습니다.</p>}
    {topic && <h2 lang="en" className="text-xl font-bold mt-6">{topic.title}</h2>}
    {cards.map(({ item, speech }) => {
      const active = playback.scope === 'card' && speech.some(segment => segment.key === playback.key);
      return <article key={item.id} className="verb-card expression-card" data-expression-id={item.id}>
        <header className="expression-card-header">
          <h3 className="text-xl font-bold">{segmentButton(0, speech, `${item.number}. ${item.title}`)}</h3>
          <div className="flex gap-3 items-center shrink-0">
            {user && learning.ready && <span className="text-sm" aria-live="polite">학습 {learning.count('expression', item.id)}회</span>}
            <button className="control border border-edge" aria-label={`${item.title} ${active ? playback.state === 'paused' ? '이어 듣기' : '일시정지' : '재생'}`} onClick={() => playback.playCard(speech)}>
              {active ? playback.state === 'paused' ? '이어 듣기' : '일시정지' : '표현 재생'}
            </button>
          </div>
        </header>
        <div className="expression-comparison">
          <section className="expression-awkward"><h4 lang="en" className="font-bold">Awkward</h4>{segmentButton(1, speech, item.awkward)}</section>
          <section className="expression-natural"><h4 lang="en" className="font-bold">Natural</h4>{segmentButton(2, speech, item.natural)}</section>
        </div>
        <section className="expression-why"><h4 lang="en" className="font-bold italic">Why</h4>{segmentButton(3, speech, item.why)}</section>
        <div className="expression-dialogues">{item.dialogues.map((dialogue, di) => <section key={dialogue.id} className="expression-dialogue">
          <h4 className="font-bold">{segmentButton(4 + di * 5, speech, dialogue.title)}</h4>
          {dialogue.lines.map((line, li) => <div key={li} className="expression-turn">
            <span className="expression-speaker" aria-label={`화자 ${line.speaker}`}>{line.speaker}</span>
            <div className="min-w-0">{segmentButton(5 + di * 5 + li, speech, line.en)}
              {showTranslation && <p lang="ko" className="expression-translation">{line.ko}</p>}
            </div>
          </div>)}
        </section>)}</div>
      </article>;
    })}
    <section aria-label="영어 표현 재생 제어" className="verb-player mt-4"><div className="flex flex-wrap items-center gap-3">
      <button className="control border border-edge" disabled={!speech.length} onClick={playback.playAll}>{playback.scope === 'all' && playback.state !== 'stopped' ? playback.state === 'paused' ? '주제 이어 듣기' : '주제 일시정지' : '주제 전체 재생'}</button>
      {playback.scope !== 'all' && playback.state !== 'stopped' && <button className="control border border-edge" onClick={playback.toggle}>{playback.state === 'paused' ? '이어 듣기' : '일시정지'}</button>}
      <button className="control border border-edge" disabled={playback.state === 'stopped'} onClick={playback.stop}>정지</button>
      <StudyControls settings={settings} change={changeSettings} />
    </div><p role="status" className="text-sm mt-2">{playback.message}</p>{wakeStatus && <p className="text-sm">{wakeStatus}</p>}</section>
  </main>;
}
