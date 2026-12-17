export type ExpressionLine = { speaker: 'A' | 'B'; en: string; ko: string };
export type ExpressionDialogue = { id: string; title: string; lines: ExpressionLine[] };
export type Expression = {
  id: string; number: number; title: string; awkward: string; natural: string; why: string;
  dialogues: ExpressionDialogue[]; version: string;
};
export type ExpressionTopic = { id: string; title: string; items: Expression[] };

// 화면 재생과 학습 완료 판정은 같은 영어 목록을 사용한다. 해석·조작 문구는 제외한다.
export function expressionSpeech(item: Expression): { en: string; key: string }[] {
  const texts = [
    `${item.number}. ${item.title}`, `Awkward. ${item.awkward}`,
    `Natural. ${item.natural.replaceAll(' / ', ' or ')}`, `Why. ${item.why}`,
    ...item.dialogues.flatMap(dialogue => [dialogue.title, ...dialogue.lines.map(line => line.en)]),
  ];
  return texts.map((en, index) => ({ en, key: `${item.id}:${item.version}:${index}` }));
}
