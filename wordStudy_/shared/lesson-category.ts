export type LessonCategory = 'word' | 'collocation';

// 단어 나열(/)은 최우선으로 단어에 남긴다. 문장·문법 자료를 공백만으로 숙어로 보지 않는다.
export const phraseParticles = 'about above across after against along amid among around as at before behind below beneath beside between beyond by despite down during except for from in inside into like near of off on onto out outside over past through throughout to toward towards under underneath until up upon via with within without apart away back together'.split(' ');
export const phraseAdjectives = 'acute adverse annual bitter broad close common complete comprehensive critical crucial deep direct economic effective environmental financial full general great heavy high holistic human key large last light little long low major material mental mutual national natural new old personal political positive potential public quick rapid real recent regular serious severe short significant slight small social stark steady strong substantial sustainable systematic tight total traditional ultimate vast weak artificial automatic available basic beautiful best big central clear comfortable competitive complex cultural custom daily different digital domestic early easy efficient essential external final free fresh global good happy healthy important individual industrial internal international late latest leading lead local modern natural necessary next normal nuclear official operational original powerful practical previous primary professional proper relevant reliable right scientific second senior simple single special specific standard strategic successful technical top typical useful various wide wrong'.split(' ');
export const nounAdjectiveEndings = 'aware based bound conscious dependent driven exempt free friendly ready related responsible specific'.split(' ');
export const nonNounCandidates = "a an the and or but nor so yet be is are was were am been being do does did have has had can could would should will may might must shall i you he she it we they my your his her its our their this that these those someone something make get go come take give put set keep feel look seem become remain address meet draw raise undergo foot hit".split(' ');
export const fixedCollocations = ['address a concern', 'bear in mind', 'be due', 'be underway', 'draw a conclusion', 'feel the pinch', 'foot the bill', 'get the best deal', 'give or take', 'hit someone hard', 'lead time', 'make an assumption', 'meet expectations', 'news broke', 'nothing but', 'pose a challenge', 'pose a threat', 'raise an issue', 'reach a turning point', 'stock market', 'undergo changes', 'customer service', 'traffic jam', 'climate change', 'language learning', 'you are in for a treat'];
export function classifyLesson(title: string, description: string[] = []): LessonCategory {
  if (/[/／]/u.test(title)) return 'word';
  const clean = title.normalize('NFKC').toLowerCase().replace(/\[[^\]]*\]/gu, '').replace(/\([^)]*\)/gu, '').replace(/[~+]/gu, ' ').replace(/\s+/gu, ' ').trim();
  const tokens = clean.split(' ');
  if (tokens.length < 2) return 'word';
  if (fixedCollocations.includes(clean.replace(/[.!?]+$/u, ''))) return 'collocation';
  // 문법 비교 제목은 설명에 숙어 예시가 있어도 단어 자료에 남긴다.
  if (/[^a-z\s'’.,!?:-]/u.test(clean) || /\b(vs|versus|preposition|collocations|word pairs|noun-verb)\b/u.test(clean)) return 'word';
  if (description.some(text => /(?:^|[\n(（])\s*(?:구동사|동사구|숙어|관용구|관용 표현|고정 표현|idiom|phrasal verb)\s*[:：]/iu.test(text))) return 'collocation';
  if (/[.!?:,]/u.test(clean) || tokens.length > 8 || /^(i|i'm|i’ve|i've|you|we|they|this|that|that's|those|what|when|it|could|would|should)\b/u.test(clean)) return 'word';
  if (tokens.some(token => phraseParticles.includes(token))) return 'collocation';
  if (tokens.length === 2) {
    const adjective = (token: string) => phraseAdjectives.includes(token) || nounAdjectiveEndings.includes(token);
    const nounCandidate = (token: string) => !nonNounCandidates.includes(token) && !adjective(token);
    if ((adjective(tokens[0]) && nounCandidate(tokens[1])) || (nounCandidate(tokens[0]) && adjective(tokens[1]))) return 'collocation';
    if (description.some(text => /형용사\s*[+·-]?\s*명사|명사\s*[+·-]?\s*형용사|adjective[- +]*noun|noun[- +]*adjective/iu.test(text))) return 'collocation';
  }
  if (description.some(text => /연어|숙어|관용[구적]|구동사|collocation|idiom|phrasal verb/iu.test(text))) return 'collocation';
  return 'word';
}
