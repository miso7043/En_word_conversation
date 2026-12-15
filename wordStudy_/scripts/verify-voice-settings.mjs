import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from '../node_modules/typescript/lib/typescript.js';

const stored = new Map();
let slots = [], cursor = 0, effects = [];
const react = {
  useState(initial) {
    const index = cursor++;
    if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
    return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
  },
  useEffect(fn, deps) {
    const index = cursor++;
    if (!slots[index] || deps.some((value, i) => value !== slots[index][i])) effects.push(fn);
    slots[index] = deps;
  },
  useRef(initial) { const index = cursor++; return slots[index] ??= {current:initial}; },
  useMemo(fn) { cursor++; return fn(); },
};
const jsx = (type, props) => ({type, props});
const localStorage = {getItem:k=>stored.get(k)??null,setItem:(k,v)=>stored.set(k,v)};
const a = {name:'US voice',voiceURI:'a',lang:'en-US'};
const b = {name:'UK voice',voiceURI:'b',lang:'en-GB'};
let available = [a,b,{...a}, {name:'한국어',lang:'ko-KR',voiceURI:'ko'}];
const listeners = new Map();
const spoken = [];
const synth = {getVoices:()=>available,addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener(){},cancel(){},speak:u=>spoken.push(u)};
function load(file, modules={}) {
  const code = ts.transpileModule(readFileSync(new URL(`../src/${file}`,import.meta.url),'utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2023},
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {exports, require:name=>{
    if(name==='react') return react;
    if(name==='react/jsx-runtime') return {jsx,jsxs:jsx};
    if(name in modules) return modules[name];
    throw new Error(`Unexpected import ${name}`);
  }, localStorage, window:{speechSynthesis:synth,addEventListener(){},removeEventListener(){},alert(){}},
  SpeechSynthesisUtterance:class {constructor(text){this.text=text;}},Intl,console});
  return exports;
}
function render(fn) {
  cursor=0;const result=fn();const queued=effects;effects=[];queued.forEach(fn=>fn());return result;
}
function reset() { slots=[];effects=[];cursor=0; }
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return [tree,...nodes(tree.props?.children)];
}
const storage=load('storage.ts');
const voices=load('playback/voices.ts');
const {VoiceSettings}=load('components/VoiceSettings.tsx',{'../playback/voices':voices});
let settings={excludedVoiceKeys:[]};
const view=()=>VoiceSettings({settings,change:next=>settings=next,dialogue:true});
render(view);let tree=render(view);
let checks=nodes(tree).filter(n=>n.type==='input');
assert.equal(checks.length,3);assert.ok(checks.every(n=>n.props.checked));
checks[1].props.onChange({target:{checked:false}});tree=render(view);
checks=nodes(tree).filter(n=>n.type==='input');assert.equal(checks[1].props.checked,false);assert.equal(checks[2].props.checked,true);
checks[0].props.onChange({target:{checked:false}});tree=render(view);
assert.ok(nodes(tree).some(n=>n.props?.role==='status'));
assert.ok(nodes(tree).filter(n=>n.type==='input').every(n=>!n.props.checked));
checks=nodes(tree).filter(n=>n.type==='input');checks[0].props.onChange({target:{checked:true}});render(view);
assert.equal(settings.excludedVoiceKeys.length,0);
available.push({name:'New voice',lang:'en-AU',voiceURI:'new'});listeners.get('voiceschanged')();
tree=render(view);assert.ok(nodes(tree).filter(n=>n.type==='input').every(n=>n.props.checked));
console.log('PASS: 목소리 기본 전체 선택·중복/비영어 제외·개별 선택·전체 해제/재선택·새 음성 자동 선택');

const {useSettings}=load('study.tsx',{'./storage':storage,'./ui':{},'./highlight':{},'./components/VoiceSettings':{VoiceSettings}});
reset();render(useSettings);let pair=render(useSettings);
assert.equal(pair[0].excludedVoiceKeys.length,0);
pair[1]({...pair[0],excludedVoiceKeys:['en-us:a']});render(useSettings);
reset();render(useSettings);pair=render(useSettings);assert.equal(pair[0].excludedVoiceKeys.join(','),'en-us:a');
stored.set('study-settings-v1',JSON.stringify({rate:.8,excludedVoiceKeys:'bad'}));reset();render(useSettings);pair=render(useSettings);
assert.equal(pair[0].rate,.8);assert.equal(pair[0].excludedVoiceKeys.length,0);
console.log('PASS: 목소리 선택 저장·재로딩 복원·잘못된 기록 기본값·기존 속도 보존');

const {useSentenceReader}=load('hooks/useSentenceReader.ts',{'../study':{useWakeLock:()=>''},'../playback/voices':voices});
reset();settings={rate:1,excludedVoiceKeys:['en-us:a','en-au:new']};
const reader=()=>useSentenceReader(settings);
render(reader);let r=render(reader);r.changeText('Hello.');r=render(reader);r.toggle();r=render(reader);
assert.equal(spoken.at(-1).voice,b);assert.equal(r.playing,true);
const old=spoken.at(-1);settings={...settings,excludedVoiceKeys:['en-us:a','en-gb:b','en-au:new']};render(reader);r=render(reader);
assert.equal(r.playing,false);const oldCount=spoken.length;old.onend();r.toggle();render(reader);assert.equal(spoken.length,oldCount);
console.log('PASS: 문장읽기 선택 음성 적용·변경 시 정지·전부 해제 차단·늦은 종료 무시');
