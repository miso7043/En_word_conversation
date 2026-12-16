import { useEffect, useRef, useState } from 'react';
import { studyKey, type SentenceHeard, type StudySummary } from '../../shared/learning-record';
import type { User } from '../types';
import { api, ApiError } from '../api';
import { emptyLearningState, hearSentence, restoreLearningState, type LearningState } from '../learning-coverage';
export type LearningRecords = { heard: SentenceHeard; count: (kind:StudySummary['kind'],id:string)=>number; error:string; retry:()=>void };
export function useLearningRecords(user: User|null): LearningRecords {
  const [records,setRecords]=useState<{owner:string;items:StudySummary[]}>({owner:'',items:[]});
  const [error,setError]=useState('');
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
        const event=session.state.pending.find(e=>!attempted.has(e.eventId));
        if(!event)break;
        attempted.add(event.eventId);
        if(activeOwner.current!==id)return;
        try{
          const result=await api<{studyCount:number;lastStudiedAt:string|null}>('study-completions','POST',event);
          session.state.pending=session.state.pending.filter(e=>e.eventId!==event.eventId);save(id,session.state);
          if(activeOwner.current!==id)return;
          setRecords(previous=>({owner:id,items:[...(previous.owner===id?previous.items:[]).filter(r=>studyKey(r.kind,r.id)!==studyKey(event.kind,event.id)),{kind:event.kind,id:event.id,...result}]}));
        }catch(e){
          failure=(e as Error).message;
          // 자료 변경·삭제로 거절된 기록도 보존하되 다른 자료의 정상 기록 전송을 막지 않는다.
          if(!(e instanceof ApiError)||![400,404,409].includes(e.status))break;
        }
      }
      if(activeOwner.current===id)setError(failure?`학습 기록 ${session.state.pending.length}건을 저장하지 못했습니다. 미전송 기록은 보존됩니다. ${failure}`:'');
    }finally{if(flushing.current===id)flushing.current='';}
  }
  async function refresh(){
    const id=owner;
    if(!id)return;
    try{
      const items=await api<StudySummary[]>('study-records');
      if(activeOwner.current===id)setRecords(previous=>{
        const merged=new Map(items.map(r=>[studyKey(r.kind,r.id),r]));
        if(previous.owner===id)for(const r of previous.items){const key=studyKey(r.kind,r.id);if(r.studyCount>(merged.get(key)?.studyCount??0))merged.set(key,r);}
        return {owner:id,items:[...merged.values()]};
      });
    }catch{if(activeOwner.current===id)setError('개인 학습 횟수를 불러오지 못했습니다.');}
  }

  useEffect(()=>{
    setError('');setRecords({owner,items:[]});
    let state=emptyLearningState();
    if(owner){try{state=restoreLearningState(localStorage.getItem(storageKey(owner)));}catch{/* 저장소 비활성 시 메모리 상태 사용 */}}
    scope.current={owner,state};
    void refresh();
    void flush();
    const online=()=>{void flush();};window.addEventListener('online',online);
    const interval=setInterval(online,30000);
    return()=>{window.removeEventListener('online',online);clearInterval(interval);};
  },[owner]);
  const heard:SentenceHeard=(target,index,method)=>{
    if(!owner||activeOwner.current!==owner||scope.current.owner!==owner)return;
    hearSentence(scope.current.state,target,index,method,()=>{
      const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
      const hex=Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
    },()=>new Date().toISOString());
    save(owner,scope.current.state);void flush();
  };
  return {heard,count:(kind,id)=>records.owner===owner?records.items.find(r=>r.kind===kind&&r.id===id)?.studyCount??0:0,error,retry:()=>{setError('');void refresh();void flush();}};
}
