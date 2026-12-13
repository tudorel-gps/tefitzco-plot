// Measurements of one line over a window of its x axis, on the full data.
//
// LTspice's time step is not constant (it shrinks around edges), so the
// mean and RMS are integrals over x (trapezoidal rule between neighbouring
// points), never plain averages of the points: a plain average would weigh
// the edges of a square wave far too much. The window ends are interpolated,
// so the result does not depend on where the simulated points happen to be.

import { interpAt } from './interp';

export interface Measurement {
  /** The window actually measured (the data may start or end inside it). */
  from: number;
  to: number;
  min: number;
  max: number;
  /** max − min. */
  pp: number;
  /** (1 / span) ∫ y dx. */
  mean: number;
  /** √((1 / span) ∫ y² dx), with y linear between points. */
  rms: number;
  /** Repetition frequency from rising crossings of the mid level, NaN when fewer than two. */
  freq: number;
  /** How many full periods the frequency comes from. */
  periods: number;
}

/**
 * Measure y over x in [x0, x1] for points [start, end) of increasing x.
 * Returns undefined when the window holds no data.
 */
export function measure(
  x: ArrayLike<number>,
  y: ArrayLike<number>,
  start: number,
  end: number,
  x0: number,
  x1: number,
): Measurement | undefined {
  if (end - start < 2) return undefined;
  const a = Math.max(x0, x[start]);
  const b = Math.min(x1, x[end - 1]);
  if (!(b > a)) return undefined;
  // The window as a list of (x, y): interpolated ends and the points between.
  const xs: number[] = [a];
  const ys: number[] = [interpAt(x, y, start, end, a)];
  for (let i = start; i < end; i++) {
    if (x[i] > a && x[i] < b) {
      xs.push(x[i]);
      ys.push(y[i]);
    }
  }
  xs.push(b);
  ys.push(interpAt(x, y, start, end, b));

  let min = Infinity;
  let max = -Infinity;
  for (const v of ys) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  let s1 = 0;
  let s2 = 0;
  for (let i = 1; i < xs.length; i++) {
    const h = xs[i] - xs[i - 1];
    const p = ys[i - 1];
    const q = ys[i];
    s1 += (h * (p + q)) / 2;
    // Exact ∫ y² for y linear on the segment.
    s2 += (h * (p * p + p * q + q * q)) / 3;
  }
  const span = b - a;
  const { freq, periods } = frequency(xs, ys, min, max);
  return { from: a, to: b, min, max, pp: max - min, mean: s1 / span, rms: Math.sqrt(Math.max(0, s2 / span)), freq, periods };
}

/**
 * Frequency from the rising crossings of the middle level (min + max) / 2,
 * with hysteresis of 10 % of peak-to-peak so noise near the level does not
 * count twice: (crossings − 1) / (time from first to last crossing).
 */
function frequency(xs: number[], ys: number[], min: number, max: number): { freq: number; periods: number } {
  const pp = max - min;
  if (!(pp > 0)) return { freq: Number.NaN, periods: 0 };
  const mid = (min + max) / 2;
  const low = mid - 0.1 * pp;
  let armed = false;
  const times: number[] = [];
  for (let i = 0; i < ys.length; i++) {
    if (ys[i] <= low) armed = true;
    if (armed && i > 0 && ys[i - 1] < mid && ys[i] >= mid) {
      const t = (mid - ys[i - 1]) / (ys[i] - ys[i - 1]);
      times.push(xs[i - 1] + t * (xs[i] - xs[i - 1]));
      armed = false;
    }
  }
  if (times.length < 2) return { freq: Number.NaN, periods: 0 };
  const n = times.length - 1;
  return { freq: n / (times[n] - times[0]), periods: n };
}
