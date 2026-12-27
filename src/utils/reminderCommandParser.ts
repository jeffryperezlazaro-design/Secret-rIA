import { PendingReminderAction, ReminderItem } from '../types/calendar';
import { addDays, formatLocalIsoDate, startOfDay } from './dateUtils';
import { scoreReminderMatch, stripAccents } from './catalanNlu';

export type ReminderCommandResult =
  | { kind: 'action'; reply: string; action: PendingReminderAction }
  | { kind: 'unmatched'; reply: string };

export interface CommandContext {
  lastReminderId?: string | null;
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

function makeActionId(): string {
  return `ract-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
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

function isContextualReference(rawQuery: string): boolean {
  const norm = stripAccents(rawQuery)
    .replace(/[.,:;!?'"«»“”]+/g, '')
    .trim();
  return /^(?:aixo|allo|ho|lo|el|la|l'ultim|l'ultima|ultim|ultima|el darrer|la darrera|darrer|aquest|aquesta|aquest recordatori|el mateix|la mateixa|eso|esto|el ultimo|la ultima|lo ultimo)$/.test(
    norm
  );
}

function findMatchingReminder(
  query: string,
  reminders: ReminderItem[],
  now: Date,
  context?: CommandContext
): ReminderItem | null {
  if (reminders.length === 0) return null;

  // Referències contextuals ("elimina'l", "esborra l'últim", "mou-ho a divendres")
  if (isContextualReference(query)) {
    if (context?.lastReminderId) {
      const fromContext = reminders.find((r) => r.id === context.lastReminderId);
      if (fromContext) return fromContext;
    }
    const sorted = [...reminders].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    return sorted.find((r) => !r.completed) || sorted[0] || null;
  }

  // Referències per data ("el de demà", "el recordatori de divendres", "el d'avui")
  const dateRefMatch = stripAccents(query).match(
    /(?:^|\b)(?:el|la|els|les)?\s*(?:recordatori|deure|tasca|cosa)?\s*(?:de|d'|per a|per al)\s+(avui|dema passat|dema|hoy|manana|dilluns|dimarts|dimecres|dijous|divendres|dissabte|diumenge)$/
  );
  if (dateRefMatch) {
    const iso = resolveCatalanDate(dateRefMatch[1], now);
    if (iso) {
      const byDate = reminders.filter((r) => r.dueDate === iso);
      if (byDate.length > 0) {
        return byDate.find((r) => !r.completed) || byDate[0];
      }
    }
  }

  // Cerca intel·ligent: exacte + subcadena + sinònims + arrels + tolerància a faltes
  let best: ReminderItem | null = null;
  let bestScore = 0;

  for (const rem of reminders) {
    let score = scoreReminderMatch(query, rem.text);
    // Petit bonus per als pendents en cas d'empat
    if (score > 0 && !rem.completed) {
      score += 4;
    }
    if (score > bestScore) {
      bestScore = score;
      best = rem;
    }
  }

  return bestScore >= 32 ? best : null;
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

function cleanTargetQuery(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:el\s+recordatori|la\s+nota|el\s+deure|la\s+tasca|el\s+recordatorio|la\s+tarea|el\s+de|la\s+de|del|de|d['’]|el|la|els|les|l['’])\s+/i, '')
    .replace(/^["'«»“”]|["'«»“”]$/g, '')
    .replace(/[.!?]+$/, '')
    .trim();
}

/**
 * Detecta si l'usuari vol eliminar, editar, canviar de data, reanomenar o marcar com a fet
 * un recordatori existent.
 *
 * IMPORTANT: Si la frase és clarament una ordre (ex. "elimina el recordatori X") i no troba
 * coincidència, retorna `{ kind: 'unmatched' }` perquè MAI no es creï un recordatori nou
 * anomenat "Elimina el recordatori X".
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

  // 1. ELIMINAR / ESBORRAR / TREURE (inclou pronoms febles: "elimina'l", "esborra-ho", "treu-lo")
  const deletePronoun = cleanedInput.match(
    /^(?:elimina|esborra|suprimeix|treu|borra|quita|cancel[·.]?la)(?:['’\-]?(?:l|la|lo|ho|els|les))$/i
  );
  if (deletePronoun) {
    const target = findMatchingReminder('aixo', reminders, now, context);
    if (target) {
      return {
        kind: 'action',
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
    return {
      kind: 'unmatched',
      reply: 'No tens cap recordatori per eliminar ara mateix.',
    };
  }

  const deleteMatch = cleanedInput.match(
    /^(?:elimina(?:['’\-]?(?:l|lo|ho))?|eliminar|esborra(?:['’\-]?(?:l|lo|ho))?|esborrar|suprimeix|suprimir|treu(?:['’\-]?(?:l|lo|ho))?|treure|borra(?:['’\-]?(?:l|lo|ho))?|borrar|quita(?:['’\-]?(?:l|lo|ho))?|quitar|cancel[·.]?la|cancelar)\s+(.+)$/i
  );
  if (deleteMatch) {
    const rawTarget = deleteMatch[1].trim();
    const targetQuery = cleanTargetQuery(rawTarget);
    const target = findMatchingReminder(targetQuery || rawTarget, reminders, now, context);
    if (target) {
      return {
        kind: 'action',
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
    return {
      kind: 'unmatched',
      reply:
        reminders.length === 0
          ? 'No tens cap recordatori desat per eliminar.'
          : `No he trobat cap recordatori que coincideixi amb «${targetQuery || rawTarget}». Prova d’obrir «Edita recordatoris» o digues-m’ho amb una altra paraula.`,
    };
  }

  // 2. MARCAR COM A FET / COMPLETAT ("ja he anat a la piscina", "ja he fet els deures", "marca X com a fet")
  const completePatterns: RegExp[] = [
    /^(?:marca|marcar)\s+(.+?)\s+(?:com\s+a\s+)?(?:fet|feta|fets|fetes|completat|completada|acabat|acabada|llest|llesta|hecho|hecha|listo|lista)[.!?]*$/i,
    /^(?:ja\s+he\s+(?:fet|anat|comprat|acabat|estudiat|entregat|lliurat|vist|trucat|pagat)|he\s+acabat|ja\s+esta\s+fet|ya\s+he\s+(?:hecho|ido|comprado|acabado|terminado|entregado))\s+(.+)$/i,
    /^completa(?:r)?\s+(.+)$/i,
  ];
  for (const regex of completePatterns) {
    const match = cleanedInput.match(regex);
    if (!match) continue;
    const rawTarget = match[1].trim();
    const targetQuery = cleanTargetQuery(rawTarget.replace(/^(?:a\s+la|a\s+l'|al|els|les|el|la|de|amb)\s+/i, ''));
    const target = findMatchingReminder(targetQuery || rawTarget, reminders, now, context);
    if (target) {
      return {
        kind: 'action',
        reply: `Vols marcar «${target.text}» com a fet?`,
        action: {
          id: makeActionId(),
          action: 'complete',
          reminderId: target.id,
          originalText: target.text,
          originalDueDate: target.dueDate,
          newText: target.text,
          newDueDate: target.dueDate || '',
        },
      };
    }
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

    const targetQuery = cleanTargetQuery(rawTarget);
    const target = findMatchingReminder(targetQuery || rawTarget, reminders, now, context);
    if (target) {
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

    // Només bloquegem com a "unmatched" si era clarament una ordre de moure/reprogramar (no "posa piscina a demà")
    if (i <= 2) {
      return {
        kind: 'unmatched',
        reply: `No he trobat cap recordatori que coincideixi amb «${targetQuery || rawTarget}» per canviar-li la data.`,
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

    // Si en el patró genèric "canvia X a demà" el destí és una data, ho tractem com a canvi de data!
    const maybeDate = resolveCatalanDate(nextValue, now);
    const target = findMatchingReminder(rawTarget, reminders, now, context);
    if (target) {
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

  // 5. Fallback de seguretat: si la frase conté clarament una ordre destructiva/d'edició al principi, no deixem mai crear un recordatori nou amb aquest text
  if (
    /^(?:elimina|eliminar|esborra|esborrar|suprimeix|suprimir|treu|treure|borra|borrar|quita|quitar|canvia|canviar|edita|editar|modifica|modificar|renombra|renombrar|mou|moure|reprograma|reprogramar)\b/.test(
      norm
    )
  ) {
    return {
      kind: 'unmatched',
      reply:
        'No he sabut trobar quin recordatori vols modificar o eliminar. Prova d’escriure una paraula clau del títol o obre «Edita recordatoris».',
    };
  }

  return null;
}
