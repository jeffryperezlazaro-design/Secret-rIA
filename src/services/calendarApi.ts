import { CalendarEvent, CalendarItem, ParsedEventDraft, ReminderItem } from '../types/calendar';
import {
  addDays,
  buildCompactDailySummary,
  DAILY_DIGEST_DAYS_AHEAD,
  endOfDay,
  parseLocalDateString,
  startOfDay,
} from '../utils/dateUtils';
import { isUniversityCalendar, sortCalendars } from '../utils/universityMatcher';

const API_BASE = 'https://www.googleapis.com/calendar/v3';

const FALLBACK_COLORS = [
  '#F97316',
  '#14B8A6',
  '#8B5CF6',
  '#3B82F6',
  '#EAB308',
  '#EC4899',
  '#C8102E',
  '#10B981',
];

export class CalendarApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'CalendarApiError';
    this.status = status;
    this.code = code;
  }
}

interface GoogleCalendarListItem {
  id: string;
  summary?: string;
  summaryOverride?: string;
  description?: string;
  timeZone?: string;
  backgroundColor?: string;
  foregroundColor?: string;
  primary?: boolean;
  accessRole?: string;
  hidden?: boolean;
}

interface GoogleEventItem {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  hangoutLink?: string;
  status?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
  organizer?: { displayName?: string; email?: string };
  conferenceData?: {
    entryPoints?: Array<{ entryPointType?: string; uri?: string }>;
  };
  extendedProperties?: {
    private?: Record<string, string>;
  };
}

async function fetchJson<T>(
  url: string,
  accessToken: string,
  options?: RequestInit
): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let apiMessage = "No s'ha pogut connectar amb Google Calendar.";
    let apiCode: string | undefined;
    try {
      const errBody = await response.json();
      apiMessage = errBody?.error?.message || apiMessage;
      apiCode = errBody?.error?.errors?.[0]?.reason || errBody?.error?.status;
    } catch {
      // ignore JSON parse errors
    }
    throw new CalendarApiError(apiMessage, response.status, apiCode);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function fetchUserCalendars(accessToken: string): Promise<CalendarItem[]> {
  const params = new URLSearchParams({
    showHidden: 'false',
    maxResults: '250',
  });

  const data = await fetchJson<{ items?: GoogleCalendarListItem[] }>(
    `${API_BASE}/users/me/calendarList?${params.toString()}`,
    accessToken
  );

  const rawItems = data.items ?? [];
  const mapped: CalendarItem[] = rawItems.map((item, idx) => {
    const summary = item.summaryOverride || item.summary || 'Calendari sense nom';
    const isUniversity = isUniversityCalendar(summary, item.description, item.id);
    const isWritable = item.accessRole === 'owner' || item.accessRole === 'writer';
    return {
      id: item.id,
      summary,
      description: item.description,
      timeZone: item.timeZone,
      backgroundColor: item.backgroundColor || FALLBACK_COLORS[idx % FALLBACK_COLORS.length],
      foregroundColor: item.foregroundColor,
      primary: Boolean(item.primary),
      accessRole: item.accessRole,
      isUniversity,
      isWritable,
    };
  });

  return sortCalendars(mapped);
}

async function fetchEventsForCalendar(
  accessToken: string,
  calendar: CalendarItem,
  timeMin: Date,
  timeMax: Date,
  timeZone: string
): Promise<CalendarEvent[]> {
  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    timeZone,
    maxResults: '500',
  });

  const encodedId = encodeURIComponent(calendar.id);
  const data = await fetchJson<{ items?: GoogleEventItem[] }>(
    `${API_BASE}/calendars/${encodedId}/events?${params.toString()}`,
    accessToken
  );

  const items = data.items ?? [];
  const events: CalendarEvent[] = [];

  for (const item of items) {
    if (item.status === 'cancelled') continue;
    if (item.extendedProperties?.private?.secretariaDigest === 'true') continue;
    if (!item.start || !item.end) continue;

    const isAllDay = Boolean(item.start.date && !item.start.dateTime);
    const start = isAllDay
      ? parseLocalDateString(item.start.date!)
      : new Date(item.start.dateTime!);
    const end = isAllDay
      ? parseLocalDateString(item.end.date!)
      : new Date(item.end.dateTime!);

    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue;

    const videoEntry = item.conferenceData?.entryPoints?.find(
      (ep) => ep.entryPointType === 'video' && ep.uri
    );

    events.push({
      id: `${calendar.id}::${item.id}`,
      calendarId: calendar.id,
      calendarName: calendar.summary,
      calendarColor: calendar.backgroundColor,
      isUniversity: calendar.isUniversity,
      title: item.summary?.trim() || 'Esdeveniment sense títol',
      description: item.description,
      location: item.location,
      htmlLink: item.htmlLink,
      start,
      end,
      isAllDay,
      status: item.status,
      organizerName: item.organizer?.displayName || item.organizer?.email,
      meetLink: item.hangoutLink || videoEntry?.uri,
    });
  }

  return events;
}

export async function fetchEventsFromCalendars(
  accessToken: string,
  calendars: CalendarItem[],
  timeMin: Date,
  timeMax: Date,
  timeZone: string
): Promise<{ events: CalendarEvent[]; failedCalendarNames: string[] }> {
  if (calendars.length === 0) {
    return { events: [], failedCalendarNames: [] };
  }

  const results = await Promise.allSettled(
    calendars.map((calendar) =>
      fetchEventsForCalendar(accessToken, calendar, timeMin, timeMax, timeZone)
    )
  );

  const allEvents: CalendarEvent[] = [];
  const failedCalendarNames: string[] = [];

  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      allEvents.push(...result.value);
    } else {
      const err = result.reason;
      if (err instanceof CalendarApiError && err.status === 401) {
        throw err;
      }
      failedCalendarNames.push(calendars[index].summary);
    }
  });

  allEvents.sort((a, b) => {
    if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
    return a.start.getTime() - b.start.getTime();
  });

  return { events: allEvents, failedCalendarNames };
}

function buildLocalDateTime(dateStr: string, timeHHMM: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = (timeHHMM || '09:00').split(':').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${y}-${pad(m)}-${pad(d)}T${pad(hh)}:${pad(mm)}:00`;
}

function formatIsoDateOnly(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Crea un nou esdeveniment directament al Google Calendar de l'usuari.
 */
export async function createCalendarEvent(
  accessToken: string,
  calendarId: string,
  draft: ParsedEventDraft,
  timeZone: string
): Promise<GoogleEventItem> {
  const body: Record<string, unknown> = {
    summary: draft.title.trim(),
  };

  if (draft.location.trim()) {
    body.location = draft.location.trim();
  }
  if (draft.notes.trim()) {
    body.description = draft.notes.trim();
  }

  if (draft.isAllDay || !draft.startTime) {
    const startDate = parseLocalDateString(draft.date);
    const endDate = addDays(startDate, 1);
    body.start = { date: formatIsoDateOnly(startDate) };
    body.end = { date: formatIsoDateOnly(endDate) };
  } else {
    let endTime = draft.endTime;
    if (!endTime) {
      const [hh, mm] = draft.startTime.split(':').map(Number);
      const endH = Math.min(23, hh + 1);
      endTime = `${String(endH).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }

    let endDateStr = draft.date;
    if (endTime <= draft.startTime) {
      // Si l'hora de fi és anterior o igual, passa al dia següent
      const nextDay = addDays(parseLocalDateString(draft.date), 1);
      endDateStr = formatIsoDateOnly(nextDay);
    }

    body.start = {
      dateTime: buildLocalDateTime(draft.date, draft.startTime),
      timeZone,
    };
    body.end = {
      dateTime: buildLocalDateTime(endDateStr, endTime),
      timeZone,
    };
  }

  const encodedId = encodeURIComponent(calendarId);
  return fetchJson<GoogleEventItem>(
    `${API_BASE}/calendars/${encodedId}/events`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
}

/**
 * Extreu l'identificador real de Google Calendar a partir de l'ID intern (`calendarId::eventId`).
 */
export function extractGoogleEventId(event: Pick<CalendarEvent, 'id' | 'calendarId'>): string {
  const prefix = `${event.calendarId}::`;
  return event.id.startsWith(prefix) ? event.id.slice(prefix.length) : event.id;
}

/**
 * Elimina un esdeveniment existent de Google Calendar.
 * Si Google respon 404/410 (ja eliminat), ho tractem com a resolt sense error.
 */
export async function deleteCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string
): Promise<void> {
  const encodedCalendarId = encodeURIComponent(calendarId);
  const encodedEventId = encodeURIComponent(eventId);
  try {
    await fetchJson<void>(
      `${API_BASE}/calendars/${encodedCalendarId}/events/${encodedEventId}`,
      accessToken,
      { method: 'DELETE' }
    );
  } catch (err) {
    if (err instanceof CalendarApiError && (err.status === 404 || err.status === 410)) {
      return;
    }
    throw err;
  }
}

/**
 * Mou un esdeveniment existent de Google Calendar a una nova data (YYYY-MM-DD),
 * mantenint la seva hora d'inici i durada originals.
 */
export async function rescheduleCalendarEvent(
  accessToken: string,
  event: CalendarEvent,
  newDateIso: string,
  timeZone: string
): Promise<GoogleEventItem> {
  const calendarId = event.calendarId;
  const eventId = extractGoogleEventId(event);
  const encodedCalendarId = encodeURIComponent(calendarId);
  const encodedEventId = encodeURIComponent(eventId);

  const targetDay = parseLocalDateString(newDateIso);
  let body: Record<string, unknown>;

  if (event.isAllDay) {
    const durationDays = Math.max(
      1,
      Math.round((event.end.getTime() - event.start.getTime()) / (1000 * 60 * 60 * 24))
    );
    const endDate = addDays(targetDay, durationDays);
    body = {
      start: { date: formatIsoDateOnly(targetDay) },
      end: { date: formatIsoDateOnly(endDate) },
    };
  } else {
    const durationMs = Math.max(15 * 60 * 1000, event.end.getTime() - event.start.getTime());
    const newStart = new Date(
      targetDay.getFullYear(),
      targetDay.getMonth(),
      targetDay.getDate(),
      event.start.getHours(),
      event.start.getMinutes(),
      0,
      0
    );
    const newEnd = new Date(newStart.getTime() + durationMs);
    const pad = (n: number) => String(n).padStart(2, '0');
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
    body = {
      start: { dateTime: fmt(newStart), timeZone },
      end: { dateTime: fmt(newEnd), timeZone },
    };
  }

  return fetchJson<GoogleEventItem>(
    `${API_BASE}/calendars/${encodedCalendarId}/events/${encodedEventId}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(body),
    }
  );
}

export interface DailyDigestSyncResult {
  created: number;
  updated: number;
  deleted: number;
  skipped: number;
  activeDays: number;
}

/**
 * Sincronitza els recordatoris matinals (p. ex. 08:00) dels propers dies a Google Calendar.
 * Només crea o manté el recordatori els dies amb classes/esdeveniments (si `onlyWithEvents` és cert),
 * i hi inclou el resum concret de l'horari d'aquell dia.
 */
export async function syncDailyDigestEvents(
  accessToken: string,
  calendarId: string,
  events: CalendarEvent[],
  reminders: ReminderItem[],
  timeZone: string,
  timeHHMM: string,
  onlyWithEvents: boolean,
  startDay: Date = new Date(),
  daysAhead: number = DAILY_DIGEST_DAYS_AHEAD
): Promise<DailyDigestSyncResult> {
  const encodedId = encodeURIComponent(calendarId);
  const baseDay = startOfDay(startDay);
  const rangeEnd = endOfDay(addDays(baseDay, daysAhead));

  // Llegim els avisos matinals ja creats per SecretàrIA dins d'aquesta finestra
  const params = new URLSearchParams({
    singleEvents: 'true',
    privateExtendedProperty: 'secretariaDigest=true',
    timeMin: baseDay.toISOString(),
    timeMax: rangeEnd.toISOString(),
    timeZone,
    maxResults: '250',
  });

  const existingData = await fetchJson<{ items?: GoogleEventItem[] }>(
    `${API_BASE}/calendars/${encodedId}/events?${params.toString()}`,
    accessToken
  );

  const existingByDate = new Map<string, GoogleEventItem[]>();
  for (const item of existingData.items ?? []) {
    if (item.status === 'cancelled') continue;
    const dateKey =
      item.extendedProperties?.private?.secretariaDigestDate ||
      item.start?.dateTime?.slice(0, 10) ||
      item.start?.date;
    if (!dateKey) continue;
    const list = existingByDate.get(dateKey) ?? [];
    list.push(item);
    existingByDate.set(dateKey, list);
  }

  const [hh, mm] = (timeHHMM || '08:00').split(':').map(Number);
  const safeH = Number.isNaN(hh) ? 8 : hh;
  const safeM = Number.isNaN(mm) ? 0 : mm;
  const startMin = safeH * 60 + safeM;
  const endMin = Math.min(23 * 60 + 59, startMin + 5);
  const pad = (n: number) => String(n).padStart(2, '0');
  const normStartTime = `${pad(safeH)}:${pad(safeM)}`;
  const endTime = `${pad(Math.floor(endMin / 60))}:${pad(endMin % 60)}`;

  let created = 0;
  let updated = 0;
  let deleted = 0;
  let skipped = 0;
  let activeDays = 0;

  for (let i = 0; i < daysAhead; i += 1) {
    const day = addDays(baseDay, i);
    const dayIso = formatIsoDateOnly(day);
    const summary = buildCompactDailySummary(events, reminders, day, timeZone);
    const existingList = existingByDate.get(dayIso) ?? [];

    // Si hi hagués duplicats del mateix dia, eliminem els sobrants
    const primaryExisting = existingList[0];
    const duplicates = existingList.slice(1);
    for (const dup of duplicates) {
      await fetchJson<void>(
        `${API_BASE}/calendars/${encodedId}/events/${encodeURIComponent(dup.id)}`,
        accessToken,
        { method: 'DELETE' }
      );
      deleted += 1;
    }

    if (onlyWithEvents && !summary.hasEvents) {
      if (primaryExisting) {
        await fetchJson<void>(
          `${API_BASE}/calendars/${encodedId}/events/${encodeURIComponent(primaryExisting.id)}`,
          accessToken,
          { method: 'DELETE' }
        );
        deleted += 1;
      }
      continue;
    }

    activeDays += 1;
    const desiredTitle = `SecretàrIA · ${summary.title}`;
    const desiredDescription = `${summary.lines.join('\n')}\n\nActualitzat automàticament amb SecretàrIA.`;
    const desiredStartDateTime = buildLocalDateTime(dayIso, normStartTime);
    const desiredEndDateTime = buildLocalDateTime(dayIso, endTime);

    const payload = {
      summary: desiredTitle,
      description: desiredDescription,
      start: {
        dateTime: desiredStartDateTime,
        timeZone,
      },
      end: {
        dateTime: desiredEndDateTime,
        timeZone,
      },
      reminders: {
        useDefault: false,
        overrides: [{ method: 'popup', minutes: 0 }],
      },
      extendedProperties: {
        private: {
          secretariaDigest: 'true',
          secretariaDigestDate: dayIso,
        },
      },
    };

    if (primaryExisting) {
      const existingStartPrefix = (primaryExisting.start?.dateTime || '').slice(0, 16);
      const desiredStartPrefix = desiredStartDateTime.slice(0, 16);
      const isSame =
        primaryExisting.summary === desiredTitle &&
        (primaryExisting.description || '') === desiredDescription &&
        existingStartPrefix === desiredStartPrefix;

      if (isSame) {
        skipped += 1;
      } else {
        await fetchJson<GoogleEventItem>(
          `${API_BASE}/calendars/${encodedId}/events/${encodeURIComponent(primaryExisting.id)}`,
          accessToken,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          }
        );
        updated += 1;
      }
    } else {
      await fetchJson<GoogleEventItem>(
        `${API_BASE}/calendars/${encodedId}/events`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      created += 1;
    }
  }

  return { created, updated, deleted, skipped, activeDays };
}
