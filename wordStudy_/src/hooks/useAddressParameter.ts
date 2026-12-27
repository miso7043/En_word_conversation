import { useEffect, useState } from 'react';

// 화면 선택을 URL과 함께 저장해 새로고침과 뒤로/앞으로 이동에서 복원한다.
export function useAddressParameter<T extends string>(name: string, choices: readonly T[]) {
  const [value, setValue] = useState<T>(choices[0]);
  useEffect(() => {
    function restore() {
      const candidate = new URL(location.href).searchParams.get(name) as T;
      setValue(choices.includes(candidate) ? candidate : choices[0]);
    }
    restore();
    window.addEventListener('popstate', restore);
    window.addEventListener('study-navigation', restore);
    return () => {
      window.removeEventListener('popstate', restore);
      window.removeEventListener('study-navigation', restore);
    };
  }, [name]);
  function change(next: T) {
    const url = new URL(location.href);
    if (next) url.searchParams.set(name, next);
    else url.searchParams.delete(name);
    if (url.href !== location.href) history.pushState(history.state, '', url);
    window.dispatchEvent(new Event('study-navigation'));
  }
  return [value, change] as const;
}
