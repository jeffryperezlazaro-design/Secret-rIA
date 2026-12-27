import { useCallback, useEffect, useState } from 'react';
import { CalendarEvent, DailyDigestSettings, ReminderItem } from '../types/calendar';
import {
  loadDailyDigestSettings,
  saveDailyDigestSettings,
} from '../services/remindersStorage';
import { buildCompactDailySummary, formatLocalIsoDate } from '../utils/dateUtils';

export function useDailyDigest(
  events: CalendarEvent[],
  reminders: ReminderItem[],
  now: Date,
  timeZone: string,
  onInAppToast: (title: string, message: string, durationMs?: number) => void
) {
  const [settings, setSettings] = useState<DailyDigestSettings>(() =>
    loadDailyDigestSettings()
  );

  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  });

  useEffect(() => {
    saveDailyDigestSettings(settings);
  }, [settings]);

  const requestNotificationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermission('unsupported');
      return 'unsupported' as const;
    }
    const result = await Notification.requestPermission();
    setPermission(result);
    return result;
  }, []);

  const fireSummaryNotification = useCallback(
    (isTest = false) => {
      const summary = buildCompactDailySummary(events, reminders, now, timeZone);
      if (!isTest && settings.onlyWithEvents && !summary.hasEvents) {
        return;
      }

      const bodyText = summary.lines.join('\n');
      const titleText = isTest ? `Resum matinal · ${summary.title}` : summary.title;

      onInAppToast(titleText, bodyText, 9000);

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(titleText, {
            body: bodyText,
            tag: 'secretaria-daily-digest',
          });
        } catch {
          // Alguns navegadors/iframes no permeten new Notification directament
        }
      }
    },
    [events, reminders, now, timeZone, settings.onlyWithEvents, onInAppToast]
  );

  // Comprova cada segon (via `now`) si ja toca enviar el resum diari (p. ex. 08:00)
  useEffect(() => {
    if (!settings.enabled) return;
    const todayIso = formatLocalIsoDate(now);
    if (settings.lastSentDate === todayIso) return;

    const [targetH, targetM] = settings.time.split(':').map(Number);
    if (Number.isNaN(targetH) || Number.isNaN(targetM)) return;

    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const targetMinutes = targetH * 60 + targetM;

    // Si és l'hora exacta (o dins d'una finestra de 10 minuts en obrir l'app), envia el resum
    if (currentMinutes >= targetMinutes && currentMinutes <= targetMinutes + 10) {
      setSettings((prev) => ({ ...prev, lastSentDate: todayIso }));
      fireSummaryNotification(false);
    }
  }, [now, settings.enabled, settings.time, settings.lastSentDate, fireSummaryNotification]);

  const updateSettings = useCallback((patch: Partial<DailyDigestSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  return {
    settings,
    updateSettings,
    permission,
    requestNotificationPermission,
    fireSummaryNotification,
  };
}
