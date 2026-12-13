/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { measure } from '../src/analysis/measure';
import { parseRaw } from '../src/raw/parse';

const load = (name: string) => parseRaw(new Uint8Array(readFileSync(new URL(`../samples/${name}`, import.meta.url))));

describe('measure: small cases worked by hand', () => {
  it('a ramp 0 → 1 over [0, 1]: mean 1/2, RMS 1/√3', () => {
    const m = measure([0, 1], [0, 1], 0, 2, 0, 1)!;
    expect(m.mean).toBeCloseTo(0.5, 12);
    expect(m.rms).toBeCloseTo(1 / Math.sqrt(3), 12);
    expect([m.min, m.max, m.pp]).toEqual([0, 1, 1]);
    expect(m.freq).toBeNaN();
  });

  it('uneven steps are weighted by time, not counted', () => {
    // 1 V for 0..0.9 (two points), then 10 points crowded on the jump to 0 V at 0.9..1.
    const x = [0, 0.9, 0.91, 0.92, 0.93, 0.94, 0.95, 0.96, 0.97, 0.98, 0.99, 1];
    const y = [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const m = measure(x, y, 0, x.length, 0, 1)!;
    // ∫ = 0.9 + 0.01/2 = 0.905; a plain average of the points would give 2/12 = 0.167.
    expect(m.mean).toBeCloseTo(0.905, 12);
  });

  it('the window ends are interpolated: half of the ramp', () => {
    const m = measure([0, 1], [0, 1], 0, 2, 0.5, 2)!;
    expect([m.from, m.to, m.min, m.max]).toEqual([0.5, 1, 0.5, 1]);
    expect(m.mean).toBeCloseTo(0.75, 12);
  });

  it('no data in the window', () => {
    expect(measure([0, 1], [0, 1], 0, 2, 2, 3)).toBeUndefined();
  });
});

describe('measure: real LTspice transient (waves_tran.raw)', () => {
  const d = load('waves_tran.raw');
  const col = (n: string) => d.re[d.variables.findIndex((v) => v.name === n)];
  const t = d.re[0];
  const n = d.numPoints;

  it('the time step really is uneven (why the mean is an integral)', () => {
    let lo = Infinity;
    let hi = 0;
    for (let i = 1; i < n; i++) {
      const h = t[i] - t[i - 1];
      if (h > 0) {
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
    }
    expect(hi / lo).toBeGreaterThan(10);
  });

  it('sine 0.5 V + 1 V·sin(2π·1 kHz·t), 10 ms: mean 0.5, RMS √0.75, p-p 2, 1 kHz', () => {
    const m = measure(t, col('V(s)'), 0, n, 0, 10e-3)!;
    expect(m.min).toBeCloseTo(-0.5, 3);
    expect(m.max).toBeCloseTo(1.5, 3);
    expect(m.pp).toBeCloseTo(2, 3);
    expect(m.mean).toBeCloseTo(0.5, 4);
    expect(m.rms).toBeCloseTo(Math.sqrt(0.75), 4); // 0.86603
    expect(m.freq).toBeCloseTo(1000, 1);
    // Rising crossings at 1, 2, … 9 ms (the one at 10 ms is the window edge): 8 full periods.
    expect(m.periods).toBe(8);
  });

  it('pulse 0 → 2 V, 1 µs edges, 249 µs top, 1 ms period: mean 0.5, RMS 0.99933', () => {
    // mean = 2·(249 µs + 2·½·1 µs) / 1 ms = 0.5 V; RMS² = 4·(249 µs + 2·⅓·1 µs) / 1 ms.
    const m = measure(t, col('V(q)'), 0, n, 0, 10e-3)!;
    expect([m.min, m.max]).toEqual([0, 2]);
    expect(m.mean).toBeCloseTo(0.5, 5);
    expect(m.rms).toBeCloseTo(Math.sqrt((4 * (249e-6 + (2 / 3) * 1e-6)) / 1e-3), 5);
    expect(m.freq).toBeCloseTo(1000, 3);
  });

  it('a window of 2.5 periods of the sine (zoomed): still 1 kHz from 2 crossings', () => {
    const m = measure(t, col('V(s)'), 0, n, 0.2e-3, 2.7e-3)!;
    expect(m.periods).toBe(1);
    expect(m.freq).toBeCloseTo(1000, 1);
  });
});
