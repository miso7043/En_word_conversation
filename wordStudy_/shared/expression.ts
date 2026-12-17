export type ExpressionLine = { speaker: 'A' | 'B'; en: string; ko: string };
export type ExpressionDialogue = { id: string; title: string; lines: ExpressionLine[] };
export type Expression = {
  id: string; number: number; title: string; awkward: string; natural: string; why: string;
  dialogues: ExpressionDialogue[]; version: string;
};
export type ExpressionTopic = { id: string; title: string; items: Expression[] };

export type ExpressionSpeech = { en: string; key: string; dialogueId?: string; speaker?: 'A' | 'B' };

// 화자 정보를 음성 엔진까지 전달하되 영어 목록·키·학습 완료 구간은 유지한다.
export function expressionSpeech(item: Expression): ExpressionSpeech[] {
  const segments: Omit<ExpressionSpeech, 'key'>[] = [
    { en: `${item.number}. ${item.title}` }, { en: `Awkward. ${item.awkward}` },
    { en: `Natural. ${item.natural.replaceAll(' / ', ' or ')}` }, { en: `Why. ${item.why}` },
    ...item.dialogues.flatMap(dialogue => [
      { en: dialogue.title },
      ...dialogue.lines.map(line => ({ en: line.en, dialogueId: dialogue.id, speaker: line.speaker })),
    ]),
  ];
  return segments.map((segment, index) => ({ ...segment, key: `${item.id}:${item.version}:${index}` }));
}
