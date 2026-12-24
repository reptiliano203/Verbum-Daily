import React, { useEffect, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import type { AngelusEntry, LiturgicalDayInfo } from '../types/liturgy';
import { SafeImage } from './SafeImage';
import { SectionBackdrop } from './SectionBackdrop';
import frescoBg from '../assets/images/bg_angelus_fresco_1798093269599.jpg';

interface AngelusSectionProps {
  day: LiturgicalDayInfo;
  entries: AngelusEntry[];
  onRefreshLiveAngelus: () => void;
  angelusLoading: boolean;
  angelusError: string | null;
}

export const AngelusSection: React.FC<AngelusSectionProps> = ({
  day,
  entries,
  onRefreshLiveAngelus,
  angelusLoading,
  angelusError,
}) => {
  const isEasterSeason = day.season === 'Pascua' || day.season === 'Tiempo Pascual';
  const [prayerMode, setPrayerMode] = useState<'angelus' | 'regina'>(
    isEasterSeason ? 'regina' : 'angelus'
  );

  useEffect(() => {
    setPrayerMode(isEasterSeason ? 'regina' : 'angelus');
  }, [isEasterSeason]);

  const featured = entries[0];
  const recent = entries.slice(1);
  const fallbackBasilica = '/images/news_vatican_basilica_1797355525027.jpg';

  return (
    <section
      id="angelus"
      className="relative isolate overflow-x-clip flex-1 w-full bg-[#EFE7D6]"
    >
      <SectionBackdrop
        imageSrc={frescoBg}
        imageClassName="opacity-[0.58] saturate-[0.9]"
        veilClassName="bg-gradient-to-b from-[#FAF7F0]/48 via-[#F4EEE1]/60 to-[#EBE2CE]/78"
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 px-4 py-3 bg-[#FCFBF7]/90 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm">
          <div>
            <h1 className="font-serif text-3xl sm:text-[2.15rem] font-semibold text-[#1C1815] leading-tight">
              {isEasterSeason ? 'Regina Caeli' : 'Ángelus'}
            </h1>
            <p className="mt-0.5 text-xs text-[#5A5046]">{day.formattedDate}</p>
          </div>

          <button
            type="button"
            onClick={onRefreshLiveAngelus}
            disabled={angelusLoading}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] hover:bg-[#EFE9DC] border border-[#D4C7B2] rounded-sm cursor-pointer disabled:opacity-60 whitespace-nowrap self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#9E1C20] ${angelusLoading ? 'animate-spin' : ''}`} />
            <span>{angelusLoading ? 'Actualizando…' : 'Actualizar'}</span>
          </button>
        </div>

        {angelusError && (
          <p role="alert" className="mt-2.5 text-xs text-[#9E1C20]">
            {angelusError}
          </p>
        )}

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
          {/* Main Angelus */}
          <div className="lg:col-span-8 space-y-4">
            {featured && (
              <article className="bg-[#FCFBF7]/95 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm overflow-hidden shadow-[0_1px_4px_rgba(28,24,21,0.06)]">
                <div className="aspect-[16/9] max-h-[380px] w-full overflow-hidden bg-[#F1EAE0] border-b border-[#DCD2BE]">
                  <SafeImage
                    key={`${featured.id}-${featured.imageUrl || 'default'}`}
                    src={featured.imageUrl || fallbackBasilica}
                    fallbackSrc={fallbackBasilica}
                    alt={featured.imageAlt || featured.title}
                    className="w-full h-full object-cover"
                    fallbackTitle={featured.title}
                  />
                </div>

                <div className="p-4 sm:p-6 space-y-3">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#5A5046]">
                    <span className="font-semibold text-[#9E1C20]">{featured.dateLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{featured.popeName}</span>
                  </div>

                  <h2 className="font-serif text-2xl sm:text-[1.75rem] font-semibold text-[#1C1815] leading-snug">
                    {featured.title}
                  </h2>

                  <ul className="space-y-1.5 text-[15px] text-[#1C1815] leading-[1.36] list-disc pl-5">
                    {featured.summaryBullets.map((bullet, idx) => (
                      <li key={`${featured.id}-b-${idx}`}>{bullet}</li>
                    ))}
                  </ul>

                  <blockquote className="py-2.5 border-t border-b border-[#B88C32]/50 font-serif italic text-[17px] text-[#1C1815] leading-[1.32]">
                    {featured.keyQuote}
                  </blockquote>

                  <div className="flex items-center justify-end">
                    <a
                      href={featured.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#1C1815] hover:text-[#9E1C20] hover:underline underline-offset-4"
                    >
                      <span>Leer en {featured.sourceName}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </article>
            )}

            {recent.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {recent.map((entry) => (
                  <article
                    key={entry.id}
                    className="bg-[#FCFBF7]/95 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm p-4 flex flex-col justify-between shadow-[0_1px_4px_rgba(28,24,21,0.05)]"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#9E1C20]">{entry.dateLabel}</p>
                      <h3 className="mt-1 font-serif text-lg font-semibold text-[#1C1815] leading-snug">
                        {entry.title}
                      </h3>
                      <p className="mt-1.5 font-serif italic text-sm text-[#5A5046] leading-[1.3]">
                        {entry.keyQuote}
                      </p>
                    </div>
                    <a
                      href={entry.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[#1C1815] hover:text-[#9E1C20] hover:underline underline-offset-4"
                    >
                      <span>Fuente</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </article>
                ))}
              </div>
            )}
          </div>

          {/* Midday Prayer */}
          <aside className="lg:col-span-4 bg-[#FCFBF7]/95 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm p-4 shadow-[0_1px_4px_rgba(28,24,21,0.05)]">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#B88C32]/50">
              <h2 className="font-serif text-xl font-semibold text-[#1C1815]">
                {prayerMode === 'angelus' ? 'El Ángelus' : 'Regina Caeli'}
              </h2>
              <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#EFE9DC] border border-[#DFD5C3] rounded-sm">
                <button
                  type="button"
                  onClick={() => setPrayerMode('angelus')}
                  className={`px-2 py-1 text-[11px] rounded-sm cursor-pointer ${
                    prayerMode === 'angelus'
                      ? 'bg-[#FCFBF7] text-[#9E1C20] font-semibold'
                      : 'text-[#5A5046] hover:text-[#1C1815]'
                  }`}
                >
                  Ángelus
                </button>
                <button
                  type="button"
                  onClick={() => setPrayerMode('regina')}
                  className={`px-2 py-1 text-[11px] rounded-sm cursor-pointer ${
                    prayerMode === 'regina'
                      ? 'bg-[#FCFBF7] text-[#9E1C20] font-semibold'
                      : 'text-[#5A5046] hover:text-[#1C1815]'
                  }`}
                >
                  Regina
                </button>
              </div>
            </div>

            {prayerMode === 'angelus' ? (
              <div className="mt-3 space-y-2.5 text-[15px] font-serif text-[#1C1815] leading-[1.35]">
                <p>
                  <strong className="text-[#9E1C20]">V/.</strong> El ángel del Señor anunció a María.
                  <br />
                  <strong className="text-[#1C1815]">R/.</strong> Y concibió por obra del Espíritu Santo.
                </p>
                <p>
                  <strong className="text-[#9E1C20]">V/.</strong> He aquí la esclava del Señor.
                  <br />
                  <strong className="text-[#1C1815]">R/.</strong> Hágase en mí según tu palabra.
                </p>
                <p>
                  <strong className="text-[#9E1C20]">V/.</strong> Y el Verbo se hizo carne.
                  <br />
                  <strong className="text-[#1C1815]">R/.</strong> Y habitó entre nosotros.
                </p>
                <p className="pt-2.5 border-t border-[#DCD2BE] text-sm leading-[1.35]">
                  Derrama, Señor, tu gracia sobre nuestros corazones, para que cuantos hemos conocido por el anuncio del ángel la encarnación de tu Hijo Jesucristo, por su pasión y su cruz seamos llevados a la gloria de la resurrección. Amén.
                </p>
              </div>
            ) : (
              <div className="mt-3 space-y-2.5 text-[15px] font-serif text-[#1C1815] leading-[1.35]">
                <p>
                  <strong className="text-[#9E1C20]">V/.</strong> Reina del cielo, alégrate, aleluya.
                  <br />
                  <strong className="text-[#1C1815]">R/.</strong> Porque el Señor, a quien mereciste llevar, aleluya.
                </p>
                <p>
                  <strong className="text-[#9E1C20]">V/.</strong> Resucitó, según su palabra, aleluya.
                  <br />
                  <strong className="text-[#1C1815]">R/.</strong> Ruega al Señor por nosotros, aleluya.
                </p>
                <p className="pt-2.5 border-t border-[#DCD2BE] text-sm leading-[1.35]">
                  Oh Dios, que por la resurrección de tu Hijo, nuestro Señor Jesucristo, te dignaste dar la alegría al mundo, concédenos que, por su Madre, la Virgen María, alcancemos los gozos de la vida eterna. Amén.
                </p>
              </div>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
};
