import { CalendarItem } from '../types/calendar';

const UNIVERSITY_KEYWORDS = [
  'universit',
  'uni ',
  'uni-',
  'uni_',
  'campus',
  'facultat',
  'escola',
  'grau',
  'màster',
  'master',
  'assignatura',
  'classe',
  'classes',
  'horari',
  'acadèmic',
  'academic',
  'examen',
  'exàmens',
  'aules',
  'upc',
  'uab',
  'upf',
  'udg',
  'udl',
  'urv',
  'uoc',
  'uvic',
  'uic',
  'url',
  'esade',
  'blanquerna',
  'fib',
  'fme',
  'etsetb',
  'atenea',
  'moodle',
  'canvas',
  'blackboard',
  'classroom',
  'edu',
  'ub.edu',
  'upc.edu',
  'upf.edu',
  'uab.cat',
  'udg.edu',
  'udl.cat',
  'urv.cat',
  'uoc.edu',
  'semestre',
  'quadrimestre',
  'curs',
];

/**
 * Detecta heurísticament si un calendari de Google correspon a la universitat.
 * Els calendaris importats via URL (.ics / Moodle / Atenea / Campus Virtual) sovint
 * inclouen paraules clau al nom, descripció o identificador.
 */
export function isUniversityCalendar(
  summary: string,
  description?: string,
  id?: string
): boolean {
  const haystack = `${summary} ${description ?? ''} ${id ?? ''}`.toLowerCase();

  // Comprova domini educatiu o URL de subscripció universitària
  if (
    haystack.includes('.edu') ||
    haystack.includes('.ac.') ||
    haystack.includes('import.calendar.google.com') && (
      haystack.includes('moodle') ||
      haystack.includes('atenea') ||
      haystack.includes('canvas') ||
      haystack.includes('horari') ||
      haystack.includes('classe') ||
      haystack.includes('grau')
    )
  ) {
    return true;
  }

  return UNIVERSITY_KEYWORDS.some((keyword) => {
    if (keyword.length <= 3) {
      // Evita falsos positius amb sigles curtes (p. ex. "url" o "fib")
      const regex = new RegExp(`(^|[^a-zà-ü0-9])${keyword.trim()}([^a-zà-ü0-9]|$)`, 'i');
      return regex.test(haystack);
    }
    return haystack.includes(keyword);
  });
}

/**
 * Determina els calendaris seleccionats per defecte:
 * prioritza els calendaris universitaris detectats; si no n'hi ha cap, selecciona el principal.
 */
export function getDefaultSelectedCalendarIds(calendars: CalendarItem[]): string[] {
  const uniIds = calendars.filter((c) => c.isUniversity).map((c) => c.id);
  if (uniIds.length > 0) {
    return uniIds;
  }
  const primary = calendars.find((c) => c.primary);
  if (primary) {
    return [primary.id];
  }
  return calendars.length > 0 ? [calendars[0].id] : [];
}

/**
 * Ordena els calendaris mostrant primer els universitaris, després el principal i la resta alfabèticament.
 */
export function sortCalendars(calendars: CalendarItem[]): CalendarItem[] {
  return [...calendars].sort((a, b) => {
    if (a.isUniversity !== b.isUniversity) return a.isUniversity ? -1 : 1;
    if (a.primary !== b.primary) return a.primary ? -1 : 1;
    return a.summary.localeCompare(b.summary, 'ca');
  });
}
