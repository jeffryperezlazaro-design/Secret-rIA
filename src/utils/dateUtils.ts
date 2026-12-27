import { CalendarEvent, EventStatus, ReminderItem } from '../types/calendar';

const CA_LOCALE = 'ca-ES';

export function getUserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid';
  } catch {
    return 'Europe/Madrid';
  }
}

export function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

export function getStartOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
}

export function getEndOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);
}

export function addMonths(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1, 0, 0, 0, 0);
}

/**
 * Retorna totes les caselles (dl-dg) del mes, amb `null` per als espais buits inicials.
 */
export function getMonthGridCells(monthDate: Date): Array<Date | null> {
  const first = getStartOfMonth(monthDate);
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const startDay = first.getDay(); // 0 = dg, 1 = dl...
  const leadingEmpty = startDay === 0 ? 6 : startDay - 1;

  const cells: Array<Date | null> = [];
  for (let i = 0; i < leadingEmpty; i += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(new Date(first.getFullYear(), first.getMonth(), day, 0, 0, 0, 0));
  }
  return cells;
}

export function formatMonthYear(date: Date, timeZone?: string): string {
  const month = new Intl.DateTimeFormat(CA_LOCALE, { month: 'long', timeZone }).format(date);
  return `${month} del ${date.getFullYear()}`;
}

export function formatShortDateNumeric(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

export function formatLocalIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatReferenceDateForAi(date: Date, timeZone: string): string {
  const weekday = new Intl.DateTimeFormat(CA_LOCALE, {
    weekday: 'long',
    timeZone,
  }).format(date);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${weekday} ${formatLocalIsoDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function getStartOfWeek(date: Date): Date {
  const d = startOfDay(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function getWeekDays(weekStart: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function eventOccursOnDay(event: CalendarEvent, day: Date): boolean {
  const dayStart = startOfDay(day).getTime();
  const dayEnd = endOfDay(day).getTime();
  const evStart = event.start.getTime();
  const evEnd = event.end.getTime();

  if (event.isAllDay) {
    return evStart < dayEnd && evEnd > dayStart;
  }
  return evStart <= dayEnd && evEnd > dayStart;
}

export function getEventStatus(event: CalendarEvent, now: Date): EventStatus {
  const nowMs = now.getTime();
  if (event.end.getTime() <= nowMs) return 'past';
  if (event.start.getTime() <= nowMs && event.end.getTime() > nowMs) return 'current';
  return 'upcoming';
}

export function formatTime(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat(CA_LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(date);
}

export function formatFullDate(date: Date, timeZone?: string): string {
  const formatted = new Intl.DateTimeFormat(CA_LOCALE, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(date);
  return formatted;
}

export function formatShortWeekday(date: Date, timeZone?: string): string {
  const raw = new Intl.DateTimeFormat(CA_LOCALE, {
    weekday: 'short',
    timeZone,
  }).format(date);
  return raw.replace('.', '').toLowerCase().slice(0, 2);
}

export function formatDayMonth(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat(CA_LOCALE, {
    day: 'numeric',
    month: 'short',
    timeZone,
  })
    .format(date)
    .replace('.', '');
}

export function formatWeekRange(weekStart: Date, timeZone?: string): string {
  const weekEnd = addDays(weekStart, 6);
  const sameMonth = weekStart.getMonth() === weekEnd.getMonth();
  const sameYear = weekStart.getFullYear() === weekEnd.getFullYear();

  if (sameMonth && sameYear) {
    const month = new Intl.DateTimeFormat(CA_LOCALE, { month: 'long', timeZone }).format(weekEnd);
    return `${weekStart.getDate()}–${weekEnd.getDate()} ${month} ${weekEnd.getFullYear()}`;
  }
  return `${formatDayMonth(weekStart, timeZone)} – ${formatDayMonth(weekEnd, timeZone)} ${weekEnd.getFullYear()}`;
}

export function formatEventTimeRange(event: CalendarEvent, timeZone?: string): string {
  if (event.isAllDay) return 'Tot el dia';
  return `${formatTime(event.start, timeZone)} – ${formatTime(event.end, timeZone)}`;
}

export function formatCountdown(msRemaining: number): string {
  const totalSeconds = Math.max(0, Math.floor(msRemaining / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function formatDurationHuman(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / 60000));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

export function parseLocalDateString(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day, 0, 0, 0, 0);
}

/**
 * Paleta pastel inspirada en el disseny de la imatge (fons suau + punt de color),
 * amb suport complet per a mode clar i fosc.
 */
export interface PastelStyle {
  cardClass: string;
  dotColor: string;
}

const PASTEL_PALETTES: PastelStyle[] = [
  {
    cardClass:
      'bg-[#FCE3CE] border-[#F6CFAF] text-slate-900 dark:bg-orange-950/45 dark:border-orange-900/60 dark:text-orange-100',
    dotColor: '#F5B582',
  },
  {
    cardClass:
      'bg-[#CCF3EE] border-[#AEE6DF] text-slate-900 dark:bg-teal-950/45 dark:border-teal-900/60 dark:text-teal-100',
    dotColor: '#76D4C8',
  },
  {
    cardClass:
      'bg-[#E6E0FC] border-[#CFC6F7] text-slate-900 dark:bg-violet-950/45 dark:border-violet-900/60 dark:text-violet-100',
    dotColor: '#A996F2',
  },
  {
    cardClass:
      'bg-[#D9ECFE] border-[#B8D9FC] text-slate-900 dark:bg-sky-950/45 dark:border-sky-900/60 dark:text-sky-100',
    dotColor: '#76B5F9',
  },
  {
    cardClass:
      'bg-[#FCF2C9] border-[#F3E19F] text-slate-900 dark:bg-amber-950/45 dark:border-amber-900/60 dark:text-amber-100',
    dotColor: '#E8C55A',
  },
  {
    cardClass:
      'bg-[#FBDCE6] border-[#F2BCD0] text-slate-900 dark:bg-rose-950/45 dark:border-rose-900/60 dark:text-rose-100',
    dotColor: '#E68BA9',
  },
];

const SUBJECT_NOISE_WORDS = new Set([
  // Exàmens i avaluacions
  'examen', 'examens', 'examenes', 'exam', 'exams', 'ex',
  'parcial', 'parcials', 'parciales',
  'final', 'finals', 'finales',
  'prova', 'proves', 'prueba', 'pruebas',
  'control', 'controls', 'test', 'quiz',
  'avaluacio', 'evaluacion', 'continua',
  'recuperacio', 'recuperacion', 'repesca',
  'convocatoria', 'ordinaria', 'extraordinaria',
  'oral', 'escrit', 'escrita', 'escrito', 'simulacre', 'simulacro',
  'revisio', 'revision',
  // Seminaris, classes, pràctiques i tutories
  'seminari', 'seminaris', 'seminario', 'seminarios', 'sem',
  'practica', 'practiques', 'practicas', 'prac', 'pr',
  'laboratori', 'laboratorio', 'laboratoris', 'lab', 'labs',
  'classe', 'classes', 'clase', 'clases',
  'teoria', 'teorica', 'teoric', 'teo', 'magistral',
  'taller', 'tallers', 'talleres', 'workshop',
  'tutoria', 'tutories', 'tutorias', 'tut',
  'sessio', 'sessions', 'sesion', 'sesiones',
  'llico', 'leccion', 'conferencia', 'xerrada', 'charla',
  'curs', 'curso', 'repas', 'repaso', 'dubtes', 'dudas',
  'presentacio', 'presentacion', 'presentacions', 'defensa', 'exposicio', 'exposicion',
  'debat', 'debate', 'cas', 'caso', 'problemes', 'problemas', 'exercicis', 'ejercicios',
  'grup', 'grupo', 'subgrup', 'subgrupo', 'gr', 'online', 'presencial', 'hibrid', 'hibrida',
  // Entregues i blocs
  'entrega', 'entregar', 'lliurament', 'lliurar',
  'deure', 'deures', 'deber', 'deberes',
  'tasca', 'tasques', 'tarea', 'tareas',
  'treball', 'treballs', 'trabajo', 'trabajos',
  'projecte', 'proyecto', 'memoria', 'informe',
  'pac', 'pec', 'pra', 'activitat', 'actividad', 'act',
  'tema', 'unitat', 'unidad', 'modul', 'modulo', 'bloc', 'bloque',
  'capitol', 'capitulo', 'part', 'parte', 'session',
  // Preposicions, articles i conjuncions (català, castellà, anglès)
  'de', 'del', 'dels', 'des',
  'la', 'les', 'el', 'els', 'lo', 'los', 'las',
  'un', 'una', 'uns', 'unes',
  'en', 'a', 'al', 'als', 'per', 'para', 'por',
  'amb', 'con', 'sobre', 'entre', 'sense', 'sin',
  'i', 'y', 'o', 'u', 'of', 'the', 'and', 'for', 'to', 'in', 'on',
  // Numerals romans habituals
  'ii', 'iii', 'iv', 'vi', 'vii', 'viii',
]);

/**
 * Extreu la clau normalitzada de l'assignatura perquè classe, seminari,
 * pràctica i examen del mateix tema rebin sempre el mateix color.
 */
export function normalizeSubjectKey(title: string): string {
  const base = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`]/g, "'");

  // Eliminem ubicacions darrere de separadors típics ("| Aula 204", "@ Sala 3")
  const withoutTrailingRoom = base.split(/\s*[|@]\s*/)[0] || base;

  // Eliminem anotacions entre parèntesis/claudàtors si queda text fora
  const withoutParens = withoutTrailingRoom
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ');
  const working = withoutParens.trim().length > 0 ? withoutParens : withoutTrailingRoom;

  // Eliminem expressions d'aula/grup abans de separar paraules
  const cleaned = working
    .replace(/\b(?:aula|sala|edifici|edificio|despatx|despacho|campus|grup|grupo|subgrup|subgrupo)\s+[a-z0-9.-]+/g, ' ')
    .replace(/\b[dlsnm]'/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  const tokens = cleaned
    .split(/\s+/)
    .filter((tok) => {
      if (!tok) return false;
      if (/^\d+[a-z]?$/.test(tok)) return false; // 1, 2, 1r, 2n, 3r, 4t, 1a...
      if (/^[gtpum]\d+$/.test(tok)) return false; // G1, T2, P3, U1, M2...
      if (SUBJECT_NOISE_WORDS.has(tok)) return false;
      return true;
    });

  if (tokens.length > 0) {
    return tokens.join(' ');
  }

  return cleaned || base.trim();
}

export function getPastelStyleForTitle(key: string): PastelStyle {
  const normalized = normalizeSubjectKey(key);
  let hash = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) | 0;
  }
  const idx = Math.abs(hash) % PASTEL_PALETTES.length;
  return PASTEL_PALETTES[idx];
}

/**
 * Genera el resum diari compacte en poques línies per a la notificació de les 8:00 del matí.
 */
export const DAILY_DIGEST_DAYS_AHEAD = 14;

export function buildCompactDailySummary(
  events: CalendarEvent[],
  reminders: ReminderItem[],
  day: Date,
  timeZone: string
): { hasEvents: boolean; title: string; lines: string[]; fullText: string } {
  const dayIso = formatLocalIsoDate(day);
  const dayEvents = events
    .filter((ev) => eventOccursOnDay(ev, day))
    .sort((a, b) => {
      if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
      return a.start.getTime() - b.start.getTime();
    });

  const dueToday = reminders.filter((r) => !r.completed && r.dueDate === dayIso);
  const hasEvents = dayEvents.length > 0;

  const title = !hasEvents
    ? `Avui (${formatShortDateNumeric(day)}) · Dia lliure`
    : `${dayEvents.length} ${dayEvents.length === 1 ? 'classe/esdeveniment' : 'classes/esdeveniments'}`;

  const lines: string[] = [];

  if (!hasEvents) {
    lines.push('Cap classe ni esdeveniment programat.');
  } else {
    const visible = dayEvents.slice(0, 8);
    for (const ev of visible) {
      const timeLabel = ev.isAllDay
        ? 'Tot el dia'
        : `${formatTime(ev.start, timeZone)}–${formatTime(ev.end, timeZone)}`;
      const shortTitle = ev.title.length > 48 ? `${ev.title.slice(0, 47)}…` : ev.title;
      const room = ev.location ? ` (${ev.location.split(',')[0].slice(0, 20)})` : '';
      lines.push(`${timeLabel} · ${shortTitle}${room}`);
    }
    if (dayEvents.length > 8) {
      lines.push(`+ ${dayEvents.length - 8} més al planificador.`);
    }
  }

  if (dueToday.length > 0) {
    lines.push(`Deures pendents avui: ${dueToday.length}`);
  }

  return {
    hasEvents,
    title,
    lines,
    fullText: `${title}\n${lines.join('\n')}`,
  };
}

/**
 * Empremta estable dels resums dels propers dies per saber si l'horari ha canviat
 * des de l'última sincronització dels avisos de les 08:00 a Google Calendar.
 */
export function buildDigestFingerprint(
  events: CalendarEvent[],
  reminders: ReminderItem[],
  startDay: Date,
  timeZone: string,
  timeHHMM: string,
  onlyWithEvents: boolean,
  daysAhead = DAILY_DIGEST_DAYS_AHEAD
): string {
  const parts: string[] = [`t=${timeHHMM}`, `only=${onlyWithEvents ? 1 : 0}`];
  const base = startOfDay(startDay);
  for (let i = 0; i < daysAhead; i += 1) {
    const day = addDays(base, i);
    const dayIso = formatLocalIsoDate(day);
    const summary = buildCompactDailySummary(events, reminders, day, timeZone);
    if (onlyWithEvents && !summary.hasEvents) continue;
    parts.push(`${dayIso}:${summary.title}|${summary.lines.join(';')}`);
  }
  return parts.join('\n');
}

export interface PositionedEvent {
  event: CalendarEvent;
  column: number;
  totalColumns: number;
  topMinutes: number;
  durationMinutes: number;
}

export function layoutDayEvents(
  events: CalendarEvent[],
  day: Date,
  startHour: number,
  endHour: number
): PositionedEvent[] {
  const timed = events
    .filter((ev) => !ev.isAllDay && eventOccursOnDay(ev, day))
    .sort((a, b) => a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime());

  const dayStartMs = startOfDay(day).getTime();
  const minMinute = startHour * 60;
  const maxMinute = endHour * 60;

  const positioned: PositionedEvent[] = [];
  let cluster: { item: PositionedEvent; endMs: number }[] = [];
  let clusterMaxEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const totalCols = Math.max(...cluster.map((c) => c.item.column)) + 1;
    cluster.forEach((c) => {
      c.item.totalColumns = totalCols;
    });
    cluster = [];
    clusterMaxEnd = -1;
  };

  for (const ev of timed) {
    const startMs = Math.max(ev.start.getTime(), dayStartMs + minMinute * 60000);
    const endMs = Math.min(ev.end.getTime(), dayStartMs + maxMinute * 60000);
    if (endMs <= startMs) continue;

    if (cluster.length > 0 && startMs >= clusterMaxEnd) {
      flushCluster();
    }

    const usedColumns = new Set<number>();
    for (const active of cluster) {
      if (active.endMs > startMs) {
        usedColumns.add(active.item.column);
      }
    }

    let col = 0;
    while (usedColumns.has(col)) col += 1;

    const topMinutes = (startMs - dayStartMs) / 60000 - minMinute;
    const durationMinutes = Math.max(22, (endMs - startMs) / 60000);

    const item: PositionedEvent = {
      event: ev,
      column: col,
      totalColumns: 1,
      topMinutes,
      durationMinutes,
    };

    positioned.push(item);
    cluster.push({ item, endMs });
    if (endMs > clusterMaxEnd) clusterMaxEnd = endMs;
  }

  flushCluster();
  return positioned;
}

export function stripHtmlToText(html?: string): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
