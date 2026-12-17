import { createHash } from 'node:crypto';
import raw from '../data/expressions.json' with { type: 'json' };
import type { ExpressionTopic } from '../shared/expression.ts';

// 저장소 자료를 공개 스냅샷으로 제공한다. 변경된 자료는 새로운 완료 버전으로 검증한다.
const topics: ExpressionTopic[] = raw.map(topic => ({
  ...topic,
  items: topic.items.map(item => ({
    ...item,
    dialogues: item.dialogues.map(dialogue => ({
      ...dialogue, lines: dialogue.lines.map(line => {
        if (line.speaker !== 'A' && line.speaker !== 'B') throw new Error('표현 대화의 화자가 올바르지 않습니다.');
        return { ...line, speaker: line.speaker };
      }),
    })),
    version: createHash('sha256').update(JSON.stringify(item)).digest('hex'),
  })),
}));
export function listExpressions(): ExpressionTopic[] { return topics; }
