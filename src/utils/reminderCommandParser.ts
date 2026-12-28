import {
  CalendarEvent,
  PendingCalendarEventAction,
  PendingReminderAction,
  ReminderItem,
} from '../types/calendar';
import { addDays, formatEventTimeRange, formatLocalIsoDate, startOfDay } from './dateUtils';
import { areTokensSynonyms, stemToken, stripAccents, tokenizeMeaningful } from './catalanNlu';
import { isClassEvent } from './universityMatcher';

export type ParsedIntent = 'delete' | 'complete' | 'reschedule' | 'rename';

export interface CandidateOption {
  kind: 'reminder' | 'event';
  id: string;
  label: string;
  dateLabel?: string;
}

export type ReminderCommandResult =
  | { kind: 'action'; reply: string; action: PendingReminderAction }
  | { kind: 'event_action'; reply: string; eventAction: PendingCalendarEventAction }
  | {
      kind: 'disambiguate';
      reply: string;
      intent: ParsedIntent;
      targetDate?: string;
      candidates: CandidateOption[];
    }
  | { kind: 'unmatched'; reply: string };

export interface CommandContext {
  lastReminderId?: string | null;
  lastEventId?: string | null;
  lastCandidates?: CandidateOption[];
  lastIntent?: ParsedIntent | null;
  lastTargetDate?: string | null;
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

// Paraules funcionals i de farciment que no ajuden a identificar el títol real d'una activitat
const INTENT_FILLER_TOKENS = new Set([
  'elimina', 'eliminar', 'esborra', 'esborrar', 'borra', 'borrar', 'suprimeix', 'suprimir',
  'treu', 'treure', 'quita', 'quitar', 'cancel', 'cancela', 'cancelar', 'anula', 'anular',
  'descarta', 'descartar', 'fora', 'fuera', 'tira', 'oblida', 'oblidat', 'olvidate', 'olvidalo',
  'suspes', 'suspen', 'suspendre', 'suspendido', 'suspender',
  'cal', 'caldra', 'falta', 'necessari', 'necesario', 'tenir', 'tener', 'hace',
  'sigui', 'surti', 'aparegui', 'veure', 'este', 'salga', 'aparezca', 'ver',
  'podre', 'puc', 'puedo', 'anire', 'ire', 'vaig', 'voy', 'passo', 'paso', 'desdit', 'pal',
  'final', 'finalment', 'finalmente', 'veritat', 'verdad', 'ja', 'ya', 'encara', 'todavia',
  'resolt', 'resolta', 'solucionat', 'solucionada', 'enllestit', 'enllestida', 'superat', 'superada',
  'fet', 'feta', 'fets', 'fetes', 'hecho', 'hecha', 'llest', 'llesta', 'listo', 'lista',
  'completat', 'completada', 'completado', 'acabat', 'acabada', 'acabado', 'terminado', 'finalitzat',
  'marca', 'marcar', 'posa', 'posar', 'pon', 'poner', 'check', 'ok', 'vale', 'vinc', 'vengo',
  'torno', 'vuelvo', 'sortit', 'sali', 'acabo', 'acaba', 'acabar', 'deixa', 'deixar', 'dejalo',
  'mou', 'moure', 'mueve', 'mover', 'passa', 'passar', 'pasa', 'pasar', 'reprograma', 'reprogramar',
  'ajorna', 'ajornar', 'aplaza', 'posposa', 'posposar', 'pospon', 'avança', 'avanca', 'avancar',
  'adelanta', 'adelantar', 'trasllada', 'traslladar', 'canvia', 'canviar', 'cambia', 'cambiar',
  'modifica', 'modificar', 'edita', 'editar', 'renombra', 'renombrar', 'millor', 'mejor',
  'comptes', 'lloc', 'vez', 'qualsevol', 'cualquier', 'alguna', 'algun', 'algo',
  'activitat', 'actividad', 'esdeveniment', 'evento', 'sessio', 'sesion', 'cita', 'plan',
  'recordatori', 'recordatorio', 'deure', 'deures', 'tasca', 'tasques', 'tarea', 'tareas',
  'nota', 'notes', 'cosa', 'coses', 'tema', 'agenda', 'calendari', 'calendario', 'llista', 'lista',
  'pots', 'podries', 'puedes', 'podrias', 'siusplau', 'sisplau', 'favor', 'gracies', 'gracias',
  'hola', 'ei', 'ep', 'escolta', 'mira', 'doncs', 'bueno', 'pues', 'tinc', 'tengo', 'haig',
  'hagi', 'haura', 'hi', 'ho', 'el', 'la', 'els', 'les', 'lo', 'los', 'las', 'un', 'una',
  'meu', 'meva', 'meus', 'meves', 'vull', 'quiero', 'voldria', 'quisiera', 'necesito', 'necessito',
  'anar', 'ir', 'estar', 'fer', 'hacer', 'tenir', 'tener', 'haver', 'haber', 'estaria', 'esta',
  'era', 'sera', 'ser', 'diu', 'nom', 'titol', 'titulo', 'nombre', 'data', 'fecha',
  'primera', 'primer', 'segona', 'segon', 'tercera', 'tercer', 'ultim', 'ultima', 'darrer', 'darrera',
  'mateix', 'mateixa', 'aquest', 'aquesta', 'aixo', 'allo', 'eso', 'esto', 'aquell', 'aquella',
  'avui', 'hoy', 'dema', 'manana', 'ahir', 'ayer', 'dilluns', 'dimarts', 'dimecres', 'dijous',
  'divendres', 'dissabte', 'diumenge', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo',
]);

const GENERIC_ITEM_NOUNS_RE =
  /\b(?:sessio|sesion|reunio|reunion|cita|activitat|actividad|esdeveniment|evento|trobada|plan|recordatori|recordatorio|deure|deures|tasca|tarea|nota|cosa|aixo|allo|eso|esto|ho|lo|el|la)\b/;

function makeActionId(prefix = 'ract'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function resolveCatalanDate(rawDate: string, now: Date): string | null {
  const norm = stripAccents(rawDate)
    .replace(/[.!?]+$/, '')
    .replace(/^(?:el\s+dia|dia|per\s+al|per\s+a|al|a\s+la|a\s+l'|para\s+el|para\s+la|el)\s+/, '')
    .trim();
  const base = startOfDay(now);

  if (norm === 'avui' || norm === 'hoy') return formatLocalIsoDate(base);
  if (norm === 'dema' || norm === 'manana') return formatLocalIsoDate(addDays(base, 1));
  if (norm === 'dema passat' || norm === 'pasado manana') {
    return formatLocalIsoDate(addDays(base, 2));
  }
  if (norm === 'ahir' || norm === 'ayer') return formatLocalIsoDate(addDays(base, -1));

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
    .replace(/\s+(?:que\s+ve|proxim|seguent|que\s+viene|proximo|siguiente)$/, '')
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

interface ExtractedDate {
  text: string;
  iso: string;
  index: number;
}

/**
 * Extreu totes les mencions de data presents en qualsevol punt de la frase, en ordre d'aparició.
 */
function extractAllDates(rawText: string, now: Date): ExtractedDate[] {
  const norm = stripAccents(rawText);
  const results: ExtractedDate[] = [];
  const usedRanges: Array<[number, number]> = [];

  const overlaps = (start: number, end: number) =>
    usedRanges.some(([s, e]) => start < e && end > s);

  const patterns: RegExp[] = [
    /\b(?:dema passat|pasado manana)\b/g,
    /\b(?:d'aqui|en)\s+(?:\d+|una?)\s+(?:dies|dia|dias|setmanes|setmana|semanas|semana)\b/g,
    /\b\d{4}-\d{2}-\d{2}\b/g,
    /\b\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?\b/g,
    /\b\d{1,2}\s+(?:de\s+|d')?(?:gener|febrer|marc|abril|maig|juny|juliol|agost|setembre|octubre|novembre|desembre|enero|febrero|marzo|mayo|junio|julio|agosto|septiembre|noviembre|diciembre)\b/g,
    /\b(?:avui|dema|ahir|hoy|manana|ayer|dilluns|dimarts|dimecres|dijous|divendres|dissabte|diumenge|lunes|martes|miercoles|jueves|viernes|sabado|domingo)(?:\s+(?:que\s+ve|proxim|seguent|que\s+viene))?\b/g,
  ];

  for (const pat of patterns) {
    let m: RegExpExecArray | null;
    while ((m = pat.exec(norm)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      if (overlaps(start, end)) continue;
      const iso = resolveCatalanDate(m[0], now);
      if (!iso) continue;
      usedRanges.push([start, end]);
      results.push({ text: m[0], iso, index: start });
    }
  }

  return results.sort((a, b) => a.index - b.index);
}

function resolveRelativeShiftDays(norm: string): number | null {
  if (/\b(?:l'endema|el\s+dia\s+seguent|un\s+dia\s+(?:mes\s+tard|despres)|al\s+dia\s+siguiente|un\s+dia\s+despues)\b/.test(norm)) {
    return 1;
  }
  if (/\b(?:el\s+dia\s+abans|un\s+dia\s+abans|un\s+dia\s+antes)\b/.test(norm)) {
    return -1;
  }
  const plusDays = norm.match(/\b(\d+|dos|dues|tres)\s+(?:dies|dias)\s+(?:mes\s+tard|despres|mas\s+tarde|despues)\b/);
  if (plusDays) {
    const map: Record<string, number> = { dos: 2, dues: 2, tres: 3 };
    return map[plusDays[1]] ?? Number(plusDays[1]);
  }
  if (/\b(?:una\s+setmana\s+(?:mes\s+tard|mes|despres)|una\s+semana\s+(?:mas\s+tarde|despues)|la\s+setmana\s+(?:que\s+ve|seguent|vinent))\b/.test(norm)) {
    return 7;
  }
  if (/\b(?:una\s+setmana\s+abans|una\s+semana\s+antes)\b/.test(norm)) {
    return -7;
  }
  return null;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = prev[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + cost);
      diag = temp;
    }
  }
  return prev[b.length];
}

function formatEventDateLabel(event: CalendarEvent, timeZone?: string): string {
  const iso = formatLocalIsoDate(event.start);
  return `${iso} · ${formatEventTimeRange(event, timeZone)}`;
}

function extractContentTokens(text: string): string[] {
  const rawTokens = tokenizeMeaningful(text);
  const filtered = rawTokens.filter((tok) => !INTENT_FILLER_TOKENS.has(tok));
  return filtered;
}

/**
 * Puntua quant del TÍTOL d'un recordatori/esdeveniment apareix dins d'una frase lliure
 * (fins i tot si la frase té moltes paraules de farciment com "ja no cal tenir la ... de divendres").
 * Retorna 0..100.
 */
function scoreSentenceAgainstTitle(sentence: string, title: string): number {
  const sNorm = stripAccents(sentence).replace(/["'«»“”.,:;!?]+/g, ' ').replace(/\s+/g, ' ').trim();
  const tNorm = stripAccents(title).replace(/["'«»“”.,:;!?]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!sNorm || !tNorm) return 0;

  if (sNorm === tNorm) return 100;
  if (tNorm.length >= 3 && new RegExp(`(?:^|[^a-z0-9])${tNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`).test(sNorm)) {
    return 94;
  }

  const sTokens = extractContentTokens(sentence);
  const tTokens = tokenizeMeaningful(title);

  if (tTokens.length === 0 || sTokens.length === 0) {
    return 0;
  }

  let matchedWeight = 0;
  let strongMatches = 0;

  for (const tt of tTokens) {
    const tStem = stemToken(tt);
    let best = 0;

    for (const st of sTokens) {
      const sStem = stemToken(st);
      if (st === tt) {
        best = Math.max(best, 1.0);
      } else if (tStem.length >= 3 && sStem === tStem) {
        best = Math.max(best, 0.94);
      } else if (areTokensSynonyms(st, tt)) {
        best = Math.max(best, 0.86);
      } else if (st.length >= 4 && tt.length >= 4 && (st.startsWith(tStem) || tt.startsWith(sStem))) {
        best = Math.max(best, 0.78);
      } else if (st.length >= 4 && tt.length >= 4) {
        const dist = levenshtein(st, tt);
        const maxLen = Math.max(st.length, tt.length);
        const ratio = 1 - dist / maxLen;
        if (dist <= 1 || (maxLen >= 6 && dist <= 2) || ratio >= 0.74) {
          best = Math.max(best, 0.72 * ratio);
        }
      }
    }

    if (best >= 0.7) strongMatches += 1;
    matchedWeight += best;
  }

  if (strongMatches === 0) return 0;

  // Recall del títol dins de la frase (clau perquè frases llargues no penalitzin el títol!)
  const recall = matchedWeight / tTokens.length;
  // Petit bonus si la frase no té gaire soroll addicional
  const precisionBonus = Math.min(8, Math.round((strongMatches / sTokens.length) * 8));
  return Math.min(98, Math.round(recall * 84 + precisionBonus));
}

function detectExplicitTargetHint(norm: string): 'reminder' | 'event' | null {
  if (/\b(?:esdeveniment|evento|calendari|calendario)\b/.test(norm)) {
    return 'event';
  }
  if (/\b(?:recordatori|recordatorio|deure|deures|tasca|tarea|nota)\b/.test(norm)) {
    return 'reminder';
  }
  return null;
}

function isPureCreateSentence(norm: string): boolean {
  // "no vull oblidar-me de...", "que no m'oblidi...", "no se me olvide..." SÓN CREACIÓ, MAI ELIMINACIÓ!
  if (
    /\b(?:no\s+vull\s+oblidar|que\s+no\s+m['’]?oblidi|no\s+m['’]?oblidar|no\s+me\s+quiero\s+olvidar|no\s+se\s+me\s+olvide)\b/.test(
      norm
    )
  ) {
    return true;
  }

  // Creació explícita sempre que no contingui negació/eliminació/cancel·lació/canvi/fet
  const hasAntiCreate =
    /\b(?:ja\s+no|ya\s+no|no\s+cal|no\s+fa\s+falta|no\s+hace\s+falta|no\s+vull|no\s+quiero|no\s+podre|no\s+puc|no\s+puedo|no\s+anire|no\s+ire|no\s+hi\s+ha|no\s+hay|elimina|esborra|borra|suprimeix|treu|quita|cancel|anula|descarta|suspen|oblida't|olvidate|fora|fuera|ja\s+he|ya\s+he|ja\s+vaig|ya\s+fui|acabo\s+d|fet\b|feta\b|hecho|hecha|llest|listo|mou|passa|reprograma|ajorna|posposa|millor|canvia|en\s+comptes\s+de|en\s+lloc\s+de|en\s+vez\s+de)\b/.test(
      norm
    );
  if (hasAntiCreate) return false;

  return /^\s*(?:(?:ei|ep|hola|escolta|mira)[,.\s]+)*(?:(?:em\s+pots|pots|podries|me\s+puedes|puedes)\s+)?(?:recorda['’]?m|recuerdame|apunta['’]?m|apuntame|anota['’]?m|anotame|afegeix|agrega|anade|crea|crear|posa['’]?m|ponme|tinc\s+un|tinc\s+una|tengo\s+un|tengo\s+una|vull\s+anar|quiero\s+ir|he\s+de|haig\s+de|tengo\s+que)\b/.test(
    norm
  );
}

/**
 * Classifica la intenció semàntica real de la frase, independentment de l'ordre o
 * de les paraules exactes que faci servir l'usuari.
 */
function detectIntent(
  norm: string,
  extractedDates: ExtractedDate[],
  relativeShift: number | null
): ParsedIntent | null {
  if (isPureCreateSentence(norm)) {
    return null;
  }

  let deleteScore = 0;
  let completeScore = 0;
  let rescheduleScore = 0;
  let renameScore = 0;

  // Negació de realització ("encara no he fet", "no ho tinc fet", "haig de fer") impedeix marcar com a completat
  const isNegatedComplete =
    /\b(?:encara\s+no|todavia\s+no|aun\s+no|no\s+(?:l['’]?)?he\s+(?:fet|anat|comprat|acabat|entregat)|no\s+ho\s+tinc\s+fet|he\s+de\s+fer|haig\s+de\s+fer|per\s+fer|por\s+hacer)\b/.test(
      norm
    );

  // --- DELETE / CANCEL / DROP / NO LONGER NEEDED ---
  const deleteStrongPatterns: RegExp[] = [
    /\b(?:elimina|eliminar|esborra|esborrar|borra|borrar|suprimeix|suprimir|treu|treure|quita|quitar|descarta|descartar|anula|anular|cancel[·.]?la|cancelar|susp[eè]n|suspendre|suspendido|suspender)\w*/,
    /\b(?:ja\s+no\s+cal|ya\s+no\s+hace\s+falta|no\s+cal\s+tenir|no\s+cal\s+que|ja\s+no\s+fa\s+falta|no\s+fa\s+falta|no\s+hace\s+falta|ja\s+no\s+es\s+necessari|ya\s+no\s+es\s+necesario|no\s+es\s+necessari|sense\s+necessitat|ja\s+no\s+toca|ya\s+no\s+toca)\b/,
    /\b(?:ja\s+no\s+vull|ya\s+no\s+quiero|no\s+vull\s+que\s+(?:hi\s+)?sigui|no\s+vull\s+que\s+surti|no\s+vull\s+que\s+aparegui|no\s+vull\s+tenir|no\s+vull\s+veure|no\s+vull\s+anar|no\s+hi\s+vull|no\s+quiero\s+que\s+este|no\s+quiero\s+que\s+salga|no\s+quiero\s+tener|no\s+quiero\s+ir|no\s+m['’]?ho\s+recordis|no\s+me\s+lo\s+recuerdes|no\s+me['’]?l\s+posis)\b/,
    /\b(?:s['’]?ha\s+(?:anul[·.]?lat|cancel[·.]?lat|suspes)|han\s+(?:anul[·.]?lat|cancel[·.]?lat|suspes)|m['’]?han\s+(?:anul[·.]?lat|cancel[·.]?lat|suspes)|se\s+ha\s+(?:cancelado|anulado|suspendido|caido)|han\s+(?:cancelado|anulado|suspendido)|me\s+han\s+(?:cancelado|anulado))\b/,
    /\b(?:ja\s+no\s+(?:(?:he|haig)\s+d['’]|tinc|puc|podre|anire|vaig|cal|hi\s+ha|vull|em\s+fa)|ya\s+no\s+(?:tengo|puedo|podre|ire|voy|hay|quiero|me\s+hace))\b/,
    /\b(?:oblida['’]?t|olvidate|olvidalo|passo\s+d['’]|passo\s+de|passa\s+d['’]|paso\s+de|deixa['’\-]?ho\s+estar|deixa['’\-]?l\s+estar|dejalo\s+estar|m['’]?he\s+desdit|em\s+fa\s+pal|no\s+tinc\s+ganes\s+d['’]?anar|no\s+tengo\s+ganas\s+de\s+ir|no\s+cal\s+que\s+(?:hi\s+)?vagi)\b/,
    /\b(?:fora\s+(?:de\s+l['’]?agenda|del\s+calendari|de\s+la\s+llista)|fuera\s+(?:de\s+la\s+agenda|del\s+calendario|de\s+la\s+lista))\b/,
    /\b(?:al\s+final\s+no\s+(?:hi\s+ha|vaig|hi\s+vaig|anire|hi\s+anire|cal|tinc|puc|voy|hay|puedo)|finalment\s+no\b|no\s+(?:hi\s+)?(?:podre|puc|anire|vaig)\s+(?:anar|ir|assistir|acudir)|no\s+puedo\s+ir|no\s+podre\s+ir|no\s+ire|no\s+voy\s+a\s+ir)\b/,
  ];
  for (const pat of deleteStrongPatterns) {
    if (pat.test(norm)) deleteScore += 6;
  }
  if (/\b(?:no\s+cal|no\s+hi\s+ha|no\s+hay|fora|fuera|tira['’\-]?l|tira['’\-]?ho|tira['’\-]?la)\b/.test(norm)) {
    deleteScore += 4;
  }
  // Cas curt "demà fora" / "piscina no" / "sense la piscina"
  if (/\bsense\s+(?:la|el|els|les|l['’])\s*[a-z]{3,}/.test(norm) || /\bno\s+em\s+fa\s+falta\b/.test(norm)) {
    deleteScore += 4;
  }

  // --- COMPLETE / ALREADY DONE ---
  if (!isNegatedComplete) {
    const completeStrongPatterns: RegExp[] = [
      /\b(?:com\s+a\s+(?:fet|feta|completat|completada|acabat|acabada)|como\s+hecho|como\s+completado|marca\w*\s+.*\s+(?:fet|feta|completat|acabat|hecho|listo))\b/,
      /\b(?:ja\s+(?:hi\s+|l['’]?|els\s+|les\s+|ho\s+)?he\s+(?:fet|anat|comprat|acabat|estudiat|entregat|lliurat|vist|trucat|pagat|estat|acudit|passat|assistit|enviat|ordenat|netejat|preparat|llegit|repassat|resolt)|ja\s+(?:hi\s+|ho\s+|l['’]?)?vaig\s+(?:anar|fer|comprar|entregar|pagar|estudiar|trucar|acabar|enviar|estat))\b/,
      /\b(?:ya\s+(?:lo\s+|la\s+|los\s+|las\s+)?he\s+(?:hecho|ido|comprado|acabado|terminado|entregado|pagado|estudiado|llamado|enviado)|ya\s+(?:lo\s+|la\s+)?(?:hice|pague|compre|entregue|llame|estudie|termine|acabe|envie|limpie|ordene|reserve|lei|repase|fui|estuve))\b/,
      /\b(?:acabo\s+d['’](?:anar|entregar|acabar|fer|comprar|pagar|trucar|sortir|enviar|acudir|arribar|estudiar)|acabo\s+de\s+(?:sortir|tornar|arribar|venir|fer|comprar|pagar|trucar|entregar|acabar|llegir|repassar|enviar|hacer|ir|entregar|terminar|comprar|llamar|salir|llegar|volver))\b/,
      /\b(?:vinc\s+(?:del?|de\s+la|de\s+l['’])|torno\s+(?:del?|de\s+la|de\s+l['’])|vengo\s+(?:del?|de\s+la)|vuelvo\s+(?:del?|de\s+la)|ja\s+he\s+(?:tornat|sortit)\s+d)\b/,
      /\b(?:ja\s+esta\s*(?:fet|feta|llest|llesta|enllestit|enllestida|pagat|pagada|comprat|comprada|entregat|entregada|resolt|resolta|solucionat|solucionada|completat|completada)?\b|ya\s+esta\s*(?:hecho|hecha|listo|lista|terminado|acabado|pagado|comprado|entregado)?\b)/,
      /\b(?:ho\s+tinc\s+(?:fet|feta|enllestit|enllestida|resolt|resolta|llest|llesta)|tinc\s+(?:fet|feta|enllestit|resolt)|em\s+trec\s+.*de\s+sobre|tret\s+de\s+sobre|me\s+quito\s+.*de\s+encima)\b/,
      /\b(?:completat|completada|finalitzat|finalitzada|enllestit|enllestida|resolt|resolta|solucionat|solucionada|superat|superada|complert|complerta|completa|completar|finalitza|finalitzar)\b/,
    ];
    for (const pat of completeStrongPatterns) {
      if (pat.test(norm)) completeScore += 6;
    }
    if (/(?:^|[\s:,\-])(?:fet|feta|fets|fetes|llest|llesta|hecho|hecha|listo|lista|check)[.!?]*$/i.test(norm) || /^fet\s*[:\-]/.test(norm)) {
      completeScore += 5;
    }
  }

  // --- RESCHEDULE / MOVE TO ANOTHER DATE ---
  const rescheduleStrongPatterns: RegExp[] = [
    /\b(?:mou|moure|mueve|mover|passa['’\-]?[lho]|passa|passar|pasa|pasar|reprograma|reprogramar|ajorna|ajornar|ajornem|aplaza|aplazar|posposa|posposar|pospon|posponer|endarrereix|endarrerir|avanca|avancar|adelanta|adelantar|trasllada|traslladar)\b/,
    /\b(?:canvia|canviar|cambia|cambiar|modifica|modificar)\s+(?:la\s+data|el\s+dia|la\s+fecha|de\s+dia|ho\s+a|['’\-]?[lho]\s+(?:a|per))\b/,
    /\b(?:deixa['’\-]?[lho]|deixa|dejalo|ponlo|posa['’\-]?[lho]|fica['’\-]?[lho])\s+(?:per|a|al|para|cap\s+a)\b/,
    /\b(?:millor\s+(?:el|al|per\s+a|per\s+al)?\s*(?:avui|dema|dilluns|dimarts|dimecres|dijous|divendres|dissabte|diumenge|\d)|mejor\s+(?:el|para\s+el)?\s*(?:hoy|manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|\d))\b/,
    /\b(?:m['’]?han\s+(?:mogut|canviat|ajornat|posposat|avancat)|s['’]?ha\s+(?:mogut|ajornat|posposat|avancat|canviat)|han\s+(?:mogut|ajornat|posposat|avancat)|me\s+(?:lo\s+)?han\s+(?:movido|cambiado|aplazado|pospuesto)|se\s+ha\s+(?:movido|aplazado|pospuesto|cambiado))\b/,
    /\b(?:al\s+final\s+.*(?:es|sera|va)\s+(?:el\s+|al\s+|per\s+a\s+|per\s+al\s+)?(?:avui|dema|dilluns|dimarts|dimecres|dijous|divendres|dissabte|diumenge|\d))\b/,
    /\b(?:un\s+altre\s+dia|otro\s+dia)\b/,
  ];
  for (const pat of rescheduleStrongPatterns) {
    if (pat.test(norm)) rescheduleScore += 6;
  }
  if (relativeShift !== null) {
    rescheduleScore += 7;
  }
  if (extractedDates.length >= 2 && /\b(?:no|en\s+comptes\s+de|en\s+lloc\s+de|en\s+vez\s+de|millor|mejor|passa|mou|canvia)\b/.test(norm)) {
    rescheduleScore += 8;
  }
  // Si hi ha una frase de "no puc anar" + "millor/passa/deixa/per <data>", guanya RESCHEDULE sobre DELETE!
  if (
    deleteScore > 0 &&
    rescheduleScore >= 6 &&
    (extractedDates.length >= 1 || relativeShift !== null)
  ) {
    return 'reschedule';
  }
  // Evitem fals positiu de "passo d'anar" (delete) com a "passa" (reschedule)
  if (/\b(?:passo\s+d['’]|passo\s+de|passa\s+d['’]|paso\s+de)\b/.test(norm) && extractedDates.length < 2) {
    rescheduleScore = 0;
  }

  // --- RENAME / REPLACE TITLE ---
  const renamePatterns: RegExp[] = [
    /\b(?:canvia|canviar|modifica|modificar|edita|editar|cambia|cambiar)\s+(?:el\s+t[ií]tol|el\s+nom|el\s+text|el\s+nombre|el\s+titulo)\b/,
    /\b(?:renombra|renombrar|anomena|anomenar|digues['’\-]?li|posa['’\-]?li|llamalo)\b/,
    /\b(?:en\s+comptes\s+de|en\s+lloc\s+de|en\s+vez\s+de)\b/,
    /\bno\s+era\s+.+,\s*(?:era|sino|es)\s+/,
    /\bem\s+vaig\s+equivocar\b/,
  ];
  for (const pat of renamePatterns) {
    if (pat.test(norm)) renameScore += 6;
  }
  // "en comptes de demà, divendres" és reschedule, no rename
  if (renameScore > 0 && extractedDates.length >= 2) {
    rescheduleScore += 5;
  }

  const ranked: Array<[ParsedIntent, number]> = [
    ['delete', deleteScore],
    ['complete', completeScore],
    ['reschedule', rescheduleScore],
    ['rename', renameScore],
  ];
  ranked.sort((a, b) => b[1] - a[1]);

  if (ranked[0][1] < 4) return null;
  return ranked[0][0];
}

function parseSelectionIndex(norm: string): number | null {
  const clean = norm.replace(/[.,:;!?'"«»“”]+/g, '').trim();
  if (/^(?:la\s+primera|el\s+primer|primera|primer|la\s+1|el\s+1|1|uno|una|primero)$/.test(clean)) return 0;
  if (/^(?:la\s+segona|el\s+segon|segona|segon|la\s+2|el\s+2|2|dos|segundo|segunda)$/.test(clean)) return 1;
  if (/^(?:la\s+tercera|el\s+tercer|tercera|tercer|la\s+3|el\s+3|3|tres|tercero)$/.test(clean)) return 2;
  if (/^(?:la\s+quarta|el\s+quart|quarta|quart|la\s+4|el\s+4|4|cuatro)$/.test(clean)) return 3;
  return null;
}

function isContextualPronounOnly(norm: string): boolean {
  const cleaned = norm
    .replace(/[.,:;!?'"«»“”]+/g, ' ')
    .replace(/\b(?:elimina|esborra|borra|suprimeix|treu|quita|cancel[·.]?la|ja|ya|he|l['’]?he|ho|lo|la|el|els|les|fet|feta|hecho|listo|llest|acabat|com|a|marca|completa|mou|passa|aixo|allo|eso|esto|ultim|ultima|darrer|darrera|mateix|mateixa|aquest|aquesta|si|us|plau|sisplau|por|favor|no|cal|vull|que|hi|sigui|del|de|agenda|calendari|llista)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length === 0;
}

function makeEventAction(
  event: CalendarEvent,
  action: 'delete' | 'reschedule',
  context?: CommandContext,
  newDate?: string
): PendingCalendarEventAction {
  const isWritable = context?.writableCalendarIds
    ? context.writableCalendarIds.has(event.calendarId)
    : true;
  return {
    id: makeActionId('evact'),
    action,
    eventId: event.id,
    calendarId: event.calendarId,
    calendarName: event.calendarName,
    title: event.title,
    dateLabel: formatEventDateLabel(event, context?.timeZone),
    newDate,
    isWritable,
  };
}

function buildResultForReminder(
  intent: ParsedIntent,
  target: ReminderItem,
  newDate?: string,
  newText?: string
): ReminderCommandResult {
  if (intent === 'delete') {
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
  if (intent === 'complete') {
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
  if (intent === 'reschedule' && newDate) {
    return {
      kind: 'action',
      reply: `He preparat el canvi de data de «${target.text}» al ${newDate}. Revisa i confirma:`,
      action: {
        id: makeActionId(),
        action: 'edit',
        reminderId: target.id,
        originalText: target.text,
        originalDueDate: target.dueDate,
        previousDueDate: target.dueDate,
        newText: target.text,
        newDueDate: newDate,
      },
    };
  }
  const cleanTitle = (newText || target.text).trim();
  const capitalized = cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1);
  return {
    kind: 'action',
    reply: `He preparat el canvi de títol de «${target.text}» a «${capitalized}». Revisa i confirma:`,
    action: {
      id: makeActionId(),
      action: 'edit',
      reminderId: target.id,
      originalText: target.text,
      originalDueDate: target.dueDate,
      previousDueDate: target.dueDate,
      newText: capitalized,
      newDueDate: target.dueDate || '',
    },
  };
}

function buildResultForEvent(
  intent: ParsedIntent,
  event: CalendarEvent,
  context?: CommandContext,
  newDate?: string
): ReminderCommandResult {
  const isWritable = context?.writableCalendarIds
    ? context.writableCalendarIds.has(event.calendarId)
    : true;
  if (!isWritable) {
    return {
      kind: 'unmatched',
      reply: `He trobat «${event.title}» al calendari de només lectura «${event.calendarName}», així que no es pot modificar des d’aquí.`,
    };
  }

  if (intent === 'reschedule' && newDate) {
    const evAct = makeEventAction(event, 'reschedule', context, newDate);
    return {
      kind: 'event_action',
      reply: `Vols moure «${evAct.title}» (${evAct.dateLabel}) al ${newDate} a Google Calendar?`,
      eventAction: evAct,
    };
  }

  const evAct = makeEventAction(event, 'delete', context);
  if (intent === 'complete') {
    return {
      kind: 'event_action',
      reply: `«${evAct.title}» (${evAct.dateLabel}) és un esdeveniment de Google Calendar i no té casella de «fet». Vols eliminar-lo del calendari?`,
      eventAction: evAct,
    };
  }
  return {
    kind: 'event_action',
    reply: `He trobat «${evAct.title}» (${evAct.dateLabel}) a Google Calendar. Confirma si el vols eliminar:`,
    eventAction: evAct,
  };
}

interface ScoredCandidate {
  kind: 'reminder' | 'event';
  reminder?: ReminderItem;
  event?: CalendarEvent;
  score: number;
  titleScore: number;
  dateMatched: boolean;
  label: string;
  dateLabel?: string;
}

function buildRenamePair(raw: string): { targetText: string; newText: string } | null {
  const patterns: RegExp[] = [
    /(?:canvia|canviar|modifica|modificar|edita|editar|cambia|cambiar)\s+(?:el\s+t[ií]tol|el\s+nom|el\s+text|el\s+nombre|el\s+titulo)\s+(?:de\s+|del\s+|de\s+la\s+|d['’])?(.+?)\s+(?:a|per|por)\s+(.+)$/i,
    /(?:renombra|renombrar|anomena|anomenar)\s+(.+?)\s+(?:a|com\s+a|per|por)\s+(.+)$/i,
    /en\s+(?:comptes|lloc|vez)\s+de\s+(.+?)[,\s]+(?:posa|fica|es|era|canvia(?:-ho)?\s+a|anomena(?:-ho)?|sigui|pon)\s+(.+)$/i,
    /no\s+era\s+(.+?)[,\s]+(?:era|sino|es)\s+(.+)$/i,
    /(?:canvia|canviar|edita|editar|modifica|modificar|cambia|cambiar)\s+(.+?)\s+(?:a|per|por)\s+(.+)$/i,
  ];
  for (const pat of patterns) {
    const m = raw.match(pat);
    if (!m) continue;
    const targetText = m[1].trim().replace(/^["'«»“”]|["'«»“”]$/g, '').trim();
    const newText = m[2].trim().replace(/^["'«»“”]|["'«»“”]$|[.!?]+$/g, '').trim();
    if (targetText && newText) {
      return { targetText, newText };
    }
  }
  return null;
}

/**
 * Intèrpret semàntic en català/castellà (100% local i gratuït).
 * Reconeix expressions lliures d'eliminar, cancel·lar, marcar com a fet, moure de data
 * o reanomenar tant recordatoris locals com esdeveniments (no classe) de l'Agenda.
 */
export function parseReminderCommand(
  input: string,
  reminders: ReminderItem[],
  now: Date,
  context?: CommandContext
): ReminderCommandResult | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const norm = stripAccents(trimmed);

  // 0. Resposta curta a una pregunta de desambiguació ("la primera", "la segona", "2")
  if (context?.lastCandidates && context.lastCandidates.length > 0 && context.lastIntent) {
    const idx = parseSelectionIndex(norm);
    if (idx !== null && idx < context.lastCandidates.length) {
      const picked = context.lastCandidates[idx];
      if (picked.kind === 'reminder') {
        const target = reminders.find((r) => r.id === picked.id);
        if (target) {
          return buildResultForReminder(
            context.lastIntent,
            target,
            context.lastTargetDate || undefined
          );
        }
      } else {
        const target = (context.events ?? []).find((ev) => ev.id === picked.id);
        if (target) {
          return buildResultForEvent(
            context.lastIntent,
            target,
            context,
            context.lastTargetDate || undefined
          );
        }
      }
    }
  }

  // 1. Extracció de dates i desplaçaments relatius de tota la frase
  const extractedDates = extractAllDates(trimmed, now);
  const relativeShift = resolveRelativeShiftDays(norm);

  // 2. Classificació semàntica de la intenció (sense dependre d'un verb inicial fix!)
  const intent = detectIntent(norm, extractedDates, relativeShift);
  if (!intent) return null;

  const targetHint = detectExplicitTargetHint(norm);
  const nonClassEvents = (context?.events ?? []).filter((ev) => !isClassEvent(ev));

  // 3. Separem data d'origen (per trobar l'ítem) i data de destí (per a reschedule)
  let sourceDateIso: string | null = null;
  let targetDateIso: string | null = null;
  if (intent === 'reschedule') {
    if (extractedDates.length >= 2) {
      // Ex: "no puc anar demà, passa-ho a divendres" -> origen=demà, destí=divendres
      sourceDateIso = extractedDates[0].iso;
      targetDateIso = extractedDates[extractedDates.length - 1].iso;
    } else if (extractedDates.length === 1 && relativeShift === null) {
      // Ex: "passa la piscina a divendres" -> destí=divendres
      targetDateIso = extractedDates[0].iso;
    } else if (extractedDates.length === 1 && relativeShift !== null) {
      // Ex: "la piscina de divendres mou-la una setmana més tard"
      sourceDateIso = extractedDates[0].iso;
      const base = new Date(`${sourceDateIso}T00:00:00`);
      targetDateIso = formatLocalIsoDate(addDays(base, relativeShift));
    }
  } else if (extractedDates.length >= 1) {
    sourceDateIso = extractedDates[0].iso;
  }

  // 4. Cas especial de reanomenat
  let renamePair: { targetText: string; newText: string } | null = null;
  if (intent === 'rename') {
    renamePair = buildRenamePair(trimmed);
  }
  const searchSentence = renamePair ? renamePair.targetText : trimmed;

  // 5. Referència purament pronominal ("elimina'l", "ja l'he fet", "ja no cal", "borra-ho")
  if (isContextualPronounOnly(stripAccents(searchSentence)) && !sourceDateIso) {
    if (context?.lastReminderId) {
      const fromCtx = reminders.find((r) => r.id === context.lastReminderId);
      if (fromCtx && (intent !== 'complete' || !fromCtx.completed)) {
        const finalTargetDate =
          targetDateIso ||
          (relativeShift !== null && fromCtx.dueDate
            ? formatLocalIsoDate(addDays(new Date(`${fromCtx.dueDate}T00:00:00`), relativeShift))
            : undefined);
        return buildResultForReminder(intent, fromCtx, finalTargetDate);
      }
    }
    if (context?.lastEventId) {
      const evCtx = nonClassEvents.find((ev) => ev.id === context.lastEventId);
      if (evCtx) {
        const finalTargetDate =
          targetDateIso ||
          (relativeShift !== null
            ? formatLocalIsoDate(addDays(startOfDay(evCtx.start), relativeShift))
            : undefined);
        return buildResultForEvent(intent, evCtx, context, finalTargetDate);
      }
    }
    // Últim recordatori pendent o més recent
    const sorted = [...reminders].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    const chosen = intent === 'complete' ? sorted.find((r) => !r.completed) : sorted.find((r) => !r.completed) || sorted[0];
    if (chosen) {
      const finalTargetDate =
        targetDateIso ||
        (relativeShift !== null && chosen.dueDate
          ? formatLocalIsoDate(addDays(new Date(`${chosen.dueDate}T00:00:00`), relativeShift))
          : undefined);
      return buildResultForReminder(intent, chosen, finalTargetDate);
    }
  }

  // 6. Puntuem TOTS els recordatoris locals i TOTS els esdeveniments no-classe de l'Agenda
  const preferPending = intent === 'complete';
  const candidates: ScoredCandidate[] = [];

  for (const rem of reminders) {
    const titleScore = scoreSentenceAgainstTitle(searchSentence, rem.text);
    const dateMatched = Boolean(sourceDateIso && rem.dueDate === sourceDateIso);
    const dateMismatch = Boolean(sourceDateIso && rem.dueDate && rem.dueDate !== sourceDateIso);

    if (titleScore === 0 && !dateMatched) continue;

    let score = titleScore;
    if (dateMatched) score += titleScore > 0 ? 28 : 0;
    if (dateMismatch && titleScore > 0) score -= 8;
    if (titleScore > 0) {
      // Lleugera prioritat als recordatoris locals i als pendents
      score += 6;
      if (preferPending && !rem.completed) score += 8;
      if (!preferPending && !rem.completed) score += 3;
      if (targetHint === 'reminder') score += 14;
    }

    candidates.push({
      kind: 'reminder',
      reminder: rem,
      score,
      titleScore,
      dateMatched,
      label: rem.text,
      dateLabel: rem.dueDate,
    });
  }

  const nowMs = now.getTime();
  for (const ev of nonClassEvents) {
    let titleScore = scoreSentenceAgainstTitle(searchSentence, ev.title);
    if (titleScore === 0 && ev.location) {
      titleScore = Math.round(scoreSentenceAgainstTitle(searchSentence, ev.location) * 0.7);
    }
    const evIso = formatLocalIsoDate(ev.start);
    const dateMatched = Boolean(sourceDateIso && evIso === sourceDateIso);
    const dateMismatch = Boolean(sourceDateIso && evIso !== sourceDateIso);

    if (titleScore === 0 && !dateMatched) continue;

    let score = titleScore;
    if (dateMatched) score += titleScore > 0 ? 28 : 0;
    if (dateMismatch && titleScore > 0) score -= 8;
    if (titleScore > 0) {
      const isWritable = context?.writableCalendarIds
        ? context.writableCalendarIds.has(ev.calendarId)
        : true;
      if (isWritable) score += 4;
      if (ev.end.getTime() >= nowMs - 1000 * 60 * 60 * 6) score += 2;
      if (targetHint === 'event') score += 14;
    }

    candidates.push({
      kind: 'event',
      event: ev,
      score,
      titleScore,
      dateMatched,
      label: ev.title,
      dateLabel: formatEventDateLabel(ev, context?.timeZone),
    });
  }

  // 7. Si hi ha coincidències reals per títol (>= 44), resolem el millor o desambigüem
  const titleHits = candidates
    .filter((c) => c.titleScore >= 44)
    .sort((a, b) => b.score - a.score);

  if (titleHits.length > 0) {
    const top = titleHits[0];
    // Comprovem si hi ha un empat genuí entre 2 ítems diferents (per no esborrar MAI el que no toca!)
    const closeDiff = titleHits.slice(1).filter(
      (c) =>
        top.score - c.score <= 5 &&
        !(c.label.toLowerCase() === top.label.toLowerCase() && c.kind !== top.kind)
    );

    if (closeDiff.length > 0 && !targetHint) {
      const options = [top, ...closeDiff].slice(0, 3);
      const formattedList = options
        .map((opt, idx) => `${idx + 1}. «${opt.label}»${opt.dateLabel ? ` (${opt.dateLabel})` : ''}`)
        .join(' · ');
      return {
        kind: 'disambiguate',
        reply: `He trobat més d’una coincidència: ${formattedList}. Digues «la primera», «la segona» o el nom exacte:`,
        intent,
        targetDate: targetDateIso || undefined,
        candidates: options.map((opt) => ({
          kind: opt.kind,
          id: opt.kind === 'reminder' ? opt.reminder!.id : opt.event!.id,
          label: opt.label,
          dateLabel: opt.dateLabel,
        })),
      };
    }

    const computedTargetDate =
      targetDateIso ||
      (relativeShift !== null
        ? formatLocalIsoDate(
            addDays(
              top.kind === 'reminder' && top.reminder?.dueDate
                ? new Date(`${top.reminder.dueDate}T00:00:00`)
                : top.kind === 'event' && top.event
                  ? startOfDay(top.event.start)
                  : startOfDay(now),
              relativeShift
            )
          )
        : undefined);

    if (intent === 'reschedule' && !computedTargetDate) {
      return {
        kind: 'unmatched',
        reply: `He trobat «${top.label}», però no m’ha quedat clar a quin dia el vols moure. Prova amb «mou ${top.label} a divendres».`,
      };
    }

    if (top.kind === 'reminder' && top.reminder) {
      return buildResultForReminder(
        intent,
        top.reminder,
        computedTargetDate,
        renamePair?.newText
      );
    }
    if (top.kind === 'event' && top.event) {
      return buildResultForEvent(intent, top.event, context, computedTargetDate);
    }
  }

  // 8. Resolució intel·ligent PER DATA (ex.: "ja no cal tenir la sessió de divendres")
  if (sourceDateIso && (GENERIC_ITEM_NOUNS_RE.test(norm) || intent === 'delete' || intent === 'complete')) {
    const dateHits = candidates.filter((c) => c.dateMatched);
    // Prioritzem els que no estan completats si l'usuari vol marcar com a fet
    const relevantDateHits =
      intent === 'complete'
        ? dateHits.filter((c) => c.kind !== 'reminder' || !c.reminder?.completed)
        : dateHits;

    if (relevantDateHits.length === 1) {
      const only = relevantDateHits[0];
      const computedTargetDate =
        targetDateIso ||
        (relativeShift !== null
          ? formatLocalIsoDate(addDays(new Date(`${sourceDateIso}T00:00:00`), relativeShift))
          : undefined);
      if (intent === 'reschedule' && !computedTargetDate) {
        return {
          kind: 'unmatched',
          reply: `He trobat «${only.label}» el ${sourceDateIso}. A quin dia el vols moure?`,
        };
      }
      if (only.kind === 'reminder' && only.reminder) {
        return buildResultForReminder(intent, only.reminder, computedTargetDate, renamePair?.newText);
      }
      if (only.kind === 'event' && only.event) {
        return buildResultForEvent(intent, only.event, context, computedTargetDate);
      }
    }

    if (relevantDateHits.length > 1) {
      const options = relevantDateHits.slice(0, 4);
      const formattedList = options
        .map((opt, idx) => `${idx + 1}. «${opt.label}»${opt.dateLabel ? ` (${opt.dateLabel})` : ''}`)
        .join(' · ');
      return {
        kind: 'disambiguate',
        reply: `El dia ${sourceDateIso} tens diverses activitats: ${formattedList}. Quin vols modificar? (ex.: «la primera», «la segona» o el nom)`,
        intent,
        targetDate: targetDateIso || undefined,
        candidates: options.map((opt) => ({
          kind: opt.kind,
          id: opt.kind === 'reminder' ? opt.reminder!.id : opt.event!.id,
          label: opt.label,
          dateLabel: opt.dateLabel,
        })),
      };
    }
  }

  // 9. Mai no deixem crear un recordatori nou quan la frase era clarament una ordre de delete/complete/reschedule/rename
  const verbLabel =
    intent === 'delete'
      ? 'eliminar'
      : intent === 'complete'
        ? 'marcar com a fet'
        : intent === 'reschedule'
          ? 'moure de data'
          : 'editar';
  return {
    kind: 'unmatched',
    reply:
      reminders.length === 0 && nonClassEvents.length === 0
        ? `No tens cap recordatori ni esdeveniment per ${verbLabel} ara mateix.`
        : `He entès que vols ${verbLabel} una activitat, però no he trobat quina exactament. Escriu una paraula del títol o el dia (ex.: «la de divendres») o obre «Edita recordatoris».`,
  };
}
