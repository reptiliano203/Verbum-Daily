import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  RefreshCw,
  Search,
} from 'lucide-react';
import type {
  RitualCategory,
  RitualDetail,
  RitualPdfAttachment,
  RitualSummary,
} from '../types/liturgy';
import {
  buildRitualOriginalPdfProxyUrl,
  downloadMergedRitualPdfBundle,
  downloadOriginalRitualPdf,
  sanitizeFilenameSlug,
} from '../lib/downloadHelper';
import { PdfOriginalViewer } from './PdfOriginalViewer';
import { SectionBackdrop } from './SectionBackdrop';
import damaskBg from '../assets/images/bg_rituales_damask_1798093271408.jpg';

interface RitualesSectionProps {
  rituals: RitualSummary[];
  catalogLoading: boolean;
  catalogError: string | null;
  selectedRitualUrl: string;
  activeDetail: RitualDetail | null;
  detailLoading: boolean;
  detailError: string | null;
  onSelectRitual: (ritual: RitualSummary) => void;
  onRefreshCatalog: () => void;
  onBackHome: () => void;
}

const RITUAL_TABS: RitualCategory[] = [
  'Todos',
  'Sacramentos',
  'Libros y Rituales',
  'Sacramentales',
  'Liturgia Episcopal',
  'Ritos del Año',
];

export const RitualesSection: React.FC<RitualesSectionProps> = ({
  rituals,
  catalogLoading,
  catalogError,
  selectedRitualUrl,
  activeDetail,
  onSelectRitual,
  onRefreshCatalog,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<RitualCategory>('Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewOpen, setPreviewOpen] = useState(true);
  const [mobileListOpen, setMobileListOpen] = useState(false);
  const [activeAttachment, setActiveAttachment] = useState<RitualPdfAttachment | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [bundleProgress, setBundleProgress] = useState<{ done: number; total: number } | null>(null);
  const [downloadError, setDownloadError] = useState<{ message: string; fallbackUrl: string } | null>(null);

  const selectedSummary = useMemo(
    () => rituals.find((r) => r.url === selectedRitualUrl) ?? null,
    [rituals, selectedRitualUrl]
  );

  const attachments: RitualPdfAttachment[] = useMemo(() => {
    if (selectedSummary?.pdfAttachments?.length) return selectedSummary.pdfAttachments;
    if (activeDetail?.pdfAttachments?.length) return activeDetail.pdfAttachments;
    return [];
  }, [selectedSummary, activeDetail]);

  const currentTitle = selectedSummary?.title || activeDetail?.title || 'Ritual';
  const currentCategory = selectedSummary?.category || activeDetail?.category || 'Sacramentos';
  const currentSourceUrl = selectedSummary?.url || activeDetail?.url || 'https://liturgiapapal.org/';

  useEffect(() => {
    setActiveAttachment(attachments[0] ?? null);
    setPreviewOpen(true);
    setDownloadError(null);
  }, [selectedRitualUrl, attachments]);

  const visibleList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rituals.filter((r) => {
      if (categoryFilter !== 'Todos' && r.category !== categoryFilter) return false;
      if (q && !r.title.toLowerCase().includes(q) && !r.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [rituals, categoryFilter, searchQuery]);

  const primaryAtt = activeAttachment || attachments[0] || null;
  const primaryFilenameBase =
    attachments.length === 1
      ? currentTitle
      : primaryAtt
        ? `${currentTitle}-${primaryAtt.title}`
        : currentTitle;
  const primarySlug = sanitizeFilenameSlug(primaryFilenameBase);
  const primaryDownloadUrl = primaryAtt
    ? buildRitualOriginalPdfProxyUrl(primaryAtt.url, primarySlug)
    : '#';

  const canMergeBundle = attachments.length > 1 && attachments.length <= 10;

  const handleDownloadSingle = async (
    att: RitualPdfAttachment,
    filenameBase: string,
    key: string
  ) => {
    setDownloadingKey(key);
    setDownloadError(null);
    const result = await downloadOriginalRitualPdf(att.url, filenameBase);
    setDownloadingKey(null);
    if (!result.ok) {
      setDownloadError({ message: result.error, fallbackUrl: att.url });
    }
  };

  const handleDownloadBundle = async () => {
    if (!canMergeBundle) return;
    setDownloadingKey('bundle');
    setBundleProgress({ done: 0, total: attachments.length });
    setDownloadError(null);
    const result = await downloadMergedRitualPdfBundle(
      attachments,
      currentTitle,
      (done, total) => setBundleProgress({ done, total })
    );
    setDownloadingKey(null);
    setBundleProgress(null);
    if (!result.ok) {
      setDownloadError({
        message: result.error,
        fallbackUrl: primaryAtt?.url || currentSourceUrl,
      });
    }
  };

  return (
    <section
      id="rituales"
      className="relative isolate overflow-x-clip flex-1 w-full bg-[#EFE7D6]"
    >
      <SectionBackdrop
        imageSrc={damaskBg}
        imageClassName="opacity-[0.58] saturate-[0.95]"
        veilClassName="bg-gradient-to-b from-[#FAF7F0]/48 via-[#F4EEE1]/60 to-[#EBE2CE]/78"
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
        {/* Clean Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 px-4 py-3 bg-[#FCFBF7]/90 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm">
          <div>
            <h1 className="font-serif text-3xl sm:text-[2.15rem] font-semibold text-[#1C1815] leading-tight">
              Rituales
            </h1>
            <p className="mt-0.5 text-xs text-[#5A5046]">
              PDFs originales de{' '}
              <a
                href="https://liturgiapapal.org/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#9E1C20] underline underline-offset-4"
              >
                liturgiapapal.org
              </a>
            </p>
          </div>

          <button
            type="button"
            onClick={onRefreshCatalog}
            disabled={catalogLoading}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] hover:bg-[#EFE9DC] border border-[#D4C7B2] rounded-sm transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 self-start sm:self-auto no-print"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#9E1C20] ${catalogLoading ? 'animate-spin' : ''}`}
            />
            <span>{catalogLoading ? 'Actualizando…' : 'Actualizar índice'}</span>
          </button>
        </div>

        {/* Single-line Horizontal Category Tabs */}
        <div
          role="tablist"
          aria-label="Categorías de rituales"
          className="mt-2.5 flex flex-nowrap overflow-x-auto items-center gap-1 px-2.5 py-0.5 bg-[#FCFBF7]/86 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm no-print"
        >
          {RITUAL_TABS.map((tab) => {
            const isActive = categoryFilter === tab;
            const count =
              tab === 'Todos'
                ? rituals.length
                : rituals.filter((r) => r.category === tab).length;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setCategoryFilter(tab)}
                className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'border-[#9E1C20] text-[#9E1C20] font-semibold'
                    : 'border-transparent text-[#5A5046] hover:text-[#1C1815]'
                }`}
              >
                {tab} <span className="font-mono text-[11px] opacity-75">({count})</span>
              </button>
            );
          })}
        </div>

        {catalogError && (
          <p role="status" className="mt-3 text-xs text-[#9E1C20]">
            {catalogError}
          </p>
        )}

        {/* Mobile Document Switcher */}
        <div className="mt-4 lg:hidden no-print">
          <button
            type="button"
            onClick={() => setMobileListOpen((o) => !o)}
            className="w-full flex items-center justify-between gap-3 px-4 py-3 bg-[#FCFBF7] border border-[#D4C7B2] rounded-sm text-left cursor-pointer"
          >
            <span className="min-w-0 truncate font-serif text-base font-semibold text-[#1C1815]">
              {currentTitle}
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-[#9E1C20] shrink-0">
              <span>Cambiar</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${mobileListOpen ? 'rotate-180' : ''}`}
              />
            </span>
          </button>
        </div>

        {/* Two-column Workspace */}
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Index Column */}
          <aside
            className={`${
              mobileListOpen ? 'block' : 'hidden'
            } lg:block lg:col-span-4 bg-[#FCFBF7]/95 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm overflow-hidden no-print shadow-[0_1px_4px_rgba(28,24,21,0.06)]`}
          >
            <div className="p-2 border-b border-[#DFD5C3] bg-[#EFE9DC]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#5A5046] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar ritual o libro…"
                  aria-label="Buscar ritual o libro litúrgico"
                  className="w-full h-8 pl-8 pr-3 text-xs bg-[#FCFBF7] border border-[#D4C7B2] rounded-sm text-[#1C1815] placeholder:text-[#8A7B68] focus:outline-none focus:border-[#9E1C20]"
                />
              </div>
            </div>

            <ul className="divide-y divide-[#DFD5C3]/80 max-h-[340px] lg:max-h-[680px] overflow-y-auto">
              {visibleList.length === 0 ? (
                <li className="px-4 py-6 text-center text-xs text-[#5A5046]">
                  Sin resultados.
                </li>
              ) : (
                visibleList.map((item, idx) => {
                  const isSelected = item.url === selectedRitualUrl;
                  const partCount = item.pdfAttachments?.length ?? 1;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectRitual(item);
                          setMobileListOpen(false);
                        }}
                        className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                          isSelected ? 'bg-[#EFE9DC]' : 'hover:bg-[#F5EFE5]'
                        }`}
                      >
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono text-[11px] text-[#9E1C20] tabular-nums shrink-0">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`font-serif text-[15px] leading-snug ${
                                isSelected
                                  ? 'font-semibold text-[#9E1C20]'
                                  : 'font-medium text-[#1C1815]'
                              }`}
                            >
                              {item.title}
                            </p>
                            <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-[#5A5046]">
                              <span>{item.category}</span>
                              {partCount > 1 && (
                                <span className="inline-flex items-center gap-1 font-mono text-[#9E1C20] shrink-0">
                                  <FileText className="w-3 h-3" />
                                  {partCount} PDF
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </aside>

          {/* Right PDF Preview & Direct Original Download */}
          <div className="lg:col-span-8 bg-[#FCFBF7]/95 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm p-4 sm:p-5 shadow-[0_1px_4px_rgba(28,24,21,0.06)]">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#DCD2BE]">
              <span className="text-xs font-semibold text-[#9E1C20]">{currentCategory}</span>
              <a
                href={primaryAtt?.url || currentSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-[#5A5046] hover:text-[#9E1C20] underline underline-offset-4 whitespace-nowrap"
              >
                <span>Original en fuente</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <h2 className="mt-2.5 font-serif text-2xl sm:text-[1.75rem] font-semibold text-[#1C1815] leading-tight">
              {currentTitle}
            </h2>

            {/* Primary Actions: Preview + Direct Original PDF Download */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5 no-print">
              <button
                type="button"
                onClick={() => setPreviewOpen((prev) => !prev)}
                disabled={!primaryAtt}
                className="inline-flex items-center gap-2 h-10 px-4 text-xs font-medium text-[#1C1815] bg-[#F3EEE3] hover:bg-[#EAE1D0] border border-[#D4C7B2] rounded-sm cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {previewOpen ? (
                  <>
                    <EyeOff className="w-4 h-4 text-[#9E1C20]" />
                    <span>Ocultar vista previa</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-4 h-4 text-[#9E1C20]" />
                    <span>Previsualizar PDF</span>
                  </>
                )}
              </button>

              {primaryAtt && (
                <a
                  href={primaryDownloadUrl}
                  download={`${primarySlug}.pdf`}
                  onClick={(e) => {
                    e.preventDefault();
                    void handleDownloadSingle(primaryAtt, primaryFilenameBase, 'primary');
                  }}
                  aria-disabled={downloadingKey === 'primary'}
                  className="inline-flex items-center gap-2 h-10 px-4 text-xs font-semibold text-[#FCFBF7] bg-[#9E1C20] hover:bg-[#7D1418] rounded-sm whitespace-nowrap"
                >
                  {downloadingKey === 'primary' ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {downloadingKey === 'primary'
                      ? 'Descargando…'
                      : attachments.length === 1
                        ? 'Descargar PDF original'
                        : 'Descargar parte actual (original)'}
                  </span>
                </a>
              )}

              {canMergeBundle && (
                <button
                  type="button"
                  onClick={() => void handleDownloadBundle()}
                  disabled={downloadingKey === 'bundle'}
                  className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium text-[#9E1C20] hover:bg-[#F3EEE3] border border-[#D4C7B2] rounded-sm whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {downloadingKey === 'bundle' ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {downloadingKey === 'bundle' && bundleProgress
                      ? `Uniendo ${bundleProgress.done}/${bundleProgress.total}…`
                      : `Todo unido (${attachments.length})`}
                  </span>
                </button>
              )}
            </div>

            {downloadError && (
              <div
                role="alert"
                className="mt-3 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#FBF2F1] border border-[#E5C6C3] rounded-sm text-xs text-[#7D1418]"
              >
                <span>{downloadError.message}</span>
                <a
                  href={downloadError.fallbackUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline underline-offset-4 whitespace-nowrap"
                >
                  <span>Abrir PDF en fuente</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}

            {/* Multi-part Original Files List */}
            {attachments.length > 1 && (
              <div className="mt-5 border-t border-b border-[#DFD5C3] py-4 no-print">
                <p className="text-xs font-semibold text-[#1C1815] mb-2.5">
                  Archivos originales ({attachments.length})
                </p>
                <ul className="divide-y divide-[#DFD5C3]/60 max-h-56 overflow-y-auto pr-1">
                  {attachments.map((att, idx) => {
                    const isActive = primaryAtt?.url === att.url;
                    const partBase = `${currentTitle}-${att.title}`;
                    const partSlug = sanitizeFilenameSlug(partBase);
                    const partHref = buildRitualOriginalPdfProxyUrl(att.url, partSlug);
                    const partKey = `part-${idx}`;
                    const isPartLoading = downloadingKey === partKey;
                    return (
                      <li
                        key={att.url}
                        className={`flex items-center justify-between gap-2 py-2 px-2 ${
                          isActive ? 'bg-[#F3EEE3]/80' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveAttachment(att);
                            setPreviewOpen(true);
                          }}
                          className="text-left min-w-0 flex-1 cursor-pointer flex items-baseline gap-2"
                        >
                          <span className="text-[11px] font-mono text-[#9E1C20] tabular-nums shrink-0">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span
                            className={`text-xs leading-snug ${
                              isActive ? 'font-semibold text-[#9E1C20]' : 'text-[#1C1815]'
                            }`}
                          >
                            {att.title}
                          </span>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <a
                            href={att.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Abrir ${att.title} en fuente`}
                            title="Abrir original en liturgiapapal.org"
                            className="inline-flex items-center justify-center w-8 h-8 text-[#5A5046] hover:text-[#9E1C20]"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <a
                            href={partHref}
                            download={`${partSlug}.pdf`}
                            onClick={(e) => {
                              e.preventDefault();
                              void handleDownloadSingle(att, partBase, partKey);
                            }}
                            aria-label={`Descargar ${att.title}`}
                            title="Descargar PDF original"
                            className="inline-flex items-center justify-center w-8 h-8 text-[#9E1C20] hover:bg-[#EFE9DC] rounded-sm"
                          >
                            {isPartLoading ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                          </a>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* Canvas Preview */}
            {previewOpen && primaryAtt && (
              <div className="mt-5">
                <PdfOriginalViewer
                  title={primaryAtt.title}
                  pdfUrl={primaryAtt.url}
                  filenameBase={primaryFilenameBase}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
