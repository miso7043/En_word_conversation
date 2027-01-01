import { emptyLearningState, hearSentence } from '../src/learning-coverage.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

function countStudy(completed) {
  const state=emptyLearningState();let sequence=0;
  return (index,method) => { if(hearSentence(state,{kind:'dialogue',id:'fixture',version:'fixture',sentenceCount:lesson.conversations.flatMap(c=>c.lines).length},index,method,()=>`event-${++sequence}`,()=>new Date().toISOString()))completed(); };
}

// Run the real hook with a deterministic speech engine and React hook harness.
const slots = [];
let cursor = 0;
let effects = [];
const timers = new Map();
let timerId = 0;
let now = 0;
const spoken = [];
const alerts = [];
const voice = { name: 'English', lang: 'en-US', voiceURI: 'english' };
const synth = {
  paused: false,
  getVoices: () => [voice],
  addEventListener() {}, removeEventListener() {},
  cancel() {
    for (const utterance of spoken) {
      // Browsers can deliver cancellation events after another utterance starts.
      effects.push(() => utterance.onerror?.({ error: 'interrupted' }));
    }
  },
  pause() { throw new Error('Native pause must not be used'); },
  resume() { this.paused = false; },
  speak(utterance) { spoken.push(utterance); utterance.onstart?.(); },
};
const context = vm.createContext({
  console: { info() {}, table() {}, warn() {} },
  window: { innerHeight: 900, scrollY: 0, scrollTo() {}, alert(message) { alerts.push(message); }, speechSynthesis: synth, addEventListener() {}, removeEventListener() {} },
  document: { getElementById: () => null },
  matchMedia: () => ({ matches: true }),
  SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
  performance: { now: () => now },
  setTimeout(fn, delay = 0) { timers.set(++timerId, { fn, at: now + delay }); return timerId; },
  clearTimeout(id) { timers.delete(id); },
  useRef(initial) { const index = cursor++; return slots[index] ??= { current: initial }; },
  useState(initial) {
    const index = cursor++;
    if (!(index in slots)) slots[index] = initial;
    return [slots[index], value => { slots[index] = value; }];
  },
  useMemo(fn) { cursor++; return fn(); },
  useEffect(fn, deps) {
    const index = cursor++;
    if (!slots[index] || deps.some((value, i) => value !== slots[index][i])) effects.push(fn);
    slots[index] = deps;
  },
});
for (const file of ['playback/repeat-policy.ts', 'playback/voices.ts', 'playback/useRoleTurn.ts', 'playback/useIntroduction.ts', 'usePlayback.ts']) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
    .replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
  vm.runInContext(stripTypeScriptTypes(source), context, { filename: file });
}
vm.runInContext('globalThis.hook = usePlayback;', context);
const lesson = { position: 0, conversations: [{ lines: [
  { speaker: 'A', text: 'First sentence.' }, { speaker: 'B', text: 'Second sentence.' },
] }] };
let player;
let options = {};
function render() {
  cursor = 0;
  player = context.hook(lesson, () => {}, options);
  const queued = effects;
  effects = [];
  queued.forEach(fn => fn());
}
function advance(ms) {
  const target = now + ms;
  while (true) {
    const due = [...timers.entries()].filter(([, value]) => value.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
    if (!due) break;
    timers.delete(due[0]); now = due[1].at; due[1].fn(); render();
  }
  now = target; render();
}
function flush() { advance(120); }
render(); render();
player.toggle(); render(); flush();
assert.equal(spoken.length, 1);
const stale = spoken[0];
player.toggle(); render();
assert.equal(player.mode, 'paused');
for (let i = 0; i < 30; i++) { player.playLine(0); render(); }
assert.equal(player.mode, 'paused');
assert.equal(timers.size, 0);
player.playLine(1); render();
player.playLine(0); render();
player.playLine(1); render();
assert.equal(timers.size, 1);
flush();
assert.equal(spoken.length, 2);
assert.equal(spoken.at(-1).text, 'Second sentence.');
stale.onend(); stale.onerror({ error: 'canceled' }); render();
assert.equal(player.mode, 'playing');
assert.equal(player.position, 1);
player.toggle(); render();
player.toggle(); render();
player.stop(); render(); flush();
assert.equal(player.mode, 'idle');
assert.equal(spoken.length, 2);
player.playLine(0); render(); flush();
spoken.at(-1).onend(); render(); flush();
assert.equal(spoken.at(-1).text, 'Second sentence.');
spoken.at(-1).onend(); render();
assert.equal(player.mode, 'idle');
assert.equal(player.status, '재생이 끝났습니다.');
console.log('PASS: rapid pause/A/B clicks, stale events, pending stop, sequential playback');

slots.length = 0;
let completed = 0;
options = { autoPlay: true, onComplete: () => { completed++; } };
const beforeAuto = spoken.length;
let scrollTop = 500;
context.document.getElementById = () => ({
  scrollIntoView() {}, getBoundingClientRect: () => ({ top: scrollTop }),
});
render(); render(); render();
advance(250); scrollTop = 200; advance(250); scrollTop = 0; advance(50);
advance(299); assert.equal(spoken.length, beforeAuto);
advance(121);
context.document.getElementById = () => null;
assert.equal(player.mode, 'playing');
assert.equal(spoken.at(-1).text, 'First sentence.');
// A checkbox change must update completion behavior even during an utterance.
options = { autoPlay: true, onComplete: () => { completed += 10; } };
render();
spoken.at(-1).onend(); render(); flush();
spoken.at(-1).onend(); render();
advance(299); assert.equal(completed, 0); advance(1);
assert.equal(completed, 10);
assert.equal(player.mode, 'idle');
flush();
assert.equal(player.mode, 'idle');
console.log('PASS: automatic start, latest completion callback, no automatic restart');

// 학습 모드도 실제 재생 hook을 통해 검증한다.
slots.length = 0; spoken.length = 0; timers.clear();
options = { settings: {rate:.7,repeat:2,role:''} };
render(); render(); player.toggle(); render(); flush();
assert.equal(spoken.at(-1).rate,.7);assert.equal(spoken.at(-1).pitch,undefined);
spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).text,'First sentence.');
spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).text,'Second sentence.');
player.stop();render();
slots.length=0;spoken.length=0;timers.clear();
options={settings:{rate:1,repeat:1,role:'A'}};
render();render();player.toggle();render();flush();assert.equal(player.mode,'playing');assert.equal(spoken.at(-1).volume,0);assert.equal(player.turnProgress.phase,'speech');
advance(2000);const silent=spoken.at(-1);silent.onend({elapsedTime:2});render();assert.equal(player.turnProgress.phase,'extra');assert.equal(player.turnProgress.speechMs,2000);
advance(1000);player.toggle();render();const remaining=player.turnProgress.remainingMs;assert.equal(player.mode,'paused');advance(5000);assert.equal(player.turnProgress.remainingMs,remaining);assert.equal(spoken.length,1);
player.toggle();render();advance(remaining-1);assert.equal(spoken.length,1);advance(1);assert.equal(player.position,1);flush();assert.equal(spoken.at(-1).text,'Second sentence.');assert.equal(spoken.at(-1).volume,1);assert.equal(player.turnProgress,null);
player.stop();render();
// 정지/다음 문장 후 늦게 도착한 음성 종료나 타이머가 다음 재생을 바꾸지 않는다.
player.playLine(0);render();flush();const canceled=spoken.at(-1);advance(1000);canceled.onend();render();advance(500);player.stop();render();advance(10000);assert.equal(player.mode,'idle');assert.equal(player.turnProgress,null);const afterStop=spoken.length;canceled.onend({elapsedTime:1});render();advance(5000);assert.equal(spoken.length,afterStop);
player.playLine(0);render();flush();spoken.at(-1).onend({elapsedTime:1});render();player.nextLine();render();flush();assert.equal(spoken.at(-1).text,'Second sentence.');const afterNext=spoken.length;advance(4000);assert.equal(spoken.length,afterNext);player.stop();render();
slots.length=0;spoken.length=0;timers.clear();
// 이전 저장 설정에 구간과 피치가 남아 있어도 다시 적용하지 않는다.
options={settings:{rate:.7,pitch:1.4,repeat:1,role:'',a:0,b:0}};
render();render();player.toggle();render();flush();
options={settings:{rate:1.3,repeat:1,role:''}};render();
spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).text,'Second sentence.');assert.equal(spoken.at(-1).rate,1.3);assert.equal(spoken.at(-1).pitch,undefined);
spoken.at(-1).onend();render();flush();assert.equal(player.mode,'idle');
console.log('PASS: 속도와 다음 문장 적용·문장 반복·음소거 역할+3초 자동 진행·추가 시간 일시정지·정지/다음 취소·이전 구간/피치 설정 무시·종료');

// 내 역할이 마지막 문장인 경우에도 추가 3초 이후 한 번만 완료된다.
slots.length=0;spoken.length=0;timers.clear();completed=0;
options={settings:{rate:1,repeat:1,role:'B'},onComplete:()=>completed++};
render();render();player.playLine(1);render();flush();const lastRole=spoken.at(-1);assert.equal(lastRole.volume,0);
player.toggle();render();assert.equal(player.mode,'paused');assert.equal(player.turnProgress,null);
player.toggle();render();flush();assert.equal(spoken.at(-1).volume,0);assert.equal(spoken.at(-1).text,'Second sentence.');lastRole.onend({elapsedTime:1});render();assert.equal(player.turnProgress.phase,'speech');
spoken.at(-1).onend({elapsedTime:1});render();advance(2999);assert.equal(completed,0);advance(1);assert.equal(completed,0);advance(300);assert.equal(completed,1);assert.equal(player.mode,'idle');advance(5000);assert.equal(completed,1);
player.playLine(1);render();flush();spoken.at(-1).onerror({error:'synthesis-failed'});render();assert.equal(player.mode,'idle');assert.equal(player.turnProgress,null);advance(5000);assert.equal(completed,1);
console.log('PASS: 내 역할 음소거 재시작·마지막 문장 자동 완료·음성 오류 취소');

// 순서·재생 방식과 관계없이 모든 문장을 끝까지 듣고 나면 학습 이력을 1회 생성하고 초기화한다.
slots.length=0;spoken.length=0;timers.clear();let studied=0;
options={onSentenceHeard:countStudy(()=>studied++),settings:{rate:1,repeat:1,role:''}};
render();render();player.playLine(1);render();flush();spoken.at(-1).onend();render();assert.equal(studied,0);
player.playLine(0);render();flush();player.nextLine();render();flush();spoken.at(-1).onend();render();assert.equal(studied,0);
player.playLine(0);render();flush();spoken.at(-1).onend();render();flush();player.toggle();render();player.toggle();render();flush();
const finalSpeech=spoken.at(-1);finalSpeech.onend();render();assert.equal(studied,1);finalSpeech.onend();render();assert.equal(studied,1);
player.playLine(0);render();flush();spoken.at(-1).onend();render();flush();player.stop();render();assert.equal(studied,2);
options={onSentenceHeard:countStudy(()=>studied++),settings:{rate:1,repeat:2,role:'B'}};render();
player.playLine(0);render();flush();spoken.at(-1).onend();render();flush();spoken.at(-1).onend();render();flush();
spoken.at(-1).onend({elapsedTime:1});render();advance(3000);flush();assert.equal(studied,3);
spoken.at(-1).onend({elapsedTime:1});render();advance(3000);assert.equal(studied,3);
console.log('PASS: 문장별 완료 누적·건너뛴 문장 제외·정지/일시정지 유지·중복 종료 제외·자동 문장 반복과 역할 연습 집계');

// 화면 전환 대기 중 정지하면 다음 학습으로 이동하지 않는다.
slots.length=0;spoken.length=0;timers.clear();completed=0;
options={onComplete:()=>completed++};
render();render();player.playLine(1);render();flush();
spoken.at(-1).onend();render();advance(299);player.stop();render();advance(1000);
assert.equal(completed,0);
// 스크롤 대기 중 정지하면 예약된 자동 재생도 취소한다.
slots.length=0;spoken.length=0;timers.clear();options={autoPlay:true};
render();render();render();advance(100);player.stop();render();advance(1000);
assert.equal(spoken.length,0);
console.log('PASS: 스크롤 완료 후 대기·화면 전환 전 300ms 대기·대기 중 정지 취소');

// 설명은 한국어로 먼저 읽고, 영어 대사 완주 기록·반복 횟수와 분리한다.
lesson.description = ['이것은 단어 설명입니다.', '두 번째 설명입니다.'];
const korean = { name:'Korean', lang:'ko-KR', voiceURI:'korean' };
synth.getVoices = () => [voice, korean];
function descriptionCase(nextOptions = {}) {
  slots.length=0; spoken.length=0; timers.clear();
  options=nextOptions; render(); render();
}
let descriptionStudied=0;
descriptionCase({settings:{rate:.8,repeat:1,role:'A'},onSentenceHeard:countStudy(()=>descriptionStudied++)});
player.toggle();render();flush();
const intro=spoken.at(-1);
assert.equal(intro.text,lesson.description.join('\n\n'));
assert.equal(intro.lang,'ko-KR');assert.equal(intro.voice,korean);assert.equal(intro.volume,1);assert.equal(intro.rate,.8);
assert.equal(player.status,'한국어 설명을 읽는 중');assert.equal(player.position,0);assert.equal(player.turnProgress,null);
player.toggle();render();assert.equal(player.mode,'paused');
intro.onend();render();flush();assert.equal(spoken.length,1);
player.toggle();render();flush();assert.equal(spoken.at(-1).text,intro.text);
spoken.at(-1).onend();render();flush();
assert.equal(spoken.at(-1).text,'First sentence.');assert.equal(spoken.at(-1).volume,0);assert.equal(descriptionStudied,0);
spoken.at(-1).onend({elapsedTime:1});render();advance(3000);flush();
assert.equal(spoken.at(-1).text,'Second sentence.');spoken.at(-1).onend();render();assert.equal(descriptionStudied,1);
// 설명 도중 다음 문장은 첫 영어 문장으로 이동하고, 영어 완주 집계는 유지한다.
descriptionCase({onSentenceHeard:countStudy(()=>descriptionStudied++)});player.toggle();render();flush();const skippedIntro=spoken.at(-1);
player.nextLine();render();flush();assert.equal(spoken.at(-1).text,'First sentence.');assert.equal(player.introPhase,null);
skippedIntro.onend();render();assert.equal(spoken.length,2);
spoken.at(-1).onend();render();flush();spoken.at(-1).onend();render();assert.equal(descriptionStudied,2);
// 정지는 설명의 늦은 이벤트를 취소하고, 화자 버튼은 지정한 영어 대사로 바로 이동한다.
descriptionCase();player.toggle();render();flush();const stoppedIntro=spoken.at(-1);player.stop();render();
stoppedIntro.onend();stoppedIntro.onerror({error:'interrupted'});render();flush();assert.equal(spoken.length,1);assert.equal(player.mode,'idle');
player.toggle();render();flush();player.playLine(0);render();flush();assert.equal(spoken.at(-1).text,'First sentence.');
// 설정 해제·빈 설명은 바로 영어로 시작한다.
descriptionCase({settings:{readDescription:false}});player.toggle();render();flush();assert.equal(spoken[0].text,'First sentence.');
lesson.description=[];descriptionCase();player.toggle();render();flush();assert.equal(spoken[0].text,'First sentence.');
// 한국어 음성 목록이 없으면 ko-KR 언어를 요청하고, 엔진 오류 시 영어로 이어간다.
lesson.description=['한국어 설명'];synth.getVoices=()=>[voice];descriptionCase();player.toggle();render();flush();
assert.equal(spoken[0].lang,'ko-KR');assert.equal(spoken[0].voice,undefined);
spoken[0].onerror({error:'language-unavailable'});render();flush();assert.equal(spoken.at(-1).text,'First sentence.');
// 연속·자동 재생도 자료마다 설명을 먼저 읽는다.
synth.getVoices=()=>[voice,korean];descriptionCase({autoPlay:true});render();advance(500);
assert.equal(spoken[0].lang,'ko-KR');assert.equal(spoken[0].text,'한국어 설명');
console.log('PASS: 한국어 설명 기본 재생·음성/속도·역할 제외·일시정지/재시작·정지/늦은 이벤트·설명 건너뛰기·완주 집계·설정 해제·빈 설명·한국어 오류 대체·자동 재생');

// 저장 진도가 중간에 있어도 자동 연속 재생의 설명 건너뛰기는 첫 대사로 이동한다.
lesson.position=1;descriptionCase({autoPlay:true});render();advance(500);
assert.equal(spoken[0].lang,'ko-KR');player.nextLine();render();flush();
assert.equal(spoken.at(-1).text,'First sentence.');lesson.position=0;

// 클릭 시 음성이 없으면 알림만 표시하고 재생·예약·완주를 시작하지 않는다.
lesson.description=[];synth.getVoices=()=>[];descriptionCase();
player.toggle();render();flush();
assert.equal(alerts.at(-1),'재생할 목소리가 없습니다.');assert.equal(player.mode,'idle');
assert.equal(spoken.length,0);assert.equal(timers.size,0);
// voiceschanged 없이 늦게 준비된 음성도 클릭 시 다시 읽어 사용할 수 있다.
synth.getVoices=()=>[voice];player.toggle();render();flush();assert.equal(spoken.at(-1).text,'First sentence.');
player.toggle();render();synth.getVoices=()=>[];const beforeResume=spoken.length;
player.toggle();render();flush();assert.equal(player.mode,'paused');assert.equal(spoken.length,beforeResume);
assert.equal(alerts.at(-1),'재생할 목소리가 없습니다.');
console.log('PASS: 음성 0개 알림·재생/이어 듣기 차단·늦게 준비된 음성 클릭 재확인');

// 제목은 영어, 상단 설명은 한국어로 읽은 뒤 영어 대화로 이어진다.
lesson.title='imply';lesson.description=['동사: 암시하다, 은연중에 내비치다.'];
synth.getVoices=()=>[voice,korean];let introStudied=0;
descriptionCase({settings:{rate:.8,repeat:1,role:'A'},onSentenceHeard:countStudy(()=>introStudied++)});
player.toggle();render();flush();const titleSpeech=spoken.at(-1);
assert.equal(player.introPhase,'title');
assert.equal(titleSpeech.text,'imply');assert.equal(titleSpeech.lang,'en-US');assert.equal(titleSpeech.voice,voice);
assert.equal(titleSpeech.volume,1);assert.equal(titleSpeech.rate,.8);assert.equal(player.status,'영어 단어를 읽는 중');
player.toggle();render();titleSpeech.onend();render();flush();assert.equal(spoken.length,1);
player.toggle();render();flush();assert.equal(spoken.at(-1).text,'imply');
spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).lang,'ko-KR');assert.equal(spoken.at(-1).text,lesson.description[0]);assert.equal(player.introPhase,'description');
const koreanSpeech=spoken.at(-1);player.toggle();render();player.toggle();render();flush();
assert.equal(spoken.at(-1).lang,'ko-KR');assert.equal(spoken.at(-1).text,koreanSpeech.text);
koreanSpeech.onend();render();assert.equal(spoken.length,4);
spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).text,'First sentence.');assert.equal(spoken.at(-1).volume,0);
spoken.at(-1).onend({elapsedTime:1});render();advance(3000);flush();spoken.at(-1).onend();render();assert.equal(introStudied,1);
descriptionCase();player.toggle();render();flush();const stoppedTitle=spoken.at(-1);player.stop();render();assert.equal(player.introPhase,null);
stoppedTitle.onend();stoppedTitle.onerror({error:'interrupted'});render();flush();assert.equal(spoken.length,1);assert.equal(player.mode,'idle');
descriptionCase();player.toggle();render();flush();player.nextLine();render();flush();assert.equal(spoken.at(-1).text,'First sentence.');assert.equal(player.introPhase,null);
descriptionCase();player.toggle();render();flush();spoken.at(-1).onend();render();flush();player.nextLine();render();flush();assert.equal(spoken.at(-1).text,'First sentence.');assert.equal(player.introPhase,null);
lesson.description=[];descriptionCase();player.toggle();render();flush();assert.equal(spoken[0].text,'imply');spoken[0].onend();render();flush();assert.equal(spoken.at(-1).text,'First sentence.');
lesson.description=['동사: 암시하다'];descriptionCase({settings:{readDescription:false}});player.toggle();render();flush();assert.equal(spoken[0].text,'First sentence.');
descriptionCase({autoPlay:true});render();advance(500);assert.equal(spoken[0].text,'imply');assert.equal(spoken[0].lang,'en-US');
spoken[0].onerror({error:'synthesis-failed'});render();flush();assert.equal(spoken.at(-1).lang,'ko-KR');
spoken.at(-1).onerror({error:'language-unavailable'});render();flush();assert.equal(spoken.at(-1).text,'First sentence.');
console.log('PASS: imply 영어 제목→한국어 설명→영어 대화·단계별 일시정지·정지/건너뛰기·빈 설명·설정 해제·자동 재생·완주 집계·음성 오류 연결');

// 화자 아래 아이콘은 한 대사만 반복하고 해제하면 현재 대사 종료 후 정상 진행한다.
lesson.title='';lesson.description=[];synth.getVoices=()=>[voice];
let lineLoopStudied=0,lineLoopCompleted=0;
descriptionCase({settings:{repeat:1,role:'A'},onSentenceHeard:countStudy(()=>lineLoopStudied++),onComplete:()=>lineLoopCompleted++});
player.toggleLineRepeat(0);render();flush();
assert.equal(player.loopLine,0);assert.equal(spoken.at(-1).text,'First sentence.');
assert.equal(spoken.at(-1).volume,1,'한 문장 반복은 내 역할 설정과 관계없이 들을 수 있다');
spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).text,'First sentence.');
assert.equal(lineLoopStudied,0);assert.equal(lineLoopCompleted,0);
player.toggle();render();assert.equal(player.mode,'paused');assert.equal(player.loopLine,0);
player.toggle();render();flush();assert.equal(spoken.at(-1).text,'First sentence.');
player.toggleLineRepeat(0);render();assert.equal(player.loopLine,null);
spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).text,'Second sentence.');
spoken.at(-1).onend();render();advance(300);assert.equal(lineLoopStudied,1);assert.equal(lineLoopCompleted,1);
// 다른 반복 아이콘으로 전환하고 이전 종료 이벤트와 예약 재생은 무시한다.
descriptionCase();player.toggleLineRepeat(0);render();flush();const oldLoop=spoken.at(-1);
player.toggleLineRepeat(1);render();oldLoop.onend();render();flush();
assert.equal(player.loopLine,1);assert.equal(spoken.at(-1).text,'Second sentence.');
spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).text,'Second sentence.');
player.stop();render();assert.equal(player.loopLine,null);assert.equal(player.mode,'idle');
const afterLoopStop=spoken.length;spoken.at(-1).onend();render();flush();assert.equal(spoken.length,afterLoopStop);
// 일반 화자 버튼은 반복을 해제하고, 다음 버튼은 반복을 유지한다.
descriptionCase();player.toggleLineRepeat(0);render();flush();player.playLine(1);render();flush();assert.equal(player.loopLine,null);assert.equal(spoken.at(-1).text,'Second sentence.');
descriptionCase();player.toggleLineRepeat(0);render();flush();player.nextLine();render();flush();assert.equal(player.loopLine,1);assert.equal(spoken.at(-1).text,'Second sentence.');
// 음성 없음은 진입을 막고, 복구 불가 음성 오류는 반복 위치를 유지해 일시정지한다.
synth.getVoices=()=>[];descriptionCase();player.toggleLineRepeat(0);render();flush();assert.equal(player.loopLine,null);assert.equal(player.mode,'idle');
synth.getVoices=()=>[voice];descriptionCase();player.toggleLineRepeat(1);render();flush();spoken.at(-1).onerror({error:'language-unavailable'});render();assert.equal(player.loopLine,1);assert.equal(player.mode,'paused');assert.match(player.status,/한 문장 반복 위치/);
console.log('PASS: 대사 한 문장 반복·해제 후 진행·내 역할 음성·일시정지·전환/정지·완료 누적·늦은 이벤트·음성 없음/오류');

// 한 문장 반복의 자연 종료마다 직전 음성과 다른 사용 가능한 성인 영어 음성을 고른다.
const british = { name:'British adult', lang:'en-GB', voiceURI:'british' };
const duplicate = { ...voice };
const child = { name:'Child', lang:'en-US', voiceURI:'child' };
synth.getVoices=()=>[voice,duplicate,british,korean,child];
descriptionCase({settings:{rate:.8,repeat:3,role:'A'}});
player.toggleLineRepeat(0);render();flush();
for(let i=0;i<8;i++) {
 const last=spoken.at(-1);
 last.onend();render();flush();
 const next=spoken.at(-1);
 assert.notEqual(next.voice.voiceURI,last.voice.voiceURI);
 assert.ok([voice,british].includes(next.voice));
 assert.equal(next.text,'First sentence.');assert.equal(next.rate,.8);assert.equal(next.volume,1);
 assert.equal(player.cast[0].get('A'),next.voice,'표시되는 화자 음성도 갱신한다');
}
player.toggle();render();const pausedVoice=spoken.at(-1).voice;
player.toggle();render();flush();assert.equal(spoken.at(-1).voice,pausedVoice,'일시정지 재개는 현재 음성을 유지한다');
synth.getVoices=()=>[voice,duplicate];
spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).voice,voice);
spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).voice,voice,'중복 제거 후 음성이 하나여도 계속 재생한다');
synth.getVoices=()=>[];spoken.at(-1).onend();render();flush();assert.equal(player.mode,'idle');assert.equal(player.loopLine,null);
synth.getVoices=()=>[voice,british];descriptionCase({settings:{repeat:2}});player.toggle();render();flush();
const regularVoice=spoken.at(-1).voice;spoken.at(-1).onend();render();flush();
assert.equal(spoken.at(-1).voice,regularVoice,'일반 문장 반복 설정은 기존 화자 음성을 유지한다');
console.log('PASS: 한 문장 반복 음성 교체·중복/어린이/한국어 제외·화자 표시·일시정지·단일 음성·음성 소멸·일반 반복 유지');

// 방향키 이동은 현재 음성을 취소하고 반복 대상을 옮긴다. 첫/끝 문장은 순환한다.
synth.getVoices=()=>[voice];descriptionCase();
player.moveRepeatedLine(1);render();flush();assert.equal(spoken.length,0,'일반 모드에서는 이동하지 않는다');
player.toggleLineRepeat(0);render();flush();const beforeArrow=spoken.at(-1);
player.moveRepeatedLine(1);render();flush();
assert.equal(player.loopLine,1);assert.equal(player.position,1);assert.equal(spoken.at(-1).text,'Second sentence.');
const arrowCount=spoken.length;beforeArrow.onend();beforeArrow.onerror({error:'interrupted'});render();flush();
assert.equal(spoken.length,arrowCount,'취소된 이전 음성 이벤트 무시');
spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).text,'Second sentence.');
player.moveRepeatedLine(1);render();flush();assert.equal(player.loopLine,0,'마지막에서 처음으로');
player.moveRepeatedLine(-1);render();flush();assert.equal(player.loopLine,1,'처음에서 마지막으로');
player.toggle();render();player.moveRepeatedLine(-1);render();flush();
assert.equal(player.mode,'playing');assert.equal(player.loopLine,0,'일시정지 중 이동해도 반복 재생');
player.moveRepeatedLine(1);render();player.moveRepeatedLine(-1);render();flush();
assert.equal(spoken.at(-1).text,'First sentence.');assert.equal(timers.size,0,'빠른 이동은 마지막 대상만 재생');
console.log('PASS: 반복 대상 좌우 이동·순환·일시정지 중 이동·빠른 전환·이전 음성 이벤트 무시');

// 연결 대화 반복은 다른 구간·전체 완주로 넘어가지 않고 모든 화자를 한 번씩 읽는다.
lesson.conversations.push({lines:[{speaker:'C',text:'Other conversation.'},{speaker:'D',text:'Other ending.'}]});
let conversationCompleted=0, conversationStudied=0;
const conversationOptions={settings:{repeat:3,role:'A'},onComplete:()=>conversationCompleted++,onSentenceHeard:countStudy(()=>conversationStudied++)};
descriptionCase(conversationOptions);
player.toggle();render();flush();const fullBefore=spoken.at(-1);
player.toggleConversationRepeat(0);render();flush();
assert.equal(player.loopConversation,0);assert.equal(player.loopLine,null);
assert.equal(spoken.at(-1).text,'First sentence.');assert.equal(spoken.at(-1).volume,1);
const conversationCount=spoken.length;fullBefore.onend();render();flush();assert.equal(spoken.length,conversationCount);
for(let cycle=0;cycle<3;cycle++) {
 spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).text,'Second sentence.');
 spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).text,'First sentence.');
}
assert.equal(conversationCompleted,0);assert.equal(conversationStudied,0);
player.toggle();render();assert.equal(player.mode,'paused');assert.equal(player.loopConversation,0);
player.toggle();render();flush();assert.equal(player.mode,'playing');
const previousConversation=spoken.at(-1);
player.toggleConversationRepeat(1);render();flush();assert.equal(player.loopConversation,1);assert.equal(spoken.at(-1).text,'Other conversation.');
const otherCount=spoken.length;previousConversation.onend();render();flush();assert.equal(spoken.length,otherCount);
spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).text,'Other ending.');
spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).text,'Other conversation.');
player.toggleLineRepeat(0);render();flush();assert.equal(player.loopConversation,null);assert.equal(player.loopLine,0);
player.toggleConversationRepeat(1);render();flush();assert.equal(player.loopLine,null);assert.equal(player.loopConversation,1);
player.toggleConversationRepeat(1);render();assert.equal(player.mode,'idle');assert.equal(player.loopConversation,null);
const stoppedConversationCount=spoken.length;spoken.at(-1).onend();render();advance(500);assert.equal(spoken.length,stoppedConversationCount);assert.equal(conversationCompleted,0);
player.toggleConversationRepeat(0);render();flush();player.nextLine();render();flush();assert.equal(player.loopConversation,1);
player.toggleConversationRepeat(1);render();flush();player.playLine(0);render();flush();assert.equal(player.loopConversation,null);
player.toggleConversationRepeat(1);render();flush();player.stop();render();assert.equal(player.loopConversation,null);
player.toggleConversationRepeat(1);render();flush();spoken.at(-1).onerror({error:'synthesis-failed'});render();assert.equal(player.loopConversation,null);assert.equal(player.mode,'idle');
synth.getVoices=()=>[];player.toggleConversationRepeat(0);render();assert.equal(player.loopConversation,null);
synth.getVoices=()=>[voice];player.toggleConversationRepeat(1);render();flush();synth.getVoices=()=>[];spoken.at(-1).onend();render();assert.equal(player.loopConversation,null);assert.equal(player.mode,'idle');
console.log('PASS: 대화 구간 반복·구간 경계·역할/문장 횟수 제외·전체/문장 반복 전환·일시정지·해제/정지·미청취 구간 제외·이전 이벤트·음성 오류/소멸');

// 대화 한 바퀴 안에서는 화자 음성을 유지하고, 처음으로 돌아갈 때 모든 화자의 음성을 바꾼다.
synth.getVoices=()=>[voice,british,duplicate,korean,child];descriptionCase();
player.toggleConversationRepeat(0);render();flush();
for(let cycle=0;cycle<8;cycle++) {
 const before=new Map(player.cast[0]);
 const first=spoken.at(-1);assert.equal(first.voice,before.get('A'));
 player.toggle();render();player.toggle();render();flush();assert.equal(spoken.at(-1).voice,first.voice);
 spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).voice,before.get('B'));
 spoken.at(-1).onend();render();flush();
 for(const speaker of ['A','B']) {
  assert.notEqual(player.cast[0].get(speaker).voiceURI,before.get(speaker).voiceURI);
  assert.ok([voice,british].includes(player.cast[0].get(speaker)));
 }
 assert.notEqual(player.cast[0].get('A'),player.cast[0].get('B'));
 assert.equal(spoken.at(-1).voice,player.cast[0].get('A'));
 assert.equal(spoken.at(-1).text,'First sentence.');
}
synth.getVoices=()=>[voice,duplicate];
spoken.at(-1).onend();render();flush();spoken.at(-1).onend();render();flush();
assert.equal(player.cast[0].get('A'),voice);assert.equal(player.cast[0].get('B'),voice);
spoken.at(-1).onend();render();flush();spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).voice,voice);
console.log('PASS: 대화 재시작마다 모든 화자 음성 변경·한 바퀴/일시정지 재개 시 유지·화자 표시 갱신·음성 하나/중복/소멸 대응');

synth.getVoices=()=>[voice];descriptionCase();
player.moveRepeatedConversation(1);render();flush();assert.equal(spoken.length,0);
player.toggleConversationRepeat(0);render();flush();const beforeConversationArrow=spoken.at(-1);
player.moveRepeatedConversation(-1);render();flush();assert.equal(spoken.at(-1),beforeConversationArrow);assert.equal(player.loopConversation,0);
player.moveRepeatedConversation(1);render();flush();assert.equal(player.loopConversation,1);assert.equal(spoken.at(-1).text,'Other conversation.');
const lastConversation=spoken.at(-1);player.moveRepeatedConversation(1);render();flush();assert.equal(spoken.at(-1),lastConversation);
beforeConversationArrow.onend();render();flush();assert.equal(spoken.at(-1),lastConversation);
player.toggle();render();assert.equal(player.mode,'paused');
player.moveRepeatedConversation(1);render();flush();assert.equal(player.mode,'paused');assert.equal(spoken.at(-1),lastConversation);
player.moveRepeatedConversation(-1);render();flush();assert.equal(player.loopConversation,0);assert.equal(player.mode,'playing');assert.equal(spoken.at(-1).text,'First sentence.');
player.moveRepeatedConversation(1);render();player.moveRepeatedConversation(-1);render();flush();assert.equal(player.loopConversation,0);assert.equal(spoken.at(-1).text,'First sentence.');
assert.equal(player.loopLine,null);
console.log('PASS: 대화 반복 좌/우 이동·즉시 재생·처음/끝 무시·일시정지 중 이동·빠른 전환·이전 이벤트 무시');

// 재생바 다음 버튼은 활성 반복 모드의 방향키 이동과 같은 동작을 한다.
synth.getVoices=()=>[voice];descriptionCase();
player.toggleLineRepeat(0);render();flush();const nextButtonOld=spoken.at(-1);
player.nextLine();render();flush();assert.equal(player.loopLine,1);assert.equal(spoken.at(-1).text,'Second sentence.');
nextButtonOld.onend();render();flush();assert.equal(player.loopLine,1);
spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).text,'Second sentence.');
player.toggle();render();player.nextLine();render();flush();assert.equal(player.loopLine,2);assert.equal(player.mode,'playing');
player.toggleLineRepeat(3);render();flush();player.nextLine();render();flush();assert.equal(player.loopLine,0,'문장 반복은 기존 방향키처럼 마지막에서 처음으로 순환');
player.toggleConversationRepeat(0);render();flush();player.toggle();render();player.nextLine();render();flush();
assert.equal(player.loopConversation,1);assert.equal(player.loopLine,null);assert.equal(player.mode,'playing');assert.equal(spoken.at(-1).text,'Other conversation.');
const finalConversationCount=spoken.length;player.nextLine();render();flush();assert.equal(player.loopConversation,1);assert.equal(spoken.length,finalConversationCount,'마지막 대화에서는 무시');
spoken.at(-1).onend();render();flush();spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).text,'Other conversation.');
console.log('PASS: 다음 버튼 문장/대화 반복 유지·즉시 재생·문장 순환·마지막 대화 무시·이전 이벤트 무시');

// 선택한 목소리만 배역/반복에 사용하고 변경 시 늦은 이벤트를 무효화한다.
const selectedVoice = {name:'Selected',lang:'en-GB',voiceURI:'selected'};
synth.getVoices=()=>[voice,selectedVoice];
descriptionCase({settings:{readDescription:false,excludedVoiceKeys:['en-us:english']}});
player.playLine(0);render();flush();assert.equal(spoken.at(-1).voice,selectedVoice);
player.toggleLineRepeat(0);render();flush();spoken.at(-1).onend();render();flush();assert.equal(spoken.at(-1).voice,selectedVoice);
const beforeExclusion=spoken.at(-1);
options={settings:{readDescription:false,excludedVoiceKeys:['en-us:english','en-gb:selected']}};render();render();
assert.equal(player.mode,'idle');assert.equal(player.canPlay,false);
const countAfterExclusion=spoken.length;beforeExclusion.onend();render();flush();assert.equal(spoken.length,countAfterExclusion);
assert.equal(player.checkVoices(),false);
options={settings:{readDescription:false,excludedVoiceKeys:[]}};render();render();
assert.equal(player.canPlay,true);player.playLine(0);render();flush();assert.ok([voice,selectedVoice].includes(spoken.at(-1).voice));
console.log('PASS: 목소리 선택 필터·반복 적용·전부 해제 시 차단·선택 변경 시 정지·늦은 이벤트 무시·전체 재선택');
player.playLine(1);render();flush();assert.equal(player.position,1);
options={settings:{readDescription:false,excludedVoiceKeys:['en-us:english']}};render();render();
assert.equal(player.mode,'idle');assert.equal(player.position,1,'목소리 변경은 기존 학습 위치를 보존');
console.log('PASS: 목소리 선택 변경 시 학습 위치 보존');
// 설정 복원과 자동 재생이 같은 렌더에 도착해도 선택한 음성으로 시작한다.
slots.length=0;spoken.length=0;timers.clear();effects=[];
options={autoPlay:true,settings:{readDescription:false,excludedVoiceKeys:[]}};render();
options={autoPlay:true,settings:{readDescription:false,excludedVoiceKeys:['en-us:english']}};render();render();advance(600);
assert.equal(spoken.at(-1).voice,selectedVoice);assert.equal(player.mode,'playing');
console.log('PASS: 저장된 목소리 설정 복원과 자동 재생 동시 처리');

const {handlePlaybackKeyboard}=await import('../src/playback/keyboard.mjs');
player.stop();options={settings:{readDescription:false,excludedVoiceKeys:[]}};render();render();
function press(code,ctrlKey=false){handlePlaybackKeyboard({code,ctrlKey,preventDefault(){}},{toggle:()=>player.toggle(),repeatLine:()=>{if(player.loopLine===player.position)player.toggle();else player.toggleLineRepeat(player.position);},stop:()=>player.stop(),move:d=>player.moveLine(d),speed(){}});render();flush();}
press('Space',true);assert.equal(player.loopLine,player.position);
for(let i=0;i<30;i++){
 const before=spoken.length;press(i%3===0?'ArrowLeft':'ArrowRight');
 assert.equal(spoken.length,before+1);assert.equal(spoken.at(-1).volume,1);assert.equal(player.mode,'playing');assert.equal(player.loopLine,player.position);
 const prior=spoken.at(-1).voice;spoken.at(-1).onend();render();flush();assert.notEqual(spoken.at(-1).voice,prior);
}
press('Space',true);assert.equal(player.mode,'paused');press('Space',true);assert.equal(player.mode,'playing');
console.log('PASS: Ctrl+Space 기존 반복 연결·30회 좌우 이동 후 유성 발화·매회 음성 교체·일시정지/재개');

// 다음 문장으로 이동한 직후 활성 발화가 중단돼도 문장 반복을 해제하면 안 된다.
synth.getVoices=()=>[voice,selectedVoice];descriptionCase({settings:{readDescription:false}});
player.toggleLineRepeat(0);render();flush();player.moveLine(1);render();flush();
const beforeInterruptedRepeat=spoken.length;
spoken.at(-1).onerror({error:'canceled'});render();
assert.equal(player.loopLine,1,'활성 발화 취소가 다음 문장의 한 문장 반복을 해제하면 안 됨');
advance(420);
assert.equal(spoken.length,beforeInterruptedRepeat+1);
assert.equal(spoken.at(-1).text,'Second sentence.');assert.equal(player.mode,'playing');
for (const error of ['canceled','interrupted','synthesis-failed','network']) {
 let heard=0;
 descriptionCase({settings:{readDescription:false},onSentenceHeard:()=>heard++});
 player.toggleLineRepeat(0);render();flush();player.moveLine(1);render();flush();
 const failed=spoken.at(-1),count=spoken.length;
 failed.onerror({error});render();assert.equal(player.loopLine,1);assert.equal(player.mode,'playing');
 advance(420);assert.equal(spoken.length,count+1);assert.equal(spoken.at(-1).text,'Second sentence.');
 const retry=spoken.at(-1);failed.onend();failed.onerror({error});render();advance(500);
 assert.equal(spoken.at(-1),retry);assert.equal(heard,0,'실패/취소된 발화는 학습 완료가 아님');
 for(let attempt=1;attempt<=5;attempt++){
  spoken.at(-1).onerror({error});render();
  if(attempt<5){assert.equal(player.mode,'playing');assert.equal(player.loopLine,1);advance(420);}
 }
 assert.equal(player.mode,'paused');assert.equal(player.loopLine,1);assert.match(player.status,/반복 위치/);
 advance(5000);assert.equal(spoken.length,count+5,'자동 재시도는 최초 시도 외에 5번으로 제한');
 player.moveLine(1);render();flush();assert.equal(player.mode,'playing');assert.equal(player.loopLine,2);
 assert.equal(spoken.at(-1).text,lesson.conversations.flatMap(c=>c.lines)[2].text);
 spoken.at(-1).onend();render();flush();assert.equal(player.loopLine,2);assert.equal(heard,1);
}
for (const action of ['stop','pause','move']) {
 descriptionCase({settings:{readDescription:false}});player.toggleLineRepeat(0);render();flush();
 spoken.at(-1).onerror({error:'interrupted'});render();const count=spoken.length;
 if(action==='stop')player.stop();else if(action==='pause')player.toggle();else player.moveLine(1);
 render();advance(1000);
 if(action==='move'){assert.equal(spoken.length,count+1);assert.equal(spoken.at(-1).text,'Second sentence.');assert.equal(player.loopLine,1);}
 else {assert.equal(spoken.length,count);assert.equal(player.mode,action==='stop'?'idle':'paused');}
}
console.log('PASS: 이동 직후 활성 발화 취소/중단/합성/네트워크 오류 재현·반복 유지·최대 5번 재시도·지속 오류 반복 위치 보존·정지/일시정지/추가 이동 취소·실패 발화 집계 제외');

// 회차 완료 직후에도 같은 반복 재생이 다음 회차의 체크를 만들지 않는다.
const savedConversations = lesson.conversations;
lesson.conversations = [
 {lines:[{speaker:'A',text:'One.'},{speaker:'B',text:'Two.'}]},
 {lines:[{speaker:'A',text:'Three.'},{speaker:'B',text:'Four.'}]},
];
for (const repeatMode of ['line','conversation','automatic']) {
 const coverageState=emptyLearningState();let eventSequence=0;
 const target={kind:'dialogue',id:'repeat-completion',version:'1',sentenceCount:4};
 const heard=(index,method)=>hearSentence(coverageState,target,index,method,()=>`repeat-${++eventSequence}`,()=>new Date().toISOString());
 for(let index=0;index<3;index++)heard(index,'continuous');
 descriptionCase({settings:{repeat:repeatMode==='automatic'?3:1,role:''},onSentenceHeard:heard});
 if(repeatMode==='line')player.toggleLineRepeat(3);
 else if(repeatMode==='conversation')player.toggleConversationRepeat(1);
 else player.playLine(3);
 render();flush();
 const finishes=repeatMode==='conversation'?8:3;
 for(let i=0;i<finishes;i++){spoken.at(-1).onend();render();flush();}
 assert.equal(coverageState.pending.length,1,`${repeatMode}: 완료는 한 번만 집계`);
 assert.deepEqual(coverageState.coverage,{},`${repeatMode}: 같은 반복으로 다음 회차 체크 금지`);
 if(repeatMode!=='automatic'){
  player.toggle();render();player.toggle();render();flush();spoken.at(-1).onend();render();flush();
  assert.deepEqual(coverageState.coverage,{},`${repeatMode}: 일시정지 재개 후에도 중복 체크 금지`);
 }
 player.stop();render();player.playLine(0);render();flush();
 spoken.at(-1).onend();render();flush();
 assert.equal(Object.values(coverageState.coverage)[0].heard[0],0,'새 재생은 다음 회차에 정상 집계');
 player.stop();render();
}
lesson.conversations=savedConversations;
console.log('PASS: 마지막 문장·대화·설정 반복 완료 후 다음 회차 중복 체크 방지·재개 유지·새 재생 집계');
