import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import {
  adaptMonicionesLocally,
  buildDailyLiturgyBundle,
  buildDailyReflections,
  buildEuchologyForDay,
  buildHourPreparation,
  formatIsoDate,
  getCanonicalHourForTime,
  orderJaculatoriasByTime,
  selectSacredArtworkForDay,
} from './lib/liturgyEngine';
import { mergeSantoralLists } from './lib/santoralParser';
import type { IntermediaSubHour } from './lib/liturgyHoursParser';
import {
  CLIENT_FRESHNESS_TTL_MS,
  REVALIDATION_CHECK_INTERVAL_MS,
  getRetryDelayMs,
  resolveAutoDate,
  resolveAutoHour,
  shouldRevalidateEntry,
} from './lib/freshness';
import {
  DEFAULT_RITUAL_DETAIL,
  findSeedRitualDetail,
  LITURGIA_PAPAL_RITUALS_SEED,
} from './lib/ritualesSeed';
import type {
  AngelusEntry,
  AppRoute,
  CanonicalHour,
  CelebrationRank,
  DailyReadings,
  EuchologySet,
  LiveLiturgyHourResponse,
  LiveReadingsResponse,
  LiveSantoralResponse,
  LiturgySourceId,
  MonicionesSet,
  NewsCategory,
  NewsItem,
  PatristicReflection,
  ReadingsSourceId,
  RitualDetail,
  RitualSummary,
  SacredArtwork,
  SaintEntry,
} from './types/liturgy';
import { Header } from './components/Header';
import { LiturgicalHero } from './components/LiturgicalHero';
import { VerbumLogo } from './components/VerbumLogo';
import { VerbumIntro } from './components/VerbumIntro';

const LiturgyHoursWorkbench = lazy(() =>
  import('./components/LiturgyHoursWorkbench').then((m) => ({ default: m.LiturgyHoursWorkbench }))
);
const ReadingsSection = lazy(() =>
  import('./components/ReadingsSection').then((m) => ({ default: m.ReadingsSection }))
);
const SantoralSection = lazy(() =>
  import('./components/SantoralSection').then((m) => ({ default: m.SantoralSection }))
);
const AngelusSection = lazy(() =>
  import('./components/AngelusSection').then((m) => ({ default: m.AngelusSection }))
);
const ReflectionsAndJaculatorias = lazy(() =>
  import('./components/ReflectionsAndJaculatorias').then((m) => ({
    default: m.ReflectionsAndJaculatorias,
  }))
);
const MonicionesSection = lazy(() =>
  import('./components/MonicionesSection').then((m) => ({ default: m.MonicionesSection }))
);
const RitualesSection = lazy(() =>
  import('./components/RitualesSection').then((m) => ({ default: m.RitualesSection }))
);
const NewsSection = lazy(() =>
  import('./components/NewsSection').then((m) => ({ default: m.NewsSection }))
);

async function readJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    const raw = await res.text();
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

const VALID_ROUTES: AppRoute[] = [
  'inicio',
  'liturgia',
  'lecturas',
  'santoral',
  'angelus',
  'reflexiones',
  'moniciones',
  'rituales',
  'noticias',
];

function parseRouteFromHash(): AppRoute {
  try {
    const raw = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
    if (!raw || raw === 'inicio') return 'inicio';
    if ((VALID_ROUTES as string[]).includes(raw)) {
      return raw as AppRoute;
    }
    return 'inicio';
  } catch {
    return 'inicio';
  }
}


export default function App() {
  const [currentRoute, setCurrentRoute] = useState<AppRoute>(() => parseRouteFromHash());
  const [selectedDate, setSelectedDate] = useState<string>(() => formatIsoDate(new Date()));
  const hasManualDateRef = useRef(false);
  const bundle = useMemo(() => buildDailyLiturgyBundle(selectedDate), [selectedDate]);

  const [selectedRank, setSelectedRank] = useState<CelebrationRank>(bundle.day.defaultRank);
  const [selectedHour, setSelectedHour] = useState<CanonicalHour>(
    () => getCanonicalHourForTime().hour
  );
  const [selectedSubHour, setSelectedSubHour] = useState<IntermediaSubHour>(
    () => getCanonicalHourForTime().subHour
  );
  const hasManualHourRef = useRef(false);
  const selectedHourRef = useRef<CanonicalHour>(selectedHour);
  const selectedSubHourRef = useRef<IntermediaSubHour>(selectedSubHour);
  selectedHourRef.current = selectedHour;
  selectedSubHourRef.current = selectedSubHour;

  const [liturgySourceId, setLiturgySourceId] = useState<LiturgySourceId>('github');
  const [liveLiturgyHour, setLiveLiturgyHour] = useState<LiveLiturgyHourResponse | null>(null);
  const [liturgySyncLoading, setLiturgySyncLoading] = useState(false);
  const [liturgySyncError, setLiturgySyncError] = useState<string | null>(null);
  const [liturgyReloadNonce, setLiturgyReloadNonce] = useState(0);
  const [liturgyAutoSyncNonce, setLiturgyAutoSyncNonce] = useState(0);
  const lastLiturgyNonceRef = useRef(0);
  const liturgyLoadedKeyRef = useRef<string | null>(null);
  const liturgyFetchedAtRef = useRef<number | null>(null);
  const liturgyLoadingRef = useRef(false);
  const liturgyErrorRef = useRef<string | null>(null);
  const liturgyRetryCountRef = useRef(0);

  const [readingsVariant, setReadingsVariant] = useState<'feria' | 'propio_santo'>('feria');
  const readingsVariantRef = useRef(readingsVariant);
  readingsVariantRef.current = readingsVariant;
  const [readingsSourceId, setReadingsSourceId] = useState<ReadingsSourceId>('cem_appostolica');
  const [liveReadings, setLiveReadings] = useState<DailyReadings | null>(null);
  const [liveEuchologyPatch, setLiveEuchologyPatch] = useState<Partial<EuchologySet> | null>(null);
  const [readingsSyncLoading, setReadingsSyncLoading] = useState(false);
  const [readingsSyncError, setReadingsSyncError] = useState<string | null>(null);
  const [readingsReloadNonce, setReadingsReloadNonce] = useState(0);
  const [readingsAutoSyncNonce, setReadingsAutoSyncNonce] = useState(0);
  const lastReadingsNonceRef = useRef(0);
  const readingsLoadedKeyRef = useRef<string | null>(null);
  const readingsFetchedAtRef = useRef<number | null>(null);
  const readingsLoadingRef = useRef(false);
  const readingsErrorRef = useRef<string | null>(null);
  const readingsRetryCountRef = useRef(0);

  // Live daily Santoral state
  const [liveSaints, setLiveSaints] = useState<SaintEntry[] | null>(null);
  const [saintsLoading, setSaintsLoading] = useState(false);
  const [saintsError, setSaintsError] = useState<string | null>(null);
  const [saintsSourceUrl, setSaintsSourceUrl] = useState<string | undefined>(undefined);
  const [saintsReloadNonce, setSaintsReloadNonce] = useState(0);
  const [saintsAutoSyncNonce, setSaintsAutoSyncNonce] = useState(0);
  const lastSaintsNonceRef = useRef(0);
  const saintsLoadedKeyRef = useRef<string | null>(null);
  const saintsFetchedAtRef = useRef<number | null>(null);
  const saintsLoadingRef = useRef(false);
  const saintsErrorRef = useRef<string | null>(null);
  const saintsRetryCountRef = useRef(0);

  const baseEuchology = useMemo(
    () => buildEuchologyForDay(bundle.day, selectedRank),
    [bundle.day, selectedRank]
  );
  const euchology = useMemo(
    () => (liveEuchologyPatch ? { ...baseEuchology, ...liveEuchologyPatch } : baseEuchology),
    [baseEuchology, liveEuchologyPatch]
  );

  const localArtwork = useMemo(
    () => selectSacredArtworkForDay(bundle.day, selectedRank),
    [bundle.day, selectedRank]
  );

  const [artworkOffset, setArtworkOffset] = useState(0);
  const [remoteArtwork, setRemoteArtwork] = useState<SacredArtwork | null>(null);
  const [artworkLoading, setArtworkLoading] = useState(false);

  const hourPrep = useMemo(
    () => buildHourPreparation(bundle.day, selectedHour, selectedRank, euchology),
    [bundle.day, selectedHour, selectedRank, euchology]
  );

  const [customPreces, setCustomPreces] = useState<string[]>(hourPrep.preces.intentions);

  // Current hour (drives which jaculatoria appears first automatically)
  const [currentHour, setCurrentHour] = useState<number>(() => new Date().getHours());

  // Jaculatoria state (defaults to time-of-day prayer; manual override lasts for this visit)
  const [selectedJacId, setSelectedJacId] = useState<string | null>(null);
  const [heroJacCopied, setHeroJacCopied] = useState(false);
  const [listJacCopiedId, setListJacCopiedId] = useState<string | null>(null);

  // Reflections state
  const [reflections, setReflections] = useState<PatristicReflection[]>(bundle.reflections);

  // Moniciones state
  const [occasion, setOccasion] = useState<string>('Celebración ferial ordinaria');
  const [customContext, setCustomContext] = useState<string>('');
  const [moniciones, setMoniciones] = useState<MonicionesSet>(bundle.defaultMoniciones);
  const [monicionesCopied, setMonicionesCopied] = useState(false);

  // News state
  const [newsCategory, setNewsCategory] = useState<NewsCategory>('Todas');
  const [newsItems, setNewsItems] = useState<NewsItem[]>(bundle.news);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);
  const [newsReloadNonce, setNewsReloadNonce] = useState(0);
  const [newsAutoSyncNonce, setNewsAutoSyncNonce] = useState(0);
  const lastNewsNonceRef = useRef(0);
  const hasLiveNewsLoadedRef = useRef(false);
  const newsFetchedAtRef = useRef<number | null>(null);
  const newsLoadingRef = useRef(false);
  const newsErrorRef = useRef<string | null>(null);
  const newsRetryCountRef = useRef(0);

  // Angelus state
  const [angelusEntries, setAngelusEntries] = useState<AngelusEntry[]>(bundle.angelusEntries);
  const [angelusLoading, setAngelusLoading] = useState(false);
  const [angelusError, setAngelusError] = useState<string | null>(null);
  const [angelusReloadNonce, setAngelusReloadNonce] = useState(0);
  const [angelusAutoSyncNonce, setAngelusAutoSyncNonce] = useState(0);
  const lastAngelusNonceRef = useRef(0);
  const angelusLoadedKeyRef = useRef<string | null>(null);
  const angelusFetchedAtRef = useRef<number | null>(null);
  const angelusLoadingRef = useRef(false);
  const angelusErrorRef = useRef<string | null>(null);
  const angelusRetryCountRef = useRef(0);

  const hasMountedRouteEffectRef = useRef(false);
  const handleHourChange = (hour: CanonicalHour) => {
    hasManualHourRef.current = true;
    setSelectedHour(hour);
  };
  const handleSubHourChange = (subHour: IntermediaSubHour) => {
    hasManualHourRef.current = true;
    setSelectedSubHour(subHour);
  };

  // Rituales state (liturgiapapal.org)
  const [ritualsCatalog, setRitualsCatalog] = useState<RitualSummary[]>(LITURGIA_PAPAL_RITUALS_SEED);
  const [ritualsCatalogLoading, setRitualsCatalogLoading] = useState(false);
  const [ritualsCatalogError, setRitualsCatalogError] = useState<string | null>(null);
  const [selectedRitualUrl, setSelectedRitualUrl] = useState<string>(DEFAULT_RITUAL_DETAIL.url);
  const selectedRitualUrlRef = useRef<string>(DEFAULT_RITUAL_DETAIL.url);
  const [activeRitualDetail, setActiveRitualDetail] = useState<RitualDetail | null>(DEFAULT_RITUAL_DETAIL);
  const [ritualDetailLoading, setRitualDetailLoading] = useState(false);
  const [ritualDetailError, setRitualDetailError] = useState<string | null>(null);

  // Copy confirmation state
  const [sheetCopied, setSheetCopied] = useState(false);

  // Sync URL hash changes
  useEffect(() => {
    const onHashChange = () => {
      setCurrentRoute(parseRouteFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateTo = (route: AppRoute) => {
    setCurrentRoute(route);
    const targetHash = route === 'inicio' ? '#/' : `#/${route}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  // Sync dependent defaults when date changes
  useEffect(() => {
    setSelectedRank(bundle.day.defaultRank);
    setReflections(bundle.reflections);
    if (!hasLiveNewsLoadedRef.current) {
      setNewsItems(bundle.news);
    }
    setAngelusEntries(bundle.angelusEntries);
    setAngelusError(null);
    angelusErrorRef.current = null;
    angelusLoadedKeyRef.current = null;
    const nextOccasion =
      bundle.day.defaultRank === 'solemnidad'
        ? 'Solemnidad'
        : bundle.day.defaultRank === 'fiesta'
          ? 'Fiesta importante'
          : 'Celebración ferial ordinaria';
    setOccasion(nextOccasion);
    const nextReadings =
      readingsVariant === 'feria' ? bundle.readingsFeria : bundle.readingsPropio;
    setMoniciones(adaptMonicionesLocally(bundle.day, nextReadings, nextOccasion, customContext));
  }, [bundle]);

  useEffect(() => {
    setArtworkOffset(0);
    setRemoteArtwork(null);
  }, [bundle.day.date, selectedRank]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setArtworkLoading(true);

    fetch('/api/artwork', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        date: bundle.day.date,
        celebrationTitle: bundle.day.celebrationTitle,
        season: bundle.day.season,
        weekdayName: bundle.day.weekdayName,
        rank: selectedRank,
        offset: artworkOffset,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { artwork?: SacredArtwork } | null) => {
        if (!active) return;
        if (data?.artwork?.imagePath) {
          setRemoteArtwork({
            ...data.artwork,
            fallbackImagePath: localArtwork.imagePath,
          });
        }
      })
      .catch(() => {
        // Keep local curated artwork seamlessly if offline or aborted
      })
      .finally(() => {
        if (active) setArtworkLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    bundle.day.date,
    bundle.day.celebrationTitle,
    bundle.day.season,
    bundle.day.weekdayName,
    selectedRank,
    artworkOffset,
    localArtwork.imagePath,
  ]);

  useEffect(() => {
    setCustomPreces(hourPrep.preces.intentions);
  }, [hourPrep.preces.intentions]);

  // Synchronize Liturgia de las Horas automatically with selected source (GitHub first), date & hour
  useEffect(() => {
    const requestKey = `${bundle.day.date}|${selectedHour}|${selectedSubHour}|${liturgySourceId}`;
    const isSameKey = liturgyLoadedKeyRef.current === requestKey;
    const force = liturgyReloadNonce > 0 && lastLiturgyNonceRef.current !== liturgyReloadNonce;
    const controller = new AbortController();
    let active = true;
    let retryTimer: number | null = null;

    if (!isSameKey) {
      setLiveLiturgyHour(null);
      liturgyFetchedAtRef.current = null;
      liturgyRetryCountRef.current = 0;
    }
    liturgyLoadingRef.current = true;
    liturgyErrorRef.current = null;
    setLiturgySyncLoading(true);
    setLiturgySyncError(null);

    fetch('/api/liturgy/source-live', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        date: bundle.day.date,
        hour: selectedHour,
        subHour: selectedSubHour,
        sourceId: liturgySourceId,
        force,
      }),
    })
      .then(async (res) => {
        if (force) lastLiturgyNonceRef.current = liturgyReloadNonce;
        const data = await readJsonSafe<LiveLiturgyHourResponse & { error?: string }>(res);
        if (!res.ok || !data?.sections?.length) {
          throw new Error(data?.error || 'No se pudo sincronizar la fuente seleccionada para esta hora.');
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        liturgyLoadedKeyRef.current = requestKey;
        liturgyFetchedAtRef.current = Date.now();
        liturgyRetryCountRef.current = 0;
        liturgyErrorRef.current = null;
        setLiveLiturgyHour(data);
        setLiturgySyncError(null);
      })
      .catch((err) => {
        if (!active || (err instanceof Error && err.name === 'AbortError')) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo consultar la fuente seleccionada; se muestra el texto base del calendario.';
        liturgyErrorRef.current = msg;
        setLiturgySyncError(msg);
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          const delay = getRetryDelayMs(liturgyRetryCountRef.current);
          if (delay !== null) {
            liturgyRetryCountRef.current += 1;
            retryTimer = window.setTimeout(() => {
              if (active) setLiturgyAutoSyncNonce((n) => n + 1);
            }, delay);
          }
        }
      })
      .finally(() => {
        if (active) {
          liturgyLoadingRef.current = false;
          setLiturgySyncLoading(false);
        }
      });

    return () => {
      active = false;
      liturgyLoadingRef.current = false;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      controller.abort();
    };
  }, [
    bundle.day.date,
    selectedHour,
    selectedSubHour,
    liturgySourceId,
    liturgyReloadNonce,
    liturgyAutoSyncNonce,
  ]);

  // Synchronize daily readings automatically with the selected date & source
  useEffect(() => {
    if (readingsVariant !== 'feria') {
      readingsLoadedKeyRef.current = null;
      readingsFetchedAtRef.current = null;
      readingsLoadingRef.current = false;
      readingsErrorRef.current = null;
      readingsRetryCountRef.current = 0;
      setLiveReadings(null);
      setLiveEuchologyPatch(null);
      setReadingsSyncLoading(false);
      setReadingsSyncError(null);
      return;
    }

    const requestKey = `${bundle.day.date}|${readingsSourceId}`;
    const isSameKey = readingsLoadedKeyRef.current === requestKey;
    const force = readingsReloadNonce > 0 && lastReadingsNonceRef.current !== readingsReloadNonce;
    const controller = new AbortController();
    let active = true;
    let retryTimer: number | null = null;

    if (!isSameKey) {
      setLiveReadings(null);
      setLiveEuchologyPatch(null);
      readingsFetchedAtRef.current = null;
      readingsRetryCountRef.current = 0;
    }
    readingsLoadingRef.current = true;
    readingsErrorRef.current = null;
    setReadingsSyncLoading(true);
    setReadingsSyncError(null);

    fetch('/api/readings/live', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        date: bundle.day.date,
        sourceId: readingsSourceId,
        celebrationTitle: bundle.day.celebrationTitle,
        season: bundle.day.season,
        force,
      }),
    })
      .then(async (res) => {
        if (force) lastReadingsNonceRef.current = readingsReloadNonce;
        const data = await readJsonSafe<LiveReadingsResponse & { error?: string }>(res);
        if (!res.ok || !data?.readings) {
          throw new Error(data?.error || 'No se pudieron sincronizar las lecturas de la fuente.');
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        readingsLoadedKeyRef.current = requestKey;
        readingsFetchedAtRef.current = Date.now();
        readingsRetryCountRef.current = 0;
        readingsErrorRef.current = null;
        setLiveReadings(data.readings);
        setLiveEuchologyPatch(data.euchologyPatch ?? null);
        setReadingsSyncError(null);
      })
      .catch((err) => {
        if (!active || (err instanceof Error && err.name === 'AbortError')) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo consultar la fuente seleccionada; se muestran las lecturas locales del calendario.';
        readingsErrorRef.current = msg;
        setReadingsSyncError(msg);
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          const delay = getRetryDelayMs(readingsRetryCountRef.current);
          if (delay !== null) {
            readingsRetryCountRef.current += 1;
            retryTimer = window.setTimeout(() => {
              if (active) setReadingsAutoSyncNonce((n) => n + 1);
            }, delay);
          }
        }
      })
      .finally(() => {
        if (active) {
          readingsLoadingRef.current = false;
          setReadingsSyncLoading(false);
        }
      });

    return () => {
      active = false;
      readingsLoadingRef.current = false;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      controller.abort();
    };
  }, [
    bundle.day.date,
    bundle.day.celebrationTitle,
    bundle.day.season,
    readingsSourceId,
    readingsVariant,
    readingsReloadNonce,
    readingsAutoSyncNonce,
  ]);

  const activeReadings =
    readingsVariant === 'feria' ? (liveReadings ?? bundle.readingsFeria) : bundle.readingsPropio;

  // Synchronize daily Santoral automatically whenever selected date changes or revalidates
  useEffect(() => {
    const requestKey = bundle.day.date;
    const isSameKey = saintsLoadedKeyRef.current === requestKey;
    const force = saintsReloadNonce > 0 && lastSaintsNonceRef.current !== saintsReloadNonce;
    const controller = new AbortController();
    let active = true;
    let retryTimer: number | null = null;

    if (!isSameKey) {
      setLiveSaints(null);
      saintsFetchedAtRef.current = null;
      saintsRetryCountRef.current = 0;
    }
    saintsLoadingRef.current = true;
    saintsErrorRef.current = null;
    setSaintsLoading(true);
    setSaintsError(null);
    const mm = bundle.day.date.slice(5, 7);
    const dd = bundle.day.date.slice(8, 10);
    setSaintsSourceUrl(`https://www.vaticannews.va/es/santos/${mm}/${dd}.html`);

    fetch('/api/santoral', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ date: bundle.day.date, force }),
    })
      .then(async (res) => {
        if (force) lastSaintsNonceRef.current = saintsReloadNonce;
        const data = await readJsonSafe<Partial<LiveSantoralResponse> & { error?: string }>(res);
        if (!res.ok || !Array.isArray(data?.saints) || data.saints.length === 0) {
          throw new Error(data?.error || 'No se pudo sincronizar el santoral en línea.');
        }
        return data as LiveSantoralResponse;
      })
      .then((data) => {
        if (!active) return;
        saintsLoadedKeyRef.current = requestKey;
        saintsFetchedAtRef.current = Date.now();
        saintsRetryCountRef.current = 0;
        saintsErrorRef.current = null;
        setLiveSaints(mergeSantoralLists(bundle.saints, data.saints));
        setSaintsSourceUrl(data.sourceUrl);
        setSaintsError(null);
      })
      .catch((err) => {
        if (!active || (err instanceof Error && err.name === 'AbortError')) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo consultar el santoral en línea; se muestra la base local.';
        saintsErrorRef.current = msg;
        setSaintsError(msg);
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          const delay = getRetryDelayMs(saintsRetryCountRef.current);
          if (delay !== null) {
            saintsRetryCountRef.current += 1;
            retryTimer = window.setTimeout(() => {
              if (active) setSaintsAutoSyncNonce((n) => n + 1);
            }, delay);
          }
        }
      })
      .finally(() => {
        if (active) {
          saintsLoadingRef.current = false;
          setSaintsLoading(false);
        }
      });

    return () => {
      active = false;
      saintsLoadingRef.current = false;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      controller.abort();
    };
  }, [bundle.day.date, bundle.saints, saintsReloadNonce, saintsAutoSyncNonce]);

  const activeSaints = liveSaints ?? bundle.saints;

  // Keep daily reflections & moniciones tied to the selected day & its active live readings
  useEffect(() => {
    const readingLocal = buildDailyReflections(bundle.day, activeReadings);
    setReflections(readingLocal);
    if (liveReadings) {
      setMoniciones(adaptMonicionesLocally(bundle.day, activeReadings, occasion, customContext));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    bundle.day,
    liveReadings,
    activeReadings.primeraLectura.citation,
    activeReadings.salmoResponsorial.citation,
    activeReadings.evangelio.citation,
    activeReadings.primeraLectura.paragraphs,
    activeReadings.evangelio.paragraphs,
    activeReadings.salmoResponsorial.response,
  ]);

  // Synchronize Angelus speech & current Pope photo automatically when date/season changes or revalidates
  useEffect(() => {
    const requestKey = `${bundle.day.date}|${bundle.day.season}`;
    const isSameKey = angelusLoadedKeyRef.current === requestKey;
    const force = angelusReloadNonce > 0 && lastAngelusNonceRef.current !== angelusReloadNonce;
    const controller = new AbortController();
    let active = true;
    let retryTimer: number | null = null;

    if (!isSameKey) {
      angelusFetchedAtRef.current = null;
      angelusRetryCountRef.current = 0;
    }
    angelusLoadingRef.current = true;
    angelusErrorRef.current = null;
    setAngelusLoading(true);
    setAngelusError(null);

    fetch('/api/angelus', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ date: bundle.day.date, season: bundle.day.season, force }),
    })
      .then(async (res) => {
        if (force) lastAngelusNonceRef.current = angelusReloadNonce;
        const data = await readJsonSafe<{ entries?: AngelusEntry[]; error?: string }>(res);
        if (!res.ok || !Array.isArray(data?.entries) || data.entries.length === 0) {
          throw new Error(data?.error || 'No se pudo consultar el Ángelus en vivo.');
        }
        return data.entries;
      })
      .then((entries) => {
        if (!active) return;
        angelusLoadedKeyRef.current = requestKey;
        angelusFetchedAtRef.current = Date.now();
        angelusRetryCountRef.current = 0;
        angelusErrorRef.current = null;
        setAngelusEntries(entries);
        setAngelusError(null);
      })
      .catch((err) => {
        if (!active || (err instanceof Error && err.name === 'AbortError')) return;
        const msg =
          err instanceof Error ? err.message : 'Error de conexión al consultar el Ángelus.';
        angelusErrorRef.current = msg;
        if (force) {
          setAngelusError(msg);
        }
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          const delay = getRetryDelayMs(angelusRetryCountRef.current);
          if (delay !== null) {
            angelusRetryCountRef.current += 1;
            retryTimer = window.setTimeout(() => {
              if (active) setAngelusAutoSyncNonce((n) => n + 1);
            }, delay);
          }
        }
      })
      .finally(() => {
        if (active) {
          angelusLoadingRef.current = false;
          setAngelusLoading(false);
        }
      });

    return () => {
      active = false;
      angelusLoadingRef.current = false;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      controller.abort();
    };
  }, [bundle.day.date, bundle.day.season, angelusReloadNonce, angelusAutoSyncNonce]);

  // Keep real EWTN News / Vatican / CEM / Mexico / Veracruz news fresh across date changes & visits
  useEffect(() => {
    const force = newsReloadNonce > 0 && lastNewsNonceRef.current !== newsReloadNonce;
    const controller = new AbortController();
    let active = true;
    let retryTimer: number | null = null;

    newsLoadingRef.current = true;
    newsErrorRef.current = null;
    setNewsLoading(true);
    setNewsError(null);

    fetch('/api/news', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ date: selectedDate, force }),
    })
      .then(async (res) => {
        if (force) lastNewsNonceRef.current = newsReloadNonce;
        const data = await readJsonSafe<{ items?: NewsItem[]; error?: string }>(res);
        if (!res.ok || !Array.isArray(data?.items) || data.items.length === 0) {
          throw new Error(data?.error || 'No se pudieron actualizar las noticias en vivo.');
        }
        return data.items;
      })
      .then((items) => {
        if (!active) return;
        hasLiveNewsLoadedRef.current = true;
        newsFetchedAtRef.current = Date.now();
        newsRetryCountRef.current = 0;
        newsErrorRef.current = null;
        setNewsItems(items);
        setNewsError(null);
      })
      .catch((err) => {
        if (!active || (err instanceof Error && err.name === 'AbortError')) return;
        const msg =
          err instanceof Error ? err.message : 'Error de conexión al actualizar noticias.';
        newsErrorRef.current = msg;
        if (force) {
          setNewsError(msg);
        }
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          const delay = getRetryDelayMs(newsRetryCountRef.current);
          if (delay !== null) {
            newsRetryCountRef.current += 1;
            retryTimer = window.setTimeout(() => {
              if (active) setNewsAutoSyncNonce((n) => n + 1);
            }, delay);
          }
        }
      })
      .finally(() => {
        if (active) {
          newsLoadingRef.current = false;
          setNewsLoading(false);
        }
      });

    return () => {
      active = false;
      newsLoadingRef.current = false;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      controller.abort();
    };
  }, [selectedDate, newsReloadNonce, newsAutoSyncNonce]);

  // Automatic clock rollover (date & canonical hour) + stale data revalidation
  const triggerFreshnessCheck = () => {
    if (document.visibilityState === 'hidden') return;
    const now = new Date();
    const nextHourOfDay = now.getHours();
    setCurrentHour((prev) => (prev === nextHourOfDay ? prev : nextHourOfDay));

    setSelectedDate((prevDate) => {
      const nextDate = resolveAutoDate(prevDate, hasManualDateRef.current, now);
      return nextDate ?? prevDate;
    });

    if (!hasManualHourRef.current) {
      const nextCanonical = resolveAutoHour(
        selectedHourRef.current,
        selectedSubHourRef.current,
        false,
        now
      );
      if (nextCanonical) {
        setSelectedHour(nextCanonical.hour);
        setSelectedSubHour(nextCanonical.subHour);
      }
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const nowMs = now.getTime();

    if (
      shouldRevalidateEntry({
        fetchedAt: liturgyFetchedAtRef.current,
        ttlMs: CLIENT_FRESHNESS_TTL_MS.liturgy,
        isLoading: liturgyLoadingRef.current,
        hasError: Boolean(liturgyErrorRef.current),
        now: nowMs,
      })
    ) {
      setLiturgyAutoSyncNonce((n) => n + 1);
    }

    if (
      readingsVariantRef.current === 'feria' &&
      shouldRevalidateEntry({
        fetchedAt: readingsFetchedAtRef.current,
        ttlMs: CLIENT_FRESHNESS_TTL_MS.readings,
        isLoading: readingsLoadingRef.current,
        hasError: Boolean(readingsErrorRef.current),
        now: nowMs,
      })
    ) {
      setReadingsAutoSyncNonce((n) => n + 1);
    }

    if (
      shouldRevalidateEntry({
        fetchedAt: saintsFetchedAtRef.current,
        ttlMs: CLIENT_FRESHNESS_TTL_MS.santoral,
        isLoading: saintsLoadingRef.current,
        hasError: Boolean(saintsErrorRef.current),
        now: nowMs,
      })
    ) {
      setSaintsAutoSyncNonce((n) => n + 1);
    }

    if (
      shouldRevalidateEntry({
        fetchedAt: angelusFetchedAtRef.current,
        ttlMs: CLIENT_FRESHNESS_TTL_MS.angelus,
        isLoading: angelusLoadingRef.current,
        hasError: Boolean(angelusErrorRef.current),
        now: nowMs,
      })
    ) {
      setAngelusAutoSyncNonce((n) => n + 1);
    }

    if (
      shouldRevalidateEntry({
        fetchedAt: newsFetchedAtRef.current,
        ttlMs: CLIENT_FRESHNESS_TTL_MS.news,
        isLoading: newsLoadingRef.current,
        hasError: Boolean(newsErrorRef.current),
        now: nowMs,
      })
    ) {
      setNewsAutoSyncNonce((n) => n + 1);
    }
  };

  useEffect(() => {
    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        triggerFreshnessCheck();
      }
    };
    const timer = window.setInterval(triggerFreshnessCheck, REVALIDATION_CHECK_INTERVAL_MS);
    window.addEventListener('focus', onVisibilityOrFocus);
    window.addEventListener('online', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onVisibilityOrFocus);
      window.removeEventListener('online', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hasMountedRouteEffectRef.current) {
      hasMountedRouteEffectRef.current = true;
      return;
    }
    triggerFreshnessCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentRoute]);

  const loadRitualDetail = async (ritual: RitualSummary) => {
    selectedRitualUrlRef.current = ritual.url;
    setSelectedRitualUrl(ritual.url);
    setRitualDetailError(null);

    const immediateFallback = findSeedRitualDetail(ritual.url, {
      title: ritual.title,
      category: ritual.category,
      summary: ritual.summary,
      pdfAttachments: ritual.pdfAttachments,
    });
    if (immediateFallback) {
      setActiveRitualDetail(immediateFallback);
      if (immediateFallback.pdfAttachments?.length) {
        setRitualDetailLoading(false);
        return;
      }
    }

    setRitualDetailLoading(true);
    try {
      const res = await fetch('/api/rituales/detail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(9000),
        body: JSON.stringify({
          url: ritual.url,
          category: ritual.category,
          title: ritual.title,
          summary: ritual.summary,
        }),
      });
      const data = await readJsonSafe<{
        ritual?: RitualDetail;
        fallback?: boolean;
        isSummaryOnly?: boolean;
        error?: string;
      }>(res);
      if (selectedRitualUrlRef.current !== ritual.url) return;

      if (res.ok && data?.ritual) {
        setActiveRitualDetail(data.ritual);
        if (data.isSummaryOnly) {
          setRitualDetailError(
            'El servidor remoto tardó en responder; se muestra el resumen litúrgico.'
          );
        }
      } else if (!immediateFallback) {
        setRitualDetailError(data?.error || 'No se pudo descargar el ritual completo.');
      }
    } catch {
      if (selectedRitualUrlRef.current !== ritual.url) return;
      if (!immediateFallback) {
        setRitualDetailError('Error de conexión al consultar Liturgia Papal.');
      }
    } finally {
      if (selectedRitualUrlRef.current === ritual.url) {
        setRitualDetailLoading(false);
      }
    }
  };

  const handleRefreshRitualsCatalog = async (): Promise<RitualSummary[]> => {
    setRitualsCatalogLoading(true);
    setRitualsCatalogError(null);
    try {
      const res = await fetch('/api/rituales', { signal: AbortSignal.timeout(9000) });
      const data = await readJsonSafe<{ items?: RitualSummary[]; error?: string }>(res);
      if (res.ok && Array.isArray(data?.items) && data.items.length > 0) {
        setRitualsCatalog(data.items);
        return data.items;
      }
      if (!res.ok) {
        setRitualsCatalogError(data?.error || 'Mostrando catálogo curado de Liturgia Papal.');
      }
    } catch {
      setRitualsCatalogError('Mostrando catálogo curado de Liturgia Papal.');
    } finally {
      setRitualsCatalogLoading(false);
    }
    return ritualsCatalog;
  };

  // Sync live ritual catalog & initial ritual detail cleanly when opening Rituales
  useEffect(() => {
    if (currentRoute !== 'rituales') return;
    let active = true;
    const urlAtOpen = selectedRitualUrlRef.current;
    (async () => {
      const latestCatalog = await handleRefreshRitualsCatalog();
      if (!active || selectedRitualUrlRef.current !== urlAtOpen) return;
      const initial =
        latestCatalog.find((r) => r.url === selectedRitualUrlRef.current) || latestCatalog[0];
      if (initial) {
        await loadRitualDetail(initial);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentRoute]);

  const orderedJaculatorias = useMemo(() => {
    const ref = new Date();
    ref.setHours(currentHour, 0, 0, 0);
    return orderJaculatoriasByTime(bundle.jaculatorias, ref);
  }, [bundle.jaculatorias, currentHour]);

  const activeJaculatoria =
    (selectedJacId
      ? orderedJaculatorias.find((j) => j.id === selectedJacId)
      : undefined) ?? orderedJaculatorias[0];

  const handleSelectJaculatoria = (id: string) => {
    setSelectedJacId(id);
  };

  const handleCycleJaculatoria = () => {
    const idx = orderedJaculatorias.findIndex((j) => j.id === activeJaculatoria.id);
    const next = orderedJaculatorias[(idx + 1) % orderedJaculatorias.length];
    handleSelectJaculatoria(next.id);
  };

  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fallback below
    }
    try {
      const el = document.createElement('textarea');
      el.value = text;
      el.setAttribute('readonly', '');
      el.style.position = 'absolute';
      el.style.left = '-9999px';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      return true;
    } catch {
      return false;
    }
  };

  const handleCopyHeroJaculatoria = async () => {
    await copyTextToClipboard(activeJaculatoria.text);
    setHeroJacCopied(true);
    setTimeout(() => setHeroJacCopied(false), 1800);
  };

  const handleCopyListJaculatoria = async (text: string, id: string) => {
    await copyTextToClipboard(text);
    setListJacCopiedId(id);
    setTimeout(() => setListJacCopiedId(null), 1800);
  };

  const handleAdaptMonicionesLocal = () => {
    setMoniciones(
      adaptMonicionesLocally(bundle.day, activeReadings, occasion, customContext)
    );
  };

  const handleCopyMoniciones = async () => {
    const text = [
      `MONICIONES (${moniciones.occasion})`,
      `Entrada: ${moniciones.entrada}`,
      `Lecturas: ${moniciones.lecturas}`,
      `Evangelio: ${moniciones.evangelio}`,
    ].join('\n\n');
    await copyTextToClipboard(text);
    setMonicionesCopied(true);
    setTimeout(() => setMonicionesCopied(false), 1800);
  };

  const handleRefreshLiveNews = () => {
    setNewsReloadNonce((n) => n + 1);
  };

  const handleRefreshLiveAngelus = () => {
    setAngelusReloadNonce((n) => n + 1);
  };

  const handleCopySheet = async () => {
    const text = [
      `${hourPrep.hourLabel.toUpperCase()} — ${bundle.day.celebrationTitle}`,
      `${bundle.day.formattedDate} · Semana ${bundle.day.psalterWeek} · Color ${bundle.day.color}`,
      '',
      `Colecta: ${euchology.colecta}`,
      '',
      'Preces:',
      ...customPreces.map((p, i) => `${i + 1}. ${p}`),
    ].join('\n');
    await copyTextToClipboard(text);
    setSheetCopied(true);
    setTimeout(() => setSheetCopied(false), 1800);
  };

  return (
    <div className="min-h-screen flex flex-col bg-transparent text-[#1C1815]">
      <VerbumIntro subtitle={bundle.day.formattedDate} />
      <Header
        currentRoute={currentRoute}
        onNavigate={navigateTo}
      />

      {/* Compact Single-row Global Date Bar (Grado selector removed) */}
      <div
        role="region"
        aria-label="Selector de fecha litúrgica"
        className="bg-[#F3EEE3]/70 border-b border-[#DFD5C3] no-print"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3">
          <div className="min-w-0 truncate text-xs sm:text-sm">
            <span className="font-serif font-semibold text-[#1C1815]">
              {bundle.day.celebrationTitle}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <label htmlFor="global-date-input" className="sr-only">
              Fecha litúrgica
            </label>
            <input
              id="global-date-input"
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) {
                  hasManualDateRef.current = true;
                  setSelectedDate(e.target.value);
                }
              }}
              className="h-8 px-2 text-xs text-[#1C1815] bg-[#FCFBF7] border border-[#D4C7B2] rounded-sm tabular-nums focus:outline-none focus:border-[#9E1C20]"
            />
            <button
              type="button"
              onClick={() => {
                hasManualDateRef.current = false;
                setSelectedDate(formatIsoDate(new Date()));
              }}
              className="h-8 px-2.5 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] hover:bg-[#EAE1D0] border border-[#D4C7B2] rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Hoy
            </button>
          </div>
        </div>
      </div>

      <main className="flex-1 flex flex-col">
        <Suspense
          fallback={
            <div className="flex-1 w-full flex items-center justify-center py-20 text-xs text-[#5A5046]">
              Cargando sección…
            </div>
          }
        >
          {currentRoute === 'inicio' && (
            <LiturgicalHero
              day={bundle.day}
              artwork={remoteArtwork ?? localArtwork}
              selectedColor={bundle.day.color}
              activeJaculatoria={activeJaculatoria}
              jaculatoriaCopied={heroJacCopied}
              onCycleJaculatoria={handleCycleJaculatoria}
              onCopyJaculatoria={handleCopyHeroJaculatoria}
              artworkLoading={artworkLoading}
              onNextArtwork={() => setArtworkOffset((prev) => prev + 1)}
            />
          )}

          {currentRoute === 'liturgia' && (
            <LiturgyHoursWorkbench
              day={bundle.day}
              rank={selectedRank}
              selectedHour={selectedHour}
              onHourChange={handleHourChange}
              selectedSubHour={selectedSubHour}
              onSubHourChange={handleSubHourChange}
              selectedSourceId={liturgySourceId}
              onSourceChange={setLiturgySourceId}
              liveHourData={liveLiturgyHour}
              syncLoading={liturgySyncLoading}
              syncError={liturgySyncError}
              onRefreshSourceHour={() => {
                setLiturgyReloadNonce((n) => n + 1);
                if (readingsVariant === 'feria' && !liveReadings) {
                  setReadingsReloadNonce((n) => n + 1);
                }
              }}
              hourPrep={hourPrep}
              euchology={euchology}
              customPreces={customPreces}
              onUpdatePreces={setCustomPreces}
              onCopySheet={handleCopySheet}
              sheetCopied={sheetCopied}
              onBackHome={() => navigateTo('inicio')}
            />
          )}

          {currentRoute === 'lecturas' && (
            <ReadingsSection
              day={bundle.day}
              readingsVariant={readingsVariant}
              onVariantChange={setReadingsVariant}
              selectedSourceId={readingsSourceId}
              onSourceChange={setReadingsSourceId}
              readings={activeReadings}
              euchology={euchology}
              syncLoading={readingsSyncLoading}
              syncError={readingsSyncError}
              hasLiveReadings={Boolean(liveReadings)}
              onRefreshSourceReadings={() => setReadingsReloadNonce((n) => n + 1)}
              onBackHome={() => navigateTo('inicio')}
            />
          )}

          {currentRoute === 'santoral' && (
            <SantoralSection
              day={bundle.day}
              selectedDate={selectedDate}
              saints={activeSaints}
              euchology={euchology}
              loading={saintsLoading}
              syncError={saintsError}
              sourceUrl={saintsSourceUrl}
              isLiveSynced={Boolean(liveSaints)}
              onRefreshSantoral={() => setSaintsReloadNonce((n) => n + 1)}
            />
          )}

          {currentRoute === 'angelus' && (
            <AngelusSection
              day={bundle.day}
              entries={angelusEntries}
              onRefreshLiveAngelus={handleRefreshLiveAngelus}
              angelusLoading={angelusLoading}
              angelusError={angelusError}
            />
          )}

          {currentRoute === 'reflexiones' && (
            <ReflectionsAndJaculatorias
              day={bundle.day}
              readingCitations={`${activeReadings.primeraLectura.citation} · ${activeReadings.salmoResponsorial.citation} · ${activeReadings.evangelio.citation}`}
              reflections={reflections}
              jaculatorias={orderedJaculatorias}
              selectedJaculatoriaId={activeJaculatoria.id}
              onSelectJaculatoria={handleSelectJaculatoria}
              onCopyJaculatoriaText={handleCopyListJaculatoria}
              copiedJacId={listJacCopiedId}
            />
          )}

          {currentRoute === 'moniciones' && (
            <MonicionesSection
              day={bundle.day}
              occasion={occasion}
              customContext={customContext}
              onOccasionChange={setOccasion}
              onCustomContextChange={setCustomContext}
              onAdaptLocal={handleAdaptMonicionesLocal}
              moniciones={moniciones}
              monicionesCopied={monicionesCopied}
              onCopyMoniciones={handleCopyMoniciones}
            />
          )}

          {currentRoute === 'rituales' && (
            <RitualesSection
              rituals={ritualsCatalog}
              catalogLoading={ritualsCatalogLoading}
              catalogError={ritualsCatalogError}
              selectedRitualUrl={selectedRitualUrl}
              activeDetail={activeRitualDetail}
              detailLoading={ritualDetailLoading}
              detailError={ritualDetailError}
              onSelectRitual={loadRitualDetail}
              onRefreshCatalog={handleRefreshRitualsCatalog}
              onBackHome={() => navigateTo('inicio')}
            />
          )}

          {currentRoute === 'noticias' && (
            <NewsSection
              news={newsItems}
              categoryFilter={newsCategory}
              onCategoryChange={setNewsCategory}
              onRefreshLiveNews={handleRefreshLiveNews}
              newsLoading={newsLoading}
              newsError={newsError}
              onBackHome={() => navigateTo('inicio')}
            />
          )}
        </Suspense>
      </main>

      <footer className="bg-[#F3EEE3] border-t border-[#DFD5C3] border-b-[3px] border-b-[#9E1C20] py-4 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col items-center justify-center gap-2 text-center">
          <div className="flex items-center justify-center gap-5">
            <VerbumLogo sizeClassName="w-10 h-10" />
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] hover:bg-[#EAE1D0] border border-[#D4C7B2] rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowUp className="w-3.5 h-3.5 text-[#9E1C20]" />
              <span>Ir arriba</span>
            </button>
          </div>
          <p className="text-xs text-[#5A5046] tracking-wide">
            Verbum Daily by Δ
          </p>
        </div>
      </footer>
    </div>
  );
}
