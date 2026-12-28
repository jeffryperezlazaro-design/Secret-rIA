import {
  CalendarEvent,
  PendingCalendarEventAction,
  PendingReminderAction,
  ReminderItem,
} from '../types/calendar';
import { addDays, formatEventTimeRange, formatLocalIsoDate, startOfDay } from './dateUtils';
import { scoreReminderMatch, stripAccents } from './catalanNlu';
import { isClassEvent } from './universityMatcher';

export type ReminderCommandResult =
  | { kind: 'action'; reply: string; action: PendingReminderAction }
  | { kind: 'event_action'; reply: string; eventAction: PendingCalendarEventAction }
  | { kind: 'unmatched'; reply: string };

export interface CommandContext {
  lastReminderId?: string | null;
  lastEventId?: string | null;
  events?: CalendarEvent[];
  writableCalendarIds?: Set<string>;
  timeZone?: string;
}

const WEEKDAY_MAP: Record<string, number> = {
  diumenge: 0,
  domingo: 0,
  dilluns: 1,
  lunes: 1,
  dimarts: 2,
  martes: 2,
  dimecres: 3,
  miercoles: 3,
  dijous: 4,
  jueves: 4,
  divendres: 5,
  viernes: 5,
  dissabte: 6,
  sabado: 6,
};

const MONTH_MAP: Record<string, number> = {
  gener: 0,
  enero: 0,
  febrer: 1,
  febrero: 1,
  marc: 2,
  marzo: 2,
  abril: 3,
  maig: 4,
  mayo: 4,
  juny: 5,
  junio: 5,
  juliol: 6,
  julio: 6,
  agost: 7,
  agosto: 7,
  setembre: 8,
  septiembre: 8,
  octubre: 9,
  novembre: 10,
  noviembre: 10,
  desembre: 11,
  diciembre: 11,
};

function makeActionId(prefix = 'ract'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function resolveCatalanDate(rawDate: string, now: Date): string | null {
  const norm = stripAccents(rawDate)
    .replace(/[.!?]+$/, '')
    .replace(/^(?:el\s+dia|dia|per\s+al|per\s+a|al|a\s+la|a\s+l'|para\s+el|el)\s+/, '')
    .trim();
  const base = startOfDay(now);

  if (norm === 'avui' || norm === 'hoy') return formatLocalIsoDate(base);
  if (norm === 'dema' || norm === 'manana') return formatLocalIsoDate(addDays(base, 1));
  if (norm === 'dema passat' || norm === 'pasado manana') {
    return formatLocalIsoDate(addDays(base, 2));
  }

  const inDaysMatch = norm.match(/^(?:d[' ]?aqui|en)\s+(\d+)\s+dies?$/);
  if (inDaysMatch) return formatLocalIsoDate(addDays(base, Number(inDaysMatch[1])));

  const inWeeksMatch = norm.match(/^(?:d[' ]?aqui|en)\s+(\d+|una?)\s+setman(?:a|es)$/);
  if (inWeeksMatch) {
    const n = /^una?$/.test(inWeeksMatch[1]) ? 1 : Number(inWeeksMatch[1]);
    return formatLocalIsoDate(addDays(base, n * 7));
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(norm)) return norm;

  const slashMatch = norm.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?$/);
  if (slashMatch) {
    const day = Number(slashMatch[1]);
    const month = Number(slashMatch[2]) - 1;
    let year = slashMatch[3] ? Number(slashMatch[3]) : base.getFullYear();
    if (year < 100) year += 2000;
    const candidate = new Date(year, month, day, 0, 0, 0, 0);
    if (!Number.isNaN(candidate.getTime())) {
      return formatLocalIsoDate(candidate);
    }
  }

  const namedMatch = norm.match(/^(\d{1,2})\s+(?:de\s+|d')?([a-z]+)$/);
  if (namedMatch && namedMatch[2] in MONTH_MAP) {
    const day = Number(namedMatch[1]);
    const month = MONTH_MAP[namedMatch[2]];
    let candidate = new Date(base.getFullYear(), month, day, 0, 0, 0, 0);
    if (candidate.getTime() < base.getTime() - 1000 * 60 * 60 * 24) {
      candidate = new Date(base.getFullYear() + 1, month, day, 0, 0, 0, 0);
    }
    return formatLocalIsoDate(candidate);
  }

  const weekdayClean = norm
    .replace(/\s+(?:que\s+ve|proxim|seguent)$/, '')
    .replace(/^(?:el|la|al|a la|a l'|el proper|proper|aquest|este|seguent)\s+/, '');
  if (weekdayClean in WEEKDAY_MAP) {
    const target = WEEKDAY_MAP[weekdayClean];
    const current = base.getDay();
    let diff = (target - current + 7) % 7;
    if (diff === 0) diff = 7;
    return formatLocalIsoDate(addDays(base, diff));
  }

  return null;
}

function extractTrailingDateHint(
  query: string,
  now: Date
): { cleanedQuery: string; dateIso: string | null } {
  const norm = stripAccents(query);
  const match = norm.match(
    /\s+(?:de|d'|del|per\s+a|per\s+al|a|al|el)\s+(avui|dema passat|dema|hoy|manana|dilluns|dimarts|dimecres|dijous|divendres|dissabte|diumenge|lunes|martes|miercoles|jueves|viernes|sabado|domingo)$/
  );
  if (!match || match.index === undefined) {
    return { cleanedQuery: query, dateIso: null };
  }
  const dateIso = resolveCatalanDate(match[1], now);
  if (!dateIso) {
    return { cleanedQuery: query, dateIso: null };
  }
  const trimmed = query.slice(0, match.index).trim();
  return { cleanedQuery: trimmed || query, dateIso };
}

function isContextualReference(rawQuery: string): boolean {
  const norm = stripAccents(rawQuery)
    .replace(/[.,:;!?'"«»“”]+/g, '')
    .trim();
  return /^(?:aixo|allo|ho|lo|el|la|l'ultim|l'ultima|ultim|ultima|el darrer|la darrera|darrer|aquest|aquesta|aquest recordatori|aquesta activitat|aquest esdeveniment|el mateix|la mateixa|eso|esto|el ultimo|la ultima|lo ultimo)$/.test(
    norm
  );
}

function formatEventDateLabel(event: CalendarEvent, timeZone?: string): string {
  const iso = formatLocalIsoDate(event.start);
  return `${iso} · ${formatEventTimeRange(event, timeZone)}`;
}

/**
 * Normalitza frases de cortesia abans d'analitzar ordres ("ei, pots eliminar..." -> "elimina...")
 */
function stripPolitePrefix(input: string): string {
  return input
    .trim()
    .replace(
      /^\s*(?:(?:ei|ep|hola|escolta|mira|a\s+veure|si\s+us\s+plau|sisplau|por\s+favor|per\s+favor)[,.:;\s]+)+/i,
      ''
    )
    .replace(
      /^\s*(?:em\s+pots|pots|podries|me\s+puedes|puedes|podrias|vull|voldria|quiero|quisiera)\s+/i,
      ''
    )
    .replace(/\s+(?:si\s+us\s+plau|sisplau|por\s+favor|per\s+favor|gr[àa]cies|gracias)[.!?]*$/i, '')
    .trim();
}

/**
 * Neteja repetidament articles, preposicions (incloent d'/l' sense espai) i substantius genèrics.
 * Ex.: "el recordatori d'anar a la piscina" -> "piscina"
 */
function cleanTargetQuery(raw: string): string {
  let clean = raw
    .trim()
    .replace(/^["'«»“”]|["'«»“”]$/g, '')
    .replace(/[.!?]+$/, '')
    .trim();

  const patterns: RegExp[] = [
    /^(?:el|la|els|les|un|una|aquest|aquesta|el\s+meu|la\s+meva|mi)\s+(?:recordatori|recordatorio|activitat|actividad|esdeveniment|evento|tasca|tarea|deure|deures|nota|cosa|cita|plan|tema)\s+/i,
    /^(?:de\s+l['’]|a\s+l['’]|d['’]|l['’])\s*/i,
    /^(?:de\s+la|del|dels|de|a\s+la|al|als|a|el|la|els|les)\s+/i,
    /^(?:anar|ir|passar|assistir|acudir)\s+(?:a\s+l['’]\s*|(?:a\s+la|al|a|en)\s+)/i,
    /^(?:que\s+he\s+de|que\s+tinc\s+que|que\s+tinc|tinc|he\s+de|haig\s+de|tengo\s+que)\s+/i,
  ];

  let prev = '';
  let passes = 0;
  while (clean !== prev && passes < 6) {
    prev = clean;
    passes += 1;
    for (const pat of patterns) {
      const next = clean.replace(pat, '').trim();
      if (next.length >= 2) {
        clean = next;
      }
    }
  }

  return clean
    .replace(/^["'«»“”.,:;\s]+|["'«»“”.,:;\s]+$/g, '')
    .trim();
}

function detectExplicitTargetHint(rawTarget: string): 'reminder' | 'event' | null {
  const norm = stripAccents(rawTarget);
  if (/\b(?:esdeveniment|evento|cita|calendari|calendario)\b/.test(norm)) {
    return 'event';
  }
  if (/\b(?:recordatori|recordatorio|deure|deures|tasca|tarea|nota)\b/.test(norm)) {
    return 'reminder';
  }
  return null;
}

function buildReminderMatchScore(
  query: string,
  rem: ReminderItem,
  dateHintIso: string | null,
  preferPending: boolean
): number {
  let score = scoreReminderMatch(query, rem.text);
  if (score <= 0) return 0;
  // Bonus base pels recordatoris locals perquè no perdin empats davant d'esdeveniments repetits
  score += 6;
  if (preferPending && !rem.completed) score += 6;
  if (!preferPending && !rem.completed) score += 3;
  if (dateHintIso && rem.dueDate === dateHintIso) score += 12;
  return score;
}

function buildEventMatchScore(
  query: string,
  ev: CalendarEvent,
  dateHintIso: string | null,
  writableIds: Set<string> | undefined,
  nowMs: number
): number {
  let score = scoreReminderMatch(query, ev.title);
  if (score <= 0 && ev.location) {
    score = Math.round(scoreReminderMatch(query, ev.location) * 0.65);
  }
  if (score <= 0) return 0;
  const isWritable = writableIds ? writableIds.has(ev.calendarId) : true;
  if (isWritable) score += 4;
  if (dateHintIso && formatLocalIsoDate(ev.start) === dateHintIso) score += 12;
  // Lleugera preferència pels propers/actuals en cas d'esdeveniments repetits
  if (ev.end.getTime() >= nowMs - 1000 * 60 * 60 * 6) score += 3;
  return score;
}

type UnifiedMatch =
  | { kind: 'reminder'; item: ReminderItem; score: number }
  | { kind: 'event'; item: CalendarEvent; score: number };

function findBestUnifiedMatch(
  rawTarget: string,
  reminders: ReminderItem[],
  now: Date,
  context: CommandContext | undefined,
  options: { preferPending: boolean; includeEvents: boolean }
): UnifiedMatch | null {
  const targetHint = detectExplicitTargetHint(rawTarget);
  const { cleanedQuery: withoutDate, dateIso: dateHintIso } = extractTrailingDateHint(
    rawTarget,
    now
  );
  const cleanedQuery = cleanTargetQuery(withoutDate) || cleanTargetQuery(rawTarget) || rawTarget;
  const nonClassEvents = options.includeEvents
    ? (context?.events ?? []).filter((ev) => !isClassEvent(ev))
    : [];

  // 1. Referències contextuals ("elimina'l", "esborra l'últim", "ja l'he fet")
  if (isContextualReference(cleanedQuery)) {
    if (context?.lastReminderId) {
      const fromCtx = reminders.find((r) => r.id === context.lastReminderId);
      if (fromCtx && (!options.preferPending || !fromCtx.completed)) {
        return { kind: 'reminder', item: fromCtx, score: 100 };
      }
    }
    if (context?.lastEventId && options.includeEvents) {
      const evCtx = nonClassEvents.find((ev) => ev.id === context.lastEventId);
      if (evCtx) return { kind: 'event', item: evCtx, score: 95 };
    }
    const sortedRem = [...reminders].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    const chosenRem = options.preferPending
      ? sortedRem.find((r) => !r.completed) || sortedRem[0]
      : sortedRem[0];
    if (chosenRem) return { kind: 'reminder', item: chosenRem, score: 90 };
    if (nonClassEvents.length > 0) {
      const upcoming = nonClassEvents.find((ev) => ev.end.getTime() >= now.getTime());
      return { kind: 'event', item: upcoming || nonClassEvents[0], score: 85 };
    }
    return null;
  }

  // 2. Referència només per data ("el de demà", "el recordatori de divendres")
  const dateOnlyMatch = stripAccents(rawTarget).match(
    /^\s*(?:el|la|els|les)?\s*(?:recordatori|activitat|esdeveniment|deure|tasca|cosa)?\s*(?:de|d'|per a|per al)\s+(avui|dema passat|dema|hoy|manana|dilluns|dimarts|dimecres|dijous|divendres|dissabte|diumenge)\s*$/
  );
  if (dateOnlyMatch) {
    const iso = resolveCatalanDate(dateOnlyMatch[1], now);
    if (iso) {
      const remByDate = reminders.filter((r) => r.dueDate === iso);
      const chosenRem = remByDate.find((r) => !r.completed) || remByDate[0];
      if (chosenRem && targetHint !== 'event') {
        return { kind: 'reminder', item: chosenRem, score: 90 };
      }
      const evByDate = nonClassEvents.filter((ev) => formatLocalIsoDate(ev.start) === iso);
      if (evByDate.length > 0) {
        return { kind: 'event', item: evByDate[0], score: 88 };
      }
    }
  }

  // 3. Puntuació unificada (recordatoris locals + esdeveniments no-classe de Google Calendar)
  let bestRem: { item: ReminderItem; score: number } | null = null;
  for (const rem of reminders) {
    const score = buildReminderMatchScore(cleanedQuery, rem, dateHintIso, options.preferPending);
    if (score > (bestRem?.score ?? 0)) {
      bestRem = { item: rem, score };
    }
  }

  let bestEv: { item: CalendarEvent; score: number } | null = null;
  if (options.includeEvents) {
    const nowMs = now.getTime();
    for (const ev of nonClassEvents) {
      const score = buildEventMatchScore(
        cleanedQuery,
        ev,
        dateHintIso,
        context?.writableCalendarIds,
        nowMs
      );
      if (score > (bestEv?.score ?? 0)) {
        bestEv = { item: ev, score };
      }
    }
  }

  const remValid = bestRem && bestRem.score >= 32 ? bestRem : null;
  const evValid = bestEv && bestEv.score >= 32 ? bestEv : null;

  if (!remValid && !evValid) return null;
  if (remValid && !evValid) return { kind: 'reminder', item: remValid.item, score: remValid.score };
  if (evValid && !remValid) return { kind: 'event', item: evValid.item, score: evValid.score };

  // Si ambdós coincideixen, respectem la pista explícita ("esdeveniment" vs "recordatori")
  if (targetHint === 'event') {
    return evValid!.score + 12 >= remValid!.score
      ? { kind: 'event', item: evValid!.item, score: evValid!.score }
      : { kind: 'reminder', item: remValid!.item, score: remValid!.score };
  }
  if (targetHint === 'reminder') {
    return remValid!.score + 12 >= evValid!.score
      ? { kind: 'reminder', item: remValid!.item, score: remValid!.score }
      : { kind: 'event', item: evValid!.item, score: evValid!.score };
  }
  if (remValid!.score >= evValid!.score) {
    return { kind: 'reminder', item: remValid!.item, score: remValid!.score };
  }
  return { kind: 'event', item: evValid!.item, score: evValid!.score };
}

function makeEventDeleteAction(
  event: CalendarEvent,
  context?: CommandContext
): PendingCalendarEventAction {
  const isWritable = context?.writableCalendarIds
    ? context.writableCalendarIds.has(event.calendarId)
    : true;
  return {
    id: makeActionId('evact'),
    action: 'delete',
    eventId: event.id,
    calendarId: event.calendarId,
    calendarName: event.calendarName,
    title: event.title,
    dateLabel: formatEventDateLabel(event, context?.timeZone),
    isWritable,
  };
}

/**
 * Detecta si l'usuari vol eliminar, esborrar, completar, moure o editar un recordatori
 * local o un esdeveniment (no classe) visible a l'Agenda.
 *
 * IMPORTANT: Si la frase és clarament una ordre destructiva/de completar/d'edició i no
 * troba coincidència, retorna `{ kind: 'unmatched' }` perquè MAI no es creï un nou
 * recordatori amb el text de l'ordre.
 */
export function parseReminderCommand(
  input: string,
  reminders: ReminderItem[],
  now: Date,
  context?: CommandContext
): ReminderCommandResult | null {
  const cleanedInput = stripPolitePrefix(input);
  if (!cleanedInput) return null;
  const norm = stripAccents(cleanedInput);

  // 1. ELIMINAR / ESBORRAR / BORRAR / TREURE (pronoms: "elimina'l", "esborra-ho", "borra'm-ho")
  const deletePronoun = cleanedInput.match(
    /^(?:elimina|esborra|suprimeix|treu|borra|quita|cancel[·.]?la)(?:['’\-]?(?:m['’]?|l|la|lo|ho|els|les))+$/i
  );
  if (deletePronoun) {
    const match = findBestUnifiedMatch('aixo', reminders, now, context, {
      preferPending: false,
      includeEvents: true,
    });
    if (match?.kind === 'reminder') {
      const target = match.item;
      return {
        kind: 'action',
        reply: `He eliminat «${target.text}».`,
        action: {
          id: makeActionId(),
          action: 'delete',
          reminderId: target.id,
          originalText: target.text,
          originalDueDate: target.dueDate,
          newText: target.text,
          newDueDate: target.dueDate || '',
          deletedSnapshot: target,
        },
      };
    }
    if (match?.kind === 'event') {
      const evAction = makeEventDeleteAction(match.item, context);
      if (!evAction.isWritable) {
        return {
          kind: 'unmatched',
          reply: `«${evAction.title}» és al calendari de només lectura «${evAction.calendarName}» i no es pot eliminar des d’aquí.`,
        };
      }
      return {
        kind: 'event_action',
        reply: `He trobat l’esdeveniment «${evAction.title}» (${evAction.dateLabel}) a Google Calendar. Confirma si el vols eliminar:`,
        eventAction: evAction,
      };
    }
    return {
      kind: 'unmatched',
      reply: 'No tens cap recordatori ni esdeveniment recent per eliminar.',
    };
  }

  const deleteMatch = cleanedInput.match(
    /^(?:elimina(?:['’\-]?(?:m|l|lo|ho))?|eliminar|esborra(?:['’\-]?(?:m|l|lo|ho))?|esborrar|suprimeix|suprimir|treu(?:['’\-]?(?:m|l|lo|ho))?|treure|borra(?:['’\-]?(?:m|l|lo|ho))?|borrar|quita(?:['’\-]?(?:m|l|lo|ho))?|quitar|cancel[·.]?la(?:['’\-]?(?:m|l|lo|ho))?|cancelar|ja\s+no\s+(?:(?:he|haig)\s+d['’]\s*|(?:tinc|vull|cal)\s+)(?:anar\s+)?)\s*(.+)$/i
  );
  if (deleteMatch) {
    const rawTarget = deleteMatch[1].trim();
    const targetQuery = cleanTargetQuery(rawTarget) || rawTarget;
    const match = findBestUnifiedMatch(rawTarget, reminders, now, context, {
      preferPending: false,
      includeEvents: true,
    });
    if (match?.kind === 'reminder') {
      const target = match.item;
      return {
        kind: 'action',
        reply: `He eliminat «${target.text}».`,
        action: {
          id: makeActionId(),
          action: 'delete',
          reminderId: target.id,
          originalText: target.text,
          originalDueDate: target.dueDate,
          newText: target.text,
          newDueDate: target.dueDate || '',
          deletedSnapshot: target,
        },
      };
    }
    if (match?.kind === 'event') {
      const evAction = makeEventDeleteAction(match.item, context);
      if (!evAction.isWritable) {
        return {
          kind: 'unmatched',
          reply: `He trobat «${evAction.title}» al calendari de només lectura «${evAction.calendarName}», així que no es pot eliminar des d’aquí.`,
        };
      }
      return {
        kind: 'event_action',
        reply: `He trobat «${evAction.title}» (${evAction.dateLabel}) a Google Calendar. Confirma si el vols eliminar:`,
        eventAction: evAction,
      };
    }
    const nonClassEventsCount = (context?.events ?? []).filter((ev) => !isClassEvent(ev)).length;
    return {
      kind: 'unmatched',
      reply:
        reminders.length === 0 && nonClassEventsCount === 0
          ? 'No tens cap recordatori ni esdeveniment per eliminar ara mateix.'
          : `No he trobat cap recordatori ni esdeveniment que coincideixi amb «${targetQuery}». Prova d’indicar una paraula exacta o obre «Edita recordatoris».`,
    };
  }

  // 2. MARCAR COM A FET / COMPLETAT ("ja he anat a la piscina", "ja l'he fet", "marca X com a fet")
  const completePronoun = cleanedInput.match(
    /^(?:ja\s+l['’]he\s+(?:fet|feta|acabat|acabada|completat)|ja\s+ho\s+he\s+fet|marca['’\-]?(?:l|la|ho)\s+(?:com\s+a\s+)?(?:fet|feta|completat)|completa['’\-]?(?:l|la|ho)|ya\s+lo\s+he\s+hecho)[.!?]*$/i
  );
  if (completePronoun) {
    const match = findBestUnifiedMatch('aixo', reminders, now, context, {
      preferPending: true,
      includeEvents: false,
    });
    if (match?.kind === 'reminder') {
      const target = match.item;
      return {
        kind: 'action',
        reply: `He marcat «${target.text}» com a fet.`,
        action: {
          id: makeActionId(),
          action: 'complete',
          reminderId: target.id,
          originalText: target.text,
          originalDueDate: target.dueDate,
          newText: target.text,
          newDueDate: target.dueDate || '',
          previousCompleted: target.completed,
        },
      };
    }
    return {
      kind: 'unmatched',
      reply: 'No tens cap recordatori pendent per marcar com a fet.',
    };
  }

  const completePatterns: RegExp[] = [
    /^(?:marca|marcar|posa|posar)\s+(.+?)\s+(?:com\s+a\s+)?(?:fet|feta|fets|fetes|completat|completada|acabat|acabada|llest|llesta|hecho|hecha|listo|lista)[.!?]*$/i,
    /^(?:ja\s+he\s+(?:fet|anat|comprat|acabat|estudiat|entregat|lliurat|vist|trucat|pagat|estat|acudit|passat|assistit)|he\s+fet|he\s+anat|he\s+acabat|ja\s+esta\s+fet|ya\s+he\s+(?:hecho|ido|comprado|acabado|terminado|entregado)|ya\s+fui)\s+(.+)$/i,
    /^(?:completa|completar|finalitza|finalitzar|acaba|acabar)\s+(.+)$/i,
    /^fet\s*[:\-]\s*(.+)$/i,
  ];
  for (const regex of completePatterns) {
    const match = cleanedInput.match(regex);
    if (!match) continue;
    const rawTarget = match[1].trim();
    const targetQuery = cleanTargetQuery(rawTarget) || rawTarget;
    const found = findBestUnifiedMatch(rawTarget, reminders, now, context, {
      preferPending: true,
      includeEvents: true,
    });
    if (found?.kind === 'reminder') {
      const target = found.item;
      return {
        kind: 'action',
        reply: `He marcat «${target.text}» com a fet.`,
        action: {
          id: makeActionId(),
          action: 'complete',
          reminderId: target.id,
          originalText: target.text,
          originalDueDate: target.dueDate,
          newText: target.text,
          newDueDate: target.dueDate || '',
          previousCompleted: target.completed,
        },
      };
    }
    if (found?.kind === 'event') {
      const evAction = makeEventDeleteAction(found.item, context);
      if (!evAction.isWritable) {
        return {
          kind: 'unmatched',
          reply: `«${evAction.title}» és un esdeveniment de Google Calendar (no té casella de fet) i el calendari és de només lectura.`,
        };
      }
      return {
        kind: 'event_action',
        reply: `«${evAction.title}» (${evAction.dateLabel}) és un esdeveniment de Google Calendar i no té casella de «fet». Vols eliminar-lo del calendari?`,
        eventAction: evAction,
      };
    }
    return {
      kind: 'unmatched',
      reply: `No he trobat cap recordatori ni activitat que coincideixi amb «${targetQuery}» per marcar com a fet.`,
    };
  }

  // 3. CANVIAR LA DATA D'UN RECORDATORI EXISTENT
  const datePatterns: RegExp[] = [
    /^(?:mou|moure|passa|passar|reprograma|reprogramar|ajorna|ajornar|adelanta|adelantar|canvia\s+la\s+data\s+de|modifica\s+la\s+data\s+de)(?:['’\-]?(?:l|lo|ho))?\s+(.+?)\s+(?:a|al|per\s+a|per\s+al|a\s+la|para\s+el|cap\s+a)\s+(.+)$/i,
    /^(?:mou|passa|reprograma|ajorna|adelanta|posa)(?:['’\-](?:l|lo|ho))\s+(?:a|al|per\s+a|per\s+al|a\s+la|para\s+el)\s+(.+)$/i,
    /^(?:canvia|modifica|edita)\s+(?:la\s+)?data\s+(?:de\s+|del\s+|de\s+la\s+|d['’])?(.+?)\s+(?:a|al|per\s+a|per\s+al)\s+(.+)$/i,
    /^posa\s+(.+?)\s+(?:a|al|per\s+a|per\s+al|a\s+la|para\s+el)\s+(.+)$/i,
  ];
  for (let i = 0; i < datePatterns.length; i += 1) {
    const match = cleanedInput.match(datePatterns[i]);
    if (!match) continue;
    const isPronounForm = i === 1;
    const rawTarget = isPronounForm ? 'aixo' : match[1];
    const rawDate = isPronounForm ? match[1] : match[2];
    const newDate = resolveCatalanDate(rawDate, now);
    if (!newDate) continue;

    const found = findBestUnifiedMatch(rawTarget, reminders, now, context, {
      preferPending: true,
      includeEvents: false,
    });
    if (found?.kind === 'reminder') {
      const target = found.item;
      return {
        kind: 'action',
        reply: `He preparat el canvi de data per a «${target.text}» al ${newDate}. Revisa i confirma:`,
        action: {
          id: makeActionId(),
          action: 'edit',
          reminderId: target.id,
          originalText: target.text,
          originalDueDate: target.dueDate,
          newText: target.text,
          newDueDate: newDate,
        },
      };
    }

    if (i <= 2) {
      return {
        kind: 'unmatched',
        reply: `No he trobat cap recordatori que coincideixi amb «${cleanTargetQuery(rawTarget) || rawTarget}» per canviar-li la data.`,
      };
    }
  }

  // 4. CANVIAR EL TÍTOL / REANOMENAR
  const renamePatterns: RegExp[] = [
    /^(?:canvia|canviar|modifica|modificar|edita|editar)\s+(?:el\s+t[ií]tol|el\s+nom|el\s+text|el\s+nombre)\s+(?:de\s+|del\s+|de\s+la\s+|d['’])?(.+?)\s+(?:a|per|por)\s+(.+)$/i,
    /^(?:renombra|renombrar|anomena|anomenar)\s+(.+?)\s+(?:a|com\s+a|per|por)\s+(.+)$/i,
    /^en\s+(?:comptes|lloc)\s+de\s+(.+?)[,\s]+(?:posa|fica|canvia(?:-ho)?\s+a|anomena(?:-ho)?|sigui)\s+(.+)$/i,
    /^(?:canvia|canviar|edita|editar|modifica|modificar)\s+(.+?)\s+(?:a|per|por)\s+(.+)$/i,
  ];
  for (let i = 0; i < renamePatterns.length; i += 1) {
    const match = cleanedInput.match(renamePatterns[i]);
    if (!match) continue;
    const rawTarget = cleanTargetQuery(match[1]);
    const nextValue = match[2].trim().replace(/^["'«»“”]|["'«»“”]$|[.!?]+$/g, '').trim();
    if (!nextValue) continue;

    const maybeDate = resolveCatalanDate(nextValue, now);
    const found = findBestUnifiedMatch(match[1], reminders, now, context, {
      preferPending: true,
      includeEvents: false,
    });
    if (found?.kind === 'reminder') {
      const target = found.item;
      if (maybeDate && i === 3) {
        return {
          kind: 'action',
          reply: `He preparat el canvi de data per a «${target.text}» al ${maybeDate}. Revisa i confirma:`,
          action: {
            id: makeActionId(),
            action: 'edit',
            reminderId: target.id,
            originalText: target.text,
            originalDueDate: target.dueDate,
            newText: target.text,
            newDueDate: maybeDate,
          },
        };
      }
      const cleanTitle = nextValue.charAt(0).toUpperCase() + nextValue.slice(1);
      return {
        kind: 'action',
        reply: `He preparat el canvi de títol de «${target.text}» a «${cleanTitle}». Revisa i confirma:`,
        action: {
          id: makeActionId(),
          action: 'edit',
          reminderId: target.id,
          originalText: target.text,
          originalDueDate: target.dueDate,
          newText: cleanTitle,
          newDueDate: target.dueDate || '',
        },
      };
    }

    if (i <= 2) {
      return {
        kind: 'unmatched',
        reply: `No he trobat cap recordatori que coincideixi amb «${rawTarget}» per editar-lo.`,
      };
    }
  }

  // 5. Fallback de seguretat: si la frase comença clarament com una ordre destructiva, de completar o d'editar, MAI creem un recordatori nou
  if (
    /^(?:elimina|eliminar|esborra|esborrar|suprimeix|suprimir|treu|treure|borra|borrar|quita|quitar|canvia|canviar|edita|editar|modifica|modificar|renombra|renombrar|mou|moure|reprograma|reprogramar|ja\s+he\s+(?:fet|anat|acabat|comprat|entregat)|ya\s+he\s+(?:hecho|ido|acabado|terminado)|marca\s+.*\s+(?:fet|feta|completat)|completa|completar)\b/.test(
      norm
    )
  ) {
    return {
      kind: 'unmatched',
      reply:
        'No he sabut trobar quina activitat vols eliminar, marcar com a feta o editar. Prova amb la paraula clau del títol o obre «Edita recordatoris».',
    };
  }

  return null;
}
