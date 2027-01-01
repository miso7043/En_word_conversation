import { createPortal } from 'react-dom';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

export type IconName = 'login' | 'logout' | 'brain' | 'chart' | 'repeat' | 'play' | 'pause' | 'stop' | 'next' | 'up' | 'down' | 'settings' | 'list' | 'news' | 'quote' | 'link' | 'chat' | 'read' | 'patterns' | 'close' | 'collapse' | 'expand';
export function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, ReactNode> = {
    login: <path d="M14 3h6v18h-6M3 12h12m-5-5 5 5-5 5" />,
    logout: <path d="M10 3H4v18h6m1-9h10m-5-5 5 5-5 5" />,
    chart: <><path d="M3 3v18h18M7 17v-5M12 17V7M17 17V4" /></>,
    brain: <><path d="M12 5c-3-5-8-1-7 2-4 1-4 7-1 8-1 5 5 8 8 4 3 4 9 1 8-4 3-1 3-7-1-8 1-3-4-7-7-2Zm0 0v14M5 7l3 2M4 15l4-2M19 7l-3 2M20 15l-4-2" /></>,
    repeat: <><path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3" /></>,
    play: <path d="m8 5 11 7-11 7Z" fill="currentColor" stroke="none" />,
    pause: <><path d="M8 5v14M16 5v14" strokeWidth="4" /></>,
    stop: <rect x="5" y="5" width="14" height="14" rx="1" fill="currentColor" stroke="none" />,
    next: <><path d="m3 5 9 7-9 7Zm9 0 9 7-9 7Z" fill="currentColor" stroke="none" /></>,
    up: <path d="M12 20V4m-7 7 7-7 7 7" />,
    down: <path d="M12 4v16m-7-7 7 7 7-7" />,
    settings: <><path d="m9 3-1 3-3 1-2 3 2 2-1 3 3 2 3-1 2 3 3-1 1-3 3-1 1-3-3-2V6l-3-2-2 2Z" /><circle cx="11" cy="11" r="3" /></>,
    list: <><path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1" /></>,
    news: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 8h4v4H7zM15 8h2M15 12h2M7 16h10" /></>,
    quote: <><path d="M4 7h6v6H4zM14 7h6v6h-6zM10 13c0 4-2 5-5 5M20 13c0 4-2 5-5 5" /></>,
    link: <><path d="m10 13 4-4M8 15l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M13 18a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-1 1" /></>,
    chat: <><path d="M21 11a8 8 0 0 1-8 8H8l-5 3V11a9 9 0 0 1 18 0Z" /><path d="M7 9h10M7 13h7" /></>,
    read: <><path d="M12 5v16M12 5C9 3 5 3 2 5v15c3-2 7-2 10 1 3-3 7-3 10-1V5c-3-2-7-2-10 0Z" /></>,
    patterns: <><path d="M4 5h6v6H4zM15 4h5M15 8h5M4 17h6M10 17h5m-3-3 3 3-3 3M19 14v6" /></>,
    collapse: <path d="m15 5-7 7 7 7" />,
    expand: <path d="m9 5 7 7-7 7" />,
    close: <path d="m6 6 12 12M6 18 18 6" />,
  };
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}

const ToastContext = createContext<(message: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [toast, setToast] = useState<{ message: string; sequence: number; target: Element } | null>(null);
  const notify = useCallback((message: string) => setToast(previous => ({ message, sequence: (previous?.sequence ?? 0) + 1, target: document.querySelector('dialog[open]') ?? document.body })), []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);
  return <ToastContext.Provider value={notify}>{children}{mounted && createPortal(<div className="setting-toast" role="status" aria-live="polite" aria-atomic="true">{toast && <span key={toast.sequence}>{toast.message}</span>}</div>, toast?.target ?? document.body)}</ToastContext.Provider>;
}
