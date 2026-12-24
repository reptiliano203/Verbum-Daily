import React from 'react';
import { Check, Copy, ExternalLink, RefreshCw } from 'lucide-react';
import type {
  JaculatoriaOption,
  LiturgicalColor,
  LiturgicalDayInfo,
  SacredArtwork,
} from '../types/liturgy';
import { SafeImage } from './SafeImage';

interface LiturgicalHeroProps {
  day: LiturgicalDayInfo;
  artwork: SacredArtwork;
  selectedColor: LiturgicalColor;
  activeJaculatoria: JaculatoriaOption;
  jaculatoriaCopied: boolean;
  onCycleJaculatoria: () => void;
  onCopyJaculatoria: () => void;
  onConsultLiveLiturgy: () => void;
  liveLiturgyLoading: boolean;
  liveLiturgySummary: string | null;
  liveLiturgySources: Array<{ url: string; title?: string }>;
  liveLiturgyError: string | null;
  artworkLoading?: boolean;
  onNextArtwork?: () => void;
}

const COLOR_TEXT_ACCENT: Record<LiturgicalColor, string> = {
  Blanco: 'text-[#8C6D23]',
  Rojo: 'text-[#9E1C20]',
  Verde: 'text-[#2D5A36]',
  Morado: 'text-[#5A2D6A]',
  Rosa: 'text-[#9B3B5A]',
};

export const LiturgicalHero: React.FC<LiturgicalHeroProps> = ({
  day,
  artwork,
  selectedColor,
  activeJaculatoria,
  jaculatoriaCopied,
  onCycleJaculatoria,
  onCopyJaculatoria,
  onConsultLiveLiturgy,
  liveLiturgyLoading,
  liveLiturgySummary,
  liveLiturgySources,
  liveLiturgyError,
  artworkLoading = false,
  onNextArtwork,
}) => {
  return (
    <section id="inicio">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left Editorial Folio */}
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-5 sm:p-9">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5A5046] pb-4 border-b border-[#DFD5C3]">
                <span className="font-medium text-[#9E1C20]">{day.formattedDate}</span>
                <span aria-hidden="true">·</span>
                <span>{day.weekLabel}</span>
                <span aria-hidden="true">·</span>
                <span className={COLOR_TEXT_ACCENT[selectedColor]}>{selectedColor}</span>
              </div>

              <h1 className="mt-5 font-serif text-3xl sm:text-5xl font-semibold text-[#1C1815] leading-[1.12] [text-wrap:balance]">
                {day.celebrationTitle}
              </h1>

              {/* Jaculatoria */}
              <div className="mt-7 pt-5 border-t border-[#DFD5C3]">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-[#9E1C20]">
                    Jaculatoria · {activeJaculatoria.moment}
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={onCycleJaculatoria}
                      className="text-xs text-[#5A5046] hover:text-[#9E1C20] underline underline-offset-4 cursor-pointer whitespace-nowrap"
                    >
                      Otra
                    </button>
                    <button
                      type="button"
                      onClick={onCopyJaculatoria}
                      aria-label="Copiar jaculatoria"
                      className="inline-flex items-center gap-1 text-xs text-[#1C1815] hover:text-[#9E1C20] cursor-pointer whitespace-nowrap"
                    >
                      {jaculatoriaCopied ? (
                        <Check className="w-3.5 h-3.5 text-[#2D5A36]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#9E1C20]" />
                      )}
                      <span>{jaculatoriaCopied ? 'Copiada' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>
                <p className="mt-2 font-serif italic text-xl sm:text-2xl text-[#1C1815] leading-snug">
                  «{activeJaculatoria.text}»
                </p>
              </div>

              <div className="mt-6 pt-5 border-t border-[#DFD5C3]">
                <button
                  type="button"
                  onClick={onConsultLiveLiturgy}
                  disabled={liveLiturgyLoading}
                  className="inline-flex items-center gap-2 h-9 px-4 text-xs font-medium text-[#FCFBF7] bg-[#9E1C20] hover:bg-[#7D1418] rounded-sm transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${liveLiturgyLoading ? 'animate-spin' : ''}`} />
                  <span>{liveLiturgyLoading ? 'Consultando…' : 'Resumen del día'}</span>
                </button>
              </div>
            </div>

            {liveLiturgyError && (
              <p role="alert" className="text-xs text-[#9E1C20]">
                {liveLiturgyError}
              </p>
            )}

            {liveLiturgySummary && (
              <div className="p-5 sm:p-7 border border-[#DFD5C3] bg-[#FCFBF7] rounded-sm">
                <h2 className="font-serif text-xl font-semibold text-[#9E1C20] pb-3 border-b border-[#DFD5C3]">
                  Resumen del día
                </h2>
                <div className="mt-3 text-sm text-[#1C1815] leading-relaxed whitespace-pre-line max-w-prose">
                  {liveLiturgySummary}
                </div>
                {liveLiturgySources.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-[#DFD5C3] flex flex-wrap gap-3">
                    {liveLiturgySources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-[#9E1C20] hover:underline underline-offset-4"
                      >
                        <span>{src.title || src.url}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Framed Sacred Art */}
          <div className="lg:col-span-5">
            <figure className="border border-[#DFD5C3] bg-[#FCFBF7] rounded-sm p-3">
              <div className="aspect-[3/4] w-full overflow-hidden border border-[#DFD5C3] bg-[#F3EEE3] rounded-sm">
                <SafeImage
                  key={artwork.id}
                  src={artwork.imagePath}
                  fallbackSrc={artwork.fallbackImagePath}
                  alt={artwork.imageAlt}
                  className="w-full h-full object-cover"
                  fallbackTitle={artwork.title}
                />
              </div>

              <figcaption className="mt-3 pt-2.5 border-t border-[#DFD5C3] flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-serif text-lg font-semibold text-[#1C1815] leading-snug">
                    {artwork.title}
                  </p>
                  {(artwork.artist || artwork.yearOrPeriod) && (
                    <p className="mt-0.5 text-xs text-[#5A5046] truncate">
                      {[artwork.artist, artwork.yearOrPeriod].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                {onNextArtwork && (
                  <button
                    type="button"
                    onClick={onNextArtwork}
                    disabled={artworkLoading}
                    className="inline-flex items-center gap-1 text-xs text-[#9E1C20] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3 h-3 ${artworkLoading ? 'animate-spin' : ''}`} />
                    <span>Otra</span>
                  </button>
                )}
              </figcaption>
            </figure>
          </div>
        </div>
      </div>
    </section>
  );
};
