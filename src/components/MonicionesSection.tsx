import React, { useState } from 'react';
import { Check, Copy, Download, Sparkles } from 'lucide-react';
import type { LiturgicalDayInfo, MonicionesSet } from '../types/liturgy';
import {
  buildMonicionesPdfBlob,
  sanitizeFilenameSlug,
  triggerBlobDownload,
} from '../lib/downloadHelper';

interface MonicionesSectionProps {
  day: LiturgicalDayInfo;
  occasion: string;
  customContext: string;
  onOccasionChange: (occasion: string) => void;
  onCustomContextChange: (ctx: string) => void;
  onAdaptLocal: () => void;
  onAdaptWithAi: () => void;
  moniciones: MonicionesSet;
  aiLoading: boolean;
  aiError: string | null;
  monicionesCopied: boolean;
  onCopyMoniciones: () => void;
  onBackHome: () => void;
}

const OCCASION_PRESETS = [
  'Celebración ferial ordinaria',
  'Aniversario sacerdotal',
  'Solemnidad',
  'Fiesta importante',
  'Misa por las vocaciones',
  'Aniversario luctuoso / Difuntos',
];

export const MonicionesSection: React.FC<MonicionesSectionProps> = ({
  day,
  occasion,
  customContext,
  onOccasionChange,
  onCustomContextChange,
  onAdaptLocal,
  onAdaptWithAi,
  moniciones,
  aiLoading,
  aiError,
  monicionesCopied,
  onCopyMoniciones,
}) => {
  const [pdfDownloaded, setPdfDownloaded] = useState(false);

  const handleDownloadPdf = () => {
    const blob = buildMonicionesPdfBlob(day, moniciones);
    const filename = `${sanitizeFilenameSlug(`moniciones-${moniciones.occasion}-${day.date}`)}.pdf`;
    if (triggerBlobDownload(filename, blob)) {
      setPdfDownloaded(true);
      setTimeout(() => setPdfDownloaded(false), 1800);
    }
  };

  return (
    <section id="moniciones" className="py-6 sm:py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="pb-5 border-b border-[#DFD5C3]">
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1C1815] leading-tight">
            Moniciones
          </h1>
          <p className="mt-1 text-xs text-[#5A5046]">{day.formattedDate}</p>
        </div>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Controls */}
          <div className="lg:col-span-5 space-y-4 bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-5">
            <div>
              <label
                htmlFor="monicion-occasion-select"
                className="block text-xs font-medium text-[#9E1C20] mb-1.5"
              >
                Motivo
              </label>
              <select
                id="monicion-occasion-select"
                value={occasion}
                onChange={(e) => onOccasionChange(e.target.value)}
                className="w-full h-10 px-3 text-sm text-[#1C1815] bg-[#F8F5EE] border border-[#D4C7B2] rounded-sm focus:outline-none focus:border-[#9E1C20]"
              >
                {OCCASION_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="monicion-custom-context"
                className="block text-xs font-medium text-[#9E1C20] mb-1.5"
              >
                Detalle (opcional)
              </label>
              <input
                id="monicion-custom-context"
                type="text"
                value={customContext}
                onChange={(e) => onCustomContextChange(e.target.value)}
                placeholder="Ej. Fiesta patronal o aniversario"
                className="w-full h-10 px-3 text-sm text-[#1C1815] bg-[#F8F5EE] border border-[#D4C7B2] rounded-sm focus:outline-none focus:border-[#9E1C20]"
              />
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={onAdaptLocal}
                className="h-10 px-4 text-xs font-semibold text-[#FCFBF7] bg-[#9E1C20] hover:bg-[#7D1418] rounded-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Adaptar
              </button>

              <button
                type="button"
                onClick={onAdaptWithAi}
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-medium text-[#1C1815] bg-[#F3EEE3] hover:bg-[#EAE1D0] border border-[#D4C7B2] rounded-sm transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#9E1C20]" />
                <span>{aiLoading ? 'Redactando…' : 'Redactar'}</span>
              </button>
            </div>

            {aiError && (
              <p role="alert" className="text-xs text-[#9E1C20]">
                {aiError}
              </p>
            )}

            {moniciones.rubricTip && (
              <p className="pt-3 border-t border-[#DFD5C3] text-xs text-[#5A5046] leading-relaxed">
                {moniciones.rubricTip}
              </p>
            )}
          </div>

          {/* Output */}
          <div className="lg:col-span-7 bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm p-5 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#DFD5C3]">
              <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#1C1815]">
                {moniciones.occasion}
              </h2>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCopyMoniciones}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-[#1C1815] bg-[#F3EEE3] border border-[#D4C7B2] hover:bg-[#EAE1D0] rounded-sm cursor-pointer whitespace-nowrap"
                >
                  {monicionesCopied ? (
                    <Check className="w-3.5 h-3.5 text-[#2D5A36]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#9E1C20]" />
                  )}
                  <span>{monicionesCopied ? 'Copiado' : 'Copiar'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-[#FCFBF7] bg-[#9E1C20] hover:bg-[#7D1418] rounded-sm cursor-pointer whitespace-nowrap"
                >
                  {pdfDownloaded ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>{pdfDownloaded ? 'Listo' : 'PDF'}</span>
                </button>
              </div>
            </div>

            <div className="mt-5 space-y-6 divide-y divide-[#DFD5C3]/70">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                  Entrada
                </h3>
                <p className="mt-2 font-serif text-lg sm:text-xl text-[#1C1815] leading-relaxed">
                  {moniciones.entrada}
                </p>
              </div>

              <div className="pt-5">
                <h3 className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                  Lecturas
                </h3>
                <p className="mt-2 font-serif text-lg sm:text-xl text-[#1C1815] leading-relaxed">
                  {moniciones.lecturas}
                </p>
              </div>

              <div className="pt-5">
                <h3 className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
                  Evangelio
                </h3>
                <p className="mt-2 font-serif text-lg sm:text-xl text-[#1C1815] leading-relaxed">
                  {moniciones.evangelio}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
