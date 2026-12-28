export type FileType = 'application/json' | 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';

/**
 * What a file is, from its first bytes. A name or a declared type can be
 * wrong, and the wrong reader fails with a message that helps nobody.
 */
export function fileTypeOf(bytes: Uint8Array): FileType | null {
  const starts = (...head: number[]): boolean => head.every((b, i) => bytes[i] === b);
  const ascii = (from: number, to: number): string => String.fromCharCode(...bytes.subarray(from, to));

  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  // A PDF may carry a little junk before its header.
  if (ascii(0, 1024).includes('%PDF-')) return 'application/pdf';
  if (/^\ufeff?\s*[{[]/.test(new TextDecoder().decode(bytes.subarray(0, 64)))) return 'application/json';
  return null;
}

/** Photos an iPhone takes by default. No browser but Safari can open one. */
export const isHeic = (bytes: Uint8Array): boolean =>
  /ftyp(heic|heix|hevc|mif1|msf1)/.test(String.fromCharCode(...bytes.subarray(4, 12)));
