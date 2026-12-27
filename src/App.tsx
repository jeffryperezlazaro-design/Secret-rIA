/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { AlertCircle, SlidersHorizontal } from 'lucide-react';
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
  fetchEventsFromCalendars,
  fetchUserCalendars,
  syncDailyDigestEvents,
} from './services/calendarApi';
import {
  createReminder,
  inferReminderScope,
  loadReminders,
  loadSavedCalendarSelection,
  saveCalendarSelection,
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
import { NoticesPanel } from './components/NoticesPanel';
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

  useEffect(() => {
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
    setNeedsAuth(true);
    setAuthNotice(
      message ||
        'La sessió de Google Calendar ha caducat. Torna a iniciar sessió per actualitzar les classes.'
    );
  }, []);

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
        setUser(rememberedUser);
        setAccessToken(null);
        setNeedsAuth(true);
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

  const handleRefresh = () => {
    if (!accessToken) return;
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
    if (!accessToken) {
      handleAuthExpired();
      throw new Error('La sessió ha caducat. Torna a connectar Google Calendar.');
    }

    try {
      await createCalendarEvent(accessToken, draft.targetCalendarId, draft, timeZone);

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
        accessToken,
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
    if (!accessToken) {
      handleAuthExpired();
      throw new Error('La sessió ha caducat.');
    }
    try {
      const result = await syncDailyDigestEvents(
        accessToken,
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

        {/* Botó compacte per triar quins calendaris es mostren */}
        {showCalendarFilter && calendars.length > 0 && (
          <div className="flex items-center justify-between gap-2">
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
              now={now}
              timeZone={timeZone}
              events={events}
              reminders={reminders}
              writableCalendars={writableCalendars}
              isRefreshing={isLoadingData}
              lastStatusText={lastStatusText}
              needsWriteReauth={needsWriteReauth}
              onReconnectGoogle={() => void handleLogin({ forceConsent: true })}
              onChangeMonth={handleChangeMonth}
              onSelectDate={handleSelectDate}
              onRefreshGoogle={handleRefresh}
              onSelectEvent={setSelectedEvent}
              onSaveEventToGoogle={handleSaveEventToGoogle}
              onSaveTaskLocal={handleSaveTaskLocal}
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

        {activeView === 'notices' && (
          <NoticesPanel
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
        )}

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

      <ToastBanner toasts={toasts} onDismiss={dismissToast} timeZone={timeZone} />
    </div>
  );
}
