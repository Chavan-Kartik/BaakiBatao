/** Hands the visitor a file, made in this tab. */
export function saveJson(value: unknown, filename: string): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  // Firefox reads the URL after the click returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
