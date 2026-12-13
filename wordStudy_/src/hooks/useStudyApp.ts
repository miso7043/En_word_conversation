import { useAdminConfig } from './useAdminConfig';
import { useEffect, useRef, useState } from 'react';
import type { Lesson } from '../../shared/lesson';
import type { User, StudyPage, PlaybackOrder, SelectionModifiers, InitialStudyData } from '../types';
import { api, setCsrfToken } from '../api';
import { useToast } from '../ui';
import { useSettings } from '../study';
import { nextPlaylistLesson, selectedPlaylist, updateSelection } from '../playlist';
import { readStored, writeStored, bookmark, restore, type Bookmark } from '../storage';
import { useLessonImport } from './useLessonImport';

function pageFromAddress(): StudyPage {
  const tab = new URL(location.href).searchParams.get('tab');
  return tab === 'news' || tab === 'sentences' ? tab : 'dialogues';
}

export function useStudyApp(initial: InitialStudyData = {}) {
  const notify = useToast();
  const administration = initial.administration === true;
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [settings, changeSettings] = useSettings();
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  useEffect(() => {
    setSidebarCollapsed(readStored<boolean>('sidebar-collapsed-v1', false) === true);
    setOrder(readStored<string>('playlist-order-v1', 'reverse') === 'forward' ? 'forward' : 'reverse');
    setPreferencesReady(true);
  }, []);
  useEffect(() => { if (preferencesReady) writeStored('sidebar-collapsed-v1', sidebarCollapsed); }, [sidebarCollapsed, preferencesReady]);
  const [order, setOrder] = useState<PlaybackOrder>('reverse');
  const scope = user?.sub ?? 'anonymous';
  const [page, setPage] = useState<StudyPage>(initial.page ?? 'dialogues');
  useEffect(() => {
    const changed = () => { setAutoPlay(false); setPage(pageFromAddress()); setSelectedId(new URL(location.href).searchParams.get('lesson') ?? ''); };
    window.addEventListener('popstate', changed);
    return () => window.removeEventListener('popstate', changed);
  }, []);
  function changePage(value: StudyPage) {
    if (value === page) return;
    const url = new URL(location.href);
    if (value === 'dialogues') url.searchParams.delete('tab');
    else url.searchParams.set('tab', value);
    url.searchParams.delete('article');
    url.searchParams.delete('lesson');
    history.pushState(null, '', url);
    setAutoPlay(false);
    setPage(value);
  }
  const [lessons, setLessons] = useState<Lesson[]>(initial.lessons ?? []);
  const orderedLessons = user?.admin ? [...lessons].sort((a, b) => Number(!!a.memorized) - Number(!!b.memorized)) : lessons;
  const [lessonSearch, setLessonSearch] = useState('');
  const searchTerm = lessonSearch.trim().toLocaleLowerCase();
  const visibleLessons = orderedLessons.filter(lesson => lesson.title.toLocaleLowerCase().includes(searchTerm));
  const [memorizedPending, setMemorizedPending] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState(initial.lessonId ?? '');
  const [session, setSession] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const selectionAnchor = useRef<string | null>(null);
  const [status, setStatus] = useState(initial.administration ? '' : initial.lessons ? (initial.lessons.length ? '' : '등록된 대화가 없습니다.') : '대화 목록을 불러오는 중입니다.');
  const [progressError, setProgressError] = useState('');
  const config = useAdminConfig(user, authReady);
  const pending = useRef<Promise<unknown>>(Promise.resolve());
  const positions = useRef(new Map<string, number>());
  const currentScope = useRef(scope); currentScope.current = scope;
  const selected = lessons.find(lesson => lesson.id === selectedId) ?? lessons[0];
  const playlist = selectedPlaylist(orderedLessons, checkedIds, order);
  const allChecked = visibleLessons.length > 0 && visibleLessons.every(lesson => checkedIds.has(lesson.id));
  useEffect(() => { if (authReady) writeStored(`selection-v1:${scope}`, [...checkedIds]); }, [checkedIds]);
  useEffect(() => { if (preferencesReady) writeStored('playlist-order-v1', order); }, [order, preferencesReady]);

  function checkLesson(id: string, event: SelectionModifiers) {
    const anchor = selectionAnchor.current;
    const next = updateSelection(visibleLessons.map(lesson => lesson.id), checkedIds,
      id, anchor, event.shiftKey, event.ctrlKey || event.metaKey);
    setCheckedIds(next);
    notify(`재생할 자료 ${next.size}개 선택`);
    if (!event.shiftKey || anchor === null) selectionAnchor.current = id;
  }

  function selectLesson(id: string) {
    setAutoPlay(false);
    setSelectedId(id); changeSettings({ ...settings, role: '' });
    const url = new URL(location.href);
    url.searchParams.set('lesson', id);
    history.pushState(null, '', url);
  }

  function startSelected() {
    const bottom = playlist[0];
    if (!bottom) return false;
    if (bottom.id !== selected?.id) changeSettings({ ...settings, role: '' });
    setSelectedId(bottom.id);
    setAutoPlay(true);
    setSession(value => value + 1);
    return true;
  }

  function playPreviousLesson() {
    if (!selected) return;
    const previous = nextPlaylistLesson(playlist, selected, repeat);
    if (!previous) {
      setAutoPlay(false);
      return;
    }
    if (previous.id !== selected.id) changeSettings({ ...settings, role: '' });
    setSelectedId(previous.id);
    setSession(value => value + 1);
    setAutoPlay(true);
  }

  function recordCompletion(id: string) {
    if (!user?.admin) return;
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
    const eventId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    void api<{ studyCount: number }>('study-completions', 'POST', { id, eventId }).then(result => {
      setLessons(items => items.map(item => item.id === id ? { ...item, studyCount: Math.max(item.studyCount ?? 0, result.studyCount) } : item));
    }).catch(() => setProgressError('학습 횟수를 저장하지 못했습니다. 서버 연결을 확인하세요.'));
  }

  async function toggleMemorized(id: string, memorized: boolean) {
    if (!user?.admin) return;
    setMemorizedPending(items => new Set(items).add(id));
    try {
      const result = await api<{ memorized: boolean }>('memorized', 'PUT', { id, memorized });
      setLessons(items => items.map(item => item.id === id ? { ...item, memorized: result.memorized } : item));
      setProgressError('');
    } catch {
      setProgressError('암기 상태를 저장하지 못했습니다. 서버 연결을 확인하세요.');
    } finally {
      setMemorizedPending(items => { const next = new Set(items); next.delete(id); return next; });
    }
  }

  async function deleteLesson(lesson: Lesson) {
    await api(`lessons/${encodeURIComponent(lesson.id)}`, 'DELETE', { expectedRevision: lesson.revision ?? '' });
    positions.current.delete(lesson.id);
    setLessons(items => items.filter(item => item.id !== lesson.id));
    setCheckedIds(items => { const next = new Set(items); next.delete(lesson.id); return next; });
    setSelectedId(id => id === lesson.id ? '' : id);
    setAutoPlay(false);
    setSession(value => value + 1);
  }

  async function reload() {
    await pending.current;
    const data = await api<Lesson[]>('lessons');
    if (currentScope.current !== scope) return 0;
    if (!user) {
      const saved = readStored<Record<string, Bookmark>>(`progress-v1:${scope}`, {});
      for (const lesson of data) lesson.position = restore(lesson, saved?.[lesson.id]);
    }
    positions.current.clear();
    setLessons(data);
    const stored = readStored<unknown>(`selection-v1:${scope}`, []);
    setCheckedIds(new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string' && data.some(item => item.id === id)) : []));
    setSession(value => value + 1);
    return data.length;
  }

  useEffect(() => {
    void api<{ enabled: boolean; user: User | null }>('auth/session').then(data => {
      setCsrfToken(data.user?.csrf ?? ''); setUser(data.user); setAuthEnabled(data.enabled); setAuthReady(true);
    }).catch(() => { setAuthReady(true); setStatus('인증 상태를 확인할 수 없습니다. 서버 연결을 확인하세요.'); });
  }, []);
  useEffect(() => {
    if (!authReady || (administration && !user?.admin)) return;
    void reload().then(count => setStatus(count ? '' : '등록된 대화가 없습니다.'))
      .catch(() => setStatus('대화 목록을 불러올 수 없습니다. 서버 상태를 확인하세요.'));
  }, [authReady, scope]);

  function save(id: string, position: number) {
    positions.current.set(id, position);
    const lesson = lessons.find(item => item.id === id);
    const saved = readStored<Record<string, Bookmark>>(`progress-v1:${scope}`, {});
    if (lesson) writeStored(`progress-v1:${scope}`, { ...saved, [id]: bookmark(lesson, position) });
    if (!user || !lesson) return;
    const sub = user.sub;
    pending.current = pending.current.then(async () => {
      if (currentScope.current !== sub) return;
      await api('progress', 'PUT', { id, position });
      setProgressError('');
    }).catch(() => setProgressError('학습 위치를 저장하지 못했습니다. 서버 연결을 확인하세요.'));
  }

  const imports = useLessonImport({ reload, pending, setStatus });
  function checkAll(checked: boolean) {
    selectionAnchor.current = null;
    setCheckedIds(items => {
      const next = new Set(items);
      for (const lesson of visibleLessons) {
        if (checked) next.add(lesson.id);
        else next.delete(lesson.id);
      }
      return next;
    });
    notify(checked ? '표시된 자료 선택' : '표시된 자료 선택 해제');
  }
  return {
    administration, user, authReady, authEnabled, settings, changeSettings,
    sidebarCollapsed, setSidebarCollapsed, order, setOrder, page, setPage: changePage,
    lessons, orderedLessons, visibleLessons, lessonSearch, setLessonSearch, memorizedPending, selected, session, autoPlay, setAutoPlay,
    repeat, setRepeat, checkedIds, playlist, allChecked, status, setStatus, progressError, ...config,
    positions, checkLesson, checkAll, selectLesson, startSelected, playPreviousLesson,
    recordCompletion, toggleMemorized, deleteLesson, reload, save, ...imports,
  };
}
