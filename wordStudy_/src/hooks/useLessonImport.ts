import type { LessonCategory } from '../../shared/lesson-category';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { api } from '../api';
import type { ImportResult } from '../types';
import type { ImportResponse } from '../../shared/import';
import type { ImportUpdatePrompt } from '../components/ImportUpdateDialog';

const emptyImport = (): ImportResult => ({ added: [], updated: [], unchanged: [], skipped: [], failed: [] });
export function useLessonImport({ reload, pending, setStatus, owner }: {
  owner?: string;
  reload: () => Promise<number>; pending: RefObject<Promise<unknown>>; setStatus: (status: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [updatePrompt, setUpdatePrompt] = useState<ImportUpdatePrompt | null>(null);
  const activeOwner = useRef(owner); activeOwner.current = owner;
  useEffect(() => { answer.current?.(false); answer.current = null; setUpdatePrompt(null); setImportResult(null); setBusy(false); }, [owner]);
  const answer = useRef<((update: boolean) => void) | null>(null);
  useEffect(() => () => { answer.current?.(false); answer.current = null; }, []);
  function resolveUpdate(update: boolean) {
    answer.current?.(update);
    answer.current = null;
    setUpdatePrompt(null);
  }
  function askUpdate(prompt: ImportUpdatePrompt) {
    return new Promise<boolean>(resolve => { answer.current = resolve; setUpdatePrompt(prompt); });
  }
  async function importFiles(files: FileList | File[] | null, folder = false, category: LessonCategory = 'word') {
    if (!owner || activeOwner.current !== owner) return;
    const json = Array.from(files ?? []).filter(file => /\.json$/i.test(file.name));
    if (!json.length) {
      if (folder && files?.length) setImportResult(emptyImport());
      return;
    }
    setBusy(true);
    setStatus('JSON 자료를 가져오는 중입니다.');
    const result: ImportResult = emptyImport();
    const duplicates = new Set(json.filter((file, i) => json.some((other, j) => i !== j && file.name === other.name)).map(file => file.name));
    await pending.current;
    for (const file of json) {
      if (activeOwner.current !== owner) return;
      const label = folder ? file.webkitRelativePath || file.name : file.name;
      if (duplicates.has(file.name)) {
        result.failed.push(`${label} · 같은 파일명 충돌`);
        continue;
      }
      try {
        if (file.size > 3 * 1024 * 1024) throw new Error('JSON은 3MB 이하로 등록하세요.');
        const data = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
        if (activeOwner.current !== owner) return;
        const payload = { name: file.name, modified: file.lastModified, data, category, policy: 'update' };
        let response = await api<ImportResponse>('my-lessons', 'POST', payload, owner);
        if (response.status === 'confirmation_required') {
          const update = await askUpdate({ fileName: label, title: response.existing.title, existingId: response.id });
          if (activeOwner.current !== owner) return;
          if (!update) { result.skipped.push(label); continue; }
          response = await api<ImportResponse>('my-lessons', 'POST', {
            ...payload, confirmation: { id: response.existing.id, revision: response.existing.revision, category: response.existing.category },
          }, owner);
          if (response.status === 'confirmation_required') throw new Error('자료가 변경되었습니다. 파일을 다시 등록해 확인하세요.');
        }
        result[response.status].push(label);

      } catch (error) {
        result.failed.push(`${label} · ${error instanceof Error ? error.message : '등록 실패'}`);
      }
    }
    if (activeOwner.current !== owner) return;
    try {
      if (result.added.length || result.updated.length) await reload();
      setStatus(result.failed.length ? `가져오지 못한 파일 · ${result.failed.join(', ')}`
        : result.added.length || result.updated.length ? `새 등록 ${result.added.length}개 · 업데이트 ${result.updated.length}개` : '');
    } catch {
      setStatus('가져온 뒤 목록을 다시 읽지 못했습니다. 페이지를 새로고침하세요.');
    } finally {
      setBusy(false);
      if (activeOwner.current === owner) setImportResult(result);
    }
  }

  return { busy, setBusy, importResult, setImportResult, importFiles, updatePrompt, resolveUpdate };
}
