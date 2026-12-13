export type ConversationTarget = { group: number; start: number; end: number };
export type RepeatStep = { index: number; voice: 'keep' | 'line' | 'conversation' };

// 음성 이벤트나 React 상태를 변경하지 않고 반복 구간의 다음 위치만 결정한다.
export function repeatStep(index: number, line: number | null, conversation: ConversationTarget | null): RepeatStep | null {
  if (conversation) return index + 1 < conversation.end
    ? { index: index + 1, voice: 'keep' }
    : { index: conversation.start, voice: 'conversation' };
  return line === index ? { index, voice: 'line' } : null;
}

export function sequentialStep(index: number, repeats: number, limit: number, coverage: number | null, length: number) {
  repeats++;
  if (repeats < limit) return { index, repeats, coverage, studied: false };
  const covered = coverage === index ? index + 1 : coverage;
  const studied = coverage === index && covered === length;
  return { index: index + 1, repeats: 0, coverage: studied ? null : covered, studied };
}
