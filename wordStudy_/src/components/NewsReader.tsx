import { StudyCheck } from './StudyCheck';
import { MemoryIcon } from './MemoryIcon';
import type { LearningRecords } from '../hooks/useLearningRecords';
import type { User } from '../types';
import { RepeatControl } from './RepeatControl';
import { LessonOpenButton } from './LessonOpenButton';
import { summaryParts, summaryRoles, summaryCategories } from '../news/summary';
import { usePlayerKeyboard } from '../hooks/usePlayerKeyboard';
import { useKeyboardRate } from '../hooks/useKeyboardRate';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { NewsArticle } from '../../shared/news';
import { api } from '../api';
import { Player } from '../news/player.mjs';
import { useWakeLock, type Settings } from '../study';
import { Icon } from '../ui';
import { isVoiceSelected } from '../playback/voices';

function SummaryLabel({ label, offset, paused }: { label: string; offset: number; paused: boolean }) {
  const element = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const node = element.current;
      if (!node) return;
      node.style.left = '0px';
      const bounds = node.getBoundingClientRect();
      node.style.left = `${Math.max(12 - bounds.left, Math.min(0, window.innerWidth - 12 - bounds.right))}px`;
    };
    fit(); window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return <strong ref={element} data-summary={label} className="news-summary-label" style={{ marginTop: `${-offset * 1.3}em`, animationPlayState: paused ? 'paused' : 'running' }}>{label}</strong>;
}

export function NewsReader({ settings, initialArticles = [], initialArticleId = '', user, learning }: { user?: User | null; learning?: LearningRecords; settings: Settings; initialArticles?: NewsArticle[]; initialArticleId?: string }) {
  const [articles, setArticles] = useState<NewsArticle[]>(initialArticles);
  const [selectedId, setSelectedId] = useState(initialArticles.find(item => item.id === initialArticleId)?.id ?? initialArticles[0]?.id ?? '');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('기사를 불러오는 중입니다.');
  const [visible, setVisible] = useState(true);
  const [rate, setRate] = useState(1);
  const [playback, setPlayback] = useState({ index: 0, state: 'stopped', mode: 'all', charIndex: -1, run: 0 });
  const player = useRef<Player | null>(null);
  const current = useRef<HTMLElement | null>(null);
  const container = useRef<HTMLElement | null>(null);
  const controls = useRef<HTMLElement | null>(null);
  const article = articles.find(item => item.id === selectedId);
  const loadedArticle = useRef<NewsArticle | undefined>(undefined);
  const heard = useRef<(index: number, method: 'single' | 'continuous') => void>(() => {});
  heard.current = (index, method) => { const loaded = loadedArticle.current; if (loaded && index > 0) learning?.heard({ kind: 'news', id: loaded.id, version: JSON.stringify(loaded.sentences.map(s => s.en)), sentenceCount: loaded.sentences.length }, index - 1, method); };
  const studyTarget = article ? {kind:'news' as const,id:article.id,version:JSON.stringify(article.sentences.map(s=>s.en)),sentenceCount:article.sentences.length} : undefined;
  const articleContent = JSON.stringify(article && [article.id, article.title, article.sentences]);
  const changeKeyboardRate = useKeyboardRate(rate, setRate);
  usePlayerKeyboard({ toggle: () => player.current?.toggle(true), repeatLine: () => player.current?.readOne(undefined, true), stop: () => player.current?.stop(),
    move: direction => player.current?.move(direction, 1), speed: changeKeyboardRate });
  useWakeLock(settings.wake);

  useEffect(() => {
    const footer = controls.current;
    if (!footer) return;
    const resize = () => container.current?.style.setProperty('--news-player-height', `${footer.getBoundingClientRect().height}px`);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(footer);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const instance = new Player(window.speechSynthesis, text => new SpeechSynthesisUtterance(text), (value, message) => {
      setPlayback({ index: value.index, state: value.state, mode: value.mode, charIndex: value.charIndex, run: value.run });
      setStatus(message);
    });
    instance.onSentenceEnd = (index, method) => heard.current(index, method);
    player.current = instance;
    const stop = () => instance.stop();
    window.addEventListener('pagehide', stop);
    return () => {
      instance.cancel();
      player.current = null;
      window.removeEventListener('pagehide', stop);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void api<NewsArticle[]>('news/articles').then(items => {
      if (controller.signal.aborted) return;
      setArticles(items);
      if (!items.length) setStatus('등록된 기사가 없습니다.');
    }).catch(() => {
      if (!controller.signal.aborted) setError('기사를 불러오지 못했습니다. 새로고침해 주세요.');
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!articles.length) return;
    function fromAddress() {
      const url = new URL(location.href);
      if (url.searchParams.get('tab') !== 'news') return;
      const id = url.searchParams.get('article');
      const found = articles.find(item => item.id === id) ?? articles[0];
      setNotice(id && id !== found.id ? '해당 기사를 찾을 수 없어 첫 번째 기사를 표시합니다.' : '');
      setSelectedId(found.id);
      url.searchParams.set('article', found.id);
      if (url.href !== location.href) history.replaceState(null, '', url);
    }
    fromAddress();
    window.addEventListener('popstate', fromAddress);
    return () => window.removeEventListener('popstate', fromAddress);
  }, [articles]);

  useEffect(() => {
    if (!article) { loadedArticle.current = undefined; player.current?.load([]); return; }
    loadedArticle.current = article;
    player.current?.load([{ en: article.title }, ...article.sentences]);
    const previousTitle = document.title;
    document.title = `${article.title} · 영어 학습`;
    return () => { document.title = previousTitle; };
  }, [articleContent]);

  useEffect(() => { if (player.current) player.current.rate = rate; }, [rate]);
  useEffect(() => {
    const instance = player.current;
    if (!instance) return;
    instance.voiceAllowed = (voice: SpeechSynthesisVoice) => isVoiceSelected(voice, settings.excludedVoiceKeys);
    if (instance.state !== 'stopped') instance.stop();
  }, [settings.excludedVoiceKeys]);
  useEffect(() => {
    if (playback.state === 'playing') current.current?.scrollIntoView({ block: 'nearest' });
  }, [playback.index, playback.state]);

  function select(id: string) {
    const url = new URL(location.href);
    url.searchParams.set('tab', 'news'); url.searchParams.set('article', id);
    if (url.href !== location.href) history.pushState(null, '', url);
    setNotice(''); setSelectedId(id);
  }
  let source = '';
  try {
    const url = new URL(article?.source_url ?? '');
    if (url.protocol === 'https:' || url.protocol === 'http:') source = url.href;
  } catch { /* 유효한 출처만 링크로 표시한다. */ }

  return <main ref={container} className="news-reader" aria-labelledby="news-title">
    <label className="news-picker">기사 선택<select aria-label="기사 선택" value={selectedId} disabled={!articles.length} onChange={event => select(event.target.value)}>
      {articles.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
    </select></label>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {user && learning?.ready && article && <p className="mt-3 text-sm" aria-live="polite">학습 {learning?.count('news', article.id) ?? 0}회</p>}
    <h1 id="news-title" ref={node => { if (playback.index === 0) current.current = node; }} className={playback.index === 0 && playback.state !== 'stopped' ? 'news-current' : ''} lang="en"><button type="button" className="news-title-play" title="제목부터 재생" disabled={!article} onClick={() => player.current?.click(0)}>{article?.title || '영어뉴스'}</button></h1>
    {visible && article?.kr_title && <p lang="ko" className="news-title-translation">{article.kr_title}</p>}
    {source && <a className="text-accent underline" href={source} target="_blank" rel="noopener noreferrer">{article?.source_label || '출처 보기'}</a>}
    {article?.summary && <div className="news-summary-legend" aria-label="6하원칙 색상">{summaryCategories.map(item => <span key={item.label} data-summary={item.label}>{item.label} · {item.meaning}</span>)}</div>}
    <div className={`news-connected ${visible ? 'news-bilingual' : ''}`} lang="en">
    {article?.sentences.map((sentence, index) => <span key={`${article.id}:${index}`} ref={node => { if (playback.index === index + 1) current.current = node; }} className={`news-sentence news-inline ${playback.index === index + 1 && playback.state !== 'stopped' ? 'news-current' : ''}`}>
      <span role="button" tabIndex={0} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); player.current?.click(index + 1); } }} className="news-english" lang="en" aria-current={playback.index === index + 1 ? 'true' : undefined} onClick={() => player.current?.click(index + 1)}>
        {summaryParts(sentence.en, article.summary).map(part => {
          const active = playback.index === index + 1 && playback.state !== 'stopped';
          const roles = active ? summaryRoles(part.matches, playback.charIndex) : [];
          return <span key={part.start} data-summary={roles[0]} data-summary-context={roles[1]} className={roles.length ? 'news-summary-hit' : undefined}>
            {active && part.labels.filter(label => part.matches.some(match => match.label === label && playback.charIndex >= match.start)).map((label, i) => <SummaryLabel key={`${playback.run}:${label}`} label={label} offset={i} paused={playback.state === 'paused'} />)}
            {part.text}
          </span>;
        })}
        <StudyCheck complete={!!studyTarget && !!learning?.isHeard(studyTarget, index)} />
      </span>{' '}
      {visible && <span lang="ko" className="news-inline-translation news-translation">{sentence.ko}</span>}
    </span>)}
    </div>
    {visible && article && <div className="news-translations" lang="ko">{article.sentences.map((sentence, index) => <p key={index} className={`news-translation ${playback.index === index + 1 && playback.state !== 'stopped' ? 'news-current' : ''}`}>{sentence.ko}</p>)}</div>}
    {!!article?.vocabulary?.length && <section className="news-vocabulary" aria-label="뉴스 단어"><h2>Vocabulary</h2><dl>{article.vocabulary.map((item, index) => {

      return <div key={index}><dt>{user && item.lesson_id && <>{learning?.memoryReady && learning.memories.some(m=>m.kind==='dialogue'&&m.id===item.lesson_id&&m.memorized) && <span role="img" aria-label="기억 중"><MemoryIcon active /></span>}{learning?.ready && <span className="mr-2" aria-label={`학습 ${learning.count('dialogue',item.lesson_id)}회`}>{learning.count('dialogue',item.lesson_id)}</span>}</>}{item.lesson_id ? <LessonOpenButton id={item.lesson_id}>{item.word}</LessonOpenButton> : item.word}</dt><dd>{item.description}</dd></div>;
    })}</dl></section>}
    <footer ref={controls} className="news-controls" aria-label="뉴스 재생" aria-keyshortcuts="Space Control+Space Escape ArrowUp ArrowDown ArrowLeft ArrowRight">
      <div className="news-control-row">
        <button className="icon-button border border-edge" disabled={!article} aria-label={playback.state === 'playing' ? '일시정지' : playback.state === 'paused' ? '이어 듣기' : '재생'} onClick={() => player.current?.toggle()}><Icon name={playback.state === 'playing' ? 'pause' : 'play'} /></button>
        <button className="icon-button border border-edge" disabled={!article} aria-label="정지" onClick={() => player.current?.stop()}><Icon name="stop" /></button>
        <RepeatControl disabled={!article} checked={playback.mode === 'all'} onChange={() => player.current?.setMode('all')} />
        <button className="control border border-edge" disabled={!article} onClick={() => player.current?.readOne()}>한 문장 읽기</button>
        <button className="control border border-edge" aria-label="한 문장 반복" title="한 문장 반복" aria-pressed={playback.mode === 'one'} disabled={!article} onClick={() => player.current?.readOne(undefined, true)}>1</button>
        <button className="control border border-edge" aria-label="한국어 해석 표시" aria-pressed={visible} onClick={() => setVisible(value => !value)}>A가</button>
        <label className="news-rate">속도 <input type="range" aria-label="뉴스 재생 속도" min="0.5" max="1.5" step="0.05" value={rate} onChange={event => setRate(Number(event.target.value))} />{rate.toFixed(2)}×</label>
      </div>
      <p role="status">{status}</p>
    </footer>
  </main>;
}
