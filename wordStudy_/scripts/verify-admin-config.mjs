import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
const slots=[], requests=[], effects=[];let cursor=0;
const context=vm.createContext({
  api:()=>new Promise((resolve,reject)=>requests.push({resolve,reject})),
  useRef(value){const i=cursor++;return slots[i]??={current:value};},
  useState(value){const i=cursor++;if(!(i in slots))slots[i]=value;return [slots[i],next=>{slots[i]=next;}];},
  useCallback(fn,deps){const i=cursor++;if(!slots[i]||deps.some((v,j)=>v!==slots[i].deps[j]))slots[i]={deps,fn};return slots[i].fn;},
  useEffect(fn,deps){const i=cursor++;if(!slots[i]||deps.some((v,j)=>v!==slots[i].deps[j])){const old=slots[i];effects.push(()=>{old?.cleanup?.();slots[i]={deps,cleanup:fn()};});}},
});
const source=readFileSync(new URL('../src/hooks/useAdminConfig.ts',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/^export /gm,'');
vm.runInContext(stripTypeScriptTypes(source)+'\nglobalThis.hook=useAdminConfig;',context);
let result;
function render(sub,admin=true){cursor=0;result=context.hook(sub?{sub,admin}:null,true);while(effects.length)effects.shift()();}
render('A');assert.equal(requests.length,1);
render('B');assert.equal(requests.length,2);
requests[0].resolve({canImport:true});await new Promise(setImmediate);render('B');
assert.equal(result.canImport,false,'이전 계정의 늦은 권한 응답은 적용하지 않는다');
requests[1].reject(new Error('offline'));await new Promise(setImmediate);render('B');
assert.match(result.configError,/관리자 설정/);assert.equal(result.canImport,false);
const retry=result.retryConfig();requests[2].resolve({canImport:true});await retry;render('B');
assert.equal(result.canImport,true);assert.equal(result.configError,'');
render('ordinary',false);assert.equal(result.canImport,false);assert.equal(result.configError,'');assert.equal(requests.length,3);
render(null);assert.equal(result.canImport,false);assert.equal(requests.length,3);
console.log('PASS: 관리자 설정 요청 실패·재시도·이전 계정 늦은 응답 무시·비관리자/로그아웃 권한 초기화');
