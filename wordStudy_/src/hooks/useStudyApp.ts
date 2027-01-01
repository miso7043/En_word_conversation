import { classifyLesson } from '../../shared/lesson-category';
import { restoreLessonSelection, saveLessonSelection } from '../lesson-navigation';
import { orderMemoryGroups } from '../../shared/dashboard';
import { useLearningRecords } from './useLearningRecords';
import { useAdminConfig } from './useAdminConfig';
import { useEffect, useRef, useState } from 'react';
import type { Lesson } from '../../shared/lesson';
import type { User, StudyPage, PlaybackOrder, SelectionModifiers, InitialStudyData } from '../types';
import { api, setCsrfToken } from '../api';
import { useToast } from '../ui';
import { useSettings } from '../study';
import { nextPlaylistLesson, selectedPlaylist, updateSelection } from '../playlist';
import { readStored, writeStored, readSelection, writeSelection, bookmark, restore, type Bookmark } from '../storage';
import { adoptLegacyBrowserRecords } from '../legacy-browser';
import { appBaseUrl } from '../basePath';
import { useLessonImport } from './useLessonImport';

function pageFromAddress(): StudyPage {
  const tab = new URL(location.href).searchParams.get('tab');
  return tab === 'collocations' || tab === 'dashboard' || tab === 'news' || tab === 'sentences' || tab === 'verb-patterns' || tab === 'expressions' ? tab : 'dialogues';
}

export function useStudyApp(initial: InitialStudyData = {}) {
  const notify = useToast();
  const administration = initial.administration === true;
  const [user, setUser] = useState<User | null>(null);
  const learning = useLearningRecords(user);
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
  const lessonNavigation = useRef(initial.lessonId ?? '');
  const [page, setPage] = useState<StudyPage>(initial.page ?? 'dialogues');
  useEffect(() => {
    if (administration) return;
    const explicitLesson = new URL(location.href).searchParams.has('lesson') || !!initial.lessonId;
    const restored = restoreLessonSelection(initial.lessonId); lessonNavigation.current = page === 'collocations' && !explicitLesson ? '' : restored; setSelectedId(restored);
    setNavigationReady(true);
    const changed = () => { setAutoPlay(false); playlistSnapshot.current = null; setPage(pageFromAddress()); const restored = restoreLessonSelection('', true); lessonNavigation.current = restored; setSelectedId(restored); };
    window.addEventListener('popstate', changed);
    return () => window.removeEventListener('popstate', changed);
  }, []);
  function changePage(value: StudyPage) {
    if (value === page) return;
    const url = new URL(location.href);
    if (value === 'dialogues') url.searchParams.delete('tab');
    else url.searchParams.set('tab', value);
    url.searchParams.delete('article');
    url.searchParams.delete('material');
    url.searchParams.delete('lesson');
    url.searchParams.delete('view');
    url.searchParams.delete('dashboardKind');
    saveLessonSelection(selectedId, true, url);
    window.dispatchEvent(new Event('study-navigation'));
    playlistSnapshot.current=null;
    setAutoPlay(false);
    setPage(value);
    lessonNavigation.current = ''; setSelectedId(''); setLessonSearch(''); setSession(value => value + 1);
  }
  const [lessonsReady,setLessonsReady]=useState(false);
  const [lessons, setLessons] = useState<Lesson[]>(initial.lessons ?? []);
  const categoryLessons = lessons.filter(lesson => administration || (page !== 'dialogues' && page !== 'collocations') || (lesson.category ?? classifyLesson(lesson.title, lesson.description)) === (page === 'collocations' ? 'collocation' : 'word'));
  const orderedLessons = orderMemoryGroups(categoryLessons.map(lesson=>({...lesson,memorized:learning.memories.find(m=>m.kind==='dialogue'&&m.id===lesson.id)?.memorized??false})),id=>learning.count('dialogue',id),id=>learning.items.find(s=>s.kind==='dialogue'&&s.id===id)?.lastStudiedAt??null,id=>learning.memories.some(m=>m.kind==='dialogue'&&m.id===id&&m.memorized));
  const [lessonSearch, setLessonSearch] = useState('');
  const searchTerm = lessonSearch.trim().toLocaleLowerCase();
  const visibleLessons = orderedLessons.filter(lesson => lesson.title.toLocaleLowerCase().includes(searchTerm));
  const [memorizedPending, setMemorizedPending] = useState<Set<string>>(new Set());
  const [navigationReady, setNavigationReady] = useState(false);
  const [selectedId, setSelectedId] = useState(initial.lessonId ?? '');
  const [session, setSession] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const selectionAnchor = useRef<string | null>(null);
  const [status, setStatus] = useState(initial.administration ? '' : initial.lessons ? (initial.lessons.length ? '' : '등록된 자료가 없습니다.') : '자료 목록을 불러오는 중입니다.');
  const [progressError, setProgressError] = useState('');
  const config = useAdminConfig(user, authReady);
  const pending = useRef<Promise<unknown>>(Promise.resolve());
  const positions = useRef(new Map<string, number>());
  const currentScope = useRef(scope); currentScope.current = scope;
  const selected = (selectedId ? categoryLessons.find(lesson => lesson.id === selectedId || lesson.legacyIds?.includes(selectedId)) : undefined) ?? categoryLessons[0];
  useEffect(() => {
    if (!navigationReady || !lessonsReady || administration) return;
    const requested = lessonNavigation.current;
    const item = lessons.find(item => item.id === requested || item.legacyIds?.includes(requested ?? ''));
    if (!item || (page !== 'dialogues' && page !== 'collocations')) return;
    lessonNavigation.current = ''; setSelectedId(item.id);
    const target = (item.category ?? classifyLesson(item.title, item.description)) === 'collocation' ? 'collocations' : 'dialogues';
    if (page !== target) { const url = new URL(location.href); if (target === 'dialogues') url.searchParams.delete('tab'); else url.searchParams.set('tab', target); history.replaceState(null, '', url); setPage(target); }
  }, [navigationReady, lessonsReady, lessons, page, administration, selectedId]);
  useEffect(() => {
    if (!navigationReady || administration) return;
    saveLessonSelection(selectedId);
  }, [selectedId, navigationReady, administration]);
  useEffect(() => {
    if (administration || (page !== 'dialogues' && page !== 'collocations')) return;
    document.title = navigationReady && selected ? `${selected.title} · 영어 학습` : '영어 학습';
  }, [selected?.title, selected?.id, navigationReady, administration, page]);
  useEffect(() => {
    if (navigationReady && selected && selectedId && selected.legacyIds?.includes(selectedId)) setSelectedId(selected.id);
  }, [navigationReady, selected?.id, selectedId]);
  const playlist = selectedPlaylist(orderedLessons, checkedIds, order);
  const playlistSnapshot=useRef<Lesson[]|null>(null);
  const allChecked = visibleLessons.length > 0 && visibleLessons.every(lesson => checkedIds.has(lesson.id));
  useEffect(() => { if (preferencesReady) writeStored('playlist-order-v1', order); }, [order, preferencesReady]);

  function checkLesson(id: string, event: SelectionModifiers) {
    const anchor = selectionAnchor.current;
    const next = updateSelection(visibleLessons.map(lesson => lesson.id), checkedIds,
      id, anchor, event.shiftKey, event.ctrlKey || event.metaKey);
    setCheckedIds(next);
    writeSelection(scope, next);
    notify(`재생할 자료 ${next.size}개 선택`);
    if (!event.shiftKey || anchor === null) selectionAnchor.current = id;
  }

  function selectLesson(id: string) {
    playlistSnapshot.current=null;
    setAutoPlay(false);
    setSelectedId(id); changeSettings({ ...settings, role: '' });
    saveLessonSelection(id, true);
  }

  function startSelected() {
    playlistSnapshot.current=[...playlist];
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
    const previous = nextPlaylistLesson(playlistSnapshot.current??playlist, selected, repeat);
    if (!previous) {
      playlistSnapshot.current=null;
      setAutoPlay(false);
      return;
    }
    if (previous.id !== selected.id) changeSettings({ ...settings, role: '' });
    setSelectedId(previous.id);
    setSession(value => value + 1);
    setAutoPlay(true);
  }

  async function toggleMemorized(id: string, memorized: boolean) {
    if (!user || !learning.memoryReady) return;
    setMemorizedPending(items => new Set(items).add(id));
    try {
      await learning.changeMemory(id,memorized?'on':'off');
      setProgressError('');
    } catch {
      setProgressError('암기 상태를 저장하지 못했습니다. 서버 연결을 확인하세요.');
    } finally {
      setMemorizedPending(items => { const next = new Set(items); next.delete(id); return next; });
    }
  }

  async function deleteLesson(lesson: Lesson) {
    await api(`my-lessons/${encodeURIComponent(lesson.id)}`, 'DELETE', { expectedRevision: lesson.revision ?? '' }, user?.sub);
    positions.current.delete(lesson.id);
    setLessons(items => items.filter(item => item.id !== lesson.id));
    setCheckedIds(items => { const next = new Set(items); next.delete(lesson.id); return next; });
    setSelectedId(id => id === lesson.id ? '' : id);
    setAutoPlay(false);
    setSession(value => value + 1);
  }

  async function reload() {
    await pending.current;
    const data = await api<Lesson[]>('lessons','GET',undefined,user?.sub);
    if (currentScope.current !== scope) return 0;
    if (!user) {
      const saved = readStored<Record<string, Bookmark>>(`progress-v1:${scope}`, {});
      for (const lesson of data) lesson.position = restore(lesson, saved?.[lesson.id]);
    }
    positions.current.clear();
    setLessons(data);
    playlistSnapshot.current=null;
    setLessonsReady(true);
    const stored = readSelection(scope);
    setCheckedIds(new Set(stored.filter(id => data.some(item => item.id === id))));
    setSession(value => value + 1);
    return data.length;
  }

  useEffect(() => {
    let active = true;
    let generation = 0;
    let signedIn = false;
    async function refreshAuth() {
      const request = ++generation;
      try {
        const data = await api<{ enabled: boolean; user: User | null }>('auth/session');
        if (!active || request !== generation) return;
        const expired = signedIn && !data.user;
        signedIn = !!data.user;
        const nextScope = data.user?.sub ?? 'anonymous';
        if (nextScope !== currentScope.current) {
          window.speechSynthesis?.cancel(); setAutoPlay(false); setLessons([]); setLessonsReady(false);
          setCheckedIds(new Set()); positions.current.clear(); playlistSnapshot.current = null;
          setProgressError(''); setStatus(''); setLessonSearch('');
          setSession(value => value + 1);
        }
        if (expired) setStatus('로그인 세션이 만료되었습니다. 다시 로그인해 주세요.');
        if (data.user) adoptLegacyBrowserRecords(data.user);
        setCsrfToken(data.user?.csrf ?? '');
        setUser(previous => previous?.sub === data.user?.sub && previous?.csrf === data.user?.csrf && previous?.admin === data.user?.admin && previous?.legacySource === data.user?.legacySource ? previous : data.user);
        setAuthEnabled(data.enabled); setAuthReady(true);
      } catch { if (active) { setAuthReady(true); setStatus('인증 상태를 확인할 수 없습니다. 다시 접속해 주세요.'); } }
    }
    let activityPending = false;
    let lastSent = 0;
    let sending = false;
    const markActivity = (event: Event) => { if (event.isTrusted) activityPending = true; };
    async function checkActivity() {
      if (sending) return;
      sending = true;
      try {
        // 상태 확인 자체는 서버의 활동 시간을 연장하지 않는다.
        await refreshAuth();
        const playing = window.speechSynthesis?.speaking && !window.speechSynthesis.paused;
        if (signedIn && (activityPending || playing) && Date.now() - lastSent >= 60000) {
          activityPending = false;
          lastSent = Date.now();
          try { await api('auth/activity', 'POST', {}); }
          catch { await refreshAuth(); }
        }
      } finally { sending = false; }
    }
    const activityEvents = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    activityEvents.forEach(name => window.addEventListener(name, markActivity, { passive: true, capture: true }));
    const timer = window.setInterval(() => { void checkActivity(); }, 15000);
    const changed = (event: StorageEvent) => { if (event.key === 'auth-refresh-v1') void refreshAuth(); };
    const focus = () => { void refreshAuth(); };
    void refreshAuth();
    window.addEventListener('storage', changed); window.addEventListener('focus', focus);
    return () => { active = false; window.clearInterval(timer); activityEvents.forEach(name => window.removeEventListener(name, markActivity, true)); window.removeEventListener('storage', changed); window.removeEventListener('focus', focus); };
  }, []);
  async function logout() {
    try {
      await api('auth/logout', 'POST', {});
      window.speechSynthesis?.cancel(); setAutoPlay(false); setUser(null); setCsrfToken(''); setLessons([]); setLessonsReady(false);
      try { localStorage.setItem('auth-refresh-v1', String(Date.now())); } catch { /* 현재 탭은 즉시 갱신한다. */ }
      const url = new URL(location.href);
      const privateView = page === 'dashboard' || administration || !!selected && !selected.isDefault;
      location.assign(privateView ? appBaseUrl : url.pathname + url.search);
    } catch (error) { notify(error instanceof Error ? error.message : '로그아웃하지 못했습니다.'); }
  }
  useEffect(() => {
    if (!authReady || (administration && !user)) return;
    setLessonsReady(false);
    const loadingScope = scope;
    void reload().then(count => { if (currentScope.current === loadingScope) setStatus(count ? '' : '등록된 자료가 없습니다.'); })
      .catch(() => { if (currentScope.current === loadingScope) setStatus('자료 목록을 불러올 수 없습니다. 서버 상태를 확인하세요.'); });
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
      await api('progress', 'PUT', { id, position }, sub);
      setProgressError('');
    }).catch(() => setProgressError('학습 위치를 저장하지 못했습니다. 서버 연결을 확인하세요.'));
  }

  const imports = useLessonImport({ reload, pending, setStatus, owner: user?.sub });
  function checkAll(checked: boolean) {
    selectionAnchor.current = null;
    const next = new Set(checkedIds);
    for (const lesson of visibleLessons) {
      if (checked) next.add(lesson.id);
      else next.delete(lesson.id);
    }
    setCheckedIds(next);
    writeSelection(scope, next);
    notify(checked ? '표시된 자료 선택' : '표시된 자료 선택 해제');
  }
  return {
    administration, user, authReady, authEnabled, settings, changeSettings, logout,
    sidebarCollapsed, setSidebarCollapsed, order, setOrder, page, setPage: changePage,
    lessonsReady, lessons, categoryLessons, orderedLessons, visibleLessons, lessonSearch, setLessonSearch, memorizedPending, selected, session, autoPlay, setAutoPlay,
    repeat, setRepeat, checkedIds, playlist, allChecked, status, setStatus, progressError, ...config,
    positions, checkLesson, checkAll, selectLesson, startSelected, playPreviousLesson,
    learning, toggleMemorized, deleteLesson, reload, save, ...imports,
  };
}
