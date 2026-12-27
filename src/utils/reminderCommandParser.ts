import { ReminderItem } from '../types/calendar';
import { addDays, formatLocalIsoDate, startOfDay } from './dateUtils';

export interface ParsedReminderAction {
  id: string;
  action: 'edit' | 'delete';
  reminderId: string;
  originalText: string;
  originalDueDate?: string;
  newText: string;
  newDueDate: string;
  saved?: boolean;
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

function stripAccents(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`]/g, "'");
}

function cleanQuery(raw: string): string {
  return stripAccents(raw)
    .replace(
      /\b(el|la|les|els|un|una|uns|unes|de|del|dels|d'|l'|recordatori|recordatorio|deure|deures|tasca|tarea|cosa|nota|titol|títol|nom|data)\b/g,
      ' '
    )
    .replace(/["'«»“”.,:;!?]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findBestMatchingReminder(
  query: string,
  reminders: ReminderItem[]
): ReminderItem | null {
  if (reminders.length === 0) return null;
  const cleanedQ = cleanQuery(query);
  if (!cleanedQ) return null;
  const qTokens = cleanedQ.split(' ').filter((t) => t.length >= 2);

  let best: ReminderItem | null = null;
  let bestScore = 0;

  for (const rem of reminders) {
    const remNorm = stripAccents(rem.text);
    const remClean = cleanQuery(rem.text);

    let score = 0;
    if (remNorm === stripAccents(query) || remClean === cleanedQ) {
      score = 100;
    } else if (remNorm.includes(cleanedQ) || remClean.includes(cleanedQ)) {
      score = 70 + Math.min(20, cleanedQ.length);
    } else if (cleanedQ.includes(remClean) && remClean.length >= 3) {
      score = 60;
    } else if (qTokens.length > 0) {
      let matched = 0;
      for (const tok of qTokens) {
        if (remNorm.includes(tok)) matched += 1;
      }
      if (matched > 0) {
        score = Math.round((matched / qTokens.length) * 55);
      }
    }

    // Prioritzem els pendents en cas d'empat
    if (score > 0 && !rem.completed) {
      score += 5;
    }

    if (score > bestScore) {
      bestScore = score;
      best = rem;
    }
  }

  return bestScore >= 25 ? best : null;
}

function resolveCatalanDate(rawDate: string, now: Date): string | null {
  const norm = stripAccents(rawDate).trim();
  const base = startOfDay(now);

  if (norm === 'avui' || norm === 'hoy') {
    return formatLocalIsoDate(base);
  }
  if (norm === 'dema' || norm === 'manana') {
    return formatLocalIsoDate(addDays(base, 1));
  }
  if (norm === 'dema passat' || norm === 'pasado manana') {
    return formatLocalIsoDate(addDays(base, 2));
  }

  const inDaysMatch = norm.match(/^d[' ]?aqui\s+(\d+)\s+dies?$/);
  if (inDaysMatch) {
    return formatLocalIsoDate(addDays(base, Number(inDaysMatch[1])));
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(norm)) {
    return norm;
  }

  const slashMatch = norm.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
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

  const weekdayClean = norm.replace(/^(?:el|la|al|a la|a l'|el proper|proper|seguent)\s+/, '');
  if (weekdayClean in WEEKDAY_MAP) {
    const target = WEEKDAY_MAP[weekdayClean];
    const current = base.getDay();
    let diff = (target - current + 7) % 7;
    if (diff === 0) diff = 7;
    return formatLocalIsoDate(addDays(base, diff));
  }

  return null;
}

function makeActionId(): string {
  return `ract-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Detecta si l'usuari vol editar o eliminar un recordatori existent des del quadre de missatges.
 */
export function parseReminderCommand(
  input: string,
  reminders: ReminderItem[],
  now: Date
): { reply: string; action: ParsedReminderAction } | null {
  const trimmed = input.trim();
  if (!trimmed || reminders.length === 0) return null;
  const norm = stripAccents(trimmed);

  // 1. Eliminar un recordatori
  const deleteMatch = trimmed.match(
    /^(?:elimina|esborra|suprimeix|treu|treure|borra|quita)\s+(.+)$/i
  );
  if (deleteMatch) {
    const target = findBestMatchingReminder(deleteMatch[1], reminders);
    if (target) {
      return {
        reply: `He trobat el recordatori «${target.text}». Confirma si el vols eliminar:`,
        action: {
          id: makeActionId(),
          action: 'delete',
          reminderId: target.id,
          originalText: target.text,
          originalDueDate: target.dueDate,
          newText: target.text,
          newDueDate: target.dueDate || '',
        },
      };
    }
  }

  // 2. Canviar la data d'un recordatori existent
  const datePatterns = [
    /^(?:mou|passa|reprograma|ajorna|adelanta|posa)\s+(.+?)\s+(?:a|al|per a|per al|a la|para el)\s+(.+)$/i,
    /^(?:canvia|modifica|edita)\s+(?:la\s+)?data\s+(?:de\s+|del\s+|de la\s+|d['’])?(.+?)\s+(?:a|al|per a|per al)\s+(.+)$/i,
  ];
  for (const regex of datePatterns) {
    const match = trimmed.match(regex);
    if (!match) continue;
    const newDate = resolveCatalanDate(match[2].replace(/[.!?]+$/, ''), now);
    if (!newDate) continue;
    const target = findBestMatchingReminder(match[1], reminders);
    if (target) {
      return {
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
  }

  // 3. Canviar el títol d'un recordatori existent
  const renamePatterns = [
    /^(?:canvia|modifica|edita)\s+(?:el\s+t[ií]tol|el\s+nom)\s+(?:de\s+|del\s+|de la\s+|d['’])?(.+?)\s+(?:a|per)\s+(.+)$/i,
    /^(?:renombra|anomena)\s+(.+?)\s+(?:a|com a|per)\s+(.+)$/i,
  ];
  for (const regex of renamePatterns) {
    const match = trimmed.match(regex);
    if (!match) continue;
    const nextTitle = match[2].trim().replace(/^["«“]|["»”]$/g, '').trim();
    if (!nextTitle) continue;
    const target = findBestMatchingReminder(match[1], reminders);
    if (target) {
      return {
        reply: `He preparat el canvi de títol de «${target.text}» a «${nextTitle}». Revisa i confirma:`,
        action: {
          id: makeActionId(),
          action: 'edit',
          reminderId: target.id,
          originalText: target.text,
          originalDueDate: target.dueDate,
          newText: nextTitle,
          newDueDate: target.dueDate || '',
        },
      };
    }
  }

  // 4. Si menciona explícitament eliminar/esborrar i coincideix amb un recordatori
  if (
    /^(?:vull|voldria|pots)\s+(?:eliminar|esborrar|treure|borrar)\s+/i.test(norm)
  ) {
    const query = trimmed.replace(
      /^(?:vull|voldria|pots)\s+(?:eliminar|esborrar|treure|borrar)\s+/i,
      ''
    );
    const target = findBestMatchingReminder(query, reminders);
    if (target) {
      return {
        reply: `He trobat «${target.text}». Confirma si el vols eliminar:`,
        action: {
          id: makeActionId(),
          action: 'delete',
          reminderId: target.id,
          originalText: target.text,
          originalDueDate: target.dueDate,
          newText: target.text,
          newDueDate: target.dueDate || '',
        },
      };
    }
  }

  return null;
}
