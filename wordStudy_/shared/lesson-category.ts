export type LessonCategory = 'word' | 'collocation';

// 단어 나열(/)은 최우선으로 단어에 남긴다. 문장·문법 자료를 공백만으로 숙어로 보지 않는다.
export const phraseParticles = 'about above across after against along amid among around as at before behind below beneath beside between beyond by despite down during except for from in inside into like near of off on onto out outside over past through throughout to toward towards under underneath until up upon via with within without apart away back together'.split(' ');
export const phraseAdjectives = 'acute adverse annual bitter broad close common complete comprehensive critical crucial deep direct economic effective environmental financial full general great heavy high holistic human key large last light little long low major material mental mutual national natural new old personal political positive potential public quick rapid real recent regular serious severe short significant slight small social stark steady strong substantial sustainable systematic tight total traditional ultimate vast weak'.split(' ');
export const nounAdjectiveEndings = 'aware based bound conscious dependent driven exempt free friendly ready related responsible specific'.split(' ');
export const fixedCollocations = ['address a concern', 'bear in mind', 'be due', 'be underway', 'draw a conclusion', 'feel the pinch', 'foot the bill', 'get the best deal', 'give or take', 'hit someone hard', 'lead time', 'make an assumption', 'meet expectations', 'news broke', 'nothing but', 'pose a challenge', 'pose a threat', 'raise an issue', 'reach a turning point', 'stock market', 'undergo changes', 'customer service', 'traffic jam', 'climate change', 'language learning'];
export function classifyLesson(title: string, description: string[] = []): LessonCategory {
  if (/[/／]/u.test(title)) return 'word';
  const clean = title.normalize('NFKC').toLowerCase().replace(/\[[^\]]*\]/gu, '').replace(/\([^)]*\)/gu, '').replace(/[~+]/gu, ' ').replace(/\s+/gu, ' ').trim();
  // 완전한 문장이나 문법 비교 제목은 단어 자료에 남긴다.
  if (/[.!?:,]|[^a-z\s'’-]/u.test(clean) || /\b(vs|versus|preposition|collocations|word pairs|noun-verb)\b/u.test(clean)) return 'word';
  const tokens = clean.split(' ');
  if (tokens.length < 2 || tokens.length > 8 || /^(i|i'm|i’ve|i've|you|we|they|this|that|that's|those|what|when|it|could|would|should)\b/u.test(clean)) return 'word';
  if (fixedCollocations.includes(clean)) return 'collocation';
  if (tokens.some(token => phraseParticles.includes(token))) return 'collocation';
  if (tokens.length === 2 && (phraseAdjectives.includes(tokens[0]) || nounAdjectiveEndings.includes(tokens[1]))) return 'collocation';
  if (description.some(text => /연어|숙어|관용[구적]|구동사|collocation|idiom|phrasal verb/iu.test(text))) return 'collocation';
  return 'word';
}
