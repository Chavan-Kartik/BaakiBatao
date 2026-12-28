import { lazy, Suspense, useEffect, useState } from 'react';
import type { Paper, PaperKind, PaperSource } from '../lib/paper';
import { FilterChip, Panel, PillButton } from './primitives';
import { Skeleton } from './ui/skeleton';

const PagePreview = lazy(() => import('./PagePreview').then((m) => ({ default: m.PagePreview })));

const TITLE: Record<PaperKind, string> = {
  ITEMISED_BILL: 'Hospital bill',
  DEDUCTION_SHEET: 'Deduction sheet',
};

/**
 * The selected line, on the paper it was read from. Closed until asked for:
 * opening it fetches the PDF reader, and most visitors never need it.
 */
export function PaperPanel({
  source,
  billRow,
  sheetRow,
  kinds = ['ITEMISED_BILL', 'DEDUCTION_SHEET'],
  startOpen = false,
}: {
  source: PaperSource;
  /** Which row of each table to mark. Null marks nothing. */
  billRow: number | null;
  sheetRow: number | null;
  kinds?: readonly PaperKind[];
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const [kind, setKind] = useState<PaperKind>(kinds[0]!);
  const [papers, setPapers] = useState<Partial<Record<PaperKind, Paper | null>>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const paper = papers[kind];

  useEffect(() => {
    if (!open || paper !== undefined) return;
    let gone = false;
    source(kind).then(
      (p) => !gone && setPapers((all) => ({ ...all, [kind]: p })),
      (e: Error) => !gone && setProblem(e.message),
    );
    return () => {
      gone = true;
    };
  }, [open, paper, kind, source]);

  const row = kind === 'ITEMISED_BILL' ? billRow : sheetRow;

  return (
    <Panel
      title="On the paper itself"
      subtitle="Where this line was read from"
      className="print:hidden"
      action={
        open ? (
          kinds.length > 1 &&
          kinds.map((k) => (
            <FilterChip key={k} active={k === kind} onClick={() => setKind(k)}>
              {TITLE[k]}
            </FilterChip>
          ))
        ) : (
          <PillButton variant="outline" size="sm" onClick={() => setOpen(true)}>
            Show the page
          </PillButton>
        )
      }
    >
      {!open ? null : problem ? (
        <p className="px-4 py-8 text-center text-[12px] text-disputed">{problem}</p>
      ) : paper === null ? (
        <p className="px-4 py-8 text-center text-[12px] text-text-2">This document is not in the pack.</p>
      ) : paper === undefined ? (
        <Skeleton className="h-[320px] rounded-none" />
      ) : (
        <Suspense fallback={<Skeleton className="h-[320px] rounded-none" />}>
          <PagePreview key={kind} file={paper} mark={paper.boxes.find((box, i) => i === row && box.width > 0) ?? null} label={TITLE[kind]} />
        </Suspense>
      )}
    </Panel>
  );
}
