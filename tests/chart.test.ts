import { describe, expect, it } from 'vitest';
import { attrText, relabelUnit, bestCorner, legendItems, runColors, viridis, figureXRange, padRange, panelYRange, pixelMapper, xAtPixel, yDataRange, type Panel, type Series } from '../src/plot/chart';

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

describe('colours for runs', () => {
  it('viridis ends and middle are the published stops', () => {
    expect(viridis(0)).toBe('#440154');
    expect(viridis(0.5)).toBe('#21918c');
    expect(viridis(1)).toBe('#fde725');
    expect(viridis(0.8)).toBe('#7ad151');
  });
  it('up to 7 runs: the palette; more: viridis 0 to 0.8', () => {
    expect(runColors(3)).toEqual(['#0072B2', '#D55E00', '#009E73']);
    const c = runColors(9);
    expect([c[0], c[8]]).toEqual(['#440154', '#7ad151']);
    expect(c[4]).toBe(viridis(0.4));
  });
});

describe('legend', () => {
  const sr = (label: string): Series => ({ label, color: '#000000', x: [0, 1], y: [0, 1], start: 0, end: 2 });
  it('one entry per line, none for a single line, or the panel’s own list', () => {
    const p: Panel = { series: [sr('a'), sr('b')], yTitle: '', yUnit: '', yRange: null, yLog: false };
    expect(legendItems(p).map((i) => i.label)).toEqual(['a', 'b']);
    expect(legendItems({ ...p, series: [sr('a')] })).toEqual([]);
    expect(legendItems({ ...p, legend: [{ label: 'x', color: '#111111' }] })).toEqual([{ label: 'x', color: '#111111' }]);
  });
  it('goes to the corner with the fewest points under it', () => {
    // A rising line from bottom left to top right on a 400 × 200 plot: the
    // top-right and bottom-left corners are crossed; top left is empty.
    const pts: [number, number][] = Array.from({ length: 101 }, (_, i) => [i * 4, 200 - i * 2]);
    expect(bestCorner(pts, 400, 200, 100, 40)).toEqual({ x: 6, y: 6 });
    // Nothing drawn: the first corner (top right).
    expect(bestCorner([], 400, 200, 100, 40)).toEqual({ x: 294, y: 6 });
  });
});

describe('unit labels', () => {
  it('replace the symbol, keep the prefix', () => {
    expect(relabelUnit('ms', 's', 'sec')).toBe('msec');
    expect(relabelUnit('kHz', 'Hz', undefined)).toBe('kHz');
    expect(relabelUnit('dB', 'dB', 'dBV')).toBe('dBV');
    expect(relabelUnit('', '', 'a.u.')).toBe('a.u.');
  });
});

describe('SVG attribute numbers', () => {
  it('two decimals at most; strings untouched', () => {
    expect(attrText(305.27272727272725)).toBe('305.27');
    expect(attrText(128.89999999999998)).toBe('128.9');
    expect(attrText(44)).toBe('44');
    expect(attrText('5 3')).toBe('5 3');
  });
});
