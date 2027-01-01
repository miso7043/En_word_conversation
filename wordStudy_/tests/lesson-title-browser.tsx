import { createRoot } from 'react-dom/client';
import { LessonView } from '../src/components/LessonView';
const spoken:any[]=[];
Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class {text:string;constructor(text:string){this.text=text;}}});
const voice={name:'English',lang:'en-US',voiceURI:'english'};
Object.defineProperty(window,'speechSynthesis',{value:{paused:false,getVoices:()=>[voice],addEventListener(){},removeEventListener(){},cancel(){},resume(){},speak(u:any){spoken.push(u);}}});
const tick=()=>new Promise(r=>setTimeout(r,20));
function check(ok:unknown,label:string){if(!ok)throw Error(label);}
async function until(test:()=>boolean){for(let i=0;i<200;i++){if(test())return;await tick();}throw Error('timeout: '+test);}
function click(label:string){document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click();}
async function run(){
createRoot(document.getElementById('root')!).render(<LessonView lesson={{id:'holistic.json',title:'holistic',date:null,position:0,description:['형용사: 총체적인, 전체론적인, 전인적인'],conversations:[{description:[],lines:[{speaker:'A',text:'A holistic approach.'}]}]}} settings={{rate:.95,repeat:1,hideEnglish:false,hideMeaning:false,role:'',wake:false,readDescription:true}} save={()=>{}} startSelected={()=>false} autoPlay={false} onComplete={()=>{}} selectionCount={0} order="forward" changeOrder={()=>{}} changeSettings={()=>{}} repeat={false} changeRepeat={()=>{}} showStudyCount />);
await until(()=>!!document.getElementById('lesson-title'));await tick();
const title=document.getElementById('lesson-title')!,initial=getComputedStyle(title).color;
click('재생');await until(()=>spoken.length===1);
function highlighted(){check(title.getAttribute('aria-current')==='true','제목 현재 구간');check(getComputedStyle(title).color!==initial,'제목 실제 글자색 변경');check(getComputedStyle(title).backgroundColor==='rgb(242, 233, 216)','제목 강조 배경');check(!document.querySelector('#line-0')!.classList.contains('bg-sky-950'),'대사 강조 없음');}
check(spoken[0].text==='holistic','제목 발화');highlighted();
spoken[0].onend();await until(()=>spoken.length===2);highlighted();check(spoken[1].lang==='ko-KR','설명 발화');
click('일시정지');await tick();highlighted();click('이어 듣기');await until(()=>spoken.length===3);highlighted();
spoken[2].onend();await until(()=>spoken.length===4);
check(!title.hasAttribute('aria-current'),'대화 전환 제목 해제');check(getComputedStyle(title).color===initial,'기본 색 복원');check(document.querySelector('#line-0')!.classList.contains('bg-sky-950'),'대사 강조');
click('정지');await tick();check(!title.hasAttribute('aria-current'),'정지 제목 해제');
document.getElementById('result')!.textContent='PASS: holistic 제목·설명 실제 색상 변경, 일시정지·재개 유지, 대화 전환·정지 해제';
}
run().catch(e=>{document.getElementById('result')!.textContent='FAIL: '+e.stack;});
