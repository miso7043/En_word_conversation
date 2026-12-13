export function AdminConfigNotice({ error, loading, retry }: {
  error: string; loading: boolean; retry: () => Promise<void>;
}) {
  if (!error && !loading) return null;
  return <div className="mx-auto max-w-6xl px-4 py-2">
    {error ? <p role="alert">{error}</p> : <p role="status">관리자 설정을 확인하고 있습니다.</p>}
    {error && <button type="button" className="control mt-2 border border-edge" disabled={loading}
      onClick={() => void retry()}>관리자 설정 다시 시도</button>}
  </div>;
}
