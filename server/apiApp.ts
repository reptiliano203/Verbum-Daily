import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import express, { type Express } from 'express';
import { GoogleGenAI } from '@google/genai';
import { PDFDocument } from 'pdf-lib';
import {
  extractDominicosLecturasHref,
  parseDominicosReadings,
  parseEvangelizoReadings,
  parseGuadalajaraReadings,
  parseVaticanNewsReadings,
  cleanInlineText,
  decodeHtmlEntities,
} from '../src/lib/readingsParser.ts';
import {
  mergeSantoralLists,
  parseCatholicNetSantoralRss,
  parseEvangelizoSaintsList,
  parseSantopediaSantoralList,
  parseVaticanNewsSaintDetail,
  parseVaticanNewsSantoralList,
} from '../src/lib/santoralParser.ts';
import {
  extractVaticanEventPhoto,
  parseVaticanAngelusDocument,
  parseVaticanAngelusIndex,
  selectAngelusLinksForDate,
} from '../src/lib/angelusParser.ts';
import {
  extractEwtnArticleLinks,
  isSafeHttpUrl,
  normalizeNewsImageUrl,
  parseArticleOgAndLead,
  parseRssFeed,
  parseXeuVeracruzHtml,
  summaryToBullets,
} from '../src/lib/newsParser.ts';
import {
  isSafeLiturgiaPapalPdfUrl,
  isSafeLiturgiaPapalUrl,
  parseLiturgiaPapalCategoryList,
  parseLiturgiaPapalRitualArticle,
} from '../src/lib/ritualesParser.ts';
import {
  findSeedRitualDetail,
  LITURGIA_PAPAL_RITUAL_DETAILS_BY_URL,
  LITURGIA_PAPAL_RITUALS_SEED,
} from '../src/lib/ritualesSeed.ts';
import {
  buildGitHubLiturgyHourUrl,
  decodeResponseBuffer,
  parseGitHubLiturgyHtml,
  parseOracionHorasPostHtml,
  type IntermediaSubHour,
} from '../src/lib/liturgyHoursParser.ts';
import type {
  CanonicalHour,
  LiturgySourceId,
  NewsCategory,
  NewsItem,
  ReadingsSourceId,
  RitualCategory,
  RitualDetail,
  RitualSummary,
} from '../src/types/liturgy.ts';

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function extractUrlCitations(interaction: {
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      annotations?: Array<{ type?: string; url?: string; title?: string }>;
    }>;
  }>;
}): Array<{ url: string; title?: string }> {
  const seen = new Set<string>();
  const citations: Array<{ url: string; title?: string }> = [];
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
              const safeUrl = sanitizeHttpUrl(ann.url, '');
              if (safeUrl && !seen.has(safeUrl)) {
                seen.add(ann.url);
                seen.add(safeUrl);
                citations.push({ url: safeUrl, title: ann.title });
              }
            }
          }
        }
      }
    }
  }
  return citations;
}

function safeParseJson<T>(rawText: string | undefined): T | null {
  if (!rawText) return null;
  const trimmed = rawText.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    return null;
  }
}

function sanitizeHttpUrl(url: string | undefined, fallback: string): string {
  if (!url || typeof url !== 'string') return fallback;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function stripHtmlTags(raw: string | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

const MAX_HTML_BYTES = 2_500_000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_SINGLE_PDF_BYTES = 25 * 1024 * 1024;
const MAX_BUNDLE_PDF_BYTES = 35 * 1024 * 1024;
const MAX_RITUAL_DETAIL_CACHE = 80;

function safeString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

interface ParsedIsoDate {
  iso: string;
  yyyy: number;
  mm: number;
  dd: number;
  yyyyStr: string;
  mmStr: string;
  ddStr: string;
}

function parseValidIsoDate(val: unknown): ParsedIsoDate | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const yyyy = Number(match[1]);
  const mm = Number(match[2]);
  const dd = Number(match[3]);
  if (yyyy < 1970 || yyyy > 2100 || mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  const check = new Date(Date.UTC(yyyy, mm - 1, dd));
  if (
    check.getUTCFullYear() !== yyyy ||
    check.getUTCMonth() + 1 !== mm ||
    check.getUTCDate() !== dd
  ) {
    return null;
  }
  return {
    iso: trimmed,
    yyyy,
    mm,
    dd,
    yyyyStr: match[1],
    mmStr: match[2],
    ddStr: match[3],
  };
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !lower ||
    lower === 'localhost' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.localhost')
  ) {
    return true;
  }
  // IPv6 loopback, link-local, unique-local, mapped IPv4
  if (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('fe80:') ||
    lower.startsWith('::ffff:')
  ) {
    return true;
  }
  // IPv4 private / loopback / link-local / metadata / unspecified ranges
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  return false;
}

function toSafePublicUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    if (isBlockedHostname(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function sanitizePdfFilename(raw: string | undefined, fallback: string): string {
  return (
    (raw || fallback)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\.pdf$/i, '')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || fallback
  );
}

async function readLimitedBuffer(resp: Response, maxBytes: number): Promise<Buffer | null> {
  const lenHeader = Number(resp.headers.get('content-length') || '0');
  if (Number.isFinite(lenHeader) && lenHeader > maxBytes) {
    return null;
  }
  const ab = await resp.arrayBuffer();
  if (ab.byteLength > maxBytes) {
    return null;
  }
  return Buffer.from(ab);
}

function boundedCacheSet<K, V>(map: Map<K, V>, key: K, value: V, maxEntries: number): void {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

const MAX_RATE_LIMIT_BUCKETS = 500;
function createRateLimiter(maxRequests: number, windowMs: number): express.RequestHandler {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const now = Date.now();
    const rawIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = rawIp.slice(0, 64);
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      boundedCacheSet(buckets, key, { count: 1, resetAt: now + windowMs }, MAX_RATE_LIMIT_BUCKETS);
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'Demasiadas solicitudes seguidas. Intenta de nuevo en unos segundos.',
      });
      return;
    }
    existing.count += 1;
    next();
  };
}

function getSafeRequestId(req: express.Request): string {
  const incoming = req.header('x-request-id');
  if (incoming && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming)) {
    return incoming;
  }
  return randomUUID();
}

async function runSingleflight<T>(
  inFlight: Map<string, Promise<T>>,
  key: string,
  fn: () => Promise<T>
): Promise<T> {
  const existing = inFlight.get(key);
  if (existing) return existing;
  const task = fn().finally(() => {
    inFlight.delete(key);
  });
  boundedCacheSet(inFlight, key, task, 200);
  return task;
}

const ALLOWED_PROXY_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

async function fetchSafeLiturgiaPapalPdfBuffer(
  safePdfUrl: string,
  maxBytes: number,
  timeoutMs: number
): Promise<{ ok: true; buffer: Buffer } | { ok: false; reason: 'invalid' | 'redirect' | 'too_large' | 'upstream' }> {
  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Accept: 'application/pdf,*/*;q=0.8',
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    let targetUrl = safePdfUrl;
    let upstream: Response | null = null;
    let networkFailed = false;

    for (let hop = 0; hop <= 2; hop++) {
      try {
        upstream = await fetch(targetUrl, {
          headers,
          redirect: 'manual',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        networkFailed = true;
        break;
      }

      if (upstream.status >= 300 && upstream.status < 400) {
        if (hop === 2) return { ok: false, reason: 'redirect' };
        const loc = upstream.headers.get('location');
        if (!loc) return { ok: false, reason: 'redirect' };
        let resolved: string;
        try {
          resolved = new URL(loc, targetUrl).toString();
        } catch {
          return { ok: false, reason: 'redirect' };
        }
        const nextSafe = isSafeLiturgiaPapalPdfUrl(resolved);
        if (!nextSafe) return { ok: false, reason: 'redirect' };
        targetUrl = nextSafe;
        continue;
      }
      break;
    }

    if (networkFailed || (upstream && upstream.status >= 500)) {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 250));
        continue;
      }
      return { ok: false, reason: 'upstream' };
    }

    if (!upstream || !upstream.ok) {
      return { ok: false, reason: 'upstream' };
    }

    const buffer = await readLimitedBuffer(upstream, maxBytes);
    if (!buffer) {
      return { ok: false, reason: 'too_large' };
    }

    const hasPdfMagic = buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    if (!hasPdfMagic) {
      return { ok: false, reason: 'invalid' };
    }

    return { ok: true, buffer };
  }

  return { ok: false, reason: 'upstream' };
}

interface RawMuseumArtwork {
  id: string;
  imageUrl: string;
  title: string;
  artist: string;
  museum: string;
  year: string;
  medium: string;
  description: string;
  sourceUrl: string;
}

function buildSacredSearchThemes(
  date: string,
  season: string,
  celebrationTitle: string,
  weekdayName: string
): string[] {
  const lowerTitle = celebrationTitle.toLowerCase();
  const mmdd = date.slice(5, 10);

  if (mmdd === '12-12' || mmdd === '12-09' || lowerTitle.includes('guadalupe')) {
    return ['Virgin of Guadalupe', 'Virgin Mary Immaculate', 'Madonna and Child'];
  }
  if (lowerTitle.includes('josé') || mmdd === '03-19') {
    return ['Saint Joseph', 'Holy Family', 'Rest on the Flight into Egypt'];
  }
  if (lowerTitle.includes('anunciación') || lowerTitle.includes('inmaculada')) {
    return ['Annunciation Virgin Mary', 'Immaculate Conception', 'Visitation'];
  }
  if (mmdd === '12-25' || mmdd === '01-06' || season === 'Navidad') {
    return ['Nativity Adoration Shepherds', 'Adoration of the Magi', 'Madonna and Child'];
  }
  if (season === 'Semana Santa' || season === 'Cuaresma' || lowerTitle.includes('mártir')) {
    return ['Crucifixion', 'Agony in the Garden', 'Lamentation', 'Ecce Homo', 'Deposition'];
  }
  if (season === 'Pascua') {
    return ['Resurrection Christ', 'Supper at Emmaus', 'Ascension Christ', 'Pentecost'];
  }
  if (season === 'Adviento') {
    return ['Annunciation', 'Virgin and Child', 'Visitation', 'John the Baptist', 'Prophet Isaiah'];
  }

  const ordinaryByDay: Record<string, string[]> = {
    Domingo: ['Resurrection Christ', 'Transfiguration', 'Last Supper', 'Christ Pantocrator'],
    Lunes: ['Saint Francis', 'Saint Jerome', 'Saint Augustine', 'Saint Dominic'],
    Martes: ['Annunciation', 'Good Shepherd', 'Baptism of Christ'],
    Miércoles: ['Holy Family', 'Saint Joseph', 'Flight into Egypt'],
    Jueves: ['Last Supper', 'Supper at Emmaus', 'Adoration Eucharist'],
    Viernes: ['Crucifixion', 'Agony in the Garden', 'Pieta'],
    Sábado: ['Madonna and Child', 'Coronation of the Virgin', 'Assumption of Mary'],
  };

  return ordinaryByDay[weekdayName] ?? [
    'Madonna and Child',
    'Saint',
    'Annunciation',
    'Crucifixion',
    'Last Supper',
  ];
}

async function fetchArticCandidates(query: string, page: number): Promise<RawMuseumArtwork[]> {
  try {
    const url = `https://api.artic.edu/api/v1/artworks/search?q=${encodeURIComponent(
      query
    )}&query[term][is_public_domain]=true&fields=id,title,artist_display,date_display,medium_display,artwork_type_title,image_id&page=${page}&limit=20`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Array<{
        id: number;
        title?: string;
        artist_display?: string;
        date_display?: string;
        medium_display?: string;
        artwork_type_title?: string;
        image_id?: string;
      }>;
    };
    return (json.data ?? [])
      .filter(
        (item) =>
          Boolean(item.image_id) &&
          /paint|tempera|oil|fresco|altar/i.test(
            `${item.artwork_type_title || ''} ${item.medium_display || ''}`
          )
      )
      .map((item) => {
        const remoteIiif = `https://www.artic.edu/iiif/2/${item.image_id}/full/843,/0/default.jpg`;
        return {
          id: `artic-${item.id}`,
          imageUrl: `/api/artwork/image?url=${encodeURIComponent(remoteIiif)}`,
          title: item.title || 'Obra de arte sacro',
          artist: item.artist_display || 'Maestro europeo / escuela histórica',
          museum: 'Art Institute of Chicago',
          year: item.date_display || 'Colección histórica',
          medium: item.medium_display || 'Pintura sacra',
          description: `${item.title || 'Obra'} (${item.date_display || 'colección histórica'}) conservada en el Art Institute of Chicago.`,
          sourceUrl: `https://www.artic.edu/artworks/${item.id}`,
        };
      });
  } catch {
    return [];
  }
}

async function fetchVamCandidates(query: string, page: number): Promise<RawMuseumArtwork[]> {
  try {
    const url = `https://api.vam.ac.uk/v2/objects/search?q=${encodeURIComponent(
      query
    )}&images_exist=1&kw_object_type=Painting&page=${page}&page_size=15`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      records?: Array<{
        systemNumber?: string;
        _primaryTitle?: string;
        _primaryMaker?: { name?: string };
        _primaryDate?: string;
        _primaryPlace?: string;
        objectType?: string;
        _images?: {
          _iiif_image_base_url?: string;
          _primary_thumbnail?: string;
        };
      }>;
    };

    return (json.records ?? [])
      .filter((item) => {
        if (!(item._images?._iiif_image_base_url || item._images?._primary_thumbnail)) return false;
        const metaText = `${item._primaryTitle || ''} ${item._primaryMaker?.name || ''} ${item._primaryPlace || ''} ${item.objectType || ''}`;
        if (
          /India|Iran|Persia|Mughal|Deccan|Rajput|Islamic|Hindu|Buddha|China|Japan|Ramayana|Krishna|Shiva|Shah|Sultan|Akbar|Portrait of a Man|Landscape|Still Life/i.test(
            metaText
          )
        ) {
          return false;
        }
        return /Virgin|Madonna|Christ|Jesus|Saint|Annunciation|Nativity|Crucifixion|Resurrection|Apostle|Baptist|Mary|Holy Family|Angels|Ecce Homo|Pieta|Supper|Gospel|Biblical/i.test(
          metaText
        );
      })
      .map((item, idx) => {
        const base = item._images?._iiif_image_base_url;
        const imageUrl = base
          ? `${base.replace(/\/$/, '')}/full/!900,1200/0/default.jpg`
          : item._images!._primary_thumbnail!;
        const title = item._primaryTitle || 'Obra de arte eclesial';
        return {
          id: `vam-${item.systemNumber || idx}`,
          imageUrl,
          title,
          artist: item._primaryMaker?.name || 'Maestro europeo',
          museum: 'Victoria and Albert Museum, Londres',
          year: item._primaryDate || 'Colección histórica',
          medium: item.objectType || 'Pintura histórica',
          description: `${title} (${item._primaryDate || 'colección permanente'}), conservada en el Victoria and Albert Museum de Londres.`,
          sourceUrl: item.systemNumber
            ? `https://collections.vam.ac.uk/item/${item.systemNumber}`
            : 'https://collections.vam.ac.uk/',
        };
      });
  } catch {
    return [];
  }
}

async function fetchClevelandCandidates(query: string, skip: number): Promise<RawMuseumArtwork[]> {
  try {
    const url = `https://openaccess-api.clevelandart.org/api/artworks/?q=${encodeURIComponent(
      query
    )}&has_image=1&cc0=1&type=Painting&limit=20&skip=${skip}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Array<{
        id: number;
        title?: string;
        creators?: Array<{ description?: string }>;
        creation_date?: string;
        technique?: string;
        tombstone?: string;
        url?: string;
        images?: { web?: { url?: string } };
      }>;
    };
    return (json.data ?? [])
      .filter((item) => Boolean(item.images?.web?.url))
      .map((item) => ({
        id: `cma-${item.id}`,
        imageUrl: item.images!.web!.url!,
        title: item.title || 'Obra de arte sacro',
        artist: item.creators?.[0]?.description || 'Escuela clásica',
        museum: 'Cleveland Museum of Art',
        year: item.creation_date || 'Colección permanente',
        medium: item.technique || 'Pintura sobre tabla o lienzo',
        description: item.tombstone || `${item.title || 'Obra'} en Cleveland Museum of Art.`,
        sourceUrl: sanitizeHttpUrl(item.url, 'https://www.clevelandart.org/art/collection/search'),
      }));
  } catch {
    return [];
  }
}

async function fetchWikimediaSacredCandidates(query: string): Promise<RawMuseumArtwork[]> {
  try {
    const searchQuery = `filetype:bitmap "${query}" (oil OR tempera OR fresco OR altarpiece OR painting) -garden -exterior -building -aerial -panorama`;
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
      searchQuery
    )}&gsrlimit=15&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=900&format=json`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'SeminaristaAlDia/1.0 (https://vaticannews.va)' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            pageid: number;
            title?: string;
            imageinfo?: Array<{
              thumburl?: string;
              url?: string;
              descriptionurl?: string;
              extmetadata?: {
                Artist?: { value?: string };
                DateTimeOriginal?: { value?: string };
                Medium?: { value?: string };
                ImageDescription?: { value?: string };
                Credit?: { value?: string };
                Categories?: { value?: string };
              };
            }>;
          }
        >;
      };
    };

    const pages = Object.values(json.query?.pages ?? {});
    return pages
      .filter((p) => {
        const info = p.imageinfo?.[0];
        const title = p.title || '';
        const meta = info?.extmetadata ?? {};
        const combinedMeta = `${title} ${stripHtmlTags(meta.Medium?.value)} ${stripHtmlTags(meta.ImageDescription?.value)} ${stripHtmlTags(meta.Categories?.value)}`;
        if (!(info?.thumburl || info?.url)) return false;
        if (
          /garden|aerial|panorama|exterior|facade|wing|square|courtyard|street|map|flag|logo|plaque|entrance/i.test(
            title
          )
        ) {
          return false;
        }
        return /paint|oil|tempera|fresco|canvas|panel|altarpiece|óleo|retablo|cuadro|pintura/i.test(
          combinedMeta
        );
      })
      .map((p) => {
        const info = p.imageinfo![0];
        const meta = info.extmetadata ?? {};
        const cleanTitle = (p.title || '')
          .replace(/^File:/i, '')
          .replace(/\.[a-z0-9]+$/i, '')
          .replace(/_/g, ' ');
        return {
          id: `wiki-${p.pageid}`,
          imageUrl: info.thumburl || info.url!,
          title: cleanTitle || 'Obra de arte eclesial',
          artist: stripHtmlTags(meta.Artist?.value) || 'Autor sacro clásico',
          museum: stripHtmlTags(meta.Credit?.value) || 'Wikimedia Commons / Acervo Eclesial',
          year: stripHtmlTags(meta.DateTimeOriginal?.value) || 'Colección histórica',
          medium: stripHtmlTags(meta.Medium?.value) || 'Pintura sacra clásica',
          description:
            stripHtmlTags(meta.ImageDescription?.value) ||
            `${cleanTitle} en acervo histórico museográfico.`,
          sourceUrl: sanitizeHttpUrl(
            info.descriptionurl,
            'https://commons.wikimedia.org/wiki/Category:Christian_paintings'
          ),
        };
      });
  } catch {
    return [];
  }
}

async function fetchSdcasonCandidates(query: string): Promise<RawMuseumArtwork[]> {
  try {
    const res = await fetch('https://sdcason.com/rss/', {
      headers: { 'User-Agent': 'VerbumDaily/1.0' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = parseRssFeed(xml, 35);
    const terms = query
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 3);

    const mapped: RawMuseumArtwork[] = items
      .filter((item) => Boolean(item.imageUrl))
      .map((item, idx) => ({
        id: `sdcason-${idx}`,
        imageUrl: item.imageUrl!,
        title: item.title,
        artist: 'Galería de Arte Sacro Católico (S.D. Cason)',
        museum: 'Catholic Sacred Art Archive (sdcason.com)',
        year: 'Tradición cristiana clásica',
        medium: 'Pintura eclesial curada',
        description:
          item.summary || `${item.title} en la colección sacra de sdcason.com.`,
        sourceUrl: item.link,
      }));

    if (terms.length === 0) return mapped;
    const matching = mapped.filter((m) =>
      terms.some((t) => `${m.title} ${m.description}`.toLowerCase().includes(t))
    );
    return matching.length > 0 ? [...matching, ...mapped.slice(0, 5)] : mapped;
  } catch {
    return [];
  }
}

async function fetchCatholicLibraryCandidates(seed: number): Promise<RawMuseumArtwork[]> {
  try {
    const rootRes = await fetch(
      'https://catholiclibrary.org/art/nano_photos_provider2/nano_photos_provider2.php?albumID=0',
      {
        headers: { 'User-Agent': 'VerbumDaily/1.0' },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!rootRes.ok) return [];
    const rootJson = (await rootRes.json()) as {
      album_content?: Array<{ id?: string; title?: string; kind?: string }>;
    };
    const albums = (rootJson.album_content ?? []).filter((a) => a.id && a.kind === 'album');
    if (albums.length === 0) return [];

    const firstAlbum = albums[seed % albums.length];
    const secondAlbum = albums[(seed + 3) % albums.length];
    const selectedAlbums =
      firstAlbum.id === secondAlbum.id ? [firstAlbum] : [firstAlbum, secondAlbum];

    const albumResults = await Promise.all(
      selectedAlbums.map(async (album) => {
        try {
          const albRes = await fetch(
            `https://catholiclibrary.org/art/nano_photos_provider2/nano_photos_provider2.php?albumID=${encodeURIComponent(
              album.id!
            )}`,
            {
              headers: { 'User-Agent': 'VerbumDaily/1.0' },
              signal: AbortSignal.timeout(4500),
            }
          );
          if (!albRes.ok) return [];
          const albJson = (await albRes.json()) as {
            album_content?: Array<{ src?: string; title?: string; kind?: string }>;
          };
          const cleanAlbumName = decodeHtmlEntities(album.title || album.id || 'Colección Sacra').replace(
            /_/g,
            ' '
          );
          return (albJson.album_content ?? [])
            .filter((item) => item.kind === 'image' && item.src)
            .slice(0, 12)
            .map((item, idx) => {
              const decodedSrc = decodeURIComponent(item.src!)
                .replace(/^thumbnails\//i, '')
                .replace(/^\//, '');
              const fullUrl = `https://catholiclibrary.org/art/4k/${decodedSrc
                .split('/')
                .map((seg) => encodeURIComponent(seg))
                .join('/')}`;
              const rawTitle = decodeHtmlEntities(item.title || 'Obra eclesial');
              const artistPart = /ⵞ([^ⴲ]+)ⴲ/.exec(rawTitle)?.[1]?.replace(/_/g, ' ').trim();
              const cleanTitle = rawTitle.replace(/ⵞ[^ⴲ]*ⴲ/g, '').trim() || cleanAlbumName;
              return {
                id: `cathlib-${album.id}-${idx}`,
                imageUrl: fullUrl,
                title: cleanTitle,
                artist: artistPart || 'Maestro sacro clásico',
                museum: `Catholic Library Sacred Art · ${cleanAlbumName}`,
                year: 'Acervo histórico cristiano',
                medium: 'Pintura sacra de dominio público',
                description: `${cleanTitle} perteneciente al catálogo iconográfico "${cleanAlbumName}" en Catholic Library.`,
                sourceUrl: 'https://catholiclibrary.org/art/',
              } as RawMuseumArtwork;
            });
        } catch {
          return [];
        }
      })
    );

    return albumResults.flat();
  } catch {
    return [];
  }
}

async function fetchSaintWikimediaPortrait(
  saintName: string
): Promise<{ imageUrl: string; imageCaption: string } | null> {
  try {
    const cleanName = saintName
      .replace(/^(San|Santa|Santos|Beato|Beata|Beatos|Nuestra Señora de)\s+/i, '')
      .replace(/\(.*\)/g, '')
      .trim();
    if (!cleanName || cleanName.length < 3) return null;

    const searchQuery = `filetype:bitmap "${cleanName}" (saint OR santa OR santo OR painting OR icon OR fresco OR portrait) -map -plaque -aerial -facade -exterior -flag`;
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
      searchQuery
    )}&gsrlimit=8&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=800&format=json`;

    const res = await fetch(url, {
      headers: { 'User-Agent': 'VerbumDaily/1.0 (https://vaticannews.va)' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{
              thumburl?: string;
              url?: string;
              extmetadata?: { ImageDescription?: { value?: string } };
            }>;
          }
        >;
      };
    };

    const pages = Object.values(json.query?.pages ?? {});
    for (const page of pages) {
      const title = page.title || '';
      const info = page.imageinfo?.[0];
      const imgUrl = info?.thumburl || info?.url;
      if (!imgUrl) continue;
      if (/map|plaque|aerial|facade|exterior|flag|logo|coat_of_arms|signature|chart/i.test(title)) {
        continue;
      }
      const desc = stripHtmlTags(info?.extmetadata?.ImageDescription?.value);
      return {
        imageUrl: imgUrl,
        imageCaption: desc ? `${saintName} — ${desc.slice(0, 120)}` : `${saintName} (iconografía histórica)`,
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchSafePageHtml(
  url: string,
  timeoutMs = 5500
): Promise<{ ok: boolean; finalUrl: string; html: string }> {
  const safeInitial = toSafePublicUrl(url);
  if (!safeInitial) return { ok: false, finalUrl: url, html: '' };

  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    let targetUrl = safeInitial;
    try {
      let resp: Response | null = null;
      for (let hop = 0; hop <= 2; hop++) {
        resp = await fetch(targetUrl, {
          headers,
          redirect: 'manual',
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (resp.status >= 300 && resp.status < 400) {
          if (hop === 2) return { ok: false, finalUrl: targetUrl, html: '' };
          const loc = resp.headers.get('location');
          if (!loc) return { ok: false, finalUrl: targetUrl, html: '' };
          const nextUrl = toSafePublicUrl(new URL(loc, targetUrl).toString());
          if (!nextUrl) return { ok: false, finalUrl: targetUrl, html: '' };
          targetUrl = nextUrl;
          continue;
        }
        break;
      }

      if (resp && resp.status >= 500 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 200));
        continue;
      }
      if (!resp || !resp.ok) return { ok: false, finalUrl: targetUrl, html: '' };
      const buf = await readLimitedBuffer(resp, MAX_HTML_BYTES);
      if (!buf) return { ok: false, finalUrl: targetUrl, html: '' };
      return { ok: true, finalUrl: targetUrl, html: buf.toString('utf8') };
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 200));
        continue;
      }
      return { ok: false, finalUrl: url, html: '' };
    }
  }
  return { ok: false, finalUrl: url, html: '' };
}

function translateCommonMuseumTermsToSpanish(text: string): string {
  return text
    .replace(/\bto the Virgin and Child\b/gi, 'a la Virgen con el Niño')
    .replace(/\bwith the Virgin and Child\b/gi, 'con la Virgen y el Niño')
    .replace(/\bSaints Presenting a Devout Woman\b/gi, 'Santos presentando a una mujer devota')
    .replace(/\bOil on canvas\b/gi, 'Óleo sobre lienzo')
    .replace(/\bOil on panel\b/gi, 'Óleo sobre tabla')
    .replace(/\bOil on wood(?: panel)?\b/gi, 'Óleo sobre tabla')
    .replace(/\bTempera and gold on wood panel\b/gi, 'Temple y oro sobre tabla')
    .replace(/\bTempera on panel\b/gi, 'Temple sobre tabla')
    .replace(/\bTempera on wood\b/gi, 'Temple sobre madera')
    .replace(/\bFresco\b/gi, 'Pintura al fresco')
    .replace(/\bPainting\b/gi, 'Pintura sacra')
    .replace(/\bVirgin and Child with Angels\b/gi, 'La Virgen con el Niño y ángeles')
    .replace(/\bVirgin and Child with Saints\b/gi, 'La Virgen con el Niño y santos')
    .replace(/\bVirgin and Child\b/gi, 'La Virgen con el Niño')
    .replace(/\bThe Annunciation\b/gi, 'La Anunciación')
    .replace(/\bThe Crucifixion\b/gi, 'La Crucifixión')
    .replace(/\bThe Resurrection\b/gi, 'La Resurrección')
    .replace(/\bThe Nativity\b/gi, 'La Natividad')
    .replace(/\bThe Holy Family\b/gi, 'La Sagrada Familia')
    .replace(/\bThe Last Supper\b/gi, 'La Última Cena');
}

export function createApiApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  app.use((req, res, next) => {
    const startMs = Date.now();
    const requestId = getSafeRequestId(req);
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    const origWriteHead = res.writeHead.bind(res);
    res.writeHead = ((...args: Parameters<typeof res.writeHead>) => {
      if (!res.headersSent) {
        const dur = Math.max(0, Date.now() - startMs);
        res.setHeader('Server-Timing', `app;dur=${dur}`);
      }
      return origWriteHead(...args);
    }) as typeof res.writeHead;
    next();
  });

  const apiGeneralLimiter = createRateLimiter(120, 60_000);
  const aiRouteLimiter = createRateLimiter(25, 60_000);
  const proxyRouteLimiter = createRateLimiter(60, 60_000);

  let newsCache: {
    expiresAt: number;
    payload: { items: NewsItem[]; citations: Array<{ url: string; title: string }> };
  } | null = null;
  const readingsCache = new Map<string, { expiresAt: number; payload: unknown }>();
  const liturgyHourCache = new Map<string, { expiresAt: number; payload: unknown }>();
  const santoralCache = new Map<string, { expiresAt: number; payload: unknown }>();
  const angelusCache = new Map<string, { expiresAt: number; payload: unknown }>();
  const artworkCache = new Map<string, { expiresAt: number; payload: unknown }>();

  const inFlightReadings = new Map<string, Promise<{ status: number; payload: unknown }>>();
  const inFlightLiturgy = new Map<string, Promise<{ status: number; payload: unknown }>>();
  const inFlightSantoral = new Map<string, Promise<{ status: number; payload: unknown }>>();

  function createDeferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => {
      resolve = r;
    });
    return { promise, resolve };
  }

  const READINGS_CACHE_TTL_MS = 2 * 60 * 1000;
  const LITURGY_CACHE_TTL_MS = 2 * 60 * 1000;
  const SANTORAL_CACHE_TTL_MS = 10 * 60 * 1000;
  const ANGELUS_CACHE_TTL_MS = 5 * 60 * 1000;
  const ARTWORK_CACHE_TTL_MS = 30 * 60 * 1000;
  const NEWS_CACHE_TTL_MS = 2 * 60 * 1000;
  const RITUAL_DETAIL_CACHE_TTL_MS = 10 * 60 * 1000;

  const router = express.Router();
  router.use(apiGeneralLimiter);
  router.use((_req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      status: 'ok',
      hasGeminiKey: Boolean(getAiClient()),
      uptimeSec: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  // Grounded live daily liturgy & CEM euchology inquiry
  router.post('/liturgy/ground', aiRouteLimiter, async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'No hay una clave de Gemini configurada en el servidor (GEMINI_API_KEY) para consultar fuentes en vivo.',
      });
      return;
    }

    const parsedDate = parseValidIsoDate(req.body?.date);
    if (!parsedDate) {
      res.status(400).json({ error: 'Debes indicar una fecha litúrgica válida (YYYY-MM-DD).' });
      return;
    }
    const celebrationTitle = safeString(req.body?.celebrationTitle, 200);
    const hour = safeString(req.body?.hour, 40) || 'Laudes';
    const season = safeString(req.body?.season, 80);

    try {
      const prompt = [
        `Consulta fuentes católicas oficiales en español para la fecha ${parsedDate.iso} (${celebrationTitle}, tiempo: ${season}).`,
        `Revisa especialmente el calendario litúrgico de la Conferencia del Episcopado Mexicano (CEM), las lecturas del día (vaticannews.va, dominicos.org, arquidiocesisgdl.org) y la Liturgia de las Horas (${hour}).`,
        `Entrega un resumen pastoral estructurado en español (sin reproducir libros litúrgicos completos protegidos, solo citas bíblicas exactas, síntesis temática, sugerencia de eucología CEM, antífona clave y 2 jaculatorias inspiradas en la oración del día).`,
      ].join(' ');

      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: prompt,
          tools: [{ type: 'google_search' }],
          store: false,
        }),
        18000
      );

      if (!interaction) {
        res.status(504).json({ error: 'Tiempo de espera agotado al consultar fuentes litúrgicas.' });
        return;
      }

      const sources = extractUrlCitations(
        interaction as Parameters<typeof extractUrlCitations>[0]
      );

      res.json({
        summary: interaction.output_text ?? '',
        sources,
      });
    } catch (err) {
      console.error('[api/liturgy/ground]', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Error al consultar la liturgia con fuentes en vivo.' });
    }
  });

  // Live Liturgia de las Horas synchronization from selected source (GitHub first, Blogspot, USCCB)
  router.post('/liturgy/source-live', async (req, res) => {
    const parsedDate = parseValidIsoDate(req.body?.date);
    if (!parsedDate) {
      res.status(400).json({ error: 'Formato de fecha inválido (esperado YYYY-MM-DD).' });
      return;
    }
    const rawDate = parsedDate.iso;
    const dateMatch = [parsedDate.iso, parsedDate.yyyyStr, parsedDate.mmStr, parsedDate.ddStr];

    const rawHour = req.body?.hour;
    const hour: CanonicalHour =
      rawHour === 'oficio' ||
      rawHour === 'laudes' ||
      rawHour === 'intermedia' ||
      rawHour === 'visperas' ||
      rawHour === 'completas'
        ? rawHour
        : 'laudes';

    const rawSubHour = req.body?.subHour;
    const subHour: IntermediaSubHour =
      rawSubHour === 'tercia' || rawSubHour === 'nona' ? rawSubHour : 'sexta';

    const rawSourceId = req.body?.sourceId;
    const sourceId: LiturgySourceId =
      rawSourceId === 'oracion_horas' || rawSourceId === 'usccb' ? rawSourceId : 'github';
    const forceRefresh = req.body?.force === true;
    const liturgyCacheKey = `${rawDate}|${hour}|${subHour}|${sourceId}`;
    if (!forceRefresh) {
      const cached = liturgyHourCache.get(liturgyCacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader('X-Cache', 'HIT');
        res.json(cached.payload);
        return;
      }
    }
    res.setHeader('X-Cache', forceRefresh ? 'BYPASS' : 'MISS');

    if (!forceRefresh) {
      const existing = inFlightLiturgy.get(liturgyCacheKey);
      if (existing) {
        const shared = await existing;
        res.setHeader('X-Cache', 'COALESCED');
        res.status(shared.status).json(shared.payload);
        return;
      }
    }
    const liturgyDeferred = createDeferred<{ status: number; payload: unknown }>();
    let liturgySettled = false;
    const settleLiturgy = (status: number, payload: unknown) => {
      if (!liturgySettled) {
        liturgySettled = true;
        inFlightLiturgy.delete(liturgyCacheKey);
        liturgyDeferred.resolve({ status, payload });
      }
    };
    if (!forceRefresh) {
      boundedCacheSet(inFlightLiturgy, liturgyCacheKey, liturgyDeferred.promise, 120);
    }

    const sendLiturgyJson = (payload: unknown) => {
      boundedCacheSet(
        liturgyHourCache,
        liturgyCacheKey,
        { expiresAt: Date.now() + LITURGY_CACHE_TTL_MS, payload },
        150
      );
      settleLiturgy(200, payload);
      res.json(payload);
    };

    const ddNum = parsedDate.dd;
    const mmNum = parsedDate.mm;
    const MONTHS_ES = [
      'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
      'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
    ];
    const targetMonthName = MONTHS_ES[Math.max(0, Math.min(11, mmNum - 1))];

    const fetchDecodedHtml = async (url: string, timeoutMs = 10000): Promise<{ ok: boolean; html: string }> => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const resp = await fetch(url, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
              Accept: 'text/html,application/xhtml+xml,application/json',
              'Accept-Language': 'es-ES,es;q=0.9',
            },
            signal: AbortSignal.timeout(timeoutMs),
          });
          if (resp.status >= 500 && attempt === 0) continue;
          if (!resp.ok) return { ok: false, html: '' };
          const buf = await resp.arrayBuffer();
          return { ok: true, html: decodeResponseBuffer(buf, resp.headers.get('content-type')) };
        } catch {
          if (attempt === 1) return { ok: false, html: '' };
        }
      }
      return { ok: false, html: '' };
    };

    const fetchGitHub = async () => {
      const url = buildGitHubLiturgyHourUrl(rawDate, hour, subHour);
      const page = await fetchDecodedHtml(url, 10000);
      if (!page.ok || !page.html) return null;
      return parseGitHubLiturgyHtml(page.html, rawDate, hour, url);
    };

    const fetchBlogspot = async () => {
      try {
        const feedResp = await fetch(
          'https://oraciondelashoras.blogspot.com/feeds/posts/default?max-results=40&alt=json',
          { signal: AbortSignal.timeout(6500) }
        );
        if (!feedResp.ok) return null;
        const feedJson = (await feedResp.json()) as {
          feed?: {
            entry?: Array<{
              title?: { $t?: string };
              published?: { $t?: string };
              link?: Array<{ rel?: string; href?: string }>;
            }>;
          };
        };
        const entries = feedJson.feed?.entry ?? [];
        const dayNeedle = new RegExp(`\\b0?${ddNum}\\s+DE\\s+${targetMonthName}\\b`, 'i');
        const matched = entries.find((e) => {
          const title = e.title?.$t ?? '';
          const pub = e.published?.$t ?? '';
          const postHref = e.link?.find((l) => l.rel === 'alternate')?.href ?? '';
          if (!dayNeedle.test(title)) return false;
          if (!pub) return true;
          if (pub.startsWith(dateMatch[1])) return true;
          return postHref.includes(`/${dateMatch[1]}/`);
        });
        if (!matched) return null;
        const postUrl = matched.link?.find((l) => l.rel === 'alternate')?.href;
        if (!postUrl || !/^https:\/\/oraciondelashoras\.blogspot\.com\//i.test(postUrl)) return null;
        const postPage = await fetchDecodedHtml(postUrl, 7500);
        if (!postPage.ok || !postPage.html) return null;
        return parseOracionHorasPostHtml(postPage.html, rawDate, hour, postUrl, matched.title?.$t);
      } catch {
        return null;
      }
    };

    try {
      if (sourceId === 'github') {
        const gh = await fetchGitHub();
        if (gh) {
          sendLiturgyJson(gh);
          return;
        }
        const ghNotFoundBody = {
          error: `No se encontró la hora ${hour} del ${rawDate} en Liturgia de las Horas (GitHub).`,
        };
        settleLiturgy(404, ghNotFoundBody);
        res.status(404).json(ghNotFoundBody);
        return;
      }

      if (sourceId === 'oracion_horas') {
        const blog = await fetchBlogspot();
        if (blog) {
          sendLiturgyJson(blog);
          return;
        }
        const ghFallback = await fetchGitHub();
        if (ghFallback) {
          sendLiturgyJson({
            ...ghFallback,
            sourceId: 'oracion_horas',
            sourceName: 'Oración de las Horas (complementado con GitHub)',
            sourceSyncNote: `Oración de las Horas solo conserva entradas recientes en su feed público; se muestra la hora del ${rawDate} desde Liturgia de las Horas (GitHub).`,
          });
          return;
        }
        const blogNotFoundBody = {
          error: `No se encontró la entrada del ${rawDate} en Oración de las Horas.`,
        };
        settleLiturgy(404, blogNotFoundBody);
        res.status(404).json(blogNotFoundBody);
        return;
      }

      // USCCB hosts official rubrics & guidance in Spanish rather than full daily hour text
      const ghSupplement = await fetchGitHub();
      if (ghSupplement) {
        sendLiturgyJson({
          ...ghSupplement,
          sourceId: 'usccb',
          sourceName: 'USCCB — Guía pastoral (texto del día vía GitHub)',
          sourceUrl: 'https://www.usccb.org/es/prayer-and-worship/liturgy-of-the-hours',
          sourceSyncNote:
            'El portal de la USCCB ofrece la guía pastoral, rúbricas y enlaces editoriales en español; el texto completo de la hora se complementa desde Liturgia de las Horas (GitHub).',
        });
        return;
      }

      const notFoundBody = {
        error: 'El portal de la USCCB no publica directamente el texto completo diario; consulta el enlace oficial.',
      };
      settleLiturgy(404, notFoundBody);
      res.status(404).json(notFoundBody);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Error al sincronizar la Liturgia de las Horas.';
      const errBody = { error: message };
      settleLiturgy(502, errBody);
      res.status(502).json(errBody);
    } finally {
      settleLiturgy(502, { error: 'Error al sincronizar la Liturgia de las Horas.' });
    }
  });

  // Real live HTML synchronization for daily readings from selected Catholic source
  router.post('/readings/live', async (req, res) => {
    const parsedDate = parseValidIsoDate(req.body?.date);
    if (!parsedDate) {
      res.status(400).json({ error: 'Formato de fecha inválido (esperado YYYY-MM-DD).' });
      return;
    }
    const rawDate = parsedDate.iso;

    const rawSourceId = req.body?.sourceId;
    const sourceId: ReadingsSourceId =
      rawSourceId === 'dominicos' ||
      rawSourceId === 'arquidiocesis_gdl' ||
      rawSourceId === 'cem_appostolica'
        ? rawSourceId
        : 'vatican_news';
    const forceRefresh = req.body?.force === true;
    const readingsCacheKey = `${rawDate}|${sourceId}`;
    if (!forceRefresh) {
      const cached = readingsCache.get(readingsCacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader('X-Cache', 'HIT');
        res.json(cached.payload);
        return;
      }
    }
    res.setHeader('X-Cache', forceRefresh ? 'BYPASS' : 'MISS');

    if (!forceRefresh) {
      const existing = inFlightReadings.get(readingsCacheKey);
      if (existing) {
        const shared = await existing;
        res.setHeader('X-Cache', 'COALESCED');
        res.status(shared.status).json(shared.payload);
        return;
      }
    }
    const readingsDeferred = createDeferred<{ status: number; payload: unknown }>();
    let readingsSettled = false;
    const settleReadings = (status: number, payload: unknown) => {
      if (!readingsSettled) {
        readingsSettled = true;
        inFlightReadings.delete(readingsCacheKey);
        readingsDeferred.resolve({ status, payload });
      }
    };
    if (!forceRefresh) {
      boundedCacheSet(inFlightReadings, readingsCacheKey, readingsDeferred.promise, 120);
    }

    const sendReadingsJson = (payload: unknown) => {
      boundedCacheSet(
        readingsCache,
        readingsCacheKey,
        { expiresAt: Date.now() + READINGS_CACHE_TTL_MS, payload },
        120
      );
      settleReadings(200, payload);
      res.json(payload);
    };

    const normalizeBookChapter = (cite?: string): string => {
      if (!cite) return '';
      const clean = cite
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\b(del|de la|de los|santo|evangelio|segun|san|libro|profeta|carta|apostol|pablo|a los|primera|segunda|primero|segundo)\b/g, ' ')
        .replace(/\b1\s*samuel\b/g, '1sm')
        .replace(/\b2\s*samuel\b/g, '2sm')
        .replace(/\b(lucas|lc)\b/g, 'lc')
        .replace(/\b(mateo|mt)\b/g, 'mt')
        .replace(/\b(marcos|mc)\b/g, 'mc')
        .replace(/\b(juan|jn)\b/g, 'jn')
        .replace(/\b(malaquias|mal)\b/g, 'mal')
        .replace(/\b(isaias|is)\b/g, 'is')
        .replace(/\b(hechos|hch)\b/g, 'hch')
        .replace(/\b(romanos|rm|rom)\b/g, 'rm')
        .replace(/\b(efesios|ef)\b/g, 'ef')
        .replace(/\b(eclesiastico|siracida|eclo)\b/g, 'eclo')
        .replace(/[^a-z0-9,]+/g, ' ')
        .trim();
      const m = /([a-z0-9]+)\s+(\d+)\s*,/.exec(clean);
      return m ? `${m[1]}:${m[2]}` : '';
    };

    const matchesSameLiturgy = (
      a: { primeraLectura?: { citation?: string }; evangelio?: { citation?: string } },
      b: { primeraLectura?: { citation?: string }; evangelio?: { citation?: string } }
    ): boolean => {
      const aG = normalizeBookChapter(a.evangelio?.citation);
      const bG = normalizeBookChapter(b.evangelio?.citation);
      if (aG && bG && aG === bG) return true;
      const aF = normalizeBookChapter(a.primeraLectura?.citation);
      const bF = normalizeBookChapter(b.primeraLectura?.citation);
      return Boolean(aF && bF && aF === bF);
    };

    const yyyy = parsedDate.yyyyStr;
    const mm = parsedDate.mmStr;
    const dd = parsedDate.ddStr;
    const monthNum = parsedDate.mm;
    const dayNum = parsedDate.dd;

    const fetchPage = async (url: string): Promise<{ ok: boolean; finalUrl: string; html: string }> => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const resp = await fetch(url, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
              Accept: 'text/html,application/xhtml+xml',
              'Accept-Language': 'es-ES,es;q=0.9',
            },
            signal: AbortSignal.timeout(7000),
          });
          if (resp.status >= 500 && attempt === 0) continue;
          if (!resp.ok) return { ok: false, finalUrl: url, html: '' };
          return { ok: true, finalUrl: resp.url || url, html: await resp.text() };
        } catch {
          if (attempt === 1) return { ok: false, finalUrl: url, html: '' };
        }
      }
      return { ok: false, finalUrl: url, html: '' };
    };

    const vnUrl = `https://www.vaticannews.va/es/evangelio-de-hoy/${yyyy}/${mm}/${dd}.html`;
    const domUrl = `https://www.dominicos.org/predicacion/evangelio-del-dia/${dayNum}-${monthNum}-${yyyy}/`;
    const gdlUrl = `https://arquidiocesisgdl.org/lectura_dia${dayNum}.php`;
    const evzCompact = `${yyyy}${mm}${dd}`;
    const evzUrl = `https://feed.evangelizo.org/v2/reader.php?date=${evzCompact}&type=all&lang=SP`;
    const evzCommentUrl = `https://feed.evangelizo.org/v2/reader.php?date=${evzCompact}&type=comment&lang=SP`;

    const fetchEvangelizoFull = async () => {
      const [allPage, commentPage] = await Promise.all([
        fetchPage(evzUrl),
        fetchPage(evzCommentUrl),
      ]);
      if (!allPage.ok || !allPage.html) return null;
      return parseEvangelizoReadings(
        allPage.html,
        rawDate,
        'https://evangeliodeldia.org/',
        commentPage.ok ? commentPage.html : undefined
      );
    };

    const fetchDominicosFull = async () => {
      const first = await fetchPage(domUrl);
      if (!first.ok) return null;
      // Guard against Dominicos 302-redirecting future/unindexed dates to /hoy/ (wrong feast/day!)
      const redirectedToHoy = /\/evangelio-del-dia\/hoy\/?$/i.test(first.finalUrl);
      if (redirectedToHoy) {
        const MONTHS_ES_CHECK = [
          'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
          'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
        ];
        const expectedMonth = MONTHS_ES_CHECK[Math.max(0, Math.min(11, monthNum - 1))];
        const dateNeedle = new RegExp(`\\b0?${dayNum}\\s+de\\s+${expectedMonth}\\b`, 'i');
        const headSample = first.html.slice(0, 18000);
        if (!dateNeedle.test(headSample)) {
          return null;
        }
      }
      let parsed = parseDominicosReadings(first.html, rawDate, first.finalUrl);
      if (parsed) return parsed;
      // On Sundays & Solemnities Dominicos links to /predicacion/homilia/.../lecturas/
      const lecturasUrl = extractDominicosLecturasHref(first.html);
      if (lecturasUrl) {
        const second = await fetchPage(lecturasUrl);
        if (second.ok) {
          parsed = parseDominicosReadings(second.html, rawDate, second.finalUrl, first.html);
          if (parsed) return parsed;
        }
      }
      return null;
    };

    const fetchGdlFull = async () => {
      const page = await fetchPage(gdlUrl);
      if (!page.ok) return null;
      return parseGuadalajaraReadings(page.html, rawDate, gdlUrl);
    };

    try {
      if (sourceId === 'cem_appostolica') {
        // Appostolica (CEM) is mobile-only with no public web API.
        // Prefer Guadalajara's official Mexican CEM Leccionario + Misal Romano when date is in current month;
        // otherwise pull live Spanish readings via Evangelizo, then Dominicos.
        const gdlData = await fetchGdlFull();
        if (gdlData) {
          sendReadingsJson({
            readings: {
              ...gdlData.readings,
              sourceId: 'cem_appostolica',
              sourceName: 'CEM · Appostolica (Leccionario México)',
              sourceUrl: gdlData.readings.sourceUrl || gdlUrl,
              sourceSyncNote:
                'Appostolica es una app móvil sin API pública; se muestra el Leccionario mexicano (CEM) desde Arquidiócesis de Guadalajara.',
            },
            euchologyPatch: gdlData.euchologyPatch,
          });
          return;
        }
        const evzData = await fetchEvangelizoFull();
        if (evzData) {
          sendReadingsJson({ readings: evzData });
          return;
        }
        const domFallback = await fetchDominicosFull();
        if (domFallback) {
          sendReadingsJson({
            readings: {
              ...domFallback,
              sourceId: 'cem_appostolica',
              sourceName: 'CEM · Appostolica (respaldo Dominicos)',
              sourceUrl: domFallback.sourceUrl,
              sourceSyncNote:
                'Appostolica no tiene API web pública; lecturas exactas de esta fecha obtenidas desde Dominicos.',
            },
          });
          return;
        }
        const notFoundBody = { error: 'No hay lecturas en línea disponibles para esa fecha.' };
        settleReadings(404, notFoundBody);
        res.status(404).json(notFoundBody);
        return;
      }

      if (sourceId === 'arquidiocesis_gdl') {
        const gdlData = await fetchGdlFull();
        if (gdlData) {
          sendReadingsJson(gdlData);
          return;
        }
        const domFallback = await fetchDominicosFull();
        if (domFallback) {
          sendReadingsJson({
            readings: {
              ...domFallback,
              sourceId: 'arquidiocesis_gdl',
              sourceName: 'Arquidiócesis de Guadalajara (respaldo Dominicos)',
              sourceUrl: domFallback.sourceUrl,
              sourceSyncNote: `Guadalajara solo publica el mes en curso; se muestran las lecturas del ${rawDate} desde Dominicos.`,
            },
          });
          return;
        }
        const vnPage = await fetchPage(vnUrl);
        const vnFallback = vnPage.ok ? parseVaticanNewsReadings(vnPage.html, rawDate, vnUrl) : null;
        if (vnFallback) {
          sendReadingsJson({
            readings: {
              ...vnFallback,
              sourceId: 'arquidiocesis_gdl',
              sourceName: 'Arquidiócesis de Guadalajara (respaldo Vatican News)',
              sourceUrl: vnFallback.sourceUrl,
              sourceSyncNote: `Guadalajara solo publica el mes en curso; se muestran las lecturas del ${rawDate} desde Vatican News.`,
            },
          });
          return;
        }
        const notFoundBody = { error: 'No hay lecturas en línea disponibles para esa fecha.' };
        settleReadings(404, notFoundBody);
        res.status(404).json(notFoundBody);
        return;
      }

      if (sourceId === 'dominicos') {
        const domData = await fetchDominicosFull();
        if (domData) {
          sendReadingsJson({ readings: domData });
          return;
        }
        const [gdlData, vnPage] = await Promise.all([fetchGdlFull(), fetchPage(vnUrl)]);
        if (gdlData) {
          sendReadingsJson({
            readings: {
              ...gdlData.readings,
              sourceId: 'dominicos',
              sourceName: 'Dominicos (respaldo Leccionario CEM)',
              sourceUrl: gdlData.readings.sourceUrl || gdlUrl,
              sourceSyncNote: `Dominicos aún no publica las lecturas del ${rawDate}; se muestra el Leccionario CEM del mismo día.`,
            },
            euchologyPatch: gdlData.euchologyPatch,
          });
          return;
        }
        const vnParsed = vnPage.ok ? parseVaticanNewsReadings(vnPage.html, rawDate, vnUrl) : null;
        if (vnParsed) {
          sendReadingsJson({
            readings: {
              ...vnParsed,
              sourceId: 'dominicos',
              sourceName: 'Dominicos (respaldo Vatican News)',
              sourceUrl: vnParsed.sourceUrl,
              sourceSyncNote: `Dominicos aún no publica las lecturas del ${rawDate}; se muestran las de Vatican News del mismo día.`,
            },
          });
          return;
        }
        const notFoundBody = { error: 'No se encontraron lecturas en Dominicos para esa fecha.' };
        settleReadings(404, notFoundBody);
        res.status(404).json(notFoundBody);
        return;
      }

      // Default: sourceId === 'vatican_news'
      // Only attach a supplemental Psalm/Acclamation if it matches the SAME liturgy (never mix feast & feria!)
      const [vnPage, gdlData] = await Promise.all([fetchPage(vnUrl), fetchGdlFull()]);
      if (vnPage.ok) {
        const vnBase = parseVaticanNewsReadings(vnPage.html, rawDate, vnUrl);
        if (vnBase) {
          let supplementalPsalm =
            gdlData && matchesSameLiturgy(vnBase, gdlData.readings)
              ? gdlData.readings.salmoResponsorial
              : undefined;
          let supplementalAcclamation =
            gdlData && matchesSameLiturgy(vnBase, gdlData.readings)
              ? gdlData.readings.aclamacion
              : undefined;

          if (!supplementalPsalm) {
            const domData = await fetchDominicosFull();
            if (domData && matchesSameLiturgy(vnBase, domData)) {
              supplementalPsalm = domData.salmoResponsorial;
            }
          }

          const finalVn = supplementalPsalm
            ? parseVaticanNewsReadings(vnPage.html, rawDate, vnUrl, supplementalPsalm, supplementalAcclamation)
            : vnBase;
          if (finalVn) {
            sendReadingsJson({ readings: finalVn });
            return;
          }
        }
      }

      if (gdlData) {
        sendReadingsJson({
          readings: {
            ...gdlData.readings,
            sourceId: 'vatican_news',
            sourceName: 'Vatican News (respaldo Leccionario CEM)',
            sourceUrl: gdlData.readings.sourceUrl || gdlUrl,
            sourceSyncNote: `Vatican News no respondió para el ${rawDate}; se muestra el Leccionario CEM del mismo día.`,
          },
          euchologyPatch: gdlData.euchologyPatch,
        });
        return;
      }

      const notFoundBody = { error: 'No se encontraron lecturas en Vatican News para esa fecha.' };
      settleReadings(404, notFoundBody);
      res.status(404).json(notFoundBody);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Error al sincronizar lecturas en directo.';
      const errBody = { error: message };
      settleReadings(502, errBody);
      res.status(502).json(errBody);
    } finally {
      settleReadings(502, { error: 'Error al sincronizar lecturas en directo.' });
    }
  });

  // Grounded reading lookup for a specific source (Vatican News, Dominicos, Arquidiócesis de Guadalajara)
  router.post('/readings/source', aiRouteLimiter, async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'No hay una clave de Gemini configurada en el servidor (GEMINI_API_KEY) para consultar la fuente en vivo.',
      });
      return;
    }

    const parsedDate = parseValidIsoDate(req.body?.date);
    const sourceName = safeString(req.body?.sourceName, 120);
    const sourceUrl = sanitizeHttpUrl(safeString(req.body?.sourceUrl, 300), '');
    const celebrationTitle = safeString(req.body?.celebrationTitle, 200);
    const readingCitations = safeString(req.body?.readingCitations, 300);

    if (!parsedDate || !sourceName) {
      res.status(400).json({ error: 'Debes indicar una fecha válida y la fuente de lecturas.' });
      return;
    }

    try {
      const prompt = [
        `Consulta la fuente "${sourceName}" (${sourceUrl}) para las lecturas católicas del día ${parsedDate.iso} (${celebrationTitle}).`,
        `Citas de referencia: ${readingCitations}.`,
        `Entrega en español: 1) Confirmación de las citas bíblicas del día según esa fuente, 2) Breve síntesis exegética y pastoral propia de ${sourceName} (3-4 párrafos claros para un seminarista), 3) Sugerencia breve de eucología según el calendario de la CEM.`,
      ].join(' ');

      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: prompt,
          tools: [{ type: 'google_search' }],
          store: false,
        }),
        18000
      );

      if (!interaction) {
        res.status(504).json({ error: 'Tiempo de espera agotado al consultar la fuente de lecturas.' });
        return;
      }

      const sources = extractUrlCitations(
        interaction as Parameters<typeof extractUrlCitations>[0]
      );

      res.json({
        summary: interaction.output_text ?? '',
        sources,
      });
    } catch (err) {
      console.error('[api/readings/source]', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Error al consultar la fuente de lecturas.' });
    }
  });

  // Tailored pastoral moniciones via Gemini structured JSON
  router.post('/moniciones/adapt', aiRouteLimiter, async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'No hay clave de Gemini configurada en el servidor (GEMINI_API_KEY). Puedes usar la adaptación local automática.',
      });
      return;
    }

    const date = safeString(req.body?.date, 20) || 'Hoy';
    const celebrationTitle = safeString(req.body?.celebrationTitle, 200);
    const season = safeString(req.body?.season, 80);
    const readingCitations = safeString(req.body?.readingCitations, 300) || 'Lecturas del día';
    const occasion = safeString(req.body?.occasion, 200);
    const customContext = safeString(req.body?.customContext, 500);

    if (!occasion) {
      res.status(400).json({ error: 'Indica para qué ocasión será la monición.' });
      return;
    }

    try {
      const prompt = [
        `Redacta moniciones litúrgicas breves, sobrias y dignas del Rito Romano en español de México para:`,
        `- Fecha: ${date} (${celebrationTitle}, ${season})`,
        `- Lecturas: ${readingCitations}`,
        `- Ocasión específica: ${occasion}`,
        customContext ? `- Detalles adicionales: ${customContext}` : '',
        `Sigue la Ordenación General del Misal Romano: brevedad, tono pastoral y sin invadir la homilía.`,
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: prompt,
          system_instruction:
            'Eres un maestro de ceremonias y formador litúrgico de seminario en México (CEM). Redactas moniciones claras, breves y orantes.',
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                occasion: { type: 'string' },
                entrada: { type: 'string' },
                lecturas: { type: 'string' },
                evangelio: { type: 'string' },
                rubricTip: { type: 'string' },
              },
              required: ['occasion', 'entrada', 'lecturas', 'evangelio', 'rubricTip'],
            },
          },
        }),
        15000
      );

      if (!interaction) {
        res.status(504).json({ error: 'Tiempo de espera agotado al adaptar las moniciones.' });
        return;
      }

      const parsed = safeParseJson(interaction.output_text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        res.status(502).json({ error: 'La respuesta del modelo no tuvo el formato esperado.' });
        return;
      }
      res.json(parsed);
    } catch (err) {
      console.error('[api/moniciones/adapt]', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Error al adaptar moniciones.' });
    }
  });

  // Patristic, Doctors & Magisterium reflections synthesis grounded in the selected day's readings
  router.post('/reflections', aiRouteLimiter, async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'No hay clave de Gemini configurada en el servidor (GEMINI_API_KEY) para ampliar reflexiones.',
      });
      return;
    }

    const date = safeString(req.body?.date, 20);
    const celebrationTitle = safeString(req.body?.celebrationTitle, 200) || 'del día';
    const season = safeString(req.body?.season, 80);
    const readingCitations = safeString(req.body?.readingCitations, 300) || 'lecturas del día';
    const readingExcerpts = safeString(req.body?.readingExcerpts, 1400);

    try {
      const prompt = [
        `Para la celebración "${celebrationTitle}" (${date}, tiempo: ${season}),`,
        `citas bíblicas del día: ${readingCitations}.`,
        readingExcerpts ? `Extracto de las lecturas proclamadas hoy:\n${readingExcerpts}` : '',
        `Redacta 3 reflexiones nuevas y distintas específicamente inspiradas en ESTAS lecturas de hoy para un seminarista:`,
        `1) De un Padre Apostólico (ej. San Ignacio de Antioquía, San Clemente Romano, San Policarpo, Didajé o Carta a Diogneto).`,
        `2) De un Padre o Doctor de la Iglesia (ej. San Agustín, San Juan Crisóstomo, Santo Tomás de Aquino, San León Magno, San Gregorio Magno, San Ambrosio).`,
        `3) Del Magisterio de la Iglesia (Concilio Vaticano II, Catecismo, encíclicas o Pastores Dabo Vobis).`,
        `Cada reflexión debe mencionar explícitamente una cita o enseñanza concreta de las lecturas del día, tener cita fiel del autor y una aplicación pastoral concreta.`,
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: prompt,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                reflections: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      tradition: {
                        type: 'string',
                        enum: ['Padres Apostólicos', 'Doctores de la Iglesia', 'Magisterio'],
                      },
                      author: { type: 'string' },
                      eraOrRole: { type: 'string' },
                      title: { type: 'string' },
                      sourceWork: { type: 'string' },
                      quote: { type: 'string' },
                      reflection: { type: 'string' },
                      pastoralApplication: { type: 'string' },
                    },
                    required: [
                      'id',
                      'tradition',
                      'author',
                      'eraOrRole',
                      'title',
                      'sourceWork',
                      'quote',
                      'reflection',
                      'pastoralApplication',
                    ],
                  },
                },
              },
              required: ['reflections'],
            },
          },
        }),
        14000
      );

      if (!interaction) {
        res.status(504).json({ error: 'Tiempo de espera agotado al generar reflexiones.' });
        return;
      }

      const parsed = safeParseJson<{ reflections: unknown[] }>(interaction.output_text);
      if (!parsed?.reflections) {
        res.status(502).json({ error: 'No se pudo interpretar la reflexión patrística.' });
        return;
      }
      res.json(parsed);
    } catch (err) {
      console.error('[api/reflections]', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Error al generar reflexiones.' });
    }
  });

  // Live grounded Catholic & Mexico news with real images + EWTN News (ACI Prensa)
  router.post('/news', async (req, res) => {
    const date = safeString(req.body?.date, 20);
    const force = req.body?.force === true;

    if (!force && newsCache && newsCache.expiresAt > Date.now()) {
      res.setHeader('X-Cache', 'HIT');
      res.json(newsCache.payload);
      return;
    }
    res.setHeader('X-Cache', force ? 'BYPASS' : 'MISS');

    const enrichImagesFromOg = async (items: NewsItem[]): Promise<NewsItem[]> => {
      const needImage = items
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => !item.imagePath && !/news\.google\.com/i.test(item.sourceUrl))
        .slice(0, 14);

      await Promise.all(
        needImage.map(async ({ item, idx }) => {
          const safeUrl = toSafePublicUrl(item.sourceUrl);
          if (!safeUrl) return;
          const page = await fetchSafePageHtml(safeUrl, 2500);
          if (!page.ok) return;
          const ogMatch =
            /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i.exec(page.html) ||
            /<meta[^>]+content="([^"]+)"[^>]+property="og:image"/i.exec(page.html);
          const ogUrl = normalizeNewsImageUrl(ogMatch?.[1]);
          if (ogUrl) {
            items[idx] = {
              ...items[idx],
              imagePath: ogUrl,
              imageAlt: items[idx].title,
            };
          }
        })
      );
      return items;
    };

    try {
      const [
        vaticanRss,
        ewtnHome,
        desdeLaFeRss,
        cemRss,
        elUniversalRss,
        bbcMundoRss,
        jornadaRss,
        quadratinVerRss,
        formato7Rss,
        googleVerRss,
        xeuVerHtml,
        xeuGnewsRss,
        imagenVerRss,
      ] = await Promise.all([
        fetchSafePageHtml('https://www.vaticannews.va/es.rss.xml', 3800),
        fetchSafePageHtml('https://www.ewtnnews.com/es?redirectedfrom=aci-prensa', 3800),
        fetchSafePageHtml('https://desdelafe.mx/feed/', 3800),
        fetchSafePageHtml('https://www.cem.org.mx/feed/', 3800),
        fetchSafePageHtml(
          'https://www.eluniversal.com.mx/arc/outboundfeeds/rss/category/nacion/?outputType=xml',
          3800
        ),
        fetchSafePageHtml('https://feeds.bbci.co.uk/mundo/rss.xml', 3800),
        fetchSafePageHtml('https://www.jornada.com.mx/rss/edicion.xml', 3500),
        fetchSafePageHtml('https://veracruz.quadratin.com.mx/feed/', 3800),
        fetchSafePageHtml('https://formato7.com/feed/', 3800),
        fetchSafePageHtml(
          'https://news.google.com/rss/search?q=%22Veracruz+puerto%22+OR+%22puerto+de+Veracruz%22&hl=es-419&gl=MX&ceid=MX:es-419',
          3800
        ),
        fetchSafePageHtml('https://xeu.mx/veracruz', 3800),
        fetchSafePageHtml(
          'https://news.google.com/rss/search?q=site:xeu.mx+Veracruz&hl=es-419&gl=MX&ceid=MX:es-419',
          3800
        ),
        fetchSafePageHtml(
          'https://news.google.com/rss/search?q=site:imagendeveracruz.mx&hl=es-419&gl=MX&ceid=MX:es-419',
          3800
        ),
      ]);

      const seenTitles = new Set<string>();
      const pushUnique = (
        target: NewsItem[],
        candidate: NewsItem,
        limit: number
      ) => {
        if (target.length >= limit) return;
        const key = candidate.title.toLowerCase().replace(/[^a-z0-9áéíóúñ]+/g, ' ').trim();
        if (!key || seenTitles.has(key)) return;
        seenTitles.add(key);
        target.push(candidate);
      };

      const prioritizeWithImages = <T extends { imageUrl?: string }>(list: T[]): T[] => [
        ...list.filter((item) => Boolean(item.imageUrl)),
        ...list.filter((item) => !item.imageUrl),
      ];

      // 1) Vaticano (Vatican News RSS with 750x422 media:content)
      const vaticanItems: NewsItem[] = [];
      if (vaticanRss.ok) {
        const parsedVat = prioritizeWithImages(parseRssFeed(vaticanRss.html, 12));
        for (const [i, art] of parsedVat.entries()) {
          pushUnique(
            vaticanItems,
            {
              id: `vat-rss-${i}-${Date.now()}`,
              category: 'Vaticano',
              title: art.title,
              date: art.pubDate,
              sourceName: 'Vatican News (Español)',
              sourceUrl: art.link,
              bullets: summaryToBullets(art.title, art.summary),
              ...(art.imageUrl ? { imagePath: art.imageUrl, imageAlt: art.title } : {}),
            },
            5
          );
        }
      }

      // 2) Iglesia en el Mundo (EWTN News en Español / ACI Prensa + og:image)
      const worldItems: NewsItem[] = [];
      if (ewtnHome.ok) {
        const ewtnLinks = extractEwtnArticleLinks(ewtnHome.html, 10);
        const ewtnPages = await Promise.all(
          ewtnLinks.map(async (url) => ({
            url,
            page: await fetchSafePageHtml(url, 2600),
          }))
        );
        for (const { url, page } of ewtnPages) {
          if (!page.ok) continue;
          const parsedItem = parseArticleOgAndLead(
            page.html,
            url,
            'Iglesia en el Mundo',
            'EWTN News · ACI Prensa'
          );
          if (!parsedItem) continue;
          if (parsedItem.category === 'Vaticano' && vaticanItems.length < 5) {
            pushUnique(vaticanItems, parsedItem, 5);
          } else {
            pushUnique(
              worldItems,
              { ...parsedItem, category: 'Iglesia en el Mundo' },
              5
            );
          }
        }
      }

      // 3) CEM (Conferencia del Episcopado Mexicano & Desde la Fe)
      const cemItems: NewsItem[] = [];
      const cemPool = prioritizeWithImages([
        ...(cemRss.ok ? parseRssFeed(cemRss.html, 10).map((a) => ({ ...a, src: 'CEM (México)' })) : []),
        ...(desdeLaFeRss.ok
          ? parseRssFeed(desdeLaFeRss.html, 12).map((a) => ({ ...a, src: 'Desde la Fe · México' }))
          : []),
      ]);
      for (const [i, art] of cemPool.entries()) {
        pushUnique(
          cemItems,
          {
            id: `cem-rss-${i}-${Date.now()}`,
            category: 'CEM',
            title: art.title,
            date: art.pubDate,
            sourceName: art.src,
            sourceUrl: art.link,
            bullets: summaryToBullets(art.title, art.summary),
            ...(art.imageUrl ? { imagePath: art.imageUrl, imageAlt: art.title } : {}),
          },
          5
        );
      }

      // 4) México (El Universal Nación, BBC Mundo y La Jornada como respaldo)
      const mexicoItems: NewsItem[] = [];
      const mxPool = prioritizeWithImages([
        ...(elUniversalRss.ok
          ? parseRssFeed(elUniversalRss.html, 10).map((a) => ({ ...a, src: 'El Universal (México)' }))
          : []),
        ...(bbcMundoRss.ok
          ? parseRssFeed(bbcMundoRss.html, 8).map((a) => ({ ...a, src: 'BBC Mundo' }))
          : []),
        ...(jornadaRss.ok
          ? parseRssFeed(jornadaRss.html, 8).map((a) => ({ ...a, src: 'La Jornada (México)' }))
          : []),
      ]);
      for (const [i, art] of mxPool.entries()) {
        pushUnique(
          mexicoItems,
          {
            id: `mx-rss-${i}-${Date.now()}`,
            category: 'México',
            title: art.title,
            date: art.pubDate,
            sourceName: art.src,
            sourceUrl: art.link,
            bullets: summaryToBullets(art.title, art.summary),
            ...(art.imageUrl ? { imagePath: art.imageUrl, imageAlt: art.title } : {}),
          },
          5
        );
      }

      // 5) Veracruz Puerto (XEU Noticias, Imagen de Veracruz, Quadratín Veracruz, Formato 7 y respaldo Google News)
      const veracruzItems: NewsItem[] = [];
      const xeuParsed = prioritizeWithImages([
        ...(xeuVerHtml.ok
          ? parseXeuVeracruzHtml(xeuVerHtml.html, 8).map((a) => ({ ...a, src: 'XEU Noticias' }))
          : []),
        ...(xeuGnewsRss.ok
          ? parseRssFeed(xeuGnewsRss.html, 6).map((a) => ({
              ...a,
              title: a.title.replace(/\s*-\s*xeu\.mx$/i, '').trim() || a.title,
              src: 'XEU Noticias',
            }))
          : []),
      ]);
      const imagenParsed = imagenVerRss.ok
        ? parseRssFeed(imagenVerRss.html, 8)
            .filter((a) => a.title.length > 22)
            .map((a) => ({
              ...a,
              title: a.title.replace(/\s*-\s*Imagen de Veracruz$/i, '').trim() || a.title,
              summary: '',
              src: 'Imagen de Veracruz',
            }))
        : [];
      const quadratinParsed = quadratinVerRss.ok
        ? prioritizeWithImages(
            parseRssFeed(quadratinVerRss.html, 8).map((a) => ({ ...a, src: 'Quadratín Veracruz' }))
          )
        : [];
      const formato7Parsed = formato7Rss.ok
        ? prioritizeWithImages(
            parseRssFeed(formato7Rss.html, 8).map((a) => ({ ...a, src: 'Formato 7 Veracruz' }))
          )
        : [];
      const googleVerParsed = googleVerRss.ok
        ? parseRssFeed(googleVerRss.html, 8).map((a) => ({
            ...a,
            title: a.title.replace(/\s*-\s*[^-]+$/, '').trim() || a.title,
            src: 'Veracruz Puerto · Prensa',
          }))
        : [];

      // Interleave across all Veracruz sources so XEU Noticias, Imagen de Veracruz, Quadratín y Formato 7 estén representados
      const verBuckets = [xeuParsed, imagenParsed, quadratinParsed, formato7Parsed, googleVerParsed];
      const verPool: typeof xeuParsed = [];
      for (let round = 0; round < 6; round++) {
        for (const bucket of verBuckets) {
          if (bucket[round]) verPool.push(bucket[round]);
        }
      }

      for (const [i, art] of verPool.entries()) {
        pushUnique(
          veracruzItems,
          {
            id: `ver-rss-${i}-${Date.now()}`,
            category: 'Veracruz Puerto',
            title: art.title.trim(),
            date: art.pubDate,
            sourceName: art.src,
            sourceUrl: art.link,
            bullets:
              art.src === 'Imagen de Veracruz'
                ? [`Nota publicada por Imagen de Veracruz: ${art.title}.`]
                : summaryToBullets(art.title, art.summary),
            ...(art.imageUrl ? { imagePath: art.imageUrl, imageAlt: art.title } : {}),
          },
          5
        );
      }

      // Enrich XEU lead sentences and missing OG images in parallel for fast serverless response
      let combined = [...vaticanItems, ...worldItems, ...cemItems, ...mexicoItems, ...veracruzItems];
      if (combined.length > 0) {
        await Promise.all([
          Promise.all(
            veracruzItems
              .filter(
                (item) =>
                  item.sourceName === 'XEU Noticias' &&
                  /xeu\.mx\/veracruz\/\d+/i.test(item.sourceUrl)
              )
              .slice(0, 2)
              .map(async (item) => {
                const page = await fetchSafePageHtml(item.sourceUrl, 2500);
                if (!page.ok) return;
                const descMatch =
                  /<meta[^>]+(?:property="og:description"|name="description")[^>]+content="([^"]+)"/i.exec(
                    page.html
                  );
                const cleanDesc = descMatch?.[1]
                  ? decodeHtmlEntities(descMatch[1])
                      .replace(/^(?:Veracruz\s+Puerto\s*\|\s*|Noticia\s+veracruz\s*:\s*)/i, '')
                      .replace(/\.{2,}\s*$/, '')
                      .trim()
                  : '';
                if (cleanDesc.length > 30) {
                  item.bullets = [cleanDesc];
                }
              })
          ),
          enrichImagesFromOg(combined),
        ]);
        const payload = {
          items: combined,
          citations: [
            { url: 'https://www.vaticannews.va/es.html', title: 'Vatican News (Español)' },
            {
              url: 'https://www.ewtnnews.com/es?redirectedfrom=aci-prensa',
              title: 'EWTN News · ACI Prensa',
            },
            { url: 'https://www.cem.org.mx/', title: 'CEM México' },
            { url: 'https://www.eluniversal.com.mx/nacion/', title: 'El Universal (México)' },
            { url: 'https://xeu.mx/veracruz', title: 'XEU Noticias' },
            { url: 'https://imagendeveracruz.mx/', title: 'Imagen de Veracruz' },
            { url: 'https://veracruz.quadratin.com.mx/', title: 'Quadratín Veracruz' },
            { url: 'https://formato7.com/', title: 'Formato 7 Veracruz' },
          ],
        };
        newsCache = {
          expiresAt: Date.now() + NEWS_CACHE_TTL_MS,
          payload,
        };
        res.json(payload);
        return;
      }

      // Secondary Gemini search fallback only if all direct RSS/HTML feeds failed
      const ai = getAiClient();
      if (!ai) {
        res.status(502).json({ error: 'No se pudieron obtener noticias en vivo en este momento.' });
        return;
      }

      const safeDate = safeString(date, 20) || 'hoy';
      const prompt = [
        `Busca las 5 noticias más importantes en español alrededor de ${safeDate} para: "Vaticano" (vaticannews.va/es), "Iglesia en el Mundo" (ewtnnews.com/es), "CEM" (cem.org.mx / desdelafe.mx), "México" (noticias nacionales generales) y "Veracruz Puerto" (xeu.mx / imagendeveracruz.mx).`,
        `Responde ÚNICAMENTE con JSON válido {"items":[{"category":...,"title":...,"date":...,"sourceName":...,"sourceUrl":...,"bullets":[...]}]}.`,
      ].join('\n');

      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: prompt,
          tools: [{ type: 'google_search' }],
          store: false,
        }),
        14000
      );

      if (!interaction) {
        res.status(504).json({ error: 'Tiempo de espera agotado al consultar noticias en vivo.' });
        return;
      }

      const parsed = safeParseJson<{
        items?: Array<{
          category?: string;
          title?: string;
          date?: string;
          sourceName?: string;
          sourceUrl?: string;
          bullets?: string[];
        }>;
      }>(interaction.output_text);

      const fallbackItems: NewsItem[] = (parsed?.items ?? []).map((item, idx) => {
        const cat: Exclude<NewsCategory, 'Todas'> =
          item.category === 'Vaticano' ||
          item.category === 'Iglesia en el Mundo' ||
          item.category === 'CEM' ||
          item.category === 'México' ||
          item.category === 'Veracruz Puerto'
            ? item.category
            : 'Vaticano';
        return {
          id: `live-news-${idx}-${Date.now()}`,
          category: cat,
          title: item.title || 'Actualidad informativa',
          date: item.date || safeDate,
          sourceName: item.sourceName || 'Fuente verificada',
          sourceUrl: sanitizeHttpUrl(item.sourceUrl, 'https://www.ewtnnews.com/es?redirectedfrom=aci-prensa'),
          bullets:
            Array.isArray(item.bullets) && item.bullets.length > 0
              ? item.bullets
              : ['Información verificada en fuente oficial.'],
        };
      });

      res.json({ items: fallbackItems, citations: extractUrlCitations(interaction as Parameters<typeof extractUrlCitations>[0]) });
    } catch (err) {
      console.error('[api/news]', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Error al consultar noticias en vivo.' });
    }
  });

  // Live Pope Angelus / Regina Caeli synthesis & actual Vatican photograph for the selected date
  router.post('/angelus', async (req, res) => {
    const hasRawDate = req.body?.date !== undefined && req.body?.date !== null && req.body?.date !== '';
    const parsedDate = hasRawDate ? parseValidIsoDate(req.body?.date) : null;
    if (hasRawDate && !parsedDate) {
      res.status(400).json({ error: 'Formato de fecha inválido (esperado YYYY-MM-DD).' });
      return;
    }
    const rawDate = parsedDate?.iso ?? new Date().toISOString().slice(0, 10);
    const yyyy = parsedDate?.yyyy ?? new Date().getFullYear();
    const season = safeString(req.body?.season, 80);
    const forceAngelus = req.body?.force === true;
    const isEaster = season === 'Pascua' || season === 'Tiempo Pascual';
    const angelusCacheKey = `${rawDate}|${isEaster ? 'p' : 'o'}`;
    if (!forceAngelus) {
      const cached = angelusCache.get(angelusCacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader('X-Cache', 'HIT');
        res.json(cached.payload);
        return;
      }
    }
    res.setHeader('X-Cache', forceAngelus ? 'BYPASS' : 'MISS');

    try {
      const targetCompact = rawDate.replace(/-/g, '');
      const useLeoXiv = rawDate >= '2025-05-08' || yyyy >= 2026;
      const pontiffSlug = useLeoXiv ? 'leo-xiv' : 'francesco';

      const [mainIndexPage, papaRss] = await Promise.all([
        fetchSafePageHtml(`https://www.vatican.va/content/${pontiffSlug}/es/angelus/${yyyy}.index.html`, 4500),
        fetchSafePageHtml('https://www.vaticannews.va/es/papa.rss.xml', 4000),
      ]);

      const rssPopeImages = papaRss.ok
        ? parseRssFeed(papaRss.html, 20).filter((a) => Boolean(a.imageUrl))
        : [];

      const allIndexLinks = mainIndexPage.ok ? parseVaticanAngelusIndex(mainIndexPage.html) : [];

      // Only probe regina_coeli index if Easter and the main index has no Regina Caeli entries
      if (isEaster && !allIndexLinks.some((l) => l.isReginaCaeli)) {
        const reginaPage = await fetchSafePageHtml(
          `https://www.vatican.va/content/${pontiffSlug}/es/regina_coeli/${yyyy}.index.html`,
          3000
        );
        if (reginaPage.ok) {
          allIndexLinks.push(...parseVaticanAngelusIndex(reginaPage.html));
        }
      }

      // If requested year has no entries on or before target date (e.g. Jan 1–4), also load previous year index
      if (allIndexLinks.length === 0 || allIndexLinks.every((l) => l.dateCompact > targetCompact)) {
        const prevYear = yyyy - 1;
        const prevPontiff = prevYear >= 2026 ? 'leo-xiv' : 'francesco';
        const prevIndex = await fetchSafePageHtml(
          `https://www.vatican.va/content/${prevPontiff}/es/angelus/${prevYear}.index.html`,
          3500
        );
        if (prevIndex.ok) {
          allIndexLinks.push(...parseVaticanAngelusIndex(prevIndex.html));
        }
      }

      // Deduplicate and sort newest first
      const seenUrls = new Set<string>();
      const sortedLinks = allIndexLinks
        .filter((l) => {
          if (seenUrls.has(l.url)) return false;
          seenUrls.add(l.url);
          return true;
        })
        .sort((a, b) => b.dateCompact.localeCompare(a.dateCompact));

      const targetLinks = selectAngelusLinksForDate(
        sortedLinks,
        rawDate || new Date().toISOString().slice(0, 10),
        3
      );

      if (targetLinks.length > 0) {
        const docResults = await Promise.all(
          targetLinks.map(async (link, idx) => {
            const docPage = await fetchSafePageHtml(link.url, 4000);
            if (!docPage.ok) return null;
            const parsed = parseVaticanAngelusDocument(docPage.html, link.url, link.isReginaCaeli);
            if (!parsed) return null;

            let imageUrl: string | undefined;
            if (parsed.multimediaUrl) {
              const eventPage = await fetchSafePageHtml(parsed.multimediaUrl, 3000);
              if (eventPage.ok) {
                imageUrl = extractVaticanEventPhoto(eventPage.html);
              }
            }
            if (!imageUrl && rssPopeImages[idx]?.imageUrl) {
              imageUrl = rssPopeImages[idx].imageUrl;
            }
            if (!imageUrl && rssPopeImages[0]?.imageUrl) {
              imageUrl = rssPopeImages[0].imageUrl;
            }

            const isExactDateMatch = link.dateCompact === targetCompact;

            return {
              ...parsed.entry,
              dateCompact: link.dateCompact,
              requestedDate: rawDate,
              isExactDateMatch,
              ...(imageUrl
                ? {
                    imageUrl,
                    imageAlt: `${parsed.entry.popeName} durante el ${
                      parsed.entry.isReginaCaeli ? 'Regina Caeli' : 'Ángelus'
                    } (${parsed.entry.dateLabel})`,
                  }
                : {}),
            };
          })
        );

        const validEntries = docResults.filter((e): e is NonNullable<typeof e> => Boolean(e));
        if (validEntries.length > 0) {
          const payload = {
            entries: validEntries,
            citations: validEntries.map((e) => ({ url: e.sourceUrl, title: e.title })),
            requestedDate: rawDate,
            isExactDateMatch: Boolean(validEntries[0]?.isExactDateMatch),
          };
          boundedCacheSet(
            angelusCache,
            angelusCacheKey,
            { expiresAt: Date.now() + ANGELUS_CACHE_TTL_MS, payload },
            60
          );
          res.json(payload);
          return;
        }
      }

      // Secondary Gemini fallback only if Vatican archive HTML could not be reached
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error: 'No se pudo consultar el archivo del Ángelus de la Santa Sede en este momento.',
        });
        return;
      }

      const prompt = [
        `Busca en vatican.va y vaticannews.va/es el ${isEaster ? 'Regina Caeli' : 'Ángelus'} del Papa más cercano a ${rawDate || 'hoy'}.`,
        `Responde ÚNICAMENTE con JSON válido {"entries":[{"dateLabel":"...","liturgicalOccasion":"...","title":"...","popeName":"Papa León XIV","summaryBullets":["..."],"keyQuote":"...","prayerIntention":"...","sourceName":"Vatican News / Santa Sede","sourceUrl":"https://...","isReginaCaeli":${isEaster}}]}.`,
      ].join('\n');

      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: prompt,
          tools: [{ type: 'google_search' }],
          store: false,
        }),
        14000
      );

      if (!interaction) {
        res.status(504).json({
          error: 'Tiempo de espera agotado al consultar el Ángelus en fuentes oficiales.',
        });
        return;
      }

      const citations = extractUrlCitations(
        interaction as Parameters<typeof extractUrlCitations>[0]
      );
      const parsed = safeParseJson<{
        entries?: Array<{
          dateLabel?: string;
          liturgicalOccasion?: string;
          title?: string;
          popeName?: string;
          summaryBullets?: string[];
          keyQuote?: string;
          prayerIntention?: string;
          sourceName?: string;
          sourceUrl?: string;
          isReginaCaeli?: boolean;
        }>;
      }>(interaction.output_text);

      if (!parsed?.entries?.length) {
        res.status(502).json({
          error: 'No se pudo obtener una síntesis estructurada del Ángelus en este intento.',
        });
        return;
      }

      const entries = parsed.entries.map((item, idx) => {
        const fallbackUrl = sanitizeHttpUrl(
          citations[idx]?.url,
          'https://www.vaticannews.va/es/papa.html'
        );
        const fallbackPhoto = rssPopeImages[idx]?.imageUrl || rssPopeImages[0]?.imageUrl;
        return {
          id: `live-angelus-${idx}-${Date.now()}`,
          dateLabel: item.dateLabel || rawDate || 'Reciente',
          liturgicalOccasion: item.liturgicalOccasion || 'Plaza de San Pedro',
          title: item.title || 'Ángelus del Santo Padre',
          popeName: item.popeName || 'Papa León XIV',
          summaryBullets:
            Array.isArray(item.summaryBullets) && item.summaryBullets.length > 0
              ? item.summaryBullets
              : ['Síntesis dominical consultada en fuentes oficiales del Vaticano.'],
          keyQuote: item.keyQuote || '«La Palabra de Dios ilumina el camino diario de la Iglesia.»',
          prayerIntention:
            item.prayerIntention || 'Por la paz en el mundo y las necesidades de la Iglesia.',
          sourceName: item.sourceName || 'Vatican News (Español)',
          sourceUrl: sanitizeHttpUrl(item.sourceUrl, fallbackUrl),
          isReginaCaeli: Boolean(item.isReginaCaeli ?? isEaster),
          ...(fallbackPhoto ? { imageUrl: fallbackPhoto, imageAlt: item.title || 'Santo Padre' } : {}),
        };
      });

      res.json({ entries, citations });
    } catch (err) {
      console.error('[api/angelus]', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Error al consultar el Ángelus en vivo.' });
    }
  });

  // Strictly allowlisted same-origin proxy for museum IIIF images that set CORP: same-origin
  router.get('/artwork/image', proxyRouteLimiter, async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).send('URL inválida');
      return;
    }

    const isAllowedArticUrl = (u: URL) =>
      u.protocol === 'https:' &&
      u.hostname === 'www.artic.edu' &&
      u.pathname.startsWith('/iiif/2/') &&
      !u.username &&
      !u.password;

    if (!isAllowedArticUrl(parsed)) {
      res.status(403).send('Origen de imagen no permitido');
      return;
    }

    try {
      let targetUrl = parsed.toString();
      let upstream = await fetch(targetUrl, {
        headers: { 'User-Agent': 'VerbumDaily/1.0' },
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        const loc = upstream.headers.get('location');
        if (!loc) {
          res.status(502).send('Redirección inválida de imagen');
          return;
        }
        const nextParsed = new URL(loc, targetUrl);
        if (!isAllowedArticUrl(nextParsed)) {
          res.status(403).send('Redirección de imagen no permitida');
          return;
        }
        targetUrl = nextParsed.toString();
        upstream = await fetch(targetUrl, {
          headers: { 'User-Agent': 'VerbumDaily/1.0' },
          redirect: 'manual',
          signal: AbortSignal.timeout(8000),
        });
      }

      const contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!upstream.ok || !ALLOWED_PROXY_IMAGE_MIMES.has(contentType)) {
        res.status(502).send('No se pudo cargar la imagen del museo');
        return;
      }

      const buf = await readLimitedBuffer(upstream, MAX_IMAGE_BYTES);
      if (!buf) {
        res.status(413).send('Imagen demasiado grande');
        return;
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(502).send('Error al obtener imagen del museo');
    }
  });

  // Infinite museum & Catholic sacred artwork lookup per selected liturgical day
  router.post('/artwork', async (req, res) => {
    const parsedDate = parseValidIsoDate(req.body?.date);
    if (!parsedDate) {
      res.status(400).json({ error: 'Debes indicar una fecha litúrgica válida (YYYY-MM-DD).' });
      return;
    }
    const date = parsedDate.iso;
    const celebrationTitle = safeString(req.body?.celebrationTitle, 200);
    const season = safeString(req.body?.season, 80);
    const weekdayName = safeString(req.body?.weekdayName, 30);
    const rawOffset = Number(req.body?.offset ?? 0);
    const numericOffset = Number.isFinite(rawOffset) ? Math.min(500, Math.max(0, Math.floor(rawOffset))) : 0;
    const forceArtwork = req.body?.force === true;
    const artworkCacheKey = `${date}|${numericOffset}|${season}`;
    if (!forceArtwork) {
      const cached = artworkCache.get(artworkCacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader('X-Cache', 'HIT');
        res.json(cached.payload);
        return;
      }
    }
    res.setHeader('X-Cache', forceArtwork ? 'BYPASS' : 'MISS');

    const dateSeed = date.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 17, 0);
    const themes = buildSacredSearchThemes(date, season, celebrationTitle, weekdayName);
    const activeTheme = themes[(dateSeed + numericOffset) % themes.length];
    const pageIndex = Math.floor(numericOffset / themes.length) + 1;
    const skipCount = Math.floor(numericOffset / themes.length) * 10;

    try {
      const [cmaList, articList, vamList, wikiList, sdcasonList, cathLibList] = await Promise.all([
        fetchClevelandCandidates(activeTheme, skipCount),
        fetchArticCandidates(activeTheme, pageIndex),
        fetchVamCandidates(activeTheme, pageIndex),
        fetchWikimediaSacredCandidates(activeTheme),
        fetchSdcasonCandidates(activeTheme),
        fetchCatholicLibraryCandidates(dateSeed + numericOffset),
      ]);

      // Prioritize Catholic sacred art collections & verified Christian museum paintings
      const combined: RawMuseumArtwork[] = [];
      const maxLen = Math.max(
        cathLibList.length,
        sdcasonList.length,
        cmaList.length,
        articList.length,
        wikiList.length,
        vamList.length
      );
      for (let i = 0; i < maxLen; i++) {
        if (cathLibList[i]) combined.push(cathLibList[i]);
        if (sdcasonList[i]) combined.push(sdcasonList[i]);
        if (cmaList[i]) combined.push(cmaList[i]);
        if (articList[i]) combined.push(articList[i]);
        if (wikiList[i]) combined.push(wikiList[i]);
        if (vamList[i]) combined.push(vamList[i]);
      }

      if (combined.length === 0) {
        res.status(404).json({ error: 'No se encontraron obras disponibles para esa búsqueda.' });
        return;
      }

      const chosen = combined[(dateSeed + numericOffset) % combined.length];
      const ai = getAiClient();

      if (ai) {
        try {
          const prompt = [
            `Traduce y redacta en español culto y sobrio la ficha de esta obra de arte eclesial real de museo para un seminarista católico:`,
            `- Obra original: ${chosen.title}`,
            `- Autor/Escuela: ${chosen.artist}`,
            `- Museo / Fuente: ${chosen.museum}`,
            `- Fecha: ${chosen.year}`,
            `- Técnica: ${chosen.medium}`,
            `- Contexto museográfico: ${chosen.description}`,
            `- Celebración litúrgica del día (${date}): ${celebrationTitle} (${season})`,
            `Entrega JSON estricto con: title, artist, museumOrSource, yearOrPeriod, styleAndTechnique (1 frase), iconography (1-2 frases sobre los símbolos cristianos de la obra), liturgicalMeaning (1-2 frases conectando la obra con la oración del día).`,
          ].join('\n');

          const interaction = await withTimeout(
            ai.interactions.create({
              model: 'gemini-3.5-flash-lite',
              input: prompt,
              store: false,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    artist: { type: 'string' },
                    museumOrSource: { type: 'string' },
                    yearOrPeriod: { type: 'string' },
                    styleAndTechnique: { type: 'string' },
                    iconography: { type: 'string' },
                    liturgicalMeaning: { type: 'string' },
                  },
                  required: [
                    'title',
                    'artist',
                    'museumOrSource',
                    'yearOrPeriod',
                    'styleAndTechnique',
                    'iconography',
                    'liturgicalMeaning',
                  ],
                },
              },
            }),
            13000
          );

          const enriched = interaction
            ? safeParseJson<{
                title?: string;
                artist?: string;
                museumOrSource?: string;
                yearOrPeriod?: string;
                styleAndTechnique?: string;
                iconography?: string;
                liturgicalMeaning?: string;
              }>(interaction.output_text)
            : null;

          if (enriched?.title) {
            const payload = {
              artwork: {
                id: `${chosen.id}-${date}-${numericOffset}`,
                imagePath: chosen.imageUrl,
                imageAlt: `Obra de arte eclesial: ${enriched.title} (${enriched.museumOrSource || chosen.museum})`,
                title: enriched.title,
                artist: enriched.artist || chosen.artist,
                museumOrSource: enriched.museumOrSource || chosen.museum,
                yearOrPeriod: enriched.yearOrPeriod || chosen.year,
                sourceUrl: chosen.sourceUrl,
                styleAndTechnique: enriched.styleAndTechnique || chosen.medium,
                iconography: enriched.iconography || chosen.description,
                liturgicalMeaning:
                  enriched.liturgicalMeaning ||
                  `Contemplación estética al servicio de la oración de ${celebrationTitle || season}.`,
              },
            };
            boundedCacheSet(
              artworkCache,
              artworkCacheKey,
              { expiresAt: Date.now() + ARTWORK_CACHE_TTL_MS, payload },
              120
            );
            res.json(payload);
            return;
          }
        } catch {
          // Fall through gracefully to raw museum metadata
        }
      }

      const fallbackTitleEs = translateCommonMuseumTermsToSpanish(chosen.title);
      const fallbackMediumEs = translateCommonMuseumTermsToSpanish(chosen.medium);
      const payload = {
        artwork: {
          id: `${chosen.id}-${date}-${numericOffset}`,
          imagePath: chosen.imageUrl,
          imageAlt: `Obra de arte eclesial: ${fallbackTitleEs} (${chosen.museum})`,
          title: fallbackTitleEs,
          artist: chosen.artist,
          museumOrSource: chosen.museum,
          yearOrPeriod: chosen.year,
          sourceUrl: chosen.sourceUrl,
          styleAndTechnique: fallbackMediumEs,
          iconography: `Obra sagrada conservada en ${chosen.museum} (${chosen.year}).`,
          liturgicalMeaning: `Obra sagrada consultada en ${chosen.museum} para iluminar la contemplación de ${celebrationTitle || season}.`,
        },
      };
      boundedCacheSet(
        artworkCache,
        artworkCacheKey,
        { expiresAt: Date.now() + ARTWORK_CACHE_TTL_MS, payload },
        120
      );
      res.json(payload);
    } catch (err) {
      console.error('[api/artwork]', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Error al consultar acervos de museos.' });
    }
  });

  // Multi-source daily Santoral aggregation (Vatican News, Santopedia, Catholic.net RSS, Evangelizo)
  router.post('/santoral', async (req, res) => {
    const parsedDate = parseValidIsoDate(req.body?.date);
    if (!parsedDate) {
      res.status(400).json({ error: 'Formato de fecha inválido o fuera de rango (esperado YYYY-MM-DD).' });
      return;
    }

    const rawDate = parsedDate.iso;
    const forceRefresh = req.body?.force === true;
    if (!forceRefresh) {
      const cached = santoralCache.get(rawDate);
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader('X-Cache', 'HIT');
        res.json(cached.payload);
        return;
      }
      const existing = inFlightSantoral.get(rawDate);
      if (existing) {
        const shared = await existing;
        res.setHeader('X-Cache', 'COALESCED');
        res.status(shared.status).json(shared.payload);
        return;
      }
    }
    res.setHeader('X-Cache', forceRefresh ? 'BYPASS' : 'MISS');
    const santoralDeferred = createDeferred<{ status: number; payload: unknown }>();
    let santoralSettled = false;
    const settleSantoral = (status: number, payload: unknown) => {
      if (!santoralSettled) {
        santoralSettled = true;
        inFlightSantoral.delete(rawDate);
        santoralDeferred.resolve({ status, payload });
      }
    };
    if (!forceRefresh) {
      boundedCacheSet(inFlightSantoral, rawDate, santoralDeferred.promise, 60);
    }
    const yyyy = parsedDate.yyyyStr;
    const mm = parsedDate.mmStr;
    const dd = parsedDate.ddStr;
    const ddNum = parsedDate.dd;
    const MONTHS_ES_SLUG = [
      'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
      'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
    ];
    const monthSlug = MONTHS_ES_SLUG[Math.max(0, Math.min(11, parsedDate.mm - 1))];

    const vaticanUrl = `https://www.vaticannews.va/es/santos/${mm}/${dd}.html`;
    const santopediaUrl = `https://www.santopedia.com/santoral/${ddNum}-de-${monthSlug}`;
    const catholicNetUrl = 'https://www.es.catholic.net/rss/santoral.xml';
    const evangelizoUrl = `https://feed.evangelizo.org/v2/reader.php?date=${yyyy}${mm}${dd}&type=saint&lang=SP`;

    const fetchTextSafe = async (url: string, timeoutMs = 4800): Promise<string | null> => {
      try {
        const resp = await fetch(url, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xml,application/xhtml+xml;q=0.9',
            'Accept-Language': 'es-ES,es;q=0.9',
          },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!resp.ok) return null;
        return await resp.text();
      } catch {
        return null;
      }
    };

    try {
      const [vaticanHtml, santopediaHtml, catholicNetXml, evangelizoHtml] = await Promise.all([
        fetchTextSafe(vaticanUrl, 5200),
        fetchTextSafe(santopediaUrl, 4800),
        fetchTextSafe(catholicNetUrl, 4200),
        fetchTextSafe(evangelizoUrl, 4500),
      ]);

      const vaticanSaints = vaticanHtml
        ? parseVaticanNewsSantoralList(vaticanHtml, rawDate, vaticanUrl)
        : [];
      const santopediaSaints = santopediaHtml
        ? parseSantopediaSantoralList(santopediaHtml, rawDate, santopediaUrl)
        : [];
      const nowIso = new Date().toISOString().slice(0, 10);
      // Catholic.net RSS always returns "today's" saints — include only when queried date matches server today (or within same month/day)
      const isTodayMmDd = rawDate.slice(5) === nowIso.slice(5);
      const catholicNetSaints =
        catholicNetXml && isTodayMmDd
          ? parseCatholicNetSantoralRss(catholicNetXml, rawDate)
          : [];
      const evangelizoSaints = evangelizoHtml
        ? parseEvangelizoSaintsList(evangelizoHtml, rawDate, evangelizoUrl)
        : [];

      // Enrich top 3 Vatican News saints with full biography page
      const detailTargets = vaticanSaints
        .map((saint, idx) => ({ saint, idx }))
        .filter((item) => Boolean(item.saint.detailUrl))
        .slice(0, 3);

      await Promise.all(
        detailTargets.map(async ({ saint, idx }) => {
          try {
            const detailUrl = saint.detailUrl!;
            const parsedUrl = new URL(detailUrl);
            if (
              parsedUrl.protocol !== 'https:' ||
              parsedUrl.hostname !== 'www.vaticannews.va' ||
              !parsedUrl.pathname.startsWith('/es/santos/')
            ) {
              return;
            }
            const detailHtml = await fetchTextSafe(detailUrl, 3200);
            if (!detailHtml) return;
            const detail = parseVaticanNewsSaintDetail(detailHtml);
            if (detail.biographyParagraphs.length > 0) {
              vaticanSaints[idx] = {
                ...vaticanSaints[idx],
                biographyParagraphs: detail.biographyParagraphs,
                biography: detail.biographyParagraphs.join(' '),
                ...(detail.spiritualQuote ? { spiritualQuote: detail.spiritualQuote } : {}),
              };
            }
          } catch {
            // Keep summary if detail fetch times out
          }
        })
      );

      // Merge all 4 sources without false collisions
      const strippedVatican = vaticanSaints.map(({ detailUrl: _omit, ...rest }) => rest);
      const mergedSaints = mergeSantoralLists(
        [],
        strippedVatican,
        santopediaSaints,
        catholicNetSaints,
        evangelizoSaints
      );

      if (mergedSaints.length === 0) {
        const notFoundBody = {
          error: 'No se encontraron entradas del santoral para la fecha seleccionada.',
        };
        settleSantoral(404, notFoundBody);
        res.status(404).json(notFoundBody);
        return;
      }

      // Portrait fallback via Wikimedia Commons if no Vatican News portrait was found
      if (!mergedSaints.some((s) => Boolean(s.imageUrl))) {
        const primaryTargets = mergedSaints.slice(0, 2);
        await Promise.all(
          primaryTargets.map(async (saint, idx) => {
            const portrait = await fetchSaintWikimediaPortrait(saint.name);
            if (portrait) {
              mergedSaints[idx] = {
                ...mergedSaints[idx],
                imageUrl: portrait.imageUrl,
                imageCaption: portrait.imageCaption,
              };
            }
          })
        );
      }

      const activeSources = [
        { name: 'Vatican News', url: vaticanUrl, count: strippedVatican.length },
        { name: 'Santopedia', url: santopediaUrl, count: santopediaSaints.length },
        { name: 'Catholic.net', url: 'https://es.catholic.net/op/santoral/', count: catholicNetSaints.length },
        { name: 'Evangelizo', url: 'https://evangeliodeldia.org/', count: evangelizoSaints.length },
      ].filter((s) => s.count > 0);

      const payload = {
        date: rawDate,
        saints: mergedSaints,
        sourceName: activeSources.map((s) => s.name).join(' · ') || 'Martirologio Romano',
        sourceUrl: activeSources[0]?.url || vaticanUrl,
        sources: activeSources,
      };
      if (mergedSaints.length > 0) {
        boundedCacheSet(
          santoralCache,
          rawDate,
          { expiresAt: Date.now() + SANTORAL_CACHE_TTL_MS, payload },
          60
        );
      }
      settleSantoral(200, payload);
      res.json(payload);
    } catch (err) {
      console.error('[api/santoral]', err instanceof Error ? err.message : err);
      const errBody = { error: 'Error al consultar el santoral del día.' };
      settleSantoral(502, errBody);
      res.status(502).json(errBody);
    } finally {
      settleSantoral(502, { error: 'Error al consultar el santoral del día.' });
    }
  });

  // Live catalog of liturgical rituals from liturgiapapal.org
  const RITUAL_CATEGORY_SOURCES: Array<{
    category: Exclude<RitualCategory, 'Todos'>;
    url: string;
  }> = [
    {
      category: 'Libros y Rituales',
      url: 'https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos.html',
    },
    {
      category: 'Sacramentos',
      url: 'https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentos.html',
    },
    {
      category: 'Sacramentales',
      url: 'https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentales.html',
    },
    {
      category: 'Liturgia Episcopal',
      url: 'https://liturgiapapal.org/index.php/manual-de-liturgia/liturgia-episcopal.html',
    },
    {
      category: 'Ritos del Año',
      url: 'https://liturgiapapal.org/index.php/manual-de-liturgia/ritos-durante-el-a%C3%B1o.html',
    },
  ];

  let ritualCatalogCache: { expiresAt: number; items: RitualSummary[] } | null = null;
  const ritualDetailCache = new Map<string, { expiresAt: number; detail: RitualDetail }>();

  const handleRitualesCatalog = async (_req: express.Request, res: express.Response) => {
    res.json({
      items: LITURGIA_PAPAL_RITUALS_SEED,
      sourceUrl: 'https://liturgiapapal.org/',
    });
  };

  router.route('/rituales').get(handleRitualesCatalog).post(handleRitualesCatalog);

  // Return verified PDF attachments for an individual ritual or direct PDF URL from liturgiapapal.org
  router.post('/rituales/detail', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const safeDirectPdf = isSafeLiturgiaPapalPdfUrl(rawUrl);
    const safeUrl = safeDirectPdf || isSafeLiturgiaPapalUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).json({ error: 'URL de ritual inválida o fuera de liturgiapapal.org.' });
      return;
    }

    const rawCategory = req.body?.category;
    const category: Exclude<RitualCategory, 'Todos'> =
      rawCategory === 'Libros y Rituales' ||
      rawCategory === 'Sacramentos' ||
      rawCategory === 'Sacramentales' ||
      rawCategory === 'Liturgia Episcopal' ||
      rawCategory === 'Ritos del Año'
        ? rawCategory
        : 'Sacramentos';

    const safeTitle =
      typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 180) : undefined;

    // 1) Seeded verified entry -> return immediately with original PDFs
    const seeded = findSeedRitualDetail(safeUrl);
    if (seeded?.pdfAttachments?.length) {
      res.json({ ritual: seeded });
      return;
    }

    // 2) Direct PDF URL hosted on liturgiapapal.org -> return immediately without HTML parsing
    if (safeDirectPdf) {
      const title = safeTitle || 'Documento original de Liturgia Papal';
      res.json({
        ritual: {
          id: `ritual-pdf-${Buffer.from(safeDirectPdf).toString('base64url').slice(0, 14)}`,
          title,
          category,
          url: safeDirectPdf,
          sourceName: 'Liturgia Papal (liturgiapapal.org)',
          pdfAttachments: [{ title, url: safeDirectPdf }],
          sections: [],
        },
      });
      return;
    }
    const safeSummary =
      typeof req.body?.summary === 'string' ? req.body.summary.trim().slice(0, 500) : undefined;

    const resolveFallback = () => {
      const hasFullCuratedSeed = Boolean(
        LITURGIA_PAPAL_RITUAL_DETAILS_BY_URL[safeUrl] ||
          findSeedRitualDetail(safeUrl)
      );
      const fallbackDetail = findSeedRitualDetail(safeUrl, {
        title: safeTitle || 'Ritual de Liturgia Papal',
        category,
        summary: safeSummary,
      });
      return {
        fallbackDetail,
        isSummaryOnly: !hasFullCuratedSeed,
      };
    };

    try {
      const forceRitualRefresh = req.body?.force === true;
      const cached = !forceRitualRefresh ? ritualDetailCache.get(safeUrl) : undefined;
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader('X-Cache', 'HIT');
        res.json({ ritual: cached.detail });
        return;
      }
      res.setHeader('X-Cache', forceRitualRefresh ? 'BYPASS' : 'MISS');

      const page = await fetchSafePageHtml(safeUrl, 8000);
      if (page.ok) {
        const detail = parseLiturgiaPapalRitualArticle(page.html, safeUrl, category);
        if (detail) {
          const seedDetail = findSeedRitualDetail(safeUrl);
          const mergedDetail: RitualDetail =
            !detail.pdfAttachments?.length && seedDetail?.pdfAttachments?.length
              ? { ...detail, pdfAttachments: seedDetail.pdfAttachments }
              : detail;
          boundedCacheSet(
            ritualDetailCache,
            safeUrl,
            {
              expiresAt: Date.now() + RITUAL_DETAIL_CACHE_TTL_MS,
              detail: mergedDetail,
            },
            MAX_RITUAL_DETAIL_CACHE
          );
          res.json({ ritual: mergedDetail });
          return;
        }
      }

      const { fallbackDetail, isSummaryOnly } = resolveFallback();
      if (fallbackDetail) {
        res.json({
          ritual: fallbackDetail,
          fallback: true,
          isSummaryOnly,
        });
        return;
      }

      res.status(502).json({ error: 'No se pudo descargar el texto de este ritual.' });
    } catch {
      const { fallbackDetail, isSummaryOnly } = resolveFallback();
      if (fallbackDetail) {
        res.json({
          ritual: fallbackDetail,
          fallback: true,
          isSummaryOnly,
        });
        return;
      }
      res.status(502).json({ error: 'Error al leer el ritual desde liturgiapapal.org.' });
    }
  });

  // Safe SSRF-validated download proxy for original PDF attachments hosted on liturgiapapal.org
  router.get('/rituales/pdf', proxyRouteLimiter, async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const safePdfUrl = isSafeLiturgiaPapalPdfUrl(rawUrl);
    if (!safePdfUrl) {
      res.status(400).json({ error: 'URL de PDF inválida o fuera de liturgiapapal.org.' });
      return;
    }

    const requestedName =
      typeof req.query.filename === 'string' ? req.query.filename.trim() : '';
    const fallbackName = (() => {
      try {
        const seg = new URL(safePdfUrl).pathname.split('/').pop() || 'ritual-liturgia-papal.pdf';
        return decodeURIComponent(seg);
      } catch {
        return 'ritual-liturgia-papal.pdf';
      }
    })();

    const cleanFileName = sanitizePdfFilename(requestedName || fallbackName, 'ritual-liturgia-papal');

    try {
      const result = await fetchSafeLiturgiaPapalPdfBuffer(safePdfUrl, MAX_SINGLE_PDF_BYTES, 15000);
      if (!result.ok) {
        const status = result.reason === 'too_large' ? 413 : 502;
        const msg =
          result.reason === 'redirect'
            ? 'Redirección no permitida para el PDF original.'
            : result.reason === 'too_large'
              ? 'El PDF original excede el tamaño máximo permitido.'
              : result.reason === 'invalid'
                ? 'El archivo remoto no es un documento PDF válido.'
                : 'No se pudo obtener el PDF original desde liturgiapapal.org.';
        res.status(status).json({ error: msg });
        return;
      }

      const inlineMode = req.query.inline === '1' || req.query.inline === 'true';
      const encodedName = encodeURIComponent(`${cleanFileName}.pdf`);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Length', String(result.buffer.byteLength));
      res.setHeader('Accept-Ranges', 'none');
      res.setHeader(
        'Content-Disposition',
        `${inlineMode ? 'inline' : 'attachment'}; filename="${cleanFileName}.pdf"; filename*=UTF-8''${encodedName}`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(result.buffer);
    } catch {
      res.status(502).json({
        error: 'Tiempo de espera agotado al descargar el PDF original de liturgiapapal.org.',
      });
    }
  });

  // Losslessly concatenate multi-part original PDFs from liturgiapapal.org into one single original PDF
  router.get('/rituales/pdf-bundle', proxyRouteLimiter, async (req, res) => {
    const rawUrls = typeof req.query.urls === 'string' ? req.query.urls.trim() : '';
    const rawList = rawUrls
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean)
      .slice(0, 10);

    const safeUrls: string[] = [];
    for (const candidate of rawList) {
      const safe = isSafeLiturgiaPapalPdfUrl(candidate);
      if (safe && !safeUrls.includes(safe)) {
        safeUrls.push(safe);
      }
    }

    if (safeUrls.length === 0) {
      res.status(400).json({ error: 'No se proporcionaron URLs válidas de PDFs de liturgiapapal.org.' });
      return;
    }

    const requestedName =
      typeof req.query.filename === 'string' ? req.query.filename.trim() : '';
    const cleanFileName = sanitizePdfFilename(requestedName, 'ritual-liturgia-papal-original');

    try {
      const results = await Promise.all(
        safeUrls.map((url) => fetchSafeLiturgiaPapalPdfBuffer(url, MAX_SINGLE_PDF_BYTES, 15000))
      );

      const validBuffers: Buffer[] = [];
      let totalBytes = 0;
      for (const r of results) {
        if (!r.ok) continue;
        if (totalBytes + r.buffer.byteLength > MAX_BUNDLE_PDF_BYTES) break;
        totalBytes += r.buffer.byteLength;
        validBuffers.push(r.buffer);
      }

      if (validBuffers.length === 0) {
        res.status(502).json({
          error: 'No se pudieron obtener los archivos PDF originales desde liturgiapapal.org.',
        });
        return;
      }

      if (validBuffers.length === 1) {
        const encodedSingle = encodeURIComponent(`${cleanFileName}.pdf`);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Length', String(validBuffers[0].byteLength));
        res.setHeader('Accept-Ranges', 'none');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${cleanFileName}.pdf"; filename*=UTF-8''${encodedSingle}`
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.send(validBuffers[0]);
        return;
      }

      const merged = await PDFDocument.create();
      for (const buf of validBuffers) {
        const srcDoc = await PDFDocument.load(buf, { ignoreEncryption: true });
        const copiedPages = await merged.copyPages(srcDoc, srcDoc.getPageIndices());
        for (const page of copiedPages) {
          merged.addPage(page);
        }
      }

      const mergedBytes = Buffer.from(await merged.save());
      const encodedMerged = encodeURIComponent(`${cleanFileName}.pdf`);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Length', String(mergedBytes.byteLength));
      res.setHeader('Accept-Ranges', 'none');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${cleanFileName}.pdf"; filename*=UTF-8''${encodedMerged}`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(mergedBytes);
    } catch {
      res.status(502).json({
        error: 'No se pudo reunir el documento PDF original de liturgiapapal.org.',
      });
    }
  });

  // Mount under both /api (standard Express & preserved paths) and / (rewritten Vercel serverless paths)
  app.use('/api', router);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ruta de API no encontrada.' });
  });
  app.use('/', router);

  // Clean JSON error handler (handles malformed JSON payloads without leaking stack traces)
  app.use(
    (
      err: { status?: number; type?: string; message?: string },
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      if (err?.type === 'entity.parse.failed') {
        res.status(400).json({ error: 'Cuerpo JSON inválido en la solicitud.' });
        return;
      }
      if (err?.type === 'entity.too.large') {
        res.status(413).json({ error: 'La solicitud excede el tamaño máximo permitido.' });
        return;
      }
      console.error(`[api] ${req.method} ${req.path}`, err?.message || err);
      res.status(err?.status && err.status >= 400 && err.status < 600 ? err.status : 500).json({
        error: 'Error interno del servidor.',
      });
    }
  );

  return app;
}

const app = createApiApp();
export default app;
