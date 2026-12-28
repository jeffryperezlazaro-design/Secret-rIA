/**
 * Eina local gratuïta (sense servidor ni API externa) per entendre millor
 * el català/castellà col·loquial: sinònims, arrels, tolerància a faltes
 * i extracció de títols curts i naturals.
 */

export function stripAccents(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`´]/g, "'");
}

// Grups bidireccionals de sinònims habituals del dia a dia universitari i personal
const SYNONYM_GROUPS: string[][] = [
  ['piscina', 'nedar', 'nadar', 'natacio', 'banyar', 'bany', 'alberca'],
  ['gimnas', 'gym', 'gimnasio', 'entrenar', 'entrenament', 'entreno', 'esport', 'deporte', 'fitness', 'peses', 'correr', 'running', 'cardio'],
  ['ioga', 'yoga', 'pilates', 'estiraments', 'estirar'],
  ['metge', 'medico', 'doctor', 'doctora', 'consulta', 'clinic', 'clinica', 'hospital', 'cap', 'analitica', 'prova medica'],
  ['dentista', 'odontoleg', 'odontologia', 'queixal', 'dents', 'muela'],
  ['fisio', 'fisioterapeuta', 'fisioterapia', 'massatge', 'masaje'],
  ['oculista', 'oftalmoleg', 'vista', 'ulleres', 'gafas', 'lents'],
  ['comprar', 'compra', 'super', 'supermercat', 'supermercado', 'mercat', 'mercado', 'botiga', 'tienda', 'mercadona', 'bonpreu', 'caprabo', 'condis', 'lidl', 'aldi', 'carrefour', 'esclat', 'cistella', 'llista de la compra'],
  ['farmacia', 'medicina', 'medicament', 'medicaments', 'pastilla', 'pastilles', 'ibuprofe', 'paracetamol'],
  ['examen', 'examens', 'examenes', 'parcial', 'parcials', 'prova', 'prueba', 'control', 'test', 'quiz', 'final', 'recuperacio', 'repesca', 'avaluacio', 'evaluacion'],
  ['estudiar', 'estudi', 'estudio', 'repassar', 'repasar', 'repas', 'repaso', 'apunts', 'apuntes', 'llegir', 'leer', 'lectura', 'memoritzar', 'preparar', 'tema', 'temari'],
  ['deure', 'deures', 'deber', 'deberes', 'tasca', 'tasques', 'tarea', 'tareas', 'entrega', 'entregar', 'lliurament', 'lliurar', 'treball', 'trabajo', 'practica', 'practiques', 'pac', 'pec', 'exercici', 'exercicis', 'actividad', 'activitat', 'projecte', 'proyecto', 'informe', 'memoria'],
  ['dinar', 'menjar', 'comida', 'comer', 'restaurant', 'restaurante', 'menu', 'cantina'],
  ['sopar', 'cena', 'cenar', 'pizzeria', 'sushi', 'tapas', 'tapes'],
  ['esmorzar', 'desayunar', 'desayuno', 'cafe', 'cafeteria', 'berenar', 'merienda'],
  ['quedar', 'quedada', 'trobada', 'reunio', 'reunion', 'cita', 'sessio', 'sesion', 'amic', 'amics', 'amiga', 'amigues', 'amigos', 'colegues', 'compis', 'grup', 'grupo'],
  ['classe', 'clase', 'seminari', 'seminario', 'teoria', 'magistral', 'taller', 'lab', 'laboratori', 'tutoria', 'conferencia', 'xerrada'],
  ['uni', 'universitat', 'universidad', 'facultat', 'facultad', 'upf', 'campus', 'aula global', 'moodle'],
  ['biblioteca', 'biblio', 'sala d estudi'],
  ['aniversari', 'aniversario', 'cumple', 'cumpleanos', 'comple', 'festa', 'fiesta', 'celebracio', 'regal', 'regalo'],
  ['feina', 'treballar', 'curro', 'currar', 'oficina', 'torn', 'turno', 'empresa', 'entrevista'],
  ['cotxe', 'coche', 'moto', 'taller', 'mecanic', 'mecanico', 'itv', 'gasolina', 'benzina', 'revisio'],
  ['tren', 'renfe', 'rodalies', 'metro', 'bus', 'autobus', 'fgc', 'estacio', 'viatge', 'viaje', 'vol', 'vuelo', 'aeroport', 'aeropuerto'],
  ['lloguer', 'alquiler', 'factura', 'factures', 'llum', 'luz', 'aigua', 'agua', 'gas', 'pagar', 'pago', 'banc', 'banco', 'transferencia', 'bizum'],
  ['netejar', 'netedja', 'limpiar', 'limpieza', 'aspiradora', 'rentadora', 'roba', 'ropa', 'llavar', 'lavar', 'cuinar', 'cocinar', 'escombraries', 'basura', 'ordenar'],
  ['perruqueria', 'peluqueria', 'tallar cabell', 'barber', 'barberia', 'cabell', 'pelo'],
  ['trucar', 'llamar', 'telefon', 'telefono', 'whatsapp', 'missatge', 'mensaje', 'correu', 'mail', 'email', 'escriure', 'enviar'],
  ['dormir', 'descansar', 'migdiada', 'siesta'],
  ['cinema', 'cine', 'pelicula', 'peli', 'teatre', 'teatro', 'concert', 'concierto', 'museu', 'exposicio'],
  ['passejar', 'passeig', 'caminar', 'pasear', 'paseo', 'parc', 'parque', 'platja', 'playa', 'muntanya', 'excursio'],
  ['gos', 'perro', 'gat', 'gato', 'veterinari', 'veterinario', 'mascota'],
];

const TOKEN_TO_GROUP_IDS = new Map<string, Set<number>>();
SYNONYM_GROUPS.forEach((group, groupId) => {
  for (const term of group) {
    const normTerm = stripAccents(term);
    if (!TOKEN_TO_GROUP_IDS.has(normTerm)) {
      TOKEN_TO_GROUP_IDS.set(normTerm, new Set());
    }
    TOKEN_TO_GROUP_IDS.get(normTerm)!.add(groupId);
    const stem = stemToken(normTerm);
    if (stem.length >= 3) {
      if (!TOKEN_TO_GROUP_IDS.has(stem)) {
        TOKEN_TO_GROUP_IDS.set(stem, new Set());
      }
      TOKEN_TO_GROUP_IDS.get(stem)!.add(groupId);
    }
  }
});

const STOP_WORDS = new Set([
  'el', 'la', 'els', 'les', 'lo', 'los', 'las',
  'un', 'una', 'uns', 'unes',
  'de', 'del', 'dels', 'des', 'da',
  'a', 'al', 'als', 'en', 'per', 'para', 'por',
  'amb', 'con', 'sense', 'sin', 'sobre', 'entre', 'cap', 'fins', 'hasta',
  'i', 'y', 'o', 'u', 'que', 'es', 'son', 'si', 'no', 'me', 'em', 'et', 'li', 'ho', 'hi',
  'meu', 'meva', 'meus', 'meves', 'teu', 'teva', 'seva', 'nostre', 'aquest', 'aquesta', 'aixo', 'allo', 'ese', 'esa', 'eso', 'este', 'esta',
  'recordatori', 'recordatoris', 'recordatorio', 'recordatorios',
  'nota', 'notes', 'cosa', 'coses', 'item', 'titol', 'titulo', 'nom', 'nombre', 'data', 'fecha',
  'vull', 'voldria', 'quiero', 'quisiera', 'necesito', 'necessito',
  'he', 'haig', 'tinc', 'tengo', 'cal', 's', 'anar', 'ir', 'fer', 'hacer', 'posar', 'poner', 'apuntar', 'anotar', 'afegir', 'crea', 'crear', 'afegeix',
  'dia', 'dema', 'avui', 'hoy', 'manana', 'ayer', 'ahir', 'passat', 'pasado', 'setmana', 'semana', 'mes',
]);

export function stemToken(raw: string): string {
  const clean = stripAccents(raw).replace(/[^a-z0-9]/g, '');
  if (clean.length <= 3) return clean;
  let tok = clean
    .replace(/(acions|acio|acion|icions|icio|icion|ments|ment|mente)$/i, '')
    .replace(/(ant|ent|int|ando|iendo|ador|adora)$/i, '')
    .replace(/(ar|er|ir)$/i, '')
    .replace(/ons$/i, 'o')
    .replace(/(ades|at|ada|ats|udes|uda|uts|it|ida|its)$/i, '')
    .replace(/(es|os|as|is|s)$/i, '')
    .replace(/[ea]$/i, '');
  return tok.length >= 3 ? tok : clean;
}

export function tokenizeMeaningful(raw: string): string[] {
  const norm = stripAccents(raw)
    .replace(/\b[dlmsnt]'/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (!norm) return [];
  return norm.split(/\s+/).filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok));
}

export function getSynonymGroups(token: string): Set<number> {
  const norm = stripAccents(token).replace(/[^a-z0-9]/g, '');
  const stem = stemToken(norm);
  const out = new Set<number>();
  TOKEN_TO_GROUP_IDS.get(norm)?.forEach((g) => out.add(g));
  TOKEN_TO_GROUP_IDS.get(stem)?.forEach((g) => out.add(g));
  return out;
}

export function areTokensSynonyms(a: string, b: string): boolean {
  const groupsA = getSynonymGroups(a);
  if (groupsA.size === 0) return false;
  const groupsB = getSynonymGroups(b);
  for (const g of groupsA) {
    if (groupsB.has(g)) return true;
  }
  return false;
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

/**
 * Puntua quant coincideix una consulta (ex. "nedar", "pisina", "el de gym")
 * amb el text d'un recordatori existent (ex. "Piscina", "Gimnàs").
 * Retorna 0..100.
 */
export function scoreReminderMatch(query: string, candidateText: string): number {
  const qNorm = stripAccents(query).replace(/["'«»“”.,:;!?]+/g, ' ').replace(/\s+/g, ' ').trim();
  const cNorm = stripAccents(candidateText).replace(/["'«»“”.,:;!?]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!qNorm || !cNorm) return 0;

  if (qNorm === cNorm) return 100;

  const qTokens = tokenizeMeaningful(query);
  const cTokens = tokenizeMeaningful(candidateText);

  if (qTokens.length > 0 && cTokens.length > 0) {
    const qJoined = qTokens.join(' ');
    const cJoined = cTokens.join(' ');
    if (qJoined === cJoined) return 96;
    if (cJoined.includes(qJoined)) return 88;
    if (qJoined.includes(cJoined) && cJoined.length >= 3) return 78;

    let totalWeight = 0;
    for (const qt of qTokens) {
      const qStem = stemToken(qt);
      let bestTok = 0;

      for (const ct of cTokens) {
        const cStem = stemToken(ct);
        if (qt === ct) {
          bestTok = Math.max(bestTok, 1.0);
        } else if (qStem.length >= 3 && qStem === cStem) {
          bestTok = Math.max(bestTok, 0.94);
        } else if (areTokensSynonyms(qt, ct)) {
          bestTok = Math.max(bestTok, 0.88);
        } else if (
          qt.length >= 4 &&
          ct.length >= 4 &&
          (qt.startsWith(cStem) || ct.startsWith(qStem))
        ) {
          bestTok = Math.max(bestTok, 0.78);
        } else if (qt.length >= 4 && ct.length >= 4) {
          const dist = levenshtein(qt, ct);
          const maxLen = Math.max(qt.length, ct.length);
          const ratio = 1 - dist / maxLen;
          if (dist <= 1 || (maxLen >= 6 && dist <= 2) || ratio >= 0.72) {
            bestTok = Math.max(bestTok, 0.72 * ratio);
          }
        }
      }

      totalWeight += bestTok;
    }

    const coverage = totalWeight / qTokens.length;
    if (coverage > 0) {
      // Bonus si totes les paraules del recordatori també queden cobertes
      const reverseHit = qTokens.some(
        (qt) =>
          cTokens.some(
            (ct) =>
              qt === ct ||
              stemToken(qt) === stemToken(ct) ||
              areTokensSynonyms(qt, ct)
          )
      );
      return Math.round(coverage * 76 + (reverseHit ? 10 : 0));
    }
  }

  // Fallback per a paraules curtes no cobertes pels tokens filtrats
  if (qNorm.length >= 3 && (cNorm.includes(qNorm) || qNorm.includes(cNorm))) {
    return 55;
  }

  return 0;
}

/**
 * Neteja frases col·loquials en català o castellà per deixar només el títol curt i clar.
 * Ex:
 *   "vull anar a la piscina demà" -> "Piscina"
 *   "em pots recordar que he de comprar llet" -> "Comprar llet"
 *   "apunta'm que tinc metge el divendres a les 10" -> "Metge"
 */
export function cleanConversationalTitle(raw: string, matchedParts: string[]): string {
  let title = raw;

  // Eliminem primer els fragments més llargs (dates, hores, aules)
  const orderedParts = [...matchedParts]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  for (const part of orderedParts) {
    const escaped = part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    title = title.replace(new RegExp(escaped, 'ig'), ' ');
  }

  // Neteja de salutacions i cortesia inicials
  title = title.replace(
    /^\s*(?:(?:ei|ep|hola|escolta|mira|a\s+veure|escolta['’]?m|si\s+us\s+plau|sisplau|por\s+favor|per\s+favor)[,.:;\s]+)+/i,
    ''
  );

  // Eliminem prefixos d'intenció i frases de farciment (apliquem dues passades per combinacions com "em pots recordar que vull anar a la...")
  const leadInPatterns: RegExp[] = [
    /^\s*(?:em\s+pots|pots|podries|et\s+va\s+be|me\s+puedes|puedes|podrias|quiero\s+que\s+me|vull\s+que\s+em|vull\s+que\s+m['’])\s+/i,
    /^\s*(?:recorda['’]?m|recorda\s+me|recordar(?:-me|\s+me)?|recuerdame|recuerda|recordar|apunta['’]?m|apuntame|apuntar(?:-me|\s+me)?|apunta|anota['’]?m|anotame|anotar(?:-me|\s+me)?|anota|posa['’]?m|ponme|posar(?:-me|\s+me)?|posa|pon|afegeix(?:-me)?|afegir(?:-me)?|agrega(?:-me)?|anade|añade|crea(?:['’]?m)?|crear(?:['’]?m)?|guarda(?:['’]?m)?|guardar(?:['’]?m)?|marca(?:['’]?m)?|fica['’]?m)\s+/i,
    /^\s*(?:un\s+|una\s+)?(?:recordatori|recordatorio|deure|deures|tasca|tarea|nota|av[ií]s|aviso|esdeveniment|evento|cita|cosa)\s*(?:per\s+a|per|de|d['’]|sobre|amb|que|posa|diu|diga|:|\s)\s*/i,
    /^\s*(?:no\s+vull\s+oblidar(?:-me)?|que\s+no\s+m['’]oblidi|que\s+no\s+se\s+m['’]oblidi|no\s+m['’]oblidar|no\s+oblidar(?:-me)?|no\s+me\s+quiero\s+olvidar|no\s+se\s+me\s+olvide|que\s+no\s+se\s+me\s+olvide)\s+(?:de\s+|d['’]|que\s+)?/i,
    /^\s*(?:vull|voldria|m['’]agradaria|quiero|quisiera|me\s+gustaria|pensava|penso|em\s+toca|toca|tinc|tengo|he|haig|necessito|necesito|hem)\s+(?:que\s+|de\s+|d['’]|a\s+)?/i,
    /^\s*(?:tinc\s+una?|tinc\s+un|tengo\s+una?|tengo\s+un)\s+/i,
    /^\s*(?:anar|ir|passar|venir|assistir|acudir)\s+(?:a\s+la\s+|a\s+l['’]|a\s+les\s+|al\s+|a\s+los\s+|a\s+las\s+|a\s+|pel\s+|pels\s+|per\s+la\s+|per\s+|en\s+)/i,
    /^\s*(?:que|de|d['’]|per\s+a|per\s+al|per|para\s+el|para\s+la|para|amb|con|el|la|els|les|lo|los|las|un|una|al|als|a\s+la|a\s+l['’]|a|l['’]|i|y)\s+/i,
  ];

  let prev = '';
  let passes = 0;
  while (title !== prev && passes < 6) {
    prev = title;
    passes += 1;
    for (const pat of leadInPatterns) {
      const next = title.replace(pat, '');
      // No deixem mai la frase completament buida si l'única paraula era "Anar" o similar
      if (next.trim().length >= 2) {
        title = next;
      }
    }
    title = title.replace(/^[,.:;\-–—\s]+/, '');
  }

  // Eliminem expressions de farciment al final ("si us plau", "recordatori", preposicions penjades)
  title = title
    .replace(/\s+(?:si\s+us\s+plau|sisplau|por\s+favor|per\s+favor|gr[àa]cies|gracias|vale|d['’]acord|ok)\s*[.!?]*$/i, '')
    .replace(/\s+(?:per\s+a|per\s+al|per|para|amb|con|fins|des\s+de|sobre|entre|el|la|els|les|al|als|de|del|d['’]|a|i|que)\s*$/i, '')
    .replace(/\s+(?:si\s+us\s+plau|sisplau|por\s+favor|per\s+favor)\s*$/i, '')
    .replace(/^["'«»“”.,:;\-–—\s]+|["'«»“”.,:;\-–—\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // També netegem articles orfes just davant d'una paraula restant si només queda 1 mot ("la piscina" -> "Piscina")
  title = title.replace(/^(?:el|la|els|les|al|als|l['’]|a\s+la|a\s+l['’]|un|una)\s+/i, '').trim();

  if (!title) {
    return raw.trim().slice(0, 60) || 'Recordatori';
  }
  return title.charAt(0).toUpperCase() + title.slice(1);
}
