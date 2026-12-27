import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  List,
  MapPin,
} from 'lucide-react';
import { CalendarEvent } from '../types/calendar';
import {
  eventOccursOnDay,
  formatEventTimeRange,
  formatFullDate,
  formatShortWeekday,
  formatTime,
  formatWeekRange,
  getPastelStyleForTitle,
  getWeekDays,
  isSameDay,
  layoutDayEvents,
} from '../utils/dateUtils';

interface WeekViewProps {
  events: CalendarEvent[];
  weekStart: Date;
  now: Date;
  timeZone: string;
  onChangeWeek: (direction: 'prev' | 'next' | 'today') => void;
  onSelectEvent: (event: CalendarEvent) => void;
}

type WeekViewMode = 'days' | 'grid';

const DESKTOP_HOUR_HEIGHT = 54; // px per hora a la graella normal
const MOBILE_LANDSCAPE_HOUR_HEIGHT = 40; // px per hora a la vista horitzontal del mòbil

function getIsMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const shortestSide = Math.min(window.innerWidth, window.innerHeight);
  return shortestSide < 768;
}

function getIsPortrait(): boolean {
  if (typeof window === 'undefined') return true;
  if (window.matchMedia) {
    return window.matchMedia('(orientation: portrait)').matches;
  }
  return window.innerHeight >= window.innerWidth;
}

function tryLockLandscape(): void {
  try {
    const orientation = window.screen?.orientation as
      | (ScreenOrientation & { lock?: (mode: string) => Promise<void> })
      | undefined;
    if (orientation && typeof orientation.lock === 'function') {
      void orientation.lock('landscape').catch(() => {
        // iOS Safari i navegadors sense fullscreen bloquegen lock(); fem servir la vista girada CSS
      });
    }
  } catch {
    // Ignorat en navegadors no compatibles
  }
}

function tryUnlockOrientation(): void {
  try {
    const orientation = window.screen?.orientation as
      | (ScreenOrientation & { unlock?: () => void })
      | undefined;
    if (orientation && typeof orientation.unlock === 'function') {
      orientation.unlock();
    }
  } catch {
    // Ignorat
  }
}

export function WeekView({
  events,
  weekStart,
  now,
  timeZone,
  onChangeWeek,
  onSelectEvent,
}: WeekViewProps) {
  const weekDays = useMemo(() => getWeekDays(weekStart), [weekStart]);

  // A mòbil arrenquem en "Per dies" i només girem a horitzontal quan l'usuari activa "Setmana".
  // A ordinador/tauleta arrenquem directament amb la graella setmanal completa.
  const [mode, setMode] = useState<WeekViewMode>(() =>
    getIsMobileDevice() ? 'days' : 'grid'
  );
  const [isMobile, setIsMobile] = useState<boolean>(() => getIsMobileDevice());
  const [isPortrait, setIsPortrait] = useState<boolean>(() => getIsPortrait());

  const [selectedDay, setSelectedDay] = useState<Date>(() => {
    const todayInWeek = weekDays.find((d) => isSameDay(d, now));
    return todayInWeek || weekDays[0];
  });

  // Manté el dia seleccionat dins la setmana visible quan canvia de setmana
  useEffect(() => {
    setSelectedDay((prev) => {
      if (weekDays.some((d) => isSameDay(d, prev))) return prev;
      return weekDays.find((d) => isSameDay(d, now)) || weekDays[0];
    });
  }, [weekDays, now]);

  // Detecta mida de pantalla i orientació real del mòbil
  useEffect(() => {
    const updateViewport = () => {
      setIsMobile(getIsMobileDevice());
      setIsPortrait(getIsPortrait());
    };
    const orientationQuery = window.matchMedia?.('(orientation: portrait)');
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    orientationQuery?.addEventListener?.('change', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      orientationQuery?.removeEventListener?.('change', updateViewport);
    };
  }, []);

  const isMobileFullscreenGrid = mode === 'grid' && isMobile;

  // Bloqueig d'orientació (Android/navegadors compatibles) + bloqueig de scroll de fons a mòbil
  useEffect(() => {
    if (!isMobileFullscreenGrid) {
      tryUnlockOrientation();
      return;
    }

    tryLockLandscape();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = prevOverflow;
      tryUnlockOrientation();
    };
  }, [isMobileFullscreenGrid]);

  // Ajusta automàticament la franja horària per no deixar buits enormes ni tallar classes
  const { startHour, endHour } = useMemo(() => {
    let minH = 8;
    let maxH = 20;
    for (const ev of events) {
      if (ev.isAllDay) continue;
      if (weekDays.some((d) => eventOccursOnDay(ev, d))) {
        const sH = ev.start.getHours();
        const eH = ev.end.getMinutes() > 0 ? ev.end.getHours() + 1 : ev.end.getHours();
        if (sH < minH) minH = Math.max(0, sH);
        if (eH > maxH) maxH = Math.min(24, eH);
      }
    }
    return { startHour: minH, endHour: Math.max(minH + 4, maxH) };
  }, [events, weekDays]);

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, i) => startHour + i),
    [startHour, endHour]
  );

  const hasAllDayThisWeek = useMemo(
    () => events.some((ev) => ev.isAllDay && weekDays.some((d) => eventOccursOnDay(ev, d))),
    [events, weekDays]
  );

  const selectedDayEvents = useMemo(() => {
    return events
      .filter((ev) => eventOccursOnDay(ev, selectedDay))
      .sort((a, b) => {
        if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
        return a.start.getTime() - b.start.getTime();
      });
  }, [events, selectedDay]);

  const selectedAllDay = useMemo(
    () => selectedDayEvents.filter((ev) => ev.isAllDay),
    [selectedDayEvents]
  );

  const selectedTimed = useMemo(
    () => selectedDayEvents.filter((ev) => !ev.isAllDay),
    [selectedDayEvents]
  );

  const nowMinutesSinceStart = now.getHours() * 60 + now.getMinutes() - startHour * 60;
  const showNowLine =
    nowMinutesSinceStart >= 0 && nowMinutesSinceStart <= (endHour - startHour) * 60;

  const renderGridContent = (hourHeight: number, fitMobileWidth: boolean) => {
    const totalHeight = hours.length * hourHeight;
    const nowLineTopPx = (nowMinutesSinceStart / 60) * hourHeight;
    const colTemplate = fitMobileWidth
      ? 'grid-cols-[40px_repeat(7,minmax(0,1fr))]'
      : 'grid-cols-[44px_repeat(7,minmax(0,1fr))] md:grid-cols-[56px_repeat(7,minmax(0,1fr))]';

    return (
      <div className={fitMobileWidth ? 'w-full' : 'min-w-[660px] md:min-w-[760px]'}>
        {/* Capçalera dies */}
        <div
          className={`grid ${colTemplate} border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30 bg-white dark:bg-[#171A1F]`}
        >
          <div className="sticky left-0 z-30 bg-white dark:bg-[#171A1F] border-r border-slate-100 dark:border-slate-800/80 py-1.5 md:py-3 px-1 text-[10px] font-mono text-slate-400" />
          {weekDays.map((day) => {
            const isToday = isSameDay(day, now);
            return (
              <div
                key={day.toISOString()}
                className={`py-1.5 md:py-3 px-1 md:px-2 text-center border-l border-slate-100 dark:border-slate-800/80 ${
                  isToday ? 'bg-upf-50/70 dark:bg-upf-950/25' : ''
                }`}
              >
                <div
                  className={`text-[10px] md:text-[11px] font-medium leading-tight ${
                    isToday
                      ? 'text-upf-600 dark:text-upf-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {formatShortWeekday(day, timeZone)}
                </div>
                <div
                  className={`text-xs md:text-base font-display font-bold tabular-nums leading-tight mt-0.5 ${
                    isToday
                      ? 'text-upf-700 dark:text-upf-300'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {day.getDate()}
                </div>
              </div>
            );
          })}
        </div>

        {/* Franja tot el dia */}
        {hasAllDayThisWeek && (
          <div
            className={`grid ${colTemplate} border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40`}
          >
            <div className="sticky left-0 z-20 bg-slate-50 dark:bg-[#121519] border-r border-slate-100 dark:border-slate-800/80 py-1.5 px-1 text-[8.5px] md:text-[10px] text-slate-500 dark:text-slate-400 text-right leading-tight">
              Tot el dia
            </div>
            {weekDays.map((day) => {
              const dayAllDay = events.filter(
                (ev) => ev.isAllDay && eventOccursOnDay(ev, day)
              );
              return (
                <div
                  key={`allday-${day.toISOString()}`}
                  className="p-0.5 md:p-1 border-l border-slate-100 dark:border-slate-800/80 space-y-0.5 md:space-y-1 min-w-0"
                >
                  {dayAllDay.map((ev) => {
                    const style = getPastelStyleForTitle(ev.title);
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => onSelectEvent(ev)}
                        className={`w-full text-left px-1 md:px-1.5 py-0.5 md:py-1 rounded border text-[9.5px] md:text-[11px] font-medium truncate hover:brightness-95 transition-[filter] cursor-pointer ${style.cardClass}`}
                        title={ev.title}
                      >
                        {ev.title}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}

        {/* Cos horari */}
        <div className={`grid ${colTemplate} relative`}>
          <div
            className="sticky left-0 z-20 bg-white dark:bg-[#171A1F] border-r border-slate-100 dark:border-slate-800/80 select-none"
            style={{ height: `${totalHeight}px` }}
          >
            {hours.map((hour, idx) => (
              <div
                key={hour}
                className="absolute right-1 md:right-2 text-[9.5px] md:text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums -translate-y-2"
                style={{ top: `${idx * hourHeight}px` }}
              >
                {idx > 0 ? `${String(hour).padStart(2, '0')}:00` : ''}
              </div>
            ))}
          </div>

          {weekDays.map((day) => {
            const isToday = isSameDay(day, now);
            const positioned = layoutDayEvents(events, day, startHour, endHour);

            return (
              <div
                key={`col-${day.toISOString()}`}
                className={`relative border-l border-slate-100 dark:border-slate-800/80 ${
                  isToday ? 'bg-upf-50/30 dark:bg-upf-950/10' : ''
                }`}
                style={{ height: `${totalHeight}px` }}
              >
                {hours.map((hour, idx) => (
                  <div
                    key={hour}
                    className="absolute left-0 right-0 border-t border-slate-100 dark:border-slate-800/70 pointer-events-none"
                    style={{ top: `${idx * hourHeight}px` }}
                  />
                ))}

                {isToday && showNowLine && (
                  <div
                    className="absolute left-0 right-0 z-20 flex items-center pointer-events-none"
                    style={{ top: `${nowLineTopPx}px` }}
                  >
                    <span className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full bg-red-500 -ml-1 shrink-0" />
                    <span className="h-[1.5px] bg-red-500 flex-1" />
                  </div>
                )}

                {positioned.map(({ event, column, totalColumns, topMinutes, durationMinutes }) => {
                  const topPx = (topMinutes / 60) * hourHeight;
                  const heightPx = Math.max(20, (durationMinutes / 60) * hourHeight - 2);
                  const widthPct = 100 / totalColumns;
                  const leftPct = column * widthPct;
                  const isCompact = heightPx < (fitMobileWidth ? 32 : 44);
                  const style = getPastelStyleForTitle(event.title);

                  return (
                    <button
                      key={`${event.id}-${day.getDate()}`}
                      type="button"
                      onClick={() => onSelectEvent(event)}
                      style={{
                        top: `${topPx + 1}px`,
                        height: `${heightPx}px`,
                        left: `calc(${leftPct}% + 1.5px)`,
                        width: `calc(${widthPct}% - 3px)`,
                      }}
                      title={`${event.title} · ${formatEventTimeRange(event, timeZone)}`}
                      className={`absolute z-10 rounded-md md:rounded-lg border px-1 md:px-1.5 py-0.5 md:py-1 text-left overflow-hidden hover:brightness-95 dark:hover:brightness-110 transition-[filter] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-upf-500 ${style.cardClass}`}
                    >
                      <div className="flex items-start gap-1">
                        <span
                          className="w-1.5 h-1.5 rounded-full mt-1 shrink-0 hidden sm:inline-block"
                          style={{ backgroundColor: style.dotColor }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className={`${
                              fitMobileWidth ? 'text-[9.5px]' : 'text-[11px]'
                            } font-semibold leading-tight truncate`}
                          >
                            {event.title}
                          </div>
                          {!isCompact && (
                            <div
                              className={`${
                                fitMobileWidth ? 'text-[8.5px]' : 'text-[10px]'
                              } font-mono tabular-nums opacity-80 mt-0.5 truncate`}
                            >
                              {formatTime(event.start, timeZone)}
                              {!fitMobileWidth && event.location ? ` · ${event.location}` : ''}
                            </div>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderModeToggle = (compact = false) => (
    <div
      className="inline-flex items-center p-0.5 rounded-lg border border-[#DDE1E6] dark:border-[#2A2F38] bg-[#FAFAFB] dark:bg-[#121519] shrink-0"
      role="group"
      aria-label="Tipus de vista setmanal"
    >
      <button
        type="button"
        onClick={() => setMode('days')}
        aria-pressed={mode === 'days'}
        className={`${
          compact ? 'h-7 px-2 text-[11px] gap-1' : 'min-h-[34px] px-2.5 text-xs gap-1.5'
        } rounded-md font-medium inline-flex items-center transition-colors cursor-pointer whitespace-nowrap ${
          mode === 'days'
            ? 'bg-upf-600 text-white shadow-xs'
            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
        }`}
      >
        <List className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
        <span>Per dies</span>
      </button>
      <button
        type="button"
        onClick={() => setMode('grid')}
        aria-pressed={mode === 'grid'}
        className={`${
          compact ? 'h-7 px-2 text-[11px] gap-1' : 'min-h-[34px] px-2.5 text-xs gap-1.5'
        } rounded-md font-medium inline-flex items-center transition-colors cursor-pointer whitespace-nowrap ${
          mode === 'grid'
            ? 'bg-upf-600 text-white shadow-xs'
            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
        }`}
      >
        <LayoutGrid className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
        <span>Setmana</span>
      </button>
    </div>
  );

  // Vista horitzontal a pantalla completa al mòbil quan l'usuari activa "Setmana"
  if (isMobileFullscreenGrid) {
    return (
      <div
        className={`${
          isPortrait ? 'mobile-landscape-stage' : 'fixed inset-0'
        } z-[45] bg-[#F2F3F5] dark:bg-[#0E1013] flex flex-col`}
      >
        {/* Barra superior compacta */}
        <div className="shrink-0 h-11 px-3 bg-white dark:bg-[#14161A] border-t-[3px] border-t-upf-600 border-b border-[#DDE1E6] dark:border-[#2A2F38] flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-50 whitespace-nowrap">
              Setmana
            </h2>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 capitalize truncate">
              {formatWeekRange(weekStart, timeZone)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {renderModeToggle(true)}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onChangeWeek('prev')}
                aria-label="Setmana anterior"
                className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171A1F] text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onChangeWeek('today')}
                className="h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171A1F] text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
              >
                Avui
              </button>
              <button
                type="button"
                onClick={() => onChangeWeek('next')}
                aria-label="Setmana següent"
                className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171A1F] text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Graella setmanal ajustada a tot l'ample horitzontal */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden subtle-scroll bg-white dark:bg-[#171A1F]">
          {renderGridContent(MOBILE_LANDSCAPE_HOUR_HEIGHT, true)}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Barra superior de control de setmana + selector entre Per dies i Setmana */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Setmana
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5 capitalize">
            {formatWeekRange(weekStart, timeZone)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Selector de vista: Per dies / Setmana */}
          {renderModeToggle(false)}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeWeek('prev')}
              aria-label="Setmana anterior"
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#171A1F] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeWeek('today')}
              className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#171A1F] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Avui
            </button>
            <button
              type="button"
              onClick={() => onChangeWeek('next')}
              aria-label="Setmana següent"
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#171A1F] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Mode 1: Vista per dies (agenda diària) */}
      {mode === 'days' ? (
        <div className="space-y-4">
          {/* Selector de dies de la setmana */}
          <div className="grid grid-cols-7 gap-1.5 bg-white dark:bg-[#171A1F] p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800">
            {weekDays.map((day) => {
              const isSelected = isSameDay(day, selectedDay);
              const isToday = isSameDay(day, now);
              const hasEvents = events.some((ev) => eventOccursOnDay(ev, day));

              return (
                <button
                  key={`picker-${day.toISOString()}`}
                  type="button"
                  onClick={() => setSelectedDay(day)}
                  className={`min-h-[60px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-upf-600 text-white'
                      : isToday
                      ? 'bg-upf-50 dark:bg-upf-950/35 text-upf-700 dark:text-upf-300 border border-upf-200/80 dark:border-upf-900/60'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span
                    className={`text-[10.5px] font-medium ${
                      isSelected ? 'text-upf-100' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {formatShortWeekday(day, timeZone)}
                  </span>
                  <span className="text-sm font-display font-bold tabular-nums">
                    {day.getDate()}
                  </span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
                      hasEvents
                        ? isSelected
                          ? 'bg-white'
                          : 'bg-upf-500'
                        : 'bg-transparent'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>

          {/* Llista d'activitats del dia seleccionat */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#171A1F] p-4 sm:p-5 space-y-4">
            <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50 capitalize">
                {formatFullDate(selectedDay, timeZone)}
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                {selectedDayEvents.length}{' '}
                {selectedDayEvents.length === 1 ? 'activitat' : 'activitats'}
              </span>
            </div>

            {selectedDayEvents.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                No tens classes ni esdeveniments aquest dia.
              </p>
            ) : (
              <div className="space-y-2.5">
                {selectedAllDay.map((ev) => {
                  const style = getPastelStyleForTitle(ev.title);
                  return (
                    <button
                      key={`agenda-allday-${ev.id}`}
                      type="button"
                      onClick={() => onSelectEvent(ev)}
                      className={`w-full text-left rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 hover:brightness-95 dark:hover:brightness-110 transition-[filter] cursor-pointer ${style.cardClass}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: style.dotColor }}
                          aria-hidden="true"
                        />
                        <span className="text-sm font-semibold truncate">{ev.title}</span>
                      </div>
                      <span className="text-[11px] font-mono opacity-80 shrink-0">
                        Tot el dia
                      </span>
                    </button>
                  );
                })}

                {selectedTimed.map((ev) => {
                  const style = getPastelStyleForTitle(ev.title);
                  return (
                    <button
                      key={`agenda-${ev.id}`}
                      type="button"
                      onClick={() => onSelectEvent(ev)}
                      className={`w-full text-left rounded-xl border px-3.5 py-3 flex items-start gap-3 hover:brightness-95 dark:hover:brightness-110 transition-[filter] cursor-pointer ${style.cardClass}`}
                    >
                      <span
                        className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                        style={{ backgroundColor: style.dotColor }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-sm font-semibold leading-snug">{ev.title}</div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs opacity-80">
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            {formatEventTimeRange(ev, timeZone)}
                          </span>
                          {ev.location && (
                            <span className="inline-flex items-center gap-1 truncate max-w-full">
                              <MapPin className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{ev.location}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Mode 2: Graella setmanal completa (ordinador i tauleta) */
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#171A1F] overflow-hidden">
          <div className="overflow-x-auto subtle-scroll">
            {renderGridContent(DESKTOP_HOUR_HEIGHT, false)}
          </div>
        </div>
      )}
    </div>
  );
}
