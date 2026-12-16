export type ConversationTarget = { group: number; start: number; end: number };
export type RepeatStep = { index: number; voice: 'keep' | 'line' | 'conversation' };

// 음성 이벤트나 React 상태를 변경하지 않고 반복 구간의 다음 위치만 결정한다.
export function repeatStep(index: number, line: number | null, conversation: ConversationTarget | null): RepeatStep | null {
  if (conversation) return index + 1 < conversation.end
    ? { index: index + 1, voice: 'keep' }
    : { index: conversation.start, voice: 'conversation' };
  return line === index ? { index, voice: 'line' } : null;
}

// 화면 재생 순서와 문장 반복 횟수만 결정한다. 학습 집계는 사용자별 문장 완료 누적에서 처리한다.
export function sequentialStep(index: number, repeats: number, limit: number) {
  repeats++;
  return repeats < limit ? { index, repeats } : { index: index + 1, repeats: 0 };
}
