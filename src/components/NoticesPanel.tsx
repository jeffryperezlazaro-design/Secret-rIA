import { useMemo, useState } from 'react';
import { Bell, CalendarSync, Check, Copy, Loader2, Smartphone } from 'lucide-react';
import {
  CalendarEvent,
  CalendarItem,
  DailyDigestSettings,
  ReminderItem,
} from '../types/calendar';
import {
  addDays,
  buildCompactDailySummary,
  buildDigestFingerprint,
  DAILY_DIGEST_DAYS_AHEAD,
  formatDayMonth,
  formatShortWeekday,
  startOfDay,
} from '../utils/dateUtils';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { DailyDigestSyncResult } from '../services/calendarApi';
import { PWAInstallButton } from './PWAInstallButton';

interface NoticesPanelProps {
  events: CalendarEvent[];
  reminders: ReminderItem[];
  now: Date;
  timeZone: string;
  settings: DailyDigestSettings;
  onUpdateSettings: (patch: Partial<DailyDigestSettings>) => void;
  permission: NotificationPermission | 'unsupported';
  onRequestPermission: () => Promise<NotificationPermission | 'unsupported'>;
  onTestSummary: () => void;
  writableCalendars: CalendarItem[];
  onSyncDailyCalendarDigest: (
    calendarId: string,
    timeHHMM: string,
    onlyWithEvents: boolean,
    fingerprint: string
  ) => Promise<DailyDigestSyncResult>;
}

export function NoticesPanel({
  events,
  reminders,
  now,
  timeZone,
  settings,
  onUpdateSettings,
  permission,
  onRequestPermission,
  onTestSummary,
  writableCalendars,
  onSyncDailyCalendarDigest,
}: NoticesPanelProps) {
  const { isInstalled } = usePWAInstall();
  const [copied, setCopied] = useState(false);
  const [showConfirmDaily, setShowConfirmDaily] = useState(false);
  const [isSyncingDaily, setIsSyncingDaily] = useState(false);
  const [dailySuccess, setDailySuccess] = useState<string | null>(null);
  const [dailyError, setDailyError] = useState<string | null>(null);

  const summary = useMemo(
    () => buildCompactDailySummary(events, reminders, now, timeZone),
    [events, reminders, now, timeZone]
  );

  const targetCalendar =
    writableCalendars.find((c) => c.id === settings.syncedCalendarId) ||
    writableCalendars.find((c) => c.primary) ||
    writableCalendars[0] ||
    null;

  const upcomingPlan = useMemo(() => {
    const base = startOfDay(now);
    const active: Array<{ date: Date; label: string; countText: string }> = [];
    for (let i = 0; i < DAILY_DIGEST_DAYS_AHEAD; i += 1) {
      const day = addDays(base, i);
      const daySummary = buildCompactDailySummary(events, reminders, day, timeZone);
      if (settings.onlyWithEvents && !daySummary.hasEvents) continue;
      active.push({
        date: day,
        label: `${formatShortWeekday(day, timeZone)} ${formatDayMonth(day, timeZone)}`,
        countText: daySummary.hasEvents ? daySummary.title : 'Dia lliure',
      });
    }
    return active;
  }, [events, reminders, now, timeZone, settings.onlyWithEvents]);

  const currentFingerprint = useMemo(
    () =>
      buildDigestFingerprint(
        events,
        reminders,
        now,
        timeZone,
        settings.time,
        settings.onlyWithEvents,
        DAILY_DIGEST_DAYS_AHEAD
      ),
    [events, reminders, now, timeZone, settings.time, settings.onlyWithEvents]
  );

  const hasSyncedBefore = Boolean(settings.lastSyncedAt && settings.syncedCalendarId);
  const hasPendingChanges =
    hasSyncedBefore && settings.lastSyncedFingerprint !== currentFingerprint;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summary.fullText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleConfirmSync = async () => {
    if (!targetCalendar) return;
    setIsSyncingDaily(true);
    setDailyError(null);
    setDailySuccess(null);
    try {
      const res = await onSyncDailyCalendarDigest(
        targetCalendar.id,
        settings.time,
        settings.onlyWithEvents,
        currentFingerprint
      );
      setShowConfirmDaily(false);
      const parts: string[] = [];
      if (res.created > 0) parts.push(`${res.created} creats`);
      if (res.updated > 0) parts.push(`${res.updated} actualitzats`);
      if (res.deleted > 0) parts.push(`${res.deleted} eliminats`);
      if (parts.length === 0) {
        setDailySuccess(
          `Tot ja estava al dia (${res.activeDays} ${
            res.activeDays === 1 ? 'dia amb horari' : 'dies amb horari'
          } a les ${settings.time}).`
        );
      } else {
        setDailySuccess(
          `Avisos de les ${settings.time} sincronitzats a «${targetCalendar.summary}» (${parts.join(', ')}).`
        );
      }
    } catch (err) {
      setDailyError(
        err instanceof Error
          ? err.message
          : "No s'han pogut sincronitzar els recordatoris matinals."
      );
    } finally {
      setIsSyncingDaily(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          Resum diari i avisos
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Rep cada matí un resum clar amb l&apos;horari del dia (classes i esdeveniments) només quan tens activitat.
        </p>
      </div>

      {/* Configuració del resum de les 08:00 */}
      <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Recordatori diari del matí
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Avís dins l&apos;app i al navegador a l&apos;hora indicada.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="time"
              value={settings.time}
              onChange={(e) => onUpdateSettings({ time: e.target.value, lastSentDate: '' })}
              aria-label="Hora de la notificació diària"
              className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              role="switch"
              aria-checked={settings.enabled}
              onClick={() => onUpdateSettings({ enabled: !settings.enabled })}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                settings.enabled
                  ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {settings.enabled ? 'Activat' : 'Desactivat'}
            </button>
          </div>
        </div>

        {/* Opció: només els dies amb classes o esdeveniments */}
        <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Només els dies amb classes o esdeveniments
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Omet automàticament els dies lliures, festius i caps de setmana sense horari.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.onlyWithEvents}
            onClick={() => onUpdateSettings({ onlyWithEvents: !settings.onlyWithEvents })}
            className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
              settings.onlyWithEvents
                ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {settings.onlyWithEvents ? 'Sí' : 'No'}
          </button>
        </div>

        {/* Vista prèvia compacta */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">
              Vista prèvia d&apos;avui ({settings.time})
              {settings.onlyWithEvents && !summary.hasEvents ? ' · no s’enviarà' : ''}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copiat' : 'Copia'}</span>
            </button>
          </div>
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {summary.title}
          </p>
          <div className="space-y-0.5 text-slate-700 dark:text-slate-300 font-mono text-[13px] leading-snug">
            {summary.lines.map((line, idx) => (
              <p key={idx}>{line}</p>
            ))}
          </div>
        </div>

        {/* Accions de notificació */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onTestSummary}
            className="min-h-[42px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            <span>Envia prova ara</span>
          </button>

          {permission !== 'granted' && permission !== 'unsupported' && (
            <button
              type="button"
              onClick={onRequestPermission}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium cursor-pointer"
            >
              Activa avisos del navegador
            </button>
          )}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Estat dels avisos del navegador:{' '}
          <span className="font-medium text-slate-700 dark:text-slate-300">
            {permission === 'granted'
              ? 'Activats'
              : permission === 'denied'
              ? 'Bloquejats pel navegador'
              : permission === 'unsupported'
              ? 'No disponibles (s’utilitzen avisos dins l’app)'
              : 'Pendents d’activar'}
          </span>
        </p>
      </section>

      {/* Notificació nativa al mòbil amb l'app tancada (via Google Calendar) */}
      <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
            <Smartphone className="w-4.5 h-4.5" />
          </div>
          <div className="space-y-1 min-w-0 flex-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Avisos al mòbil amb el resum diari (Google Calendar)
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Crea i actualitza recordatoris a les{' '}
              <span className="font-mono font-medium">{settings.time}</span> per als propers{' '}
              {DAILY_DIGEST_DAYS_AHEAD} dies directament a Google Calendar amb el resum real de les
              classes i esdeveniments de cada dia, saltant els dies buits.
            </p>
          </div>
        </div>

        {hasPendingChanges && (
          <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 rounded-lg px-3 py-2">
            Hi ha canvis recents a l&apos;horari o a la configuració. Prem per actualitzar els avisos de les {settings.time} a Google Calendar.
          </p>
        )}

        {hasSyncedBefore && !hasPendingChanges && (
          <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60 rounded-lg px-3 py-2">
            Sincronitzat amb el teu horari actual ({upcomingPlan.length}{' '}
            {upcomingPlan.length === 1 ? 'dia actiu' : 'dies actius'} en els propers{' '}
            {DAILY_DIGEST_DAYS_AHEAD} dies).
          </p>
        )}

        {dailySuccess && (
          <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900/60 rounded-lg px-3 py-2">
            {dailySuccess}
          </p>
        )}

        {dailyError && (
          <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 rounded-lg px-3 py-2">
            {dailyError}
          </p>
        )}

        {!showConfirmDaily ? (
          <button
            type="button"
            disabled={!targetCalendar}
            onClick={() => setShowConfirmDaily(true)}
            className={`min-h-[42px] px-4 rounded-xl text-sm font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 ${
              hasPendingChanges
                ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
            }`}
          >
            <CalendarSync className="w-4 h-4" />
            <span>
              {hasSyncedBefore
                ? `Actualitza avisos de les ${settings.time} (${upcomingPlan.length} dies)`
                : `Sincronitza avisos de les ${settings.time} a Google Calendar`}
            </span>
          </button>
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 p-4 space-y-3">
            <p className="text-sm text-slate-800 dark:text-slate-200">
              Vols sincronitzar els avisos de les{' '}
              <strong className="font-mono">{settings.time}</strong> al calendari{' '}
              <strong>{targetCalendar?.summary}</strong> per als propers{' '}
              {DAILY_DIGEST_DAYS_AHEAD} dies?
              {settings.onlyWithEvents
                ? ` Només s'inclouran els ${upcomingPlan.length} dies amb classes o esdeveniments; els dies lliures s'eliminaran si existien.`
                : ` S'inclouran els ${upcomingPlan.length} dies.`}
            </p>
            {upcomingPlan.length > 0 && (
              <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1 max-h-36 overflow-y-auto subtle-scroll border-t border-slate-200/70 dark:border-slate-800 pt-2">
                {upcomingPlan.map((item) => (
                  <li key={item.date.toISOString()} className="flex items-center justify-between gap-2 tabular-nums">
                    <span className="capitalize font-medium text-slate-700 dark:text-slate-300">
                      {item.label}
                    </span>
                    <span className="truncate">{item.countText}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isSyncingDaily}
                onClick={handleConfirmSync}
                className="min-h-[38px] px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSyncingDaily && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirma</span>
              </button>
              <button
                type="button"
                onClick={() => setShowConfirmDaily(false)}
                className="min-h-[38px] px-3 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel·la
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Instal·lació al mòbil com a app (PWA): oculta quan ja està instal·lada */}
      {!isInstalled && (
        <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Instal·la SecretàrIA al mòbil
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Afegeix-la a la pantalla d&apos;inici del teu Android o iPhone per obrir-la a pantalla completa amb icona pròpia, igual que una aplicació nativa.
            </p>
          </div>
          <div>
            <PWAInstallButton variant="card" />
          </div>
        </section>
      )}
    </div>
  );
}
