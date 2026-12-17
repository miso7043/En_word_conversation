// 스크롤 회귀 검증: 로컬은 공개 API fixture, 운영 주소는 비로그인 읽기만 사용한다.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {listExpressions} from '../server/expressions.ts';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const prefix=JSON.parse(await readFile('.next/routes-manifest.json','utf8')).basePath;
const base=process.env.STUDY_URL??`http://127.0.0.1:43892${prefix}`;
let child,browser,output='';
try {
  if(!process.env.STUDY_URL){
    child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','43892'],{env:{...process.env,NODE_ENV:'production'},stdio:['ignore','pipe','pipe']});
    child.stdout.on('data',c=>output+=c);child.stderr.on('data',c=>output+=c);
    let ready=false;for(let i=0;i<80;i++){if(child.exitCode!==null)throw Error(output);try{if((await fetch(base+'/?tab=expressions')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}assert(ready,'검증 서버 기동 시간 초과');
  }
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
  const fixture=JSON.parse(await readFile('verb-patterns/initial.json','utf8')).items.map(item=>({...item,revision:'scroll-fixture'}));
  for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
    const reducedMotion=viewport.width===390?'reduce':'no-preference';
    const context=await browser.newContext({viewport,reducedMotion});
    if(!process.env.STUDY_URL)await context.route('**/api/**',async route=>{
      const path=new URL(route.request().url()).pathname;
      const body=path.endsWith('/verb-patterns')?fixture:path.endsWith('/expressions')?listExpressions():path.endsWith('/auth/session')?{enabled:false,user:null}:path.endsWith('/config')?{canImport:false}:[];
      await route.fulfill({json:body});
    });
    await context.addInitScript(()=>{
      localStorage.setItem('study-settings-v1',JSON.stringify({wake:false}));
      window.spoken=[];window.scrollCalls=[];const scroll=window.scrollTo.bind(window);window.scrollTo=(...args)=>{window.scrollCalls.push(args);return scroll(...args);};
      window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
      const synth={paused:false,getVoices:()=>[{voiceURI:'fixture',name:'English test A',lang:'en-US'},{voiceURI:'fixture-b',name:'English test B',lang:'en-GB'}],addEventListener(){},removeEventListener(){},cancel(){},pause(){synth.paused=true;},resume(){synth.paused=false;},speak:u=>{window.spoken.push(u);u.onstart?.();}};
      Object.defineProperty(window,'speechSynthesis',{value:synth});
    });
    const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    async function visible(){
      await page.waitForFunction(()=>{
        const current=document.querySelector('main [aria-current="true"]'),player=document.querySelector('main .verb-player');
        if(!current||!player)return false;
        const r=current.getBoundingClientRect(),bottom=Math.min(innerHeight,player.getBoundingClientRect().top)-8;
        return r.top>=7&&r.top<bottom&&r.bottom<=bottom+2;
      });
      // 부드러운 스크롤이 완료된 뒤 다음 조작을 검증한다.
      await page.evaluate(()=>new Promise(resolve=>{
        let last=scrollY,stable=0;
        const tick=()=>{const current=scrollY;stable=current===last?stable+1:0;last=current;if(stable>=3)resolve();else requestAnimationFrame(tick);};
        requestAnimationFrame(tick);
      }));
    }
    await page.goto(base+'/?tab=expressions');await page.waitForLoadState('networkidle');
    for(const kind of ['expressions','verb-patterns']){
      if(kind==='verb-patterns'){await page.getByRole('button',{name:'동사 패턴',exact:true}).click();await page.locator('.verb-example').first().waitFor();}
      const label=kind==='expressions'?'주제 전체 재생':'전체 재생';
      await page.getByRole('button',{name:label,exact:true}).click();await visible();
      for(let i=0;i<(kind==='expressions'?30:16);i++){
        await page.evaluate(()=>window.spoken.at(-1).onend());await visible();
      }
      if(kind==='expressions'){
        const heard=await page.evaluate(()=>window.spoken.map(u=>({text:u.text,voice:u.voice.voiceURI})));
        for(let di=0;di<5;di++){
          const lines=heard.slice(5+di*5,9+di*5);
          assert.equal(lines[0].voice,lines[2].voice);assert.equal(lines[1].voice,lines[3].voice);
          assert.notEqual(lines[0].voice,lines[1].voice,'대화 A/B 목소리가 같음');
        }
      }
      assert((await page.evaluate(()=>scrollY))>200,`${kind}: 문장 진행에 따른 자동 스크롤 없음`);
      const before=await page.evaluate(()=>({y:scrollY,calls:window.scrollCalls.length}));
      await page.evaluate(()=>window.spoken.at(-1).onboundary?.({charIndex:2}));
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      assert.equal(await page.evaluate(()=>window.scrollCalls.length),before.calls,'같은 문장 경계에서 반복 스크롤');
      const pauseLabel=kind==='expressions'?'주제 일시정지':'전체 일시정지';
      await page.getByRole('button',{name:pauseLabel,exact:true}).click();
      await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
      await page.evaluate(()=>window.spoken.at(-1).onboundary?.({charIndex:3}));
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      assert.equal(await page.evaluate(()=>scrollY),0,'일시정지 중 자동 스크롤 발생');
      // DOM 클릭으로 버튼 자체의 브라우저 자동 스크롤을 배제하고 재개 효과만 확인한다.
      const resumeLabel=kind==='expressions'?'주제 이어 듣기':'전체 이어 듣기';
      await page.getByRole('button',{name:resumeLabel,exact:true}).evaluate(button=>button.click());await visible();
      assert((await page.evaluate(()=>scrollY))>200,'이어 듣기에서 현재 문장으로 복귀하지 않음');
      assert(await page.evaluate(expected=>window.scrollCalls.some(args=>args[0]?.behavior===expected),reducedMotion==='reduce'?'instant':'smooth'));
      await page.getByRole('button',{name:'정지',exact:true}).click();
      const stopped=await page.evaluate(()=>scrollY);
      await page.evaluate(()=>window.spoken.at(-1).onend());
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      assert.equal(await page.evaluate(()=>scrollY),stopped,'정지 후 늦은 종료 이벤트에 스크롤 발생');
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.screenshot({path:`/tmp/reader-scroll-${kind}-${viewport.width}.png`});
    }
    assert.deepEqual(errors,[]);await context.close();
  }
  console.log('PASS: PC/모바일 대화 A/B 음성 구분·동일 화자 유지, 두 화면의 자동 진행·카드 이동·재생바 가림 방지, 문장 경계 중복 스크롤 제외, 일시정지/정지 유지·재개 위치 복귀, 모션 감소 설정·가로 넘침 없음');
}finally{
  await browser?.close();if(child&&child.exitCode===null){child.kill('SIGTERM');await Promise.race([once(child,'exit'),new Promise(r=>setTimeout(r,5000))]);if(child.exitCode===null){child.kill('SIGKILL');await once(child,'exit');}}
}
