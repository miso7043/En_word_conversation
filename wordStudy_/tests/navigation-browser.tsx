import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { StudyHeader } from '../src/components/StudyHeader';
import type { StudyPage } from '../src/types';
const tick=()=>new Promise(resolve=>setTimeout(resolve,30));
function check(value:unknown,label:string){if(!value)throw Error(label);}
function click(selector:string){document.querySelector<HTMLButtonElement>(selector)!.click();}
function Harness(){
 const [page,setPage]=useState<StudyPage>('idioms');
 return <div className="application-shell"><div className="mx-auto max-w-6xl"><StudyHeader page={page} user={{sub:'fixture',admin:false,csrf:'fixture'}} authReady authEnabled onLogout={()=>{}} onChangePage={setPage} onOpenPicker={()=>{}}/>
  <div className="study-layout has-lessons"><aside className="desktop-lessons">자료 목록</aside><main style={{minHeight:600,padding:32}}><h1>{page}</h1><p>선택한 자료의 학습 화면입니다.</p><div className="playback-panel">재생 제어</div></main></div>
 </div></div>;
}
const root=createRoot(document.getElementById('root')!);
async function run(){
 root.render(<Harness/>);await tick();await tick();
 const mobile=innerWidth<768,drawer=document.querySelector<HTMLDialogElement>('dialog')!;
 const nav=()=>document.querySelector<HTMLElement>(mobile?'dialog[open] nav':'aside.desktop-navigation nav')!;
 if(mobile){click('[aria-label="메뉴 열기"]');await tick();check(drawer.open,'모바일 서랍 열림');check(drawer.contains(document.activeElement),'서랍 내부 초기 포커스');}
 check(nav().querySelector('[aria-current="page"]')?.textContent==='Idiom','현재 하위 메뉴 강조');
 check(nav().querySelector('[aria-expanded]')?.getAttribute('aria-expanded')==='true','Expressions 진입 시 자동 펼침');
 check(![...nav().querySelectorAll('button')].some(x=>x.textContent==='학습'||x.textContent==='자료관리'||x.textContent==='자료 관리'),'학습 그룹·자료관리 메뉴 없음');
 const expressions=nav().querySelector<HTMLButtonElement>('[aria-expanded]')!;
 expressions.click();await tick();check(expressions.getAttribute('aria-expanded')==='false','그룹 접기');expressions.click();await tick();
 nav().querySelector<HTMLButtonElement>('[aria-label="Metaphor"]')!.click();await tick();
 check(document.querySelector('[aria-label="현재 위치"]')?.textContent==='Expressions › Metaphor','현재 위치 경로');
 if(mobile){
  check(!drawer.open,'항목 선택 후 서랍 닫기');check(document.activeElement===document.querySelector('[aria-label="메뉴 열기"]'),'닫은 후 포커스 복귀');
  click('[aria-label="메뉴 열기"]');await tick();click('[aria-label="메뉴 닫기"]');await tick();check(!drawer.open,'닫기 버튼');
  click('[aria-label="메뉴 열기"]');await tick();drawer.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:innerWidth-1,clientY:100}));await tick();check(!drawer.open,'서랍 바깥 클릭 닫기');
 }else{
  const sidebar=document.querySelector<HTMLElement>('.desktop-navigation')!;
  check(sidebar.getBoundingClientRect().width===224,'PC 왼쪽 메뉴 폭');
  check(document.querySelector('.playback-panel')!.getBoundingClientRect().left>=sidebar.getBoundingClientRect().right,'재생바와 전체 메뉴 겹침 없음');
  click('[aria-label="메뉴 접기"]');await tick();check(sidebar.hidden,'PC 메뉴 접기');click('[aria-label="메뉴 펼치기"]');await tick();check(!sidebar.hidden,'PC 메뉴 펼치기');
 }
 check(document.documentElement.scrollWidth<=innerWidth,'가로 넘침 없음');
 if(mobile){click('[aria-label="메뉴 열기"]');await tick();}
 document.getElementById('result')!.textContent='PASS: 계층형 메뉴·현재 위치·자동 펼침·PC 접기·모바일 서랍/닫기/포커스/배경·재생바 위치';
}
run().catch(error=>{document.getElementById('result')!.textContent='FAIL: '+error.stack;});
