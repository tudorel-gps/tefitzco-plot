// From a parsed file and the chosen signals to the lines of a plot.
// Pure functions: no DOM, tested on the real sample files.

import { PALETTE, type Series } from '../plot/chart';
import { magDb, type RawData } from '../raw/parse';

/** What a file is shown as. Bode (with phase), X-Y and stacked plots come in later stages. */
export type PlotKind = 'time' | 'freq' | 'sweep' | 'table';

export function plotKind(d: RawData): PlotKind {
  if (d.numPoints <= 1 || d.analysis === 'op') return 'table';
  if (d.complex || d.analysis === 'ac' || d.analysis === 'noise') return 'freq';
  if (d.analysis === 'tran') return 'time';
  return 'sweep';
}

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

/** Case-insensitive substring filter of the signal list. */
export function filterSignals(d: RawData, indexes: number[], query: string): number[] {
  const q = query.trim().toLowerCase();
  if (!q) return indexes;
  return indexes.filter((i) => d.variables[i].name.toLowerCase().includes(q));
}

/** The y values to draw for a variable: the real values, or the magnitude in dB for complex data. */
export function yValues(d: RawData, v: number): ArrayLike<number> {
  if (!d.complex || !d.im) return d.re[v];
  const re = d.re[v];
  const im = d.im[v];
  const out = new Float64Array(re.length);
  for (let i = 0; i < re.length; i++) out[i] = magDb(re[i], im[i]);
  return out;
}

export interface PlotModel {
  series: Series[];
  xLog: boolean;
  xTitle: string;
  xUnit: string;
  yTitle: string;
  yUnit: string;
}

/**
 * Lines for the selected variables. One line per variable and per .step
 * run. Colours: per variable when there is one run; per run when there are
 * several (so a run has the same colour in every plot).
 */
export function buildPlot(d: RawData, selected: number[], runLabel: (k: number) => string): PlotModel {
  const kind = plotKind(d);
  const series: Series[] = [];
  const stepped = d.runs.length > 1;
  const x = d.re[0];
  selected.forEach((v, si) => {
    const y = yValues(d, v);
    d.runs.forEach((r, k) => {
      const color = PALETTE[(stepped ? k + si * d.runs.length : si) % PALETTE.length];
      const name = d.variables[v].name;
      const label = stepped ? `${name} ${r.label ?? runLabel(k + 1)}` : name;
      series.push({ label, color, x, y, start: r.start, end: r.end });
    });
  });
  const units = new Set(selected.map((v) => d.variables[v].unit));
  const yUnit = kind === 'freq' ? 'dB' : units.size === 1 ? [...units][0] : '';
  const names = selected.map((v) => d.variables[v].name);
  const yTitle = names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')}, …`;
  return {
    series,
    xLog: kind === 'freq' && x[0] > 0,
    xTitle: d.variables[0].name,
    xUnit: d.variables[0].unit,
    yTitle,
    yUnit,
  };
}
