import { useEffect, useId, useState, type ReactNode } from 'react';
import { readEntry, showEntry, type Entry, type Unit } from '../lib/amounts';
import { cn } from '../lib/utils';

const BOX =
  'h-9 w-full rounded-lg border border-border bg-canvas px-2.5 text-[13px] text-text outline-none transition-colors focus:border-brand focus:bg-surface focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand aria-invalid:border-disputed aria-invalid:bg-disputed-soft';

/** A labelled control. `children` gets the ids that tie the label and the hint to it. */
export function Field({
  label,
  hint,
  tone = 'quiet',
  children,
}: {
  label: string;
  hint?: ReactNode;
  tone?: 'quiet' | 'warn' | 'wrong';
  children: (ids: { id: string; 'aria-describedby'?: string }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-[12px] font-medium text-text">
        {label}
      </label>
      {children({ id, 'aria-describedby': hint ? `${id}-hint` : undefined })}
      {hint && (
        <p
          id={`${id}-hint`}
          className={cn(
            'mt-1 text-[11.5px] leading-snug',
            tone === 'quiet' ? 'text-text-3' : tone === 'warn' ? 'text-unresolved' : 'text-disputed',
          )}
        >
          {hint}
        </p>
      )}
    </div>
  );
}

/** Keeps what was typed, so "1,40" is not rewritten under the cursor on its way to "1,40,000". */
export function NumberInput({
  value,
  onChange,
  unit,
  className,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: Entry;
  onChange: (value: Entry) => void;
  unit: Unit;
}) {
  const [text, setText] = useState(() => (value === 'invalid' ? '' : showEntry(value, unit)));

  // Follows a value set from outside, such as a reset, and leaves typing alone.
  useEffect(() => {
    if (value !== 'invalid') setText((t) => (readEntry(t, unit) === value ? t : showEntry(value, unit)));
  }, [value, unit]);

  const mark = unit === 'rupees' ? '₹' : unit === 'percent' ? '%' : null;
  return (
    <span className={cn('relative block', className)}>
      {mark && (
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute inset-y-0 grid place-items-center text-[12.5px] text-text-3',
            unit === 'rupees' ? 'left-2.5' : 'right-2.5',
          )}
        >
          {mark}
        </span>
      )}
      <input
        {...props}
        inputMode={unit === 'count' ? 'numeric' : 'decimal'}
        autoComplete="off"
        value={text}
        aria-invalid={value === 'invalid' || undefined}
        onChange={(e) => {
          setText(e.target.value);
          onChange(readEntry(e.target.value, unit));
        }}
        className={cn(BOX, 'tabular-nums', unit === 'rupees' && 'pl-6', unit === 'percent' && 'pr-7')}
      />
    </span>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input autoComplete="off" {...props} className={cn(BOX, props.className)} />;
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  ...props
}: Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange'> & {
  value: T;
  onChange: (value: T) => void;
  options: readonly (readonly [T, string])[];
}) {
  return (
    <select {...props} value={value} onChange={(e) => onChange(e.target.value as T)} className={cn(BOX, props.className)}>
      {options.map(([v, label]) => (
        <option key={v} value={v}>
          {label}
        </option>
      ))}
    </select>
  );
}

export type YesNo = 'yes' | 'no' | 'unknown';
export const YES_NO: readonly (readonly [YesNo, string])[] = [
  ['yes', 'Yes'],
  ['no', 'No'],
  ['unknown', 'Not known'],
];
export const toYesNo = (b: boolean | null): YesNo => (b === null ? 'unknown' : b ? 'yes' : 'no');
export const fromYesNo = (v: YesNo): boolean | null => (v === 'unknown' ? null : v === 'yes');
