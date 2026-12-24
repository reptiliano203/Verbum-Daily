import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  buildRitualOriginalPdfPreviewUrl,
  downloadOriginalRitualPdf,
  sanitizeFilenameSlug,
} from '../lib/downloadHelper';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfOriginalViewerProps {
  title: string;
  pdfUrl: string;
  filenameBase?: string;
  hideDownloadButton?: boolean;
}

export const PdfOriginalViewer: React.FC<PdfOriginalViewerProps> = ({
  title,
  pdfUrl,
  filenameBase,
  hideDownloadButton = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const loadingTaskRef = useRef<pdfjsLib.PDFDocumentLoadingTask | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [numPages, setNumPages] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [rendering, setRendering] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadErr, setDownloadErr] = useState<string | null>(null);

  const slug = sanitizeFilenameSlug(filenameBase || title);
  const openTabUrl = buildRitualOriginalPdfPreviewUrl(pdfUrl);

  const handleDownload = async () => {
    setDownloading(true);
    setDownloadErr(null);
    const result = await downloadOriginalRitualPdf(pdfUrl, filenameBase || title);
    setDownloading(false);
    if (!result.ok) {
      setDownloadErr(result.error);
    }
  };

  // Load original untouched PDF bytes via our verified server proxy
  useEffect(() => {
    let cancelled = false;
    const abort = new AbortController();

    setLoading(true);
    setError(null);
    setPageNum(1);
    setPageInput('1');
    setNumPages(0);
    setZoom(1);
    setDownloadErr(null);

    if (loadingTaskRef.current) {
      loadingTaskRef.current.destroy().catch(() => {});
      loadingTaskRef.current = null;
    }
    pdfDocRef.current = null;

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      try {
        timeoutId = setTimeout(() => abort.abort(), 30000);
        const res = await fetch(openTabUrl, {
          signal: abort.signal,
        });
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = undefined;
        }
        if (!res.ok) {
          throw new Error('No se pudo abrir la vista previa desde liturgiapapal.org.');
        }
        const ab = await res.arrayBuffer();
        if (ab.byteLength < 100) {
          throw new Error('El documento PDF llegó vacío.');
        }
        if (cancelled) return;

        const loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(ab),
        });
        loadingTaskRef.current = loadingTask;
        const doc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy().catch(() => {});
          return;
        }
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
        setLoading(false);
      } catch (err) {
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = undefined;
        }
        if (cancelled) return;
        const msg =
          err instanceof Error && err.name !== 'AbortError'
            ? err.message
            : 'Tiempo de espera agotado al abrir el PDF.';
        setError(msg);
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
      abort.abort();
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
        renderTaskRef.current = null;
      }
      if (loadingTaskRef.current) {
        loadingTaskRef.current.destroy().catch(() => {});
        loadingTaskRef.current = null;
      }
      pdfDocRef.current = null;
    };
  }, [openTabUrl]);

  // Render current page crisply on canvas at devicePixelRatio
  useEffect(() => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || numPages === 0 || loading) return;

    let cancelled = false;
    setRendering(true);

    (async () => {
      try {
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // ignore
          }
          renderTaskRef.current = null;
        }

        const page = await doc.getPage(pageNum);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const containerWidth = containerRef.current?.clientWidth
          ? Math.max(240, containerRef.current.clientWidth - 24)
          : 720;
        const fitScale = Math.min(containerWidth / baseViewport.width, 1.5);
        const effectiveScale = fitScale * zoom;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        const viewport = page.getViewport({ scale: effectiveScale * dpr });
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;

        const task = page.render({
          canvas,
          canvasContext: ctx,
          viewport,
        });
        renderTaskRef.current = task;
        await task.promise;
        if (!cancelled) {
          setRendering(false);
        }
      } catch (err) {
        if (
          !cancelled &&
          !(err instanceof Error && err.name === 'RenderingCancelledException')
        ) {
          setRendering(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [numPages, pageNum, zoom, loading]);

  const handleGoPage = (next: number) => {
    if (numPages === 0) return;
    const clamped = Math.max(1, Math.min(numPages, next));
    setPageNum(clamped);
    setPageInput(String(clamped));
  };

  return (
    <div className="border border-[#D4C7B2] bg-[#F3EEE3] rounded-sm overflow-hidden">
      {/* Compact Viewer Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#EFE9DC] border-b border-[#D4C7B2]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleGoPage(pageNum - 1)}
            disabled={loading || pageNum <= 1}
            aria-label="Página anterior"
            className="inline-flex items-center justify-center w-8 h-8 bg-[#FCFBF7] hover:bg-[#F3EEE3] border border-[#D4C7B2] rounded-sm text-[#1C1815] disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = Number.parseInt(pageInput, 10);
              if (Number.isFinite(parsed)) handleGoPage(parsed);
            }}
            className="inline-flex items-center gap-1.5 text-xs text-[#5A5046]"
          >
            <input
              type="text"
              inputMode="numeric"
              aria-label="Número de página"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value.replace(/[^0-9]/g, ''))}
              onBlur={() => {
                const parsed = Number.parseInt(pageInput, 10);
                if (Number.isFinite(parsed)) handleGoPage(parsed);
                else setPageInput(String(pageNum));
              }}
              disabled={loading || numPages === 0}
              className="w-10 h-8 text-center font-mono text-xs bg-[#FCFBF7] border border-[#D4C7B2] rounded-sm text-[#1C1815] disabled:opacity-50"
            />
            <span className="font-mono tabular-nums whitespace-nowrap">
              / {numPages || '—'}
            </span>
          </form>
          <button
            type="button"
            onClick={() => handleGoPage(pageNum + 1)}
            disabled={loading || numPages === 0 || pageNum >= numPages}
            aria-label="Página siguiente"
            className="inline-flex items-center justify-center w-8 h-8 bg-[#FCFBF7] hover:bg-[#F3EEE3] border border-[#D4C7B2] rounded-sm text-[#1C1815] disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="hidden sm:inline-flex items-center border border-[#D4C7B2] rounded-sm bg-[#FCFBF7]">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
              aria-label="Reducir zoom"
              className="w-8 h-8 inline-flex items-center justify-center text-[#1C1815] hover:bg-[#F3EEE3] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 font-mono text-[11px] text-[#5A5046] tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
              aria-label="Aumentar zoom"
              className="w-8 h-8 inline-flex items-center justify-center text-[#1C1815] hover:bg-[#F3EEE3] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <a
            href={openTabUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] hover:bg-[#F3EEE3] border border-[#D4C7B2] rounded-sm whitespace-nowrap"
          >
            <span>Pantalla completa</span>
            <ExternalLink className="w-3 h-3 text-[#9E1C20]" />
          </a>

          {!hideDownloadButton && (
            <button
              type="button"
              onClick={() => void handleDownload()}
              disabled={downloading}
              aria-label={`Descargar ${slug}.pdf`}
              className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-[#FCFBF7] bg-[#9E1C20] hover:bg-[#7D1418] rounded-sm whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {downloading ? (
                <RefreshCw className="w-3 h-3 animate-spin" />
              ) : (
                <Download className="w-3 h-3" />
              )}
              <span>{downloading ? '…' : 'PDF'}</span>
            </button>
          )}
        </div>
      </div>

      {downloadErr && (
        <div
          role="alert"
          className="px-3 py-2 bg-[#FBF2F1] border-b border-[#E5C6C3] text-xs text-[#7D1418] flex flex-wrap items-center justify-between gap-2"
        >
          <span>{downloadErr}</span>
          <a
            href={pdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold underline underline-offset-4 whitespace-nowrap"
          >
            Abrir en fuente
          </a>
        </div>
      )}

      {/* Canvas Viewport */}
      <div
        ref={containerRef}
        className="relative min-h-[380px] sm:min-h-[480px] max-h-[75vh] overflow-auto bg-[#E8E1D3] p-2.5 sm:p-4 flex items-start justify-center"
      >
        {loading ? (
          <div className="my-auto py-16 flex flex-col items-center gap-3 text-center">
            <RefreshCw className="w-5 h-5 text-[#9E1C20] animate-spin" />
            <p className="text-xs text-[#5A5046]">Cargando documento original…</p>
          </div>
        ) : error ? (
          <div className="my-auto py-12 px-4 flex flex-col items-center gap-3 text-center max-w-sm">
            <p className="text-sm font-medium text-[#9E1C20]">{error}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={downloading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#FCFBF7] bg-[#9E1C20] hover:bg-[#7D1418] rounded-sm cursor-pointer disabled:opacity-60"
              >
                {downloading ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{downloading ? 'Descargando…' : 'Descargar PDF original'}</span>
              </button>
              <a
                href={pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] border border-[#D4C7B2] rounded-sm"
              >
                <span>Abrir en fuente</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        ) : (
          <div className="relative shadow-sm bg-white border border-[#D4C7B2]">
            {rendering && (
              <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10">
                <RefreshCw className="w-5 h-5 text-[#9E1C20] animate-spin" />
              </div>
            )}
            <canvas ref={canvasRef} className="block max-w-full h-auto" />
          </div>
        )}
      </div>
    </div>
  );
};
