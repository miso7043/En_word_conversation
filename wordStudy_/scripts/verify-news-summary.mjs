import assert from 'node:assert/strict';
import { parseNews } from '../shared/news.ts';
import { summaryParts, vocabularyLesson } from '../src/news/summary.ts';
const raw = {
 title:'A map of the Milky Way', title_ko:'은하수 지도', link:'https://example.com/news',
 article:[{sentence:'European scientists released a map of the Milky Way.',translation:'유럽 과학자들이 은하수 지도를 공개했다.'}],
 summary:{Who:'European scientists',When:'',Where:'the Milky Way',What:'released a map of the Milky Way'},
 vocabulary:[{word:'map',meaning_in_context:'지도',link:''}],
};
const [article] = parseNews(raw);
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
assert.equal(vocabularyLesson(' DORMANT ', [{ id:'x', title:'dormant' }]).id, 'x');
assert.equal(vocabularyLesson('dormant', [{ id:'x', title:'dormancy' }]), undefined);
assert.throws(() => parseNews({ ...raw, summary:{Who:42} }));
console.log('PASS: 새 JSON 정규화·왕복 보존, 겹치는 6하원칙·빈 값·단어 경계, vocabulary 일치/불일치');
