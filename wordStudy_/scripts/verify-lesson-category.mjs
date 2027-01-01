import assert from 'node:assert/strict';
import { lessonCategories, parseLessonCategory, lessonCategoryOf, categoryFromPage, lessonCategoryPages, resolveSlashCategory } from '../shared/lesson-category.ts';
import { parseLesson } from '../shared/lesson.ts';
assert.deepEqual(lessonCategories,['word','collocation','proverb','metaphor','idiom','simile']);
assert.equal(parseLessonCategory(undefined),'word');
for(const category of lessonCategories){
 assert.equal(parseLessonCategory(category),category);
 assert.equal(categoryFromPage(lessonCategoryPages[category]),category);
 assert.equal(lessonCategoryOf({category}),category);
}
for(const value of ['phrase','WORD','',null,0,{},[]])assert.throws(()=>parseLessonCategory(value));
for(const title of ['holistic','end up','give or take','A stitch in time saves nine.','word / idiom']){
 assert.equal(lessonCategoryOf(parseLesson('fixture.json',{title,description:['숙어: 자동 분류 금지']},0)),'word',title);
 for(const category of lessonCategories)assert.equal(lessonCategoryOf(parseLesson('fixture.json',{title,category},0)),'word');
}
assert.equal(lessonCategoryOf(parseLesson('fixture.json',{title:'Title',category:'legacy-value'},0)),'word');
console.log('PASS: 명시적 6종 분류·기본 word·일반 제목/설명 자동 분류 없음·잘못된 종류 거절·메뉴 연결');

for(const title of ['keep track of / lose track of time','word / keep track of','keep track of / word'])assert.equal(resolveSlashCategory(title,'word'),'collocation');
for(const title of ['vacate / vacant / vacancy','hands-on / résumé','defer [dɪˈfɝː] / grant'])assert.equal(resolveSlashCategory(title,'collocation'),'word');
for(const category of ['idiom','proverb','metaphor','simile'])assert.equal(resolveSlashCategory('word / keep track of',category),category);
assert.equal(resolveSlashCategory('give or take','word'),'word');
console.log('PASS: / 항목 중 구가 하나라도 있으면 collocation·단일 단어만 나열하면 word·명시한 idiom/proverb 유지');
