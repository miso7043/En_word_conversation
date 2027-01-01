import type { MemoryKind, MemoryRecord } from '../../shared/dashboard';
import { useEffect, useRef, useState } from 'react';
import { studyKey, type SentenceHeard, type StudySummary, type StudyTarget } from '../../shared/learning-record';
import type { User } from '../types';
import { api, ApiError } from '../api';
import { emptyLearningState, hearSentence, restoreLearningState, sentenceWasHeard, type LearningState } from '../learning-coverage';
export type LearningRecords = { heard: SentenceHeard; isHeard: (target: StudyTarget, index: number) => boolean; count: (kind:StudySummary['kind'],id:string)=>number; error:string; ready:boolean; items:StudySummary[]; memories:MemoryRecord[]; memoryReady:boolean; memoryError:string; refreshMemory:()=>Promise<void>; changeMemory:(id:string,action:'on'|'off'|'remember',kind?:MemoryKind)=>Promise<void>; retry:()=>void; conflictCount:number; discardConflicts:()=>void };
export function useLearningRecords(user: User|null): LearningRecords {
  const [records,setRecords]=useState<{owner:string;items:StudySummary[]}>({owner:'',items:[]});
  const [progress,setProgress]=useState<{owner:string;coverage:LearningState['coverage']}>({owner:'',coverage:{}});
  function publishProgress(id:string,state:LearningState){
    setProgress({owner:id,coverage:Object.fromEntries(Object.entries(state.coverage).map(([key,value])=>[key,{...value,heard:[...value.heard],methods:[...value.methods]}]))});
  }
  const [error,setError]=useState('');
  const rejected=useRef(new Set<string>());
  const [conflicts,setConflicts]=useState<{owner:string;ids:string[]}>({owner:'',ids:[]});
  const [ready,setReady]=useState(false);
  const [memoryState,setMemoryState]=useState<{owner:string;items:MemoryRecord[]}>({owner:'',items:[]});
  const [memoryReady,setMemoryReady]=useState(false);
  const [memoryError,setMemoryError]=useState('');
  async function refreshMemory(){const id=owner;if(!id)return;try{const items=await api<MemoryRecord[]>('memory','GET',undefined,id);if(activeOwner.current===id){setMemoryState({owner:id,items});setMemoryReady(true);setMemoryError('');}}catch{if(activeOwner.current===id)setMemoryError('기억 상태를 불러오지 못했습니다.');}}
  function announce(id:string){try{localStorage.setItem(`learning-refresh-v1:${encodeURIComponent(id)}`,`${Date.now()}:${Math.random()}`);}catch{/* 다른 탭 알림 실패 시 복귀/재시도로 갱신 */}}
  async function changeMemory(id:string,action:'on'|'off'|'remember',kind:MemoryKind='dialogue'){const current=owner;const item=await api<MemoryRecord>('memory','PUT',{id,action,kind},current);if(activeOwner.current===current)setMemoryState(previous=>({owner:current,items:[...(previous.owner===current?previous.items:[]).filter(m=>m.id!==id||m.kind!==kind),item]}));announce(current);}

  const owner=user?.sub??'';
  const scope=useRef({owner:'',state:emptyLearningState()});
  const activeOwner=useRef(owner);activeOwner.current=owner;
  const flushing=useRef('');
  const storageKey=(id:string)=>`learning-history-v1:${encodeURIComponent(id)}`;
  function save(id:string,state:LearningState){
    try{localStorage.setItem(storageKey(id),JSON.stringify(state));}
    catch{if(activeOwner.current===id)setError('브라우저 저장 공간을 사용할 수 없어 미완료 문장·미전송 기록을 이 화면에서만 유지합니다.');}
  }
  async function flush(){
    const id=owner,session=scope.current;
    if(!id||session.owner!==id||flushing.current===id||activeOwner.current!==id)return;
    flushing.current=id;
    if(!session.state.pending.length){flushing.current='';return;}
    let failure='';
    try{
      const attempted=new Set<string>();
      while(true){
        const event=session.state.pending.find(e=>!attempted.has(e.eventId)&&!rejected.current.has(e.eventId));
        if(!event)break;
        attempted.add(event.eventId);
        if(activeOwner.current!==id)return;
        try{
          const result=await api<{studyCount:number;lastStudiedAt:string|null}>('study-completions','POST',event,id);
          session.state.pending=session.state.pending.filter(e=>e.eventId!==event.eventId);save(id,session.state);
          if(activeOwner.current!==id)return;
          setRecords(previous=>({owner:id,items:[...(previous.owner===id?previous.items:[]).filter(r=>studyKey(r.kind,r.id)!==studyKey(event.kind,event.id)),{kind:event.kind,id:event.id,...result}]}));
          announce(id);
        }catch(e){
          if(activeOwner.current!==id)return;
          if(e instanceof ApiError&&e.code==='STUDY_MATERIAL_CHANGED')rejected.current.add(event.eventId);
          failure=(e as Error).message;
          // 자료 변경·삭제로 거절된 기록도 보존하되 다른 자료의 정상 기록 전송을 막지 않는다.
          if(!(e instanceof ApiError)||![400,404,409].includes(e.status))break;
        }
      }
      if(activeOwner.current===id){
        const ids=session.state.pending.filter(e=>rejected.current.has(e.eventId)).map(e=>e.eventId);
        setConflicts({owner:id,ids});
        setError(ids.length?`학습 기록 ${session.state.pending.length}건을 저장하지 못했습니다. 미전송 기록은 보존됩니다. ${ids.length}건은 자료 수정 전 버전과 문장 수를 서버에서 확인할 수 없어 재시도만으로 저장되지 않습니다. 나머지 기록은 계속 전송합니다.`:failure?`학습 기록 ${session.state.pending.length}건을 저장하지 못했습니다. 미전송 기록은 보존됩니다. ${failure}`:'');
      }
    }finally{if(flushing.current===id)flushing.current='';}
  }
  async function refresh(){
    const id=owner;
    if(!id)return;
    try{
      const items=await api<StudySummary[]>('study-records','GET',undefined,id);
      if(activeOwner.current===id){setReady(true);setRecords(previous=>{
        const merged=new Map(items.map(r=>[studyKey(r.kind,r.id),r]));
        if(previous.owner===id)for(const r of previous.items){const key=studyKey(r.kind,r.id);if(r.studyCount>(merged.get(key)?.studyCount??0))merged.set(key,r);}
        return {owner:id,items:[...merged.values()]};
      });}
    }catch{if(activeOwner.current===id)setError('개인 학습 횟수를 불러오지 못했습니다.');}
  }

  useEffect(()=>{
    setError('');setReady(false);setMemoryReady(false);setMemoryError('');setMemoryState({owner,items:[]});setRecords({owner,items:[]});
    void refreshMemory();
    let state=emptyLearningState();
    if(owner){try{state=restoreLearningState(localStorage.getItem(storageKey(owner)));}catch{/* 저장소 비활성 시 메모리 상태 사용 */}}
    rejected.current=new Set();setConflicts({owner,ids:[]});
    scope.current={owner,state};
    publishProgress(owner,state);
    void refresh();
    void flush();
    const online=()=>{void flush();};window.addEventListener('online',online);
    const interval=setInterval(online,30000);
    const focus=()=>{if(document.visibilityState==='visible')void flush().then(()=>{void refresh();void refreshMemory();});};
    const storage=(event:StorageEvent)=>{if(event.key===`learning-refresh-v1:${encodeURIComponent(owner)}`&&activeOwner.current===owner){void refresh();void refreshMemory();}};
    window.addEventListener('storage',storage);window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
    return()=>{window.removeEventListener('storage',storage);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);window.removeEventListener('online',online);clearInterval(interval);};
  },[owner,user?.legacySource]);
  function discardConflicts(){
    const session=scope.current;
    if(!owner||session.owner!==owner||activeOwner.current!==owner)return;
    const ids=new Set(session.state.pending.filter(e=>rejected.current.has(e.eventId)).map(e=>e.eventId));
    if(!ids.size||!window.confirm(`저장할 수 없는 미전송 학습 기록 ${ids.size}건을 삭제할까요? 이 기록은 복구할 수 없습니다. 서버에 저장된 학습 횟수와 나머지 미전송 기록은 유지됩니다.`))return;
    session.state.pending=session.state.pending.filter(e=>!ids.has(e.eventId));
    for(const id of ids)rejected.current.delete(id);
    save(owner,session.state);setConflicts({owner,ids:[]});setError('');void flush();
  }
  const heard:SentenceHeard=(target,index,method)=>{
    if(!owner||activeOwner.current!==owner||scope.current.owner!==owner)return;
    hearSentence(scope.current.state,target,index,method,()=>{
      const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
      const hex=Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
    },()=>new Date().toISOString());
    publishProgress(owner,scope.current.state);
    save(owner,scope.current.state);void flush();
  };
  return {heard,isHeard:(target,index)=>!!owner&&progress.owner===owner&&sentenceWasHeard(progress.coverage,target,index),ready:ready&&records.owner===owner,items:records.owner===owner?records.items:[],memories:memoryState.owner===owner?memoryState.items:[],memoryReady:memoryReady&&memoryState.owner===owner,memoryError,refreshMemory,changeMemory,count:(kind,id)=>records.owner===owner?records.items.find(r=>r.kind===kind&&r.id===id)?.studyCount??0:0,error,conflictCount:conflicts.owner===owner?conflicts.ids.length:0,discardConflicts,retry:()=>{rejected.current.clear();setConflicts({owner,ids:[]});setError('');void refresh();void refreshMemory();void flush();}};
}
