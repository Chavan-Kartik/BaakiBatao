import type { BBox } from '@fc/contracts';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';
import { drawImage } from '../lib/read';
import { drawPdfPage, openPdf } from '../lib/read/pdf';
import { cn } from '../lib/utils';
import { Skeleton } from './ui/skeleton';

/** Long side of the drawn page. Enough to stay sharp on a high-density screen. */
const SIDE = 1800;

/**
 * A page of the document itself, with the place a figure was read from marked
 * on it. It draws the visitor's own file in this tab; nothing is uploaded to
 * make a preview.
 */
export function PagePreview({
  file,
  mark,
  label,
  className,
}: {
  file: { readonly bytes: Uint8Array; readonly contentType: string };
  mark: BBox | null;
  label: string;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(mark?.page ?? 1);
  const [state, setState] = useState<'loading' | 'ready' | { problem: string }>('loading');
  const isPdf = file.contentType === 'application/pdf';
  const isData = file.contentType === 'application/json';

  useEffect(() => {
    if (mark) setPage(mark.page);
  }, [mark]);

  useEffect(() => {
    if (!isPdf) return;
    let doc: PDFDocumentProxy | null = null;
    let gone = false;
    openPdf(file.bytes).then(
      (d) => {
        doc = d;
        if (gone) void d.loadingTask.destroy();
        else setPdf(d);
      },
      (e: Error) => !gone && setState({ problem: e.message }),
    );
    return () => {
      gone = true;
      setPdf(null);
      void doc?.loadingTask.destroy();
    };
  }, [file, isPdf]);

  useEffect(() => {
    if (isData || (isPdf && !pdf)) return;
    let gone = false;
    // Drawn off screen first: turning the page mid-draw must not mix two pages.
    const drawn = pdf ? drawPdfPage(pdf, Math.min(page, pdf.numPages), SIDE) : drawImage(file.bytes, file.contentType, SIDE);
    drawn.then(
      (image) => {
        const target = canvas.current;
        if (gone || !target) return;
        target.width = image.width;
        target.height = image.height;
        target.getContext('2d')!.drawImage(image, 0, 0);
        setState('ready');
      },
      (e: Error) => !gone && setState({ problem: e.message }),
    );
    return () => {
      gone = true;
    };
  }, [file, pdf, page, isPdf, isData]);

  // Brings the marked place into the frame without moving the page around it.
  useEffect(() => {
    const el = frame.current;
    if (state !== 'ready' || !mark || !el) return;
    const top = (mark.top + mark.height / 2) * el.scrollHeight - el.clientHeight / 2;
    const left = (mark.left + mark.width / 2) * el.scrollWidth - el.clientWidth / 2;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top, left, behavior: calm ? 'auto' : 'smooth' });
  }, [mark, state, page]);

  if (isData) {
    return (
      <p className={cn('px-4 py-8 text-center text-[12px] leading-relaxed text-text-2', className)}>
        This document was added as data, so there is no page to show.
      </p>
    );
  }
  if (typeof state === 'object') {
    return <p className={cn('px-4 py-8 text-center text-[12px] text-disputed', className)}>{state.problem}</p>;
  }

  const pages = pdf?.numPages ?? 1;
  return (
    <div className={className}>
      <div
        ref={frame}
        // Focusable so the arrow keys can scroll it.
        tabIndex={0}
        role="group"
        aria-label={label}
        className="scroll-quiet relative max-h-[460px] overflow-auto bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
      >
        {state === 'loading' && <Skeleton className="h-[320px] rounded-none" />}
        {/* Never narrower than its small print can be read at; the frame scrolls. */}
        <div className={cn('relative min-w-[680px]', state === 'loading' && 'invisible h-0')}>
          <canvas ref={canvas} className="block w-full" role="img" aria-label={`${label}, page ${page}`} />
          {mark && mark.page === page && (
            <span
              aria-hidden
              className="absolute rounded-[3px] border-2 border-brand bg-brand/15"
              style={{
                left: `${mark.left * 100 - 0.8}%`,
                top: `${mark.top * 100 - 0.4}%`,
                width: `${mark.width * 100 + 1.6}%`,
                height: `${mark.height * 100 + 0.8}%`,
              }}
            />
          )}
        </div>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-center gap-2 border-t border-border py-1.5 text-[12px] text-text-2">
          <PageButton label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            <ChevronLeft className="size-4" />
          </PageButton>
          <span className="tabular-nums">
            Page {page} of {pages}
          </span>
          <PageButton label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            <ChevronRight className="size-4" />
          </PageButton>
        </div>
      )}
    </div>
  );
}

function PageButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-8 place-items-center rounded-lg hover:bg-hover disabled:opacity-35"
    >
      {children}
    </button>
  );
}
