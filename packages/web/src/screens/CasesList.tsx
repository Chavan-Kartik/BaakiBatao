import type { CaseSummary } from '@fc/contracts';
import { FileStack, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { Chip, ErrorNote, Page, PillButton, PillLink } from '../components/primitives';
import { Skeleton } from '../components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { api } from '../lib/api';
import { IN_BROWSER } from '../lib/edition';
import { DOCUMENT_LABEL, STATUS_LABEL } from '../lib/labels';
import { deleteCase, deleteEverything } from '../lib/local/api';
import { href, navigate, type Route } from '../lib/router';
import { cn } from '../lib/utils';

/** Complete, failed, or still moving — the three things a row can be. */
function statusTone(status: string): 'neutral' | 'brand' | 'disputed' | 'unresolved' {
  if (status === 'FAILED') return 'disputed';
  if (status === 'COMPLETE') return 'brand';
  if (status === 'AWAITING_CORRECTION') return 'unresolved';
  return 'neutral';
}

/** Where a case is best picked up again. */
function whereNext({ caseId, status }: CaseSummary): Route {
  if (status === 'COMPLETE') return { name: 'case', caseId, tab: 'review' };
  if (status === 'AWAITING_UPLOAD' && IN_BROWSER) return { name: 'case', caseId, tab: 'confirm' };
  return { name: 'case', caseId, tab: 'pipeline' };
}

export function CasesList() {
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** What the visitor has clicked delete on once. The second click deletes it. */
  const [sure, setSure] = useState<string | null>(null);

  async function remove(id: string) {
    if (sure !== id) {
      setSure(id);
      return;
    }
    setSure(null);
    try {
      await (id === 'all' ? deleteEverything() : deleteCase(id));
      setCases((all) => (id === 'all' ? [] : (all ?? []).filter((c) => c.caseId !== id)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That could not be deleted.');
    }
  }

  useEffect(() => {
    api
      .listCases()
      .then(setCases)
      .catch((e: unknown) => {
        setCases([]);
        setError(e instanceof Error ? e.message : 'Could not load your cases.');
      });
  }, []);

  return (
    <>
      <AppHeader
        title="Cases"
        subtitle={IN_BROWSER ? 'Kept in this browser and deleted after a day' : 'Every claim pack that has been through the pipeline'}
        actions={
          <>
            {IN_BROWSER && cases !== null && cases.length > 0 && (
              <PillButton variant="outline" size="sm" onClick={() => remove('all')} onBlur={() => setSure(null)}>
                <Trash2 />
                {sure === 'all' ? 'Click again to delete all' : 'Delete everything'}
              </PillButton>
            )}
            <PillLink href={href({ name: 'new' })} size="sm">
              <Plus />
              New case
            </PillLink>
          </>
        }
      />

      <Page wide className="space-y-3">
        {error && <ErrorNote>{error}</ErrorNote>}

        <section className="overflow-hidden rounded-xl border border-border bg-surface">
          {cases === null ? (
            <div className="space-y-2 p-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-11 rounded-lg" />
              ))}
            </div>
          ) : cases.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
              <span className="grid size-9 place-items-center rounded-lg border border-border bg-canvas text-text-3">
                <FileStack className="size-4" strokeWidth={1.75} />
              </span>
              <p className="text-[13px] font-semibold tracking-[-0.02em] text-text">No cases yet</p>
              <p className="max-w-[40ch] text-[12px] leading-relaxed text-text-3">
                {IN_BROWSER
                  ? 'Run a sample claim to see the whole thing work, or add your own four documents.'
                  : 'Upload a schedule, a wording, an itemised bill and the insurer’s deduction sheet, and the pipeline will do the rest.'}
              </p>
              <PillLink href={href({ name: 'new' })} size="sm" className="mt-1.5">
                <Plus />
                {IN_BROWSER ? 'Start a case' : 'Upload a claim pack'}
              </PillLink>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-full">Case</TableHead>
                  <TableHead className="max-sm:hidden">Opened</TableHead>
                  <TableHead className="text-right">Status</TableHead>
                  {IN_BROWSER && (
                    <TableHead>
                      <span className="sr-only">Delete</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {cases.map((c) => {
                  const next = whereNext(c);
                  return (
                    <TableRow
                      key={c.caseId}
                      className="cursor-pointer"
                      onClick={() => navigate(next)}
                    >
                      <TableCell className="py-2.5">
                        <a
                          href={href(next)}
                          className="text-[12.5px] font-medium tracking-[-0.01em] text-text hover:underline"
                        >
                          Claim {c.caseId.slice(5, 13)}
                        </a>
                        <div className="mt-0.5 truncate text-[11px] text-text-3">
                          {c.documents.map((d) => DOCUMENT_LABEL[d] ?? d).join(' · ')}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap py-2.5 text-[12px] text-text-2 max-sm:hidden">
                        {new Date(c.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </TableCell>
                      <TableCell className="py-2.5 text-right">
                        <Chip tone={statusTone(c.status)}>
                          {IN_BROWSER && c.status === 'AWAITING_UPLOAD' ? 'Check what was read' : (STATUS_LABEL[c.status] ?? c.status)}
                        </Chip>
                      </TableCell>
                      {IN_BROWSER && (
                        <TableCell className="w-px py-2.5 pr-3 text-right">
                          <button
                            type="button"
                            aria-label={sure === c.caseId ? `Confirm: delete claim ${c.caseId.slice(5, 13)}` : `Delete claim ${c.caseId.slice(5, 13)}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              void remove(c.caseId);
                            }}
                            onBlur={() => setSure(null)}
                            className={cn(
                              'inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12px] font-medium',
                              sure === c.caseId ? 'bg-disputed-soft text-disputed' : 'text-text-3 hover:bg-hover hover:text-text',
                            )}
                          >
                            <Trash2 className="size-3.5" />
                            {sure === c.caseId && 'Delete?'}
                          </button>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </section>
      </Page>
    </>
  );
}
