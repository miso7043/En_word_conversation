import assert from 'node:assert/strict';
import { Player } from '../src/news/player.mjs';
let spoken, canceled = 0;
const synth = {getVoices: () => [{lang:'en-US'}], speak:u=>spoken=u, cancel:()=>canceled++, pause(){}, resume(){}};
const p = new Player(synth, text=>({text}), ()=>{});
p.load([{en:'First.'},{en:'Second.'}]);
assert.equal(p.mode,'all'); p.toggle(); assert.equal(spoken.text,'First.');
spoken.onend(); assert.equal(spoken.text,'Second.'); spoken.onend(); assert.equal(spoken.text,'First.');
p.setMode('one'); assert.equal(p.mode,'one'); spoken.onend(); assert.equal(spoken.text,'First.');
p.setMode('one'); assert.equal(p.mode,'none'); spoken.onend(); assert.equal(spoken.text,'Second.'); spoken.onend(); assert.equal(p.state,'stopped');
p.toggle(); p.toggle(); assert.equal(p.state,'paused'); p.toggle(); assert.equal(p.state,'playing');
p.setMode('all'); const stale = spoken; p.click(1); assert.equal(p.mode,'all'); assert.equal(spoken.text,'Second.'); stale.onend(); assert.equal(p.index,1);
p.stop(); assert.equal(p.index,0); assert.equal(p.state,'stopped'); spoken.onend(); assert.equal(p.state,'stopped');
p.setMode('all'); assert.equal(p.mode,'none'); p.setMode('all'); assert.equal(p.mode,'all');
synth.getVoices = () => []; p.toggle(); assert.equal(p.state,'stopped'); assert.ok(canceled > 0);
console.log('PASS: 전체 반복, 단일 반복, 반복 해제, 순차 재생, 일시정지, 문장 클릭, 정지, 오래된 이벤트, 음성 없음');

const voices = [{voiceURI:'a',lang:'en-US'}, {voiceURI:'b',lang:'en-GB'}];
synth.getVoices = () => voices;
const v = new Player(synth, text=>({text}), ()=>{});
v.load([{en:'First.'},{en:'Second.'},{en:'Third.'}]); v.toggle();
let voice = spoken.voice;
spoken.onend(); assert.equal(spoken.voice, voice); spoken.onend(); assert.equal(spoken.voice, voice);
spoken.onend(); assert.notEqual(spoken.voice, voice); voice = spoken.voice;
v.toggle(); v.toggle(); assert.equal(spoken.voice, voice);
v.stop(); v.toggle(); assert.notEqual(spoken.voice, voice); voice = spoken.voice;
v.click(1); assert.notEqual(spoken.voice, voice); voice = spoken.voice;
spoken.onend(); assert.equal(spoken.voice, voice);
v.setMode('one'); spoken.onend(); assert.notEqual(spoken.voice, voice); voice = spoken.voice;
spoken.onend(); assert.notEqual(spoken.voice, voice); voice = spoken.voice;
v.setMode('one'); spoken.onend(); assert.equal(v.state,'stopped');
synth.getVoices = () => [voices[0]]; v.toggle(); spoken.onend(); assert.equal(spoken.voice, voices[0]);
console.log('PASS: 순차 재생 목소리 유지, 전체 재시작·정지·클릭·단일 반복 시 변경, 일시정지 유지, 단일 음성 지원');

for (const mode of ['all', 'one', 'none']) {
  const reader = new Player(synth, text => ({text}), () => {});
  reader.load([{en:'First.'}, {en:'Second.'}]);
  if (mode === 'one') reader.setMode('one');
  if (mode === 'none') reader.setMode('all');
  reader.toggle(); const stale = spoken;
  reader.click(1); assert.equal(reader.mode, mode); assert.equal(spoken.text, 'Second.');
  stale.onend(); assert.equal(reader.index, 1);
  spoken.onend();
  if (mode === 'one') { assert.equal(reader.index, 1); assert.equal(spoken.text, 'Second.'); }
  if (mode === 'all') { assert.equal(reader.index, 0); assert.equal(spoken.text, 'First.'); }
  if (mode === 'none') assert.equal(reader.state, 'stopped');
}
console.log('PASS: 문장 클릭 시 전체 반복·한 문장 반복·반복 꺼짐 유지 및 종료 후 동작');

const { handleNewsArrow, handleNewsKeyboard } = await import('../src/news/keyboard.mjs');
synth.getVoices = () => voices;
const arrowPlayer = new Player(synth, text => ({text}), () => {});
arrowPlayer.load([{en:'Title'},{en:'First body.'},{en:'Last body.'}]);
arrowPlayer.setMode('one');
const key = (code, extra={}) => ({code,target:{closest:()=>null},preventDefault(){this.defaultPrevented=true;},...extra});
const right=key('ArrowRight'); assert.equal(handleNewsArrow(right,arrowPlayer),true); assert.equal(right.defaultPrevented,true);
assert.equal(arrowPlayer.index,1); assert.equal(spoken.text,'First body.');
const oldArrowSpeech=spoken;
handleNewsArrow(key('ArrowRight'),arrowPlayer); assert.equal(arrowPlayer.index,2); assert.equal(spoken.text,'Last body.');
oldArrowSpeech.onend(); assert.equal(arrowPlayer.index,2);
arrowPlayer.toggle(); assert.equal(arrowPlayer.state,'paused');
handleNewsArrow(key('ArrowRight'),arrowPlayer); assert.equal(arrowPlayer.index,1); assert.equal(arrowPlayer.state,'playing');
handleNewsArrow(key('ArrowLeft'),arrowPlayer); assert.equal(arrowPlayer.index,2);
for (const extra of [{repeat:true},{ctrlKey:true},{altKey:true},{metaKey:true},{shiftKey:true},{isComposing:true},{defaultPrevented:true},{target:{isContentEditable:true}},{target:{closest:()=>({tagName:'SELECT'})}},{target:{closest:()=>({tagName:'INPUT'})}}]) {
  handleNewsArrow(key('ArrowRight',extra),arrowPlayer); assert.equal(arrowPlayer.index,2);
}
arrowPlayer.setMode('all'); assert.equal(handleNewsArrow(key('ArrowRight'),arrowPlayer),true); assert.equal(arrowPlayer.index,1);
arrowPlayer.load([{en:'Title'},{en:'Only body.'}]); arrowPlayer.setMode('one'); handleNewsArrow(key('ArrowRight'),arrowPlayer); assert.equal(arrowPlayer.index,1);
handleNewsArrow(key('ArrowLeft'),arrowPlayer); assert.equal(arrowPlayer.index,1);
console.log('PASS: 뉴스 한 문장 반복 좌/우 이동·본문 순환·버튼 초점·일시정지 중 재생·늦은 이벤트·선택/입력/단축키 보호');

for (const mode of ['all','one','none']) {
  const titlePlayer=new Player(synth,text=>({text}),()=>{});
  titlePlayer.load([{en:'Article heading'},{en:'Article body.'}]);
  if (mode==='one') titlePlayer.setMode('one');
  if (mode==='none') titlePlayer.setMode('all');
  titlePlayer.click(1); const oldBody=spoken;
  titlePlayer.toggle(); assert.equal(titlePlayer.state,'paused');
  titlePlayer.click(0);
  assert.equal(titlePlayer.index,0); assert.equal(titlePlayer.state,'playing');
  assert.equal(titlePlayer.mode,mode); assert.equal(spoken.text,'Article heading');
  oldBody.onend(); assert.equal(titlePlayer.index,0);
  spoken.onend();
  assert.equal(titlePlayer.index,mode==='one'?0:1);
  assert.equal(spoken.text,mode==='one'?'Article heading':'Article body.');
}
console.log('PASS: 제목 클릭 재생·일시정지에서 제목 재시작·반복 모드 유지·이전 본문 종료 무시·제목 후 본문 진행');

const boundaryPlayer = new Player(synth, text => ({ text }), () => {});
boundaryPlayer.load([{ en:'European scientists released a map.' }, {en:'Next.'}]);
boundaryPlayer.toggle();
const previousUtterance = spoken;
spoken.onboundary({charIndex:20}); assert.equal(boundaryPlayer.charIndex,20);
const previousRun = boundaryPlayer.run;
boundaryPlayer.click(1); assert(boundaryPlayer.run > previousRun);
previousUtterance.onboundary({charIndex:99}); assert.equal(boundaryPlayer.charIndex,0);
boundaryPlayer.stop(); assert.equal(boundaryPlayer.charIndex,-1);
console.log('PASS: 음성 읽기 위치, 재생별 라벨 재시작, 이전 문장 이벤트 무시, 정지 초기화');

for (const mode of ['all','one','none']) {
 const keyboardPlayer=new Player(synth,text=>({text}),()=>{});
 keyboardPlayer.load([{en:'Title'},{en:'First.'},{en:'Second.'},{en:'Third.'}]);
 if(mode==='one')keyboardPlayer.setMode('one');
 if(mode==='none')keyboardPlayer.setMode('all');
 handleNewsKeyboard(key('ArrowDown'),keyboardPlayer);assert.equal(keyboardPlayer.index,0);assert.equal(keyboardPlayer.rate,.95);
 handleNewsKeyboard(key('ArrowRight'),keyboardPlayer);assert.equal(keyboardPlayer.index,1);
 handleNewsKeyboard(key('ArrowRight'),keyboardPlayer);assert.equal(keyboardPlayer.index,2);
 const sameUtterance=spoken;
 handleNewsKeyboard(key('Space'),keyboardPlayer);assert.equal(keyboardPlayer.state,'paused');assert.equal(spoken,sameUtterance);
 handleNewsKeyboard(key('Space',{repeat:true}),keyboardPlayer);assert.equal(keyboardPlayer.state,'paused');
 handleNewsKeyboard(key('Space'),keyboardPlayer);assert.equal(keyboardPlayer.state,'playing');assert.equal(spoken,sameUtterance);
 handleNewsKeyboard(key('ArrowUp'),keyboardPlayer);assert.equal(keyboardPlayer.index,2);assert.equal(keyboardPlayer.rate,1);
 handleNewsKeyboard(key('ArrowLeft'),keyboardPlayer);assert.equal(keyboardPlayer.index,1);
 assert.equal(keyboardPlayer.mode,mode);
 const stale=spoken;
 handleNewsKeyboard(key('Escape'),keyboardPlayer);assert.equal(keyboardPlayer.state,'stopped');assert.equal(keyboardPlayer.index,0);
 stale.onend();assert.equal(keyboardPlayer.state,'stopped');
 const editable={closest:selector=>selector.includes('input')?{}:null};
 assert.equal(handleNewsKeyboard(key('Space',{target:editable}),keyboardPlayer),false);
 assert.equal(handleNewsKeyboard(key('ArrowDown',{target:editable}),keyboardPlayer),false);
 handleNewsKeyboard(key('Space'),keyboardPlayer);assert.equal(keyboardPlayer.state,'playing');
 assert.equal(handleNewsKeyboard(key('Escape',{target:editable}),keyboardPlayer),false);assert.equal(keyboardPlayer.state,'playing');
 keyboardPlayer.stop();
}
console.log('PASS: 모든 반복 모드의 좌우 이전/다음·상하 속도 조절·본문 순환, Space 일시정지/재개·중복 키다운 무시, Esc 정지·늦은 음성 무시·입력 보호');

const filtered = new Player(synth,text=>({text}),()=>{});
synth.getVoices=()=>voices;
filtered.voiceAllowed=voice=>voice.voiceURI==='b';
filtered.load([{en:'Allowed voice only.'}]);filtered.toggle();assert.equal(spoken.voice,voices[1]);
spoken.onend();assert.equal(spoken.voice,voices[1]);
filtered.stop();filtered.voiceAllowed=()=>false;filtered.toggle();assert.equal(filtered.state,'stopped');
console.log('PASS: 뉴스 선택한 목소리만 재생·반복 적용·전부 해제 시 차단');

// 학습 이력에 쓰는 문장 완료 알림은 자연 종료 1회에만 발생한다.
const finished=[];
const completionPlayer=new Player(synth,text=>({text}),()=>{});
completionPlayer.onSentenceEnd=(index,method)=>finished.push({index,method});
completionPlayer.load([{en:'One.'},{en:'Two.'}]);completionPlayer.setMode('all');
completionPlayer.click(1);const done=spoken;done.onend();done.onend();
assert.deepEqual(finished,[{index:1,method:'single'}]);
completionPlayer.toggle();const canceledSpeech=spoken;completionPlayer.stop();canceledSpeech.onend();
assert.equal(finished.length,1);
completionPlayer.toggle();const failed=spoken;failed.onerror();failed.onend();assert.equal(finished.length,1);
completionPlayer.stop();completionPlayer.toggle();spoken.onend();assert.deepEqual(finished.at(-1),{index:0,method:'continuous'});completionPlayer.stop();
console.log('PASS: 이력용 문장 완료 인덱스·개별/일반 방법·자연 종료만 집계·중복 종료/정지/음성 오류 후 종료 무시');

const single = new Player(synth, text => ({text}), () => {});
single.load([{en:'Title'}, {en:'Body one.'}, {en:'Body two.'}]);
single.click(1); const beforeRepeat = spoken;
single.readOne(undefined, true); assert.equal(single.mode,'one'); assert.equal(single.index,1);
beforeRepeat.onend(); assert.equal(single.index,1);
spoken.onend(); assert.equal(spoken.text,'Body one.');
single.readOne(undefined,true); assert.equal(single.state,'paused');
single.readOne(undefined,true); assert.equal(single.state,'playing');
single.move(-1,1); assert.equal(single.index,2); assert.equal(single.mode,'one');
single.move(1,1); assert.equal(single.index,1); assert.equal(single.mode,'one');
single.toggle(true); assert.equal(single.mode,'none'); assert.equal(single.state,'playing');
spoken.onend(); assert.equal(single.index,2);
single.readOne(); const once=spoken; once.onend(); assert.equal(single.state,'stopped'); assert.equal(single.index,2);
once.onend(); assert.equal(single.state,'stopped');
single.readOne(undefined,true); single.stop(); assert.equal(single.mode,'none');
spoken.onend(); assert.equal(single.state,'stopped');
console.log('PASS: 뉴스 현재 문장 반복/일시정지/재개·본문 좌우 순환·Space 순차 전환·한 번 읽기 종료·Esc 반복 해제');
