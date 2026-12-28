/** The parts of an ImageData this needs, so it can be tested outside a browser. */
export interface Pixels {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

/**
 * Paints out the ruled lines of a table, in place, before the page is read.
 *
 * Tesseract takes a rule and the text beside it for one tall shape, and drops
 * both. On a bill that costs the header, the first row and the total: the
 * rows that sit against a line. A rule is dark, much longer than any stroke of
 * a letter, and thin; a photo's lean breaks it into steps, each still long.
 */
export function eraseRules(image: Pixels): void {
  const { width: w, height: h } = image;
  const dark = darkPixels(image);
  const longest = Math.max(24, Math.round(Math.max(w, h) / 45));
  const thickest = Math.max(4, Math.round(Math.max(w, h) / 330));
  const rule = new Uint8Array(w * h);

  // Across, then down. `along` steps to the next pixel of a run, `over` to the next run.
  for (const [length, lines, along, over] of [
    [w, h, 1, w],
    [h, w, w, 1],
  ] as const) {
    for (let line = 0; line < lines; line++) {
      const at = line * over;
      let start = -1;
      let gap = 0;
      for (let i = 0; i <= length; i++) {
        if (i < length && dark[at + i * along]) {
          if (start < 0) start = i;
          gap = 0;
          continue;
        }
        // One speck of noise does not end a line. Two would join the letters of a word into one.
        if (start >= 0 && i < length && ++gap <= 1) continue;
        if (start >= 0 && i - gap - start >= longest) {
          for (let j = start; j < i; j++) {
            if (thickness(dark, at + j * along, line, lines, over) <= thickest) rule[at + j * along] = 1;
          }
        }
        start = -1;
        gap = 0;
      }
    }
  }
  paintOut(image, rule);
}

/** How many dark pixels are stacked at this one, counted across the run it is in. */
function thickness(dark: Uint8Array, at: number, line: number, lines: number, over: number): number {
  let n = 1;
  for (let k = 1; line - k >= 0 && dark[at - k * over]; k++) n++;
  for (let k = 1; line + k < lines && dark[at + k * over]; k++) n++;
  return n;
}

/** Darker than the page around it, so a shadow across the photo does not count as ink. */
function darkPixels({ data, width: w, height: h }: Pixels): Uint8Array {
  const grey = new Uint8Array(w * h);
  for (let i = 0; i < grey.length; i++) grey[i] = (data[i * 4]! * 3 + data[i * 4 + 1]! * 6 + data[i * 4 + 2]!) / 10;

  // A summed-area table gives the mean of any box in four reads.
  const sums = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += grey[y * w + x]!;
      sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1]! + row;
    }
  }
  const reach = Math.max(8, Math.round(w / 60));
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const top = Math.max(0, y - reach);
    const bottom = Math.min(h, y + reach + 1);
    for (let x = 0; x < w; x++) {
      const left = Math.max(0, x - reach);
      const right = Math.min(w, x + reach + 1);
      const total =
        sums[bottom * (w + 1) + right]! - sums[top * (w + 1) + right]! - sums[bottom * (w + 1) + left]! + sums[top * (w + 1) + left]!;
      if (grey[y * w + x]! < total / ((bottom - top) * (right - left)) - 30) out[y * w + x] = 1;
    }
  }
  return out;
}

/** Replaces each marked pixel, and the soft edge beside it, with the paper nearest above, below or beside it. */
function paintOut({ data, width: w }: Pixels, rule: Uint8Array): void {
  const wide = new Uint8Array(rule);
  for (let i = 0; i < rule.length; i++) {
    if (!rule[i]) continue;
    for (const j of [i - w, i + w, i - 1, i + 1]) if (j >= 0 && j < wide.length) wide[j] = 1;
  }
  for (let i = 0; i < wide.length; i++) {
    if (!wide[i]) continue;
    let from = -1;
    let lightest = -1;
    for (const step of [-w, w, -1, 1]) {
      let j = i;
      for (let k = 0; k < 12 && j >= 0 && j < wide.length && wide[j]; k++) j += step;
      if (j < 0 || j >= wide.length || wide[j]) continue;
      const light = data[j * 4]! + data[j * 4 + 1]! + data[j * 4 + 2]!;
      if (light > lightest) [from, lightest] = [j, light];
    }
    if (from >= 0) for (let c = 0; c < 3; c++) data[i * 4 + c] = data[from * 4 + c]!;
  }
}
