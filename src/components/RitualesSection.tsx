import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  RefreshCw,
  Search,
  X,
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
import { filterAndGroupRituals } from '../lib/ritualesParser';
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

  const { flat: visibleList, groups: groupedCatalog } = useMemo(
    () => filterAndGroupRituals(rituals, categoryFilter, searchQuery),
    [rituals, categoryFilter, searchQuery]
  );

  // Build stable sequential index map so numbered rows stay crisp across grouped headings
  const sequentialIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    visibleList.forEach((item, idx) => {
      map.set(item.url, idx + 1);
    });
    return map;
  }, [visibleList]);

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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
        {/* Unified Archival Command Header (title + category tabs in one cohesive bar) */}
        <div className="bg-[#FCFBF7]/94 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm overflow-hidden shadow-[0_1px_4px_rgba(28,24,21,0.05)]">
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 sm:px-5 sm:py-3">
            <div className="min-w-0 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h1 className="font-serif text-xl sm:text-[1.95rem] font-semibold text-[#1C1815] leading-tight">
                Rituales
              </h1>
              <span className="text-[11px] sm:text-xs text-[#6B6054] truncate">
                PDF ·{' '}
                <a
                  href="https://liturgiapapal.org/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#9E1C20] underline underline-offset-4 hover:text-[#7D1418]"
                >
                  liturgiapapal.org
                </a>
              </span>
            </div>

            <button
              type="button"
              onClick={onRefreshCatalog}
              disabled={catalogLoading}
              aria-label={catalogLoading ? 'Actualizando índice' : 'Actualizar índice'}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 text-xs font-medium text-[#1C1815] bg-[#F7F2E7] hover:bg-[#EFE8D8] border border-[#D4C7B2] rounded-sm transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 no-print"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#9E1C20] ${catalogLoading ? 'animate-spin' : ''}`}
              />
              <span className="sm:hidden">{catalogLoading ? '…' : 'Actualizar'}</span>
              <span className="hidden sm:inline">
                {catalogLoading ? 'Actualizando…' : 'Actualizar índice'}
              </span>
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Categorías de rituales"
            className="flex flex-nowrap overflow-x-auto no-scrollbar items-center gap-1 px-3 sm:px-5 border-t border-[#E4DAC7] bg-[#F7F2E8]/80 no-print"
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
                  {tab}{' '}
                  <span className="font-mono text-[11px] tabular-nums opacity-70">
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {catalogError && (
          <p role="status" className="mt-2.5 text-xs text-[#9E1C20]">
            {catalogError}
          </p>
        )}

        {/* Mobile Compact Ritual Drawer Trigger */}
        <div className="mt-3 lg:hidden no-print">
          <button
            type="button"
            onClick={() => setMobileListOpen((o) => !o)}
            aria-expanded={mobileListOpen}
            className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#FCFBF7]/95 border border-[#D4C7B2] rounded-sm text-left cursor-pointer"
          >
            <div className="min-w-0 flex-1">
              <p className="text-[11px] text-[#8C6D46] truncate">
                {currentCategory} · {visibleList.length} disponibles
              </p>
              <p className="truncate font-serif text-base font-semibold text-[#1C1815]">
                {currentTitle}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#9E1C20] bg-[#F5EFE3] border border-[#E0D4BE] rounded-sm shrink-0">
              <span>{mobileListOpen ? 'Cerrar' : 'Catálogo'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${mobileListOpen ? 'rotate-180' : ''}`}
              />
            </span>
          </button>
        </div>

        {/* Organized Two-Column Workspace */}
        <div className="mt-3 sm:mt-4 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
          {/* Left Column: Structured & Grouped Catalog Index */}
          <aside
            className={`${
              mobileListOpen ? 'flex' : 'hidden'
            } lg:flex lg:col-span-4 flex-col bg-[#FCFBF7]/96 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm overflow-hidden no-print shadow-[0_1px_4px_rgba(28,24,21,0.06)] lg:max-h-[790px]`}
          >
            {/* Search & Count Header */}
            <div className="p-2.5 border-b border-[#DFD5C3] bg-[#F4EEE2] shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#756756] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar ritual o libro…"
                  aria-label="Buscar ritual o libro litúrgico"
                  className="w-full h-8 pl-8 pr-8 text-xs bg-[#FCFBF7] border border-[#D4C7B2] rounded-sm text-[#1C1815] placeholder:text-[#8A7B68] focus:outline-none focus:border-[#9E1C20]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 inline-flex items-center justify-center text-[#756756] hover:text-[#1C1815] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="mt-1.5 px-0.5 flex items-center justify-between text-[11px] text-[#6E6050] tabular-nums">
                <span>
                  {categoryFilter === 'Todos' ? 'Todas las categorías' : categoryFilter}
                </span>
                <span>{visibleList.length} títulos</span>
              </div>
            </div>

            {/* Grouped Scrollable Directory */}
            <div className="overflow-y-auto max-h-[340px] lg:max-h-none flex-1 divide-y divide-[#E4DAC8]">
              {groupedCatalog.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <p className="text-xs text-[#5A5046]">
                    No se encontraron rituales con “{searchQuery}”.
                  </p>
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="mt-2 text-xs font-medium text-[#9E1C20] underline underline-offset-4 cursor-pointer"
                    >
                      Mostrar todos
                    </button>
                  )}
                </div>
              ) : (
                groupedCatalog.map((group) => (
                  <div key={group.category}>
                    {categoryFilter === 'Todos' && (
                      <div className="sticky top-0 z-10 flex items-center justify-between px-3.5 py-1.5 bg-[#EFE8D9]/95 backdrop-blur-xs border-b border-[#DFD5C3] text-xs font-semibold text-[#6E5438]">
                        <span>{group.category}</span>
                        <span className="font-mono text-[11px] tabular-nums text-[#8A765F]">
                          {group.items.length}
                        </span>
                      </div>
                    )}
                    <ul className="divide-y divide-[#EAE1D2]/80">
                      {group.items.map((item) => {
                        const isSelected = item.url === selectedRitualUrl;
                        const rowIndex = sequentialIndexMap.get(item.url) ?? 1;
                        const partCount = item.pdfAttachments?.length ?? 1;
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectRitual(item);
                                setMobileListOpen(false);
                              }}
                              className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer flex items-baseline justify-between gap-2.5 ${
                                isSelected
                                  ? 'bg-[#EFE6D5] text-[#9E1C20]'
                                  : 'hover:bg-[#F7F1E7] text-[#1C1815]'
                              }`}
                            >
                              <div className="flex items-baseline gap-2.5 min-w-0 flex-1">
                                <span
                                  className={`font-mono text-[11px] tabular-nums shrink-0 ${
                                    isSelected ? 'text-[#9E1C20] font-semibold' : 'text-[#8C6D46]'
                                  }`}
                                >
                                  {String(rowIndex).padStart(2, '0')}
                                </span>
                                <span
                                  className={`font-serif text-[14.5px] leading-snug ${
                                    isSelected ? 'font-semibold text-[#9E1C20]' : 'font-medium text-[#1C1815]'
                                  }`}
                                >
                                  {item.title}
                                </span>
                              </div>
                              {partCount > 1 && (
                                <span className="font-mono text-[11px] tabular-nums text-[#7C5F42] shrink-0">
                                  {partCount} PDF
                                </span>
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
              )}
            </div>
          </aside>

          {/* Right Column: Clean Document Header + Compact Chapter Grid + Immediate PDF Reader */}
          <div className="lg:col-span-8 bg-[#FCFBF7]/96 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm p-4 sm:p-5 shadow-[0_1px_4px_rgba(28,24,21,0.06)]">
            {/* Metadata & Source Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B6054]">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[#9E1C20]">{currentCategory}</span>
                {attachments.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {attachments.length === 1
                        ? 'Documento único en PDF'
                        : `${attachments.length} capítulos en PDF`}
                    </span>
                  </>
                )}
              </div>

              <a
                href={primaryAtt?.url || currentSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-[#5A5046] hover:text-[#9E1C20] underline underline-offset-4 whitespace-nowrap"
              >
                <span>Ver en fuente</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {/* Title & Primary Actions on One Balanced Band */}
            <div className="mt-2 pb-3.5 border-b border-[#E2D8C6] flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-serif text-xl sm:text-[1.65rem] font-semibold text-[#1C1815] leading-snug text-balance">
                  {currentTitle}
                </h2>
                {attachments.length > 1 && primaryAtt && (
                  <p className="mt-0.5 text-xs text-[#6B6054] truncate">
                    Viendo: <span className="font-medium text-[#1C1815]">{primaryAtt.title}</span>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 no-print">
                {primaryAtt && (
                  <a
                    href={primaryDownloadUrl}
                    download={`${primarySlug}.pdf`}
                    onClick={(e) => {
                      e.preventDefault();
                      void handleDownloadSingle(primaryAtt, primaryFilenameBase, 'primary');
                    }}
                    aria-disabled={downloadingKey === 'primary'}
                    className="inline-flex items-center gap-1.5 h-8 sm:h-9 px-3 sm:px-3.5 text-xs font-semibold text-[#FCFBF7] bg-[#9E1C20] hover:bg-[#7D1418] rounded-sm whitespace-nowrap transition-colors"
                  >
                    {downloadingKey === 'primary' ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {downloadingKey === 'primary'
                        ? 'Descargando…'
                        : attachments.length > 1
                          ? 'Descargar parte'
                          : 'Descargar PDF'}
                    </span>
                  </a>
                )}

                {canMergeBundle && (
                  <button
                    type="button"
                    onClick={() => void handleDownloadBundle()}
                    disabled={downloadingKey === 'bundle'}
                    className="inline-flex items-center gap-1.5 h-8 sm:h-9 px-2.5 sm:px-3 text-xs font-medium text-[#9E1C20] bg-[#FAF6EE] hover:bg-[#F1E9DA] border border-[#D4C7B2] rounded-sm whitespace-nowrap cursor-pointer disabled:opacity-60 transition-colors"
                  >
                    {downloadingKey === 'bundle' ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {downloadingKey === 'bundle' && bundleProgress
                        ? `Uniendo ${bundleProgress.done}/${bundleProgress.total}…`
                        : `Unir todos (${attachments.length})`}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setPreviewOpen((prev) => !prev)}
                  disabled={!primaryAtt}
                  className="inline-flex items-center gap-1.5 h-8 sm:h-9 px-2.5 sm:px-3 text-xs font-medium text-[#1C1815] bg-[#F3EEE3] hover:bg-[#EAE1D0] border border-[#D4C7B2] rounded-sm cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors"
                >
                  {previewOpen ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5 text-[#9E1C20]" />
                      <span>Ocultar vista</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5 text-[#9E1C20]" />
                      <span>Ver documento</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {downloadError && (
              <div
                role="alert"
                className="mt-3 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-[#FBF2F1] border border-[#E5C6C3] rounded-sm text-xs text-[#7D1418]"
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

            {/* Compact Two-Column Chapter Index (saves vertical space so PDF appears immediately) */}
            {attachments.length > 1 && (
              <div className="mt-3.5 no-print">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-[#5A4B38]">
                    Capítulos y fascículos ({attachments.length})
                  </p>
                  <span className="text-[11px] text-[#7D7060] hidden sm:inline">
                    Selecciona un capítulo para previsualizar
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 max-h-[205px] sm:max-h-[156px] overflow-y-auto pr-1">
                  {attachments.map((att, idx) => {
                    const isActive = primaryAtt?.url === att.url;
                    const partBase = `${currentTitle}-${att.title}`;
                    const partSlug = sanitizeFilenameSlug(partBase);
                    const partHref = buildRitualOriginalPdfProxyUrl(att.url, partSlug);
                    const partKey = `part-${idx}`;
                    const isPartLoading = downloadingKey === partKey;
                    return (
                      <div
                        key={att.url}
                        className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-sm border-b transition-colors ${
                          isActive
                            ? 'bg-[#EFE7D8] border-[#9E1C20]/45'
                            : 'border-[#EAE1D0] hover:bg-[#F5EFE3]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveAttachment(att);
                            setPreviewOpen(true);
                          }}
                          className="text-left min-w-0 flex-1 cursor-pointer flex items-baseline gap-2 py-0.5"
                        >
                          <span
                            className={`text-[11px] font-mono tabular-nums shrink-0 ${
                              isActive ? 'text-[#9E1C20] font-semibold' : 'text-[#8C6D46]'
                            }`}
                          >
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span
                            className={`text-xs leading-snug truncate ${
                              isActive ? 'font-semibold text-[#9E1C20]' : 'text-[#1C1815]'
                            }`}
                            title={att.title}
                          >
                            {att.title}
                          </span>
                        </button>
                        <a
                          href={partHref}
                          download={`${partSlug}.pdf`}
                          onClick={(e) => {
                            e.preventDefault();
                            void handleDownloadSingle(att, partBase, partKey);
                          }}
                          aria-label={`Descargar ${att.title}`}
                          title={`Descargar ${att.title}`}
                          className="inline-flex items-center justify-center w-7 h-7 text-[#9E1C20] hover:bg-[#EAE0CE] rounded-sm shrink-0"
                        >
                          {isPartLoading ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                        </a>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Embedded PDF Canvas Preview */}
            {previewOpen && primaryAtt && (
              <div className="mt-4">
                <PdfOriginalViewer
                  title={primaryAtt.title}
                  pdfUrl={primaryAtt.url}
                  filenameBase={primaryFilenameBase}
                  hideDownloadButton
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
