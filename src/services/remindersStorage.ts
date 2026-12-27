import { DailyDigestSettings, ReminderCategory, ReminderItem } from '../types/calendar';

const STORAGE_KEY = 'secretaria_reminders_v1';
const SELECTED_CALENDARS_KEY = 'secretaria_selected_calendars_v1';
const DIGEST_SETTINGS_KEY = 'secretaria_daily_digest_v1';

export function loadReminders(): ReminderItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ReminderItem =>
        item &&
        typeof item.id === 'string' &&
        typeof item.text === 'string' &&
        typeof item.completed === 'boolean'
    );
  } catch {
    return [];
  }
}

export function saveReminders(items: ReminderItem[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

export function createReminder(
  text: string,
  category: ReminderCategory,
  dueDate?: string
): ReminderItem {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `rem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    text: text.trim(),
    category,
    dueDate: dueDate || undefined,
    completed: false,
    createdAt: new Date().toISOString(),
    syncSource: 'local',
  };
}

export function loadSavedCalendarSelection(): string[] | null {
  try {
    const raw = window.localStorage.getItem(SELECTED_CALENDARS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every((id) => typeof id === 'string')
      ? parsed
      : null;
  } catch {
    return null;
  }
}

export function saveCalendarSelection(ids: string[]): void {
  try {
    window.localStorage.setItem(SELECTED_CALENDARS_KEY, JSON.stringify(ids));
  } catch {
    // ignore quota errors
  }
}

export function loadDailyDigestSettings(): DailyDigestSettings {
  try {
    const raw = window.localStorage.getItem(DIGEST_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.time === 'string' && typeof parsed.enabled === 'boolean') {
        return {
          enabled: parsed.enabled,
          time: parsed.time,
          lastSentDate: typeof parsed.lastSentDate === 'string' ? parsed.lastSentDate : '',
        };
      }
    }
  } catch {
    // ignore
  }
  return {
    enabled: true,
    time: '08:00',
    lastSentDate: '',
  };
}

export function saveDailyDigestSettings(settings: DailyDigestSettings): void {
  try {
    window.localStorage.setItem(DIGEST_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
