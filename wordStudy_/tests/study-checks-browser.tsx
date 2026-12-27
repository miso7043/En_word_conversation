// 일회용 브라우저에서 실제 훅·화면을 실행한다. API와 음성 종료만 모의한다.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useLearningRecords } from '../src/hooks/useLearningRecords';
import { ExpressionReader } from '../src/components/ExpressionReader';
import { VerbPatternReader } from '../src/components/VerbPatternReader';
import { NewsReader } from '../src/components/NewsReader';
import { LessonView } from '../src/components/LessonView';
import raw from '../data/expressions.json';
const w=window as any;
const settings={rate:1,repeat:1,hideEnglish:false,hideMeaning:false,role:'',wake:false,readDescription:false,excludedVoiceKeys:[]};
const topic=raw.find(t=>t.items.some(i=>i.id==='expression-17'))!;
const topics=[{...topic,items:topic.items.filter(i=>i.id==='expression-17').map(i=>({...i,version:'fixture'}))}];
const lesson={id:'fixture.json',title:'Fixture',revision:'fixture',date:null,description:[],position:0,conversations:[{description:[],lines:[{speaker:'A',text:'First.'},{speaker:'B',text:'Second.'},{speaker:'A',text:'Last.'}]}]};
const news={id:'fixture-news',title:'News title',sentences:[{en:'First news.',ko:'첫 문장'},{en:'Last news.',ko:'마지막 문장'}]};
const verb={id:'to-fixture',revision:'fixture',verb:'decide',meaning:'결정하다',category:'to',subgroup:'Fixture',ordinal:1,usages:[{label:'to do',examples:['First example.','Last example.']}]};
let spoken:any[]=[];
const synth={paused:false,getVoices:()=>[{voiceURI:'fixture',name:'English adult',lang:'en-US'}],addEventListener(){},removeEventListener(){},cancel(){},pause(){this.paused=true;},resume(){this.paused=false;},speak(u:any){spoken.push(u);u.onstart?.();}};
Object.defineProperty(window,'speechSynthesis',{value:synth});
w.SpeechSynthesisUtterance=class{ text:string; constructor(text:string){this.text=text;} };
const events=new Map<string,number>(),ids=new Set<string>();
let release:(()=>void)|undefined,hold=false;
w.fetch=async (url:any,options:any={})=>{
 const path=String(url).split('/api/')[1];let value:any=[];
 if(path==='study-completions'){
  if(hold)await new Promise<void>(resolve=>release=resolve);
  const e=JSON.parse(options.body),key=options.headers['X-Study-User']+':'+e.kind+':'+e.id;
  if(!ids.has(e.eventId)){ids.add(e.eventId);events.set(key,(events.get(key)??0)+1);}
  value={studyCount:events.get(key),lastStudiedAt:new Date().toISOString()};
 }else if(path==='study-records'){
  const owner=options.headers['X-Study-User'];
  value=[...events].filter(([k])=>k.startsWith(owner+':')).map(([key,studyCount])=>{const [,kind,...rest]=key.split(':');return {kind,id:rest.join(':'),studyCount,lastStudiedAt:null};});
 }else if(path==='news/articles')value=[news];
 else if(path==='verb-patterns')value=[verb];
 return new Response(JSON.stringify(value),{status:200});
};
function Harness(){
 const [user,setUser]=useState<any>({sub:'a',admin:false,csrf:'fixture'}),[mode,setMode]=useState('expression'),[embedded,setEmbedded]=useState(false);
 const learning=useLearningRecords(user);
 w.fixture={learning,setUser,setMode,setEmbedded};
 return <div><output id="count">{learning.count(mode==='expression'?'expression':mode==='verb'?'verb-pattern':mode==='news'?'news':'dialogue',mode==='expression'?'expression-17':mode==='verb'?verb.id:mode==='news'?news.id:lesson.id)}</output>
 {mode==='expression'?<ExpressionReader key={user?.sub} initialTopics={topics} embedded={embedded} focusId={embedded?'expression-17':undefined} user={user} learning={learning} settings={settings} changeSettings={()=>{}}/>
 :mode==='verb'?<VerbPatternReader initialItems={[verb] as any} user={user} learning={learning} settings={settings} changeSettings={()=>{}} canManage={false}/>
 :mode==='news'?<NewsReader initialArticles={[news] as any} user={user} learning={learning} settings={settings}/>
 :<LessonView lesson={lesson} save={()=>{}} startSelected={()=>false} autoPlay={false} onComplete={()=>{}} selectionCount={0} order="forward" changeOrder={()=>{}} settings={settings} changeSettings={()=>{}} repeat={false} changeRepeat={()=>{}} showStudyCount
 onSentenceHeard={(index,method)=>learning.heard({kind:'dialogue',id:lesson.id,version:'fixture',sentenceCount:3},index,method)} isSentenceHeard={index=>learning.isHeard({kind:'dialogue',id:lesson.id,version:'fixture',sentenceCount:3},index)}/>}</div>;
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,20));
function check(ok:any,message:string){if(!ok)throw Error(message);}
async function until(test:()=>boolean){for(let i=0;i<150;i++){if(test())return;await tick();}throw Error('timeout: '+test.toString());}
const marks=()=>document.querySelectorAll('.study-check').length;
function click(selector:string,index=0){const button=document.querySelectorAll<HTMLElement>(selector)[index];check(button,'missing '+selector);button.click();}
async function finish(){spoken.at(-1).onend({elapsedTime:.1});await tick();}
let root=createRoot(document.getElementById('root')!);
async function mount(){root.render(<Harness/>);await until(()=>document.querySelectorAll('.expression-speech').length===29&&w.fixture.learning.ready&&w.fixture.learning.memoryReady);for(let i=0;i<5;i++)await tick();}
async function run(){
 localStorage.clear();await mount();
 check(marks()===0,'처음에는 체크 없음');
 click('.expression-speech',1);await tick();check(marks()===0,'재생 시작만으로 완료되지 않음');await finish();await until(()=>marks()===1);
 for(let i=0;i<3;i++){click('.expression-speech',1);await tick();await finish();}check(marks()===1,'중복 재생');
 for(let i=2;i<29;i++){click('.expression-speech',i);await tick();await finish();}
 check(marks()===28,'제목을 제외한 28구간 완료');check(!document.querySelector('.expression-speech')?.hasAttribute('data-study-complete'),'제목 미완료');check(document.querySelector('#count')?.textContent==='0','미완료일 때 횟수 0');
 check(getComputedStyle(document.querySelector('[data-study-complete]')!).boxShadow.includes('37, 99, 235'),'파란 테두리');
 root.unmount();root=createRoot(document.getElementById('root')!);await mount();check(marks()===28,'저장된 체크 복원');
 hold=true;click('.expression-speech',0);await tick();await finish();await until(()=>marks()===0&&!!release);
 check(document.querySelector('#count')?.textContent==='0','저장 대기 중 횟수 유지');
 click('.expression-speech',4);await tick();await finish();check(marks()===1,'다음 회차 시작');
 hold=false;release!();await until(()=>document.querySelector('#count')?.textContent==='1');check(marks()===1,'지연 저장 응답은 다음 회차 체크 유지');
 w.fixture.setUser({sub:'b',admin:false,csrf:'fixture'});await until(()=>w.fixture.learning.ready&&document.querySelector('#count')?.textContent==='0');check(marks()===0,'계정 분리');
 w.fixture.setUser({sub:'a',admin:false,csrf:'fixture'});await until(()=>w.fixture.learning.ready&&marks()===1);
 w.fixture.setMode('news');await until(()=>!!document.querySelector('.news-english'));
 click('.news-title-play');await tick();await finish();check(marks()===0,'뉴스 제목 제외');await finish();check(marks()===1,'뉴스 본문 체크');
 check(!document.querySelector('.news-english')?.hasAttribute('data-study-complete'),'뉴스 테두리 없음');await finish();await until(()=>document.querySelector('#count')?.textContent==='1');check(marks()===0,'뉴스 완주 체크 초기화');
 w.fixture.setMode('verb');await until(()=>document.querySelectorAll('.verb-example').length===2);
 click('.verb-example',0);await tick();await finish();check(marks()===1,'동사 예문 체크');check(getComputedStyle(document.querySelector('.verb-example')!).borderColor==='rgb(37, 99, 235)','동사 파란 테두리');
 click('.verb-example',1);await tick();await finish();await until(()=>document.querySelector('#count')?.textContent==='1');check(marks()===0,'동사 완주 초기화');
 w.fixture.setMode('dialogue');await until(()=>document.querySelectorAll('.dialogue-line').length===3);await tick();
 click('[aria-label$="번째 대사 한 문장 반복"]');await until(()=>spoken.at(-1)?.text==='First.');await finish();check(marks()===1,'대화 체크');
 check(getComputedStyle(document.querySelector('.dialogue-line')!).borderColor==='rgb(37, 99, 235)','대화 파란 테두리');
 for(let i=1;i<3;i++){click('[aria-label$="번째 대사 한 문장 반복"]',i);await until(()=>spoken.at(-1)?.text===['First.','Second.','Last.'][i]);await finish();}
 await until(()=>document.querySelector('#count')?.textContent==='1');check(marks()===0,'대화 완주 초기화');
 w.fixture.setMode('expression');await until(()=>document.querySelectorAll('.expression-speech').length===29);
 // 미완료 회차에서 연속 재생해도 표시 갱신이 재생을 취소하지 않는다.
 const button=[...document.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.getAttribute('aria-label')==='Giving Advice 재생')!;button.click();await tick();
 for(let i=0;i<29;i++){check(spoken.at(-1).text.length>0,'연속 재생');await finish();}
 await until(()=>document.querySelector('#count')?.textContent==='2');
 // 이전 체크와 겹치는 구간은 중복 집계하지 않는다.
 check(marks()===0,'중복 구간이 포함된 전체 재생의 회차 초기화');
 check(!document.body.textContent?.includes('미학습')&&!document.body.textContent?.includes('남은'),'추가 문구 없음');
 for(let i=1;i<29;i++)w.fixture.learning.heard({kind:'expression',id:'expression-17',version:'fixture',sentenceCount:29},i,'single');
 await until(()=>marks()===28);
 w.fixture.setEmbedded(true);await until(()=>!!document.querySelector('.dashboard-expression-reader'));check(marks()===28,'대시보드 바로 학습 표시');
 check(document.documentElement.scrollWidth<=innerWidth,'가로 넘침 없음');
 document.getElementById('result')!.textContent='PASS: expression/title/reset/delayed-save/restore/account/news/verb/dialogue/continuous';

}
run().catch(error=>{document.getElementById('result')!.textContent='FAIL: '+error.stack;root.unmount();});
