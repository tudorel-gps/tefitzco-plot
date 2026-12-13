// Axis ticks and engineering (SI-prefix) number formatting.

export interface Ticks {
  /** Major tick values, inside [min, max]. */
  major: number[];
  /** Distance between linear major ticks (NaN on log axes). */
  step: number;
}

/** A "nice" step (1, 2 or 5 × 10^k) giving about `target` intervals over `span`. */
export function niceStep(span: number, target = 6): number {
  if (!(span > 0) || !Number.isFinite(span)) return 1;
  const raw = span / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  const nice = m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10;
  return nice * p;
}

/** A step for an axis in degrees: 15°, 30°, 45°, 90° or 180° when the span allows it. */
export function degreeStep(span: number, target = 6): number {
  if (span < 60) return niceStep(span, target);
  const raw = span / target;
  return [15, 30, 45, 90, 180, 360].find((s) => s >= raw * 0.75) ?? niceStep(span, target);
}

/** Major ticks of a linear axis (with `step` given, that step is used). */
export function linearTicks(min: number, max: number, target = 6, fixedStep?: number): Ticks {
  const step = fixedStep ?? niceStep(max - min, target);
  const first = Math.ceil(min / step - 1e-9);
  const last = Math.floor(max / step + 1e-9);
  const major: number[] = [];
  for (let k = first; k <= last; k++) major.push(clean(k * step, step));
  return { major, step };
}

/** Decades inside [min, max] (min > 0). */
export function logTicks(min: number, max: number): Ticks {
  const major: number[] = [];
  for (let e = Math.ceil(Math.log10(min) - 1e-9); e <= Math.floor(Math.log10(max) + 1e-9); e++) major.push(10 ** e);
  return { major, step: Number.NaN };
}

/** Remove floating-point noise such as 0.30000000000000004 (and −0). */
function clean(v: number, step: number): number {
  const digits = Math.max(0, -Math.floor(Math.log10(step)) + 2);
  const r = Number(v.toFixed(Math.min(digits, 20)));
  return r === 0 ? 0 : r;
}

const PREFIXES: Record<number, string> = {
  [-15]: 'f',
  [-12]: 'p',
  [-9]: 'n',
  [-6]: 'µ',
  [-3]: 'm',
  0: '',
  3: 'k',
  6: 'M',
  9: 'G',
  12: 'T',
};

/** Engineering exponent (multiple of 3, from −15 to 12) suited to |v|. */
export function engExponent(v: number): number {
  const a = Math.abs(v);
  if (!(a > 0) || !Number.isFinite(a)) return 0;
  // 1e-3 * (1 - 1e-12) still counts as 1 m: allow for rounding.
  const e = Math.floor(Math.log10(a) / 3 + 1e-9) * 3;
  return Math.max(-15, Math.min(12, e));
}

export function prefixOf(exp: number): string {
  return PREFIXES[exp] ?? '';
}

/** Units that never take an SI prefix. */
const NO_PREFIX = new Set(['dB', '°', '%', '']);

export interface Format {
  /** Decimal separator: '.' (English) or ',' (Romanian). */
  decimal: string;
}

/** Text of a number: a real minus sign, the chosen decimal separator. */
export function numText(v: number, decimals: number, f: Format): string {
  const s = Math.abs(v).toFixed(Math.max(0, Math.min(decimals, 20)));
  const neg = v < 0 && Number(s) !== 0;
  return (neg ? '−' : '') + (f.decimal === '.' ? s : s.replace('.', f.decimal));
}

/**
 * How to label a linear axis: one SI prefix for the whole axis (shown in the
 * axis title, e.g. "time (ms)"), and the tick numbers scaled to it.
 */
export function linearAxisFormat(
  ticks: Ticks,
  unit: string,
  f: Format,
): { unitText: string; labels: string[] } {
  const usePrefix = !NO_PREFIX.has(unit);
  const maxAbs = Math.max(...ticks.major.map(Math.abs), 0);
  const exp = usePrefix ? engExponent(maxAbs) : 0;
  const scale = 10 ** exp;
  const step = ticks.step / scale;
  const decimals = step > 0 ? Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) : 0;
  return {
    unitText: usePrefix ? prefixOf(exp) + unit : unit,
    labels: ticks.major.map((v) => numText(v / scale, decimals, f)),
  };
}

/**
 * One value with its own prefix and unit, e.g. 0.0031606 V → "3.161 mV".
 * `digits` is the number of significant digits.
 */
export function formatSI(v: number, unit: string, f: Format, digits = 4): string {
  if (!Number.isFinite(v)) return String(v);
  const usePrefix = !NO_PREFIX.has(unit);
  let exp = usePrefix ? engExponent(v) : 0;
  let m = v / 10 ** exp;
  // Decimals for `digits` significant digits, counted after rounding
  // (0.99996 rounds to 1.000, not 1.0000).
  const dec = (x: number) => (x === 0 ? digits - 1 : Math.max(0, digits - 1 - Math.floor(Math.log10(Math.abs(x)))));
  const decimalsFor = (x: number) => dec(Number(x.toFixed(dec(x))));
  let decimals = decimalsFor(m);
  // Rounding can carry to 1000 (999.96 m → 1000 m): move to the next prefix.
  if (usePrefix && Math.abs(Number(m.toFixed(decimals))) >= 1000 && exp < 12) {
    exp += 3;
    m = v / 10 ** exp;
    decimals = decimalsFor(m);
  }
  const unitText = usePrefix ? prefixOf(exp) + unit : unit;
  return numText(m, decimals, f) + (unitText ? ` ${unitText}` : '');
}

/** Short label for a log-axis tick: 1, 10, 100, 1k, 10k, 1M... (unit in the axis title). */
export function logTickLabel(v: number, f: Format): string {
  const exp = engExponent(v);
  const m = v / 10 ** exp;
  return numText(m, 0, f) + prefixOf(exp);
}
