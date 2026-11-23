import { useEffect, useRef } from 'react';
import type { ImportResult } from '../types';

export function ImportSummary({ result, close }: { result: ImportResult; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <dialog ref={dialog} onClose={close} aria-labelledby="import-title"
      className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-edge bg-panel p-6 text-slate-100 backdrop:bg-black/60">
      <h2 id="import-title" className="mb-5 text-xl font-bold">폴더 가져오기 결과</h2>
      {([
        ['새로 등록한 파일', result.added],
        ['갱신한 파일', result.updated],
        ['변경 없는 파일', result.unchanged],
        ['기존에 있어 건너뛴 파일', result.skipped],
        ['가져오지 못한 파일', result.failed],
      ] as const).map(([title, files]) => (
        <section key={title} className="mb-5">
          <h3 className="mb-2 font-semibold">{title} ({files.length}개)</h3>
          {files.length ? <ul className="list-disc space-y-1 pl-5 text-sm text-slate-300">
            {files.map((name, index) => <li className="break-all" key={index}>{name}</li>)}
          </ul> : <p className="text-sm text-slate-400">없음</p>}
        </section>
      ))}
      <form method="dialog" className="flex justify-end">
        <button autoFocus className="control bg-accent text-slate-950">확인</button>
      </form>
    </dialog>
  );
}
