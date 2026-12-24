import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  CanonicalHour,
  CelebrationRank,
  EuchologySet,
  HourPreparation,
  LiturgicalDayInfo,
  LiveLiturgyHourResponse,
  LiturgySourceId,
} from '../types/liturgy';
import type { IntermediaSubHour } from '../lib/liturgyHoursParser';
import {
  buildLiturgySourcesForDate,
  OFFICIAL_LITURGY_SOURCES,
} from '../lib/liturgyEngine';
import {
  buildLiturgyHourPdfBlob,
  buildLiveLiturgyHourPdfBlob,
  sanitizeFilenameSlug,
  triggerBlobDownload,
} from '../lib/downloadHelper';

interface LiturgyHoursWorkbenchProps {
  day: LiturgicalDayInfo;
  rank: CelebrationRank;
  selectedHour: CanonicalHour;
  onHourChange: (hour: CanonicalHour) => void;
  selectedSubHour?: IntermediaSubHour;
  onSubHourChange?: (subHour: IntermediaSubHour) => void;
  selectedSourceId: LiturgySourceId;
  onSourceChange: (sourceId: LiturgySourceId) => void;
  liveHourData: LiveLiturgyHourResponse | null;
  syncLoading?: boolean;
  syncError?: string | null;
  onRefreshSourceHour?: () => void;
  hourPrep: HourPreparation;
  euchology: EuchologySet;
  customPreces: string[];
  onUpdatePreces: (preces: string[]) => void;
  customNotes: string;
  onUpdateNotes: (notes: string) => void;
  onCopySheet: () => void;
  sheetCopied: boolean;
  onBackHome: () => void;
}

const HOURS_TABS: Array<{ id: CanonicalHour; label: string }> = [
  { id: 'oficio', label: 'Oficio' },
  { id: 'laudes', label: 'Laudes' },
  { id: 'intermedia', label: 'Intermedia' },
  { id: 'visperas', label: 'Vísperas' },
  { id: 'completas', label: 'Completas' },
];

const SUB_HOURS: Array<{ id: IntermediaSubHour; label: string }> = [
  { id: 'tercia', label: 'Tercia' },
  { id: 'sexta', label: 'Sexta' },
  { id: 'nona', label: 'Nona' },
];

const SHORT_SOURCE_LABELS: Record<LiturgySourceId, string> = {
  github: 'GitHub',
  oracion_horas: 'Oración de las Horas',
  usccb: 'USCCB',
};

export const LiturgyHoursWorkbench: React.FC<LiturgyHoursWorkbenchProps> = ({
  day,
  selectedHour,
  onHourChange,
  selectedSubHour = 'sexta',
  onSubHourChange,
  selectedSourceId,
  onSourceChange,
  liveHourData,
  syncLoading = false,
  syncError = null,
  onRefreshSourceHour,
  hourPrep,
  euchology,
  customPreces,
  onUpdatePreces,
  customNotes,
  onUpdateNotes,
  onCopySheet,
  sheetCopied,
}) => {
  const sources = buildLiturgySourcesForDate(day.date, selectedHour);
  const activeSource = sources.find((s) => s.id === selectedSourceId) ?? sources[0];
  const [newPrex, setNewPrex] = useState('');
  const [downloaded, setDownloaded] = useState(false);
  const [showBaseEdition, setShowBaseEdition] = useState(false);

  const hasLiveData = Boolean(liveHourData && liveHourData.sections.length > 0);
  const showingLiveText = hasLiveData && !showBaseEdition;
  // Never silently flash the different local translation while GitHub/live source is actively loading
  const awaitingLiveText = syncLoading && !hasLiveData && !showBaseEdition;

  const handleDownloadHour = () => {
    const pdfBlob =
      showingLiveText && liveHourData
        ? buildLiveLiturgyHourPdfBlob(day, '', liveHourData, customNotes)
        : buildLiturgyHourPdfBlob(day, '', hourPrep, customPreces, customNotes);
    const filename = `${sanitizeFilenameSlug(
      `${hourPrep.hourLabel}-${showingLiveText ? selectedSourceId : 'base'}-${day.date}`
    )}.pdf`;
    if (triggerBlobDownload(filename, pdfBlob)) {
      setDownloaded(true);
      setTimeout(() => setDownloaded(false), 1800);
    }
  };

  const handleAddPrex = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPrex.trim();
    if (!trimmed) return;
    onUpdatePreces([...customPreces, trimmed]);
    setNewPrex('');
  };

  const handleRemovePrex = (idx: number) => {
    onUpdatePreces(customPreces.filter((_, i) => i !== idx));
  };

  return (
    <section id="liturgia" className="py-6 sm:py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Clean Editorial Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#DFD5C3]">
          <div>
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1C1815] leading-tight">
              Liturgia de las Horas
            </h1>
            <p className="mt-1 text-xs text-[#5A5046]">
              {day.formattedDate} · Semana {day.psalterWeek} del Salterio
            </p>
          </div>

          {/* Single-line Hour Tabs */}
          <div
            role="tablist"
            aria-label="Horas canónicas"
            className="flex flex-nowrap overflow-x-auto items-center gap-1 p-1 bg-[#EFE9DC] border border-[#DFD5C3] rounded-sm no-print"
          >
            {HOURS_TABS.map((tab) => {
              const isActive = selectedHour === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    setShowBaseEdition(false);
                    onHourChange(tab.id);
                  }}
                  className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#FCFBF7] text-[#9E1C20] border border-[#D4C7B2] font-semibold'
                      : 'text-[#5A5046] hover:text-[#1C1815]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Compact Controls Row: Source Segmented Control + Optional Intermedia Sub-hour */}
        <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="radiogroup"
              aria-label="Fuente de la Liturgia de las Horas"
              className="inline-flex flex-nowrap overflow-x-auto items-center gap-1 border-b border-[#DFD5C3]"
            >
              {sources.map((src) => {
                const isSelected = src.id === activeSource.id;
                return (
                  <button
                    key={src.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => {
                      setShowBaseEdition(false);
                      onSourceChange(src.id);
                    }}
                    className={`px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'border-[#9E1C20] text-[#9E1C20] font-semibold'
                        : 'border-transparent text-[#5A5046] hover:text-[#1C1815]'
                    }`}
                  >
                    {SHORT_SOURCE_LABELS[src.id]}
                  </button>
                );
              })}
            </div>

            {selectedHour === 'intermedia' && onSubHourChange && (
              <div className="inline-flex items-center gap-1 text-xs">
                {SUB_HOURS.map((sh) => {
                  const active = selectedSubHour === sh.id;
                  return (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => {
                        setShowBaseEdition(false);
                        onSubHourChange(sh.id);
                      }}
                      className={`px-2 py-1 rounded-sm cursor-pointer transition-colors ${
                        active
                          ? 'text-[#9E1C20] font-semibold underline underline-offset-4'
                          : 'text-[#5A5046] hover:text-[#1C1815]'
                      }`}
                    >
                      {sh.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <a
              href={liveHourData?.sourceUrl || activeSource.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-[#5A5046] hover:text-[#9E1C20] underline underline-offset-4 whitespace-nowrap"
            >
              <span>Ver fuente</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            {onRefreshSourceHour && (
              <button
                type="button"
                onClick={() => {
                  setShowBaseEdition(false);
                  onRefreshSourceHour();
                }}
                disabled={syncLoading}
                aria-label="Actualizar texto de la fuente"
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] hover:bg-[#F3EEE3] border border-[#D4C7B2] rounded-sm cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#9E1C20] ${syncLoading ? 'animate-spin' : ''}`} />
                <span>{syncLoading ? 'Cargando…' : 'Actualizar'}</span>
              </button>
            )}
          </div>
        </div>

        {syncError && !hasLiveData && (
          <div
            role="status"
            className="mt-4 px-4 py-2.5 border border-[#D4C7B2] bg-[#F3EEE3] text-[#5A5046] text-xs rounded-sm flex flex-wrap items-center justify-between gap-2"
          >
            <span>{syncError}</span>
            <button
              type="button"
              onClick={() => setShowBaseEdition(true)}
              className="text-[#9E1C20] font-medium underline underline-offset-4 cursor-pointer"
            >
              Ver texto base
            </button>
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Main Prayer Sheet */}
          <div className="lg:col-span-8 bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-5 sm:p-9">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#DFD5C3]">
              <div className="min-w-0">
                <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1C1815] leading-tight">
                  {showingLiveText && liveHourData
                    ? liveHourData.hourLabel
                    : hourPrep.hourLabel}
                </h2>
                {showingLiveText && liveHourData?.dayTitle && (
                  <p className="mt-0.5 text-xs text-[#9E1C20]">{liveHourData.dayTitle}</p>
                )}
              </div>
              <div className="flex items-center gap-2 no-print">
                <button
                  type="button"
                  onClick={onCopySheet}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-[#1C1815] bg-[#F3EEE3] border border-[#D4C7B2] hover:bg-[#EAE1D0] rounded-sm cursor-pointer whitespace-nowrap"
                >
                  {sheetCopied ? <Check className="w-3.5 h-3.5 text-[#2D5A36]" /> : <Copy className="w-3.5 h-3.5 text-[#9E1C20]" />}
                  <span>{sheetCopied ? 'Copiado' : 'Copiar'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadHour}
                  disabled={awaitingLiveText}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-[#FCFBF7] bg-[#9E1C20] hover:bg-[#7D1418] rounded-sm cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {downloaded ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Listo</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {awaitingLiveText && (
              <div className="py-16 flex flex-col items-center gap-3 text-center">
                <RefreshCw className="w-5 h-5 text-[#9E1C20] animate-spin" />
                <p className="text-xs text-[#5A5046]">
                  Obteniendo traducción de {SHORT_SOURCE_LABELS[selectedSourceId]}…
                </p>
              </div>
            )}

            {showingLiveText && liveHourData && (
              <div className="mt-4 space-y-4 divide-y divide-[#DFD5C3]/70">
                {liveHourData.sections.map((section, sIdx) => (
                  <div key={`live-sec-${sIdx}`} className="pt-3.5 first:pt-0 space-y-1.5">
                    {section.rubricHeading && (
                      <h3 className="font-serif text-lg sm:text-xl font-semibold text-[#9E1C20] leading-tight tracking-wide">
                        {section.rubricHeading}
                      </h3>
                    )}
                    <div className="space-y-0.5 max-w-prose">
                      {section.lines.map((line, lIdx) => {
                        if (!line.text) {
                          return <div key={`sp-${sIdx}-${lIdx}`} className="h-2" aria-hidden="true" />;
                        }
                        if (line.rubricPrefix) {
                          return (
                            <p
                              key={`ln-${sIdx}-${lIdx}`}
                              className="font-serif text-[16.5px] sm:text-[17px] text-[#1C1815] leading-[1.32]"
                            >
                              <span className="font-semibold text-[#9E1C20] mr-1.5">
                                {line.rubricPrefix}
                              </span>
                              <span>{line.text}</span>
                            </p>
                          );
                        }
                        if (line.isRubric) {
                          return (
                            <p
                              key={`ln-${sIdx}-${lIdx}`}
                              className="text-sm italic text-[#9E1C20] leading-[1.3]"
                            >
                              {line.text}
                            </p>
                          );
                        }
                        return (
                          <p
                            key={`ln-${sIdx}-${lIdx}`}
                            className="font-serif text-[16.5px] sm:text-[17px] text-[#1C1815] leading-[1.32]"
                          >
                            {line.text}
                          </p>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!showingLiveText && !awaitingLiveText && (
              <div className="mt-4 space-y-5 divide-y divide-[#DFD5C3]/70">
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                    Invocación inicial
                  </h3>
                  <p className="font-serif text-[16.5px] sm:text-[17px] text-[#1C1815] whitespace-pre-line leading-[1.32]">
                    {hourPrep.openingVerse}
                  </p>
                </div>

                {hourPrep.invitatory && (
                  <div className="pt-4 space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                      Invitatorio — {hourPrep.invitatory.psalmTitle}
                    </h3>
                    <p className="text-sm text-[#1C1815] leading-[1.3]">
                      <span className="font-semibold text-[#9E1C20]">Ant. </span>
                      {hourPrep.invitatory.antiphon}
                    </p>
                    <div className="space-y-2 font-serif text-[16.5px] sm:text-[17px] text-[#1C1815] leading-[1.32]">
                      {hourPrep.invitatory.stanzas.map((stanza, idx) => (
                        <p key={`inv-stanza-${idx}`} className="whitespace-pre-line">
                          {stanza}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                    Himno — {hourPrep.hymn.title}
                  </h3>
                  <div className="space-y-2 font-serif italic text-[16.5px] sm:text-[17px] text-[#1C1815] leading-[1.32]">
                    {hourPrep.hymn.stanzas.map((stanza, idx) => (
                      <p key={`hymn-stanza-${idx}`} className="whitespace-pre-line">
                        {stanza}
                      </p>
                    ))}
                  </div>
                </div>

                <div className="pt-4 space-y-4">
                  <h3 className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                    Salmodia
                  </h3>
                  <div className="space-y-5 divide-y divide-[#DFD5C3]/60">
                    {hourPrep.psalms.map((psalm, index) => (
                      <article key={psalm.reference} className="pt-3.5 first:pt-0 space-y-2">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h4 className="font-serif text-xl font-semibold text-[#1C1815] leading-tight">
                            {psalm.reference} — {psalm.title}
                          </h4>
                          <span className="text-xs text-[#9E1C20]">{psalm.tone}</span>
                        </div>
                        <p className="text-sm text-[#1C1815] leading-[1.3]">
                          <span className="font-semibold text-[#9E1C20]">Ant. {index + 1}: </span>
                          {psalm.antiphon}
                        </p>
                        <div className="space-y-2 font-serif text-[16.5px] sm:text-[17px] text-[#1C1815] leading-[1.32] max-w-prose">
                          {psalm.stanzas.map((stanza, sIdx) => (
                            <p key={`${psalm.reference}-s-${sIdx}`} className="whitespace-pre-line">
                              {stanza}
                            </p>
                          ))}
                        </div>
                        <p className="font-serif italic text-[15px] text-[#5A5046] whitespace-pre-line leading-[1.3]">
                          {psalm.doxology}
                        </p>
                      </article>
                    ))}
                  </div>
                </div>

                <div className="pt-4 space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                      {hourPrep.shortReading.label}
                    </h3>
                    <span className="font-mono text-xs text-[#5A5046]">
                      {hourPrep.shortReading.citation}
                    </span>
                  </div>
                  <div className="space-y-2 font-serif text-[16.5px] sm:text-[17px] text-[#1C1815] leading-[1.34] max-w-prose">
                    {hourPrep.shortReading.paragraphs.map((p, idx) => (
                      <p key={`sr-p-${idx}`}>{p}</p>
                    ))}
                  </div>
                </div>

                {hourPrep.canticle && (
                  <div className="pt-4 space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                        {hourPrep.canticle.name}
                      </h3>
                      <span className="font-mono text-xs text-[#9E1C20]">
                        {hourPrep.canticle.reference}
                      </span>
                    </div>
                    <p className="text-sm text-[#1C1815] leading-[1.3]">
                      <span className="font-semibold text-[#9E1C20]">Ant. </span>
                      {hourPrep.canticle.antiphon}
                    </p>
                    <div className="space-y-2 font-serif text-[16.5px] sm:text-[17px] text-[#1C1815] leading-[1.32] max-w-prose">
                      {hourPrep.canticle.stanzas.map((stanza, idx) => (
                        <p key={`cant-s-${idx}`} className="whitespace-pre-line">
                          {stanza}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                    Oración conclusiva
                  </h3>
                  <p className="font-serif text-[16.5px] sm:text-[17px] text-[#1C1815] leading-[1.34] max-w-prose">
                    {hourPrep.concludingPrayer}
                  </p>
                  <p className="font-serif text-[15px] text-[#5A5046] whitespace-pre-line leading-[1.3]">
                    {hourPrep.blessingAndDismissal}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Quiet Secondary Column */}
          <aside className="lg:col-span-4 space-y-6">
            <div className="bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-5">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                Eucología del día
              </p>
              <dl className="mt-3 space-y-2 divide-y divide-[#DFD5C3]/70 text-sm">
                <div className="pt-0">
                  <dt className="font-semibold text-[#9E1C20] text-xs">Antífona de entrada</dt>
                  <dd className="mt-0.5 text-[#1C1815] leading-[1.32]">{euchology.entradaAntiphon}</dd>
                </div>
                <div className="pt-2">
                  <dt className="font-semibold text-[#9E1C20] text-xs">Oración colecta</dt>
                  <dd className="mt-0.5 text-[#1C1815] leading-[1.32]">{euchology.colecta}</dd>
                </div>
                <div className="pt-2">
                  <dt className="font-semibold text-[#9E1C20] text-xs">Sobre las ofrendas</dt>
                  <dd className="mt-0.5 text-[#1C1815] leading-[1.32]">{euchology.sobreLasOfrendas}</dd>
                </div>
                <div className="pt-2">
                  <dt className="font-semibold text-[#9E1C20] text-xs">Antífona de comunión</dt>
                  <dd className="mt-0.5 text-[#1C1815] leading-[1.32]">{euchology.comunionAntiphon}</dd>
                </div>
                <div className="pt-2">
                  <dt className="font-semibold text-[#9E1C20] text-xs">Después de la comunión</dt>
                  <dd className="mt-0.5 text-[#1C1815] leading-[1.32]">{euchology.despuesDeLaComunion}</dd>
                </div>
              </dl>
            </div>

            <div className="bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-5 no-print">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                Preces particulares
              </p>
              <ul className="mt-3 space-y-2 divide-y divide-[#DFD5C3]/60">
                {customPreces.map((prex, idx) => (
                  <li
                    key={`${prex}-${idx}`}
                    className="pt-2 first:pt-0 flex items-start justify-between gap-2 text-xs text-[#1C1815] leading-relaxed"
                  >
                    <span>{prex}</span>
                    <button
                      type="button"
                      onClick={() => handleRemovePrex(idx)}
                      aria-label={`Quitar petición ${idx + 1}`}
                      className="text-[#7C7062] hover:text-[#9E1C20] p-0.5 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
              <form onSubmit={handleAddPrex} className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={newPrex}
                  onChange={(e) => setNewPrex(e.target.value)}
                  placeholder="Añadir intención…"
                  aria-label="Añadir intención"
                  className="flex-1 h-9 px-2.5 text-xs bg-[#F8F5EE] border border-[#D4C7B2] rounded-sm focus:outline-none focus:border-[#9E1C20]"
                />
                <button
                  type="submit"
                  aria-label="Agregar intención"
                  className="inline-flex items-center justify-center w-9 h-9 bg-[#F3EEE3] hover:bg-[#EAE1D0] border border-[#D4C7B2] rounded-sm cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4 text-[#9E1C20]" />
                </button>
              </form>
            </div>

            <div className="bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-5 no-print">
              <label
                htmlFor="liturgy-notes"
                className="block text-xs font-semibold uppercase tracking-widest text-[#9E1C20]"
              >
                Notas
              </label>
              <textarea
                id="liturgy-notes"
                rows={3}
                value={customNotes}
                onChange={(e) => onUpdateNotes(e.target.value)}
                placeholder="Tono, lectores, cantos…"
                className="mt-2.5 w-full p-2.5 text-xs text-[#1C1815] bg-[#F8F5EE] border border-[#D4C7B2] rounded-sm focus:outline-none focus:border-[#9E1C20]"
              />
            </div>

            <div className="bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-5 no-print">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                Fuentes
              </p>
              <ul className="mt-3 space-y-2">
                {OFFICIAL_LITURGY_SOURCES.map((source) => (
                  <li key={source.url}>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs text-[#1C1815] hover:text-[#9E1C20] underline underline-offset-4"
                    >
                      <span>{source.name}</span>
                      <ExternalLink className="w-3 h-3 text-[#7C7062]" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
};
