import React from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import type {
  JaculatoriaOption,
  LiturgicalColor,
  LiturgicalDayInfo,
  SacredArtwork,
} from '../types/liturgy';
import { SafeImage } from './SafeImage';
import { SectionBackdrop } from './SectionBackdrop';
import brocadeBg from '../assets/images/bg_liturgical_brocade_1798093267956.jpg';

interface LiturgicalHeroProps {
  day: LiturgicalDayInfo;
  artwork: SacredArtwork;
  selectedColor: LiturgicalColor;
  activeJaculatoria: JaculatoriaOption;
  jaculatoriaCopied: boolean;
  onCycleJaculatoria: () => void;
  onCopyJaculatoria: () => void;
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
  artworkLoading = false,
  onNextArtwork,
}) => {
  return (
    <section
      id="inicio"
      className="relative isolate overflow-x-clip flex-1 w-full bg-[#EFE7D6]"
    >
      <SectionBackdrop
        imageSrc={brocadeBg}
        imageClassName="opacity-[0.65] saturate-[0.95]"
        veilClassName="bg-gradient-to-b from-[#FAF7F0]/45 via-[#F4EEE1]/55 to-[#EBE2CE]/75"
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-start">
          {/* Left Editorial Folio */}
          <div className="lg:col-span-7">
            <div className="bg-[#FCFBF7]/95 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm p-4 sm:p-7 shadow-[0_1px_4px_rgba(28,24,21,0.06)]">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5A5046] pb-3 border-b border-[#DCD2BE]">
                <span className="font-semibold text-[#9E1C20]">{day.formattedDate}</span>
                <span aria-hidden="true">·</span>
                <span>{day.weekLabel}</span>
                <span aria-hidden="true">·</span>
                <span className={COLOR_TEXT_ACCENT[selectedColor]}>{selectedColor}</span>
              </div>

              <h1 className="mt-3.5 font-serif text-3xl sm:text-[2.65rem] font-semibold text-[#1C1815] leading-[1.08] [text-wrap:balance]">
                {day.celebrationTitle}
              </h1>

              <div className="mt-3 h-px w-16 bg-[#B88C32]" aria-hidden="true" />

              {/* Jaculatoria */}
              <div className="mt-4 pt-3.5 border-t border-[#DCD2BE]/80">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-[#9E1C20]">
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
                <p className="mt-1.5 font-serif italic text-xl sm:text-[1.45rem] text-[#1C1815] leading-[1.24]">
                  «{activeJaculatoria.text}»
                </p>
              </div>
            </div>
          </div>

          {/* Right Framed Sacred Art */}
          <div className="lg:col-span-5">
            <figure className="border border-[#D5C9B2] bg-[#FCFBF7]/95 backdrop-blur-[2px] rounded-sm p-2.5 shadow-[0_1px_4px_rgba(28,24,21,0.06)]">
              <div className="aspect-[3/4] max-h-[520px] w-full overflow-hidden border border-[#DCD2BE] bg-[#F1EAE0] rounded-sm">
                <SafeImage
                  key={artwork.id}
                  src={artwork.imagePath}
                  fallbackSrc={artwork.fallbackImagePath}
                  alt={artwork.imageAlt}
                  className="w-full h-full object-cover"
                  fallbackTitle={artwork.title}
                />
              </div>

              <figcaption className="mt-2.5 pt-2 border-t border-[#DCD2BE] flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-serif text-base sm:text-lg font-semibold text-[#1C1815] leading-snug">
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
