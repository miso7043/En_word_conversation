import assert from 'node:assert/strict';
import { parseNews } from '../shared/news.ts';
import { summaryParts, summaryRoles, summaryCategories } from '../src/news/summary.ts';
const raw = {
 title:'A map of the Milky Way', title_ko:'은하수 지도', link:'https://example.com/news',
 article:[{sentence:'European scientists released a map of the Milky Way.',translation:'유럽 과학자들이 은하수 지도를 공개했다.'}],
 summary:{Who:'European scientists',When:'',Where:'the Milky Way',What:'released a map of the Milky Way'},
 vocabulary:[{word:'map',description:'지도',link:''}],
};
const [article] = parseNews(raw);
const paraphrase = { Who: 'Investors in Asian share markets', When: 'Monday (article dated Dec 7, 2026)', Where: 'Asia (Japan, South Korea, broader Asia-Pacific)', What: 'Asian markets fell', Why: 'Uncertainty about AI financing', How: 'Through cautious trading' };
assert.deepEqual(parseNews({ ...raw, summary: paraphrase })[0].summary, paraphrase);
assert.equal(article.sentences.length, raw.article.length);
assert.equal(article.kr_title, raw.title_ko);
assert.deepEqual(parseNews([article])[0], article);
assert.equal(article.vocabulary.length, raw.vocabulary.length);
const parts = summaryParts(article.sentences[0].en, article.summary);
assert.equal(parts.map(p => p.text).join(''), article.sentences[0].en);
assert.deepEqual(parts[0].labels, ['Who']);
assert(parts.some(p => p.labels.includes('Where') && p.matches.some(m => m.label === 'What')));
assert.equal(summaryParts('someone', { Who: 'one', When: '' })[0].matches.length, 0);
assert.equal(summaryParts('European scientists', { Who: 'european SCIENTISTS' })[0].matches.length, 1);
assert.throws(() => parseNews({ ...raw, summary:{Who:42} }));
console.log('PASS: 새 JSON 정규화·왕복 보존, 겹치는 6하원칙·빈 값·단어 경계, vocabulary 정규화');

assert.equal(parseNews({...raw,vocabulary:[{word:'map'}]})[0].vocabulary[0].description, '');
assert.equal(parseNews({...raw,vocabulary:[{word:'map',meaning_in_context:'지도'}]})[0].vocabulary[0].description, '지도');
assert.equal(article.vocabulary[0].lesson_id,null);

const overlap=parts.find(part=>part.labels.includes('Where'));
assert.deepEqual(summaryRoles(overlap.matches,overlap.start),['Where','What']);
assert.deepEqual(summaryRoles(overlap.matches,overlap.start-1),['What']);
assert.deepEqual(summaryRoles(overlap.matches,-1),[]);
assert.equal(new Set(summaryCategories.map(item=>item.label)).size,6);
const supplied='released an extraordinarily detailed map of the Milky Way, revealing billions of stars and other celestial objects.';
const suppliedParts=summaryParts(supplied,{What:supplied.slice(0,-1),Where:'the Milky Way'});
const milky=suppliedParts.find(part=>part.text==='the Milky Way');
assert.deepEqual(summaryRoles(milky.matches,milky.start),['Where','What']);
console.log('PASS: 사용자 What 문장 안의 the Milky Way를 Where 주색·What 보조색으로 구분, 읽기 위치 전후 우선순위·6종 범례');
