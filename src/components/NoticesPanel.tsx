import { useState } from 'react';
import { Bell, CalendarPlus, Check, Copy, Loader2, Smartphone } from 'lucide-react';
import {
  CalendarEvent,
  CalendarItem,
  DailyDigestSettings,
  ReminderItem,
} from '../types/calendar';
import { buildCompactDailySummary } from '../utils/dateUtils';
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
  onCreateDailyCalendarReminder: (calendarId: string, timeHHMM: string) => Promise<void>;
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
  onCreateDailyCalendarReminder,
}: NoticesPanelProps) {
  const [copied, setCopied] = useState(false);
  const [showConfirmDaily, setShowConfirmDaily] = useState(false);
  const [isCreatingDaily, setIsCreatingDaily] = useState(false);
  const [dailySuccess, setDailySuccess] = useState<string | null>(null);
  const [dailyError, setDailyError] = useState<string | null>(null);

  const summary = buildCompactDailySummary(events, reminders, now, timeZone);
  const targetCalendar =
    writableCalendars.find((c) => c.primary) || writableCalendars[0] || null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summary.fullText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleConfirmDaily = async () => {
    if (!targetCalendar) return;
    setIsCreatingDaily(true);
    setDailyError(null);
    setDailySuccess(null);
    try {
      await onCreateDailyCalendarReminder(targetCalendar.id, settings.time);
      setShowConfirmDaily(false);
      setDailySuccess(
        `S'ha creat l'avís diari recurrent a les ${settings.time} al calendari «${targetCalendar.summary}».`
      );
    } catch (err) {
      setDailyError(
        err instanceof Error
          ? err.message
          : "No s'ha pogut crear el recordatori recurrent."
      );
    } finally {
      setIsCreatingDaily(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          Resum diari i avisos
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Rep cada matí un resum breu en poques línies amb les teves classes i deures d&apos;avui.
        </p>
      </div>

      {/* Configuració del resum de les 08:00 */}
      <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Notificació diària del matí
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              S&apos;envia quan tens SecretàrIA oberta a l&apos;hora indicada.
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

        {/* Vista prèvia compacta */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Vista prèvia compacta ({settings.time})</span>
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
          <div className="space-y-0.5 text-sm text-slate-700 dark:text-slate-300 font-mono text-[13px] leading-snug">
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
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Avisos al mòbil amb el navegador tancat
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Per rebre una alerta push al mòbil cada dia a les {settings.time} fins i tot amb
              l&apos;app tancada, pots crear un recordatori diari recurrent directament al teu Google Calendar.
            </p>
          </div>
        </div>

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
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <CalendarPlus className="w-4 h-4" />
            <span>Afegeix avís diari a les {settings.time} a Google Calendar</span>
          </button>
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 p-4 space-y-3">
            <p className="text-sm text-slate-800 dark:text-slate-200">
              Vols crear un esdeveniment diari recurrent («SecretàrIA · Repassa les classes d’avui») a les{' '}
              <strong className="font-mono">{settings.time}</strong> al calendari{' '}
              <strong>{targetCalendar?.summary}</strong>?
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isCreatingDaily}
                onClick={handleConfirmDaily}
                className="min-h-[38px] px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isCreatingDaily && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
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

      {/* Instal·lació al mòbil com a app (PWA) */}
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
    </div>
  );
}
