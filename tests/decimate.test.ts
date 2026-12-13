import { describe, expect, it } from 'vitest';
import { minMaxDecimate, pixelDedupe, visibleIndexRange } from '../src/plot/decimate';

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

describe('X-Y decimation (pixel dedupe)', () => {
  // A circle of radius 100 px traced 50 times with 1e5 points.
  const n = 100_000;
  const x = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * 50 * i) / n));
  const y = Float64Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * 50 * i) / n));
  const px = (a: number, b: number): [number, number] => [a * 100 + 200, b * 100 + 200];

  it('a curve traced 50 times costs about one trace', () => {
    const d = pixelDedupe(x, y, 0, n, px);
    // One turn has 2000 points; 2π·100 = 628 px of circumference, so at
    // most ~2000 segments for the first turn and a few for the rest.
    expect(d.x.length).toBeLessThan(2500);
    expect(d.x[0]).toBe(1);
    const finite = Array.from(d.y).filter(Number.isFinite);
    expect(Math.max(...finite)).toBeGreaterThan(0.999);
    expect(Math.min(...Array.from(d.x).filter(Number.isFinite))).toBeLessThan(-0.999);
  });

  it('draws every pixel the full data draws', () => {
    // Every segment of the full curve, snapped to pixels, is in the result.
    const d = pixelDedupe(x, y, 0, n, px);
    const key = (a: [number, number], b: [number, number]) => {
      const s1 = `${Math.round(a[0])},${Math.round(a[1])}`;
      const s2 = `${Math.round(b[0])},${Math.round(b[1])}`;
      return s1 < s2 ? `${s1}|${s2}` : `${s2}|${s1}`;
    };
    const kept = new Set<string>();
    for (let i = 1; i < d.x.length; i++) {
      if (Number.isFinite(d.x[i]) && Number.isFinite(d.x[i - 1])) kept.add(key(px(d.x[i - 1], d.y[i - 1]), px(d.x[i], d.y[i])));
    }
    for (let i = 1; i < 2000; i++) {
      const a = px(x[i - 1], y[i - 1]);
      const b = px(x[i], y[i]);
      if (Math.round(a[0]) === Math.round(b[0]) && Math.round(a[1]) === Math.round(b[1])) continue;
      expect(kept.has(key(a, b))).toBe(true);
    }
  });

  it('lifts the pen where toPx gives no pixel (log axis, y ≤ 0)', () => {
    const toPx = (a: number, b: number): [number, number] => (b > 0 ? [a * 10, Math.log10(b) * 10] : [Number.NaN, Number.NaN]);
    const d = pixelDedupe([0, 1, 2, 3, 4], [1, 10, -1, 10, 100], 0, 5, toPx);
    expect(Array.from(d.x)).toEqual([0, 1, Number.NaN, 3, 4]);
  });

  it('lifts the pen at non-finite points and keeps a lone dot', () => {
    const d = pixelDedupe([0, Number.NaN, 5, 9], [0, 1, 5, 9], 0, 4, (a, b) => [a, b]);
    expect(Array.from(d.x)).toEqual([5, 9]);
    expect(Array.from(pixelDedupe([1, 1.1], [1, 1.1], 0, 2, (a, b) => [a, b]).x)).toEqual([1]); // both points in one pixel: the first stays
  });
});

describe('visible range', () => {
  const x = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  it('points inside plus one neighbour on each side', () => {
    expect(visibleIndexRange(x, 0, 10, 2.5, 5.5)).toEqual([2, 7]); // 2..6: 3,4,5 inside
    expect(visibleIndexRange(x, 0, 10, 3, 5)).toEqual([2, 7]); // ends on points: 3,4,5 plus 2 and 6
    expect(visibleIndexRange(x, 0, 10, -5, 50)).toEqual([0, 10]);
    expect(visibleIndexRange(x, 0, 10, 20, 30)).toEqual([9, 10]);
    expect(visibleIndexRange(x, 4, 8, 0, 100)).toEqual([4, 8]); // within one .step run
  });

  it('X-Y: segments wholly outside the box are dropped, crossing ones kept', () => {
    // Points (pixel = value): inside, far right, far right, inside.
    const d = pixelDedupe([5, 500, 600, 6], [5, 5, 6, 6], 0, 4, (a, b) => [a, b], { x0: 0, y0: 0, x1: 100, y1: 100 });
    // 5→500 crosses the edge (kept), 500→600 is outside (dropped), 600→6 crosses (kept).
    expect(Array.from(d.x)).toEqual([5, 500, Number.NaN, 600, 6]);
  });
});
