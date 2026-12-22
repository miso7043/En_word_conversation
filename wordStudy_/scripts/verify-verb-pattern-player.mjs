import assert from 'node:assert/strict';
import {VerbPatternPlayer} from '../src/verb-patterns/player.mjs';
let spoken,paused=0,resumed=0;
const synth={paused:false,getVoices:()=>[{voiceURI:'fixture',name:'English',lang:'en-US'}],speak:u=>{spoken=u;},cancel(){},pause(){this.paused=true;paused++;},resume(){this.paused=false;resumed++;}};
const examples=['A1','A2','B1','B2','C1','C2'].map(en=>({en,key:en})),ended=[];
const p=new VerbPatternPlayer(synth,text=>({text}),()=>{},(key,method)=>ended.push({key,method}));
p.load(examples);p.playCard(examples.slice(2,4));assert.equal(spoken.text,'B1');assert.equal(p.scope,'card');spoken.onend();assert.equal(spoken.text,'B2');spoken.onend();assert.equal(p.state,'stopped');assert.deepEqual(ended.map(e=>e.key),['B1','B2']);
// 완주한 카드 다음 위치부터 전체 이어 재생한다.
p.playAll();assert.equal(spoken.text,'C1');assert.equal(p.scope,'all');
const current=spoken;p.playAll();assert.equal(p.state,'paused');assert.equal(spoken,current);p.playAll();assert.equal(p.state,'playing');assert.equal(spoken,current);assert.equal(paused,1);assert.equal(resumed,1);
// 전체 진행 중 다른 카드/예문으로 이동해도 뒤의 목록은 유지한다.
p.playCard(examples.slice(2,4));assert.equal(spoken.text,'B1');spoken.onend();assert.equal(spoken.text,'B2');spoken.onend();assert.equal(spoken.text,'C1');assert.equal(p.scope,'all');
p.playExample(examples[1]);assert.equal(spoken.text,'A2');spoken.onend();assert.equal(spoken.text,'B1');
// 현재 카드 버튼은 현재 예문을 다시 만들지 않고 일시정지/재개한다.
const same=spoken;p.playCard(examples.slice(2,4));assert.equal(p.state,'paused');p.playCard(examples.slice(2,4));assert.equal(spoken,same);assert.equal(p.state,'playing');
p.stop();const stale=spoken;stale.onend();assert.equal(p.state,'stopped');p.playAll();assert.equal(spoken.text,'A1');
// 일시정지와 자연 종료 이벤트가 겹쳐도 자동으로 재개하지 않는다.
p.playAll();const ending=spoken;ending.onend();assert.equal(p.state,'paused');assert.equal(spoken,ending);p.playAll();assert.equal(spoken.text,'A2');assert.equal(p.state,'playing');
p.stop();p.playExample(examples[2]);spoken.onend();assert.equal(p.state,'stopped');p.playAll();assert.equal(spoken.text,'B2');
p.stop();p.playCard(examples.slice(2,4));const cardActive=spoken;p.playAll();assert.equal(spoken,cardActive);cardActive.onend();assert.equal(spoken.text,'B2');assert.equal(ended.at(-1).key,'B1');assert.equal(p.scope,'all');
p.setRepeat(true);p.playExample(examples[5]);spoken.onend();assert.equal(spoken.text,'A1');assert.equal(p.scope,'all');
p.stop();p.playCard(examples.slice(2,4));spoken.onend();spoken.onend();assert.equal(p.state,'stopped','전체 반복은 단어 단독 재생에 적용하지 않는다');
p.load(examples.slice(4));p.playAll();assert.equal(spoken.text,'C1');p.cancel();const canceled=spoken;canceled.onend();assert.equal(spoken,canceled);
assert(ended.some(e=>e.method==='single'));assert(ended.some(e=>e.method==='continuous'));
console.log('PASS: 카드별 모든 예문, 전체 재생 현재 위치 유지·일시정지/재개, 선택 카드/예문부터 전체 이어 듣기, 완료 후 다음 위치, 중복/늦은 종료 무시, 반복 범위, 필터 초기화, 일시정지/종료 경합·문장별 이력 콜백');

const {ExpressionPlayer}=await import('../src/expressions/player.mjs');
for(const PlayerClass of [VerbPatternPlayer,ExpressionPlayer]) {
 const reader=new PlayerClass(synth,text=>({text}),()=>{});
 reader.load(examples);reader.playAll();reader.move(1);assert.equal(reader.key,'A2');
 reader.readOne(true);assert.equal(reader.engine.mode,'one');assert.equal(reader.key,'A2');
 spoken.onend();assert.equal(reader.key,'A2');assert.equal(spoken.text,'A2');
 reader.readOne(true);assert.equal(reader.state,'paused');reader.readOne(true);assert.equal(reader.state,'playing');
 reader.move(-1);assert.equal(reader.key,'A1');assert.equal(reader.engine.mode,'one');
 reader.move(-1);assert.equal(reader.key,'C2');assert.equal(reader.engine.mode,'one');
 reader.move(1);assert.equal(reader.key,'A1');assert.equal(reader.engine.mode,'one');
 const repeating=spoken;reader.playAll();assert.equal(reader.scope,'all');assert.equal(reader.engine.mode,'none');
 repeating.onend();assert.equal(reader.key,'A2');
 reader.readOne();const once=spoken;once.onend();assert.equal(reader.state,'stopped');once.onend();assert.equal(reader.state,'stopped');
 reader.move(1);assert.equal(reader.key,'B1');assert.equal(reader.engine.mode,'once');
 reader.readOne();reader.move(-1);assert.equal(reader.engine.mode,'once');spoken.onend();assert.equal(reader.state,'stopped');
 reader.load(examples.slice(0,1));reader.readOne(true);reader.move(1);assert.equal(reader.state,'playing');assert.equal(reader.key,'A1');assert.equal(reader.engine.mode,'one');
 reader.readOne(true);const stopped=spoken;reader.stop();stopped.onend();assert.equal(reader.state,'stopped');assert.equal(reader.engine.mode,'none');
}
console.log('PASS: 동사패턴·영어표현 공통 엔진 현재 문장 반복/일시정지/재개·좌우 끝 순환·전체 전환·한 번 읽기 종료·정지');
