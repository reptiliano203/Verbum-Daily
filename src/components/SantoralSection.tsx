import React from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import type { EuchologySet, LiturgicalDayInfo, SaintEntry } from '../types/liturgy';
import { SafeImage } from './SafeImage';
import { SectionBackdrop } from './SectionBackdrop';

interface SantoralSectionProps {
  day: LiturgicalDayInfo;
  selectedDate: string;
  saints: SaintEntry[];
  euchology: EuchologySet;
  loading?: boolean;
  syncError?: string | null;
  sourceUrl?: string;
  isLiveSynced?: boolean;
  onRefreshSantoral?: () => void;
}

function getSafeExternalUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export const SantoralSection: React.FC<SantoralSectionProps> = ({
  day,
  selectedDate,
  saints,
  euchology,
  loading = false,
  syncError = null,
  sourceUrl,
  isLiveSynced = false,
  onRefreshSantoral,
}) => {
  const safePageSourceUrl = getSafeExternalUrl(sourceUrl);
  const featuredSaintWithImage = saints.find((s) => Boolean(s.imageUrl));
  const fallbackImg = '/images/saint_manuscript_art_1797355527177.jpg';
  const sidebarImageSrc = featuredSaintWithImage?.imageUrl || fallbackImg;
  const sidebarImageAlt =
    featuredSaintWithImage?.imageCaption ||
    (featuredSaintWithImage
      ? `Iconografía de ${featuredSaintWithImage.name}`
      : 'Martirologio Romano');

  const richSaints = saints.filter((s) => (s.biography?.length ?? 0) > 150 || Boolean(s.imageUrl));
  const primaryList = richSaints.length > 0 ? richSaints : saints.slice(0, 3);
  const primaryNames = new Set(primaryList.map((s) => s.name));
  const directorySaints = saints.filter((s) => !primaryNames.has(s.name));

  return (
    <section
      id="santoral"
      className="relative isolate overflow-x-clip flex-1 w-full bg-[#EFE7D6]"
    >
      <SectionBackdrop
        imageSrc="/images/saint_manuscript_art_1797355527177.jpg"
        imageClassName="opacity-[0.46] saturate-[0.88]"
        veilClassName="bg-gradient-to-b from-[#FAF7F0]/52 via-[#F4EEE1]/64 to-[#EBE2CE]/80"
        subtlePattern="botanical"
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 px-4 py-3 bg-[#FCFBF7]/90 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm">
          <div>
            <h1 className="font-serif text-3xl sm:text-[2.15rem] font-semibold text-[#1C1815] leading-tight">
              Santoral
            </h1>
            <p className="mt-0.5 text-xs text-[#5A5046]">
              {day.formattedDate} · {saints.length}{' '}
              {saints.length === 1 ? 'santo' : 'santos y beatos'}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {safePageSourceUrl && (
              <a
                href={safePageSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-[#5A5046] hover:text-[#9E1C20] underline underline-offset-4 whitespace-nowrap"
              >
                <span>Ver fuente</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {onRefreshSantoral && (
              <button
                type="button"
                onClick={onRefreshSantoral}
                disabled={loading}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] hover:bg-[#EFE9DC] border border-[#D4C7B2] rounded-sm cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#9E1C20] ${loading ? 'animate-spin' : ''}`} />
                <span>{loading ? 'Buscando…' : 'Actualizar'}</span>
              </button>
            )}
          </div>
        </div>

        {syncError && (
          <p role="status" className="mt-2.5 text-xs text-[#9E1C20]">
            {syncError}
          </p>
        )}

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
          {/* Primary Saints + Multi-source Directory */}
          <div className="lg:col-span-8 bg-[#FCFBF7]/95 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm p-4 sm:p-6 space-y-5 shadow-[0_1px_4px_rgba(28,24,21,0.05)]">
            {loading && !isLiveSynced ? (
              <div className="py-6 space-y-4" aria-busy="true">
                <div className="h-6 w-64 bg-[#EFE9DC] rounded animate-pulse" />
                <div className="space-y-2">
                  <div className="h-4 w-full bg-[#F3EEE3] rounded animate-pulse" />
                  <div className="h-4 w-5/6 bg-[#F3EEE3] rounded animate-pulse" />
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-5 divide-y divide-[#DFD5C3]">
                  {primaryList.map((saint) => {
                    const paragraphs =
                      saint.biographyParagraphs && saint.biographyParagraphs.length > 0
                        ? saint.biographyParagraphs
                        : [saint.biography];
                    const safeSaintUrl = getSafeExternalUrl(saint.sourceUrl);

                    return (
                      <article key={`${selectedDate}-${saint.name}`} className="pt-5 first:pt-0">
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#5A5046]">
                          <span className="font-semibold text-[#9E1C20]">
                            {saint.isMexicanOrCEM ? 'Calendario CEM' : saint.century}
                          </span>
                          {saint.sourceName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{saint.sourceName.replace(' · Santo del Día', '')}</span>
                            </>
                          )}
                        </div>

                        <h2 className="mt-1 font-serif text-2xl sm:text-[1.7rem] font-semibold text-[#1C1815] leading-tight">
                          {saint.name}
                        </h2>
                        {saint.title && saint.title !== 'Testigo del Martirologio Romano' && (
                          <p className="mt-0.5 text-xs text-[#5A5046]">{saint.title}</p>
                        )}

                        <div className="mt-2.5 space-y-1.5 max-w-prose">
                          {paragraphs.map((paragraph, pIdx) => (
                            <p key={pIdx} className="text-[15px] text-[#1C1815] leading-[1.38]">
                              {paragraph}
                            </p>
                          ))}
                        </div>

                        {saint.spiritualQuote && (
                          <blockquote className="mt-3 py-2 border-t border-b border-[#B88C32]/50 font-serif italic text-[15.5px] text-[#1C1815] max-w-prose leading-[1.3]">
                            {saint.spiritualQuote}
                          </blockquote>
                        )}

                        {safeSaintUrl && (
                          <a
                            href={safeSaintUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-[#1C1815] hover:text-[#9E1C20] hover:underline underline-offset-4"
                          >
                            <span>Leer ficha</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </article>
                    );
                  })}
                </div>

                {/* Additional Saints from All Sources */}
                {directorySaints.length > 0 && (
                  <div className="pt-4 border-t border-[#DFD5C3]">
                    <h2 className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20] mb-2.5">
                      Otros santos y beatos del día ({directorySaints.length})
                    </h2>
                    <ul className="divide-y divide-[#DFD5C3]/80">
                      {directorySaints.map((saint) => {
                        const safeSaintUrl = getSafeExternalUrl(saint.sourceUrl);
                        return (
                          <li
                            key={`${selectedDate}-dir-${saint.name}`}
                            className="py-2 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1"
                          >
                            <div className="min-w-0">
                              <p className="font-serif text-[17px] font-semibold text-[#1C1815] leading-snug">
                                {saint.name}
                              </p>
                              {saint.biography &&
                                !saint.biography.includes('inscrito en el santoral del') && (
                                  <p className="mt-0.5 text-xs text-[#5A5046] leading-[1.32] max-w-prose">
                                    {saint.biography}
                                  </p>
                                )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0 text-[11px] text-[#5A5046]">
                              {safeSaintUrl ? (
                                <a
                                  href={safeSaintUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 hover:text-[#9E1C20] underline underline-offset-4 whitespace-nowrap"
                                >
                                  <span>{saint.sourceName || 'Fuente'}</span>
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              ) : (
                                <span>{saint.sourceName || saint.century}</span>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>

          <aside className="lg:col-span-4 bg-[#FCFBF7]/95 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm p-4 shadow-[0_1px_4px_rgba(28,24,21,0.05)]">
            <div className="overflow-hidden border border-[#DCD2BE] bg-[#F1EAE0] rounded-sm">
              <SafeImage
                key={`${selectedDate}-${sidebarImageSrc}`}
                src={sidebarImageSrc}
                fallbackSrc={fallbackImg}
                alt={sidebarImageAlt}
                className="w-full h-56 object-cover"
                fallbackTitle={featuredSaintWithImage?.name || 'Martirologio Romano'}
              />
            </div>
            {featuredSaintWithImage && (
              <p className="mt-1.5 italic text-xs text-[#5A5046]">
                {featuredSaintWithImage.imageCaption || featuredSaintWithImage.name}
              </p>
            )}

            <div className="mt-4 pt-3 border-t border-[#DCD2BE] space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                Oración colecta
              </p>
              <p className="text-sm text-[#1C1815] leading-[1.35]">{euchology.colecta}</p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
};
