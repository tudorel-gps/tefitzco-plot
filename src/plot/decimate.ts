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
): XY {
  const outX: number[] = [];
  const outY: number[] = [];
  const seen = new Set<number>();
  // Pixels are folded into 2^26 cells; a pair of cells into one exact integer (< 2^52).
  const cell = (px: number, py: number) => ((Math.round(px) & 0x1fff) << 13) | (Math.round(py) & 0x1fff);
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
    const c = cell(px, py);
    if (prev < 0) {
      prev = i;
      prevCell = c;
      continue;
    }
    if (c === prevCell) continue;
    const key = Math.min(c, prevCell) * 0x4000000 + Math.max(c, prevCell);
    if (seen.has(key)) {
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
  }
  // A curve that never leaves one pixel is still a dot.
  if (outX.length === 0 && prev >= 0) {
    outX.push(x[prev]);
    outY.push(y[prev]);
  }
  return { x: Float64Array.from(outX), y: Float64Array.from(outY) };
}
