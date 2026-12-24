import type { NewsCategory, NewsItem } from '../types/liturgy.ts';
import { cleanInlineText, decodeHtmlEntities, htmlToParagraphs } from './readingsParser.ts';

export interface ParsedFeedArticle {
  title: string;
  link: string;
  pubDate: string;
  summary: string;
  imageUrl?: string;
  categoryHint?: string;
}

const GENERIC_IMAGE_PATTERN =
  /1200x630BN\.jpg|default[-_]?og|\/(?:logo|favicon|avatar|placeholder)(?:[-_.]|$)|J6_coFbogxhRI9iM864NL_liGXvsQp2AupsKei7z0cNNfDvGUmWUy20nuUhkREQyrpY4bEeIBuc/i;

export function normalizeNewsImageUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const decoded = decodeHtmlEntities(raw).trim();
  const safe = isSafeHttpUrl(decoded);
  if (!safe) return undefined;
  if (GENERIC_IMAGE_PATTERN.test(safe)) return undefined;
  return safe.replace(
    /https?:\/\/ichef\.bbci\.co\.uk\/ace\/ws\/(?:240|320|400|480)\//i,
    'https://ichef.bbci.co.uk/ace/ws/800/'
  );
}

function stripCdata(raw: string): string {
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1').trim();
}

export function isSafeHttpUrl(raw: string | undefined): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  try {
    const u = new URL(raw.trim());
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function formatRssDateEs(rawDate: string): string {
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) {
    return cleanInlineText(rawDate) || 'Reciente';
  }
  const day = parsed.getDate();
  const months = [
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
  ];
  return `${day} ${months[parsed.getMonth()]} ${parsed.getFullYear()}`;
}

export function summaryToBullets(title: string, rawText: string): string[] {
  const clean = cleanInlineText(rawText)
    .replace(/\bLeer todo\b\.?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 22);

  if (sentences.length >= 2) {
    return sentences.slice(0, 3);
  }
  if (sentences.length === 1) {
    return [sentences[0], `Nota informativa publicada sobre: ${title}.`];
  }
  return [`Información completa disponible en la nota original: ${title}.`];
}

export function parseRssFeed(xml: string, limit = 12): ParsedFeedArticle[] {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
  const parsed: ParsedFeedArticle[] = [];

  for (const match of items.slice(0, limit)) {
    const block = match[1];
    const titleRaw = (/<title>([\s\S]*?)<\/title>/i.exec(block) || [])[1] ?? '';
    const linkRaw = (/<link>([\s\S]*?)<\/link>/i.exec(block) || [])[1] ?? '';
    const pubDateRaw = (/<pubDate>([\s\S]*?)<\/pubDate>/i.exec(block) || [])[1] ?? '';
    const descRaw = (/<description>([\s\S]*?)<\/description>/i.exec(block) || [])[1] ?? '';
    const contentRaw = (/<content:encoded>([\s\S]*?)<\/content:encoded>/i.exec(block) || [])[1] ?? '';
    const catRaw = (/<category>([\s\S]*?)<\/category>/i.exec(block) || [])[1] ?? '';

    const mediaMatch =
      /<media:content[^>]+url="([^"]+)"/i.exec(block) ||
      /<media:thumbnail[^>]+url="([^"]+)"/i.exec(block) ||
      /<enclosure[^>]+url="([^"]+)"/i.exec(block);
    const inlineImgMatch = /<img[^>]+src="([^"]+)"/i.exec(`${descRaw} ${contentRaw}`);

    const title = cleanInlineText(stripCdata(titleRaw));
    const link = isSafeHttpUrl(stripCdata(linkRaw));
    if (!title || !link) continue;

    const rawImg = mediaMatch?.[1] || inlineImgMatch?.[1];
    const imageUrl = normalizeNewsImageUrl(rawImg);

    const summary = cleanInlineText(stripCdata(descRaw || contentRaw));

    parsed.push({
      title,
      link,
      pubDate: formatRssDateEs(stripCdata(pubDateRaw)),
      summary,
      ...(imageUrl ? { imageUrl } : {}),
      ...(catRaw ? { categoryHint: cleanInlineText(stripCdata(catRaw)) } : {}),
    });
  }

  return parsed;
}

export function extractEwtnArticleLinks(html: string, limit = 14): string[] {
  const matches = [
    ...html.matchAll(
      /href="(\/es\/(?:vaticano|mundo|iglesia|iglesia-y-estado|tradicion-y-vida|familia|fe|entrevistas|especial)\/[^"?#]{12,})"/gi
    ),
  ];

  const seen = new Set<string>();
  const urls: string[] = [];

  for (const m of matches) {
    const path = m[1];
    // Skip navigation category hubs (usually single or double segment without slug hyphens)
    if (!path.includes('-')) continue;
    const full = `https://www.ewtnnews.com${path}`;
    if (seen.has(full)) continue;
    seen.add(full);
    urls.push(full);
    if (urls.length >= limit) break;
  }

  return urls;
}

export function parseArticleOgAndLead(
  html: string,
  articleUrl: string,
  defaultCategory: Exclude<NewsCategory, 'Todas'>,
  sourceName: string
): NewsItem | null {
  const ogTitle =
    (/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i.exec(html) ||
      /<meta[^>]+content="([^"]+)"[^>]+property="og:title"/i.exec(html) ||
      /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html) ||
      /<title>([\s\S]*?)<\/title>/i.exec(html))?.[1] ?? '';

  const title = cleanInlineText(ogTitle)
    .replace(/\s*\|\s*(?:ACI Prensa|EWTN News).*$/i, '')
    .trim();
  if (!title) return null;

  const ogImage =
    (/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i.exec(html) ||
      /<meta[^>]+content="([^"]+)"[^>]+property="og:image"/i.exec(html))?.[1];
  const ogDesc =
    (/<meta[^>]+(?:property="og:description"|name="description")[^>]+content="([^"]+)"/i.exec(html) ||
      /<meta[^>]+content="([^"]+)"[^>]+(?:property="og:description"|name="description")/i.exec(html))?.[1] ?? '';

  const pubTime =
    (/<meta[^>]+property="article:published_time"[^>]+content="([^"]+)"/i.exec(html) ||
      /<time[^>]+datetime="([^"]+)"/i.exec(html))?.[1] ?? '';

  const bodyParas = htmlToParagraphs(html).filter(
    (p) =>
      p.length > 50 &&
      !/cookie|suscr[ií]bete|bolet[ií]n|derechos reservados|copyright|compartir/i.test(p)
  );

  const bulletPool = [cleanInlineText(ogDesc), ...bodyParas]
    .filter((t) => t.length > 35)
    .slice(0, 3);

  const bullets =
    bulletPool.length > 0
      ? bulletPool.map((b) => (b.length > 220 ? `${b.slice(0, 215).replace(/\s+\S*$/, '')}…` : b))
      : [`Nota completa en ${sourceName}: ${title}.`];

  const imageUrl = normalizeNewsImageUrl(ogImage);
  const dateLabel = pubTime ? formatRssDateEs(pubTime) : 'Reciente';

  const inferredCategory: Exclude<NewsCategory, 'Todas'> =
    /\/es\/vaticano\//i.test(articleUrl)
      ? 'Vaticano'
      : /\/es\/mundo\/america\/mexico/i.test(articleUrl)
        ? 'CEM'
        : defaultCategory;

  return {
    id: `${sourceName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${title.slice(0, 24)}-${articleUrl.length}`,
    category: inferredCategory,
    title,
    date: dateLabel,
    sourceName,
    sourceUrl: articleUrl,
    bullets,
    ...(imageUrl ? { imagePath: imageUrl, imageAlt: title } : {}),
  };
}

const SPANISH_MONTHS_SHORT = [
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
];

function extractXeuDate(titleRaw: string, imageUrl?: string): string {
  const esDate = /\b(\d{1,2})\s+(?:de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+(?:de\s+)?(\d{4})/i.exec(
    titleRaw
  );
  if (esDate) {
    return `${esDate[1]} ${esDate[2].slice(0, 3).toLowerCase()} ${esDate[3]}`;
  }
  if (imageUrl) {
    const fnDate = /xeu(\d{4})(\d{2})(\d{2})\d{6}/i.exec(imageUrl);
    if (fnDate) {
      const mIdx = Number.parseInt(fnDate[2], 10) - 1;
      const month = SPANISH_MONTHS_SHORT[mIdx] || fnDate[2];
      return `${Number.parseInt(fnDate[3], 10)} ${month} ${fnDate[1]}`;
    }
  }
  return 'Reciente';
}

function cleanXeuTitle(raw: string): string {
  return cleanInlineText(raw)
    .replace(
      /^(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\s+\d{1,2}\s+(?:de\s+)?[a-záéíóú]+\s+(?:de\s+)?\d{4}\s*/i,
      ''
    )
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseXeuVeracruzHtml(html: string, limit = 10): ParsedFeedArticle[] {
  const matches = [
    ...html.matchAll(/<a[^>]+href="([^"]*\/veracruz\/\d+\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/gi),
  ];
  const byUrl = new Map<string, { url: string; rawTitle: string; rawImg?: string }>();

  for (const m of matches) {
    const rawHref = m[1].trim();
    const fullUrl = isSafeHttpUrl(
      rawHref.startsWith('http') ? rawHref : `https://xeu.mx${rawHref.startsWith('/') ? '' : '/'}${rawHref}`
    );
    if (!fullUrl || !/xeu\.mx\/veracruz\/\d+\//i.test(fullUrl)) continue;

    const existing = byUrl.get(fullUrl) ?? { url: fullUrl, rawTitle: '' };
    const textCandidate = cleanInlineText(m[2]);
    if (textCandidate.length > existing.rawTitle.length) {
      existing.rawTitle = textCandidate;
    }

    if (!existing.rawImg) {
      const imgMatch = /(?:data-src|src)="([^"]+\.(?:webp|jpg|jpeg|png)(?:\?[^"]*)?)"/i.exec(m[2]);
      if (imgMatch?.[1]) {
        const absImg = imgMatch[1].startsWith('http')
          ? imgMatch[1]
          : `https://xeu.mx${imgMatch[1].startsWith('/') ? '' : '/'}${imgMatch[1]}`;
        existing.rawImg = absImg.replace('/thumb/', '/standard/');
      }
    }

    byUrl.set(fullUrl, existing);
  }

  const articles: ParsedFeedArticle[] = [];
  for (const entry of byUrl.values()) {
    const title = cleanXeuTitle(entry.rawTitle);
    if (!title || title.length < 18) continue;
    const imageUrl = normalizeNewsImageUrl(entry.rawImg);
    const pubDate = extractXeuDate(entry.rawTitle, imageUrl);
    articles.push({
      title,
      link: entry.url,
      pubDate,
      summary: `Reporte local de XEU Noticias en Veracruz Puerto: ${title}.`,
      ...(imageUrl ? { imageUrl } : {}),
    });
    if (articles.length >= limit) break;
  }

  return articles;
}

