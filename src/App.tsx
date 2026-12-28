/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { AlertCircle, RefreshCw, SlidersHorizontal } from 'lucide-react';
import {
  AppView,
  CalendarEvent,
  CalendarItem,
  ParsedEventDraft,
  ParsedTaskDraft,
  ReminderItem,
  TodoScope,
} from './types/calendar';
import {
  clearAccessToken,
  getAuthErrorMessage,
  googleSignIn,
  GoogleSignInOptions,
  initAuth,
  logout,
} from './services/auth';
import firebaseConfig from '../firebase-applet-config.json';
import {
  CalendarApiError,
  createCalendarEvent,
  deleteCalendarEvent,
  extractGoogleEventId,
  fetchEventsFromCalendars,
  fetchUserCalendars,
  rescheduleCalendarEvent,
  syncDailyDigestEvents,
} from './services/calendarApi';
import {
  clearCalendarSnapshot,
  createReminder,
  inferReminderScope,
  loadCalendarSnapshot,
  loadReminders,
  loadSavedCalendarSelection,
  saveCalendarSelection,
  saveCalendarSnapshot,
  saveReminders,
} from './services/remindersStorage';
import {
  addDays,
  addMonths,
  DAILY_DIGEST_DAYS_AHEAD,
  endOfDay,
  getEndOfMonth,
  getStartOfMonth,
  getStartOfWeek,
  getUserTimeZone,
  parseLocalDateString,
  startOfDay,
} from './utils/dateUtils';
import { getDefaultSelectedCalendarIds } from './utils/universityMatcher';
import { useTheme } from './hooks/useTheme';
import { useClock } from './hooks/useClock';
import { useInAppReminder } from './hooks/useInAppReminder';
import { useDailyDigest } from './hooks/useDailyDigest';
import { Header } from './components/Header';
import { MobileBottomNav } from './components/MobileBottomNav';
import { SignedOutScreen } from './components/SignedOutScreen';
import { CalendarSidebar } from './components/CalendarSidebar';
import { PlannerHomeView } from './components/PlannerHomeView';
import { WeekView } from './components/WeekView';
import { EventDetailModal } from './components/EventDetailModal';
import { SettingsModal } from './components/SettingsModal';
import { TodoView } from './components/TodoView';
import { ToastBanner } from './components/ToastBanner';
import {
  AuthLoadingScreen,
  TodayViewSkeleton,
  WeekViewSkeleton,
} from './components/LoadingSkeletons';

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const now = useClock();
  const timeZone = useMemo(() => getUserTimeZone(), []);
  const { toasts, pushToast, dismissToast } = useInAppReminder();

  // Autenticació Firebase Auth + Google OAuth token en memòria
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [needsWriteReauth, setNeedsWriteReauth] = useState(false);

  // Navegació i dates seleccionades
  const [activeView, setActiveView] = useState<AppView>('planner');
  const [visibleMonth, setVisibleMonth] = useState<Date>(() => getStartOfMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState<Date>(() => startOfDay(new Date()));
  const [weekStart, setWeekStart] = useState<Date>(() => getStartOfWeek(new Date()));
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [isCalendarDrawerOpen, setIsCalendarDrawerOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const userUidRef = useRef<string | null>(null);
  userUidRef.current = user?.uid ?? null;

  // Dades de Google Calendar
  const [calendars, setCalendars] = useState<CalendarItem[]>([]);
  const [selectedCalendarIds, setSelectedCalendarIds] = useState<string[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [isLoadingCalendars, setIsLoadingCalendars] = useState(false);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [calendarErrorLink, setCalendarErrorLink] = useState<{
    label: string;
    href: string;
  } | null>(null);
  const [partialWarning, setPartialWarning] = useState<string | null>(null);
  const [lastStatusText, setLastStatusText] = useState('');

  // Deures i recordatoris locals
  const [reminders, setReminders] = useState<ReminderItem[]>(() => loadReminders());
  const hasMountedRemindersRef = useRef(false);

  useEffect(() => {
    if (!hasMountedRemindersRef.current) {
      hasMountedRemindersRef.current = true;
      return;
    }
    saveReminders(reminders);
  }, [reminders]);

  // Programador del resum diari de les 08:00 del matí
  const {
    settings: digestSettings,
    updateSettings: updateDigestSettings,
    permission: notificationPermission,
    requestNotificationPermission,
    fireSummaryNotification,
  } = useDailyDigest(events, reminders, now, timeZone, pushToast);

  const writableCalendars = useMemo(
    () => calendars.filter((c) => c.isWritable),
    [calendars]
  );

  const handleAuthExpired = useCallback((message?: string) => {
    clearAccessToken();
    setAccessToken(null);
    // Si l'usuari continua autenticat a Firebase, mantenim l'app oberta sense enviar-lo a la pantalla de login.
    setNeedsAuth((prev) => (user ? prev : true));
    setLastStatusText(
      message || 'Mostrant la darrera còpia desada. Prem per actualitzar Google Calendar.'
    );
  }, [user]);

  const loadCalendars = useCallback(
    async (token: string) => {
      setIsLoadingCalendars(true);
      setCalendarError(null);
      setCalendarErrorLink(null);
      try {
        const fetched = await fetchUserCalendars(token);
        setCalendars(fetched);

        const saved = loadSavedCalendarSelection();
        if (saved && saved.length > 0) {
          const validIds = saved.filter((id) => fetched.some((c) => c.id === id));
          if (validIds.length > 0) {
            setSelectedCalendarIds(validIds);
          } else {
            setSelectedCalendarIds(getDefaultSelectedCalendarIds(fetched));
          }
        } else {
          setSelectedCalendarIds(getDefaultSelectedCalendarIds(fetched));
        }
      } catch (err) {
        if (err instanceof CalendarApiError && err.status === 401) {
          handleAuthExpired();
          return;
        }
        if (err instanceof CalendarApiError && err.status === 403) {
          const code = (err.code || '').toLowerCase();
          const msg = (err.message || '').toLowerCase();
          if (
            code.includes('accessnotconfigured') ||
            msg.includes('has not been used') ||
            msg.includes('is disabled')
          ) {
            const enableUrl = `https://console.cloud.google.com/apis/library/calendar-json.googleapis.com?project=${encodeURIComponent(firebaseConfig.projectId)}`;
            setCalendarError(
              "La Google Calendar API encara no està activada al projecte de Google Cloud. Activa-la, espera uns segons i prem «Reintenta»."
            );
            setCalendarErrorLink({
              label: 'Activa Google Calendar API',
              href: enableUrl,
            });
          } else if (
            code.includes('insufficientpermissions') ||
            msg.includes('insufficient')
          ) {
            setCalendarError(
              "Falten permisos de Google Calendar. Prem «Reconnecta» i marca la casella per permetre accedir als calendaris."
            );
          } else {
            setCalendarError(
              `Google Calendar ha denegat l'accés (403${err.code ? ` · ${err.code}` : ''}): ${err.message}`
            );
          }
        } else {
          setCalendarError(
            err instanceof Error
              ? err.message
              : "No s'han pogut carregar els calendaris de Google."
          );
        }
      } finally {
        setIsLoadingCalendars(false);
      }
    },
    [handleAuthExpired]
  );

  const loadEvents = useCallback(
    async (
      token: string,
      allCalendars: CalendarItem[],
      selectedIds: string[],
      monthDate: Date,
      currentWeekStart: Date
    ) => {
      const selectedCals = allCalendars.filter((c) => selectedIds.includes(c.id));
      if (selectedCals.length === 0) {
        setEvents([]);
        setPartialWarning(null);
        return;
      }

      // Carreguem el rang complet del mes visible + la setmana activa + propers 14 dies des d'avui
      const monthStart = addDays(getStartOfMonth(monthDate), -7);
      const monthEnd = addDays(getEndOfMonth(monthDate), 7);
      const todayWeekStart = getStartOfWeek(new Date());
      const todayWeekEnd = endOfDay(addDays(todayWeekStart, 6));
      const digestEnd = endOfDay(addDays(startOfDay(new Date()), DAILY_DIGEST_DAYS_AHEAD));
      const weekEnd = endOfDay(addDays(currentWeekStart, 6));

      const rangeStart = new Date(
        Math.min(monthStart.getTime(), currentWeekStart.getTime(), todayWeekStart.getTime())
      );
      const rangeEnd = new Date(
        Math.max(monthEnd.getTime(), weekEnd.getTime(), todayWeekEnd.getTime(), digestEnd.getTime())
      );

      setIsLoadingEvents(true);
      setCalendarError(null);
      setPartialWarning(null);

      try {
        const { events: fetchedEvents, failedCalendarNames } =
          await fetchEventsFromCalendars(
            token,
            selectedCals,
            rangeStart,
            rangeEnd,
            timeZone
          );
        setEvents(fetchedEvents);
        setLastStatusText('Google Calendar actualitzat.');
        // Desem la còpia local només quan la lectura real ha acabat (mai un array buit temporal)
        if (userUidRef.current) {
          saveCalendarSnapshot(userUidRef.current, allCalendars, fetchedEvents);
        }
        if (failedCalendarNames.length > 0) {
          setPartialWarning(
            `No s'han pogut llegir els esdeveniments de: ${failedCalendarNames.join(', ')}.`
          );
        }
      } catch (err) {
        if (err instanceof CalendarApiError && err.status === 401) {
          handleAuthExpired();
          return;
        }
        setCalendarError(
          err instanceof Error
            ? err.message
            : "Error en obtenir les classes de Google Calendar."
        );
      } finally {
        setIsLoadingEvents(false);
      }
    },
    [handleAuthExpired, timeZone]
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setAccessToken(token);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      (rememberedUser) => {
        setAccessToken(null);
        if (rememberedUser) {
          setUser(rememberedUser);
          // Obrim directament l'app de l'usuari amb la seva darrera còpia local del calendari
          // sense obligar-lo a prémer "Continua al meu horari" cada cop.
          const snapshot = loadCalendarSnapshot(rememberedUser.uid);
          if (snapshot) {
            setCalendars(snapshot.calendars);
            setEvents(snapshot.events);
            const saved = loadSavedCalendarSelection();
            if (saved && saved.length > 0) {
              const validIds = saved.filter((id) =>
                snapshot.calendars.some((c) => c.id === id)
              );
              setSelectedCalendarIds(
                validIds.length > 0
                  ? validIds
                  : getDefaultSelectedCalendarIds(snapshot.calendars)
              );
            } else {
              setSelectedCalendarIds(getDefaultSelectedCalendarIds(snapshot.calendars));
            }
          }
          setNeedsAuth(false);
        } else {
          setUser(null);
          setNeedsAuth(true);
        }
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (accessToken && !needsAuth) {
      loadCalendars(accessToken);
    }
  }, [accessToken, needsAuth, loadCalendars]);

  useEffect(() => {
    if (!accessToken || needsAuth || calendars.length === 0) return;
    loadEvents(accessToken, calendars, selectedCalendarIds, visibleMonth, weekStart);
  }, [accessToken, needsAuth, calendars, selectedCalendarIds, visibleMonth, weekStart, loadEvents]);

  const handleLogin = async (options?: GoogleSignInOptions) => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    setCalendarError(null);
    setCalendarErrorLink(null);
    setNeedsWriteReauth(false);
    try {
      const signInOptions: GoogleSignInOptions = options ?? (
        user
          ? { loginHint: user.email }
          : { forceAccountSelect: true }
      );
      const result = await googleSignIn(signInOptions);
      if (result) {
        setUser(result.user);
        setAccessToken(result.accessToken);
        setNeedsAuth(false);
      }
    } catch (err: unknown) {
      console.error('Google Sign-In failed:', err);
      const message = getAuthErrorMessage(err);
      if (needsAuth) {
        setAuthNotice(message);
      } else {
        setCalendarError(message);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    clearCalendarSnapshot(user?.uid);
    await logout();
    setUser(null);
    setAccessToken(null);
    setCalendars([]);
    setEvents([]);
    setSelectedEvent(null);
    setNeedsAuth(true);
    setAuthNotice(null);
    setNeedsWriteReauth(false);
    setLastStatusText('');
  };

  const handleToggleCalendar = (id: string) => {
    setSelectedCalendarIds((prev) => {
      const next = prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [...prev, id];
      saveCalendarSelection(next);
      return next;
    });
  };

  const handleSelectOnlyUniversity = () => {
    const uniIds = calendars.filter((c) => c.isUniversity).map((c) => c.id);
    if (uniIds.length > 0) {
      setSelectedCalendarIds(uniIds);
      saveCalendarSelection(uniIds);
    }
  };

  const handleSelectAllCalendars = () => {
    const allSelected =
      calendars.length > 0 && selectedCalendarIds.length === calendars.length;
    const next = allSelected ? [] : calendars.map((c) => c.id);
    setSelectedCalendarIds(next);
    saveCalendarSelection(next);
  };

  const ensureAccessToken = async (): Promise<string | null> => {
    if (accessToken) return accessToken;
    setIsLoggingIn(true);
    setAuthNotice(null);
    setCalendarError(null);
    setCalendarErrorLink(null);
    try {
      const result = await googleSignIn(
        user ? { loginHint: user.email } : { forceAccountSelect: true }
      );
      if (result) {
        setUser(result.user);
        setAccessToken(result.accessToken);
        setNeedsAuth(false);
        return result.accessToken;
      }
      return null;
    } catch (err: unknown) {
      console.error('Google Sign-In failed:', err);
      setCalendarError(getAuthErrorMessage(err));
      return null;
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleRefresh = () => {
    if (!accessToken) {
      void ensureAccessToken();
      return;
    }
    setLastStatusText('Actualitzant Google Calendar…');
    loadCalendars(accessToken);
  };

  const handleChangeMonth = (delta: number) => {
    setVisibleMonth((prev) => addMonths(prev, delta));
  };

  const handleSelectDate = (date: Date) => {
    const normalized = startOfDay(date);
    setSelectedDate(normalized);
    if (
      normalized.getMonth() !== visibleMonth.getMonth() ||
      normalized.getFullYear() !== visibleMonth.getFullYear()
    ) {
      setVisibleMonth(getStartOfMonth(normalized));
    }
  };

  const handleChangeWeek = (direction: 'prev' | 'next' | 'today') => {
    if (direction === 'today') {
      setWeekStart(getStartOfWeek(new Date()));
      return;
    }
    setWeekStart((prev) => addDays(prev, direction === 'next' ? 7 : -7));
  };

  const handleSaveEventToGoogle = async (draft: ParsedEventDraft) => {
    const activeToken = await ensureAccessToken();
    if (!activeToken) {
      throw new Error('Cal connectar Google Calendar per desar l’esdeveniment.');
    }

    try {
      await createCalendarEvent(activeToken, draft.targetCalendarId, draft, timeZone);

      // Assegurem que el calendari de destinació estigui visible
      let nextSelectedIds = selectedCalendarIds;
      if (!selectedCalendarIds.includes(draft.targetCalendarId)) {
        nextSelectedIds = [...selectedCalendarIds, draft.targetCalendarId];
        setSelectedCalendarIds(nextSelectedIds);
        saveCalendarSelection(nextSelectedIds);
      }

      // Movem la vista al dia creat perquè l'usuari ho vegi a l'instant
      const createdDate = parseLocalDateString(draft.date);
      setSelectedDate(createdDate);
      setVisibleMonth(getStartOfMonth(createdDate));

      await loadEvents(
        activeToken,
        calendars,
        nextSelectedIds,
        getStartOfMonth(createdDate),
        weekStart
      );
      pushToast('Esdeveniment afegit', `${draft.title} · ${draft.date}`);
    } catch (err) {
      if (err instanceof CalendarApiError && err.status === 401) {
        handleAuthExpired();
        throw new Error('La sessió ha caducat.');
      }
      if (err instanceof CalendarApiError && err.status === 403) {
        setNeedsWriteReauth(true);
        throw new Error(
          "Falta permís per afegir esdeveniments. Prem «Reconnecta» i accepta la casella d'escriptura a Google Calendar."
        );
      }
      throw err;
    }
  };

  const handleSaveTaskLocal = (draft: ParsedTaskDraft) => {
    const item = createReminder(draft.text, draft.category, draft.dueDate || undefined);
    setReminders((prev) => [item, ...prev]);
    if (draft.dueDate) {
      const target = parseLocalDateString(draft.dueDate);
      setSelectedDate(target);
      setVisibleMonth(getStartOfMonth(target));
    }
  };

  const handleSyncDailyCalendarDigest = async (
    calendarId: string,
    timeHHMM: string,
    onlyWithEvents: boolean,
    fingerprint: string
  ) => {
    const activeToken = await ensureAccessToken();
    if (!activeToken) {
      throw new Error('Cal connectar Google Calendar per sincronitzar els avisos.');
    }
    try {
      const result = await syncDailyDigestEvents(
        activeToken,
        calendarId,
        events,
        reminders,
        timeZone,
        timeHHMM,
        onlyWithEvents,
        now,
        DAILY_DIGEST_DAYS_AHEAD
      );
      updateDigestSettings({
        syncedCalendarId: calendarId,
        lastSyncedAt: new Date().toISOString(),
        lastSyncedFingerprint: fingerprint,
      });
      pushToast(
        'Avisos sincronitzats',
        `${result.activeDays} ${result.activeDays === 1 ? 'dia actiu' : 'dies actius'} a les ${timeHHMM} a Google Calendar.`
      );
      return result;
    } catch (err) {
      if (err instanceof CalendarApiError && err.status === 401) {
        handleAuthExpired();
        throw new Error('La sessió ha caducat.');
      }
      if (err instanceof CalendarApiError && err.status === 403) {
        setNeedsWriteReauth(true);
        throw new Error(
          "Falta permís per crear o actualitzar esdeveniments. Prem «Reconnecta» a la pestanya Planificador."
        );
      }
      throw err;
    }
  };

  const handleAddTodo = (text: string, scope: TodoScope) => {
    const category = scope === 'uni' ? 'deure' : 'recordatori';
    const item = createReminder(text, category, undefined, scope);
    setReminders((prev) => [item, ...prev]);
  };

  const handleClearCompletedTodos = (scope: TodoScope) => {
    setReminders((prev) =>
      prev.filter((item) => !(item.completed && inferReminderScope(item) === scope))
    );
  };

  const handleToggleReminder = (id: string) => {
    setReminders((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, completed: !item.completed } : item
      )
    );
  };

  const handleUpdateReminder = (
    id: string,
    patch: Partial<Pick<ReminderItem, 'text' | 'dueDate' | 'category' | 'scope' | 'completed'>>
  ) => {
    setReminders((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleDeleteEventFromGoogle = async (event: CalendarEvent) => {
    const activeToken = await ensureAccessToken();
    if (!activeToken) {
      throw new Error('Cal connectar Google Calendar per eliminar l’esdeveniment.');
    }

    try {
      await deleteCalendarEvent(
        activeToken,
        event.calendarId,
        extractGoogleEventId(event)
      );
      setEvents((prev) => {
        const nextEvents = prev.filter((item) => item.id !== event.id);
        if (userUidRef.current) {
          saveCalendarSnapshot(userUidRef.current, calendars, nextEvents);
        }
        return nextEvents;
      });
      if (selectedEvent?.id === event.id) {
        setSelectedEvent(null);
      }
      pushToast('Esdeveniment eliminat', event.title);
    } catch (err) {
      if (err instanceof CalendarApiError && err.status === 401) {
        handleAuthExpired();
        throw new Error('La sessió ha caducat.');
      }
      if (err instanceof CalendarApiError && err.status === 403) {
        setNeedsWriteReauth(true);
        throw new Error(
          "Falta permís per eliminar esdeveniments. Prem «Reconnecta» i accepta el permís d'escriptura a Google Calendar."
        );
      }
      throw err;
    }
  };

  const handleRescheduleEventInGoogle = async (event: CalendarEvent, newDateIso: string) => {
    const activeToken = await ensureAccessToken();
    if (!activeToken) {
      throw new Error('Cal connectar Google Calendar per moure l’esdeveniment.');
    }

    try {
      await rescheduleCalendarEvent(activeToken, event, newDateIso, timeZone);
      const targetDate = parseLocalDateString(newDateIso);
      setSelectedDate(targetDate);
      setVisibleMonth(getStartOfMonth(targetDate));
      await loadEvents(
        activeToken,
        calendars,
        selectedCalendarIds,
        getStartOfMonth(targetDate),
        weekStart
      );
      pushToast('Esdeveniment mogut', `${event.title} · ${newDateIso}`);
    } catch (err) {
      if (err instanceof CalendarApiError && err.status === 401) {
        handleAuthExpired();
        throw new Error('La sessió ha caducat.');
      }
      if (err instanceof CalendarApiError && err.status === 403) {
        setNeedsWriteReauth(true);
        throw new Error(
          "Falta permís per modificar esdeveniments. Prem «Reconnecta» i accepta el permís d'escriptura a Google Calendar."
        );
      }
      throw err;
    }
  };

  const handleRestoreReminder = (item: ReminderItem) => {
    setReminders((prev) => (prev.some((r) => r.id === item.id) ? prev : [item, ...prev]));
  };

  const handleDeleteReminder = (id: string) => {
    setReminders((prev) => prev.filter((item) => item.id !== id));
  };

  if (isCheckingAuth) {
    return <AuthLoadingScreen />;
  }

  if (needsAuth) {
    return (
      <SignedOutScreen
        onSignIn={() => void handleLogin()}
        onSwitchAccount={() => void handleLogout()}
        rememberedUser={user}
        isSigningIn={isLoggingIn}
        notice={authNotice}
        theme={theme}
        onToggleTheme={toggleTheme}
        timeZone={timeZone}
      />
    );
  }

  const isLoadingData = isLoadingCalendars || isLoadingEvents;
  const showCalendarFilter = activeView === 'planner' || activeView === 'week';

  return (
    <div className="min-h-screen bg-[#F2F3F5] dark:bg-[#0E1013] text-slate-900 dark:text-slate-100 flex flex-col">
      <Header
        activeView={activeView}
        onSelectView={setActiveView}
        onOpenSettings={() => setIsSettingsOpen(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
        onLogout={handleLogout}
      />

      <main className="flex-1 w-full max-w-5xl mx-auto px-3.5 sm:px-6 pt-4 pb-20 md:py-6 space-y-4">
        {/* Calaix de calendaris filtrables (accessible a mòbil i escriptori) */}
        <CalendarSidebar
          calendars={calendars}
          selectedIds={selectedCalendarIds}
          onToggleCalendar={handleToggleCalendar}
          onSelectOnlyUniversity={handleSelectOnlyUniversity}
          onSelectAll={handleSelectAllCalendars}
          onRefresh={handleRefresh}
          isRefreshing={isLoadingData}
          userEmail={user?.email}
          timeZone={timeZone}
          isMobileOpen={isCalendarDrawerOpen}
          onCloseMobile={() => setIsCalendarDrawerOpen(false)}
          compactModalMode
        />

        {/* Error d'API o permisos */}
        {calendarError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-sm text-red-800 dark:text-red-300 min-w-0 flex-1">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <div className="space-y-1.5">
                <p>{calendarError}</p>
                {calendarErrorLink && (
                  <a
                    href={calendarErrorLink.href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block font-semibold underline text-red-900 dark:text-red-200 hover:opacity-80"
                  >
                    {calendarErrorLink.label} →
                  </a>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleRefresh}
                className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-50 cursor-pointer"
              >
                Reintenta
              </button>
              <button
                type="button"
                onClick={() => void handleLogin({ forceConsent: true })}
                className="min-h-[36px] px-3 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 cursor-pointer"
              >
                Reconnecta
              </button>
            </div>
          </div>
        )}

        {partialWarning && !calendarError && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
            {partialWarning}
          </div>
        )}

        {/* Avís clar quan encara no hi ha cap còpia local de les classes */}
        {showCalendarFilter && !accessToken && calendars.length === 0 && !isLoadingData && (
          <div className="rounded-xl border border-upf-200 dark:border-upf-900/60 bg-white dark:bg-[#171A1F] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <p className="font-display text-sm font-bold text-[#1F242B] dark:text-slate-100">
                Encara no s&apos;han carregat les teves classes aquí
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Connecta Google Calendar un cop per desar l&apos;horari en aquest dispositiu; després s&apos;obrirà directament cada vegada.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void ensureAccessToken()}
              disabled={isLoggingIn}
              className="min-h-[40px] px-4 rounded-lg bg-upf-600 hover:bg-upf-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isLoggingIn ? 'animate-spin' : ''}`} />
              <span>{isLoggingIn ? 'Carregant…' : 'Carrega les meves classes'}</span>
            </button>
          </div>
        )}

        {/* Botó compacte per triar quins calendaris es mostren + actualització sota demanda si el token no és actiu */}
        {showCalendarFilter && calendars.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsCalendarDrawerOpen(true)}
                className="min-h-[36px] px-3 inline-flex items-center gap-2 rounded-xl border border-[#DDE1E6] dark:border-[#2A2F38] bg-white dark:bg-[#171A1F] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Calendaris</span>
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  {selectedCalendarIds.length}/{calendars.length}
                </span>
              </button>

              <button
                type="button"
                onClick={handleRefresh}
                disabled={isLoggingIn || isLoadingData}
                className={`min-h-[36px] px-3 inline-flex items-center gap-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                  !accessToken
                    ? 'bg-upf-600 hover:bg-upf-700 text-white'
                    : 'border border-[#DDE1E6] dark:border-[#2A2F38] bg-white dark:bg-[#171A1F] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isLoggingIn || isLoadingData ? 'animate-spin' : ''}`}
                />
                <span>
                  {isLoggingIn || isLoadingData ? 'Actualitzant…' : 'Actualitza Google'}
                </span>
              </button>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {timeZone}
            </span>
          </div>
        )}

        {/* Vistes */}
        {activeView === 'planner' &&
          (isLoadingCalendars && calendars.length === 0 ? (
            <TodayViewSkeleton />
          ) : (
            <PlannerHomeView
              visibleMonth={visibleMonth}
              selectedDate={selectedDate}
              weekStart={weekStart}
              now={now}
              timeZone={timeZone}
              events={events}
              reminders={reminders}
              writableCalendars={writableCalendars}
              lastStatusText={lastStatusText}
              needsWriteReauth={needsWriteReauth}
              onReconnectGoogle={() => void handleLogin({ forceConsent: true })}
              onChangeMonth={handleChangeMonth}
              onChangeWeek={handleChangeWeek}
              onSelectDate={handleSelectDate}
              onSelectEvent={setSelectedEvent}
              onSaveEventToGoogle={handleSaveEventToGoogle}
              onDeleteEventFromGoogle={handleDeleteEventFromGoogle}
              onRescheduleEventInGoogle={handleRescheduleEventInGoogle}
              onSaveTaskLocal={handleSaveTaskLocal}
              onRestoreReminder={handleRestoreReminder}
              onToggleReminder={handleToggleReminder}
              onUpdateReminder={handleUpdateReminder}
              onDeleteReminder={handleDeleteReminder}
            />
          ))}

        {activeView === 'week' &&
          (isLoadingCalendars && calendars.length === 0 ? (
            <WeekViewSkeleton />
          ) : (
            <WeekView
              events={events}
              weekStart={weekStart}
              now={now}
              timeZone={timeZone}
              onChangeWeek={handleChangeWeek}
              onSelectEvent={setSelectedEvent}
            />
          ))}

        {activeView === 'todo' && (
          <TodoView
            reminders={reminders}
            onAddTodo={handleAddTodo}
            onToggleTodo={handleToggleReminder}
            onDeleteTodo={handleDeleteReminder}
            onClearCompleted={handleClearCompletedTodos}
          />
        )}
      </main>

      <MobileBottomNav activeView={activeView} onSelectView={setActiveView} />

      <EventDetailModal
        event={selectedEvent}
        timeZone={timeZone}
        onClose={() => setSelectedEvent(null)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        events={events}
        reminders={reminders}
        now={now}
        timeZone={timeZone}
        settings={digestSettings}
        onUpdateSettings={updateDigestSettings}
        permission={notificationPermission}
        onRequestPermission={requestNotificationPermission}
        onTestSummary={() => fireSummaryNotification(true)}
        writableCalendars={writableCalendars}
        onSyncDailyCalendarDigest={handleSyncDailyCalendarDigest}
      />

      <ToastBanner toasts={toasts} onDismiss={dismissToast} timeZone={timeZone} />
    </div>
  );
}
