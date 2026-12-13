// Reading values between the simulated points. Always on the full data (not
// the decimated drawing), so cursors and measurements are exact up to the
// linear interpolation between two neighbouring simulation points.

import { visibleIndexRange } from '../plot/decimate';

/**
 * y at xq on increasing x within [start, end), by linear interpolation
 * (in log10 x when `logX`, as on a Bode plot: straight lines there are what
 * the eye reads). NaN outside the data.
 */
export function interpAt(x: ArrayLike<number>, y: ArrayLike<number>, start: number, end: number, xq: number, logX = false): number {
  if (end - start < 1 || !(xq >= x[start] && xq <= x[end - 1])) return Number.NaN;
  // visibleIndexRange gives the points around xq (one on each side).
  const [i0, i1] = visibleIndexRange(x, start, end, xq, xq);
  let i = Math.max(i0, start);
  // Find the segment [i, i+1] containing xq.
  while (i + 1 < i1 && x[i + 1] < xq) i++;
  if (x[i] === xq || i + 1 >= end) return y[i];
  const a = x[i];
  const b = x[i + 1];
  if (b === a) return y[i];
  const t = logX ? (Math.log10(xq) - Math.log10(a)) / (Math.log10(b) - Math.log10(a)) : (xq - a) / (b - a);
  return y[i] + t * (y[i + 1] - y[i]);
}

/**
 * Every x in [start, end) where y crosses `level`, interpolated (in log10 x
 * when `logX`). `direction`: +1 rising only, −1 falling only, 0 both.
 */
export function crossings(
  x: ArrayLike<number>,
  y: ArrayLike<number>,
  start: number,
  end: number,
  level: number,
  logX = false,
  direction: -1 | 0 | 1 = 0,
): number[] {
  const out: number[] = [];
  for (let i = start + 1; i < end; i++) {
    const a = y[i - 1] - level;
    const b = y[i] - level;
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    const rising = a < 0 && b >= 0;
    const falling = a > 0 && b <= 0;
    if (!(rising && direction >= 0) && !(falling && direction <= 0)) continue;
    const t = a / (a - b);
    if (logX) {
      const la = Math.log10(x[i - 1]);
      out.push(10 ** (la + t * (Math.log10(x[i]) - la)));
    } else {
      out.push(x[i - 1] + t * (x[i] - x[i - 1]));
    }
  }
  return out;
}

/** Index of the point of [start, end) nearest to a pixel position (for X-Y cursors). */
export function nearestPoint(
  x: ArrayLike<number>,
  y: ArrayLike<number>,
  start: number,
  end: number,
  toPx: (x: number, y: number) => [number, number],
  px: number,
  py: number,
): { index: number; dist: number } {
  let best = -1;
  let bestD = Infinity;
  for (let i = start; i < end; i++) {
    const [qx, qy] = toPx(x[i], y[i]);
    const d = (qx - px) ** 2 + (qy - py) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}
