import React, { useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import type { AngelusEntry, LiturgicalDayInfo } from '../types/liturgy';
import { SafeImage } from './SafeImage';

interface AngelusSectionProps {
  day: LiturgicalDayInfo;
  entries: AngelusEntry[];
  onRefreshLiveAngelus: () => void;
  angelusLoading: boolean;
  angelusError: string | null;
  onBackHome: () => void;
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

  const featured = entries[0];
  const recent = entries.slice(1);
  const fallbackBasilica = '/images/news_vatican_basilica_1797355525027.jpg';

  return (
    <section id="angelus" className="py-6 sm:py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#DFD5C3]">
          <div>
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1C1815] leading-tight">
              {isEasterSeason ? 'Regina Caeli' : 'Ángelus'}
            </h1>
            <p className="mt-1 text-xs text-[#5A5046]">{day.formattedDate}</p>
          </div>

          <button
            type="button"
            onClick={onRefreshLiveAngelus}
            disabled={angelusLoading}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] hover:bg-[#F3EEE3] border border-[#D4C7B2] rounded-sm cursor-pointer disabled:opacity-60 whitespace-nowrap self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#9E1C20] ${angelusLoading ? 'animate-spin' : ''}`} />
            <span>{angelusLoading ? 'Actualizando…' : 'Actualizar'}</span>
          </button>
        </div>

        {angelusError && (
          <p role="alert" className="mt-3 text-xs text-[#9E1C20]">
            {angelusError}
          </p>
        )}

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Main Angelus */}
          <div className="lg:col-span-8 space-y-6">
            {featured && (
              <article className="bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm overflow-hidden">
                <div className="aspect-[16/9] w-full overflow-hidden bg-[#F3EEE3] border-b border-[#DFD5C3]">
                  <SafeImage
                    key={`${featured.id}-${featured.imageUrl || 'default'}`}
                    src={featured.imageUrl || fallbackBasilica}
                    fallbackSrc={fallbackBasilica}
                    alt={featured.imageAlt || featured.title}
                    className="w-full h-full object-cover"
                    fallbackTitle={featured.title}
                  />
                </div>

                <div className="p-5 sm:p-8 space-y-4">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#5A5046]">
                    <span className="font-semibold text-[#9E1C20]">{featured.dateLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{featured.popeName}</span>
                  </div>

                  <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1C1815] leading-snug">
                    {featured.title}
                  </h2>

                  <ul className="space-y-2 text-[15px] text-[#1C1815] leading-relaxed list-disc pl-5">
                    {featured.summaryBullets.map((bullet, idx) => (
                      <li key={`${featured.id}-b-${idx}`}>{bullet}</li>
                    ))}
                  </ul>

                  <blockquote className="py-3 border-t border-b border-[#DFD5C3] font-serif italic text-lg text-[#1C1815] leading-relaxed">
                    {featured.keyQuote}
                  </blockquote>

                  <div className="flex items-center justify-end">
                    <a
                      href={featured.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#9E1C20] hover:underline underline-offset-4"
                    >
                      <span>Leer en {featured.sourceName}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </article>
            )}

            {recent.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {recent.map((entry) => (
                  <article
                    key={entry.id}
                    className="bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-5 flex flex-col justify-between"
                  >
                    <div>
                      <p className="text-xs font-medium text-[#9E1C20]">{entry.dateLabel}</p>
                      <h3 className="mt-1.5 font-serif text-xl font-semibold text-[#1C1815] leading-snug">
                        {entry.title}
                      </h3>
                      <p className="mt-2 font-serif italic text-sm text-[#5A5046]">
                        {entry.keyQuote}
                      </p>
                    </div>
                    <a
                      href={entry.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-4 inline-flex items-center gap-1 text-xs text-[#9E1C20] hover:underline underline-offset-4"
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
          <aside className="lg:col-span-4 bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-5">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#DFD5C3]">
              <h2 className="font-serif text-xl font-semibold text-[#1C1815]">
                {prayerMode === 'angelus' ? 'El Ángelus' : 'Regina Caeli'}
              </h2>
              <div className="inline-flex items-center gap-1 p-0.5 bg-[#EFE9DC] border border-[#DFD5C3] rounded-sm">
                <button
                  type="button"
                  onClick={() => setPrayerMode('angelus')}
                  className={`px-2 py-1 text-[11px] rounded-sm cursor-pointer ${
                    prayerMode === 'angelus'
                      ? 'bg-[#FCFBF7] text-[#9E1C20] font-semibold'
                      : 'text-[#5A5046]'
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
                      : 'text-[#5A5046]'
                  }`}
                >
                  Regina
                </button>
              </div>
            </div>

            {prayerMode === 'angelus' ? (
              <div className="mt-4 space-y-3 text-[15px] font-serif text-[#1C1815] leading-relaxed">
                <p>
                  <strong className="text-[#9E1C20]">V/.</strong> El ángel del Señor anunció a María.
                  <br />
                  <strong className="text-[#9E1C20]">R/.</strong> Y concibió por obra del Espíritu Santo.
                </p>
                <p>
                  <strong className="text-[#9E1C20]">V/.</strong> He aquí la esclava del Señor.
                  <br />
                  <strong className="text-[#9E1C20]">R/.</strong> Hágase en mí según tu palabra.
                </p>
                <p>
                  <strong className="text-[#9E1C20]">V/.</strong> Y el Verbo se hizo carne.
                  <br />
                  <strong className="text-[#9E1C20]">R/.</strong> Y habitó entre nosotros.
                </p>
                <p className="pt-3 border-t border-[#DFD5C3] text-sm">
                  Derrama, Señor, tu gracia sobre nuestros corazones, para que cuantos hemos conocido por el anuncio del ángel la encarnación de tu Hijo Jesucristo, por su pasión y su cruz seamos llevados a la gloria de la resurrección. Amén.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3 text-[15px] font-serif text-[#1C1815] leading-relaxed">
                <p>
                  <strong className="text-[#9E1C20]">V/.</strong> Reina del cielo, alégrate, aleluya.
                  <br />
                  <strong className="text-[#9E1C20]">R/.</strong> Porque el Señor, a quien mereciste llevar, aleluya.
                </p>
                <p>
                  <strong className="text-[#9E1C20]">V/.</strong> Resucitó, según su palabra, aleluya.
                  <br />
                  <strong className="text-[#9E1C20]">R/.</strong> Ruega al Señor por nosotros, aleluya.
                </p>
                <p className="pt-3 border-t border-[#DFD5C3] text-sm">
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
