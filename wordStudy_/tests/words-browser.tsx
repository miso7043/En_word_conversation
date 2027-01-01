import {createRoot} from 'react-dom/client';
import {App} from '../src/App';
const noop=()=>{};
Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>[],cancel:noop,addEventListener:noop,removeEventListener:noop}});
const lesson=(id:string,title:string)=>({id,title,date:null,position:0,description:['설명'],isDefault:true,conversations:[{description:[],lines:[{speaker:'A',text:'Fixture sentence.'}]}]});
const lessons=[lesson('word','holistic'),lesson('phrase','in exchange for'),lesson('slash','vacate / vacant / vacancy')];
(window as any).fetch=async(url:any)=>{
 const endpoint=String(url).split('/api/')[1];
 const data=endpoint==='auth/session'?{enabled:true,user:{sub:'fixture',admin:false,csrf:'fixture'}}:endpoint==='config'?{canImport:true,canManageNews:false}:endpoint==='lessons'?lessons:endpoint==='study-records'?[{kind:'dialogue',id:'phrase',studyCount:7,lastStudiedAt:null}]:endpoint==='memory'?[{kind:'dialogue',id:'phrase',memorized:true,stage:2,checkedAt:null,nextReviewAt:null,reviewedAt:null}]:[];
 return new Response(JSON.stringify(data));
};
const tick=()=>new Promise(r=>setTimeout(r,20));
function check(ok:unknown,label:string){if(!ok)throw Error(label);}
async function until(test:()=>boolean){for(let i=0;i<200;i++){if(test())return;await tick();}throw Error('timeout: '+test);}
function menu(label:string){const b=[...document.querySelectorAll<HTMLButtonElement>('header button')].find(b=>b.textContent===label);check(b,'메뉴 '+label);b!.click();}
async function run(){
 localStorage.clear();sessionStorage.clear();
 createRoot(document.getElementById('root')!).render(<App initial={{lessons}}/>);
 await until(()=>document.getElementById('lesson-title')?.textContent==='holistic');await tick();
 check(document.body.textContent?.includes('collocation'),'collocation 메뉴');
 check(!document.querySelector('header')!.textContent?.includes('대화연습'),'메뉴 이름 변경');
 menu('collocation');await until(()=>document.getElementById('lesson-title')?.textContent==='in exchange for');
 await until(()=>document.body.textContent?.includes('학습 7회')===true);
 check(document.querySelectorAll('.lesson-list-item').length===0||!document.querySelector('aside')?.textContent?.includes('holistic'),'목록 분리');
 menu('단어');await until(()=>document.getElementById('lesson-title')?.textContent==='holistic');
 check(document.body.textContent?.includes('vacate / vacant / vacancy'),'슬래시 제목 단어 유지');
 menu('collocation');await until(()=>document.getElementById('lesson-title')?.textContent==='in exchange for');
 check(document.body.textContent?.includes('학습 7회'),'재진입 시 기존 횟수 유지');
 history.back();await until(()=>document.getElementById('lesson-title')?.textContent==='holistic');
 history.pushState({},'', '?lesson=phrase');window.dispatchEvent(new PopStateEvent('popstate'));
 await until(()=>document.getElementById('lesson-title')?.textContent==='in exchange for');
 check(new URL(location.href).searchParams.get('tab')==='collocations','기존 자료 주소의 새 메뉴 연결');
 document.getElementById('result')!.textContent='PASS: 단어/collocation 메뉴·목록 분리, / 단어 유지, 기존 학습 7회 유지, 메뉴 재진입·뒤로가기';
}
run().catch(e=>{document.getElementById('result')!.textContent='FAIL: '+e.stack;});
