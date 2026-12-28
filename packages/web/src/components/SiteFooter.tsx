import { Fragment } from 'react';
import { AUTHORS, REPO } from '../lib/brand';
import { IN_BROWSER } from '../lib/edition';

/** At the end of every page: what this is not, where files go, and who made it. */
export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-surface print:hidden">
      <div className="mx-auto grid w-full max-w-[1400px] gap-5 px-4 py-6 text-[12.5px] leading-relaxed text-text-2 sm:px-6 md:grid-cols-3">
        <div>
          <h2 className="font-semibold text-text">Not legal advice</h2>
          <p className="mt-1">
            This site shows arithmetic and the clauses behind it. It does not advise you on your rights.
          </p>
        </div>
        <div>
          <h2 className="font-semibold text-text">Where your files go</h2>
          <p className="mt-1">
            {IN_BROWSER
              ? 'Nowhere. Documents are read and checked on this device, kept in this browser, and deleted after a day.'
              : 'To an encrypted store that deletes them after a day.'}
          </p>
        </div>
        <div>
          <h2 className="font-semibold text-text">Built by</h2>
          <p className="mt-1">
            {AUTHORS.map((a, i) => (
              <Fragment key={a.url}>
                {i > 0 && ' and '}
                <FooterLink href={a.url}>{a.name}</FooterLink>
              </Fragment>
            ))}
            , for Bharat Builds Tour: First Commit, September 2026.{' '}
            <FooterLink href={REPO}>Code on GitHub</FooterLink>
          </p>
        </div>
      </div>
    </footer>
  );
}

function FooterLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="font-medium text-text underline underline-offset-2"
    >
      {children}
    </a>
  );
}
