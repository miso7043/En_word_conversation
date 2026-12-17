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
