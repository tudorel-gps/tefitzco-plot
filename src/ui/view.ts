// From a parsed file and the person's choices to the panels of a figure.
// Pure functions: no DOM, tested on the real sample files.

import { PALETTE, type Series } from '../plot/chart';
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

export interface ViewState {
  mode: Mode;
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
  return { mode: modes[0] ?? 'stack', panels: [sel], active: 0, xVar };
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
  if (s.panels.length === 1) s.panels[0] = [];
  else s.panels.splice(s.active, 1);
  s.active = Math.min(s.active, s.panels.length - 1);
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
  series: Series[];
  yTitle: string;
  yUnit: string;
}

export interface FigureModel {
  panels: PanelModel[];
  xLog: boolean;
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
  const lines = (signals: number[], what: 'value' | 'mag' | 'phase'): Series[] => {
    const out: Series[] = [];
    signals.forEach((v, si) => {
      const y = values(v, what);
      d.runs.forEach((r, k) => {
        const color = PALETTE[(stepped ? k + si * d.runs.length : si) % PALETTE.length];
        const name = d.variables[v].name;
        out.push({ label: stepped ? `${name} ${r.label ?? words.runLabel(k + 1)}` : name, color, x, y, start: r.start, end: r.end });
      });
    });
    return out;
  };

  const panels: PanelModel[] = [];
  for (const signals of s.panels) {
    if (signals.length === 0) continue;
    const names = join(signals.map((v) => d.variables[v].name));
    if (s.mode === 'bode') {
      panels.push({ series: lines(signals, 'mag'), yTitle: `${names} ${words.magnitude}`, yUnit: 'dB' });
      panels.push({ series: lines(signals, 'phase'), yTitle: `${names} ${words.phase}`, yUnit: '°' });
    } else {
      const units = new Set(signals.map((v) => d.variables[v].unit));
      panels.push({ series: lines(signals, 'value'), yTitle: names, yUnit: units.size === 1 ? [...units][0] : '' });
    }
  }
  return {
    panels,
    xLog: s.mode === 'bode' && d.re[0][0] > 0,
    xy: s.mode === 'xy',
    xTitle: d.variables[xVar].name,
    xUnit: d.variables[xVar].unit,
  };
}
