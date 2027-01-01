// 운영 DB 없이 실제 대시보드 컴포넌트를 모의 API로 검증한다.
import { useState } from 'react';
import { useAddressParameter } from '../src/hooks/useAddressParameter';
import { createRoot } from 'react-dom/client';
import { StudyDashboard } from '../src/components/StudyDashboard';
import { dashboardKinds } from '../src/dashboard-data';
import type { DashboardKind } from '../shared/dashboard';
const w=window as any;
const now=new Date(), yesterday=new Date(now.getTime()-86400000);
const events=dashboardKinds.flatMap(({kind},index)=>Array.from({length:2},(_,i)=>({kind,id:'same',title:`${kind} fixture`,completedAt:new Date(now.getTime()-index*3600000-i*1000).toISOString(),exact:true,deleted:kind==='expression'})));
events.push({kind:'dialogue',id:'older',title:'Earlier study',completedAt:yesterday.toISOString(),exact:true,deleted:false});
let fail=false,empty=false,owner='fixture';
w.fetch=async(url:any)=>{
 const path=String(url).split('/api/')[1];
 return new Response(JSON.stringify(path==='study-dashboard'?(empty?[]:events):[{id:'topic',title:'Topic',items:[{id:'expr',title:'Expression practice'}]}]),{status:fail&&path==='study-dashboard'?500:200});
};
const learning:any={ready:true,memoryReady:true,items:[],memories:[],error:'',memoryError:'',count:()=>0,isHeard:()=>false,heard(){},changeMemory:async()=>{},refreshMemory:async()=>{}};
const lessons:any=[{id:'fixture.json',title:'Practice dialogue'}];
function Harness(){
 const [kind,setKind]=useState<DashboardKind|undefined>(),[userId,setUserId]=useState(owner);
 const [view,setView]=useAddressParameter('view', ['', 'dashboard'] as const);
 w.fixture={setKind,setUserId,setView,view};
 return <StudyDashboard key={`${kind}:${userId}`} kind={kind} userId={userId} user={{sub:userId,admin:false,csrf:'fixture'}} learning={learning} lessons={lessons} lessonsReady lessonError="" retryLessons={()=>{}}/>;
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,20));
const check=(ok:any,label:string)=>{if(!ok)throw Error(label);};
async function until(test:()=>boolean){for(let i=0;i<200;i++){if(test())return;await tick();}throw Error('timeout: '+test);}
function tab(name:string){const b=[...document.querySelectorAll<HTMLButtonElement>('[role=tab]')].find(b=>b.textContent===name);check(b,'tab '+name);b!.click();}
function weeklyFirst(){check(document.querySelector('#dashboard-filter-panel')?.firstElementChild?.classList.contains('dashboard-weekly'),'종류별 화면은 주간 자료부터');check(!document.querySelector('.dashboard-graph'),'종류별 그래프 없음');}
const root=createRoot(document.getElementById('root')!);
async function run(){
 root.render(<Harness/>);await until(()=>document.querySelectorAll('.dashboard-graph').length===2);
 w.fixture.setView('dashboard');await until(()=>w.fixture.view==='dashboard');
 w.fixture.setView('');await until(()=>w.fixture.view==='');
 history.back();await until(()=>w.fixture.view==='dashboard');
 history.forward();await until(()=>w.fixture.view==='');
 check(document.querySelectorAll('.dashboard-bar').length===0,'막대 없음');
 check(document.querySelectorAll('polyline').length===18,'9종 선 2개 그래프');
 check(document.querySelectorAll('circle').length===360,'28일과 12주 각 9종 점');
 check(new Set([...document.querySelectorAll('polyline')].map(p=>p.getAttribute('stroke'))).size===9,'종류별 9색');
 check(document.querySelectorAll('[data-weekly-kind]').length===9,'종류별 주간 자료');
 check(!document.querySelector('[data-memory-kind]'),'전체에 복습 목록 없음');
 check(![...document.querySelectorAll('h3')].some(e=>e.textContent?.includes('미학습')),'전체에 미학습 없음');
 for(const kind of ['dialogue','news','verb-pattern'] as DashboardKind[]){
  const link=document.querySelector<HTMLAnchorElement>('[data-weekly-kind="'+kind+'"] a')!;
  check(link?.target==='_blank'&&link.rel.includes('noopener'),'주간 자료 새 탭 '+kind);
  const url=new URL(link.href);check(url.searchParams.get(kind==='dialogue'?'lesson':kind==='news'?'article':'material')==='same','자료 ID '+kind);
 }
 check(!document.querySelector('[data-weekly-kind="expression"] a'),'삭제 자료 열기 제외');
 const daily=document.querySelector('.dashboard-graph')!;daily.querySelector('summary')!.click();check(daily.querySelectorAll('tbody tr').length===28,'날짜별 표 유지');
 tab('Word');await until(()=>!!document.querySelector('[data-memory-kind="dialogue"]'));weeklyFirst();
 check(document.querySelectorAll('[data-weekly-kind]').length===1,'종류별 주간 자료 1그룹');
 check([...document.querySelectorAll('h2')].some(e=>e.textContent==='학습과 복습'),'복습 제목 통일');
 check(new URL(location.href).searchParams.get('dashboardKind')==='dialogue','대화 탭 주소 저장');
 tab('영어뉴스');await until(()=>document.querySelector('[role=tab][aria-selected=true]')?.textContent==='영어뉴스');
 history.back();await until(()=>document.querySelector('[role=tab][aria-selected=true]')?.textContent==='Word');
 history.forward();await until(()=>document.querySelector('[role=tab][aria-selected=true]')?.textContent==='영어뉴스');
 tab('Natural English');await until(()=>!!document.querySelector('[data-memory-kind="expression"]'));weeklyFirst();
 check(!document.querySelector('[data-memory-kind="dialogue"]'),'다른 종류 복습 제외');
 check([...document.querySelectorAll<HTMLAnchorElement>('[data-memory-kind] a')].every(a=>a.target==='_blank'&&a.rel.includes('noopener')),'복습 자료 새 탭');
 check(!document.body.textContent?.includes('여기서 학습'),'현재 화면에서 학습 열기 제거');
 tab('전체');await until(()=>document.querySelectorAll('.dashboard-graph').length===2);
 for(const kind of ['dialogue','news','verb-pattern','expression'] as DashboardKind[]){
  w.fixture.setKind(kind);await until(()=>!!document.querySelector('[data-weekly-kind="'+kind+'"]')&&!document.querySelector('[role=tablist]'));weeklyFirst();
 }
 empty=true;w.fixture.setUserId('empty');await until(()=>document.body.textContent?.includes('이번 주 완료한 학습이 없습니다.')===true);weeklyFirst();
 fail=true;w.fixture.setUserId('failed');await until(()=>!!document.querySelector('[role=alert]'));check(!document.querySelector('.dashboard-weekly'),'오류를 0회로 표시하지 않음');
 fail=false;empty=false;w.fixture.setKind(undefined);w.fixture.setUserId('final');await until(()=>document.querySelectorAll('.dashboard-graph').length===2);
 await tick();check(document.documentElement.scrollWidth<=innerWidth,'문서 가로 넘침 없음');
 check([...document.querySelectorAll<HTMLElement>('.dashboard-chart')].every(el=>el.scrollWidth<=el.clientWidth||el.scrollLeft>0),'모바일 최신 구간 표시');
 window.scrollTo(0,0);
 document.getElementById('result')!.textContent='PASS: new-tab-links/back-forward-view-and-filter/nine-color-lines/points/grouped-weekly/global-no-review/kind-weekly-first/no-kind-graphs/titles/empty/error/mobile';
}
run().catch(e=>{document.getElementById('result')!.textContent='FAIL: '+e.stack;root.unmount();});
