/** Small, dependency-free statistics for the scorer. */

export interface Interval {
  low: number;
  high: number;
}

/** Wilson score interval for a proportion, 95% by default. `k` may be fractional (a mean over repeats). */
export function wilson(k: number, n: number, z = 1.959964): Interval {
  if (n === 0) return { low: 0, high: 1 };
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

/** Deterministic PRNG, so a published comparison can be reproduced exactly. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

export const median = (xs: number[]) => quantile([...xs].sort((a, b) => a - b), 0.5);
export const p95 = (xs: number[]) => quantile([...xs].sort((a, b) => a - b), 0.95);

/**
 * Paired bootstrap over cases. `stat` receives the resampled case indices and
 * returns the difference of interest; the result is the point estimate on all
 * cases and the 95% percentile interval.
 */
export function pairedBootstrap(
  caseCount: number,
  stat: (indices: number[]) => number,
  iterations = 10_000,
  seed = 20261113,
): { point: number; droppedDraws: number } & Interval {
  const all = Array.from({ length: caseCount }, (_, i) => i);
  const point = stat(all);
  const rand = mulberry32(seed);
  const draws: number[] = [];
  let droppedDraws = 0;
  for (let b = 0; b < iterations; b++) {
    const idx = Array.from({ length: caseCount }, () => Math.floor(rand() * caseCount));
    const v = stat(idx);
    if (Number.isFinite(v)) draws.push(v);
    else droppedDraws++;
  }
  draws.sort((a, b) => a - b);
  // Reported, not hidden: dropped draws condition the interval.
  return { point, low: quantile(draws, 0.025), high: quantile(draws, 0.975), droppedDraws };
}
