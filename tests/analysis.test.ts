/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HALF_POWER_DB, cutoffs, margins, wrapDeg } from '../src/analysis/bode';
import { crossings, interpAt, nearestPoint } from '../src/analysis/interp';
import { parseRaw } from '../src/raw/parse';
import { magnitudeDb, phaseDegUnwrapped } from '../src/ui/view';

const load = (name: string) => parseRaw(new Uint8Array(readFileSync(new URL(`../samples/${name}`, import.meta.url))));
const col = (d: ReturnType<typeof load>, name: string) => d.variables.findIndex((v) => v.name === name);

describe('interpolation', () => {
  const x = [0, 1, 2, 4];
  const y = [0, 10, 20, 0];
  it('linear between points, exact on points, NaN outside', () => {
    expect(interpAt(x, y, 0, 4, 0.5)).toBe(5);
    expect(interpAt(x, y, 0, 4, 2)).toBe(20);
    expect(interpAt(x, y, 0, 4, 3)).toBe(10);
    expect(interpAt(x, y, 0, 4, 4)).toBe(0);
    expect(interpAt(x, y, 0, 4, 5)).toBeNaN();
    expect(interpAt(x, y, 2, 4, 1)).toBeNaN(); // outside this run
  });
  it('in log x: halfway between 10 and 1000 is 100', () => {
    expect(interpAt([10, 1000], [0, 1], 0, 2, 100, true)).toBeCloseTo(0.5, 12);
  });
  it('crossings, rising and falling', () => {
    expect(crossings(x, y, 0, 4, 15)).toEqual([1.5, 2.5]);
    expect(crossings(x, y, 0, 4, 15, false, 1)).toEqual([1.5]);
    expect(crossings(x, y, 0, 4, 15, false, -1)).toEqual([2.5]);
  });
  it('nearest point in pixels', () => {
    expect(nearestPoint(x, y, 0, 4, (a, b) => [a * 10, b], 21, 19).index).toBe(2);
  });
  it('the RC charge at t = RC (real file, interpolated): 63.2 % of 5 V', () => {
    const d = load('rc_tran.raw');
    // 5·(1 − e^−1) = 3.16060 V
    expect(interpAt(d.re[0], d.re[col(d, 'V(out)')], 0, d.numPoints, 1e-3)).toBeCloseTo(3.1606, 3);
  });
});

describe('−3 dB points (real LTspice files)', () => {
  it('half power is 20·log10(1/√2) = −3.0103 dB', () => expect(HALF_POWER_DB).toBeCloseTo(-3.0103, 4));

  it('RC low-pass: one point, at fc = 1/(2π·1 kΩ·1 µF) = 159.155 Hz', () => {
    const d = load('rc_ac.raw');
    const v = col(d, 'V(out)');
    const r = cutoffs(d.re[0], magnitudeDb(d, v), 0, d.numPoints)!;
    expect(r.maxDb).toBeCloseTo(0, 3); // flat at low frequency
    expect(r.lower).toBeUndefined();
    expect(Math.abs(r.upper! / 159.155 - 1)).toBeLessThan(1e-3);
  });

  it('RLC band-pass: f1 = 983.63 Hz and f2 = 2575.18 Hz', () => {
    // f0 = 1/(2π√(10 mH·1 µF)) = 1591.55 Hz, B = R/(2πL) = 100/(2π·10 mH) = 1591.55 Hz,
    // f1,2 = √((B/2)² + f0²) ∓ B/2 = 983.63 and 2575.18 Hz; the peak is 0 dB at f0.
    const d = load('rlc_bandpass.raw');
    const v = col(d, 'V(out)');
    const r = cutoffs(d.re[0], magnitudeDb(d, v), 0, d.numPoints)!;
    expect(r.maxDb).toBeCloseTo(0, 2);
    expect(Math.abs(r.maxFreq / 1591.55 - 1)).toBeLessThan(0.012); // nearest simulated point (100/decade)
    expect(Math.abs(r.lower! / 983.63 - 1)).toBeLessThan(1e-3);
    expect(Math.abs(r.upper! / 2575.18 - 1)).toBeLessThan(1e-3);
  });
});

describe('stability margins (real LTspice file)', () => {
  // T(f) = 100 / ((1 + jf/1k)(1 + jf/10k)(1 + jf/100k)). Solving |T| = 1 and
  // ∠T = −180° from this formula (bisection, outside this code):
  // gain crossover 30 137 Hz, phase margin 3.486°; phase crossover 33 317 Hz,
  // gain margin 1.742 dB.
  it('loop3.raw', () => {
    const d = load('loop3.raw');
    const v = col(d, 'V(out)');
    const m = margins(d.re[0], magnitudeDb(d, v), phaseDegUnwrapped(d, v), 0, d.numPoints);
    expect(Math.abs(m.gainCrossover! / 30137 - 1)).toBeLessThan(2e-3);
    expect(m.phaseMargin!).toBeCloseTo(3.486, 1);
    expect(Math.abs(m.phaseCrossover! / 33317 - 1)).toBeLessThan(2e-3);
    expect(m.gainMargin!).toBeCloseTo(1.742, 2);
  });

  it('nothing to report when the curves never cross (RC low-pass: gain ≤ 0 dB, phase ≥ −90°)', () => {
    const d = load('rc_ac.raw');
    const v = col(d, 'V(out)');
    const m = margins(d.re[0], magnitudeDb(d, v), phaseDegUnwrapped(d, v), 0, d.numPoints);
    expect(m.phaseCrossover).toBeUndefined();
    expect(m.gainMargin).toBeUndefined();
  });

  it('angles wrap into (−180°, 180°]', () => {
    expect(wrapDeg(190)).toBe(-170);
    expect(wrapDeg(-180)).toBe(180);
    expect(wrapDeg(540)).toBe(180);
    expect(wrapDeg(3.5)).toBe(3.5);
  });
});
