import assert from 'node:assert/strict';
import { highlightParts } from '../src/highlight.ts';

function highlighted(text, phrase) {
  const parts = highlightParts(text, Array.isArray(phrase) ? phrase : [phrase]);
  assert.equal(parts.map(part => part.text).join(''), text, '문장 원문 보존');
  return parts.filter(part => part.highlighted).map(part => part.text);
}
for (const [text, phrase, expected] of [
  ["I guess it's the fear of missing out. I hate feeling left behind.", 'miss out (on)', ['missing out']],
  ['She is missing out on the fun.', 'miss out (on)', ['missing out on']],
  ['He missed out, and she misses out on the fun.', 'miss out (on)', ['missed out', 'misses out on']],
  ['She missed the bus.', 'miss out (on)', []],
  ['He missed. Out on the fun.', 'miss out (on)', []],
  ['She is missing out.', 'miss out （on）', ['missing out']],
  ['They take care of it and take good care of it.', 'take (good) care of', ['take care of', 'take good care of']],
  ['They take care of it.', '(please) take (good) care of', ['take care of']],
  ['Nothing should match.', '(on)', []],
  ['Did you take train fares and museum tickets into account?', 'take something into account', ['take train fares and museum tickets into account']],
  ['We took the fares or the tickets into account.', 'take something into account', ['took the fares or the tickets into account']],
  ['We take costs into account.', 'take something into account', ['take costs into account']],
  ['Take fares and into account.', 'take something into account', []],
  ['Take and tickets into account.', 'take something into account', []],
  ['Take fares and they went into account.', 'take something into account', []],
  ['Take fares and will go into account.', 'take something into account', []],
  ['Take fares. Museum tickets into account.', 'take something into account', []],
  ['Take fares; museum tickets into account.', 'take something into account', []],
  ['Take fares, and museum tickets into account.', 'take something into account', []],
  ['She worked and is working.', 'work', ['worked', 'working']],
  ['He studies, studied and is studying.', 'study', ['studies', 'studied', 'studying']],
  ['She is making and has made it.', 'make', ['making', 'made']],
  ['He went and has gone.', 'go', ['went', 'gone']],
  ['They stopped running.', 'stop', ['stopped']],
  ['She prioritized it.', 'prioritize', ['prioritized']],
  ['He tallied the votes.', 'tally', ['tallied']],
  ['They constituted a blockade.', 'constitute', ['constituted']],
  ['I footed the bill.', 'foot the bill', ['footed the bill']],
  ['She sank her teeth into it.', "sink one's teeth into", ['sank her teeth into']],
  ['He has sunk John’s teeth into it.', 'sink one’s teeth into', ['sunk John’s teeth into']],
  ['He dishes it out, but can’t take it.', "Dish it out but can't take it", ['dishes it out, but can’t take it']],
  ['It comes after the news.', 'It comes after ~', ['It comes after']],
  ['He looked after himself.', 'look after oneself', ['looked after himself']],
  ['IN FAVOR OF it.', 'in favor of', ['IN FAVOR OF']],
  ['A surge, surges and surged.', 'surge', ['surge', 'surges', 'surged']],
  ['A mounting concern.', 'mount', ['mounting']],
  ['A stark setback.', ['stark', 'stark setback'], ['stark setback']],
  ['The candy is candid.', 'candid', ['candid']],
  ['The target is inside retargeting.', 'target', ['target']],
  ['Take. It away.', 'take it', []],
  ['Sink unrelated words my teeth into it.', "sink one's teeth into", []],
  ['Nothing matched.', '', []],
  ['I could have done it.', 'could have + PP', ['could have done']],
  ['She could have been there.', 'could have + PP', ['could have been']],
  ['They could have worked together.', 'could have + PP', ['could have worked']],
  ['He could have taken it.', 'could have + p.p.', ['could have taken']],
  ['I could’ve gone.', 'could have + PP', ['could’ve gone']],
  ["I would've known.", 'would have + p. p.', ["would've known"]],
  ['You should have studied.', 'should have + PP', ['should have studied']],
  ['They might have left.', 'might have + PP', ['might have left']],
  ['He must have forgotten.', 'must have + PP', ['must have forgotten']],
  ['I could have sworn.', 'could have + PP', ['could have sworn']],
  ['He couldn’t have finished it.', 'could have + PP', ['couldn’t have finished']],
  ['Could you have left them?', 'could have + PP', ['Could you have left']],
  ['How could you have forgotten?', 'could have + PP', ['could you have forgotten']],
  ['I could have.', 'could have + PP', []],
  ['I could have a chance.', 'could have + PP', []],
  ['I could have went.', 'could have + PP', []],
  ['I could had gone.', 'could have + PP', []],
  ['I could have. Done it.', 'could have + PP', []],
  ['I could have been to Paris.', 'could have been to', ['could have been to']],
  ['The announcement comes after months of criticism.', 'It comes after ~', ['comes after']],
  ['It comes after the news.', 'It comes after ～', ['It comes after']],
  ['Everything is still up for debate.', 'be up for + noun', ['is still up for debate']],
  ['Yes, it’s up for sale.', 'be up for + 명사', ['it’s up for sale']],
  ['I heard you’re up for a promotion. Congratulations!', 'be up for + noun', ['you’re up for a promotion']],
  ['That’s what my regulars ask for as they explain they’re cutting back on meat.', "That's what + 주어 + 동사 ~ as they explain ~", ['That’s what my regulars ask for as they explain']],
  ["That's what customers tell me as they explain they are busy.", "That's what + subject + verb ~ as they explain ~", ["That's what customers tell me as they explain"]],
  ['It denotes caution; the symbol is denoting danger.', 'denote / denoting', ['denotes', 'denoting']],
  ['We took off and then gave up.', 'take off / give up', ['took off', 'gave up']],
  ['She is up for debate.', 'be up for + N', ['is up for debate']],
  ['She is up for debate.', 'be up for + n.', ['is up for debate']],
  ['They have been ready.', 'have + 과거분사', ['have been']],
  ['They have been ready.', 'have + past participle', ['have been']],
  ['They are working.', 'be + 동명사', ['are working']],
  ['They are working.', 'be + present participle', ['are working']],
  ['We saw them.', 'saw + pronoun', ['saw them']],
  ['We saw them.', 'saw + 대명사', ['saw them']],
  ['It is very bright.', 'be + adverb + adjective', ['is very bright']],
  ['It is very bright.', 'be + 부사 + 형용사', ['is very bright']],
  ['Look at me.', 'look + preposition + object', ['Look at me']],
  ['Look at me.', 'look + 전치사 + 목적어', ['Look at me']],
  ['Work and rest.', 'work + conjunction + verb', ['Work and rest']],
  ['Work and rest.', 'work + 접속사 + 동사', ['Work and rest']],
  ['It is a test.', 'be + determiner + noun', ['is a test']],
  ['It is a test.', 'be + 관사 + 명사', ['is a test']],
  ['They want to study.', 'want + infinitive', ['want to study']],
  ['They want to study.', 'want + 부정사', ['want to study']],
  ['We are ready.', 'be + complement', ['are ready']],
  ['We are ready.', 'be + 보어', ['are ready']],
  ['Say wow!', 'say + interjection', ['Say wow']],
  ['Say wow!', 'say + 감탄사', ['Say wow']],
  ['Anything here.', '주어 + 동사 ~', []],
  ['Anything here.', '~ / noun /', []],
  ['It is up for. Debate starts later.', 'be up for + noun', []],
  ['That’s what I know. As they explain nothing.', "That's what + 주어 + 동사 ~ as they explain ~", []],
  ['A denoteable mark.', 'denote / denoting', []],
  ['Are you up for dinner after work?', 'be up for + noun', ['Are you up for dinner']],
  ['Is anyone up for a hike on Saturday?', 'be up for + 명사', ['Is anyone up for a hike']],
  ['Are you up for a game of chess?', 'be up for + noun', ['Are you up for a game of chess']],
  ['It is. Still up for debate.', 'be up for + noun', []],
  ['It is up for sale, apparently.', 'be up for + noun', ['is up for sale']],
  ['That’s what he tells me as he explains he wants to support local farmers.', "That's what + 주어 + 동사 ~ as they explain ~", ['That’s what he tells me as he explains']],
  ['That would put a lot of pressure on the whole team.', 'put pressure on', ['put a lot of pressure on']],
  ['It was a total punch in the gut for him.', 'a punch in the gut', ['a total punch in the gut']],
  ['It was a real punch in the gut.', 'a punch in the gut', ['a real punch in the gut']],
  ['It was a huge punch in the gut.', 'a punch in the gut', ['a huge punch in the gut']],
  ['It was a tough punch in the gut.', 'a punch in the gut', ['a tough punch in the gut']],
  ['They put so much pressure on you.', 'put pressure on ~', ['put so much pressure on']],
  ['The fans put too much pressure on him.', 'put pressure on', ['put too much pressure on']],
  ['Our manager put extra pressure on him.', 'put pressure on', ['put extra pressure on']],
  ['They are putting a great deal of pressure on us.', 'put pressure on', ['putting a great deal of pressure on']],
  ['She footed the enormous bill.', 'foot the bill', ['footed the enormous bill']],
  ['Put a lot of. Pressure on the team.', 'put pressure on', []],
  ['Put a lot of, pressure on the team.', 'put pressure on', []],
  ['Put the report away; pressure on the team increased.', 'put pressure on', []],
  ['Put no money here. Pressure on them grew.', 'put pressure on', []],
  ['It was a total surprise, a punch landed in the gut.', 'a punch in the gut', []],
  ['They put a very very very very very very large pressure on us.', 'put pressure on', []],
]) assert.deepEqual(highlighted(text, phrase), expected, `${phrase}: ${text}`);
console.log('PASS: 오프라인 강조 — 규칙·불규칙 변화, 숙어 소유격·재귀대명사, 단어 경계, 원문 보존');

// 실제 자료의 회귀 사례는 독립 fixture로 보관해 로컬 학습 JSON 없이도 검증한다.
const dismissPattern = "dismiss someone from one's post / dismiss someone from office";
for (const [text, expected] of [
  [
    "The board decided to dismiss him from his post after the audit.",
    "dismiss him from his post"
  ],
  [
    "Yes, the council voted to dismiss him from office over the bribery scandal.",
    "dismiss him from office"
  ],
  [
    "She was dismissed from her post for covering up the incident.",
    "dismissed from her post"
  ],
  [
    "Only if the court agrees to dismiss her from office.",
    "dismiss her from office"
  ],
  [
    "I doubt it. The club may dismiss him from his post by Friday.",
    "dismiss him from his post"
  ],
  [
    "Because he refused to dismiss corrupt officials from office.",
    "dismiss corrupt officials from office"
  ],
  [
    "A little. They could dismiss me from my post without any warning.",
    "dismiss me from my post"
  ],
  [
    "It asks when a legislature has the right to dismiss a minister from office.",
    "dismiss a minister from office"
  ],
  [
    "He claims he was unfairly dismissed from his post while he was on leave.",
    "dismissed from his post"
  ],
  [
    "After being dismissed from office, he disappeared from public life.",
    "dismissed from office"
  ]
]) assert.deepEqual(highlighted(text, dismissPattern), [expected]);
const criticismPattern = "criticize A for B/blame A for B/accuse A of B/find fault with A/condemn A for B/denounce A as B/decry A/castigate A for B/censure A for B/verbally abuse A/scold A for B/blast A for B/rebuke A for B";
for (const [text, expected] of [
  [
    "People keep criticizing him for changing the schedule without asking.",
    "criticizing him for changing the schedule without asking"
  ],
  [
    "Don’t blame me for the crash; I wasn’t even on duty.",
    "blame me for the crash"
  ],
  [
    "Her boss accused her of leaking the report.",
    "accused her of leaking the report"
  ],
  [
    "My manager finds fault with everything I do.",
    "finds fault with everything I do"
  ],
  [
    "The UN condemned the government for using violence against protesters.",
    "condemned the government for using violence against protesters"
  ],
  [
    "She denounced it as a threat to free speech.",
    "denounced it as a threat to free speech"
  ],
  [
    "They decry the lack of funding for public schools.",
    "decry the lack of funding for public schools"
  ],
  [
    "They castigated him for ignoring the warnings.",
    "castigated him for ignoring the warnings"
  ],
  [
    "It voted to censure him for misconduct.",
    "censure him for misconduct"
  ],
  [
    "He verbally abused the referee after the match.",
    "verbally abused the referee after the match"
  ],
  [
    "Her mother scolded her for leaving toys all over the floor.",
    "scolded her for leaving toys all over the floor"
  ],
  [
    "No, they blasted him on social media for benching the star.",
    "blasted him on social media for benching the star"
  ],
  [
    "She rebuked him sharply for being so disrespectful.",
    "rebuked him sharply for being so disrespectful"
  ]
]) assert.deepEqual(highlighted(text, criticismPattern), [expected]);

for (const [text, phrase, expected] of [
  ['They dismiss from office.', dismissPattern, []],
  ['She was dismissed. From her post we heard nothing.', dismissPattern, []],
  ['They criticized him. For that reason, he left.', 'criticize A for B', []],
  ['He was blamed for the crash.', 'blame A for B', ['blamed for the crash']],
  ['They blamed him for the crash, and he apologized.', 'blame A for B', ['blamed him for the crash']],
  ['They rebuked him for being so rude.', 'rebuke A for B', ['rebuked him for being so rude']],
  ['They blamed him for the crash so he left.', 'blame A for B', ['blamed him for the crash']],
  ['It was a punch in the gut.', 'A punch in the gut', ['a punch in the gut']],
  ['They chose plan B.', 'plan B', ['plan B']],
]) assert.deepEqual(highlighted(text, phrase), expected, `${phrase}: ${text}`);
console.log('PASS: someone·A/B 문형·목적어 생략 수동태·두 자료 23개 대사·구두점/접속사 오탐 방지');


const impactPattern = 'have an impact on / have an effect on';
for (const [text, phrase, expected] of [
  ['It will have a significant impact on sales.', impactPattern, ['have a significant impact on']],
  ['It has a significant effect on sleep.', impactPattern, ['has a significant effect on']],
  ['It had an enormous impact on us.', impactPattern, ['had an enormous impact on']],
  ['It has an effect on sleep.', 'have a effect on', ['has an effect on']],
  ['An apple fell.', 'a apple', ['An apple']],
  ['A book fell.', 'an book', ['A book']],
  ['It has the impact on sales.', impactPattern, []],
  ['It has impact on sales.', impactPattern, []],
  ['It has a significant impact. On sales we disagree.', impactPattern, []],
  ['It has a significant impact and effect on sales.', impactPattern, []],
  ['Another book fell.', 'a book', []],
]) assert.deepEqual(highlighted(text, phrase), expected, `${phrase}: ${text}`);
console.log('PASS: a/an 양방향 교체·수식어 삽입·동사 변화·대소문자·관사 및 문장 경계 오탐 방지');

const contributionPattern = 'make a contribution to';
for (const [text, expected] of [
  ['The goalkeeper. He made a huge contribution to our victory.', ['made a huge contribution to']],
  ['Yes, even small actions can make a positive contribution to a cleaner planet.', ['make a positive contribution to']],
  ['Dr. Lee made a substantial contribution to the data analysis.', ['made a substantial contribution to']],
  ['True, but she’s already made a valuable contribution to the team.', ['made a valuable contribution to']],
  ['We make a contribution to the project.', ['make a contribution to']],
  ['We make a positive. Contribution to the project matters.', []],
  ['We make a positive, contribution to the project.', []],
  ['We make a positive contribution. To the project we go.', []],
  ['We make a positive decision about a contribution to the project.', []],
  ['We make a positive contribution for the project.', []],
]) assert.deepEqual(highlighted(text, contributionPattern), expected, text);
console.log('PASS: contribution 수식어·동사 변화·원문 보존·문장 경계 및 다른 구문 오탐 방지');
