import { CalendarEvent, CalendarItem, ParsedEventDraft } from '../types/calendar';
import { addDays, parseLocalDateString } from '../utils/dateUtils';
import { isUniversityCalendar, sortCalendars } from '../utils/universityMatcher';

const API_BASE = 'https://www.googleapis.com/calendar/v3';

const FALLBACK_COLORS = [
  '#F97316',
  '#14B8A6',
  '#8B5CF6',
  '#3B82F6',
  '#EAB308',
  '#EC4899',
  '#6366F1',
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
 * Crea un recordatori diari recurrent a Google Calendar (per rebre notificació nativa al mòbil).
 */
export async function createDailyDigestEvent(
  accessToken: string,
  calendarId: string,
  timeZone: string,
  timeHHMM: string
): Promise<GoogleEventItem> {
  const today = formatIsoDateOnly(new Date());
  const [hh, mm] = timeHHMM.split(':').map(Number);
  const startMin = hh * 60 + mm;
  const endMin = Math.min(23 * 60 + 59, startMin + 5);
  const endTime = `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;

  const body = {
    summary: 'SecretàrIA · Repassa les classes d’avui',
    description:
      'Obre SecretàrIA per consultar el resum compacte de les classes, aules i deures pendents d’avui.',
    start: {
      dateTime: buildLocalDateTime(today, timeHHMM),
      timeZone,
    },
    end: {
      dateTime: buildLocalDateTime(today, endTime),
      timeZone,
    },
    recurrence: ['RRULE:FREQ=DAILY'],
    reminders: {
      useDefault: false,
      overrides: [{ method: 'popup', minutes: 0 }],
    },
  };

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
