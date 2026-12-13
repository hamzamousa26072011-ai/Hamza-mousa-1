import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, RefreshCw, FileText } from "lucide-react";
import { loadPdfDocument, renderPdfPageToCanvas, dataUrlToBlobUrl } from "../utils/pdfRenderer";

interface PdfCanvasViewerProps {
  source: string;
  title?: string;
  className?: string;
  zoomLevel?: number;
  rotation?: number;
  onOpenModal?: () => void;
}

export const PdfCanvasViewer: React.FC<PdfCanvasViewerProps> = ({
  source,
  title = "PDF Document",
  className = "",
  zoomLevel = 1.0,
  rotation = 0,
  onOpenModal
}) => {
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [numPages, setNumPages] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(true);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<any | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Load document
  useEffect(() => {
    if (!source) return;
    let isCurrent = true;
    setLoading(true);
    setRenderError(null);

    loadPdfDocument(source)
      .then((info) => {
        if (isCurrent) {
          setPdfDoc(info.pdfDocument);
          setNumPages(info.numPages);
          setCurrentPage(1);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (isCurrent) {
          console.error("PDF loading error in PdfCanvasViewer:", err);
          setRenderError("PDF failed to load in canvas viewer.");
          setLoading(false);
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [source]);

  // Render active page
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let isCurrent = true;
    setLoading(true);

    renderPdfPageToCanvas(pdfDoc, currentPage, canvasRef.current, zoomLevel * 1.35, rotation)
      .then(() => {
        if (isCurrent) {
          setLoading(false);
          setRenderError(null);
        }
      })
      .catch((err) => {
        if (isCurrent) {
          console.error("PDF page render error:", err);
          setLoading(false);
          setRenderError("Page render failed.");
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [pdfDoc, currentPage, zoomLevel, rotation]);

  return (
    <div className={`w-full flex flex-col items-center justify-between relative ${className}`}>
      {/* Top bar with page navigation if multi-page */}
      <div className="w-full flex items-center justify-between px-3 py-1.5 bg-well border-b border-line rounded-t-lg text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <FileText size={14} className="text-accent-text shrink-0" />
          <span className="truncate font-medium text-ink max-w-[180px] sm:max-w-xs">{title}</span>
        </div>

        <div className="flex items-center gap-2">
          {numPages > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
                className="p-1 rounded hover:bg-raised disabled:opacity-40 cursor-pointer text-accent-text"
                title="Previous Page"
              >
                <ChevronLeft size={14} className="text-accent-text" />
              </button>
              <span className="font-mono text-xs text-ink-3">
                {currentPage} / {numPages}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
                disabled={currentPage >= numPages}
                className="p-1 rounded hover:bg-raised disabled:opacity-40 cursor-pointer text-accent-text"
                title="Next Page"
              >
                <ChevronRight size={14} className="text-accent-text" />
              </button>
            </div>
          )}

          {onOpenModal && (
            <button
              type="button"
              onClick={onOpenModal}
              className="px-2 py-1 rounded bg-accent-soft border border-line text-accent-text hover:bg-accent-soft text-xs font-bold flex items-center gap-1 cursor-pointer"
              title="Open full interactive preview"
            >
              <Eye size={12} />
              <span className="hidden sm:inline">Enlarge</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Canvas Area */}
      <div className="w-full h-full min-h-[420px] flex items-center justify-center p-2 overflow-auto relative bg-well/60">
        {loading && (
          <div className="absolute inset-0 bg-card/60 flex items-center justify-center z-10">
            <RefreshCw size={20} className="text-accent-text animate-spin" />
          </div>
        )}

        {renderError ? (
          <div className="text-center p-6 bg-card rounded-lg border border-line">
            <FileText size={32} className="text-accent-text mx-auto mb-2 opacity-70" />
            <p className="text-xs font-bold text-ink">{title}</p>
            <p className="text-xs text-ink-3 mt-1 mb-3">{renderError}</p>
            <a
              href={dataUrlToBlobUrl(source)}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-accent text-on-accent text-xs font-bold inline-flex items-center gap-1"
            >
              <Eye size={12} />
              <span>Open in new tab</span>
            </a>
          </div>
        ) : (
          <div className="shadow-md rounded border border-line bg-card overflow-hidden max-w-full">
            <canvas ref={canvasRef} className="max-w-full h-auto block" />
          </div>
        )}
      </div>
    </div>
  );
};
