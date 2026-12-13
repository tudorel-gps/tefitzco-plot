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
