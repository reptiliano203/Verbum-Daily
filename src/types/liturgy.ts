export type AppRoute =
  | 'inicio'
  | 'liturgia'
  | 'lecturas'
  | 'santoral'
  | 'angelus'
  | 'reflexiones'
  | 'moniciones'
  | 'rituales'
  | 'noticias';

export interface AngelusEntry {
  id: string;
  dateLabel: string;
  liturgicalOccasion: string;
  title: string;
  popeName: string;
  summaryBullets: string[];
  keyQuote: string;
  prayerIntention: string;
  sourceName: string;
  sourceUrl: string;
  imageUrl?: string;
  imageAlt?: string;
  isReginaCaeli?: boolean;
  dateCompact?: string;
  isExactDateMatch?: boolean;
  requestedDate?: string;
}

export type LiturgySourceId = 'github' | 'oracion_horas' | 'usccb';

export interface LiturgySourceOption {
  id: LiturgySourceId;
  name: string;
  url: string;
  scope: string;
  editorialFocus: string;
  translationNote: string;
}

export interface LiveLiturgyHourLine {
  text: string;
  isRubric?: boolean;
  rubricPrefix?: string;
}

export interface LiveLiturgyHourSection {
  rubricHeading?: string;
  lines: LiveLiturgyHourLine[];
}

export interface LiveLiturgyHourResponse {
  sourceId: LiturgySourceId;
  sourceName: string;
  sourceUrl: string;
  date: string;
  hour: CanonicalHour;
  hourLabel: string;
  dayTitle?: string;
  sourceSyncNote?: string;
  sections: LiveLiturgyHourSection[];
  plainText?: string;
}

export type ReadingsSourceId =
  | 'vatican_news'
  | 'dominicos'
  | 'arquidiocesis_gdl'
  | 'cem_appostolica';

export interface ReadingsSourceOption {
  id: ReadingsSourceId;
  name: string;
  url: string;
  scope: string;
  editorialFocus: string;
  euchologyFocus: string;
}

export type CelebrationRank =
  | 'solemnidad'
  | 'fiesta'
  | 'memoria_obligatoria'
  | 'memoria_libre'
  | 'feria';

export type LiturgicalColor = 'Blanco' | 'Rojo' | 'Verde' | 'Morado' | 'Rosa';

export type CanonicalHour = 'oficio' | 'laudes' | 'intermedia' | 'visperas' | 'completas';

export type TraditionFilter =
  | 'Todas'
  | 'Padres Apostólicos'
  | 'Doctores de la Iglesia'
  | 'Magisterio';

export type NewsCategory =
  | 'Todas'
  | 'Vaticano'
  | 'Iglesia en el Mundo'
  | 'CEM'
  | 'México'
  | 'Veracruz Puerto';

export interface LiturgicalDayInfo {
  date: string; // YYYY-MM-DD
  formattedDate: string;
  weekdayName: string;
  season: string;
  weekLabel: string;
  cycleSunday: 'A' | 'B' | 'C';
  cycleWeekday: 'Año I' | 'Año II';
  psalterWeek: 1 | 2 | 3 | 4;
  defaultRank: CelebrationRank;
  color: LiturgicalColor;
  celebrationTitle: string;
  cemNote: string;
}

export interface EuchologySet {
  entradaAntiphon: string;
  colecta: string;
  sobreLasOfrendas: string;
  prefacio: string;
  comunionAntiphon: string;
  despuesDeLaComunion: string;
  bendicionSolemne?: string;
  cemReference: string;
}

export interface PsalmEntry {
  reference: string;
  title: string;
  antiphon: string;
  stanzas: string[];
  doxology: string;
  tone: string;
}

export interface HourPreparation {
  hour: CanonicalHour;
  hourLabel: string;
  openingVerse: string;
  invitatory?: {
    antiphon: string;
    psalmTitle: string;
    stanzas: string[];
  };
  hymn: {
    title: string;
    stanzas: string[];
  };
  psalms: PsalmEntry[];
  shortReading: {
    label: string;
    citation: string;
    paragraphs: string[];
    responsory: string[];
  };
  patristicReading?: {
    author: string;
    work: string;
    title: string;
    paragraphs: string[];
    responsory: string[];
  };
  teDeum?: {
    title: string;
    stanzas: string[];
  };
  canticle?: {
    name: string;
    reference: string;
    antiphon: string;
    stanzas: string[];
    doxology: string;
  };
  preces: {
    intro: string;
    response: string;
    intentions: string[];
  };
  lordsPrayer?: string[];
  concludingPrayer: string;
  blessingAndDismissal: string;
  marianAntiphon?: {
    title: string;
    text: string;
  };
  rubricSuggestion: string;
}

export interface ReadingPassage {
  id: string;
  label: string;
  citation: string;
  title: string;
  paragraphs: string[];
  response?: string;
  stanzas?: string[];
}

export interface DailyReadings {
  optionLabel: string;
  primeraLectura: ReadingPassage;
  salmoResponsorial: ReadingPassage;
  segundaLectura?: ReadingPassage;
  aclamacion: string;
  evangelio: ReadingPassage;
  euchologyNote: string;
  sourceId?: ReadingsSourceId;
  sourceName?: string;
  sourceUrl?: string;
  sourceSyncNote?: string;
  sourceReflectionTitle?: string;
  sourceReflectionAuthor?: string;
  sourceReflectionParagraphs?: string[];
}

export interface LiveReadingsResponse {
  readings: DailyReadings;
  euchologyPatch?: Partial<EuchologySet>;
}

export interface PatristicReflection {
  id: string;
  tradition: Exclude<TraditionFilter, 'Todas'>;
  author: string;
  eraOrRole: string;
  title: string;
  sourceWork: string;
  quote: string;
  reflection: string;
  pastoralApplication: string;
}

export interface JaculatoriaOption {
  id: string;
  text: string;
  euchologySource: string;
  moment: 'Mañana' | 'Mediodía' | 'Tarde' | 'Noche';
}

export interface SaintEntry {
  name: string;
  title: string;
  rankLabel: string;
  century: string;
  patronage: string;
  biography: string;
  biographyParagraphs?: string[];
  spiritualQuote: string;
  isMexicanOrCEM: boolean;
  sourceName?: string;
  sourceUrl?: string;
  imageUrl?: string;
  imageCaption?: string;
}

export interface LiveSantoralResponse {
  date: string;
  saints: SaintEntry[];
  sourceName: string;
  sourceUrl: string;
  sources?: Array<{
    name: string;
    url: string;
    count: number;
  }>;
}

export interface MonicionesSet {
  occasion: string;
  entrada: string;
  lecturas: string;
  evangelio: string;
  rubricTip: string;
}

export interface NewsItem {
  id: string;
  category: Exclude<NewsCategory, 'Todas'>;
  title: string;
  date: string;
  sourceName: string;
  sourceUrl: string;
  bullets: string[];
  imagePath?: string;
  imageAlt?: string;
}

export interface SavedPreparation {
  id: string;
  savedAt: string;
  date: string;
  celebrationTitle: string;
  rank: CelebrationRank;
  color: LiturgicalColor;
  hour: CanonicalHour;
  readingsVariant: 'feria' | 'propio_santo';
  occasion: string;
  selectedJaculatoria: string;
  customNotes: string;
  euchologyColecta: string;
  precesCustom: string[];
  moniciones: MonicionesSet;
}

export interface SacredArtwork {
  id: string;
  imagePath: string;
  fallbackImagePath?: string;
  imageAlt: string;
  title: string;
  artist?: string;
  museumOrSource?: string;
  yearOrPeriod?: string;
  sourceUrl?: string;
  styleAndTechnique: string;
  iconography: string;
  liturgicalMeaning: string;
}

export interface DailyLiturgyBundle {
  day: LiturgicalDayInfo;
  euchology: EuchologySet;
  artwork: SacredArtwork;
  readingsFeria: DailyReadings;
  readingsPropio: DailyReadings;
  jaculatorias: JaculatoriaOption[];
  saints: SaintEntry[];
  reflections: PatristicReflection[];
  defaultMoniciones: MonicionesSet;
  news: NewsItem[];
  angelusEntries: AngelusEntry[];
}

export type RitualCategory =
  | 'Todos'
  | 'Libros y Rituales'
  | 'Sacramentos'
  | 'Sacramentales'
  | 'Liturgia Episcopal'
  | 'Ritos del Año';

export interface RitualSummary {
  id: string;
  title: string;
  category: Exclude<RitualCategory, 'Todos'>;
  url: string;
  sourceName: string;
  summary?: string;
  pdfAttachments?: RitualPdfAttachment[];
}

export interface RitualSectionBlock {
  rubricHeading?: string;
  paragraphs: string[];
}

export interface RitualPdfAttachment {
  title: string;
  url: string;
}

export interface RitualDetail extends RitualSummary {
  imageUrl?: string;
  sections: RitualSectionBlock[];
  pdfAttachments?: RitualPdfAttachment[];
}

