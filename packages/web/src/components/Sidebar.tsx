import {
  BadgeCheck,
  BookOpen,
  FlaskConical,
  GitBranch,
  LayoutList,
  Mail,
  Plus,
  ReceiptText,
  Scale,
  ShieldCheck,
  Sparkle,
  type LucideIcon,
} from 'lucide-react';
import { BRAND, TAGLINE } from '../lib/brand';
import { href, useRoute, type CaseTab, type Route } from '../lib/router';
import { cn } from '../lib/utils';
import { Square } from './primitives';

interface Item {
  readonly label: string;
  /** For the phone strip, where every letter costs width. */
  readonly short?: string;
  readonly icon: LucideIcon;
  readonly to: Route;
  readonly active: boolean;
}

/**
 * Application navigation. Three groups: the claim, the things that only exist
 * once a case does, and the evidence for believing any of it. Nothing here is
 * an account menu, because there are no accounts.
 */
function useItems(caseId: string | null) {
  const route = useRoute();
  const page = (label: string, icon: LucideIcon, to: Exclude<Route, { name: 'case' }>, short?: string): Item => ({
    label,
    icon,
    to,
    short,
    active: route.name === to.name,
  });
  const tab = (label: string, icon: LucideIcon, name: CaseTab): Item => ({
    label,
    icon,
    to: { name: 'case', caseId: caseId ?? '', tab: name },
    active: route.name === 'case' && (route.tab === name || (name === 'pipeline' && route.tab === 'confirm')),
  });

  return {
    workspace: [
      {
        ...page('Sample claim', ReceiptText, { name: 'demo' }, 'Sample'),
        active: route.name === 'demo' || route.name === 'demo-letter',
      },
      page('New case', Plus, { name: 'new' }, 'New'),
      page('Cases', LayoutList, { name: 'cases' }),
    ],
    current: caseId
      ? [
          tab('Pipeline', GitBranch, 'pipeline'),
          tab('Review', Scale, 'review'),
          tab('Letter', Mail, 'letter'),
          tab('Certificate', BadgeCheck, 'verify'),
        ]
      : [],
    evidence: [
      page('How it works', Sparkle, { name: 'how' }),
      page('Test lab', FlaskConical, { name: 'lab' }),
      page('The rules', BookOpen, { name: 'rules' }, 'Rules'),
      page('Check a certificate', ShieldCheck, { name: 'check' }, 'Check'),
    ],
  };
}

export function Sidebar({ caseId }: { caseId: string | null }) {
  const { workspace, current, evidence } = useItems(caseId);

  return (
    <aside className="hidden w-[228px] shrink-0 flex-col border-r border-border bg-surface md:flex print:hidden">
      <a
        href="#/"
        className="flex h-[52px] shrink-0 items-center gap-2.5 border-b border-border px-4 transition-colors hover:bg-hover"
      >
        <Square size={12} className="shrink-0 rounded-[2px]" />
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-semibold leading-none tracking-[-0.035em] text-text">
            {BRAND}
          </span>
          <span className="mt-1 block truncate text-[10.5px] leading-none text-text-3">{TAGLINE}</span>
        </span>
      </a>

      <nav aria-label="Main" className="scroll-quiet flex-1 space-y-5 overflow-auto px-2 py-3">
        <Group label="Claims" items={workspace} />
        {current.length > 0 && <Group label="This case" items={current} />}
        <Group label="Why trust it" items={evidence} />
      </nav>

      <div className="border-t border-border p-3">
        <p className="text-[11px] leading-snug text-text-3">
          Every figure is produced by code over a versioned rulepack. Nothing here is a model's opinion.
        </p>
      </div>
    </aside>
  );
}

function Group({ label, items }: { label: string; items: Item[] }) {
  return (
    <div>
      <p className="px-2 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-text-3">{label}</p>
      <ul className="space-y-0.5">
        {items.map((item) => (
          <li key={item.label}>
            <a
              href={href(item.to)}
              aria-current={item.active ? 'page' : undefined}
              className={cn(
                'flex h-8 items-center gap-2.5 rounded-lg px-2 text-[12.5px] font-medium tracking-[-0.01em] transition-colors',
                item.active ? 'bg-selected text-text' : 'text-text-2 hover:bg-hover hover:text-text',
              )}
            >
              <item.icon
                className={cn('size-4 shrink-0', item.active ? 'text-brand' : 'text-text-3')}
                strokeWidth={1.75}
              />
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The same navigation for a phone: a strip that scrolls, and a second one while a case is open. */
export function MobileNav({ caseId }: { caseId: string | null }) {
  const { workspace, current, evidence } = useItems(caseId);

  return (
    <div className="shrink-0 border-b border-border bg-surface md:hidden print:hidden">
      <nav aria-label="Main" className="scroll-quiet flex items-center gap-1 overflow-x-auto px-3 py-1.5">
        <a
          href="#/"
          className="mr-1 inline-flex h-9 shrink-0 items-center text-[13px] font-semibold tracking-[-0.035em] text-text"
        >
          {BRAND}
        </a>
        {[...workspace, ...evidence].map((item) => (
          <StripLink key={item.label} item={item} />
        ))}
      </nav>
      {current.length > 0 && (
        <nav
          aria-label="This case"
          className="scroll-quiet flex items-center gap-1 overflow-x-auto border-t border-border px-3 py-1.5"
        >
          {current.map((item) => (
            <StripLink key={item.label} item={item} />
          ))}
        </nav>
      )}
    </div>
  );
}

function StripLink({ item }: { item: Item }) {
  return (
    <a
      href={href(item.to)}
      aria-current={item.active ? 'page' : undefined}
      // The strip can open scrolled past the page you are on.
      ref={(el) => {
        const strip = el?.parentElement;
        if (el && strip && item.active) strip.scrollLeft = el.offsetLeft - strip.clientWidth / 2 + el.clientWidth / 2;
      }}
      className={cn(
        'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[12px] font-medium',
        item.active ? 'bg-selected text-text' : 'text-text-2',
      )}
    >
      <item.icon className="size-3.5" strokeWidth={1.75} />
      {item.short ?? item.label}
    </a>
  );
}
