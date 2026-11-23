import { useState, type RefObject } from 'react';
import { api } from '../api';
import type { ImportResult } from '../types';

const emptyImport = (): ImportResult => ({ added: [], updated: [], unchanged: [], skipped: [], failed: [] });
export function useLessonImport({ reload, pending, setStatus }: {
  reload: () => Promise<number>; pending: RefObject<Promise<unknown>>; setStatus: (status: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const policy = 'update';
  async function importFiles(files: FileList | null, folder = false) {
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
      const label = folder ? file.webkitRelativePath || file.name : file.name;
      if (duplicates.has(file.name)) {
        result.failed.push(`${label} · 같은 파일명 충돌`);
        continue;
      }
      try {
        const data = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
        const response = await api<{ status: 'added' | 'updated' | 'unchanged' | 'skipped' }>('import', 'POST', {
          name: file.name, modified: file.lastModified, data, policy,
        });
        result[response.status].push(label);

      } catch {
        result.failed.push(label);
      }
    }
    try {
      if (result.added.length || result.updated.length) await reload();
      setStatus(result.failed.length ? `가져오지 못한 파일 · ${result.failed.join(', ')}`
        : result.added.length ? `${result.added.length}개 자료를 저장했습니다.` : '');
    } catch {
      setStatus('가져온 뒤 목록을 다시 읽지 못했습니다. 페이지를 새로고침하세요.');
    } finally {
      setBusy(false);
      setImportResult(result);
    }
  }

  return { busy, setBusy, importResult, setImportResult, importFiles };
}
