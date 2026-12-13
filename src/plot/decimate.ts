// Min/max decimation: at most four points per pixel column (the first, the
// lowest, the highest and the last), in their original order. A line drawn
// through them looks the same as one through every point, peaks included,
// while 1M points become a few thousand. Only for drawing: measurements and
// cursors use the full data.

export interface XY {
  x: Float64Array;
  y: Float64Array;
}

/**
 * Decimate points [start, end) of (x, y) for drawing `columns` pixel columns
 * wide. `toPx` maps x to a column (handles log axes).
 * x must be increasing. (Clipping to a zoomed range comes with zooming.)
 */
export function minMaxDecimate(
  x: ArrayLike<number>,
  y: ArrayLike<number>,
  start: number,
  end: number,
  columns: number,
  toPx: (x: number) => number,
): XY {
  const outX: number[] = [];
  const outY: number[] = [];
  const push = (i: number) => {
    outX.push(x[i]);
    outY.push(y[i]);
  };
  const cols = Math.max(1, Math.floor(columns));
  // Few points: nothing to gain.
  if (end - start <= 4 * cols) {
    for (let i = start; i < end; i++) push(i);
    return { x: Float64Array.from(outX), y: Float64Array.from(outY) };
  }
  let col = Number.NaN;
  let iFirst = -1;
  let iMin = -1;
  let iMax = -1;
  let iLast = -1;
  const flush = () => {
    if (iFirst < 0) return;
    const idx = [iFirst, iMin, iMax, iLast].sort((a, b) => a - b);
    let prev = -1;
    for (const i of idx) {
      if (i !== prev) push(i);
      prev = i;
    }
  };
  for (let i = start; i < end; i++) {
    const yi = y[i];
    if (Number.isNaN(yi)) continue;
    const c = Math.floor(toPx(x[i]));
    if (c !== col) {
      flush();
      col = c;
      iFirst = iMin = iMax = iLast = i;
      continue;
    }
    if (yi < y[iMin]) iMin = i;
    if (yi > y[iMax]) iMax = i;
    iLast = i;
  }
  flush();
  return { x: Float64Array.from(outX), y: Float64Array.from(outY) };
}

/**
 * Decimation for X-Y plots, where x is not ordered and a curve can pass over
 * itself thousands of times (an ellipse traced once per period). Points are
 * snapped to pixels; a segment between two pixels is kept only the first
 * time it appears (in either direction). Gaps between kept segments are
 * marked by a NaN point, where the line is lifted. The drawing is the same
 * to the pixel, but a curve traced 1000 times costs about one trace.
 * `toPx` maps a point to pixel coordinates.
 */
export function pixelDedupe(
  x: ArrayLike<number>,
  y: ArrayLike<number>,
  start: number,
  end: number,
  toPx: (x: number, y: number) => [number, number],
  /** The visible pixel box; segments wholly on one side of it are skipped. */
  box: { x0: number; y0: number; x1: number; y1: number } = { x0: -Infinity, y0: -Infinity, x1: Infinity, y1: Infinity },
): XY {
  const outX: number[] = [];
  const outY: number[] = [];
  const seen = new Set<number>();
  // A pixel becomes one of 2^26 cells (coordinates clamped to ±4096, far
  // beyond any plot, so visible segments never share a key with others);
  // a pair of cells becomes one exact integer (< 2^52).
  const clampPx = (v: number) => Math.max(-4096, Math.min(4095, Math.round(v))) + 4096;
  const cell = (px: number, py: number) => (clampPx(px) << 13) | clampPx(py);
  // Which side of the box a pixel is on (bit flags, 0 inside).
  const side = (px: number, py: number) =>
    (px < box.x0 ? 1 : 0) | (px > box.x1 ? 2 : 0) | (py < box.y0 ? 4 : 0) | (py > box.y1 ? 8 : 0);
  let prevSide = 0;
  let prev = -1;
  let prevCell = -1;
  let pen = false;
  for (let i = start; i < end; i++) {
    if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) {
      prev = -1;
      pen = false;
      continue;
    }
    const [px, py] = toPx(x[i], y[i]);
    if (!Number.isFinite(px) || !Number.isFinite(py)) {
      // Not drawable (e.g. y ≤ 0 on a log axis): lift the pen.
      prev = -1;
      pen = false;
      continue;
    }
    const c = cell(px, py);
    const sd = side(px, py);
    if (prev < 0) {
      prev = i;
      prevCell = c;
      prevSide = sd;
      continue;
    }
    if (c === prevCell) continue;
    const key = Math.min(c, prevCell) * 0x4000000 + Math.max(c, prevCell);
    if ((sd & prevSide) !== 0 || seen.has(key)) {
      pen = false;
    } else {
      seen.add(key);
      if (!pen) {
        if (outX.length) {
          outX.push(Number.NaN);
          outY.push(Number.NaN);
        }
        outX.push(x[prev]);
        outY.push(y[prev]);
      }
      outX.push(x[i]);
      outY.push(y[i]);
      pen = true;
    }
    prev = i;
    prevCell = c;
    prevSide = sd;
  }
  // A curve that never leaves one pixel is still a dot.
  if (outX.length === 0 && prev >= 0) {
    outX.push(x[prev]);
    outY.push(y[prev]);
  }
  return { x: Float64Array.from(outX), y: Float64Array.from(outY) };
}

/**
 * Indexes [i0, i1) of the points of [start, end) to draw for the visible x
 * range [x0, x1], on increasing x: the points inside plus one on each side,
 * so the line runs to the frame. Binary search: fast on a million points.
 */
export function visibleIndexRange(x: ArrayLike<number>, start: number, end: number, x0: number, x1: number): [number, number] {
  const lower = (v: number) => {
    let lo = start;
    let hi = end;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (x[mid] < v) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const upper = (v: number) => {
    let lo = start;
    let hi = end;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (x[mid] <= v) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return [Math.max(start, lower(x0) - 1), Math.min(end, upper(x1) + 1)];
}
