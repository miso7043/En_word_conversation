import assert from 'node:assert/strict';
import {listExpressions} from '../server/expressions.ts';
import {expressionSpeech} from '../shared/expression.ts';
import {ExpressionPlayer} from '../src/expressions/player.mjs';
const items=listExpressions()[0].items,speech=expressionSpeech(items[0]);
assert.equal(speech.length,29);
for(let di=0;di<5;di++){
  assert.equal(speech[4+di*5].speaker,undefined);
  assert.deepEqual(speech.slice(5+di*5,9+di*5).map(s=>s.speaker),['A','B','A','B']);
  assert(speech.slice(5+di*5,9+di*5).every(s=>s.dialogueId===items[0].dialogues[di].id));
}
const a={voiceURI:'a',name:'English A',lang:'en-US'},b={voiceURI:'b',name:'English B',lang:'en-GB'},c={voiceURI:'c',name:'English C',lang:'en-CA'},fr={voiceURI:'fr',name:'French',lang:'fr-FR'};
let voices=[a,b,c,fr],spoken,utterances=[],ended=[];
const synth={paused:false,getVoices:()=>voices.map(v=>({...v})),speak:u=>{spoken=u;utterances.push(u);},cancel(){},pause(){this.paused=true;},resume(){this.paused=false;}};
const p=new ExpressionPlayer(synth,text=>({text}),()=>{},(key)=>ended.push(key));
p.load(speech);p.playAll();for(let i=0;i<29;i++)spoken.onend();
assert.equal(utterances.length,29);assert.deepEqual(ended,speech.map(s=>s.key));
assert(utterances.every(u=>u.voice.lang.startsWith('en')&&!/[가-힣]/.test(u.text)));
assert(utterances.slice(0,5).every(u=>u.voice.voiceURI===utterances[0].voice.voiceURI),'설명은 내레이터 목소리 유지');
for(let di=0;di<5;di++){
 const lines=utterances.slice(5+di*5,9+di*5);
 assert.equal(lines[0].voice.voiceURI,lines[2].voice.voiceURI);
 assert.equal(lines[1].voice.voiceURI,lines[3].voice.voiceURI);
 assert.notEqual(lines[0].voice.voiceURI,lines[1].voice.voiceURI);
}
const firstA=utterances[5].voice.voiceURI,firstB=utterances[6].voice.voiceURI;
p.playExample(speech[5]);assert.equal(spoken.voice.voiceURI,firstA);spoken.onend();
p.playExample(speech[6]);assert.equal(spoken.voice.voiceURI,firstB);
p.toggle();assert.equal(p.state,'paused');p.toggle();assert.equal(spoken.voice.voiceURI,firstB);
// 같은 대화의 개별 듣기에서 전체 이어 듣기로 바꿔도 A/B 목소리를 유지한다.
p.playAll();spoken.onend();assert.equal(spoken.voice.voiceURI,firstA);p.stop();
// 선택한 목소리만 사용하고 남은 목소리가 하나면 두 화자 모두 안전하게 재생한다.
p.engine.voiceAllowed=v=>v.voiceURI==='b';p.playCard(speech);for(let i=0;i<29;i++){assert.equal(spoken.voice.voiceURI,'b');spoken.onend();}
p.engine.voiceAllowed=()=>true;voices=[a,{...a},fr];p.load(speech);p.playCard(speech);for(let i=0;i<29;i++){assert.equal(spoken.voice.voiceURI,'a');spoken.onend();}
// 기기 음성 목록이 바뀌면 사라진 배정을 교체한다.
voices=[b,c];p.playExample(speech[5]);assert(['b','c'].includes(spoken.voice.voiceURI));const currentA=spoken.voice.voiceURI;
p.playExample(speech[6]);assert.notEqual(spoken.voice.voiceURI,currentA);p.stop();
// A/B 대사의 한 문장 반복만 기존 엔진의 목소리 교체를 사용한다.
for (const index of [5,6,7,8]) {
 p.playExample(speech[index]);
 const assigned=spoken.voice.voiceURI;
 p.readOne(true);
 for(let round=0;round<5;round++) {
  const previous=spoken.voice.voiceURI;
  spoken.onend();assert.notEqual(spoken.voice.voiceURI,previous,'반복 회차마다 다른 선택 음성');
 }
 const pausedVoice=spoken.voice.voiceURI;
 p.readOne(true);assert.equal(p.state,'paused');p.readOne(true);assert.equal(spoken.voice.voiceURI,pausedVoice);
 p.playAll();assert.equal(p.engine.mode,'none');
 p.playExample(speech[index]);assert.equal(spoken.voice.voiceURI,assigned,'일반 재생으로 돌아오면 A/B 배정 유지');
}
p.engine.voiceAllowed=v=>v.voiceURI==='b';p.readOne(true);
for(let round=0;round<3;round++){assert.equal(spoken.voice.voiceURI,'b');spoken.onend();}
p.engine.voiceAllowed=()=>true;p.stop();
voices=[];const count=utterances.length,before=ended.length;p.playAll();assert.equal(p.state,'stopped');assert.equal(utterances.length,count);assert.equal(ended.length,before);
console.log('PASS: 대화별 A/B 서로 다른 목소리·동일 화자 유지, 설명 내레이터, 개별/전체 전환·일시정지, 선택 필터·기기 목록 변경·중복 음성·단일/없음 처리, 영어 순서·29개 완료 구간 보존');
