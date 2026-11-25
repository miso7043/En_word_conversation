import { useLayoutEffect, useRef, useState } from 'react';

interface Props {
  text: string;
  sentences: string[];
  selected: number[];
  changeText: (text: string) => void;
  changeSelection: (index: number, checked: boolean) => void;
}

// 입력창과 같은 폭·서체의 숨겨진 사본에서 자동 줄맞춤 후 문장 위치를 구한다.
export function SentenceSelectionInput({ text, sentences, selected, changeText, changeSelection }: Props) {
  const input = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<{ top: number; indices: number[] }[]>([]);
  const [scrollTop, setScrollTop] = useState(0);
  let cursor = 0;
  const parts = sentences.map((sentence, index) => {
    const start = text.indexOf(sentence, cursor);
    const prefix = text.slice(cursor, start);
    cursor = start + sentence.length;
    return <span key={index}>{prefix}<span data-sentence-index={index}>{sentence}</span></span>;
  });

  useLayoutEffect(() => {
    const textarea = input.current;
    const copy = mirror.current;
    if (!textarea || !copy) return;
    function measure() {
      if (!textarea || !copy) return;
      copy.style.width = `${textarea.clientWidth}px`;
      const origin = copy.getBoundingClientRect().top;
      const next: { top: number; indices: number[] }[] = [];
      copy.querySelectorAll<HTMLElement>('[data-sentence-index]').forEach(span => {
        const rect = span.getClientRects()[0];
        if (!rect) return;
        const top = rect.top - origin;
        const last = next[next.length - 1];
        const index = Number(span.dataset.sentenceIndex);
        if (last && Math.abs(last.top - top) < 1) last.indices.push(index);
        else next.push({ top, indices: [index] });
      });
      setRows(next);
      setScrollTop(textarea.scrollTop);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(textarea);
    let mounted = true;
    void document.fonts.ready.then(() => { if (mounted) measure(); });
    return () => { mounted = false; observer.disconnect(); };
  }, [text]);

  return (
    <>
      <p id="sentence-selection-help" className="mb-2 text-sm text-slate-300">왼쪽 체크박스로 문장을 선택하면 선택한 문장만 순서대로 반복합니다.</p>
      <div className="sentence-editor">
        <div className="sentence-selection-gutter" role="group" aria-label="문장 선택">
          <div style={{ transform: `translateY(${-scrollTop}px)` }}>
            {rows.map(row => (
              <div className="sentence-selection-row" key={row.indices[0]} style={{ top: row.top }}>
                {row.indices.map(index => (
                  <label key={index} title={`${index + 1}번 문장: ${sentences[index]}`}>
                    <input type="checkbox" aria-label={`${index + 1}번 문장 선택: ${sentences[index]}`}
                      checked={selected.includes(index)} onChange={event => changeSelection(index, event.target.checked)} />
                  </label>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="sentence-editor-body">
          <textarea ref={input} id="sentence-reader-input" lang="en" spellCheck={false} rows={12}
            aria-describedby="sentence-selection-help" value={text} onChange={event => changeText(event.target.value)}
            onScroll={event => setScrollTop(event.currentTarget.scrollTop)} />
          <div ref={mirror} className="sentence-editor-mirror" aria-hidden="true">{parts}{text.slice(cursor)}{'\u200b'}</div>
        </div>
      </div>
    </>
  );
}
