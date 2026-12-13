// Photo quality rules, kept free of browser code so they can be tested.
export interface Issue { level: 'block' | 'warn'; text: string }

export const MIN_EDGE = 800;      // shorter than this on the long side: too small to look good
export const MIN_SHORT_EDGE = 500;

/** gray: one brightness value (0-255) per pixel of a small copy of the photo. */
export function judge(width: number, height: number, gray: Uint8ClampedArray, gw: number, gh: number): Issue[] {
  const issues: Issue[] = [];
  const long = Math.max(width, height), short = Math.min(width, height);
  if (long < MIN_EDGE || short < MIN_SHORT_EDGE) {
    issues.push({ level: 'block', text: `This photo is too small (${width}×${height}). Use one at least ${MIN_EDGE} pixels on its long side, which most phone cameras produce.` });
  }
  if (width < height * 0.8) issues.push({ level: 'warn', text: 'Wide photos (landscape) look best on listings. Turn your phone sideways if you can.' });

  let sum = 0;
  for (let i = 0; i < gray.length; i++) sum += gray[i]!;
  const mean = sum / Math.max(1, gray.length);
  if (mean < 55) issues.push({ level: 'warn', text: 'This photo looks very dark. Try again in daylight or near a window.' });
  else if (mean > 225) issues.push({ level: 'warn', text: 'This photo looks washed out. Try again away from direct glare.' });

  // Sharpness: variance of the Laplacian. Blurry photos have few sharp edges.
  let n = 0, s = 0, s2 = 0;
  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      const i = y * gw + x;
      const l = 4 * gray[i]! - gray[i - 1]! - gray[i + 1]! - gray[i - gw]! - gray[i + gw]!;
      n++; s += l; s2 += l * l;
    }
  }
  const variance = n ? s2 / n - (s / n) ** 2 : 0;
  if (n && variance < 40) issues.push({ level: 'warn', text: 'This photo looks blurry. Hold the phone steady, tap the screen to focus, and try again.' });
  return issues;
}
