/**
 * Upper bounds that put about a fifth of the values in each class. Ties merge
 * classes, so there can be fewer than four.
 */
export function quantileBreaks(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const max = sorted[sorted.length - 1];
  const breaks = [1, 2, 3, 4]
    .map((n) => sorted[Math.ceil((n * sorted.length) / 5) - 1])
    .filter((value, i, all) => value < max && value !== all[i - 1]);
  if (breaks.length) return breaks;
  // Most values tie at the maximum: still set the lower ones apart.
  const below = sorted.findLast((value) => value < max);
  return below === undefined ? [] : [below];
}
