import { useEffect, useState } from 'react';
import { IN_BROWSER } from './edition';

/**
 * Hash routing, so the static bundle works from any path with no rewrite
 * rules and CloudFront's 403/404 → index.html mapping is never load-bearing
 * for a deep link. A handful of screens do not need a router library.
 *
 * Route table:
 *   #/demo                  the sample claim, settled in the browser
 *   #/demo/letter           the letter that claim would send
 *   #/how                   how it works
 *   #/new                   claim pack intake
 *   #/cases                 the case list
 *   #/cases/<id>/<tab>      one case: confirm | pipeline | review | letter | verify
 *   #/lab                   the test lab
 *   #/rules                 every clause the engine can cite
 *   #/check                 check a certificate someone sent you
 *
 * The front door, `#/`, differs by edition. The server edition opens on how it
 * works; the browser edition opens on the sample claim, because whoever
 * follows that link has a minute and no papers to upload.
 */
export const CASE_TABS = ['confirm', 'pipeline', 'review', 'letter', 'verify'] as const;
export type CaseTab = (typeof CASE_TABS)[number];

const PAGES = ['how', 'cases', 'new', 'lab', 'rules', 'check'] as const;

export type Route =
  | { name: (typeof PAGES)[number] }
  | { name: 'demo' }
  | { name: 'demo-letter' }
  | { name: 'case'; caseId: string; tab: CaseTab };

const FRONT: Route = IN_BROWSER ? { name: 'demo' } : { name: 'how' };

export function parseRoute(hash: string): Route {
  const [page, id, tab] = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (page === 'cases' && id) {
    return { name: 'case', caseId: id, tab: CASE_TABS.find((t) => t === tab) ?? 'pipeline' };
  }
  if (page === 'demo') return { name: id === 'letter' ? 'demo-letter' : 'demo' };
  const known = PAGES.find((p) => p === page);
  // Root, and anything unrecognised, is the front door.
  return known ? { name: known } : FRONT;
}

export function href(route: Route): string {
  if (route.name === 'case') return `#/cases/${route.caseId}/${route.tab}`;
  if (route.name === FRONT.name) return '#/';
  return route.name === 'demo-letter' ? '#/demo/letter' : `#/${route.name}`;
}

export function navigate(route: Route): void {
  window.location.hash = href(route);
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
