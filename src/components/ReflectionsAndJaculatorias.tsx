import React from 'react';
import { Check, Copy } from 'lucide-react';
import type {
  JaculatoriaOption,
  LiturgicalDayInfo,
  PatristicReflection,
} from '../types/liturgy';
import { SectionBackdrop } from './SectionBackdrop';
import cloisterBg from '../assets/images/bg_cloister_fresco_1798093270150.jpg';

interface ReflectionsAndJaculatoriasProps {
  day: LiturgicalDayInfo;
  readingCitations?: string;
  reflections: PatristicReflection[];
  jaculatorias: JaculatoriaOption[];
  selectedJaculatoriaId: string;
  onSelectJaculatoria: (id: string) => void;
  onCopyJaculatoriaText: (text: string, id: string) => void;
  copiedJacId: string | null;
}

export const ReflectionsAndJaculatorias: React.FC<ReflectionsAndJaculatoriasProps> = ({
  day,
  readingCitations,
  reflections,
  jaculatorias,
  selectedJaculatoriaId,
  onSelectJaculatoria,
  onCopyJaculatoriaText,
  copiedJacId,
}) => {
  return (
    <section
      id="reflexiones"
      className="relative isolate overflow-x-clip flex-1 w-full bg-[#EFE7D6]"
    >
      <SectionBackdrop
        imageSrc={cloisterBg}
        imageClassName="opacity-[0.58] saturate-[0.92]"
        veilClassName="bg-gradient-to-b from-[#FAF7F0]/48 via-[#F4EEE1]/60 to-[#EBE2CE]/78"
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
        <div className="px-4 py-3 bg-[#FCFBF7]/90 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm">
          <h1 className="font-serif text-3xl sm:text-[2.15rem] font-semibold text-[#1C1815] leading-tight">
            Reflexiones y Jaculatorias
          </h1>
          <p className="mt-0.5 text-xs text-[#5A5046]">
            {day.formattedDate}
            {readingCitations ? ` · ${readingCitations}` : ''}
          </p>
        </div>

        {/* Reflections Grid */}
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 items-stretch">
          {reflections.map((item) => {
            const paragraphs = item.reflection
              .split(/\n{2,}/)
              .map((p) => p.trim())
              .filter(Boolean);
            return (
              <article
                key={item.id}
                className="bg-[#FCFBF7]/95 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm p-4 sm:p-5 flex flex-col shadow-[0_1px_4px_rgba(28,24,21,0.06)]"
              >
                <p className="text-xs text-[#9E1C20] font-semibold">
                  {item.tradition} ·{' '}
                  <span className="text-[#5A5046] font-normal">{item.sourceWork}</span>
                </p>

                <h2 className="mt-1.5 font-serif text-xl font-semibold text-[#1C1815] leading-snug">
                  {item.title}
                </h2>
                <p className="mt-0.5 text-xs text-[#5A5046]">{item.author}</p>

                <blockquote className="mt-3 py-2 border-t border-b border-[#B88C32]/50 font-serif italic text-[15.5px] text-[#1C1815] leading-[1.32]">
                  {item.quote}
                </blockquote>

                <div className="mt-3 space-y-2.5 text-[14.5px] sm:text-[15px] text-[#1C1815] leading-[1.45]">
                  {paragraphs.map((para, pIdx) => (
                    <p key={pIdx}>{para}</p>
                  ))}
                </div>
              </article>
            );
          })}
        </div>

        {/* Jaculatorias */}
        <div className="mt-5 bg-[#FCFBF7]/95 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm p-4 sm:p-5 shadow-[0_1px_4px_rgba(28,24,21,0.06)]">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#DCD2BE]">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#1C1815]">
              Jaculatorias del día
            </h2>
            <span className="h-px flex-1 max-w-24 bg-[#B88C32]/70 hidden sm:block" aria-hidden="true" />
          </div>

          <div className="mt-1 divide-y divide-[#DFD5C3]">
            {jaculatorias.map((jac) => {
              const isSelected = jac.id === selectedJaculatoriaId;
              const isCopied = copiedJacId === jac.id;
              return (
                <div
                  key={jac.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-[#9E1C20]">{jac.moment}</span>
                    <p className="mt-0.5 font-serif italic text-lg text-[#1C1815] leading-[1.26]">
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
                          : 'bg-[#EFE9DC] text-[#1C1815] hover:bg-[#E5DCC9] border border-[#D4C7B2]'
                      }`}
                    >
                      {isSelected ? 'Elegida' : 'Elegir'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onCopyJaculatoriaText(jac.text, jac.id)}
                      aria-label={`Copiar jaculatoria de ${jac.moment}`}
                      className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] hover:bg-[#EFE9DC] border border-[#D4C7B2] rounded-sm cursor-pointer whitespace-nowrap"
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
