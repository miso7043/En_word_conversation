import {createRoot} from 'react-dom/client';
import {App} from '../src/App';
const noop=()=>{};
Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>[],cancel:noop,addEventListener:noop,removeEventListener:noop}});
const fixture={id:'fixture.json',title:'Conflict fixture',category:'word' as const,date:null,position:0,description:[],revision:'current',isDefault:false,canEdit:true,conversations:[{description:[],lines:[{speaker:'A',text:'One.'},{speaker:'B',text:'Two.'}]}]};
const event=(id:string)=>({kind:'dialogue',id:'fixture.json',version:id==='conflict'?'unknown-old':'current',sentenceCount:2,eventId:id,completedAt:'2027-01-01T13:49:14.309Z',method:'mixed'});
let owner='fixture',transientSucceeds=false,confirmResult=false,confirmations=0;
const requests:string[]=[],accepted:string[]=[];
window.confirm=()=>{confirmations++;return confirmResult;};
(window as any).fetch=async(url:any,options:any={})=>{
 const path=String(url).split('/api/')[1],body=options.body?JSON.parse(options.body):undefined;let data:any=[];
 if(path==='auth/session')data={enabled:true,user:{sub:owner,admin:false,csrf:'fixture'}};
 else if(path==='config')data={canImport:true};else if(path==='lessons')data=[fixture];
 else if(path==='study-completions'){
  requests.push(body.eventId);
  if(body.eventId==='conflict')return new Response(JSON.stringify({message:'자료 변경',code:'STUDY_MATERIAL_CHANGED'}),{status:409});
  if(body.eventId==='other-conflict')return new Response(JSON.stringify({message:'같은 완료 ID를 다른 자료에 사용할 수 없습니다.'}),{status:409});
  if(body.eventId==='transient'&&!transientSucceeds)return new Response(JSON.stringify({message:'일시적 서버 오류'}),{status:500});
  accepted.push(body.eventId);data={studyCount:accepted.length,lastStudiedAt:body.completedAt};
 }else if(path==='study-records')data=[];
 return new Response(JSON.stringify(data));
};
const tick=()=>new Promise(resolve=>setTimeout(resolve,30));
function check(ok:unknown,label:string){if(!ok)throw Error(label);}
async function until(test:()=>boolean){for(let i=0;i<200;i++){if(test())return;await tick();}throw Error('timeout '+test);}
function button(label:string){return [...document.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent===label);}
const key='learning-history-v1:fixture',coverage={'dialogue:fixture.json':{version:'current',sentenceCount:2,heard:[0],methods:['single']}};
async function run(){
 localStorage.clear();sessionStorage.clear();localStorage.setItem(key,JSON.stringify({coverage,pending:[event('conflict'),event('valid'),event('transient')]}));
 const root=createRoot(document.getElementById('root')!);root.render(<App initial={{lessons:[fixture]}}/>);
 await until(()=>!!button('저장 불가 기록 삭제'));
 const saved=()=>JSON.parse(localStorage.getItem(key)!);
 check(saved().pending.length===2&&accepted.includes('valid'),'충돌이 정상 기록 저장을 막지 않음');check(saved().pending[0].version==='unknown-old','원래 버전 보존');
 const before=requests.filter(x=>x==='conflict').length;window.dispatchEvent(new Event('focus'));await tick();await tick();check(requests.filter(x=>x==='conflict').length===before,'자동 재전송에서 확인 불가 충돌 생략');
 check(document.body.textContent?.includes('재시도만으로 저장되지 않습니다'),'충돌 안내');
 button('저장 불가 기록 삭제')!.click();await tick();check(confirmations===1&&saved().pending.length===2,'삭제 취소 시 기록 유지');
 confirmResult=true;button('저장 불가 기록 삭제')!.click();await until(()=>saved().pending.length===1);
 check(saved().pending[0].eventId==='transient','삭제 대상은 확인된 충돌만');check(JSON.stringify(saved().coverage)===JSON.stringify(coverage),'미완료 문장 유지');
 transientSucceeds=true;await until(()=>!!button('학습 기록 재시도'));button('학습 기록 재시도')!.click();await until(()=>saved().pending.length===0);check(accepted.includes('transient'),'일시적 실패 재시도 정상 저장');check(!button('저장 불가 기록 삭제'),'충돌 해결 후 삭제 버튼 제거');
 owner='other';localStorage.setItem('learning-history-v1:other',JSON.stringify({coverage:{},pending:[event('other-conflict')]}));root.render(<App key="other" initial={{lessons:[fixture]}}/>);
 await until(()=>document.body.textContent?.includes('같은 완료 ID를 다른 자료에 사용할 수 없습니다.')===true);
 check(!button('저장 불가 기록 삭제'),'다른 409 오류는 자료 변경 삭제 대상으로 취급하지 않음');check(saved().pending.length===0,'다른 계정 기록 격리');
 document.getElementById('result')!.textContent='PASS: 충돌 보존·정상 기록 전송·자동 재시도 생략·명시적 삭제/취소·부분 진도 보존·일시적 실패 재시도·다른 409/계정 격리';
}
run().catch(error=>{document.getElementById('result')!.textContent='FAIL: '+error.stack;});
