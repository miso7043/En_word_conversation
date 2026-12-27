import { studyKey, type StudyEvent, type StudyTarget, type PlaybackMethod } from '../shared/learning-record.ts';
type Coverage = { version: string; sentenceCount: number; heard: number[]; methods: string[] };
export type LearningState = { coverage: Record<string,Coverage>; pending: StudyEvent[] };
export const emptyLearningState = (): LearningState => ({coverage:{},pending:[]});
// Set과 같은 누적 완료 상태다. 재생 시작·건너뛰기·중단은 완료로 취급하지 않는다.
export function hearSentence(state: LearningState, target: StudyTarget, index: number, method: Exclude<PlaybackMethod,'mixed'>, createId:()=>string, now:()=>string) {
  if (!Number.isSafeInteger(index) || index<0 || index>=target.sentenceCount || !target.sentenceCount) return null;
  const key=studyKey(target.kind,target.id);
  let coverage=state.coverage[key];
  if (!coverage || coverage.version!==target.version || coverage.sentenceCount!==target.sentenceCount) coverage=state.coverage[key]={version:target.version,sentenceCount:target.sentenceCount,heard:[],methods:[]};
  if (!coverage.heard.includes(index)) coverage.heard.push(index);
  if (!coverage.methods.includes(method)) coverage.methods.push(method);
  if (coverage.heard.length!==target.sentenceCount) return null;
  const event:StudyEvent={...target,eventId:createId(),completedAt:now(),method:coverage.methods.length>1?'mixed':method};
  // 완료 이력을 대기열에 넣고 다음 회차의 들은 문장은 비운다. 네트워크 재시도는 같은 eventId를 사용한다.
  state.pending.push(event); delete state.coverage[key]; return event;
}
export function restoreLearningState(raw: string | null): LearningState {
  try {
    const value=JSON.parse(raw??'null');
    if (!value || typeof value.coverage!=='object' || Array.isArray(value.coverage) || !Array.isArray(value.pending)) return emptyLearningState();
    const state=emptyLearningState();
    for(const [key,c] of Object.entries(value.coverage) as [string,Coverage][]) {
      if(!c || typeof c.version!=='string' || !Number.isSafeInteger(c.sentenceCount) || c.sentenceCount<=0 || !Array.isArray(c.heard) || !Array.isArray(c.methods)) continue;
      state.coverage[key]={version:c.version,sentenceCount:c.sentenceCount,heard:[...new Set(c.heard.filter(i=>Number.isSafeInteger(i)&&i>=0&&i<c.sentenceCount))],methods:c.methods.filter(m=>m==='continuous'||m==='single')};
    }
    state.pending=value.pending.filter((e:StudyEvent)=>e&&typeof e.id==='string'&&typeof e.eventId==='string'&&typeof e.completedAt==='string'&&typeof e.version==='string'&&['dialogue','news','verb-pattern','expression'].includes(e.kind)&&['continuous','single','mixed'].includes(e.method)&&Number.isSafeInteger(e.sentenceCount)&&e.sentenceCount>0);
    return state;
  } catch{return emptyLearningState();}
}

// 현재 자료 버전과 이번 회차에 속한 완료 구간만 화면에 노출한다.
export function sentenceWasHeard(coverage: LearningState['coverage'], target: StudyTarget, index: number): boolean {
  const current = coverage[studyKey(target.kind, target.id)];
  return Number.isSafeInteger(index) && index >= 0 && index < target.sentenceCount
    && current?.version === target.version && current.sentenceCount === target.sentenceCount
    && current.heard.includes(index);
}
