import React, { useState } from 'react';
import { Download, ExternalLink, RefreshCw } from 'lucide-react';
import type {
  DailyReadings,
  EuchologySet,
  LiturgicalDayInfo,
  ReadingsSourceId,
} from '../types/liturgy';
import { buildReadingsSourcesForDate } from '../lib/liturgyEngine';
import {
  buildReadingsPdfBlob,
  sanitizeFilenameSlug,
  triggerBlobDownload,
} from '../lib/downloadHelper';

interface ReadingsSectionProps {
  day: LiturgicalDayInfo;
  readingsVariant: 'feria' | 'propio_santo';
  onVariantChange: (variant: 'feria' | 'propio_santo') => void;
  selectedSourceId: ReadingsSourceId;
  onSourceChange: (sourceId: ReadingsSourceId) => void;
  readings: DailyReadings;
  euchology: EuchologySet;
  syncLoading?: boolean;
  syncError?: string | null;
  hasLiveReadings?: boolean;
  onRefreshSourceReadings?: () => void;
  onBackHome: () => void;
}

const SHORT_READINGS_SOURCE_LABELS: Record<ReadingsSourceId, string> = {
  cem_appostolica: 'CEM · Appostolica',
  vatican_news: 'Vatican News',
  dominicos: 'Dominicos',
  arquidiocesis_gdl: 'Guadalajara',
};

export const ReadingsSection: React.FC<ReadingsSectionProps> = ({
  day,
  readingsVariant,
  onVariantChange,
  selectedSourceId,
  onSourceChange,
  readings,
  euchology,
  syncLoading = false,
  syncError = null,
  hasLiveReadings = true,
  onRefreshSourceReadings,
}) => {
  const sources = buildReadingsSourcesForDate(day.date);
  const activeSource = sources.find((s) => s.id === selectedSourceId) ?? sources[0];
  const [showLocalFallback, setShowLocalFallback] = useState(false);

  const [includePrimera, setIncludePrimera] = useState(true);
  const [includeSalmo, setIncludeSalmo] = useState(true);
  const [includeSegunda, setIncludeSegunda] = useState(true);
  const [includeEvangelio, setIncludeEvangelio] = useState(true);

  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceSummary, setSourceSummary] = useState<string | null>(null);
  const [sourceCitations, setSourceCitations] = useState<
    Array<{ url: string; title?: string }>
  >([]);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  const hasSelectedReading =
    includePrimera ||
    includeSalmo ||
    (Boolean(readings.segundaLectura) && includeSegunda) ||
    includeEvangelio;
  const isWaitingForLive = readingsVariant === 'feria' && syncLoading && !hasLiveReadings;

  const handleDownloadReadingsPdf = () => {
    if (!hasSelectedReading || isWaitingForLive) return;
    try {
      const blob = buildReadingsPdfBlob(day, readings, {
        includePrimera,
        includeSalmo,
        includeSegunda,
        includeEvangelio,
        sourceName: readings.sourceName || activeSource.name,
        sourceUrl: readings.sourceUrl || activeSource.url,
      });
      const slug = sanitizeFilenameSlug(
        `lecturas-${day.date}-${SHORT_READINGS_SOURCE_LABELS[activeSource.id]}`
      );
      const ok = triggerBlobDownload(`${slug}.pdf`, blob);
      setPdfNotice(ok ? null : 'El navegador bloqueó la descarga automática.');
    } catch {
      setPdfNotice('No se pudo generar el PDF de las lecturas.');
    }
  };

  const handleConsultSelectedSource = async () => {
    setSourceLoading(true);
    setSourceError(null);
    setSourceSummary(null);
    setSourceCitations([]);
    try {
      const res = await fetch('/api/readings/source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: day.date,
          sourceName: activeSource.name,
          sourceUrl: activeSource.url,
          celebrationTitle: day.celebrationTitle,
          readingCitations: `${readings.primeraLectura.citation}, ${readings.salmoResponsorial.citation}, ${readings.evangelio.citation}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSourceError(
          data.error || `No se pudo consultar ${activeSource.name}.`
        );
      } else {
        setSourceSummary(data.summary || '');
        setSourceCitations(Array.isArray(data.sources) ? data.sources : []);
      }
    } catch {
      setSourceError('Error de conexión.');
    } finally {
      setSourceLoading(false);
    }
  };

  return (
    <section id="lecturas" className="py-6 sm:py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Clean Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#DFD5C3]">
          <div>
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1C1815] leading-tight">
              Lecturas
            </h1>
            <p className="mt-1 text-xs text-[#5A5046]">{day.formattedDate}</p>
          </div>

          <div
            role="tablist"
            aria-label="Opción litúrgica"
            className="inline-flex items-center gap-1 p-1 bg-[#EFE9DC] border border-[#DFD5C3] rounded-sm self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={readingsVariant === 'feria'}
              onClick={() => onVariantChange('feria')}
              className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                readingsVariant === 'feria'
                  ? 'bg-[#FCFBF7] text-[#9E1C20] border border-[#D4C7B2] font-semibold'
                  : 'text-[#5A5046] hover:text-[#1C1815]'
              }`}
            >
              Feria
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={readingsVariant === 'propio_santo'}
              onClick={() => onVariantChange('propio_santo')}
              className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                readingsVariant === 'propio_santo'
                  ? 'bg-[#FCFBF7] text-[#9E1C20] border border-[#D4C7B2] font-semibold'
                  : 'text-[#5A5046] hover:text-[#1C1815]'
              }`}
            >
              Propio
            </button>
          </div>
        </div>

        {/* Compact 4-source Segmented Bar */}
        <div className="mt-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div
            role="radiogroup"
            aria-label="Fuente de lecturas"
            className="flex flex-nowrap overflow-x-auto items-center gap-1 border-b border-[#DFD5C3]"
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
                    onSourceChange(src.id);
                    setSourceSummary(null);
                    setSourceError(null);
                    setShowLocalFallback(false);
                  }}
                  className={`px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'border-[#9E1C20] text-[#9E1C20] font-semibold'
                      : 'border-transparent text-[#5A5046] hover:text-[#1C1815]'
                  }`}
                >
                  {SHORT_READINGS_SOURCE_LABELS[src.id]}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={readings.sourceUrl || activeSource.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-[#5A5046] hover:text-[#9E1C20] underline underline-offset-4 whitespace-nowrap"
            >
              <span>Ver fuente</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            {onRefreshSourceReadings && readingsVariant === 'feria' && (
              <button
                type="button"
                onClick={onRefreshSourceReadings}
                disabled={syncLoading}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] hover:bg-[#F3EEE3] border border-[#D4C7B2] rounded-sm cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#9E1C20] ${syncLoading ? 'animate-spin' : ''}`} />
                <span>{syncLoading ? 'Cargando…' : 'Actualizar'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadReadingsPdf}
              disabled={!hasSelectedReading || isWaitingForLive}
              title={
                !hasSelectedReading
                  ? 'Selecciona al menos una lectura para descargar'
                  : 'Descargar lecturas en PDF'
              }
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] hover:bg-[#F3EEE3] border border-[#D4C7B2] rounded-sm cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#9E1C20]" />
              <span>Descargar PDF</span>
            </button>
            <button
              type="button"
              onClick={handleConsultSelectedSource}
              disabled={sourceLoading}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-[#FCFBF7] bg-[#9E1C20] hover:bg-[#7D1418] rounded-sm cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3 h-3 ${sourceLoading ? 'animate-spin' : ''}`} />
              <span>{sourceLoading ? 'Consultando…' : 'Síntesis'}</span>
            </button>
          </div>
        </div>

        {/* Quiet Inline Toggle Row */}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#5A5046]">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includePrimera}
              onChange={(e) => setIncludePrimera(e.target.checked)}
              className="accent-[#9E1C20]"
            />
            <span>Primera</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includeSalmo}
              onChange={(e) => setIncludeSalmo(e.target.checked)}
              className="accent-[#9E1C20]"
            />
            <span>Salmo</span>
          </label>
          {readings.segundaLectura && (
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeSegunda}
                onChange={(e) => setIncludeSegunda(e.target.checked)}
                className="accent-[#9E1C20]"
              />
              <span>Segunda</span>
            </label>
          )}
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includeEvangelio}
              onChange={(e) => setIncludeEvangelio(e.target.checked)}
              className="accent-[#9E1C20]"
            />
            <span>Evangelio</span>
          </label>
          {readings.sourceSyncNote && !syncError && (
            <span className="text-[11px] italic text-[#7C7062] sm:ml-auto">
              {readings.sourceSyncNote}
            </span>
          )}
        </div>

        {syncError && (
          <p role="status" className="mt-3 text-xs text-[#9E1C20]">
            {syncError}
          </p>
        )}

        {sourceError && (
          <p role="alert" className="mt-3 text-xs text-[#9E1C20]">
            {sourceError}
          </p>
        )}

        {pdfNotice && (
          <p role="alert" className="mt-2 text-xs text-[#9E1C20]">
            {pdfNotice}
          </p>
        )}

        {sourceSummary && (
          <div className="mt-4 p-5 border border-[#DFD5C3] bg-[#FCFBF7] rounded-sm">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#DFD5C3]">
              <h2 className="font-serif text-xl font-semibold text-[#1C1815]">
                Síntesis — {SHORT_READINGS_SOURCE_LABELS[activeSource.id]}
              </h2>
              <span className="font-mono text-xs text-[#9E1C20]">{day.date}</span>
            </div>
            <div className="mt-3 text-sm text-[#1C1815] leading-relaxed whitespace-pre-line max-w-prose">
              {sourceSummary}
            </div>
            {sourceCitations.length > 0 && (
              <div className="mt-3 pt-3 border-t border-[#DFD5C3] flex flex-wrap gap-3">
                {sourceCitations.map((c) => (
                  <a
                    key={c.url}
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[#9E1C20] hover:underline underline-offset-4"
                  >
                    <span>{c.title || c.url}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Two-column Readings & Euchology */}
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-5 sm:p-9">
            {readingsVariant === 'feria' && syncLoading && !hasLiveReadings ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-center">
                <RefreshCw className="w-5 h-5 text-[#9E1C20] animate-spin" />
                <p className="text-sm text-[#5A5046]">
                  Sincronizando lecturas desde {SHORT_READINGS_SOURCE_LABELS[activeSource.id]}…
                </p>
              </div>
            ) : readingsVariant === 'feria' && syncError && !hasLiveReadings && !showLocalFallback ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-center max-w-md mx-auto">
                <p className="text-sm font-medium text-[#9E1C20]">{syncError}</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {onRefreshSourceReadings && (
                    <button
                      type="button"
                      onClick={onRefreshSourceReadings}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-[#FCFBF7] bg-[#9E1C20] hover:bg-[#7D1418] rounded-sm cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Reintentar</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowLocalFallback(true)}
                    className="inline-flex items-center h-9 px-3.5 text-xs font-medium text-[#1C1815] bg-[#F3EEE3] hover:bg-[#EAE1D0] border border-[#D4C7B2] rounded-sm cursor-pointer"
                  >
                    Ver texto base
                  </button>
                </div>
              </div>
            ) : (
            <div className="space-y-5 divide-y divide-[#DFD5C3]/70">
              {includePrimera && (
                <article>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                      {readings.primeraLectura.label}
                    </span>
                    <span className="font-mono text-xs text-[#5A5046] tabular-nums">
                      {readings.primeraLectura.citation}
                    </span>
                  </div>
                  <h2 className="mt-1 font-serif text-xl sm:text-2xl font-semibold text-[#1C1815] leading-tight">
                    {readings.primeraLectura.title}
                  </h2>
                  <div className="mt-2 space-y-1.5 font-serif text-[16.5px] sm:text-[17px] text-[#1C1815] leading-[1.35] max-w-prose">
                    {readings.primeraLectura.paragraphs.map((p, idx) => (
                      <p key={`pl-${idx}`}>{p}</p>
                    ))}
                  </div>
                </article>
              )}

              {includeSalmo && (
                <article className={includePrimera ? 'pt-4' : ''}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                      {readings.salmoResponsorial.label}
                    </span>
                    <span className="font-mono text-xs text-[#5A5046] tabular-nums">
                      {readings.salmoResponsorial.citation}
                    </span>
                  </div>
                  {readings.salmoResponsorial.response && (
                    <p className="mt-1.5 font-serif italic text-[16.5px] text-[#1C1815] leading-[1.3]">
                      <span className="not-italic font-semibold text-[#9E1C20] mr-1.5">R/.</span>
                      {readings.salmoResponsorial.response.replace(/^R\/\.?\s*/i, '')}
                    </p>
                  )}
                  {readings.salmoResponsorial.stanzas && readings.salmoResponsorial.stanzas.length > 0 ? (
                    <div className="mt-2 space-y-1.5 font-serif text-[16.5px] sm:text-[17px] text-[#1C1815] leading-[1.32] max-w-prose">
                      {readings.salmoResponsorial.stanzas.map((stanza, idx) => (
                        <p key={`sr-stanza-${idx}`} className="whitespace-pre-line">
                          {stanza}
                        </p>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-2 space-y-1.5 font-serif text-[16.5px] sm:text-[17px] text-[#1C1815] leading-[1.32] max-w-prose">
                      {readings.salmoResponsorial.paragraphs.map((p, idx) => (
                        <p key={`sr-p-${idx}`}>{p}</p>
                      ))}
                    </div>
                  )}
                </article>
              )}

              {readings.segundaLectura && includeSegunda && (
                <article className="pt-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                      {readings.segundaLectura.label}
                    </span>
                    <span className="font-mono text-xs text-[#5A5046] tabular-nums">
                      {readings.segundaLectura.citation}
                    </span>
                  </div>
                  <h2 className="mt-1 font-serif text-xl sm:text-2xl font-semibold text-[#1C1815] leading-tight">
                    {readings.segundaLectura.title}
                  </h2>
                  <div className="mt-2 space-y-1.5 font-serif text-[16.5px] sm:text-[17px] text-[#1C1815] leading-[1.35] max-w-prose">
                    {readings.segundaLectura.paragraphs.map((p, idx) => (
                      <p key={`sl-${idx}`}>{p}</p>
                    ))}
                  </div>
                </article>
              )}

              {includeEvangelio && (
                <>
                  <article className="pt-4">
                    <p className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                      Aclamación
                    </p>
                    <p className="mt-1 font-serif italic text-[16.5px] text-[#1C1815] leading-[1.32]">
                      {readings.aclamacion}
                    </p>
                  </article>

                  <article className="pt-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                        {readings.evangelio.label}
                      </span>
                      <span className="font-mono text-xs text-[#5A5046] tabular-nums">
                        {readings.evangelio.citation}
                      </span>
                    </div>
                    <h2 className="mt-1 font-serif text-xl sm:text-2xl font-semibold text-[#1C1815] leading-tight">
                      {readings.evangelio.title}
                    </h2>
                    <div className="mt-2 space-y-1.5 font-serif text-[16.5px] sm:text-[17px] text-[#1C1815] leading-[1.35] max-w-prose">
                      {readings.evangelio.paragraphs.map((p, idx) => (
                        <p
                          key={`ev-${idx}`}
                          className={
                            idx === 0
                              ? 'first-letter:text-4xl first-letter:font-serif first-letter:font-semibold first-letter:text-[#9E1C20] first-letter:float-left first-letter:mr-2 first-letter:mt-0.5 first-letter:leading-none'
                              : undefined
                          }
                        >
                          {p}
                        </p>
                      ))}
                    </div>
                  </article>
                </>
              )}

              {readings.sourceReflectionParagraphs &&
                readings.sourceReflectionParagraphs.length > 0 && (
                  <article className="pt-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                        Comentario
                      </span>
                      {readings.sourceReflectionAuthor && (
                        <span className="text-xs text-[#5A5046]">
                          {readings.sourceReflectionAuthor}
                        </span>
                      )}
                    </div>
                    {readings.sourceReflectionTitle && (
                      <h2 className="mt-1 font-serif text-xl font-semibold text-[#1C1815] leading-tight">
                        {readings.sourceReflectionTitle}
                      </h2>
                    )}
                    <div className="mt-2 space-y-1.5 text-sm sm:text-base text-[#5A5046] leading-[1.35] max-w-prose">
                      {readings.sourceReflectionParagraphs.map((p, idx) => (
                        <p key={`src-ref-${idx}`}>{p}</p>
                      ))}
                    </div>
                  </article>
                )}
            </div>
            )}
          </div>

          <aside className="lg:col-span-4 bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-4 sm:p-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
              Eucología
            </p>
            <dl className="mt-3 space-y-2 divide-y divide-[#DFD5C3]/70 text-sm">
              <div className="pt-0">
                <dt className="text-xs font-semibold text-[#9E1C20]">Antífona de entrada</dt>
                <dd className="mt-0.5 text-[#1C1815] leading-[1.32]">{euchology.entradaAntiphon}</dd>
              </div>
              <div className="pt-2">
                <dt className="text-xs font-semibold text-[#9E1C20]">Oración colecta</dt>
                <dd className="mt-0.5 text-[#1C1815] leading-[1.32]">{euchology.colecta}</dd>
              </div>
              <div className="pt-2">
                <dt className="text-xs font-semibold text-[#9E1C20]">Sobre las ofrendas</dt>
                <dd className="mt-0.5 text-[#1C1815] leading-[1.32]">{euchology.sobreLasOfrendas}</dd>
              </div>
              <div className="pt-2">
                <dt className="text-xs font-semibold text-[#9E1C20]">Prefacio</dt>
                <dd className="mt-0.5 text-[#1C1815] leading-[1.32]">{euchology.prefacio}</dd>
              </div>
              <div className="pt-2">
                <dt className="text-xs font-semibold text-[#9E1C20]">Antífona de comunión</dt>
                <dd className="mt-0.5 text-[#1C1815] leading-[1.32]">{euchology.comunionAntiphon}</dd>
              </div>
              <div className="pt-2">
                <dt className="text-xs font-semibold text-[#9E1C20]">Después de la comunión</dt>
                <dd className="mt-0.5 text-[#1C1815] leading-[1.32]">{euchology.despuesDeLaComunion}</dd>
              </div>
            </dl>
          </aside>
        </div>
      </div>
    </section>
  );
};
