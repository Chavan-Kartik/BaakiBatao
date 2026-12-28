import { lazy, Suspense, useEffect, useRef } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MobileNav, Sidebar } from './components/Sidebar';
import { SiteFooter } from './components/SiteFooter';
import { Page } from './components/primitives';
import { Skeleton } from './components/ui/skeleton';
import { IN_BROWSER } from './lib/edition';
import { href, useRoute, type Route } from './lib/router';
import { CaseReview, DemoReview } from './screens/Review';

// The review opens first and has to be quick. Everything else is fetched when asked for.
const CasesList = lazy(() => import('./screens/CasesList').then((m) => ({ default: m.CasesList })));
const CheckCertificate = lazy(() => import('./screens/CheckCertificate').then((m) => ({ default: m.CheckCertificate })));
const Confirm = lazy(() => import('./screens/Confirm').then((m) => ({ default: m.Confirm })));
const Landing = lazy(() => import('./screens/Landing').then((m) => ({ default: m.Landing })));
const CaseLetter = lazy(() => import('./screens/Letter').then((m) => ({ default: m.CaseLetter })));
const SampleLetter = lazy(() => import('./screens/Letter').then((m) => ({ default: m.SampleLetter })));
const NewCase = lazy(() => import('./screens/NewCase').then((m) => ({ default: m.NewCase })));
const Pipeline = lazy(() => import('./screens/Pipeline').then((m) => ({ default: m.Pipeline })));
const Rules = lazy(() => import('./screens/Rules').then((m) => ({ default: m.Rules })));
const TestLab = lazy(() => import('./screens/TestLab').then((m) => ({ default: m.TestLab })));
const Verify = lazy(() => import('./screens/Verify').then((m) => ({ default: m.Verify })));

/**
 * Product shell: navigation on the left, one scrolling column on the right.
 * Each screen supplies its own header bar so the title and the actions stay
 * with the thing they describe.
 *
 * Nothing is gated. There is no session to read, no spinner to trade a page
 * for, and no sign-in to walk past: the sample claim settles in the browser,
 * and a real pack is one upload away.
 */
export function App() {
  const route = useRoute();
  const main = useRef<HTMLElement>(null);
  const at = href(route);

  // The column scrolls, not the window, so a new page has to be started at its top by hand.
  useEffect(() => {
    // In braces: newer browsers return a promise here, which React would take for a clean-up function.
    main.current?.scrollTo(0, 0);
  }, [at]);

  if (route.name === 'how') {
    return (
      <Suspense fallback={<div className="min-h-dvh bg-paper" />}>
        <Landing />
      </Suspense>
    );
  }

  const caseId = route.name === 'case' ? route.caseId : null;

  return (
    <div className="flex h-dvh overflow-hidden bg-canvas font-geist tracking-[-0.01em] text-text print:block print:h-auto print:overflow-visible print:bg-white">
      <a
        href={at}
        onClick={(e) => {
          e.preventDefault();
          main.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-3 focus:py-2 focus:text-paper"
      >
        Skip to the page
      </a>
      <Sidebar caseId={caseId} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden print:block print:overflow-visible">
        <MobileNav caseId={caseId} />
        <main
          ref={main}
          tabIndex={-1}
          className="scroll-quiet flex min-h-0 flex-1 flex-col overflow-auto outline-none print:block print:overflow-visible"
        >
          <div className="flex-1">
            {/* Keyed, so going to another page also leaves the error behind. */}
            <ErrorBoundary key={at}>
              <Suspense fallback={<Loading />}>
                <Screen route={route} />
              </Suspense>
            </ErrorBoundary>
          </div>
          <SiteFooter />
        </main>
      </div>
    </div>
  );
}

function Screen({ route }: { route: Exclude<Route, { name: 'how' }> }) {
  switch (route.name) {
    case 'cases': return <CasesList />;
    case 'new': return <NewCase />;
    case 'lab': return <TestLab />;
    case 'rules': return <Rules />;
    case 'check': return <CheckCertificate />;
    case 'demo': return <DemoReview />;
    case 'demo-letter': return <SampleLetter />;
    case 'case': {
      // Keyed, so nothing typed into one case can appear in another.
      const props = { caseId: route.caseId, key: route.caseId };
      switch (route.tab) {
        case 'confirm': return IN_BROWSER ? <Confirm {...props} /> : <Pipeline {...props} />;
        case 'pipeline': return <Pipeline {...props} />;
        case 'review': return <CaseReview {...props} />;
        case 'letter': return <CaseLetter {...props} />;
        case 'verify': return <Verify {...props} />;
      }
    }
  }
}

function Loading() {
  return (
    <Page className="space-y-3">
      <Skeleton className="h-8 w-48 rounded-lg" />
      <Skeleton className="h-64 rounded-xl" />
    </Page>
  );
}
