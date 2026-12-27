import { PlannerParseResponse } from '../types/calendar';
import { addDays, formatLocalIsoDate } from './dateUtils';
import { cleanConversationalTitle } from './catalanNlu';

const WEEKDAYS_CA: Record<string, number> = {
  diumenge: 0,
  dg: 0,
  domingo: 0,
  dilluns: 1,
  dl: 1,
  lunes: 1,
  dimarts: 2,
  dt: 2,
  martes: 2,
  dimecres: 3,
  dc: 3,
  miercoles: 3,
  miércoles: 3,
  dijous: 4,
  dj: 4,
  jueves: 4,
  divendres: 5,
  dv: 5,
  viernes: 5,
  dissabte: 6,
  ds: 6,
  sabado: 6,
  sábado: 6,
};

const MONTHS_CA: Record<string, number> = {
  gener: 0,
  gen: 0,
  enero: 0,
  febrer: 1,
  feb: 1,
  febrero: 1,
  març: 2,
  marc: 2,
  mar: 2,
  marzo: 2,
  abril: 3,
  abr: 3,
  maig: 4,
  mayo: 4,
  juny: 5,
  jun: 5,
  junio: 5,
  juliol: 6,
  jul: 6,
  julio: 6,
  agost: 7,
  ago: 7,
  agosto: 7,
  setembre: 8,
  set: 8,
  septiembre: 8,
  octubre: 9,
  oct: 9,
  novembre: 10,
  nov: 10,
  noviembre: 10,
  desembre: 11,
  des: 11,
  diciembre: 11,
};

const NUMBER_WORDS: Record<string, number> = {
  un: 1,
  una: 1,
  dos: 2,
  dues: 2,
  tres: 3,
  quatre: 4,
  cuatro: 4,
  cinc: 5,
  cinco: 5,
  sis: 6,
  seis: 6,
  set: 7,
  siete: 7,
  vuit: 8,
  ocho: 8,
  nou: 9,
  nueve: 9,
  deu: 10,
  diez: 10,
  onze: 11,
  once: 11,
  dotze: 12,
  doce: 12,
};

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function normalizeHour(hour: number, context: string): number {
  const lower = context.toLowerCase();
  if (hour >= 13 && hour <= 23) return hour;
  if (lower.includes('tarda') || lower.includes('tarde') || lower.includes('vespre') || lower.includes('nit') || lower.includes('noche') || lower.includes('pm')) {
    if (hour >= 1 && hour <= 11) return hour + 12;
  }
  if (lower.includes('matí') || lower.includes('mati') || lower.includes('mañana') || lower.includes('am')) {
    if (hour === 12) return 0;
    return hour;
  }
  return hour;
}

function wordToNum(token: string): number | null {
  const clean = token.toLowerCase().trim();
  if (/^\d+$/.test(clean)) return parseInt(clean, 10);
  return NUMBER_WORDS[clean] ?? null;
}

function extractDate(text: string, ref: Date): { date: Date | null; matchedText: string } {
  const lower = text.toLowerCase();

  // 1. "d'aquí 2 dies" / "en 3 dies" / "d'aqui una setmana"
  const relDays = lower.match(/(?:d['’]aqu[ií]|en)\s+(\d+|un|una|dos|dues|tres|quatre|cinc|sis|set|vuit|nou|deu)\s+di(?:a|es|as)/i);
  if (relDays) {
    const n = wordToNum(relDays[1]);
    if (n !== null) return { date: addDays(ref, n), matchedText: relDays[0] };
  }

  const relWeeks = lower.match(/(?:d['’]aqu[ií]|en)\s+(\d+|un|una|dos|dues)\s+setman(?:a|es)/i);
  if (relWeeks) {
    const n = wordToNum(relWeeks[1]);
    if (n !== null) return { date: addDays(ref, n * 7), matchedText: relWeeks[0] };
  }

  // 2. "demà passat" / "demà" / "avui" (sense \b perquè "à" no és ASCII per a \w)
  const demaPassat = lower.match(/(?:^|[\s,.:;])(dem[àa]\s+passat|pasado\s+mañana)(?=$|[\s,.:;!?])/i);
  if (demaPassat) return { date: addDays(ref, 2), matchedText: demaPassat[1] };

  const dema = lower.match(/(?:^|[\s,.:;])(dem[àa]|mañana)(?=$|[\s,.:;!?])/i);
  if (dema && !lower.includes('de la mañana') && !lower.includes('por la mañana')) {
    return { date: addDays(ref, 1), matchedText: dema[1] };
  }

  const avui = lower.match(/(?:^|[\s,.:;])(avui|hoy)(?=$|[\s,.:;!?])/i);
  if (avui) return { date: new Date(ref), matchedText: avui[1] };

  // 3. Numeric date DD/MM or DD/MM/YYYY or DD-MM
  const numeric = lower.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
  if (numeric) {
    const d = parseInt(numeric[1], 10);
    const m = parseInt(numeric[2], 10) - 1;
    let y = numeric[3] ? parseInt(numeric[3], 10) : ref.getFullYear();
    if (y < 100) y += 2000;
    if (m >= 0 && m <= 11 && d >= 1 && d <= 31) {
      const candidate = new Date(y, m, d, 0, 0, 0, 0);
      if (!numeric[3] && candidate.getTime() < addDays(ref, -1).getTime()) {
        candidate.setFullYear(y + 1);
      }
      return { date: candidate, matchedText: numeric[0] };
    }
  }

  // 4. "19 de gener" / "el 5 d'octubre"
  const monthNames = Object.keys(MONTHS_CA).join('|');
  const namedDate = lower.match(new RegExp(`\\b(?:el\\s+)?(\\d{1,2})\\s+(?:de\\s+|d['’])(${monthNames})(?:\\s+(?:del?|de)\\s+(\\d{4}))?\\b`, 'i'));
  if (namedDate) {
    const d = parseInt(namedDate[1], 10);
    const m = MONTHS_CA[namedDate[2].toLowerCase()];
    const y = namedDate[3] ? parseInt(namedDate[3], 10) : ref.getFullYear();
    if (m !== undefined && d >= 1 && d <= 31) {
      const candidate = new Date(y, m, d, 0, 0, 0, 0);
      if (!namedDate[3] && candidate.getTime() < addDays(ref, -1).getTime()) {
        candidate.setFullYear(y + 1);
      }
      return { date: candidate, matchedText: namedDate[0] };
    }
  }

  // 5. Weekdays ("divendres", "dilluns que ve", "aquest dijous")
  const weekdayNames = Object.keys(WEEKDAYS_CA)
    .filter((k) => k.length > 2)
    .join('|');
  const wdMatch = lower.match(new RegExp(`\\b(?:(?:el|aquest|pr[òo]xim)\\s+)?(${weekdayNames})(?:\\s+(?:que\\s+ve|pr[òo]xim))?\\b`, 'i'));
  if (wdMatch) {
    const targetDay = WEEKDAYS_CA[wdMatch[1].toLowerCase()];
    if (targetDay !== undefined) {
      const currentDay = ref.getDay();
      let diff = (targetDay - currentDay + 7) % 7;
      if (diff === 0 || wdMatch[0].includes('que ve') || wdMatch[0].includes('pròxim') || wdMatch[0].includes('proxim')) {
        diff = diff === 0 ? 7 : diff;
      }
      return { date: addDays(ref, diff), matchedText: wdMatch[0] };
    }
  }

  return { date: null, matchedText: '' };
}

function parseCatalanQuarters(text: string): { start: string; end: string; matched: string } | null {
  const lower = text.toLowerCase();
  const match = lower.match(/\b(?:a\s+)?(un|1|dos|2|tres|3)\s+quarts?\s+(?:de|d['’])\s*(\d{1,2}|una|dues|tres|quatre|cinc|sis|set|vuit|nou|deu|onze|dotze)(?:\s+de\s+la\s+(tarda|nit|matí|mati)|(?:\s+del\s+(matí|mati|vespre)))?/i);
  if (!match) return null;

  const qRaw = match[1].toLowerCase();
  const qNum = qRaw === 'un' || qRaw === '1' ? 1 : qRaw === 'dos' || qRaw === '2' ? 2 : 3;
  const targetH = wordToNum(match[2]);
  if (targetH === null || targetH < 1 || targetH > 12) return null;

  const period = (match[3] || match[4] || '').toLowerCase();
  const baseHour = normalizeHour(targetH - 1 === 0 ? 12 : targetH - 1, period);
  const mins = qNum * 15;
  const startH = baseHour;
  const endH = (startH + 1) % 24;
  return {
    start: `${pad(startH)}:${pad(mins)}`,
    end: `${pad(endH)}:${pad(mins)}`,
    matched: match[0],
  };
}

function extractTimeRange(text: string): {
  startTime: string;
  endTime: string;
  matchedTexts: string[];
} {
  const lower = text.toLowerCase();
  const periodHintMatch = lower.match(/\b(de\s+la\s+tarda|del\s+mat[ií]|de\s+la\s+nit|del\s+vespre|al\s+mat[ií]|a\s+la\s+tarda|de\s+la\s+mañana|por\s+la\s+tarde|am|pm)\b/i);
  const globalPeriod = periodHintMatch ? periodHintMatch[0] : '';

  // 1. Range "de 15:00 a 16:30" / "de 3 a 4 de la tarda" / "10:30 - 12:00" / "a les 3 fins a les 4"
  const rangeRegex =
    /(?:(?:de|des\s+de)\s+(?:les\s+|la\s+)?|a\s+les\s+|a\s+la\s+)?(\d{1,2})(?:[:h.](\d{2}))?\s*(?:h|hs)?\s*(?:de\s+la\s+tarda|del\s+mat[ií]|de\s+la\s+nit|del\s+vespre|am|pm)?\s*(?:a|fins\s+a|fins\s+les|fins\s+la|hasta|[-–—])\s*(?:les\s+|la\s+)?(\d{1,2})(?:[:h.](\d{2}))?\s*(?:h|hs)?(?:\s*(?:de\s+la\s+tarda|del\s+mat[ií]|de\s+la\s+nit|del\s+vespre|am|pm))?/i;

  const rangeMatch = lower.match(rangeRegex);
  if (rangeMatch) {
    const rawH1 = parseInt(rangeMatch[1], 10);
    const m1 = rangeMatch[2] ? parseInt(rangeMatch[2], 10) : 0;
    const rawH2 = parseInt(rangeMatch[3], 10);
    const m2 = rangeMatch[4] ? parseInt(rangeMatch[4], 10) : 0;

    if (rawH1 >= 0 && rawH1 <= 23 && rawH2 >= 0 && rawH2 <= 23 && m1 < 60 && m2 < 60) {
      const full = rangeMatch[0];
      const h1 = normalizeHour(rawH1, `${full} ${globalPeriod}`);
      let h2 = normalizeHour(rawH2, `${full} ${globalPeriod}`);
      if (h2 < h1 && h2 + 12 >= h1 && h2 <= 11) h2 += 12;

      return {
        startTime: `${pad(h1)}:${pad(m1)}`,
        endTime: `${pad(h2)}:${pad(m2)}`,
        matchedTexts: [full, globalPeriod].filter(Boolean),
      };
    }
  }

  // 2. Catalan quarters ("a dos quarts de 4")
  const qMatch = parseCatalanQuarters(lower);
  if (qMatch) {
    return {
      startTime: qMatch.start,
      endTime: qMatch.end,
      matchedTexts: [qMatch.matched],
    };
  }

  // 3. Single time ("a les 10", "a les 15:30", "a les 3 de la tarda", "10:30h")
  const singleRegex =
    /(?:a\s+les\s+|a\s+la\s+|cap\s+a\s+les\s+|a\s+las?\s+)?(\d{1,2})(?:[:.](\d{2})|h(\d{0,2}))(?:\s*(?:de\s+la\s+tarda|del\s+mat[ií]|de\s+la\s+nit|del\s+vespre|am|pm))?|\b(?:a\s+les|a\s+la|a\s+las?)\s+(\d{1,2})(?:\s*(?:de\s+la\s+tarda|del\s+mat[ií]|de\s+la\s+nit|del\s+vespre|am|pm))?/i;

  const singleMatch = lower.match(singleRegex);
  if (singleMatch) {
    const rawH = parseInt(singleMatch[1] || singleMatch[4], 10);
    const m = singleMatch[2]
      ? parseInt(singleMatch[2], 10)
      : singleMatch[3]
      ? parseInt(singleMatch[3], 10)
      : 0;
    if (!Number.isNaN(rawH) && rawH >= 0 && rawH <= 23 && m < 60) {
      const h1 = normalizeHour(rawH, `${singleMatch[0]} ${globalPeriod}`);
      const h2 = Math.min(23, h1 + 1);
      return {
        startTime: `${pad(h1)}:${pad(m)}`,
        endTime: `${pad(h2)}:${pad(m)}`,
        matchedTexts: [singleMatch[0], globalPeriod].filter(Boolean),
      };
    }
  }

  // 4. "migdia"
  if (lower.includes('migdia') || lower.includes('mediodia') || lower.includes('mediodía')) {
    return { startTime: '12:00', endTime: '13:00', matchedTexts: ['migdia'] };
  }

  return { startTime: '', endTime: '', matchedTexts: [] };
}

function extractLocation(text: string): { location: string; matched: string } {
  const match = text.match(/\b(?:a\s+l['’]?aula|aula|edifici|sala|despatx|campus|lloc|en\s+l['’]aula)\s+([A-Za-zÀ-ü0-9.\-_/ ]{1,28})/i);
  if (match) {
    const cleaned = match[1].replace(/\s+(de|a|fins|el|per|amb)$/i, '').trim();
    return { location: cleaned.length > 0 ? match[0].trim() : '', matched: match[0] };
  }
  return { location: '', matched: '' };
}

function looksLikeCalendarEvent(line: string, hasTime: boolean, hasLocation: boolean): boolean {
  if (hasTime || hasLocation) return true;
  const lower = line.toLowerCase();
  const explicitEventKeywords = [
    'examen', 'parcial', 'prova', 'classe', 'seminari', 'tutoria',
    'reunió', 'reunio', 'cita', 'metge', 'doctor', 'dentista', 'fisio',
    'dinar', 'sopar', 'esmorzar', 'concert', 'cinema', 'festa',
    'aniversari', 'vol', 'tren', 'entrevista',
  ];
  return explicitEventKeywords.some((kw) => lower.includes(kw));
}

function looksLikeTask(line: string, hasTime: boolean, hasLocation: boolean): boolean {
  if (hasTime) return false;
  const lower = line.toLowerCase();

  // Si és explícitament una cita/esdeveniment de calendari, el mantenim com a esdeveniment
  const explicitTaskKeywords = [
    'deure', 'deures', 'tasca', 'tasques', 'entrega', 'entregar',
    'lliurar', 'lliurament', 'recordatori', 'recorda', 'apunta', 'anota',
    'estudiar', 'repassar', 'preparar', 'pac ', 'pràctica', 'practica',
    'llegir', 'comprar', 'pagar', 'trucar', 'enviar', 'netejar',
    'idea:', 'pendents', 'campus virtual', 'moodle',
    'vull ', 'voldria ', 'haig de ', 'he de ', 'he d\'', 'he d’', 'necessito ',
    'quiero ', 'tengo que ', 'necesito ', 'no m\'oblid', 'no se me olvid',
  ];
  if (explicitTaskKeywords.some((kw) => lower.includes(kw))) {
    return true;
  }

  return !looksLikeCalendarEvent(line, hasTime, hasLocation);
}

function guessTaskCategory(line: string): 'deure' | 'recordatori' | 'idea' | 'estudi' {
  const lower = line.toLowerCase();
  if (lower.includes('estudi') || lower.includes('repass') || lower.includes('llegir') || lower.includes('apunts')) {
    return 'estudi';
  }
  if (lower.includes('idea')) return 'idea';
  if (
    lower.includes('deure') ||
    lower.includes('tasca') ||
    lower.includes('entrega') ||
    lower.includes('lliura') ||
    lower.includes('pac') ||
    lower.includes('pràctica') ||
    lower.includes('practica') ||
    lower.includes('treball')
  ) {
    return 'deure';
  }
  return 'recordatori';
}

/**
 * Intèrpret local gratuït en català (sense servidor ni API de pagament).
 * Transforma dictats o text lliure en esdeveniments curts de Google Calendar
 * i recordatoris nets.
 */
export function parseCatalanPlannerInput(
  rawText: string,
  referenceDate: Date = new Date()
): PlannerParseResponse {
  const lines = rawText
    .split(/\n+/)
    .map((l) => l.replace(/^[\s\-•*·\d.)]+/, '').trim())
    .filter(Boolean);

  const events: PlannerParseResponse['events'] = [];
  const tasks: PlannerParseResponse['tasks'] = [];

  for (const line of lines) {
    const dateInfo = extractDate(line, referenceDate);
    const timeInfo = extractTimeRange(line);
    const locInfo = extractLocation(line);

    const hasTime = Boolean(timeInfo.startTime);
    const hasLocation = Boolean(locInfo.location);
    const targetDate = dateInfo.date ?? referenceDate;
    const isTask =
      looksLikeTask(line, hasTime, hasLocation) ||
      (lines.length >= 2 && !hasTime && !dateInfo.date);

    const partsToStrip = [
      dateInfo.matchedText,
      ...timeInfo.matchedTexts,
      locInfo.matched,
    ];
    const cleanTitle = cleanConversationalTitle(line, partsToStrip);

    if (isTask) {
      tasks.push({
        text: cleanTitle,
        category: guessTaskCategory(line),
        dueDate: dateInfo.date ? formatLocalIsoDate(dateInfo.date) : '',
      });
    } else {
      events.push({
        title: cleanTitle,
        date: formatLocalIsoDate(targetDate),
        startTime: timeInfo.startTime,
        endTime: timeInfo.endTime,
        isAllDay: !hasTime,
        location: locInfo.location,
        notes: line,
      });
    }
  }

  let reply = 'No he detectat cap esdeveniment ni recordatori clar. Prova de posar el dia o l’hora.';
  if (events.length > 0 && tasks.length > 0) {
    reply = `He preparat ${events.length} esdeveniment(s) i ${tasks.length} recordatori(s). Revisa’ls i confirma abans de desar.`;
  } else if (events.length > 0) {
    reply =
      events.length === 1
        ? `He preparat «${events[0].title}» per al ${events[0].date}${events[0].startTime ? ` (${events[0].startTime}–${events[0].endTime})` : ''}. Confirma per afegir-lo a Google Calendar.`
        : `He preparat ${events.length} esdeveniments. Revisa’ls i confirma per afegir-los a Google Calendar.`;
  } else if (tasks.length > 0) {
    reply =
      tasks.length === 1
        ? `He preparat el recordatori «${tasks[0].text}»${tasks[0].dueDate ? ` per al ${tasks[0].dueDate}` : ''}.`
        : `He preparat ${tasks.length} recordatoris. Confirma per afegir-los a la llista.`;
  }

  return {
    transcript: '',
    reply,
    events,
    tasks,
  };
}

