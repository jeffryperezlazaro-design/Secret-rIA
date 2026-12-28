export type AppView = 'planner' | 'week' | 'todo';

export type TodoScope = 'uni' | 'personal';

export type ThemeMode = 'light' | 'dark';

export type EventStatus = 'past' | 'current' | 'upcoming';

export interface CalendarItem {
  id: string;
  summary: string;
  description?: string;
  timeZone?: string;
  backgroundColor: string;
  foregroundColor?: string;
  primary: boolean;
  accessRole?: string;
  isUniversity: boolean;
  isWritable: boolean;
}

export interface CalendarEvent {
  id: string;
  calendarId: string;
  calendarName: string;
  calendarColor: string;
  isUniversity: boolean;
  title: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start: Date;
  end: Date;
  isAllDay: boolean;
  status?: string;
  organizerName?: string;
  meetLink?: string;
}

export type ReminderCategory = 'deure' | 'recordatori' | 'idea' | 'estudi';

export interface ReminderItem {
  id: string;
  text: string;
  category: ReminderCategory;
  scope?: TodoScope;
  dueDate?: string;
  completed: boolean;
  createdAt: string;
  /** Preparat per a una futura connexió amb Google Tasks o Calendar */
  syncSource: 'local' | 'google_tasks';
}

export interface ParsedEventDraft {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM or ''
  endTime: string; // HH:MM or ''
  isAllDay: boolean;
  location: string;
  notes: string;
  targetCalendarId: string;
  saved?: boolean;
}

export interface ParsedTaskDraft {
  id: string;
  text: string;
  category: ReminderCategory;
  dueDate: string; // YYYY-MM-DD or ''
  saved?: boolean;
}

export interface PlannerParseResponse {
  transcript: string;
  reply: string;
  events: Array<{
    title: string;
    date: string;
    startTime: string;
    endTime: string;
    isAllDay: boolean;
    location: string;
    notes: string;
  }>;
  tasks: Array<{
    text: string;
    category: string;
    dueDate: string;
  }>;
}

export interface PendingReminderAction {
  id: string;
  action: 'edit' | 'delete' | 'complete';
  reminderId: string;
  originalText: string;
  originalDueDate?: string;
  newText: string;
  newDueDate: string;
  saved?: boolean;
  undone?: boolean;
  deletedSnapshot?: ReminderItem;
  previousCompleted?: boolean;
  previousDueDate?: string;
}

export interface PendingCalendarEventAction {
  id: string;
  action: 'delete' | 'reschedule';
  eventId: string;
  calendarId: string;
  calendarName: string;
  title: string;
  dateLabel: string;
  newDate?: string;
  isWritable: boolean;
  saved?: boolean;
}

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: Date;
  pendingEvents?: ParsedEventDraft[];
  pendingTasks?: ParsedTaskDraft[];
  pendingReminderActions?: PendingReminderAction[];
  pendingEventActions?: PendingCalendarEventAction[];
  isVoice?: boolean;
}

export interface DailyDigestSettings {
  enabled: boolean;
  time: string; // HH:MM, default '08:00'
  onlyWithEvents: boolean;
  lastSentDate: string; // YYYY-MM-DD
  syncedCalendarId?: string;
  lastSyncedAt?: string;
  lastSyncedFingerprint?: string;
}

export interface InAppToast {
  id: string;
  title: string;
  message: string;
  timestamp: Date;
}
