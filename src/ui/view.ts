// From a parsed file and the person's choices to the panels of a figure.
// Pure functions: no DOM, tested on the real sample files.

import { DASHES, PALETTE, runColors, type LegendItem, type LegendPlace, type Series } from '../plot/chart';
import { cutoffs, margins, type CutoffResult, type MarginResult } from '../analysis/bode';
import { interpAt } from '../analysis/interp';
import { measure, type Measurement } from '../analysis/measure';
import { magDb, unwrapPhaseDeg, type RawData } from '../raw/parse';

/** What a file is shown as. */
export type PlotKind = 'time' | 'freq' | 'sweep' | 'table';

export function plotKind(d: RawData): PlotKind {
  if (d.numPoints <= 1 || d.analysis === 'op') return 'table';
  if (d.complex || d.analysis === 'ac' || d.analysis === 'noise') return 'freq';
  if (d.analysis === 'tran') return 'time';
  return 'sweep';
}

/**
 * How the figure is drawn:
 * - stack: one or more plots over the sweep axis (time, DC source), stacked
 *   with a shared x axis, each with its own y axis;
 * - bode: for complex data, each plot becomes a magnitude (dB) and a phase
 *   (°) plot over a logarithmic frequency axis;
 * - xy: the same stacked plots, but over another signal chosen as x.
 */
export type Mode = 'stack' | 'bode' | 'xy';

export function modesFor(d: RawData): Mode[] {
  const k = plotKind(d);
  if (k === 'table') return [];
  if (k === 'freq') return ['bode'];
  return ['stack', 'xy'];
}

/** One axis: automatic range (null) or a manual one, and linear or log. */
export interface AxisSetting {
  range: [number, number] | null;
  log: boolean;
}

export interface ViewState {
  mode: Mode;
  /** The shared x axis (zoom sets its range). */
  xAxis: AxisSetting;
  /** y axes, by panel key: "0", "1", ... ("0:mag" and "0:phase" in Bode mode). */
  yAxes: Record<string, AxisSetting>;
  grid: boolean;
  minorGrid: boolean;
  /** .step runs not drawn (indexes into RawData.runs); at least one stays shown. */
  hiddenRuns: number[];
  legend: LegendPlace;
  /**
   * Cursors A and B, as values of the sweep variable (time, frequency, DC
   * source), also in X-Y mode, where they mark a point of each curve.
   */
  cursors: [number | null, number | null];
  /** The signals of each plot, as variable indexes. */
  panels: number[][];
  /** The plot the signal list edits. */
  active: number;
  /** The variable used as x in X-Y mode. */
  xVar: number;
}

export const MAX_PANELS = 6;

/** Signals that can be plotted: every variable but the sweep axis (all of them for a table). */
export function signalIndexes(d: RawData): number[] {
  const from = plotKind(d) === 'table' ? 0 : 1;
  return d.variables.map((_, i) => i).filter((i) => i >= from);
}

/** First selection: V(out) if there is one, else the first voltage, else the first signal. */
export function defaultSelection(d: RawData): number[] {
  const idx = signalIndexes(d);
  const byName = idx.find((i) => d.variables[i].name.toLowerCase() === 'v(out)');
  if (byName !== undefined) return [byName];
  const volt = idx.find((i) => d.variables[i].type === 'voltage');
  return [volt ?? idx[0]].filter((i) => i !== undefined);
}

export function initialState(d: RawData): ViewState {
  const modes = modesFor(d);
  const sel = plotKind(d) === 'table' ? signalIndexes(d) : defaultSelection(d);
  // X-Y default: the first signal that is not plotted (e.g. V(in) against V(out)).
  const xVar = signalIndexes(d).find((i) => !sel.includes(i)) ?? 0;
  const mode = modes[0] ?? 'stack';
  return {
    mode,
    xAxis: { range: null, log: mode === 'bode' },
    yAxes: {},
    grid: true,
    minorGrid: true,
    hiddenRuns: [],
    legend: 'auto',
    cursors: [null, null],
    panels: [sel],
    active: 0,
    xVar,
  };
}

/** Change the view mode; the x axis starts again automatic (and log for Bode). */
export function setMode(s: ViewState, mode: Mode): void {
  s.mode = mode;
  s.xAxis = { range: null, log: mode === 'bode' };
  s.yAxes = {};
}

/** Change the X-Y x signal; its range starts again automatic. */
export function setXVar(s: ViewState, v: number): void {
  s.xVar = v;
  s.xAxis = { range: null, log: false };
}

/** The setting of a y axis (automatic and linear until changed). */
export function yAxisOf(s: ViewState, key: string): AxisSetting {
  return (s.yAxes[key] ??= { range: null, log: false });
}

/** Units for which a log axis makes no sense (they are logarithms or angles already). */
export function logAllowed(unit: string): boolean {
  return unit !== 'dB' && unit !== '°';
}

/** Add an empty plot below the others and make it active; false at the limit. */
export function addPanel(s: ViewState): boolean {
  if (s.panels.length >= MAX_PANELS) return false;
  s.panels.push([]);
  s.active = s.panels.length - 1;
  return true;
}

/** Remove the active plot (the last one left is emptied instead). */
export function removePanel(s: ViewState): void {
  const gone = s.active;
  if (s.panels.length === 1) {
    s.panels[0] = [];
    return;
  }
  s.panels.splice(gone, 1);
  s.active = Math.min(s.active, s.panels.length - 1);
  // Keep each y-axis setting with its plot: "3:mag" becomes "2:mag" when plot 1 goes.
  const next: Record<string, AxisSetting> = {};
  for (const [key, v] of Object.entries(s.yAxes)) {
    const [n, part] = key.split(':');
    const k = Number(n);
    if (k === gone) continue;
    next[[k > gone ? k - 1 : k, part].filter((x) => x !== undefined).join(':')] = v;
  }
  s.yAxes = next;
}

/** Tick or untick a signal in the active plot, keeping the order of the file. */
export function toggleSignal(s: ViewState, v: number, on: boolean): void {
  const p = s.panels[s.active].filter((i) => i !== v);
  if (on) p.push(v);
  s.panels[s.active] = p.sort((a, b) => a - b);
}

/** Case-insensitive substring filter of the signal list. */
export function filterSignals(d: RawData, indexes: number[], query: string): number[] {
  const q = query.trim().toLowerCase();
  if (!q) return indexes;
  return indexes.filter((i) => d.variables[i].name.toLowerCase().includes(q));
}

/** The magnitude in dB of a complex variable (the real values otherwise). */
export function magnitudeDb(d: RawData, v: number): ArrayLike<number> {
  if (!d.complex || !d.im) return d.re[v];
  const re = d.re[v];
  const im = d.im[v];
  const out = new Float64Array(re.length);
  for (let i = 0; i < re.length; i++) out[i] = magDb(re[i], im[i]);
  return out;
}

/** Continuous phase in degrees of a complex variable, unwrapped run by run. */
export function phaseDegUnwrapped(d: RawData, v: number): Float64Array {
  const out = new Float64Array(d.numPoints);
  if (!d.complex || !d.im) return out;
  for (const r of d.runs) unwrapPhaseDeg(d.re[v], d.im[v], r.start, r.end, out);
  return out;
}

export interface PanelModel {
  /** Key of its y-axis setting in ViewState.yAxes. */
  key: string;
  /** In Bode mode: which half of the pair this plot is. */
  part?: 'mag' | 'phase';
  /** Legend entries when they are not simply one per line (see chart.legendItems). */
  legend?: LegendItem[];
  series: Series[];
  yTitle: string;
  yUnit: string;
  yRange: [number, number] | null;
  yLog: boolean;
}

export interface FigureModel {
  /** The sweep variable cursors are placed on, and whether to interpolate it in log10 (frequency). */
  paramName: string;
  paramUnit: string;
  paramLog: boolean;
  panels: PanelModel[];
  xLog: boolean;
  xRange: [number, number] | null;
  grid: boolean;
  minorGrid: boolean;
  legend: LegendPlace;
  /** x values are not ordered (X-Y): draw with pixel dedupe, not min/max. */
  xy: boolean;
  xTitle: string;
  xUnit: string;
}

export interface FigureWords {
  runLabel: (n: number) => string;
  magnitude: string;
  phase: string;
}

const join = (names: string[]) => (names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')}, …`);

/**
 * The figure for the current state. Empty plots are left out. Colours: per
 * signal (in its plot) when there is one run; per run when the file is
 * stepped, so a run has the same colour everywhere. In Bode mode a signal
 * has the same colour in its magnitude and its phase plot.
 */
export function buildFigure(d: RawData, s: ViewState, words: FigureWords): FigureModel {
  const stepped = d.runs.length > 1;
  const x = s.mode === 'xy' ? d.re[s.xVar] : d.re[0];
  const xVar = s.mode === 'xy' ? s.xVar : 0;
  const cache = new Map<string, ArrayLike<number>>();
  const values = (v: number, what: 'value' | 'mag' | 'phase') => {
    const key = `${what}:${v}`;
    if (!cache.has(key)) {
      cache.set(key, what === 'value' ? d.re[v] : what === 'mag' ? magnitudeDb(d, v) : phaseDegUnwrapped(d, v));
    }
    return cache.get(key)!;
  };
  // With .step, a run has the same colour in every plot and the signals of
  // one plot differ by dash; without, each signal of a plot has its colour.
  const colors = runColors(d.runs.length);
  const hidden = new Set(s.hiddenRuns);
  const runLabel = (k: number) => d.runs[k].label ?? words.runLabel(k + 1);
  const lines = (signals: number[], what: 'value' | 'mag' | 'phase'): Series[] => {
    const out: Series[] = [];
    signals.forEach((v, si) => {
      const y = values(v, what);
      const name = d.variables[v].name;
      d.runs.forEach((r, k) => {
        if (stepped && hidden.has(k)) return;
        const color = stepped ? colors[k] : PALETTE[si % PALETTE.length];
        const dash = stepped ? (signals.length > 1 ? DASHES[si % DASHES.length] : null) : DASHES[Math.floor(si / PALETTE.length) % DASHES.length];
        out.push({ label: stepped ? `${name} ${runLabel(k)}` : name, color, dash, x, y, start: r.start, end: r.end, param: d.re[0] });
      });
    });
    return out;
  };
  /** With .step and several signals, the legend lists signals (dash) and runs (colour) apart. */
  const legendOf = (signals: number[]): LegendItem[] | undefined => {
    if (!stepped || signals.length < 2) return undefined;
    return [
      ...signals.map((v, si) => ({ label: d.variables[v].name, color: '#333333', dash: DASHES[si % DASHES.length] })),
      ...d.runs.flatMap((_, k) => (hidden.has(k) ? [] : [{ label: runLabel(k), color: colors[k] }])),
    ];
  };

  const panels: PanelModel[] = [];
  const panel = (key: string, series: Series[], yTitle: string, yUnit: string, part?: 'mag' | 'phase', legend?: LegendItem[]): PanelModel => {
    const a = s.yAxes[key] ?? { range: null, log: false };
    return { key, part, series, yTitle, yUnit, yRange: a.range, yLog: a.log && logAllowed(yUnit) && hasPositive(series, 'y'), legend };
  };
  s.panels.forEach((signals, k) => {
    if (signals.length === 0) return;
    const names = join(signals.map((v) => d.variables[v].name));
    if (s.mode === 'bode') {
      panels.push(panel(`${k}:mag`, lines(signals, 'mag'), `${names} ${words.magnitude}`, 'dB', 'mag', legendOf(signals)));
      panels.push(panel(`${k}:phase`, lines(signals, 'phase'), `${names} ${words.phase}`, '°', 'phase', legendOf(signals)));
    } else {
      const units = new Set(signals.map((v) => d.variables[v].unit));
      panels.push(panel(String(k), lines(signals, 'value'), names, units.size === 1 ? [...units][0] : '', undefined, legendOf(signals)));
    }
  });
  const all = panels.flatMap((p) => p.series);
  return {
    paramName: d.variables[0].name,
    paramUnit: d.variables[0].unit,
    paramLog: s.mode === 'bode',
    panels,
    xLog: s.xAxis.log && hasPositive(all, 'x'),
    xRange: s.xAxis.range,
    grid: s.grid,
    minorGrid: s.minorGrid,
    legend: s.legend,
    xy: s.mode === 'xy',
    xTitle: d.variables[xVar].name,
    xUnit: d.variables[xVar].unit,
  };
}

/** Does any drawn point have a positive x (or y)? A log axis needs one. */
export function hasPositive(series: Series[], axis: 'x' | 'y'): boolean {
  for (const sr of series) {
    const a = axis === 'x' ? sr.x : sr.y;
    for (let i = sr.start; i < sr.end; i++) if (a[i] > 0) return true;
  }
  return false;
}

/** A value of a series at a cursor (on its sweep variable), by interpolation on the full data. */
export function valueAt(sr: Series, c: number, logParam: boolean, what: 'x' | 'y' = 'y'): number {
  const p = sr.param ?? sr.x;
  return interpAt(p, what === 'y' ? sr.y : sr.x, sr.start, sr.end, c, logParam);
}

export interface ReadoutRow {
  label: string;
  unit: string;
  color: string;
  a: number;
  b: number;
  /** b − a (NaN when a cursor is missing). */
  delta: number;
}

export interface Readout {
  /** The sweep variable at A and B, Δ, and 1/Δ when it is a time (a frequency, in Hz). */
  param: { name: string; unit: string; a: number; b: number; delta: number; inverse: number };
  rows: ReadoutRow[];
}

/**
 * What the cursors read: the sweep variable at A and B, and every plotted
 * line there (X-Y: also the x signal). NaN where a cursor is not placed or
 * lies outside a line's run.
 */
export function readout(f: FigureModel, s: ViewState, words: { x: string; magnitude: string; phase: string }): Readout {
  const [ca, cb] = s.cursors;
  const at = (sr: Series, c: number | null, what: 'x' | 'y' = 'y') => (c === null ? Number.NaN : valueAt(sr, c, f.paramLog, what));
  const a = ca ?? Number.NaN;
  const b = cb ?? Number.NaN;
  const delta = b - a;
  const rows: ReadoutRow[] = [];
  const push = (label: string, unit: string, color: string, va: number, vb: number) =>
    rows.push({ label, unit, color, a: va, b: vb, delta: vb - va });
  if (f.xy) {
    // The x signal at each cursor, once per run (first plot's lines carry the runs).
    const first = f.panels[0]?.series ?? [];
    const runs = new Map<string, Series>();
    for (const sr of first) runs.set(`${sr.start}`, sr);
    for (const sr of runs.values()) {
      const runText = sr.label.includes(' ') ? sr.label.slice(sr.label.indexOf(' ')) : '';
      push(`${words.x}: ${f.xTitle}${runText}`, f.xUnit, sr.color, at(sr, ca, 'x'), at(sr, cb, 'x'));
    }
  }
  for (const p of f.panels) {
    const part = p.part === 'mag' ? ` (${words.magnitude})` : p.part === 'phase' ? ` (${words.phase})` : '';
    for (const sr of p.series) push(sr.label + part, p.yUnit, sr.color, at(sr, ca), at(sr, cb));
  }
  return {
    param: { name: f.paramName, unit: f.paramUnit, a, b, delta, inverse: f.paramUnit === 's' ? 1 / Math.abs(delta) : Number.NaN },
    rows,
  };
}

export interface BodeLine {
  label: string;
  color: string;
  cut?: CutoffResult;
  margins: MarginResult;
}

/**
 * −3 dB points and stability margins of every line of the Bode plots
 * (magnitude and phase plots come in pairs with the same lines), computed
 * on the whole simulated range, not only what is zoomed in.
 */
export function bodeSummary(f: FigureModel): BodeLine[] {
  const out: BodeLine[] = [];
  f.panels.forEach((p, k) => {
    if (p.part !== 'mag') return;
    const phase = f.panels[k + 1];
    p.series.forEach((sr, i) => {
      const ph = phase?.series[i];
      const fr = sr.param ?? sr.x;
      out.push({
        label: sr.label,
        color: sr.color,
        cut: cutoffs(fr, sr.y, sr.start, sr.end),
        margins: ph ? margins(fr, sr.y, ph.y, sr.start, sr.end) : {},
      });
    });
  });
  return out;
}

export interface MeasureRow {
  label: string;
  unit: string;
  color: string;
  m: Measurement;
  /**
   * Mean, RMS and frequency are only given over time (transient). Over a
   * frequency axis (dB, degrees) or a DC sweep they would not mean anything,
   * so only min, max and p-p are.
   */
  overTime: boolean;
}

/**
 * Measurements of every plotted line over the visible x range [x0, x1]
 * (stacked and Bode plots), or over the whole run in X-Y, where the visible
 * window is in the x signal, not in time. Each .step run separately.
 */
export function measurements(f: FigureModel, x0: number, x1: number, words: { magnitude: string; phase: string }): MeasureRow[] {
  const overTime = f.paramUnit === 's';
  const rows: MeasureRow[] = [];
  for (const p of f.panels) {
    const part = p.part === 'mag' ? ` (${words.magnitude})` : p.part === 'phase' ? ` (${words.phase})` : '';
    for (const sr of p.series) {
      const along = sr.param ?? sr.x;
      const m = f.xy ? measure(along, sr.y, sr.start, sr.end, -Infinity, Infinity) : measure(along, sr.y, sr.start, sr.end, x0, x1);
      if (m) rows.push({ label: sr.label + part, unit: p.yUnit, color: sr.color, m, overTime });
    }
  }
  return rows;
}

/**
 * Show or hide .step run k. The last shown run cannot be hidden (an empty
 * plot helps no one): returns false then.
 */
export function toggleRun(s: ViewState, k: number, show: boolean, runs: number): boolean {
  const hidden = new Set(s.hiddenRuns);
  if (show) hidden.delete(k);
  else {
    if (hidden.size >= runs - 1 && !hidden.has(k)) return false;
    hidden.add(k);
  }
  s.hiddenRuns = [...hidden].sort((a, b) => a - b);
  return true;
}
