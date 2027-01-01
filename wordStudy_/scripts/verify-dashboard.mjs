import assert from 'node:assert/strict';
import { nextMemory,dayKey,weekKey,topicMinimum } from '../shared/dashboard.ts';
const now=new Date('2026-12-20T15:00:00Z');
assert.equal(dayKey('2026-12-20T14:59:59Z'),'2026-12-20');
assert.equal(dayKey(now),'2026-12-21');
assert.equal(weekKey('2026-12-20T14:59:59Z'),'2026-12-14');
assert.equal(weekKey(now),'2026-12-21');
assert.equal(weekKey('2027-01-01T01:00:00Z'),'2026-12-28');
let value=nextMemory('on',0,now);
assert.equal(value.nextReviewAt,'2026-12-23T15:00:00.000Z');
for(const days of [7,14,30,30]){value=nextMemory('remember',value.stage,now);assert.equal(Date.parse(value.nextReviewAt)-now.getTime(),days*86400000);}
assert.equal(nextMemory('off',3,now).nextReviewAt,null);
assert.equal(nextMemory('on',3,now).stage,0);
const topics=Array.from({length:7},(_,i)=>({id:i,items:[`${i}a`,`${i}b`]}));
const count=id=>id==='4a'?1:2;
assert.deepEqual([...topics].sort((a,b)=>topicMinimum(a.items,count)-topicMinimum(b.items,count)).map(t=>t.id),[4,0,1,2,3,5,6]);
assert.equal(topicMinimum([],count),0);
console.log('PASS: 한국 시간 자정/월요일/연도 경계, 3/7/14/30일 복습·해제/초기화, 7개 주제 중 다섯 번째 최소 횟수 우선 및 동률 안정성');
const {orderMemoryGroups,visibleReview}=await import('../shared/dashboard.ts');
const mixed=[{id:'mem0'},{id:'normal2'},{id:'normal0'},{id:'mem1'},{id:'normal1-old'},{id:'normal1-new'}];
const counts={mem0:0,normal2:2,normal0:0,mem1:1,'normal1-old':1,'normal1-new':1};
const dates={'normal1-old':'2026-12-01T00:00:00Z','normal1-new':'2026-12-10T00:00:00Z'};
assert.deepEqual(orderMemoryGroups(mixed,id=>counts[id],id=>dates[id]??null,id=>id.startsWith('mem')).map(m=>m.id),['normal0','normal1-old','normal1-new','normal2','mem0','mem1']);
const mem={kind:'expression',id:'same-id',stage:1,memorized:true,checkedAt:'2026-12-20T15:00:00Z',nextReviewAt:null,reviewedAt:'2026-12-20T15:00:00Z'};
assert.equal(visibleReview(mem,new Date('2026-12-21T14:59:59Z')),false);
assert.equal(visibleReview(mem,new Date('2026-12-21T15:00:00Z')),true);
assert.equal(visibleReview({...mem,reviewedAt:null},now),true,'처음 기억한 것은 재확인 완료와 구분한다');
assert.equal(visibleReview({...mem,memorized:false},now),false);
assert.equal(nextMemory('remember',0,now).reviewedAt,now.toISOString());
assert.equal(nextMemory('on',0,now).reviewedAt,null);
assert.equal(nextMemory('off',2,now).reviewedAt,null);
console.log('PASS: 기억 그룹 하단 분리·양쪽 횟수/마지막 학습일 정렬, 한국 시간 당일 확인 숨김/다음날 복귀·최초 기억 구분');
const {chartSeries,weeklyMaterials,dashboardKinds}=await import('../src/dashboard-data.ts');
const fixture=(kind,id,completedAt,extra={})=>({kind,id,title:id,completedAt,exact:true,deleted:false,...extra});
const graphEvents=[
 fixture('dialogue','same','2026-12-20T14:59:59Z'),
 fixture('dialogue','same','2026-12-20T15:00:00Z'),
 fixture('news','same','2026-12-21T00:00:00Z'),
 fixture('expression','removed','2026-12-22T00:00:00Z',{deleted:true}),
 fixture('dialogue','same','2026-12-21T02:00:00Z',{title:'Latest title'}),
 fixture('verb-pattern','legacy','2026-12-21T00:00:00Z',{exact:false}),
 fixture('news','unknown',null),
];
assert.equal(new Set(dashboardKinds.map(k=>k.color)).size,5);
const daily=chartSeries(['2026-12-20','2026-12-21','2026-12-22','2026-12-23'],graphEvents);
assert.deepEqual(daily.find(s=>s.kind==='dialogue').values,[1,2,0,0]);
assert.deepEqual(daily.find(s=>s.kind==='news').values,[0,1,0,0]);
assert.deepEqual(daily.find(s=>s.kind==='expression').values,[0,0,1,0]);
assert.deepEqual(daily.find(s=>s.kind==='verb-pattern').values,[0,0,0,0]);
assert.deepEqual(chartSeries(['2026-12-14','2026-12-21'],graphEvents,true).find(s=>s.kind==='dialogue').values,[1,2]);
const grouped=weeklyMaterials([...graphEvents].reverse(),'2026-12-21');
assert.equal(grouped.length,3);
assert.equal(grouped[0].event.kind,'expression');
assert.equal(grouped.find(r=>r.event.kind==='dialogue').count,2);
assert.equal(grouped.find(r=>r.event.kind==='dialogue').event.title,'Latest title');
assert.equal(grouped.find(r=>r.event.kind==='news').count,1,'같은 ID라도 종류별로 구분');
assert.deepEqual(weeklyMaterials([],'2026-12-21'),[]);
assert(chartSeries(['2026-12-21'],[]).every(s=>s.values[0]===0));
console.log('PASS: 5색 종류별 일간/주간 집계·0회 구간·복원 제외·삭제 이력 유지·같은 ID 분리·최신 시각 정렬');
