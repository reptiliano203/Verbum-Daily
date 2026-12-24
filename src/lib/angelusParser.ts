import type { AngelusEntry } from '../types/liturgy.ts';
import { cleanInlineText, decodeHtmlEntities, htmlToParagraphs } from './readingsParser.ts';

export interface AngelusIndexLink {
  dateCompact: string; // YYYYMMDD
  url: string;
  isReginaCaeli: boolean;
}

export function isSafeVaticanDomainUrl(rawUrl: string | undefined): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  try {
    const resolved = rawUrl.startsWith('/')
      ? new URL(`https://www.vatican.va${rawUrl}`)
      : new URL(rawUrl);
    if (
      resolved.protocol === 'https:' &&
      (resolved.hostname === 'www.vatican.va' || resolved.hostname === 'www.vaticannews.va')
    ) {
      return resolved.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function parseVaticanAngelusIndex(html: string): AngelusIndexLink[] {
  const matches = [
    ...html.matchAll(
      /href="(\/content\/(?:leo-xiv|francesco)\/es\/(?:angelus|regina_coeli)\/\d{4}\/documents\/(\d{8})-[^"]+\.html)"/gi
    ),
  ];

  const seen = new Set<string>();
  const links: AngelusIndexLink[] = [];

  for (const m of matches) {
    const path = m[1];
    const dateCompact = m[2];
    const safeUrl = isSafeVaticanDomainUrl(path);
    if (!safeUrl || seen.has(safeUrl)) continue;
    seen.add(safeUrl);
    links.push({
      dateCompact,
      url: safeUrl,
      isReginaCaeli: /regina[-_]?c(?:o|a)eli/i.test(path),
    });
  }

  return links.sort((a, b) => b.dateCompact.localeCompare(a.dateCompact));
}

export function selectAngelusLinksForDate(
  links: AngelusIndexLink[],
  isoDate: string,
  maxCount = 3
): AngelusIndexLink[] {
  const targetCompact = isoDate.replace(/-/g, '');
  const onOrBefore = links.filter((l) => l.dateCompact <= targetCompact);
  if (onOrBefore.length > 0) {
    return onOrBefore.slice(0, maxCount);
  }
  return links.slice(0, maxCount);
}

export function extractMultimediaHref(html: string): string | undefined {
  const match =
    /href="([^"]*\/events\/event\.dir\.html\/content\/vaticanevents\/[^"]+\.html)"/i.exec(html) ||
    /href="(https:\/\/www\.vatican\.va\/content\/[^"]*vaticanevents[^"]+\.html)"/i.exec(html);
  return isSafeVaticanDomainUrl(match?.[1]);
}

export function extractVaticanEventPhoto(html: string): string | undefined {
  const imgMatches = [...html.matchAll(/<img[^>]+src="([^"]+)"/gi)].map((m) => m[1]);
  for (const raw of imgMatches) {
    if (/\/content\/dam\/(?:leo-xiv|francesco|vaticannews)\/images\/.*\.(?:jpe?g|png|webp)/i.test(raw) ||
        /\/content\/dam\/.*\.(?:jpe?g|png|webp)/i.test(raw)) {
      if (/logo|icon|print|zoom/i.test(raw)) continue;
      const safe = isSafeVaticanDomainUrl(raw);
      if (safe) return safe;
    }
  }
  return undefined;
}

export function parseVaticanAngelusDocument(
  html: string,
  docUrl: string,
  isReginaCaeliFallback = false
): {
  entry: AngelusEntry;
  multimediaUrl?: string;
} | null {
  const docStart = html.indexOf('class="documento"');
  const slice = docStart >= 0 ? html.slice(docStart, docStart + 45000) : html;

  const multimediaUrl = extractMultimediaHref(slice);
  const titleTagMatch = /<title>([\s\S]*?)<\/title>/i.exec(html);
  const titleFromHead = titleTagMatch ? cleanInlineText(decodeHtmlEntities(titleTagMatch[1])) : '';

  const textContainerMatch =
    /<div class="text parbase vaticanrichtext">([\s\S]*?)(?:<!--\s*\/TESTO|<!--\s*FINE TESTO|<div class="translation-field"|<footer|<\/div>\s*<\/div>|<\/div>)/i.exec(
      slice
    );
  const bodyHtml = textContainerMatch ? textContainerMatch[1] : slice;

  const rawParagraphs = htmlToParagraphs(bodyHtml).filter(
    (p) =>
      p.length > 38 &&
      !/^Queridos hermanos y hermanas,?\s*¡?buenos días!?$/i.test(p) &&
      !/^Después del (?:Ángelus|Regina Caeli)/i.test(p) &&
      !/^Les deseo a todos un buen domingo/i.test(p) &&
      !/copyright|multimedia|AR\s*-\s*DE\s*-\s*EN/i.test(p)
  );

  if (rawParagraphs.length === 0) return null;

  const abstractMatch = /<div class="abstract text parbase vaticanrichtext">([\s\S]*?)<\/div>/i.exec(slice);
  const abstractLines = abstractMatch
    ? abstractMatch[1]
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .split('\n')
        .map((l) => cleanInlineText(l))
        .filter((l) => l && !/^_+$/.test(l) && !/Multimedia/i.test(l))
    : [];

  const rawPopeLine = abstractLines.find((l) => /PAPA/i.test(l));
  const popeName = rawPopeLine
    ? /LE[ÓO]N\s+XIV/i.test(rawPopeLine)
      ? 'Papa León XIV'
      : /FRANCISCO/i.test(rawPopeLine)
        ? 'Papa Francisco'
        : rawPopeLine.replace(/^PAPA\s+/i, 'Papa ')
    : /leo-xiv/i.test(docUrl)
      ? 'Papa León XIV'
      : 'Santo Padre';
  const dateLabel =
    abstractLines.find((l) => /\d{4}/.test(l) && !/PAPA/i.test(l)) ||
    titleFromHead.replace(/^(?:Ángelus|Regina Caeli),\s*/i, '') ||
    'Domingo reciente';
  const occasionLine =
    abstractLines.find((l) => /Plaza de San Pedro|Basílica|Castel Gandolfo/i.test(l)) ||
    'Plaza de San Pedro · Santa Sede';

  const isRegina = isReginaCaeliFallback || /regina/i.test(titleFromHead + abstractLines.join(' '));

  // Build 4 concise points from the main paragraphs without cutting mid-word unnecessarily
  const summaryBullets = rawParagraphs.slice(0, 4).map((p) => {
    const clean = p.replace(/\s+/g, ' ').trim();
    if (clean.length <= 420) return clean;
    const trimmed = clean.slice(0, 415);
    const sentenceEnd = Math.max(trimmed.lastIndexOf('. '), trimmed.lastIndexOf('! '), trimmed.lastIndexOf('? '));
    if (sentenceEnd > 140) return trimmed.slice(0, sentenceEnd + 1).trim();
    return `${trimmed.replace(/\s+\S*$/, '')}…`;
  });

  // Extract a quoted phrase or impactful sentence
  let keyQuote = '';
  for (const p of rawParagraphs) {
    const q = /[«“]([^»”]{24,220})[»”]/.exec(p);
    if (q) {
      keyQuote = `«${q[1].trim()}»`;
      break;
    }
  }
  if (!keyQuote) {
    const firstSentence = rawParagraphs[0].split(/(?<=[.!?])\s+/)[0] || rawParagraphs[0];
    keyQuote = `«${firstSentence.length > 220 ? `${firstSentence.slice(0, 215).replace(/\s+\S*$/, '')}…` : firstSentence}»`;
  }

  // Last substantive paragraph often includes the papal prayer intention or peace appeal
  const lastMeaningful = (rawParagraphs[rawParagraphs.length - 1] || '').replace(/\s+/g, ' ').trim();
  const prayerIntention =
    lastMeaningful.length > 35 && rawParagraphs.length > 2
      ? lastMeaningful.length > 280
        ? `${lastMeaningful.slice(0, 275).replace(/\s+\S*$/, '')}…`
        : lastMeaningful
      : 'Por la paz en el mundo, los que sufren y la fidelidad al Evangelio.';

  const headline =
    titleFromHead ||
    `${isRegina ? 'Regina Caeli' : 'Ángelus'} del ${popeName} (${dateLabel})`;

  const dateCompactMatch = /\/(\d{8})-[^/]+\.html/i.exec(docUrl);

  return {
    entry: {
      id: `vat-angelus-${docUrl.split('/').pop() || Date.now()}`,
      dateLabel,
      liturgicalOccasion: occasionLine.replace(dateLabel, '').replace(/\s+/g, ' ').trim() || 'Plaza de San Pedro',
      title: headline,
      popeName,
      summaryBullets,
      keyQuote,
      prayerIntention,
      sourceName: 'Santa Sede (vatican.va)',
      sourceUrl: docUrl,
      isReginaCaeli: isRegina,
      ...(dateCompactMatch ? { dateCompact: dateCompactMatch[1] } : {}),
    },
    multimediaUrl,
  };
}
