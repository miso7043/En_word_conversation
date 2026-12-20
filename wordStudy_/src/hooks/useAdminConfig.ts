import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { User } from '../types';

// 설정 조회 실패와 목록 조회 상태를 분리하고 이전 계정의 늦은 응답을 버린다.
export function useAdminConfig(user: User | null, authReady: boolean) {
  const scope = authReady && user ? user.sub : '';
  const generation = useRef(0);
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const [result, setResult] = useState({ scope: '', canImport: false, canManageNews: false, loading: false, error: '' });
  const retry = useCallback(async () => {
    const request = ++generation.current;
    if (!scope) { setResult({ scope, canImport: false, canManageNews: false, loading: false, error: '' }); return; }
    setResult({ scope, canImport: false, canManageNews: false, loading: true, error: '' });
    try {
      const config = await api<{ canImport: boolean; canManageNews: boolean }>('config');
      if (request === generation.current && currentScope.current === scope) {
        setResult({ scope, canImport: config.canImport, canManageNews: config.canManageNews, loading: false, error: '' });
      }
    } catch {
      if (request === generation.current && currentScope.current === scope) {
        setResult({ scope, canImport: false, canManageNews: false, loading: false, error: '자료 관리 설정을 불러오지 못했습니다. 서버 연결을 확인한 뒤 다시 시도하세요.' });
      }
    }
  }, [scope, user?.admin]);
  useEffect(() => {
    void retry();
    return () => { generation.current++; };
  }, [retry]);
  const active = !!scope && result.scope === scope;
  return { canImport: active && result.canImport, canManageNews: active && result.canManageNews, configLoading: active && result.loading,
    configError: active ? result.error : '', retryConfig: retry };
}
