import React from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import type { EuchologySet, LiturgicalDayInfo, SaintEntry } from '../types/liturgy';
import { SafeImage } from './SafeImage';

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
  onBackHome: () => void;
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

  // Show rich detailed cards for the primary saints (up to 4 with longer biographies),
  // and a crisp scannable directory for the rest of the day's saints
  const richSaints = saints.filter((s) => (s.biography?.length ?? 0) > 150 || Boolean(s.imageUrl));
  const primaryList = richSaints.length > 0 ? richSaints : saints.slice(0, 3);
  const primaryNames = new Set(primaryList.map((s) => s.name));
  const directorySaints = saints.filter((s) => !primaryNames.has(s.name));

  return (
    <section id="santoral" className="py-6 sm:py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#DFD5C3]">
          <div>
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1C1815] leading-tight">
              Santoral
            </h1>
            <p className="mt-1 text-xs text-[#5A5046]">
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
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] hover:bg-[#F3EEE3] border border-[#D4C7B2] rounded-sm cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#9E1C20] ${loading ? 'animate-spin' : ''}`} />
                <span>{loading ? 'Buscando…' : 'Actualizar'}</span>
              </button>
            )}
          </div>
        </div>

        {syncError && (
          <p role="status" className="mt-3 text-xs text-[#9E1C20]">
            {syncError}
          </p>
        )}

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Primary Saints + Multi-source Directory */}
          <div className="lg:col-span-8 bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-5 sm:p-8 space-y-8">
            {loading && !isLiveSynced ? (
              <div className="py-8 space-y-5" aria-busy="true">
                <div className="h-7 w-64 bg-[#EAE1D0] rounded animate-pulse" />
                <div className="space-y-2">
                  <div className="h-4 w-full bg-[#F3EEE3] rounded animate-pulse" />
                  <div className="h-4 w-5/6 bg-[#F3EEE3] rounded animate-pulse" />
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-7 divide-y divide-[#DFD5C3]/70">
                  {primaryList.map((saint) => {
                    const paragraphs =
                      saint.biographyParagraphs && saint.biographyParagraphs.length > 0
                        ? saint.biographyParagraphs
                        : [saint.biography];
                    const safeSaintUrl = getSafeExternalUrl(saint.sourceUrl);

                    return (
                      <article key={`${selectedDate}-${saint.name}`} className="pt-7 first:pt-0">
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

                        <h2 className="mt-1.5 font-serif text-2xl sm:text-3xl font-semibold text-[#1C1815]">
                          {saint.name}
                        </h2>
                        {saint.title && saint.title !== 'Testigo del Martirologio Romano' && (
                          <p className="mt-0.5 text-xs text-[#5A5046]">{saint.title}</p>
                        )}

                        <div className="mt-3 space-y-2.5 max-w-prose">
                          {paragraphs.map((paragraph, pIdx) => (
                            <p key={pIdx} className="text-[15px] text-[#1C1815] leading-relaxed">
                              {paragraph}
                            </p>
                          ))}
                        </div>

                        {saint.spiritualQuote && (
                          <blockquote className="mt-4 py-2.5 border-t border-b border-[#DFD5C3] font-serif italic text-base text-[#1C1815] max-w-prose">
                            {saint.spiritualQuote}
                          </blockquote>
                        )}

                        {safeSaintUrl && (
                          <a
                            href={safeSaintUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-3 inline-flex items-center gap-1 text-xs text-[#9E1C20] hover:underline underline-offset-4"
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
                  <div className="pt-6 border-t border-[#DFD5C3]">
                    <h2 className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20] mb-4">
                      Otros santos y beatos del día ({directorySaints.length})
                    </h2>
                    <ul className="divide-y divide-[#DFD5C3]/60">
                      {directorySaints.map((saint) => {
                        const safeSaintUrl = getSafeExternalUrl(saint.sourceUrl);
                        return (
                          <li
                            key={`${selectedDate}-dir-${saint.name}`}
                            className="py-3 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1.5"
                          >
                            <div className="min-w-0">
                              <p className="font-serif text-lg font-semibold text-[#1C1815] leading-snug">
                                {saint.name}
                              </p>
                              {saint.biography &&
                                !saint.biography.includes('inscrito en el santoral del') && (
                                  <p className="mt-0.5 text-xs text-[#5A5046] leading-relaxed max-w-prose">
                                    {saint.biography}
                                  </p>
                                )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0 text-[11px] text-[#7C7062]">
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

          <aside className="lg:col-span-4 bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-5">
            <div className="overflow-hidden border border-[#DFD5C3] bg-[#F3EEE3] rounded-sm">
              <SafeImage
                key={`${selectedDate}-${sidebarImageSrc}`}
                src={sidebarImageSrc}
                fallbackSrc={fallbackImg}
                alt={sidebarImageAlt}
                className="w-full h-64 object-cover"
                fallbackTitle={featuredSaintWithImage?.name || 'Martirologio Romano'}
              />
            </div>
            {featuredSaintWithImage && (
              <p className="mt-2 italic text-xs text-[#5A5046]">
                {featuredSaintWithImage.imageCaption || featuredSaintWithImage.name}
              </p>
            )}

            <div className="mt-5 pt-4 border-t border-[#DFD5C3] space-y-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                Oración colecta
              </p>
              <p className="text-sm text-[#1C1815] leading-relaxed">{euchology.colecta}</p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
};
