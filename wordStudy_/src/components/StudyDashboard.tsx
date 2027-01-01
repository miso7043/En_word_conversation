import { lessonCategoryOf } from '../../shared/lesson-category';
import { materialUrl } from '../materialUrl';
import { useAddressParameter } from '../hooks/useAddressParameter';
import { DashboardGraph } from './DashboardGraph';
import { dashboardKinds, weeklyMaterials } from '../dashboard-data';
import { useEffect, useState } from 'react';
import type { DashboardEvent } from '../../shared/dashboard';
import { dayKey, weekKey } from '../../shared/dashboard';
import type { DashboardKind } from '../../shared/dashboard';
import type { Lesson } from '../../shared/lesson';
import type { LearningRecords } from '../hooks/useLearningRecords';
import { api } from '../api';
import { DashboardMemory } from './DashboardMemory';
import type { ExpressionTopic } from '../../shared/expression';
import type { User } from '../types';
const labels: Record<DashboardKind, string> = { dialogue: 'Word', collocation: 'Collocation', idiom: 'Idiom', proverb: 'Proverb', metaphor: 'Metaphor', simile: 'Simile', news: '영어뉴스', 'verb-pattern': '동사패턴', expression: 'Natural English' };
const date = (s: string) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(s));
export function StudyDashboard({ kind, userId, learning, lessons, lessonsReady, lessonError, retryLessons, user }: {
    user:User|null;
    kind?: DashboardKind;
    userId?: string;
    learning: LearningRecords;
    lessons: Lesson[];
    lessonsReady: boolean;
    lessonError: string;
    retryLessons: () => void;
}) {
    const [filter, setFilter] = useAddressParameter('dashboardKind', ['', 'dialogue', 'collocation', 'idiom', 'proverb', 'metaphor', 'simile', 'news', 'verb-pattern', 'expression'] as const);
    const [state, setState] = useState<{
        owner: string;
        events: DashboardEvent[];
    } | null>(null);
    const [error, setError] = useState('');
    const [attempt, setAttempt] = useState(0);
    const [topics,setTopics]=useState<ExpressionTopic[]>([]);
    const [topicsReady,setTopicsReady]=useState(false);const [topicsError,setTopicsError]=useState('');
    const [topicAttempt,setTopicAttempt]=useState(0);
    useEffect(()=>{if(!userId||(kind||filter)!=='expression')return;let canceled=false;setTopicsError('');setTopicsReady(false);
      void api<ExpressionTopic[]>('expressions').then(items=>{if(!canceled){setTopics(items);setTopicsReady(true);}}).catch(()=>{if(!canceled)setTopicsError('표현 자료를 불러오지 못했습니다.');});
      return()=>{canceled=true;};
    },[userId,kind,filter,topicAttempt]);
    useEffect(() => {
        let canceled = false;
        setError('');
        if (!userId)
            return;
        void api<DashboardEvent[]>('study-dashboard','GET',undefined,userId).then(events => {
            if (!canceled)
                setState({ owner: userId, events });
        }).catch(() => {
            if (!canceled)
                setError('통계를 불러오지 못했습니다.');
        });
        return () => { canceled = true; };
    }, [userId, attempt, learning.items]);
    if (!userId)
        return <main className="p-6"><h1>학습 대시보드</h1><p>로그인하면 개인 학습 통계와 복습 목록을 볼 수 있습니다.</p></main>;
    if (error)
        return <main role="alert" className="p-6">통계를 불러오지 못했습니다.<button className="control" onClick={() => setAttempt(a => a + 1)}>다시 시도</button></main>;
    if (state?.owner !== userId || !learning.ready)
        return <p role="status" className="p-6">학습 기록을 불러오는 중입니다.</p>;
    const selected = kind || filter;
    const events = state.events.filter(e => !selected || e.kind === selected);
    const now = new Date();
    const week = weekKey(now);
    const days = Array.from({ length: 28 }, (_, i) => dayKey(new Date(now.getTime() - (27 - i) * 86400000)));
    const weeks = Array.from({ length: 12 }, (_, i) => weekKey(new Date(now.getTime() - (11 - i) * 7 * 86400000)));
    const current = events.filter(e => e.exact && e.completedAt && weekKey(e.completedAt) === week);
    const materials = weeklyMaterials(events, week);
    const grouped = new Map(materials.map(item => [`${item.event.kind}:${item.event.id}`, item]));
    const first = new Map<string, string>();
    const uncertain = new Set<string>();
    for (const e of events) {
        const key = e.kind + ':' + e.id;
        if (!e.exact)
            uncertain.add(key);
        else if (e.completedAt && (!first.has(key) || e.completedAt < first.get(key)!))
            first.set(key, e.completedAt);
    }
    const newly = [...grouped.keys()].filter(key => !uncertain.has(key) && weekKey(first.get(key)!) === week).length;
    const reviewed = [...grouped.keys()].filter(key => uncertain.has(key) || weekKey(first.get(key)!) < week || grouped.get(key)!.count > 1).length;
    const tabs=[['','전체'],...Object.entries(labels)];
    function changeTab(index:number){const next=(index+tabs.length)%tabs.length;setFilter(tabs[next][0] as DashboardKind|'');document.getElementById(`dashboard-tab-${tabs[next][0]||'all'}`)?.focus();}
    return <main className="p-4 sm:p-8"><h1 className="text-2xl font-bold mb-4">{kind ? labels[kind] + ' ' : ''}학습 대시보드</h1>{!kind && <div role="tablist" aria-label="학습 항목" className="dashboard-binder-tabs">{tabs.map(([key,label],index)=><button key={key} id={`dashboard-tab-${key||'all'}`} role="tab" type="button" aria-controls="dashboard-filter-panel" aria-selected={filter===key} tabIndex={filter===key?0:-1} onClick={()=>setFilter(key as DashboardKind|'')} onKeyDown={event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();changeTab(event.key==='Home'?0:event.key==='End'?tabs.length-1:index+(event.key==='ArrowRight'?1:-1));}}}>{label}</button>)}</div>}
 <div id="dashboard-filter-panel" role={!kind?'tabpanel':undefined} aria-labelledby={!kind?`dashboard-tab-${filter||'all'}`:undefined}>
 {!selected && <><div className="dashboard-summary"><p>누적 완료 <strong>{events.length}회</strong></p><p>이번 주 완료 <strong>{current.length}회</strong></p><p>이번 주 처음 학습 <strong>{newly}개</strong></p><p>이번 주 복습 <strong>{reviewed}개</strong></p><p>이번 주 학습일 <strong>{new Set(current.map(e => dayKey(e.completedAt!))).size}일</strong></p></div>
 <p className="text-sm text-slate-400">한국 시간 · 월요일부터 한 주 · 완료한 학습 기준 · 처음 학습과 복습은 같은 주에 함께 집계될 수 있습니다.</p>
 {events.some(e => !e.exact) && <p className="text-sm text-amber-300">정확한 완료일이 없는 과거 복원 기록 {events.filter(e => !e.exact).length}회는 누적 횟수에만 포함됩니다. 이력이 불확실한 자료는 첫 학습 수에서 제외합니다.</p>}
 <DashboardGraph title="최근 28일 일간 학습" keys={days} events={events}/><DashboardGraph title="최근 12주 주간 학습" keys={weeks} events={events} weekly/></>}
 <section className="dashboard-panel dashboard-weekly" aria-label="이번 주 학습한 자료"><h2>이번 주 학습한 자료</h2>
  <div className={`dashboard-weekly-grid ${selected ? 'dashboard-weekly-single' : ''}`}>{dashboardKinds.filter(item => !selected || item.kind === selected).map(item => {
    const rows = materials.filter(row => row.event.kind === item.kind);
    return <section key={item.kind} className="dashboard-weekly-kind" data-weekly-kind={item.kind} aria-label={`${item.label} 이번 주 학습 자료`}>
      <h3><span style={{ backgroundColor: item.color }} aria-hidden="true" />{item.label}<small>{rows.length}개 · {rows.reduce((sum, row) => sum + row.count, 0)}회</small></h3>
      {!rows.length && <p className="dashboard-weekly-empty">이번 주 완료한 학습이 없습니다.</p>}
      <ul className="dashboard-list">{rows.map(({ event: e, count }) => <li key={`${e.kind}:${e.id}`}>
        {e.deleted ? <span>{e.title} (삭제된 자료)</span> : <a className="text-accent text-left underline" href={materialUrl(e.kind, e.id)} target="_blank" rel="noopener noreferrer" title="새 탭에서 학습">{e.title}<span aria-hidden="true"> ↗</span></a>}
        <span>{count}회</span><small>{date(e.completedAt!)}</small>
      </li>)}</ul>
    </section>;
  })}</div>
 </section>
 {user&&selected&&(['dialogue','collocation','idiom','proverb','metaphor','simile'].includes(selected))&&<DashboardMemory label={labels[selected]} kind="dialogue" materials={lessons.filter(lesson => lessonCategoryOf(lesson) === (selected==='dialogue'?'word':selected))} ready={lessonsReady} error={lessonError} retry={retryLessons} learning={learning}/>}
 {user&&selected==='expression'&&<DashboardMemory kind="expression" materials={topics.flatMap(t=>t.items)} ready={topicsReady} error={topicsError} retry={()=>setTopicAttempt(n=>n+1)} learning={learning}/>}
 </div>
 </main>;
}
