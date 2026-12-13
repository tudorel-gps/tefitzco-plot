import { describe, expect, it } from 'vitest';
import { minMaxDecimate } from '../src/plot/decimate';

describe('min/max decimation', () => {
  // 1,000,000 points of sin(2π·50·t) over 1 s, with one spike of +10 at
  // point 123 457 and one of −7 at point 876 543. Drawn 800 px wide.
  const n = 1_000_000;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = i / n;
    y[i] = Math.sin(2 * Math.PI * 50 * x[i]);
  }
  y[123_457] = 10;
  y[876_543] = -7;
  const px = (v: number) => v * 800;

  it('keeps at most 4 points per column and every peak', () => {
    const d = minMaxDecimate(x, y, 0, n, 800, px);
    expect(d.x.length).toBeLessThanOrEqual(4 * 800);
    expect(Math.max(...d.y)).toBe(10);
    expect(Math.min(...d.y)).toBe(-7);
    expect(d.x).toContain(x[123_457]);
    // Each column still spans the full swing of the sine: 50 periods over
    // 800 columns = 16 columns per period; column 4 holds the crest near t = 5 ms.
    expect(Math.max(...d.y.filter((_, i) => d.x[i] < 1 / 800 * 5))).toBeGreaterThan(0.99);
  });

  it('keeps the original order, first and last points', () => {
    const d = minMaxDecimate(x, y, 0, n, 800, px);
    for (let i = 1; i < d.x.length; i++) expect(d.x[i]).toBeGreaterThan(d.x[i - 1]);
    expect(d.x[0]).toBe(0);
    expect(d.x[d.x.length - 1]).toBe(x[n - 1]);
  });

  it('returns short series unchanged, and works on a sub-range (one .step run)', () => {
    const d = minMaxDecimate([0, 1, 2], [5, 6, 7], 0, 3, 800, px);
    expect(Array.from(d.y)).toEqual([5, 6, 7]);
    const r = minMaxDecimate(x, y, 500_000, 600_000, 10, (v) => (v - 0.5) * 100);
    expect(r.x[0]).toBe(x[500_000]);
    expect(r.x[r.x.length - 1]).toBe(x[599_999]);
    expect(r.x.length).toBeLessThanOrEqual(40);
  });

  it('skips NaN values', () => {
    const d = minMaxDecimate([0, 1, 2], [1, Number.NaN, 3], 0, 3, 800, px);
    expect(Array.from(d.y)).toEqual([1, Number.NaN, 3]); // short: unchanged
    const big = new Float64Array(100).fill(Number.NaN);
    big[50] = 2;
    const e = minMaxDecimate(Float64Array.from({ length: 100 }, (_, i) => i), big, 0, 100, 2, (v) => v / 50);
    expect(Array.from(e.y)).toEqual([2]);
  });
});
