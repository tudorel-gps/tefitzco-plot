// Numbers read from a Bode plot: the −3 dB points and the stability margins.
// All on the full data, interpolated in log10(frequency).

import { crossings, interpAt } from './interp';

/** 20·log10(1/√2): half power. Written out, not rounded to 3. */
export const HALF_POWER_DB = 20 * Math.log10(Math.SQRT1_2); // −3.0103 dB

export interface CutoffResult {
  /** The reference: the highest gain in the run (dB) and where it is. */
  maxDb: number;
  maxFreq: number;
  /** Where the gain falls 3.01 dB below the maximum: below and above it. */
  lower?: number;
  upper?: number;
}

/**
 * The −3 dB points relative to the maximum gain: the nearest crossing below
 * the peak frequency (high-pass and band-pass) and above it (low-pass and
 * band-pass). Either is missing when the gain does not fall that far inside
 * the simulated range.
 */
export function cutoffs(f: ArrayLike<number>, db: ArrayLike<number>, start: number, end: number): CutoffResult | undefined {
  let iMax = -1;
  for (let i = start; i < end; i++) if (Number.isFinite(db[i]) && (iMax < 0 || db[i] > db[iMax])) iMax = i;
  if (iMax < 0) return undefined;
  const level = db[iMax] + HALF_POWER_DB;
  const below = crossings(f, db, start, iMax + 1, level, true, 1); // rising towards the peak
  const above = crossings(f, db, iMax, end, level, true, -1); // falling after it
  return { maxDb: db[iMax], maxFreq: f[iMax], lower: below.at(-1), upper: above[0] };
}

export interface MarginResult {
  /** Where |T| = 0 dB (first crossing from above), and the phase margin there: 180° + ∠T. */
  gainCrossover?: number;
  phaseMargin?: number;
  /** Where ∠T = −180° (modulo 360°), first one, and the gain margin there: −|T| in dB. */
  phaseCrossover?: number;
  gainMargin?: number;
}

/** Wrap an angle in degrees into (−180, 180]. */
export function wrapDeg(a: number): number {
  const r = ((((a + 180) % 360) + 360) % 360) - 180;
  return r === -180 ? 180 : r;
}

/**
 * Gain and phase margins of a loop gain T(f), from its magnitude (dB) and
 * unwrapped phase (°). Only meaningful when the plotted signal IS a loop
 * gain; the page says so. Missing values: no crossing in the range.
 */
export function margins(f: ArrayLike<number>, db: ArrayLike<number>, phase: ArrayLike<number>, start: number, end: number): MarginResult {
  const out: MarginResult = {};
  const fc = crossings(f, db, start, end, 0, true, -1)[0];
  if (fc !== undefined) {
    out.gainCrossover = fc;
    out.phaseMargin = wrapDeg(180 + interpAt(f, phase, start, end, fc, true));
  }
  // The phase crosses −180° + k·360° for some whole k: look at every odd multiple of 180° in range.
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = start; i < end; i++) {
    if (phase[i] < lo) lo = phase[i];
    if (phase[i] > hi) hi = phase[i];
  }
  let first: number | undefined;
  for (let k = Math.ceil((lo + 180) / 360); k <= Math.floor((hi + 180) / 360); k++) {
    const c = crossings(f, phase, start, end, -180 + 360 * k, true, 0)[0];
    if (c !== undefined && (first === undefined || c < first)) first = c;
  }
  if (first !== undefined) {
    out.phaseCrossover = first;
    out.gainMargin = -interpAt(f, db, start, end, first, true);
  }
  return out;
}
