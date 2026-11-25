import { useEffect, useRef } from 'react';

export type ImportUpdatePrompt = { fileName: string; title: string; existingId: string };
export function ImportUpdateDialog({ prompt, resolve }: { prompt: ImportUpdatePrompt | null; resolve: (update: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (prompt && !dialog.current?.open) dialog.current?.showModal(); }, [prompt]);
  if (!prompt) return null;
  return <dialog ref={dialog} role="alertdialog" aria-labelledby="import-update-title" aria-describedby="import-update-description"
    className="m-auto max-h-[85dvh] overflow-y-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-edge bg-panel p-6 text-slate-100 backdrop:bg-black/60"
    onCancel={event => { event.preventDefault(); resolve(false); }}>
    <h2 id="import-update-title" className="mb-4 text-xl font-semibold">기존 자료를 업데이트할까요?</h2>
    <div id="import-update-description" className="space-y-3 break-words">
      <p><strong>{prompt.title}</strong> 자료가 이미 등록되어 있고 내용이 변경되었습니다.</p>
      <p className="text-sm text-slate-300">등록 파일: {prompt.fileName}<br />기존 자료: {prompt.existingId}</p>
      <p>업데이트하면 기존 자료의 내용을 수정합니다. 학습 횟수·암기 상태는 유지하고 진도는 새 문장에 맞춥니다.</p>
    </div>
    <div className="mt-5 flex justify-end gap-3">
      <button type="button" autoFocus className="control border border-edge" onClick={() => resolve(false)}>건너뛰기</button>
      <button type="button" className="control bg-accent text-slate-950" onClick={() => resolve(true)}>업데이트</button>
    </div>
  </dialog>;
}
