import type {
  DailyReadings,
  EuchologySet,
  ReadingPassage,
  ReadingsSourceId,
} from '../types/liturgy.ts';

const NAMED_ENTITIES: Record<string, string> = {
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  uuml: 'ü',
  ntilde: 'ñ',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  Uuml: 'Ü',
  Ntilde: 'Ñ',
  iquest: '¿',
  iexcl: '¡',
  laquo: '«',
  raquo: '»',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  nbsp: ' ',
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
};

const MONTHS_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&nbsp\b;?/gi, ' ')
    .replace(/&([a-zA-Z]+);/g, (full, name: string) => NAMED_ENTITIES[name] ?? full);
}

export function cleanInlineText(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function htmlToParagraphs(html: string): string[] {
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');
  const splitByParagraph = withoutScripts
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<p[^>]*>/gi, '')
    .replace(/<[^>]+>/g, ' ');

  const decoded = decodeHtmlEntities(splitByParagraph).replace(/\u00a0/g, ' ');
  return decoded
    .split(/\n{2,}/)
    .map((block) =>
      block
        .split('\n')
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join(' ')
    )
    .filter(Boolean);
}

export function htmlToLines(html: string): string[] {
  const normalized = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|h[1-6]|li)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(normalized)
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function splitVerseParagraphsPreservingStanzas(html: string): string[] {
  const rawParagraphs = html
    .split(/<\/p>/i)
    .map((p) => p.replace(/<p[^>]*>/gi, '').trim())
    .filter(Boolean);

  if (rawParagraphs.length === 0) {
    return htmlToParagraphs(html);
  }

  return rawParagraphs
    .map((p) => {
      const lines = p
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ' ');
      return decodeHtmlEntities(lines)
        .replace(/\u00a0/g, ' ')
        .split('\n')
        .map((l) => l.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n');
    })
    .filter(Boolean);
}

function parseReadingBlock(
  blockHtml: string,
  id: string,
  label: string,
  defaultTitle: string
): ReadingPassage {
  const paragraphs = htmlToParagraphs(blockHtml);
  let citation = '';
  let title = defaultTitle;
  let bodyStartIdx = 0;

  // Pattern typical on Vatican News:
  // [0]: "Lectura del libro de Isaías" or "Primera lectura"
  // [1]: "Isaías 45, 6-8..." or "Lectura del segundo libro de Samuel ..."
  for (let i = 0; i < Math.min(3, paragraphs.length); i++) {
    const candidate = paragraphs[i];
    if (/^(primera|segunda)\s+lectura$/i.test(candidate)) {
      bodyStartIdx = i + 1;
      continue;
    }
    if (
      /^lectura\s+d/i.test(candidate) ||
      /^de\s+la\s+carta/i.test(candidate) ||
      /^del\s+(?:libro|santo|profeta)/i.test(candidate)
    ) {
      title = candidate;
      const inlineCite = candidate.match(/([1-3]?\s*[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+\s+\d+[,:\s].*)$/);
      if (inlineCite && /\d/.test(inlineCite[1])) {
        citation = inlineCite[1].trim();
      }
      bodyStartIdx = i + 1;
      continue;
    }
    const isStandaloneCitation =
      /^(?:[1-3]\s*)?[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+(?:de|del|de\s+los)\s+[A-ZÁÉÍÓÚÑa-záéíóúñ]+)?\s+\d+\s*,\s*[\d\s.,;a-z\-–]+$/i.test(
        candidate
      ) && candidate.length < 90;
    if (isStandaloneCitation || (!citation && /\d+\s*,\s*\d+/.test(candidate) && candidate.length < 90)) {
      if (!citation || candidate.length <= citation.length + 12) {
        citation = candidate;
      }
      bodyStartIdx = i + 1;
      continue;
    }
    break;
  }

  const body = paragraphs.slice(bodyStartIdx);
  return {
    id,
    label,
    citation: citation || label,
    title,
    paragraphs: body.length > 0 ? body : paragraphs,
  };
}

export function parseVaticanNewsReadings(
  html: string,
  dateStr: string,
  sourceUrl: string,
  supplementalPsalm?: ReadingPassage,
  supplementalAcclamation?: string
): Partial<DailyReadings> & {
  primeraLectura: ReadingPassage;
  evangelio: ReadingPassage;
} | null {
  const sections = [
    ...html.matchAll(
      /<section[^>]*class="[^"]*section--evidence[^"]*"[^>]*>([\s\S]*?)<\/section>/gi
    ),
  ].map((m) => m[1]);

  let readingHtml = '';
  let gospelHtml = '';
  let popeHtml = '';

  for (const sec of sections) {
    const h2 = cleanInlineText(sec.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1] ?? '');
    const contentMatch = sec.match(
      /<div[^>]*class="[^"]*section__content[^"]*"[^>]*>([\s\S]*?)<\/div>/i
    );
    const body = contentMatch ? contentMatch[1] : sec;
    if (/lecturas?\s+del\s+d[ií]a/i.test(h2)) {
      readingHtml = body;
    } else if (/evangelio\s+del\s+d[ií]a/i.test(h2)) {
      gospelHtml = body;
    } else if (/palabras\s+de\s+los\s+papas/i.test(h2)) {
      popeHtml = body;
    }
  }

  if (!readingHtml || !gospelHtml) {
    return null;
  }

  let primeraLectura: ReadingPassage;
  let segundaLectura: ReadingPassage | undefined;

  const segundaSplit = readingHtml.search(
    /<(?:p|h[2-4]|strong)[^>]*>\s*Segunda\s+lectura\b/i
  );
  if (segundaSplit !== -1) {
    const firstPart = readingHtml.slice(0, segundaSplit);
    const secondPart = readingHtml.slice(segundaSplit);
    primeraLectura = parseReadingBlock(
      firstPart,
      `vn-1-${dateStr}`,
      'Primera Lectura',
      'Primera Lectura (Vatican News)'
    );
    segundaLectura = parseReadingBlock(
      secondPart,
      `vn-2-${dateStr}`,
      'Segunda Lectura',
      'Segunda Lectura (Vatican News)'
    );
  } else {
    primeraLectura = parseReadingBlock(
      readingHtml,
      `vn-1-${dateStr}`,
      'Primera Lectura',
      'Lectura del día (Vatican News)'
    );
  }

  const evangelio = parseReadingBlock(
    gospelHtml,
    `vn-ev-${dateStr}`,
    'Santo Evangelio',
    'Evangelio del día (Vatican News)'
  );

  const popeParagraphs = popeHtml ? htmlToParagraphs(popeHtml) : [];

  const salmoResponsorial: ReadingPassage = supplementalPsalm
    ? {
        ...supplementalPsalm,
        label: 'Salmo Responsorial (Leccionario del día · complemento)',
      }
    : {
        id: `vn-salmo-${dateStr}`,
        label: 'Salmo Responsorial',
        citation: 'Leccionario del día',
        title: 'Salmo no publicado en la página de Vatican News',
        response: 'Nota: Vatican News publica Lectura(s), Evangelio y Comentario Papal.',
        paragraphs: [
          'Para rezar el Salmo Responsorial completo de este día, selecciona "Dominicos — Evangelio del día" o "Arquidiócesis de Guadalajara".',
        ],
      };

  return {
    optionLabel: `Lecturas sincronizadas · Vatican News (${dateStr})`,
    primeraLectura,
    salmoResponsorial,
    ...(segundaLectura ? { segundaLectura } : {}),
    aclamacion:
      supplementalAcclamation ||
      'Aleluya, aleluya. Escuchen la Palabra de Dios anunciada en este día.',
    evangelio,
    euchologyNote:
      'Fuente activa: Vatican News — Evangelio de hoy (Santa Sede). Mantiene comunión con la proclamación universal del día.',
    sourceId: 'vatican_news' as ReadingsSourceId,
    sourceName: 'Vatican News — Evangelio de hoy',
    sourceUrl,
    sourceSyncNote: supplementalPsalm
      ? 'Lecturas y comentario papal tomados en directo de Vatican News; Salmo completado con el Leccionario oficial del mismo día.'
      : 'Lecturas y comentario papal tomados en directo de Vatican News.',
    ...(popeParagraphs.length > 0
      ? {
          sourceReflectionTitle: 'Las palabras de los Papas',
          sourceReflectionAuthor: 'Vatican News · Magisterio Pontificio',
          sourceReflectionParagraphs: popeParagraphs,
        }
      : {}),
  };
}

export function extractDominicosLecturasHref(html: string): string | null {
  const m = html.match(/href="([^"]*\/predicacion\/homilia\/[^"]*\/lecturas\/)"/i);
  if (!m) return null;
  const href = m[1];
  return href.startsWith('http') ? href : `https://www.dominicos.org${href}`;
}

export function parseDominicosReadings(
  html: string,
  dateStr: string,
  sourceUrl: string,
  homilyHtml?: string
): DailyReadings | null {
  // Trim at share box or footer so we only inspect the readings & reflection area
  const mainSlice = html
    .replace(/<div[^>]*class="[^"]*cinto-whats[^"]*"[\s\S]*?<a name="escuchar"><\/a>/gi, '')
    .replace(/<div[^>]*class="[^"]*embed-responsive[^"]*"[\s\S]*?<\/div>/gi, '');

  const extractSection = (headingPattern: RegExp): { h3: string; bodyHtml: string } | null => {
    const h2Matches = [...mainSlice.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)];
    for (let i = 0; i < h2Matches.length; i++) {
      const heading = cleanInlineText(h2Matches[i][1]);
      if (!headingPattern.test(heading)) continue;
      const start = (h2Matches[i].index ?? 0) + h2Matches[i][0].length;
      const end =
        i + 1 < h2Matches.length && h2Matches[i + 1].index !== undefined
          ? h2Matches[i + 1].index!
          : mainSlice.length;
      let segment = mainSlice.slice(start, end);
      const h3Match = segment.match(/^\s*<h3[^>]*>([\s\S]*?)<\/h3>/i);
      const h3 = h3Match ? cleanInlineText(h3Match[1]) : '';
      if (h3Match) {
        segment = segment.slice(h3Match[0].length);
      }
      // Trim anything starting at the next section / footer
      const cutoff = segment.search(/<\/div>\s*<\/section>|<section|<footer/i);
      if (cutoff !== -1) segment = segment.slice(0, cutoff);
      return { h3, bodyHtml: segment };
    }
    return null;
  };

  const firstSec = extractSection(/^Primera\s+lectura/i);
  const psalmSec = extractSection(/^Salmo(?:\s+de\s+hoy)?/i);
  const secondSec = extractSection(/^Segunda\s+lectura/i);
  const gospelSec = extractSection(/^Evangelio\s+del\s+d[ií]a/i);

  if (!firstSec || !gospelSec) {
    return null;
  }

  const parseCitationAndTitle = (
    rawH3: string,
    fallbackLabel: string
  ): { citation: string; title: string } => {
    if (!rawH3) return { citation: fallbackLabel, title: fallbackLabel };
    const citeMatch = rawH3.match(/([1-3]?\s*[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+\s+\d+[^]*)$/);
    return {
      citation: citeMatch ? citeMatch[1].trim() : rawH3,
      title: rawH3,
    };
  };

  const firstMeta = parseCitationAndTitle(firstSec.h3, 'Primera Lectura');
  const firstParagraphs = htmlToParagraphs(firstSec.bodyHtml);

  let salmoResponsorial: ReadingPassage = {
    id: `dom-salmo-${dateStr}`,
    label: 'Salmo Responsorial',
    citation: 'Salmo del día',
    title: 'Salmo Responsorial',
    paragraphs: [],
    stanzas: [],
  };

  if (psalmSec) {
    const respMatch = psalmSec.h3.match(/R\/?\.?\s*(.+)$/i);
    const citationPart = respMatch
      ? psalmSec.h3.slice(0, respMatch.index).trim()
      : psalmSec.h3;
    const responseText = respMatch ? `R/. ${respMatch[1].trim()}` : undefined;
    const stanzas = splitVerseParagraphsPreservingStanzas(psalmSec.bodyHtml);
    salmoResponsorial = {
      id: `dom-salmo-${dateStr}`,
      label: 'Salmo Responsorial',
      citation: citationPart || 'Salmo del día',
      title: citationPart || 'Salmo del día',
      response: responseText,
      paragraphs: [],
      stanzas,
    };
  }

  let segundaLectura: ReadingPassage | undefined;
  if (secondSec) {
    const secMeta = parseCitationAndTitle(secondSec.h3, 'Segunda Lectura');
    const secParagraphs = htmlToParagraphs(secondSec.bodyHtml);
    if (secParagraphs.length > 0) {
      segundaLectura = {
        id: `dom-2-${dateStr}`,
        label: 'Segunda Lectura',
        citation: secMeta.citation,
        title: secMeta.title,
        paragraphs: secParagraphs,
      };
    }
  }

  const gospelMeta = parseCitationAndTitle(gospelSec.h3, 'Santo Evangelio');
  const gospelParagraphs = htmlToParagraphs(gospelSec.bodyHtml);

  // Reflection can live in the same page or on homilyHtml
  const reflectionSourceHtml = homilyHtml || mainSlice;
  const reflectionAuthorMatch = reflectionSourceHtml.match(
    /<meta[^>]*content="([^"]+)"[^>]*name="author"/i
  );
  const reflectionH2Matches = [
    ...reflectionSourceHtml.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi),
  ];
  let reflectionTitle = '';
  let reflectionParagraphs: string[] = [];

  for (let i = 0; i < reflectionH2Matches.length; i++) {
    const headingText = cleanInlineText(reflectionH2Matches[i][1]);
    if (!/^(?:Reflexi[oó]n\s+del\s+Evangelio|Introducci[oó]n\s+a\s+la\s+homil[ií]a)/i.test(headingText)) {
      continue;
    }
    const start = (reflectionH2Matches[i].index ?? 0) + reflectionH2Matches[i][0].length;
    const end =
      i + 1 < reflectionH2Matches.length && reflectionH2Matches[i + 1].index !== undefined
        ? reflectionH2Matches[i + 1].index!
        : reflectionSourceHtml.length;
    let bodySeg = reflectionSourceHtml.slice(start, end);
    const h3M = bodySeg.match(/^\s*<h3[^>]*>([\s\S]*?)<\/h3>/i);
    if (h3M) {
      reflectionTitle = cleanInlineText(h3M[1]);
      bodySeg = bodySeg.slice(h3M[0].length);
    }
    const stopIdx = bodySeg.search(/<section|<div[^>]*class="[^"]*(?:autor|recomen)|<\/main>|<footer/i);
    if (stopIdx !== -1) bodySeg = bodySeg.slice(0, stopIdx);
    reflectionParagraphs = htmlToParagraphs(bodySeg).filter(
      (p) => !/whatsapp|youtube|suscribirme/i.test(p)
    );
    break;
  }

  return {
    optionLabel: `Lecturas sincronizadas · Dominicos (${dateStr})`,
    primeraLectura: {
      id: `dom-1-${dateStr}`,
      label: 'Primera Lectura',
      citation: firstMeta.citation,
      title: firstMeta.title,
      paragraphs: firstParagraphs,
    },
    salmoResponsorial,
    ...(segundaLectura ? { segundaLectura } : {}),
    aclamacion: 'Aleluya, aleluya. Palabra del Señor proclamada por la Iglesia.',
    evangelio: {
      id: `dom-ev-${dateStr}`,
      label: 'Santo Evangelio',
      citation: gospelMeta.citation,
      title: gospelMeta.title,
      paragraphs: gospelParagraphs,
    },
    euchologyNote:
      'Fuente activa: Dominicos.org (Leccionario en español con pauta bíblica y homilética de la Orden de Predicadores).',
    sourceId: 'dominicos',
    sourceName: 'Dominicos — Evangelio del día',
    sourceUrl,
    sourceSyncNote: 'Lecturas y comentario tomados en directo de Dominicos.org para la fecha seleccionada.',
    ...(reflectionParagraphs.length > 0
      ? {
          sourceReflectionTitle: reflectionTitle || 'Reflexión del Evangelio de hoy',
          sourceReflectionAuthor: reflectionAuthorMatch?.[1]
            ? decodeHtmlEntities(reflectionAuthorMatch[1]).trim()
            : 'Orden de Predicadores (Dominicos)',
          sourceReflectionParagraphs: reflectionParagraphs,
        }
      : {}),
  };
}

export function gdlPageMatchesDate(html: string, dateStr: string): boolean {
  const mDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!mDate) return false;
  const year = mDate[1];
  const monthIdx = Number(mDate[2]) - 1;
  const dayNum = Number(mDate[3]);
  const monthName = MONTHS_ES[monthIdx];
  if (!monthName) return false;

  const tituMatch = html.match(/<div\s+id="titu">\s*(\d{1,2}\s+de\s+[a-záéíóú]+\s+del?\s+\d{4})\s*<\/div>/i);
  if (!tituMatch) return false;
  const header = cleanInlineText(tituMatch[1]).toLowerCase();
  return (
    header.includes(`${dayNum} de ${monthName}`) &&
    header.includes(year)
  );
}

export function parseGuadalajaraReadings(
  html: string,
  dateStr: string,
  sourceUrl: string
): { readings: DailyReadings; euchologyPatch: Partial<EuchologySet> } | null {
  if (!gdlPageMatchesDate(html, dateStr)) {
    return null;
  }

  const startIdx = html.indexOf('<div id="titu">');
  const trimmedStart = startIdx !== -1 ? html.slice(startIdx) : html;
  const endIdx = trimmedStart.indexOf('<!-- ENLACES PRINCIPALES -->');
  let contentHtml = endIdx !== -1 ? trimmedStart.slice(0, endIdx) : trimmedStart;

  // Prevent mixing a second Mass (e.g., Dec 24 Vigilia, Christmas Dawn/Day) into the primary Mass readings
  const firstReadingPos = contentHtml.search(/<strong>\s*PRIMERA\s+LECTURA\s*<\/strong>/i);
  if (firstReadingPos !== -1) {
    const afterFirst = contentHtml.slice(firstReadingPos);
    const secondMassMarker = afterFirst.search(
      /(?:En\s+la\s+Misa\s+(?:Vespertina|de\s+la\s+Vigilia|de\s+medianoche|de\s+la\s+aurora|del\s+d[ií]a)|Misa\s+Vespertina\s+de\s+la\s+Vigilia|Misa\s+de\s+la\s+Vigilia)/i
    );
    if (secondMassMarker > 200) {
      contentHtml = contentHtml.slice(0, firstReadingPos + secondMassMarker);
    }
  }

  const markers = [
    'ANTÍFONA DE ENTRADA',
    'ORACIÓN COLECTA',
    'PRIMERA LECTURA',
    'SALMO RESPONSORIAL',
    'SEGUNDA LECTURA',
    'ACLAMACIÓN ANTES DEL EVANGELIO',
    'EVANGELIO',
    'REFLEXIÓN:',
    'ORACIÓN SOBRE LAS OFRENDAS',
    'ANTÍFONA DE LA COMUNIÓN',
    'ORACIÓN DESPUÉS DE LA COMUNIÓN',
  ] as const;

  const found: Array<{ key: string; idx: number; afterTagIdx: number }> = [];
  for (const key of markers) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`<strong>\\s*${escaped}\\s*<\\/strong>`, 'i');
    const m = re.exec(contentHtml);
    if (m && m.index !== undefined) {
      found.push({ key, idx: m.index, afterTagIdx: m.index + m[0].length });
    }
  }
  found.sort((a, b) => a.idx - b.idx);

  const getSectionHtml = (key: string): string => {
    const pos = found.findIndex((f) => f.key === key);
    if (pos === -1) return '';
    const start = found[pos].afterTagIdx;
    const end = pos + 1 < found.length ? found[pos + 1].idx : contentHtml.length;
    return contentHtml.slice(start, end);
  };

  const firstHtml = getSectionHtml('PRIMERA LECTURA');
  const psalmHtml = getSectionHtml('SALMO RESPONSORIAL');
  const secondHtml = getSectionHtml('SEGUNDA LECTURA');
  const acclamHtml = getSectionHtml('ACLAMACIÓN ANTES DEL EVANGELIO');
  const gospelHtml = getSectionHtml('EVANGELIO');

  if (!firstHtml || !gospelHtml) {
    return null;
  }

  const parseGdlProse = (
    segHtml: string,
    id: string,
    label: string,
    defaultTitle: string
  ): ReadingPassage => {
    const lines = htmlToLines(segHtml);
    let introNote = '';
    let citation = '';
    let title = defaultTitle;
    const bodyLines: string[] = [];

    for (const line of lines) {
      if (/^Palabra\s+(?:de\s+Dios|del\s+Señor)\.?$/i.test(line)) continue;
      if (!introNote && !citation && line.startsWith('[') && line.endsWith(']')) {
        introNote = line.slice(1, -1).trim();
        continue;
      }
      if (
        !citation &&
        bodyLines.length === 0 &&
        /^(Del|De\s+la|Lectura|De\s+los)/i.test(line)
      ) {
        title = introNote ? `${line} — «${introNote}»` : line;
        const citeMatch = line.match(/(\d+[\d,.\s\-a-d]+)$/);
        citation = citeMatch ? line.replace(/^(Del|De\s+la|De\s+los)\s+/i, '').trim() : line;
        continue;
      }
      bodyLines.push(line);
    }

    return {
      id,
      label,
      citation: citation || label,
      title,
      paragraphs: bodyLines.length > 0 ? bodyLines : lines,
    };
  };

  const primeraLectura = parseGdlProse(
    firstHtml,
    `gdl-1-${dateStr}`,
    'Primera Lectura',
    'Primera Lectura (Leccionario CEM)'
  );
  const segundaLectura = secondHtml
    ? parseGdlProse(
        secondHtml,
        `gdl-2-${dateStr}`,
        'Segunda Lectura',
        'Segunda Lectura (Leccionario CEM)'
      )
    : undefined;
  const evangelio = parseGdlProse(
    gospelHtml,
    `gdl-ev-${dateStr}`,
    'Santo Evangelio',
    'Santo Evangelio (Leccionario CEM)'
  );

  // Parse Salmo Responsorial
  const psalmLines = htmlToLines(psalmHtml);
  let psalmCitation = 'Salmo Responsorial';
  let psalmResponse = '';
  const psalmStanzas: string[] = [];
  for (const line of psalmLines) {
    if (psalmCitation === 'Salmo Responsorial' && /^(?:del\s+)?salmo\b/i.test(line)) {
      psalmCitation = line.replace(/^del\s+/i, '').trim();
      continue;
    }
    if (!psalmResponse && /^R\.\s*/i.test(line)) {
      psalmResponse = line.replace(/^R\.\s*/i, 'R/. ').trim();
      continue;
    }
    const cleanStanza = line.replace(/\s*R\.\s*$/i, '').trim();
    if (cleanStanza) {
      psalmStanzas.push(cleanStanza);
    }
  }

  const acclamLines = htmlToLines(acclamHtml).filter(
    (l) => !/^R\.\s*Aleluya\.?$/i.test(l)
  );
  const aclamacion =
    acclamLines.join(' ') || 'R/. Aleluya, aleluya.';

  const reflectionParagraphs = htmlToParagraphs(getSectionHtml('REFLEXIÓN:'));

  const stripTrailingRef = (txt: string) =>
    txt.replace(/^Cfr\.\s*[^\n]+\n?/i, '').trim();

  const entradaLines = htmlToLines(getSectionHtml('ANTÍFONA DE ENTRADA'));
  const entradaCfr = /^Cfr\./i.test(entradaLines[0] || '') ? entradaLines.slice(1) : entradaLines;
  const comunionLines = htmlToLines(getSectionHtml('ANTÍFONA DE LA COMUNIÓN'));
  const comunionCfr = /^Cfr\./i.test(comunionLines[0] || '') ? comunionLines.slice(1) : comunionLines;

  const colectaText = htmlToParagraphs(getSectionHtml('ORACIÓN COLECTA')).join(' ');
  const ofrendasText = htmlToParagraphs(getSectionHtml('ORACIÓN SOBRE LAS OFRENDAS')).join(' ');
  const despuesText = htmlToParagraphs(getSectionHtml('ORACIÓN DESPUÉS DE LA COMUNIÓN')).join(' ');

  const euchologyPatch: Partial<EuchologySet> = {
    ...(entradaCfr.length > 0 ? { entradaAntiphon: stripTrailingRef(entradaCfr.join(' ')) } : {}),
    ...(colectaText ? { colecta: colectaText } : {}),
    ...(ofrendasText ? { sobreLasOfrendas: ofrendasText } : {}),
    ...(comunionCfr.length > 0 ? { comunionAntiphon: stripTrailingRef(comunionCfr.join(' ')) } : {}),
    ...(despuesText ? { despuesDeLaComunion: despuesText } : {}),
    cemReference: `Misal Romano y Leccionario CEM · Arquidiócesis de Guadalajara (${dateStr})`,
  };

  return {
    readings: {
      optionLabel: `Lecturas sincronizadas · Arquidiócesis de Guadalajara (${dateStr})`,
      primeraLectura,
      salmoResponsorial: {
        id: `gdl-salmo-${dateStr}`,
        label: 'Salmo Responsorial',
        citation: psalmCitation,
        title: psalmCitation,
        response: psalmResponse || undefined,
        paragraphs: [],
        stanzas: psalmStanzas,
      },
      ...(segundaLectura ? { segundaLectura } : {}),
      aclamacion,
      evangelio,
      euchologyNote: `Fuente activa: Arquidiócesis de Guadalajara (Leccionario oficial en México y Misal Romano CEM para el ${dateStr}).`,
      sourceId: 'arquidiocesis_gdl',
      sourceName: 'Arquidiócesis de Guadalajara',
      sourceUrl,
      sourceSyncNote:
        'Lecturas y eucología del Misal Romano CEM sincronizadas en directo desde Arquidiócesis de Guadalajara.',
      ...(reflectionParagraphs.length > 0
        ? {
            sourceReflectionTitle: 'Reflexión pastoral del día',
            sourceReflectionAuthor: 'Arquidiócesis de Guadalajara',
            sourceReflectionParagraphs: reflectionParagraphs,
          }
        : {}),
    },
    euchologyPatch,
  };
}

/**
 * Parses `https://feed.evangelizo.org/v2/reader.php?date=YYYYMMDD&type=all&lang=SP`
 * which returns clean daily Spanish Mass readings (1st reading, optional 2nd, Psalm, Gospel).
 */
export function parseEvangelizoReadings(
  rawHtml: string,
  dateStr: string,
  sourceUrl: string,
  commentHtml?: string
): DailyReadings | null {
  if (/Error\s*:\s*wrong\s+param|Must\s+be\s+less\s+than\s+30\s+days/i.test(rawHtml)) {
    return null;
  }
  const cleanedLines = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const lines = decodeHtmlEntities(cleanedLines)
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 0 && !/evangeliodeldia\.org|suscr[ií]bete|copyright/i.test(l));

  if (lines.length < 6) return null;

  type BlockKey = 'first' | 'psalm' | 'second' | 'gospel';
  const buckets: Record<BlockKey, { heading: string; lines: string[] }> = {
    first: { heading: '', lines: [] },
    psalm: { heading: '', lines: [] },
    second: { heading: '', lines: [] },
    gospel: { heading: '', lines: [] },
  };

  let active: BlockKey | null = null;
  let seenFirst = false;

  const isReadingHeader = (line: string): boolean => {
    if (line.length > 140) return false;
    return /^(?:Lectura\s+d|De\s+la\s+carta|Del\s+libro|Del\s+profeta|De\s+los\s+Hechos|Del\s+Apocalipsis|Libro\s+de|Primera\s+lectura|Segunda\s+lectura|Salmo\b|Evangelio\b)/i.test(
      line
    );
  };

  for (const line of lines) {
    if (/^Palabra\s+(?:de\s+Dios|del\s+Señor)\.?$/i.test(line)) continue;
    if (/^(?:Lectura\s+del\s+santo\s+Evangelio|Evangelio\s+seg[úu]n)/i.test(line) && line.length < 160) {
      active = 'gospel';
      buckets.gospel.heading = line;
      continue;
    }
    if (/^(?:Salmo(?:\s+responsorial)?\s+\d+|Libro\s+de\s+los\s+Salmos)/i.test(line) && line.length < 120) {
      active = 'psalm';
      buckets.psalm.heading = line;
      continue;
    }
    if (
      active !== 'gospel' &&
      isReadingHeader(line) &&
      (/\d+\s*[,.:\s]\s*\d+/.test(line) || /^(?:Primera|Segunda)\s+lectura/i.test(line))
    ) {
      if (!seenFirst && !/^Segunda\s+lectura/i.test(line)) {
        seenFirst = true;
        active = 'first';
        buckets.first.heading = line;
      } else if (active === 'psalm' || /^Segunda\s+lectura/i.test(line)) {
        active = 'second';
        buckets.second.heading = line;
      } else if (active === 'first' && buckets.first.lines.length === 0) {
        buckets.first.heading = `${buckets.first.heading} ${line}`.trim();
      } else {
        active = 'first';
        buckets.first.heading = line;
      }
      continue;
    }

    if (!active) {
      // Skip date/title lines before the first reading unless it looks like a reading
      if (/^(?:Lunes|Martes|Miércoles|Jueves|Viernes|Sábado|Domingo|Tiempo|Semana|\d+\s+de\s+)/i.test(line)) {
        continue;
      }
      if (line.length > 50) {
        active = 'first';
        seenFirst = true;
        buckets.first.lines.push(line);
      }
      continue;
    }
    buckets[active].lines.push(line);
  }

  if (buckets.first.lines.length === 0 || buckets.gospel.lines.length === 0) {
    return null;
  }

  const extractCitation = (heading: string, fallback: string): string => {
    const match = heading.match(/([1-3]?\s*[A-ZÁÉÍÓÚÑa-záéíóúñ.]+\s+\d+[,\s.\d\-a-zA-Z]*)$/);
    return match ? match[1].trim() : heading || fallback;
  };

  // Extract psalm response line if present
  let psalmResponse: string | undefined;
  const psalmStanzas: string[] = [];
  for (const line of buckets.psalm.lines) {
    if (!psalmResponse && /^(?:R\/?\.?\s*|Resp\.?\s*)/i.test(line)) {
      psalmResponse = line.replace(/^(?:R\/?\.?\s*|Resp\.?\s*)/i, 'R/. ').trim();
      continue;
    }
    psalmStanzas.push(line);
  }

  const commentParagraphs = commentHtml
    ? htmlToParagraphs(commentHtml).filter(
        (p) => p.length > 25 && !/evangeliodeldia\.org|copyright/i.test(p)
      )
    : [];

  return {
    optionLabel: `Lecturas del día · CEM / Appostolica (${dateStr})`,
    primeraLectura: {
      id: `evz-1-${dateStr}`,
      label: 'Primera Lectura',
      citation: extractCitation(buckets.first.heading, 'Primera Lectura'),
      title: buckets.first.heading || 'Primera Lectura',
      paragraphs: buckets.first.lines,
    },
    salmoResponsorial: {
      id: `evz-salmo-${dateStr}`,
      label: 'Salmo Responsorial',
      citation: extractCitation(buckets.psalm.heading, 'Salmo Responsorial'),
      title: buckets.psalm.heading || 'Salmo Responsorial',
      response: psalmResponse,
      paragraphs: [],
      stanzas: psalmStanzas,
    },
    ...(buckets.second.lines.length > 0
      ? {
          segundaLectura: {
            id: `evz-2-${dateStr}`,
            label: 'Segunda Lectura',
            citation: extractCitation(buckets.second.heading, 'Segunda Lectura'),
            title: buckets.second.heading || 'Segunda Lectura',
            paragraphs: buckets.second.lines,
          },
        }
      : {}),
    aclamacion: 'Aleluya, aleluya.',
    evangelio: {
      id: `evz-ev-${dateStr}`,
      label: 'Santo Evangelio',
      citation: extractCitation(buckets.gospel.heading, 'Santo Evangelio'),
      title: buckets.gospel.heading || 'Santo Evangelio',
      paragraphs: buckets.gospel.lines,
    },
    euchologyNote:
      'Referencia CEM · Appostolica. Appostolica opera como aplicación móvil sin portal web público; se muestran las lecturas completas en español del día.',
    sourceId: 'cem_appostolica',
    sourceName: 'CEM · Appostolica',
    sourceUrl,
    sourceSyncNote:
      'Appostolica es una aplicación móvil de la CEM sin API web pública; lecturas sincronizadas en español para este día.',
    ...(commentParagraphs.length > 0
      ? {
          sourceReflectionTitle: 'Comentario espiritual del día',
          sourceReflectionAuthor: 'Tradición patrística / Evangelio del día',
          sourceReflectionParagraphs: commentParagraphs,
        }
      : {}),
  };
}

