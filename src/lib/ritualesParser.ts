import type {
  RitualCategory,
  RitualDetail,
  RitualPdfAttachment,
  RitualSectionBlock,
  RitualSummary,
} from '../types/liturgy.ts';
import { cleanInlineText, decodeHtmlEntities, htmlToParagraphs } from './readingsParser.ts';

export function isSafeLiturgiaPapalUrl(rawUrl: string | undefined): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  try {
    const resolved = rawUrl.startsWith('/')
      ? new URL(`https://liturgiapapal.org${rawUrl}`)
      : new URL(rawUrl);
    if (
      resolved.protocol === 'https:' &&
      (resolved.hostname === 'liturgiapapal.org' || resolved.hostname === 'www.liturgiapapal.org')
    ) {
      return resolved.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function isSafeLiturgiaPapalImageUrl(rawSrc: string | undefined): string | undefined {
  if (!rawSrc || typeof rawSrc !== 'string') return undefined;
  const cleaned = rawSrc.split('#')[0].trim();
  const safe = isSafeLiturgiaPapalUrl(cleaned);
  if (!safe) return undefined;
  if (/logo|icon|favicon|spinner/i.test(safe)) return undefined;
  return safe;
}

export function isSafeLiturgiaPapalPdfUrl(rawUrl: string | undefined): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = decodeHtmlEntities(rawUrl).trim();
  if (!trimmed) return undefined;
  let candidate = trimmed;
  // Upgrade plain http:// links strictly for liturgiapapal.org
  if (/^http:\/\/(?:www\.)?liturgiapapal\.org\//i.test(candidate)) {
    candidate = candidate.replace(/^http:\/\//i, 'https://');
  }
  const safe = isSafeLiturgiaPapalUrl(candidate);
  if (!safe) return undefined;
  try {
    const parsed = new URL(safe);
    if (!parsed.pathname.toLowerCase().endsWith('.pdf')) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function extractLiturgiaPapalPdfAttachments(bodySlice: string): RitualPdfAttachment[] {
  const seen = new Set<string>();
  const attachments: RitualPdfAttachment[] = [];

  for (const match of bodySlice.matchAll(/<a[^>]+href=["']([^"']*\.pdf[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const safePdfUrl = isSafeLiturgiaPapalPdfUrl(match[1]);
    if (!safePdfUrl || seen.has(safePdfUrl)) continue;
    seen.add(safePdfUrl);

    const rawText = cleanInlineText(
      decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' '))
    );
    const derivedName = (() => {
      try {
        const lastSegment = new URL(safePdfUrl).pathname.split('/').pop() || 'ritual.pdf';
        return decodeURIComponent(lastSegment).replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
      } catch {
        return 'Documento PDF original';
      }
    })();

    const title = rawText && rawText.length >= 3 ? rawText : derivedName;
    attachments.push({ title, url: safePdfUrl });
  }

  return attachments;
}

export function parseLiturgiaPapalCategoryList(
  html: string,
  category: Exclude<RitualCategory, 'Todos'>,
  maxItems = 25
): RitualSummary[] {
  const seen = new Set<string>();
  const results: RitualSummary[] = [];

  // Prefer main content block if present so site sidebar/menus are ignored
  const mainStart = html.indexOf('com-content-category-blog') >= 0
    ? html.indexOf('com-content-category-blog')
    : html.indexOf('<main');
  const slice = mainStart >= 0 ? html.slice(mainStart, mainStart + 120000) : html;

  const anchorRegex = /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of slice.matchAll(anchorRegex)) {
    const rawHref = match[1];
    const decodedHref = (() => {
      try {
        return decodeURIComponent(rawHref);
      } catch {
        return rawHref;
      }
    })();

    // Article URLs on liturgiapapal.org include an article numeric ID (e.g., /771-el-bautismo-de-niños.html)
    if (!/\/\d{2,5}-[^/]+\.html$/i.test(decodedHref)) continue;
    if (/celebraciones-presididas-por-el-papa|2025-may-dic|anteriores-maestros/i.test(decodedHref)) {
      continue;
    }

    const safeUrl = isSafeLiturgiaPapalUrl(rawHref);
    if (!safeUrl || seen.has(safeUrl)) continue;

    const rawTitle = cleanInlineText(decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' ')));
    if (!rawTitle || rawTitle.length < 4 || /^(Leer más|Ver|Seguir leyendo)/i.test(rawTitle)) {
      continue;
    }

    seen.add(safeUrl);
    results.push({
      id: `lp-${category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${results.length + 1}`,
      title: rawTitle,
      category,
      url: safeUrl,
      sourceName: 'Liturgia Papal (liturgiapapal.org)',
    });

    if (results.length >= maxItems) break;
  }

  return results;
}

export function parseLiturgiaPapalRitualArticle(
  html: string,
  sourceUrl: string,
  fallbackCategory: Exclude<RitualCategory, 'Todos'> = 'Sacramentos'
): RitualDetail | null {
  const titleMatch =
    /<h[12][^>]*class="[^"]*article-title[^"]*"[^>]*>([\s\S]*?)<\/h[12]>/i.exec(html) ||
    /<h[12][^>]*itemprop="headline"[^>]*>([\s\S]*?)<\/h[12]>/i.exec(html) ||
    /<title>([\s\S]*?)<\/title>/i.exec(html);

  const rawTitle = titleMatch
    ? cleanInlineText(decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, ' ')))
    : 'Ritual eclesial';
  const title = rawTitle.replace(/\s*[-|·]\s*Liturgia Papal.*$/i, '').trim() || 'Ritual eclesial';

  const bodyStart = html.lastIndexOf('com-content-article__body');
  if (bodyStart < 0) {
    return null;
  }

  const afterStart = html.slice(bodyStart);
  const bodyEndMatch =
    /<div[^>]+class="[^"]*(?:jsd-showcase|jsd-section-heading|relateditems|mod-articles|com-content-article__navigation)[^"]*"|<article[^>]+class="[^"]*jsd-library-card|<\/div>\s*(?:<ul class="pager"|<dl class="article-info"|<div class="tags|<\/article>|<section|<footer)/i.exec(
      afterStart
    );
  const bodySlice = bodyEndMatch ? afterStart.slice(0, bodyEndMatch.index) : afterStart.slice(0, 80000);

  // Extract first content photo if present
  const imgMatch = /<img[^>]+src="([^"]+)"/i.exec(bodySlice);
  const imageUrl = isSafeLiturgiaPapalImageUrl(imgMatch?.[1]);

  // Split blocks by paragraphs or headings to detect rubric titles vs ritual body text
  const blockMatches = [
    ...bodySlice.matchAll(/<(p|h2|h3|h4|li)[^>]*>([\s\S]*?)<\/\1>/gi),
  ];

  const IGNORED_SITE_HEADINGS =
    /^(?:sacramentos|sacramentales|liturgia episcopal|libros litúrgicos|ritos durante el año|manual de liturgia|recursos litúrgicos|también te puede interesar|artículos relacionados)$/i;

  const sections: RitualSectionBlock[] = [];
  let currentBlock: RitualSectionBlock = { paragraphs: [] };

  const pushCurrentIfValid = () => {
    if (currentBlock.paragraphs.length > 0) {
      sections.push(currentBlock);
    }
  };

  for (const bm of blockMatches) {
    const tag = bm[1].toLowerCase();
    const innerHtml = bm[2];
    const cleanText = cleanInlineText(decodeHtmlEntities(innerHtml.replace(/<[^>]+>/g, ' ')));
    if (!cleanText || cleanText.length < 3) continue;
    if (/^(?:\s|\u00a0)+$/.test(cleanText)) continue;

    const isRedOrHeadingSpan =
      tag === 'h2' ||
      tag === 'h3' ||
      tag === 'h4' ||
      (/color:\s*(?:red|#800000|#9e|#a\d|#b\d|#c\d|#808000)/i.test(innerHtml) &&
        cleanText.length <= 120 &&
        !/[.!?]$/.test(cleanText)) ||
      (/^(?:<strong>|<b>)\s*[^<]{3,90}\s*(?:<\/strong>|<\/b>)$/i.test(innerHtml.trim()) &&
        !/[.!?]$/.test(cleanText));

    if (isRedOrHeadingSpan) {
      const normalizedHeading = cleanText.replace(/:$/, '').trim();
      if (IGNORED_SITE_HEADINGS.test(normalizedHeading)) continue;
      pushCurrentIfValid();
      currentBlock = {
        rubricHeading: normalizedHeading,
        paragraphs: [],
      };
    } else {
      currentBlock.paragraphs.push(cleanText);
    }
  }
  pushCurrentIfValid();

  // Fallback if regex on tags produced very few lines
  if (sections.length === 0) {
    const paras = htmlToParagraphs(bodySlice).filter((p) => p.length > 12);
    if (paras.length === 0) return null;
    sections.push({ paragraphs: paras.slice(0, 45) });
  }

  const pdfAttachments = extractLiturgiaPapalPdfAttachments(bodySlice);

  return {
    id: `ritual-detail-${Buffer.from(sourceUrl).toString('base64url').slice(0, 14)}`,
    title,
    category: fallbackCategory,
    url: sourceUrl,
    sourceName: 'Liturgia Papal (liturgiapapal.org)',
    ...(imageUrl ? { imageUrl } : {}),
    ...(pdfAttachments.length > 0 ? { pdfAttachments } : {}),
    sections,
  };
}

export const RITUAL_GROUP_ORDER: Exclude<RitualCategory, 'Todos'>[] = [
  'Sacramentos',
  'Libros y Rituales',
  'Sacramentales',
  'Liturgia Episcopal',
  'Ritos del Año',
];

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export interface RitualCatalogGroup {
  category: Exclude<RitualCategory, 'Todos'>;
  items: RitualSummary[];
}

export function filterAndGroupRituals(
  rituals: RitualSummary[],
  categoryFilter: RitualCategory,
  searchQuery: string
): { flat: RitualSummary[]; groups: RitualCatalogGroup[] } {
  const normalizedQuery = normalizeSearchText(searchQuery);

  const flat = rituals.filter((item) => {
    if (categoryFilter !== 'Todos' && item.category !== categoryFilter) {
      return false;
    }
    if (!normalizedQuery) return true;
    const haystack = normalizeSearchText(`${item.title} ${item.category}`);
    return haystack.includes(normalizedQuery);
  });

  const bucketMap = new Map<Exclude<RitualCategory, 'Todos'>, RitualSummary[]>();
  for (const cat of RITUAL_GROUP_ORDER) {
    bucketMap.set(cat, []);
  }
  for (const item of flat) {
    const existing = bucketMap.get(item.category);
    if (existing) {
      existing.push(item);
    } else {
      bucketMap.set(item.category, [item]);
    }
  }

  const groups: RitualCatalogGroup[] = [];
  for (const [category, items] of bucketMap.entries()) {
    if (items.length > 0) {
      groups.push({ category, items });
    }
  }

  return { flat, groups };
}

