import type {
  CanonicalHour,
  LiveLiturgyHourLine,
  LiveLiturgyHourResponse,
  LiveLiturgyHourSection,
} from '../types/liturgy.ts';
import { cleanInlineText, decodeHtmlEntities } from './readingsParser.ts';

const GITHUB_MONTHS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

const HOUR_TO_GITHUB_FILE: Record<CanonicalHour, string> = {
  oficio: 'oficio.htm',
  laudes: 'laudes.htm',
  intermedia: 'sexta.htm',
  visperas: 'visperas.htm',
  completas: 'completas.htm',
};

const HOUR_LABELS: Record<CanonicalHour, string> = {
  oficio: 'Oficio de Lectura',
  laudes: 'Laudes',
  intermedia: 'Hora Intermedia (Sexta)',
  visperas: 'Vísperas',
  completas: 'Completas',
};

export type IntermediaSubHour = 'tercia' | 'sexta' | 'nona';

export function buildGitHubLiturgyHourUrl(
  dateStr: string,
  hour: CanonicalHour,
  subHour: IntermediaSubHour = 'sexta'
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    return 'https://liturgiadelashoras.github.io/';
  }
  const yyyy = match[1];
  const monthIdx = Math.max(0, Math.min(11, Number(match[2]) - 1));
  const dd = match[3];
  const monthSlug = GITHUB_MONTHS[monthIdx];
  const fileName =
    hour === 'intermedia'
      ? `${subHour}.htm`
      : HOUR_TO_GITHUB_FILE[hour] ?? 'laudes.htm';
  return `https://liturgiadelashoras.github.io/sync/${yyyy}/${monthSlug}/${dd}/${fileName}`;
}

export function decodeResponseBuffer(buffer: ArrayBuffer, contentType?: string | null): string {
  const bytes = new Uint8Array(buffer);
  const ctLower = (contentType || '').toLowerCase();
  if (ctLower.includes('iso-8859-1') || ctLower.includes('latin1') || ctLower.includes('windows-1252')) {
    return new TextDecoder('iso-8859-1').decode(bytes);
  }
  const probe = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 1200));
  if (/charset\s*=\s*["']?(?:iso-8859-1|latin-?1|windows-1252)/i.test(probe)) {
    return new TextDecoder('iso-8859-1').decode(bytes);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

const HEADING_PATTERNS = [
  /^INVOCACI[ÓO]N INICIAL/i,
  /^INVITATORIO/i,
  /^Salmo\s+\d+/i,
  /^C[áa]ntico(?:\s+de|\s*:|\s+[A-ZÁÉÍÓÚ])/i,
  /^Himno(?:\s*:|\s*$)/i,
  /^PRIMERA LECTURA/i,
  /^SEGUNDA LECTURA/i,
  /^LECTURA BREVE/i,
  /^RESPONS(?:ORIO|ORIO BREVE)/i,
  /^TE DEUM/i,
  /^PRECES/i,
  /^ORACI[ÓO]N(?:\s+CONCLUSIVA)?$/i,
  /^CONCLUSI[ÓO]N$/i,
  /^EXAMEN DE CONCIENCIA/i,
  /^ANT[ÍI]FONA FINAL/i,
  /^SALVE(?:\s+REGINA)?$/i,
  /^BENDICI[ÓO]N/i,
  /^SALMODIA/i,
  /^LECTURAS?$/i,
];

function isMajorHeadingText(text: string): boolean {
  const clean = text.replace(/^[†✝\s]+/, '').trim();
  if (clean.length < 3 || clean.length > 120) return false;
  if (HEADING_PATTERNS.some((re) => re.test(clean))) return true;
  // Uppercase headings (e.g. "DIOS MÍO, VEN EN MI AUXILIO") excluding single letters
  const letters = clean.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, '');
  return letters.length >= 6 && letters === letters.toUpperCase() && !/^[VR]\./.test(clean);
}

interface RawSegment {
  isRed: boolean;
  text: string;
}

function splitHtmlByBreaks(rawHtml: string): RawSegment[][] {
  const normalized = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\/?(?:strong|b|i|em|center|div|p|table|tr|td|span|u)\b[^>]*>/gi, (tag) =>
      /<\/?(?:div|p|tr)\b/i.test(tag) ? '<BR>' : ''
    );

  // Track active font color stack (red = rubric)
  const tokenRegex = /(<\/?font\b[^>]*>|<br\s*\/?>)/gi;
  const colorStack: boolean[] = [false];
  const lines: RawSegment[][] = [[]];

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushText = (chunk: string) => {
    const decoded = decodeHtmlEntities(chunk.replace(/<[^>]+>/g, ''))
      .replace(/\u00a0/g, ' ')
      .replace(/&nbsp\b;?/gi, ' ')
      .replace(/\s+/g, ' ');
    if (!decoded) return;
    const currentLine = lines[lines.length - 1];
    const isRed = colorStack[colorStack.length - 1] ?? false;
    const prev = currentLine[currentLine.length - 1];
    if (prev && prev.isRed === isRed) {
      prev.text += decoded;
    } else {
      currentLine.push({ isRed, text: decoded });
    }
  };

  while ((match = tokenRegex.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      pushText(normalized.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (/^<br/i.test(token)) {
      lines.push([]);
    } else if (/^<font\b/i.test(token)) {
      const colorMatch = /color\s*=\s*["']?([^"'\s>]+)/i.exec(token);
      const val = (colorMatch?.[1] || '').toLowerCase();
      const isRed =
        val === '#ff0000' ||
        val === '#f00' ||
        val === 'red' ||
        val === '#cc0000' ||
        val === '#9e1c20' ||
        val === '#b22222' ||
        val === '#c00000';
      colorStack.push(isRed);
    } else if (/^<\/font/i.test(token)) {
      if (colorStack.length > 1) colorStack.pop();
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < normalized.length) {
    pushText(normalized.slice(lastIndex));
  }

  return lines;
}

export function parseGitHubLiturgyHtml(
  html: string,
  date: string,
  hour: CanonicalHour,
  sourceUrl: string
): LiveLiturgyHourResponse | null {
  const bodyStartMatch = /<div[^>]*id\s*=\s*["']cuerpo["'][^>]*>/i.exec(html);
  const bodySlice = bodyStartMatch
    ? html.slice(bodyStartMatch.index + bodyStartMatch[0].length)
    : html;
  const bodyEnd = bodySlice.search(/<\/body>/i);
  const trimmedHtml = bodyEnd >= 0 ? bodySlice.slice(0, bodyEnd) : bodySlice;

  const rawLines = splitHtmlByBreaks(trimmedHtml);
  const sections: LiveLiturgyHourSection[] = [];
  let dayTitle: string | undefined;

  const currentSection = (): LiveLiturgyHourSection | null =>
    sections.length > 0 ? sections[sections.length - 1] : null;

  const ensureSection = (rubricHeading?: string): LiveLiturgyHourSection => {
    if (rubricHeading) {
      const next: LiveLiturgyHourSection = { rubricHeading, lines: [] };
      sections.push(next);
      return next;
    }
    const existing = currentSection();
    if (existing) return existing;
    const next: LiveLiturgyHourSection = { lines: [] };
    sections.push(next);
    return next;
  };

  for (const segments of rawLines) {
    const joined = cleanInlineText(segments.map((s) => s.text).join(''));
    if (!joined) {
      // Preserve stanza break inside an open section if previous line wasn't blank
      const active = currentSection();
      if (
        active &&
        active.lines.length > 0 &&
        active.lines[active.lines.length - 1].text !== ''
      ) {
        active.lines.push({ text: '' });
      }
      continue;
    }

    if (/^(?:tama[ñn]o:|Liturgia de las horas$)/i.test(joined)) continue;

    const allRed = segments
      .filter((s) => s.text.trim().length > 0)
      .every((s) => s.isRed);

    // Check inline prefix like "V. ", "R. ", "Ant. ", "Ant 1. "
    const firstNonEmpty = segments.find((s) => s.text.trim().length > 0);
    const prefixMatch = /^(V\.\/?|R\.\/?|Ant\.?\s*\d*\.?|Pres\.?|Lector\.?|Lectura\.?)\s+(.+)$/i.exec(joined);

    if (
      firstNonEmpty &&
      firstNonEmpty.isRed &&
      segments.length >= 2 &&
      prefixMatch &&
      firstNonEmpty.text.trim().length <= 12
    ) {
      const sec = ensureSection();
      const line: LiveLiturgyHourLine = {
        rubricPrefix: prefixMatch[1].trim(),
        text: prefixMatch[2].trim(),
      };
      sec.lines.push(line);
      continue;
    }

    if (!dayTitle && !allRed && sections.length === 0) {
      dayTitle = joined;
      continue;
    }

    if (allRed && isMajorHeadingText(joined)) {
      if (!dayTitle && sections.length === 0 && /^(?:LAUDES|V[ÍI]SPERAS|OFICIO|COMPLETAS|TERCIA|SEXTA|NONA)\b/i.test(joined)) {
        dayTitle = joined;
        continue;
      }
      ensureSection(joined);
      continue;
    }

    const sec = ensureSection();
    sec.lines.push({
      text: joined,
      ...(allRed ? { isRubric: true } : {}),
    });
  }

  // Clean trailing/leading blank lines per section and drop empty trailing sections
  const cleanedSections = sections
    .map((sec) => {
      const lines = [...sec.lines];
      while (lines.length > 0 && lines[0].text === '') lines.shift();
      while (lines.length > 0 && lines[lines.length - 1].text === '') lines.pop();
      return { ...sec, lines };
    })
    .filter((sec) => sec.rubricHeading || sec.lines.length > 0);

  if (cleanedSections.length === 0) return null;

  const rawLabel =
    hour === 'intermedia'
      ? `Hora Intermedia (${
          sourceUrl.includes('/tercia.htm')
            ? 'Tercia'
            : sourceUrl.includes('/nona.htm')
              ? 'Nona'
              : 'Sexta'
        })`
      : HOUR_LABELS[hour];

  return {
    sourceId: 'github',
    sourceName: 'Liturgia de las Horas (GitHub)',
    sourceUrl,
    date,
    hour,
    hourLabel: rawLabel,
    dayTitle,
    sourceSyncNote: `Texto íntegro de liturgiadelashoras.github.io (${rawLabel}).`,
    sections: cleanedSections,
  };
}

const BLOGSPOT_HOUR_MARKERS: Record<CanonicalHour, RegExp> = {
  oficio: /OFICIO\s+DE\s+LECTURA/i,
  laudes: /(?:^|\n)\s*LAUDES\b/i,
  intermedia: /HORA\s+INTERMEDIA|SEXTA\b|TERCIA\b/i,
  visperas: /V[ÍI]SPERAS\b/i,
  completas: /COMPLETAS\b/i,
};

const ALL_HOUR_MARKERS: Array<{ hour: CanonicalHour; regex: RegExp }> = [
  { hour: 'oficio', regex: /OFICIO\s+DE\s+LECTURA/i },
  { hour: 'laudes', regex: /(?:^|\n)\s*LAUDES\b/i },
  { hour: 'intermedia', regex: /HORA\s+INTERMEDIA|TERCIA\b|SEXTA\b|NONA\b/i },
  { hour: 'visperas', regex: /V[ÍI]SPERAS\b/i },
  { hour: 'completas', regex: /COMPLETAS\b/i },
];

export function parseOracionHorasPostHtml(
  html: string,
  date: string,
  hour: CanonicalHour,
  sourceUrl: string,
  postTitle?: string
): LiveLiturgyHourResponse | null {
  const startMatchBody =
    /<div[^>]*class=["'][^"']*post-body[^"']*["'][^>]*>/i.exec(html);
  let rawBody = html;
  if (startMatchBody) {
    const startPos = startMatchBody.index + startMatchBody[0].length;
    const tail = html.slice(startPos);
    const endRel = tail.search(/<div[^>]*class=["'][^"']*(?:post-footer|post-share-buttons|comments)[^"']*["']|<\/article>/i);
    rawBody = endRel > 0 ? tail.slice(0, endRel) : tail;
  }
  const plainText = decodeHtmlEntities(
    rawBody
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (plainText.length < 180) return null;

  // Locate target hour slice inside the daily post
  const targetRegex = BLOGSPOT_HOUR_MARKERS[hour];
  const startMatch = targetRegex.exec(plainText);
  let hourSlice = plainText;

  if (startMatch) {
    const startIdx = startMatch.index;
    let endIdx = plainText.length;
    for (const marker of ALL_HOUR_MARKERS) {
      if (marker.hour === hour) continue;
      const re = new RegExp(marker.regex.source, 'gi');
      re.lastIndex = startIdx + Math.max(80, startMatch[0].length);
      const next = re.exec(plainText);
      if (next && next.index > startIdx + 200 && next.index < endIdx) {
        endIdx = next.index;
      }
    }
    hourSlice = plainText.slice(startIdx, endIdx).trim();
  }

  const rawLines = hourSlice.split('\n').map((l) => l.trim());
  const sections: LiveLiturgyHourSection[] = [];
  let currentSection: LiveLiturgyHourSection = { lines: [] };
  sections.push(currentSection);

  for (const rawLine of rawLines) {
    if (!rawLine) {
      if (
        currentSection.lines.length > 0 &&
        currentSection.lines[currentSection.lines.length - 1].text !== ''
      ) {
        currentSection.lines.push({ text: '' });
      }
      continue;
    }

    if (isMajorHeadingText(rawLine)) {
      currentSection = { rubricHeading: rawLine, lines: [] };
      sections.push(currentSection);
      continue;
    }

    const prefixMatch = /^(V\.\/?|R\.\/?|Ant\.?\s*\d*\.?|Pres\.?|Lector\.?)\s+(.+)$/i.exec(rawLine);
    if (prefixMatch) {
      currentSection.lines.push({
        rubricPrefix: prefixMatch[1].trim(),
        text: prefixMatch[2].trim(),
      });
    } else {
      currentSection.lines.push({ text: rawLine });
    }
  }

  const cleanedSections = sections
    .map((sec) => {
      const lines = [...sec.lines];
      while (lines.length > 0 && lines[0].text === '') lines.shift();
      while (lines.length > 0 && lines[lines.length - 1].text === '') lines.pop();
      return { ...sec, lines };
    })
    .filter((sec) => sec.rubricHeading || sec.lines.length > 0);

  if (cleanedSections.length === 0) return null;

  return {
    sourceId: 'oracion_horas',
    sourceName: 'Oración de las Horas',
    sourceUrl,
    date,
    hour,
    hourLabel: HOUR_LABELS[hour],
    dayTitle: postTitle,
    sourceSyncNote: `Texto íntegro sincronizado desde oraciondelashoras.blogspot.com (${postTitle || HOUR_LABELS[hour]}).`,
    sections: cleanedSections,
  };
}
