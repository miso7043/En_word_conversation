import { Fragment,useEffect,useRef,useState } from 'react';
import { dayKey,orderMemoryGroups,visibleReview,type MemoryKind } from '../../shared/dashboard';
import type { ExpressionTopic } from '../../shared/expression';
import type { LearningRecords } from '../hooks/useLearningRecords';
import type { User } from '../types';
import type { Settings } from '../study';
import { materialUrl } from '../materialUrl';
import { MemoryIcon } from './MemoryIcon';
import { ExpressionReader } from './ExpressionReader';
type Material={id:string;title:string};
const date=(s:string)=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'}).format(new Date(s));
export function DashboardMemory({kind,user,materials,ready,error,retry,learning,topics,settings,changeSettings}:{
 kind:MemoryKind;user:User;materials:Material[];ready:boolean;error:string;retry:()=>void;learning:LearningRecords;
 topics?:ExpressionTopic[];settings:Settings;changeSettings:(settings:Settings)=>void;
}){
 const [pending,setPending]=useState('');const [failure,setFailure]=useState('');
 const [expanded,setExpanded]=useState('');const panel=useRef<HTMLElement>(null);
 const [today,setToday]=useState(()=>dayKey(new Date()));
 useEffect(()=>{const next=Date.parse(today+'T00:00:00+09:00')+86400000;const timer=setTimeout(()=>setToday(dayKey(new Date())),Math.max(100,next-Date.now()+50));return()=>clearTimeout(timer);},[today]);
 useEffect(()=>{if(expanded)panel.current?.scrollIntoView({block:'start',behavior:'smooth'});},[expanded]);
 if(!ready)return <section className="dashboard-panel"><h2>{kind==='dialogue'?'대화연습':'영어표현'} 복습</h2><p role="status">{error||'자료를 불러오는 중입니다.'}</p>{error&&<button className="control border border-edge" onClick={retry}>자료 다시 불러오기</button>}</section>;
 if(!learning.memoryReady)return <section className="dashboard-panel"><p role="status">{learning.memoryError||'기억 상태를 불러오는 중입니다.'}</p>{learning.memoryError&&<button className="control border border-edge" onClick={()=>void learning.refreshMemory()}>기억 상태 재시도</button>}</section>;
 const memory=(id:string)=>learning.memories.find(m=>m.kind===kind&&m.id===id);
 const count=(id:string)=>learning.count(kind,id);
 const last=(id:string)=>learning.items.find(s=>s.kind===kind&&s.id===id)?.lastStudiedAt??null;
 const remembered=(id:string)=>!!memory(id)?.memorized;
 const ordered=orderMemoryGroups(materials,count,last,remembered);
 const unlearned=ordered.filter(m=>count(m.id)===0);
 const older=materials.filter(m=>!remembered(m.id)).sort((a,b)=>Number(count(a.id)>0)-Number(count(b.id)>0)||(last(a.id)??'').localeCompare(last(b.id)??''));
 const allRemembered=materials.filter(m=>remembered(m.id));
 const scheduled=allRemembered.filter(m=>visibleReview(memory(m.id)!)).sort((a,b)=>(memory(a.id)?.nextReviewAt??'').localeCompare(memory(b.id)?.nextReviewAt??'')||count(a.id)-count(b.id));
 const overdue=allRemembered.filter(m=>memory(m.id)?.nextReviewAt&&Date.parse(memory(m.id)!.nextReviewAt!)<=Date.now());
 const hiddenToday=allRemembered.length-scheduled.length;
 async function change(id:string,action:'on'|'off'|'remember'){
  setPending(id);setFailure('');
  try{await learning.changeMemory(id,action,kind);}catch{setFailure('기억 상태를 저장하지 못했습니다. 다시 시도해 주세요.');}finally{setPending('');}
 }
 function list(title:string,items:Material[],reviewable=false){return <section className="dashboard-panel"><h3>{title} · {items.length}</h3>{!items.length&&<p>해당 자료가 없습니다.</p>}<ul className="dashboard-list">{items.map((m,index)=><Fragment key={m.id}>
  {remembered(m.id)&&(index===0||!remembered(items[index-1].id))&&<li className="memory-divider" role="separator" aria-label="기억한 자료"><span>기억한 자료</span></li>}
  <li data-memory-kind={kind} data-memory-id={m.id}>
   <a className="text-accent text-left underline" href={materialUrl(kind,m.id)} target="_blank" rel="noopener noreferrer" title="새 탭에서 학습">{m.title}<span aria-hidden="true"> ↗</span></a>
   <span>{count(m.id)}회</span>
   <button type="button" className="icon-button memory-toggle border border-edge" aria-label={`${m.title}: ${remembered(m.id)?'기억 중, 해제':'기억하기'}`} aria-pressed={remembered(m.id)} disabled={pending===m.id} onClick={()=>void change(m.id,remembered(m.id)?'off':'on')}><MemoryIcon active={remembered(m.id)}/></button>
   {kind==='expression'&&<button className="control border border-edge" onClick={()=>setExpanded(m.id)}>여기서 학습</button>}
   {reviewable?<><small>재확인 {memory(m.id)?.nextReviewAt?date(memory(m.id)!.nextReviewAt!):''}</small><button className="control border border-edge" disabled={pending===m.id} onClick={()=>void change(m.id,'remember')}>기억나요</button><button className="control border border-edge" disabled={pending===m.id} onClick={()=>void change(m.id,'off')}>잊었어요</button></>:<small>{last(m.id)?date(last(m.id)!):'학습 기록 없음'}</small>}
  </li>
 </Fragment>)}</ul></section>;}
 return <section aria-label={`${kind==='dialogue'?'대화연습':'영어표현'} 학습과 복습`}>
  <h2 className="text-xl font-bold mt-6">{kind==='dialogue'?'대화연습':'영어표현'} 학습과 복습</h2>
  {failure&&<p role="alert">{failure}</p>}
  <div className="dashboard-summary"><p>미학습 {unlearned.length}개</p><p>기억 중 {allRemembered.length}개</p><p>재확인 예정 {allRemembered.length-overdue.length}개</p><p>기한 경과 {overdue.length}개</p></div>
  {list('미학습',unlearned)}{list('기억하지 못한 자료 · 오래된 학습순',older)}
  {hiddenToday>0&&<p className="mt-4 text-sm" role="status">오늘 기억 확인을 마친 자료 {hiddenToday}개는 오늘 재확인 목록에서 제외됩니다.</p>}
  {list('기억 재확인 · 빠른 예정일순',scheduled,true)}
  {expanded&&kind==='expression'&&<section ref={panel} className="dashboard-panel dashboard-embedded-study" aria-label="대시보드에서 표현 학습"><div className="flex justify-between items-center"><h2>표현 바로 학습</h2><button className="control border border-edge" onClick={()=>setExpanded('')}>학습 닫기</button></div><ExpressionReader key={expanded} focusId={expanded} embedded initialTopics={topics} user={user} learning={learning} settings={settings} changeSettings={changeSettings}/></section>}
 </section>;
}
