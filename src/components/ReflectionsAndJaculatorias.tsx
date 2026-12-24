import React from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import type {
  JaculatoriaOption,
  LiturgicalDayInfo,
  PatristicReflection,
  TraditionFilter,
} from '../types/liturgy';

interface ReflectionsAndJaculatoriasProps {
  day: LiturgicalDayInfo;
  readingCitations?: string;
  reflections: PatristicReflection[];
  traditionFilter: TraditionFilter;
  onTraditionChange: (filter: TraditionFilter) => void;
  onGenerateAiReflections: () => void;
  reflectionsLoading: boolean;
  reflectionsError: string | null;
  jaculatorias: JaculatoriaOption[];
  selectedJaculatoriaId: string;
  onSelectJaculatoria: (id: string) => void;
  onCopyJaculatoriaText: (text: string, id: string) => void;
  copiedJacId: string | null;
  onBackHome: () => void;
}

export const ReflectionsAndJaculatorias: React.FC<ReflectionsAndJaculatoriasProps> = ({
  day,
  readingCitations,
  reflections,
  onGenerateAiReflections,
  reflectionsLoading,
  reflectionsError,
  jaculatorias,
  selectedJaculatoriaId,
  onSelectJaculatoria,
  onCopyJaculatoriaText,
  copiedJacId,
}) => {
  return (
    <section id="reflexiones" className="py-6 sm:py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#DFD5C3]">
          <div>
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1C1815] leading-tight">
              Reflexiones y Jaculatorias
            </h1>
            <p className="mt-1 text-xs text-[#5A5046]">
              {day.formattedDate}
              {readingCitations ? ` · ${readingCitations}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={onGenerateAiReflections}
            disabled={reflectionsLoading}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-[#FCFBF7] bg-[#9E1C20] hover:bg-[#7D1418] rounded-sm transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap self-start md:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${reflectionsLoading ? 'animate-spin' : ''}`} />
            <span>{reflectionsLoading ? 'Elaborando…' : 'Ampliar'}</span>
          </button>
        </div>

        {reflectionsError && (
          <p role="alert" className="mt-4 text-xs text-[#9E1C20]">
            {reflectionsError}
          </p>
        )}

        {/* Reflections Grid (all traditions shown together, subtitles preserved) */}
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
          {reflections.map((item) => (
            <article
              key={item.id}
              className="bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-5 sm:p-6 flex flex-col"
            >
              <p className="text-xs text-[#9E1C20] font-medium">
                {item.tradition} · <span className="text-[#5A5046] font-normal">{item.sourceWork}</span>
              </p>

              <h2 className="mt-2 font-serif text-xl sm:text-2xl font-semibold text-[#1C1815] leading-snug">
                {item.title}
              </h2>
              <p className="mt-1 text-xs text-[#5A5046]">{item.author}</p>

              <blockquote className="mt-4 py-3 border-t border-b border-[#DFD5C3] font-serif italic text-base text-[#1C1815] leading-relaxed">
                {item.quote}
              </blockquote>

              <p className="mt-4 text-sm text-[#1C1815] leading-relaxed">
                {item.reflection}
              </p>
            </article>
          ))}
        </div>

        {/* Jaculatorias */}
        <div className="mt-10 bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-5 sm:p-7">
          <h2 className="font-serif text-2xl font-semibold text-[#1C1815] pb-4 border-b border-[#DFD5C3]">
            Jaculatorias del día
          </h2>

          <div className="mt-4 divide-y divide-[#DFD5C3]/70">
            {jaculatorias.map((jac) => {
              const isSelected = jac.id === selectedJaculatoriaId;
              const isCopied = copiedJacId === jac.id;
              return (
                <div
                  key={jac.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className="text-xs font-medium text-[#9E1C20]">{jac.moment}</span>
                    <p className="mt-0.5 font-serif italic text-lg sm:text-xl text-[#1C1815] leading-snug">
                      «{jac.text}»
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectJaculatoria(jac.id)}
                      className={`h-8 px-3 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                        isSelected
                          ? 'bg-[#9E1C20] text-[#FCFBF7]'
                          : 'bg-[#F3EEE3] text-[#1C1815] hover:bg-[#EAE1D0] border border-[#D4C7B2]'
                      }`}
                    >
                      {isSelected ? 'Elegida' : 'Elegir'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onCopyJaculatoriaText(jac.text, jac.id)}
                      aria-label={`Copiar jaculatoria de ${jac.moment}`}
                      className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] hover:bg-[#F3EEE3] border border-[#D4C7B2] rounded-sm cursor-pointer whitespace-nowrap"
                    >
                      {isCopied ? (
                        <Check className="w-3.5 h-3.5 text-[#2D5A36]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#9E1C20]" />
                      )}
                      <span>{isCopied ? 'Copiada' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
