import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseVerbPattern, filterVerbPatterns, verbPatternExamples } from '../shared/verb-pattern.ts';
const seed = JSON.parse(await readFile('verb-patterns/initial.json','utf8'));
const items = seed.items.map(item => ({ ...parseVerbPattern(item), id: item.id, revision: 'fixture' }));
assert.equal(new Set(items.map(i => i.id)).size, 150);
assert.deepEqual(['to','gerund','both','bare'].map(c => items.filter(i => i.category === c).length), [49,51,25,25]);
assert.equal(verbPatternExamples(items).length,358);
for (const item of items) for (const usage of item.usages) {
  assert.equal(usage.examples.length,2,`${item.id} ${usage.label}`);
  assert.equal(new Set(usage.examples).size,2);
}
const sql = await readFile('drizzle/0008_verb_patterns.sql','utf8');
assert.deepEqual(JSON.parse(sql.split('$verb_seed$')[1]),seed.items);
assert.deepEqual(filterVerbPatterns([...items].reverse(),'to','').map(i => i.id), items.filter(i => i.category === 'to').map(i => i.id));
assert.equal(filterVerbPatterns(items,'both','remember').length,1);
assert.equal(filterVerbPatterns(items,'both','미래/할 일').length,2);
assert.equal(filterVerbPatterns(items,'to','celpip').length,1);
assert.equal(filterVerbPatterns(items,'gerund','뜻이 없는 검색어').length,0);
assert.equal(filterVerbPatterns(items,'gerund','PREPOSITION').length,1);
assert.deepEqual(filterVerbPatterns(items,'to','원하다').map(i => i.verb), ['want','volunteer']);
for (const patch of [{category:'__proto__'},{ordinal:NaN},{ordinal:-1},{verb:' '},{subgroup:''},{meaning:''},{usages:[]},{usages:[{...items[0].usages[0],examples:['']}]},{usages:[{...items[0].usages[0],examples:[42]}]}]) assert.throws(() => parseVerbPattern({...items[0],...patch}));
assert.equal(parseVerbPattern({...items[0],usages:[{...items[0].usages[0],examples:[],description:'설명만 있는 팁'}]}).usages[0].examples.length,0);
console.log('PASS: 4개 분류·150개 항목·179개 용법·358개 예문, 카드별 2개, SQL/JSON 일치, 검색·정렬·입력 검증');
