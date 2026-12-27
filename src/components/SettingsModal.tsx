import { useEffect, useMemo, useState } from 'react';
import { Bell, CalendarSync, Loader2, X } from 'lucide-react';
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
  startOfDay,
} from '../utils/dateUtils';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { DailyDigestSyncResult } from '../services/calendarApi';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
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

export function SettingsModal({
  isOpen,
  onClose,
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
}: SettingsModalProps) {
  const { isInstalled } = usePWAInstall();
  const [showConfirmSync, setShowConfirmSync] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const targetCalendar =
    writableCalendars.find((c) => c.id === settings.syncedCalendarId) ||
    writableCalendars.find((c) => c.primary) ||
    writableCalendars[0] ||
    null;

  const activeDaysCount = useMemo(() => {
    const base = startOfDay(now);
    let count = 0;
    for (let i = 0; i < DAILY_DIGEST_DAYS_AHEAD; i += 1) {
      const day = addDays(base, i);
      const daySummary = buildCompactDailySummary(events, reminders, day, timeZone);
      if (settings.onlyWithEvents && !daySummary.hasEvents) continue;
      count += 1;
    }
    return count;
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

  if (!isOpen) return null;

  const handleConfirmSync = async () => {
    if (!targetCalendar) return;
    setIsSyncing(true);
    setSyncError(null);
    setSyncMessage(null);
    try {
      const res = await onSyncDailyCalendarDigest(
        targetCalendar.id,
        settings.time,
        settings.onlyWithEvents,
        currentFingerprint
      );
      setShowConfirmSync(false);
      setSyncMessage(
        `Actualitzat (${res.activeDays} ${
          res.activeDays === 1 ? 'dia' : 'dies'
        } a les ${settings.time}).`
      );
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : "No s'han pogut actualitzar els avisos."
      );
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative w-full sm:max-w-md max-h-[86vh] bg-white dark:bg-[#171A1F] border border-[#DDE1E6] dark:border-[#2A2F38] rounded-t-2xl sm:rounded-xl shadow-2xl flex flex-col overflow-hidden animate-drawer-in">
        {/* Agafador mòbil */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
        </div>

        {/* Capçalera */}
        <div className="px-5 py-3.5 border-b border-[#DDE1E6] dark:border-[#2A2F38] flex items-center justify-between gap-3">
          <h2
            id="settings-modal-title"
            className="font-display text-base font-bold text-[#1F242B] dark:text-slate-100"
          >
            Ajustos
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tanca ajustos"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto subtle-scroll space-y-5">
          {/* Resum matinal compacte */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#1F242B] dark:text-slate-100">
                  Avís diari del matí
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Resum breu de classes i esdeveniments.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="time"
                  value={settings.time}
                  onChange={(e) => onUpdateSettings({ time: e.target.value, lastSentDate: '' })}
                  aria-label="Hora de l'avís diari"
                  className="min-h-[34px] px-2 rounded-lg border border-[#DDE1E6] dark:border-[#323844] bg-[#FAFAFB] dark:bg-[#121519] text-xs font-mono tabular-nums text-[#1F242B] dark:text-slate-100"
                />
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.enabled}
                  onClick={() => onUpdateSettings({ enabled: !settings.enabled })}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    settings.enabled
                      ? 'bg-upf-600 text-white hover:bg-upf-700'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {settings.enabled ? 'Actiu' : 'No'}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-[#2A2F38]">
              <span className="text-xs text-slate-700 dark:text-slate-300">
                Només dies amb classes o esdeveniments
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.onlyWithEvents}
                onClick={() => onUpdateSettings({ onlyWithEvents: !settings.onlyWithEvents })}
                className={`min-h-[30px] px-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                  settings.onlyWithEvents
                    ? 'bg-upf-600 text-white hover:bg-upf-700'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {settings.onlyWithEvents ? 'Sí' : 'No'}
              </button>
            </div>

            {/* Sincronització compacta amb Google Calendar */}
            <div className="pt-2 space-y-2">
              {hasPendingChanges && (
                <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 rounded-lg px-2.5 py-1.5">
                  Hi ha canvis recents a l&apos;horari pendents de sincronitzar.
                </p>
              )}
              {syncMessage && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  {syncMessage}
                </p>
              )}
              {syncError && (
                <p className="text-[11px] text-red-700 dark:text-red-400">
                  {syncError}
                </p>
              )}

              {!showConfirmSync ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!targetCalendar}
                    onClick={() => setShowConfirmSync(true)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                      hasPendingChanges
                        ? 'bg-upf-600 hover:bg-upf-700 text-white'
                        : 'border border-[#DDE1E6] dark:border-[#323844] bg-white dark:bg-[#121519] hover:bg-slate-50 dark:hover:bg-slate-800 text-[#1F242B] dark:text-slate-200'
                    }`}
                  >
                    <CalendarSync className="w-3.5 h-3.5" />
                    <span>Sincronitza a Google Calendar</span>
                  </button>

                  <button
                    type="button"
                    onClick={onTestSummary}
                    className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>Prova</span>
                  </button>
                </div>
              ) : (
                <div className="rounded-lg border border-[#DDE1E6] dark:border-[#323844] bg-[#FAFAFB] dark:bg-[#121519] p-3 space-y-2.5">
                  <p className="text-xs text-[#1F242B] dark:text-slate-200 leading-relaxed">
                    Es crearan/actualitzaran els avisos de les{' '}
                    <strong className="font-mono">{settings.time}</strong> per a{' '}
                    <strong>{activeDaysCount}</strong>{' '}
                    {activeDaysCount === 1 ? 'dia' : 'dies'} dels propers{' '}
                    {DAILY_DIGEST_DAYS_AHEAD} a <strong>{targetCalendar?.summary}</strong>.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={handleConfirmSync}
                      className="min-h-[34px] px-3 rounded-lg bg-upf-600 hover:bg-upf-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isSyncing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Confirma</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowConfirmSync(false)}
                      className="min-h-[34px] px-2.5 rounded-lg text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Cancel·la
                    </button>
                  </div>
                </div>
              )}

              {permission !== 'granted' && permission !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => void onRequestPermission()}
                  className="text-xs font-medium text-upf-700 dark:text-upf-400 hover:underline cursor-pointer block pt-1"
                >
                  Activa avisos del navegador
                </button>
              )}
            </div>
          </section>

          {/* Instal·lació al mòbil: només visible si encara no està instal·lada */}
          {!isInstalled && (
            <section className="pt-4 border-t border-[#DDE1E6] dark:border-[#2A2F38] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#1F242B] dark:text-slate-100">
                  App al mòbil
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Afegeix-la a la pantalla d&apos;inici.
                </p>
              </div>
              <PWAInstallButton variant="card" />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
