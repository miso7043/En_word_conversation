import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { phoneticParts } from '../src/phonetics/stress.mjs';

const staticSource = readFileSync(new URL('../../htmlVersion/phonetic-stress.js', import.meta.url), 'utf8');
const moduleSource = readFileSync(new URL('../src/phonetics/stress.mjs', import.meta.url), 'utf8');
assert.ok(staticSource.includes(moduleSource.replace('export function phoneticParts', 'function phoneticParts')), '두 실행 방식의 판정 함수 동일성');
const context = { window: {} };
vm.runInNewContext(staticSource, context);
const cases = [
  ['əˈfekt', ['fek']], ['ɪˈfekt', ['fek']], ['əkˈsept', ['sep']], ['ɪkˈsept', ['sep']],
  ['ədˈvaɪs', ['va']], ['ədˈvaɪz', ['va']], ['luːz', []], ['luːs', []],
  ['ˈkwaɪ.ət', ['kwa']], ['kwaɪt', []], ['dɪˈzɝːt', ['zɝ']], ['ˈdez.ɚt', ['de']],
  ['ˈpɝː.sən.əl', ['pɝ']], ['ˌpɝː.səˈnel', ['nel']], ['ˈprɪn.sə.pəl', ['prɪn']],
  ['ˈkɑːm.plə.mənt', ['kɑ']], ['ˈsteɪ.ʃə.ner.i', ['ste']],
  ["ə'fekt", ['fek']], ['ə’fekt', ['fek']], ['əʼfekt', ['fek']], ['ˌpɝː', []],
  ['ˈtʃɪk.ɪn', ['tʃɪ']], ['ˈt͡ʃɪk.ɪn', ['t͡ʃɪ']], ['ˈθɪŋk', ['θɪŋ']],
  ['ˈʃʊɡ.ə', ['ʃʊ']], ['ˈɹɛd', ['ɹɛd']], ['ˈdʒʌmp', ['dʒʌm']],
  ['ˈn̩', ['n̩']], ['ˈpʰãt', ['pʰãt']], ['ˈkʷɑː', ['kʷɑ']],
  ['ˈaɪ', ['a']], ['ˈmɜː', ['mɜ']], ['ˈpæ', ['pæ']], ['ˈhɒt', ['hɒt']],
  ['ˈɡɐt', ['ɡɐt']], ['ˈbɶ', ['bɶ']], ['ˈbø', ['bø']], ['ˈby', ['by']],
  ['ˈbɨ', ['bɨ']], ['ˈbʉ', ['bʉ']], ['ˈbɯ', ['bɯ']], ['ˈbɤ', ['bɤ']],
  ['ˈbɵ', ['bɵ']], ['ˈbœ', ['bœ']], ['ˈbɘ', ['bɘ']], ['ˈbɞ', ['bɞ']], ['ˈbʏ', ['bʏ']],
  ['ˈ', []], ['ˈstr', []], ['ˈ123', []], ['ˈ🙂', []],
];
for (const [ipa, expected] of cases) {
  const text = `단어 [${ipa}] 설명`;
  const result = phoneticParts(text);
  assert.deepEqual(result.filter(p => p.stressed).map(p => p.text), expected, ipa);
  assert.equal(result.map(p => p.text).join(''), text, '원문 보존: ' + ipa);
  assert.equal(JSON.stringify(context.window.phoneticParts(text)), JSON.stringify(result), '정적 버전: ' + ipa);
}
assert.deepEqual(phoneticParts('대괄호 밖 ˈfekt').filter(p => p.stressed), []);
assert.deepEqual(phoneticParts('[ˈred] / [ˈbluː]').filter(p => p.stressed).map(p => p.text), ['red', 'blu']);
assert.equal(phoneticParts('[əˈ<strong>fek</strong>t]').map(p => p.text).join(''), '[əˈfekt]');
assert.equal(phoneticParts('[<img src=x onerror=alert(1)>]').map(p => p.text).join(''), '[<img src=x onerror=alert(1)>]');
const lesson = JSON.parse(readFileSync(new URL('../../json/json_backup/confusing_word_pairs.json', import.meta.url), 'utf8'));
assert.equal(lesson.conversations.flatMap(c => phoneticParts(c.title)).filter(p => p.stressed).length, 17);
console.log(`발음 강세 검증 통과: ${cases.length}개 IPA 사례, 두 실행 방식 동일성, 원문 보존, 기존 자료 17곳`);
