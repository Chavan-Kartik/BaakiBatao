/** What somebody typed in a number box: a number, nothing, or something that is not a number. */
export type Entry = number | null | 'invalid';

export type Unit = 'rupees' | 'percent' | 'count';

/** Rupees come back as whole paise. A figure that will not parse is said to be wrong, never read as zero. */
export function readEntry(text: string, unit: Unit): Entry {
  const plain = text.replace(/₹|rs\.?|%|,|\s|\/-/gi, '');
  if (plain === '') return text.trim() === '' ? null : 'invalid';
  if (!(unit === 'count' ? /^\d{1,3}$/ : /^\d{1,10}(\.\d{1,2})?$/).test(plain)) return 'invalid';
  if (unit === 'percent') return Number(plain) <= 100 ? Number(plain) : 'invalid';
  if (unit === 'count') return Number(plain);
  // Taken digit by digit: 1400.55 × 100 is not 140055 in floating point.
  const [whole, fraction = ''] = plain.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

export function showEntry(value: number | null, unit: Unit): string {
  if (value === null) return '';
  if (unit !== 'rupees') return String(value);
  return (value / 100).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: value % 100 === 0 ? 0 : 2 });
}
