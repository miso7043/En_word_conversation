import {createRoot} from 'react-dom/client';
import {App} from '../src/App';
import {lessonCategories, lessonCategoryLabels, type LessonCategory} from '../shared/lesson-category';
const noop=()=>{};
Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>[],cancel:noop,addEventListener:noop,removeEventListener:noop}});
const lesson=(id:string,title:string,category:LessonCategory='word')=>({id,title,category,date:null,position:0,description:['숙어: 제목으로 자동 분류하지 않음'],revision:'a'.repeat(64),isDefault:false,canEdit:true,conversations:[{description:[],lines:[{speaker:'A',text:'Fixture sentence.'}]}]});
let lessons=[lesson('word.json','holistic'),lesson('phrase.json','in exchange for','collocation'),lesson('word-phrase.json','give or take'),lesson('slash.json','vacate / vacant / vacancy')];
const imports:any[]=[],edits:any[]=[];
let fixtureAdmin=false;
(window as any).fetch=async(url:any,options:any={})=>{
 const path=String(url).split('/api/')[1],body=options.body?JSON.parse(options.body):undefined;
 let data:any=[];
 if(path==='auth/session')data={enabled:true,user:{sub:'fixture',admin:fixtureAdmin,csrf:'fixture'}};
 else if(path==='config')data={canImport:true,canManageNews:fixtureAdmin};
 else if(path==='lessons')data=lessons;
 else if(path==='study-records')data=[{kind:'dialogue',id:'phrase.json',studyCount:7,lastStudiedAt:null}];
 else if(path==='memory')data=[];
 else if(path==='my-lessons/quota')data={used:0,limit:30,remaining:30};
 else if(path==='my-lessons'&&options.method==='POST'){
  imports.push(body);const item=lesson(`upload-${imports.length}.json`,body.data.title,body.category);lessons=[...lessons,item];data={id:item.id,status:'added'};
 }else if(path?.startsWith('my-lessons/')&&options.method==='PUT'){
  edits.push(body);const id=decodeURIComponent(path.slice('my-lessons/'.length).replace(/\/category$/,''));lessons=lessons.map(item=>item.id===id?{...item,category:body.category}:item);data={revision:'a'.repeat(64),category:body.category};
 }
 return new Response(JSON.stringify(data));
};
const tick=()=>new Promise(r=>setTimeout(r,20));
function check(ok:unknown,label:string){if(!ok)throw Error(label);}
async function until(test:()=>boolean){for(let i=0;i<250;i++){if(test())return;await tick();}throw Error('timeout: '+test);}
function menu(label:string){
 const mobile=innerWidth<768;
 if(mobile)document.querySelector<HTMLButtonElement>('button[aria-label="메뉴 열기"]')!.click();
 const nav=document.querySelector(mobile?'dialog[open] nav':'aside nav')!;
 const button=nav.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
 if(button.closest('[hidden]'))nav.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
 button.click();
}
function choose(value:LessonCategory){const input=document.querySelector<HTMLSelectElement>('select[aria-label="자료 분류"]')!;input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));}
function upload(names:string[],folder=false){
 const input=document.querySelector<HTMLInputElement>(`input[aria-label="${folder?'폴더 등록':'파일 등록'}"]`)!;
 const transfer=new DataTransfer();for(const name of names)transfer.items.add(new File([JSON.stringify({title:name,category:'proverb'})],`${name}.json`,{type:'application/json'}));
 input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
}
const root=createRoot(document.getElementById('root')!);
async function run(){
 localStorage.clear();sessionStorage.clear();
 root.render(<App key="study" initial={{lessons}}/>);
 await until(()=>document.getElementById('lesson-title')?.textContent==='holistic');await tick();
 check(document.querySelectorAll('aside button[aria-label="Idiom"]').length===1,'idiom 메뉴');
 check(document.querySelectorAll('aside button[aria-label="Proverb"]').length===1,'proverb 메뉴');
 await until(()=>document.body.textContent?.includes('give or take')===true);
 check(document.documentElement.scrollWidth<=innerWidth,'학습 화면 가로 넘침 없음');
 const content=document.querySelector<HTMLElement>('.application-content')!.getBoundingClientRect();
 check(Math.abs(content.right-document.documentElement.clientWidth)<=1,'학습 영역 화면 오른쪽 끝까지 사용');
 check(Math.abs(content.width-(document.documentElement.clientWidth-(innerWidth>=768?224:0)))<=1,'전체 메뉴 제외 가용 폭 100%');
 if(innerWidth>=1024)check(document.querySelector('.desktop-lessons')!.getBoundingClientRect().width===320,'자료 목록 기존 320px 폭 복원');
 if(innerWidth>=768&&innerWidth<1024)check(document.querySelector('.desktop-lessons')!.getBoundingClientRect().width===0&&getComputedStyle(document.querySelector('.mobile-picker-trigger')!).display!=='none','좁은 태블릿 자료 선택 버튼');
 menu('Collocation');await until(()=>document.getElementById('lesson-title')?.textContent==='in exchange for');
 await until(()=>document.body.textContent?.includes('학습 7회')===true);
 for(const category of ['idiom','proverb','metaphor','simile'] as const){
  menu(lessonCategoryLabels[category]);await until(()=>!document.getElementById('lesson-title')&&document.body.textContent?.includes('자료를 찾을 수 없습니다.')===true);
  check(document.querySelector(`aside button[aria-label="${lessonCategoryLabels[category]}"]`)?.getAttribute('aria-current')==='page','빈 분류 선택 유지');
 }
 menu('Word');await until(()=>document.getElementById('lesson-title')?.textContent==='holistic');
 check(document.body.textContent?.includes('vacate / vacant / vacancy'),'기존 단어 유지');
 menu('Collocation');await until(()=>document.getElementById('lesson-title')?.textContent==='in exchange for');
 history.back();await until(()=>document.getElementById('lesson-title')?.textContent==='holistic');
 history.pushState({},'', '?lesson=phrase.json');window.dispatchEvent(new PopStateEvent('popstate'));
 await until(()=>document.getElementById('lesson-title')?.textContent==='in exchange for');
 check(new URL(location.href).searchParams.get('tab')==='collocations','기존 자료 링크 연결');
 // 등록 화면은 항상 word로 시작하고 선택값이 파일/폴더 전체 요청에 적용된다.
 root.render(<App key="admin" initial={{administration:true,lessons}}/>);
 await until(()=>!!document.querySelector('input[aria-label="파일 등록"]'));
 const select=()=>document.querySelector<HTMLSelectElement>('select[aria-label="자료 분류"]')!;
 check(select().value==='word','등록 기본 word');
 const tabs=()=>[...document.querySelectorAll<HTMLButtonElement>('nav[aria-label="자료 관리 메뉴"] button')];
 check(tabs().map(x=>x.textContent).join(',')==='Word,Collocation,Proverb,Metaphor,Idiom,Simile,영어뉴스','자료관리 계층형 분류');
 check(tabs().find(x=>x.textContent==='영어뉴스')!.disabled,'일반 사용자 뉴스 관리 차단');
 check(!document.querySelector('section[aria-label="word 자료 목록"]')?.textContent?.includes('in exchange for'),'분류별 목록 필터');
 check([...select().options].map(o=>o.value).join(',')===lessonCategories.join(','),'네 종류 선택');
 upload(['default import']);await until(()=>imports.length===1);await until(()=>!select().disabled);
 check(imports[0].category==='word','JSON 자체 분류보다 등록 선택 word 우선');
 choose('idiom');await tick();upload(['idiom import']);await until(()=>imports.length===2);await until(()=>!select().disabled);check(imports[1].category==='idiom','idiom 선택 전달');
 choose('proverb');await tick();upload(['folder one','folder two'],true);await until(()=>imports.length===4);await until(()=>!select().disabled);check(imports.slice(2).every(x=>x.category==='proverb'),'폴더 모든 파일 분류 고정');
 choose('collocation');await tick();upload(['collocation import']);await until(()=>imports.length===5);await until(()=>!select().disabled);check(imports[4].category==='collocation','collocation 선택 전달');
 // 목록에서 네 분류를 순환 이동할 수 있고 이동 직후 기존 탭에서는 사라진다.
 for(const [from,to] of [['word','idiom'],['idiom','metaphor'],['metaphor','simile'],['simile','proverb'],['proverb','collocation'],['collocation','word']] as [LessonCategory,LessonCategory][]){
  choose(from);await until(()=>document.querySelector(`section[aria-label="${from} 자료 목록"]`)?.textContent?.includes('holistic')===true);
  const index=edits.length,move=document.querySelector<HTMLSelectElement>('select[aria-label="holistic 분류 변경"]')!;
  move.value=to;move.dispatchEvent(new Event('change',{bubbles:true}));await until(()=>edits.length===index+1);
  await until(()=>!select().disabled);
  check(edits[index].expectedCategory===from&&edits[index].category===to,'목록 이동의 원본/대상 분류');
  check(!document.querySelector(`section[aria-label="${from} 자료 목록"]`)?.textContent?.includes('holistic'),'이전 탭에서 제거');
  choose(to);await until(()=>document.querySelector(`section[aria-label="${to} 자료 목록"]`)?.textContent?.includes('holistic')===true);
 }
 choose('collocation');await tick();
 const editingIndex=edits.length;
 document.querySelector<HTMLButtonElement>('button[aria-label="in exchange for JSON 수정"]')!.click();
 await until(()=>document.querySelector('textarea[aria-label="학습 자료 JSON"]')!==null);
 check(select().value==='collocation','수정 기존 종류 복원');choose('proverb');await tick();
 document.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();await until(()=>edits.length===editingIndex+1);
 check(edits[editingIndex].category==='proverb','분류만 바꿔도 저장');check(edits[editingIndex].expectedRevision==='a'.repeat(64),'기존 버전 확인 유지');
 await until(()=>document.body.textContent?.includes('저장했습니다.')===true);
 check(document.documentElement.scrollWidth<=window.innerWidth,'모바일 메뉴/선택 화면 가로 넘침 없음');
 fixtureAdmin=true;root.render(<App key="admin-news" initial={{administration:true,lessons}}/>);
 await until(()=>tabs().find(x=>x.textContent==='영어뉴스')?.disabled===false);
 tabs().find(x=>x.textContent==='영어뉴스')!.click();await until(()=>!!document.getElementById('news-management-title'));
 check(!document.querySelector('input[aria-label="파일 등록"]'),'뉴스 관리 화면 분리');
 check(document.documentElement.scrollWidth<=window.innerWidth,'뉴스 탭 모바일 너비');
 document.getElementById('result')!.textContent='PASS: 계층형 메뉴·빈 네 Expressions 분류·일반 제목 자동 분류 없음·기존 횟수/링크 유지·기본 word·파일/폴더 분류 전달·자료관리 계층형 분류·목록 분류 순환 이동·뉴스 권한·분류만 수정 저장';
}
run().catch(e=>{document.getElementById('result')!.textContent='FAIL: '+e.stack;});
