// 원본: wordStudy_/src/phonetics/stress.mjs (verify-phonetic-stress.mjs에서 동일성 검증)
(() => {
// 사용자 지정 강조 규칙이다. 실제 음절 분석이나 사전의 강세 판정은 하지 않는다.
const vowels = new Set(Array.from('aeiouyɑɐɒæɛɘəɚɜɝɞɤɨɪɵøœɶʉʊʌʏɯ'));
const consonants = new Set(Array.from('bcdfghjklmnpqrstvwxzɓʙβçɕðɗɖḍɟɠɡɢʛɣɥɦħɧʜɫɬɭɮʟɱɰŋɳɲɴɸθɹɻɺɾɽʀʁɿʂʃʄʈʧʤʦʣʨʥʋⱱɻʍχʎʑʐʒʔʕʡʢʘǀǁǂǃ'));
const primary = new Set(['ˈ', "'", '’', 'ʼ']);
const boundary = token => token === '.' || token === '·' || /\s/u.test(token);
const isVowel = token => vowels.has(token?.[0]) || /[\u0329\u030d]/u.test(token || '');
const isConsonant = token => consonants.has(token?.[0]) && !isVowel(token);

function tokens(ipa) {
  // 결합 발음 구별 기호와 자음 수식 문자를 기본 기호와 함께 유지한다.
  return Array.from(ipa.matchAll(/[^\p{M}][\p{M}ʰʷʲˠˤ˞]*|\p{M}+/gu), match => ({ text: match[0], start: match.index, end: match.index + match[0].length }));
}

function ranges(ipa) {
  const units = tokens(ipa);
  const result = [];
  for (let i = 0; i < units.length; i++) {
    if (!primary.has(units[i].text)) continue;
    const start = i + 1;
    let cursor = start;
    // 파찰음 연결 기호는 앞 자음에 붙은 결합 문자로 유지한다.
    while (cursor < units.length && isConsonant(units[cursor].text)) cursor++;
    if (cursor >= units.length || !isVowel(units[cursor].text)) continue;
    let end = ++cursor;
    // 이중모음은 첫 모음까지만 강조하고 장음기호는 포함하지 않는다.
    if (cursor < units.length && isConsonant(units[cursor].text)) {
      let next = cursor + 1;
      while (next < units.length && boundary(units[next].text)) next++;
      if (next === units.length || isConsonant(units[next].text)) end = cursor + 1;
    }
    result.push({ start: units[start].start, end: units[end - 1].end });
  }
  return result;
}

function phoneticParts(text) {
  const parts = [];
  function push(value, stressed = false) {
    if (value) parts.push({ text: value, stressed });
  }
  let position = 0;
  for (const match of text.matchAll(/\[[^\[\]\r\n]+\]/gu)) {
    push(text.slice(position, match.index));
    // 기존 자료의 strong 표시는 제거한 뒤 계산한다. HTML은 실행하지 않는다.
    const ipa = match[0].slice(1, -1).replace(/<strong>([^<>]+)<\/strong>/g, '$1');
    push('[');
    let offset = 0;
    for (const range of ranges(ipa)) {
      push(ipa.slice(offset, range.start));
      push(ipa.slice(range.start, range.end), true);
      offset = range.end;
    }
    push(ipa.slice(offset));
    push(']');
    position = match.index + match[0].length;
  }
  push(text.slice(position));
  return parts;
}

window.phoneticParts = phoneticParts;
})();
