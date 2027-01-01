import assert from 'node:assert/strict';
import { classifyLesson } from '../shared/lesson-category.ts';
for (const title of ['holistic','hands-on','preposition','vacate / vacant / vacancy','follow up with someone / on something','word／phrase','at, on, in (time)','those + 복수명사 + when ~','That\'s a great way to put it.','confusing word pairs','singular vs. plural','noun-verb stress shift']) assert.equal(classifyLesson(title),'word',title);
for (const title of ['in exchange for','be associated with','strong wind','material weaknesses','stark setback','camera ready','lead time','give or take','end up','come up with','foot the bill','address a concern','be up for + noun']) assert.equal(classifyLesson(title),'collocation',title);
assert.equal(classifyLesson('custom phrase',['관용구: 예시']),'collocation');
assert.equal(classifyLesson('alone',['숙어 설명을 포함한 단어']),'word');
console.log('PASS: 단일·하이픈 단어, /·전각 / 나열 우선, 문장·문법 제외, 전치사·구동사·연어·형용사/명사 결합 자동 분류');
