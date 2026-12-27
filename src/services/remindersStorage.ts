import {
  CalendarEvent,
  CalendarItem,
  DailyDigestSettings,
  ReminderCategory,
  ReminderItem,
  TodoScope,
} from '../types/calendar';

const STORAGE_KEY = 'secretaria_reminders_v1';
const SELECTED_CALENDARS_KEY = 'secretaria_selected_calendars_v1';
const DIGEST_SETTINGS_KEY = 'secretaria_daily_digest_v1';
const CALENDAR_SNAPSHOT_PREFIX = 'secretaria_calendar_snapshot_v1_';

export interface CalendarSnapshot {
  calendars: CalendarItem[];
  events: CalendarEvent[];
  savedAt: string;
}

interface SerializedCalendarEvent extends Omit<CalendarEvent, 'start' | 'end'> {
  start: string;
  end: string;
}

export function loadCalendarSnapshot(uid: string): CalendarSnapshot | null {
  try {
    const raw = window.localStorage.getItem(`${CALENDAR_SNAPSHOT_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      calendars?: CalendarItem[];
      events?: SerializedCalendarEvent[];
      savedAt?: string;
    };
    if (!parsed || !Array.isArray(parsed.calendars) || !Array.isArray(parsed.events)) {
      return null;
    }
    const events: CalendarEvent[] = parsed.events
      .filter((ev) => ev && typeof ev.id === 'string' && ev.start && ev.end)
      .map((ev) => ({
        ...ev,
        start: new Date(ev.start),
        end: new Date(ev.end),
      }))
      .filter((ev) => !Number.isNaN(ev.start.getTime()) && !Number.isNaN(ev.end.getTime()));

    return {
      calendars: parsed.calendars,
      events,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
    };
  } catch {
    return null;
  }
}

export function saveCalendarSnapshot(
  uid: string,
  calendars: CalendarItem[],
  events: CalendarEvent[]
): void {
  try {
    const payload = {
      calendars,
      events: events.map((ev) => ({
        ...ev,
        start: ev.start.toISOString(),
        end: ev.end.toISOString(),
      })),
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(`${CALENDAR_SNAPSHOT_PREFIX}${uid}`, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
}

export function clearCalendarSnapshot(uid?: string | null): void {
  if (!uid) return;
  try {
    window.localStorage.removeItem(`${CALENDAR_SNAPSHOT_PREFIX}${uid}`);
  } catch {
    // ignore
  }
}

export function inferReminderScope(item: Pick<ReminderItem, 'scope' | 'category'>): TodoScope {
  if (item.scope === 'uni' || item.scope === 'personal') {
    return item.scope;
  }
  return item.category === 'deure' || item.category === 'estudi' ? 'uni' : 'personal';
}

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
  dueDate?: string,
  scope?: TodoScope
): ReminderItem {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `rem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    text: text.trim(),
    category,
    scope: scope ?? inferReminderScope({ category }),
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
          onlyWithEvents:
            typeof parsed.onlyWithEvents === 'boolean' ? parsed.onlyWithEvents : true,
          lastSentDate: typeof parsed.lastSentDate === 'string' ? parsed.lastSentDate : '',
          syncedCalendarId:
            typeof parsed.syncedCalendarId === 'string' ? parsed.syncedCalendarId : undefined,
          lastSyncedAt:
            typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : undefined,
          lastSyncedFingerprint:
            typeof parsed.lastSyncedFingerprint === 'string'
              ? parsed.lastSyncedFingerprint
              : undefined,
        };
      }
    }
  } catch {
    // ignore
  }
  return {
    enabled: true,
    time: '08:00',
    onlyWithEvents: true,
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
