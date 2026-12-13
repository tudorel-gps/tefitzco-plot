import { describe, expect, it } from 'vitest';
import { figureXRange, padRange, panelYRange, pixelMapper, xAtPixel, yDataRange, type Panel, type Series } from '../src/plot/chart';

const series = (x: number[], y: number[], start = 0, end = x.length): Series => ({ label: 's', color: '#000', x, y, start, end });

describe('axis ranges', () => {
  // y = x² on x = 0..10.
  const xs = Array.from({ length: 11 }, (_, i) => i);
  const s = series(xs, xs.map((v) => v * v));

  it('automatic y follows the visible x range (zoom)', () => {
    expect(yDataRange([s], 0, 10, false, false, true)).toEqual([0, 100]);
    expect(yDataRange([s], 2, 4, false, false, true)).toEqual([4, 16]); // only x in [2, 4]
    expect(yDataRange([s], 2, 4, false, false, false)).toEqual([4, 16]); // same without the ordered search
  });

  it('padding: 5 % linear, 5 % of the decades on log axes', () => {
    expect(padRange(0, 100)).toEqual([-5, 105]);
    const [a, b] = padRange(1, 100, true); // 2 decades → ±0.1 decade
    expect(a).toBeCloseTo(10 ** -0.1, 12);
    expect(b).toBeCloseTo(10 ** 2.1, 10);
    expect(padRange(3, 3)).toEqual([2.7, 3.3]);
    expect(padRange(Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY)).toEqual([0, 1]);
  });

  it('manual ranges win when valid; invalid ones fall back to automatic', () => {
    const o = { xLog: false, xy: false };
    expect(figureXRange([s], { ...o, xRange: [2, 5] })).toEqual([2, 5]);
    expect(figureXRange([s], { ...o, xRange: [5, 2] })).toEqual([0, 10]);
    expect(figureXRange([s], { ...o, xRange: null })).toEqual([0, 10]);
    expect(figureXRange([s], { xLog: true, xy: false, xRange: [0, 5] })).toEqual([1, 10]); // log: x = 0 left out
    const p: Panel = { series: [s], yTitle: '', yUnit: 'V', yRange: [-1, 1], yLog: false };
    expect(panelYRange(p, 0, 10, false, true)).toEqual([-1, 1]);
    expect(panelYRange({ ...p, yRange: null }, 0, 10, false, true)).toEqual([-5, 105]);
    // A log y axis ignores y ≤ 0 (here y = 0 at x = 0) and pads in decades.
    const [a, b] = panelYRange({ ...p, yRange: null, yLog: true }, 0, 10, false, true);
    expect(a).toBeCloseTo(10 ** -0.1, 12);
    expect(b).toBeCloseTo(10 ** 2.1, 10);
  });

  it('pixel to data, linear and log', () => {
    const lin = { left: 50, plotWidth: 500, xRange: [0, 10] as [number, number], xLog: false, panels: [], cursorPx: [] };
    expect(xAtPixel(lin, 50)).toBe(0);
    expect(xAtPixel(lin, 300)).toBe(5);
    const log = { ...lin, xRange: [1, 1e4] as [number, number], xLog: true };
    expect(xAtPixel(log, 300)).toBeCloseTo(100, 9); // halfway through 4 decades
  });

  it('data to pixel in a panel (the inverse of xAtPixel on x)', () => {
    const L = { left: 50, plotWidth: 500, xRange: [0, 10] as [number, number], xLog: false, cursorPx: [], panels: [{ top: 20, height: 200, yRange: [0, 100] as [number, number], yLog: false }] };
    expect(pixelMapper(L, 0)(5, 50)).toEqual([300, 120]);
    expect(pixelMapper(L, 0)(0, 100)).toEqual([50, 20]);
    expect(xAtPixel(L, pixelMapper(L, 0)(7.5, 0)[0])).toBeCloseTo(7.5, 12);
  });
});
