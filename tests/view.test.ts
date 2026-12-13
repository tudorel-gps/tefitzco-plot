/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadFiles, transferables } from '../src/raw/protocol';
import { parseRaw } from '../src/raw/parse';
import {
  addPanel,
  buildFigure,
  defaultSelection,
  filterSignals,
  initialState,
  magnitudeDb,
  modesFor,
  phaseDegUnwrapped,
  plotKind,
  removePanel,
  signalIndexes,
  toggleSignal,
  MAX_PANELS,
  hasPositive,
  logAllowed,
  setMode,
  setXVar,
  yAxisOf,
} from '../src/ui/view';

const buf = (name: string) => {
  const b = readFileSync(new URL(`../samples/${name}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const load = (name: string) => parseRaw(new Uint8Array(buf(name)));
const words = { runLabel: (k: number) => `run ${k}`, magnitude: 'magnitude', phase: 'phase' };

describe('loadFiles (what the worker runs)', () => {
  it('parses and labels .step runs from the .log', () => {
    const r = loadFiles({ raw: buf('rc_step.raw'), log: buf('rc_step.log') });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.stepLabelsMatched).toBe(true);
    expect(r.data.runs.map((x) => x.label)).toEqual(['r=1000', 'r=2000', 'r=5000']);
    // One buffer per variable, each moved once.
    expect(transferables(r)).toHaveLength(6);
  });

  it('returns a code instead of throwing', () => {
    expect(loadFiles({ raw: buf('rc_tran.cir') })).toEqual({ ok: false, code: 'notRaw', detail: 'no "Binary:" or "Values:" line' });
    expect(loadFiles({ raw: new ArrayBuffer(0) })).toMatchObject({ ok: false, code: 'empty' });
  });

  it('a .log of another simulation is ignored', () => {
    const r = loadFiles({ raw: buf('rc_step.raw'), log: new TextEncoder().encode('.step r=1\n').buffer as ArrayBuffer });
    expect(r.ok && r.stepLabelsMatched).toBe(false);
  });
});

describe('plot model', () => {
  it('kinds of plot', () => {
    expect(plotKind(load('rc_tran.raw'))).toBe('time');
    expect(plotKind(load('rc_ac.raw'))).toBe('freq');
    expect(plotKind(load('divider_dc.raw'))).toBe('sweep');
    expect(plotKind(load('divider_op.raw'))).toBe('table');
  });

  it('signal list, default choice and search', () => {
    const d = load('rc_tran.raw');
    expect(signalIndexes(d)).toEqual([1, 2, 3, 4, 5]); // not the time axis
    expect(defaultSelection(d)).toEqual([2]); // V(out)
    expect(filterSignals(d, signalIndexes(d), ' i( ')).toEqual([3, 4, 5]);
    expect(filterSignals(d, signalIndexes(d), 'R1')).toEqual([4]);
    expect(filterSignals(d, signalIndexes(d), '')).toEqual([1, 2, 3, 4, 5]);
    expect(signalIndexes(load('divider_op.raw'))).toEqual([0, 1, 2, 3, 4]);
  });

  it('modes per kind of file', () => {
    expect(modesFor(load('rc_tran.raw'))).toEqual(['stack', 'xy']);
    expect(modesFor(load('divider_dc.raw'))).toEqual(['stack', 'xy']);
    expect(modesFor(load('rc_ac.raw'))).toEqual(['bode']);
    expect(modesFor(load('divider_op.raw'))).toEqual([]);
  });

  it('stacked plots: each its own signals and unit, one shared x', () => {
    const d = load('rc_tran.raw');
    const s = initialState(d);
    expect(s).toEqual({
      mode: 'stack',
      xAxis: { range: null, log: false },
      yAxes: {},
      grid: true,
      minorGrid: true,
      panels: [[2]],
      active: 0,
      xVar: 1,
    });
    toggleSignal(s, 1, true); // V(in) into plot 1
    expect(s.panels[0]).toEqual([1, 2]); // file order
    expect(addPanel(s)).toBe(true);
    toggleSignal(s, 4, true); // I(R1) into plot 2
    const f = buildFigure(d, s, words);
    expect(f).toMatchObject({ xLog: false, xy: false, xTitle: 'time', xUnit: 's' });
    expect(f.panels.map((p) => [p.yTitle, p.yUnit, p.series.map((x) => x.label)])).toEqual([
      ['V(in), V(out)', 'V', ['V(in)', 'V(out)']],
      ['I(R1)', 'A', ['I(R1)']],
    ]);
    expect(f.panels[0].series[0].x).toBe(f.panels[1].series[0].x); // shared axis
    toggleSignal(s, 2, true);
    expect(buildFigure(d, s, words).panels[1].yUnit).toBe(''); // A and V mixed: no single unit
  });

  it('empty plots are left out; limits on adding and removing', () => {
    const d = load('rc_tran.raw');
    const s = initialState(d);
    addPanel(s);
    expect(buildFigure(d, s, words).panels).toHaveLength(1);
    while (addPanel(s));
    expect(s.panels).toHaveLength(MAX_PANELS);
    s.active = 0;
    removePanel(s);
    expect(s.panels).toHaveLength(MAX_PANELS - 1);
    expect(s.panels[0]).toEqual([]);
    const one = initialState(d);
    removePanel(one);
    expect(one.panels).toEqual([[]]);
  });

  it('Bode: magnitude and phase plots over a log frequency axis', () => {
    // RC low-pass, fc = 1/(2π·1 kΩ·1 µF) = 159.155 Hz: −3.01 dB and −45° there.
    const d = load('rc_ac.raw');
    const s = initialState(d);
    expect(s.mode).toBe('bode');
    const f = buildFigure(d, s, words);
    expect(f).toMatchObject({ xLog: true, xUnit: 'Hz', xTitle: 'frequency' });
    expect(f.panels.map((p) => [p.yTitle, p.yUnit])).toEqual([
      ['V(out) magnitude', 'dB'],
      ['V(out) phase', '°'],
    ]);
    expect(f.panels[0].series[0].color).toBe(f.panels[1].series[0].color);
    const fr = d.re[0];
    const i = Array.from(fr).findIndex((v) => v > 159.155); // first point above fc
    const lf = (k: number) => Math.log10(fr[k]);
    const at = (y: ArrayLike<number>) => y[i - 1] + ((Math.log10(159.155) - lf(i - 1)) / (lf(i) - lf(i - 1))) * (y[i] - y[i - 1]);
    expect(at(f.panels[0].series[0].y)).toBeCloseTo(-3.0103, 2);
    expect(at(f.panels[1].series[0].y)).toBeCloseTo(-45, 1);
    // At 1 Hz: |H| = 1/√(1 + (2π·1e-3)²) → −1.71e-4 dB; phase −atan(2π·1e-3) = −0.36°.
    expect(magnitudeDb(d, 2)[0]).toBeCloseTo(-10 * Math.log10(1 + (2 * Math.PI * 1e-3) ** 2), 9);
    expect(phaseDegUnwrapped(d, 2)[0]).toBeCloseTo((-Math.atan(2 * Math.PI * 1e-3) * 180) / Math.PI, 9);
  });

  it('axis settings: manual ranges, log, per-plot keys that survive removing a plot', () => {
    const d = load('rc_tran.raw');
    const s = initialState(d);
    addPanel(s);
    toggleSignal(s, 4, true);
    addPanel(s);
    toggleSignal(s, 5, true);
    s.xAxis.range = [1e-3, 2e-3];
    yAxisOf(s, '2').range = [-1, 0];
    yAxisOf(s, '1').log = true;
    let f = buildFigure(d, s, words);
    expect(f.xRange).toEqual([1e-3, 2e-3]);
    expect(f.panels.map((p) => [p.key, p.yRange, p.yLog])).toEqual([
      ['0', null, false],
      ['1', null, true], // I(R1) is positive: log allowed
      ['2', [-1, 0], false],
    ]);
    s.active = 1;
    removePanel(s); // plot 2 goes; plot 3's setting moves to key "1"
    f = buildFigure(d, s, words);
    expect(f.panels.map((p) => [p.key, p.yRange, p.yLog])).toEqual([
      ['0', null, false],
      ['1', [-1, 0], false],
    ]);
    // I(V1) is negative: a log axis is refused.
    yAxisOf(s, '1').log = true;
    expect(buildFigure(d, s, words).panels[1].yLog).toBe(false);
    expect(hasPositive(f.panels[1].series, 'y')).toBe(false);
  });

  it('Bode keeps the frequency axis logarithmic; dB and degrees never go log', () => {
    const d = load('rc_ac.raw');
    const s = initialState(d);
    expect(s.xAxis).toEqual({ range: null, log: true });
    yAxisOf(s, '0:mag').log = true;
    expect(buildFigure(d, s, words).panels[0].yLog).toBe(false);
    expect(logAllowed('dB')).toBe(false);
    expect(logAllowed('°')).toBe(false);
    expect(logAllowed('V')).toBe(true);
  });

  it('changing the mode or the x signal resets the axes', () => {
    const d = load('divider_dc.raw');
    const s = initialState(d);
    s.xAxis.range = [0, 1];
    yAxisOf(s, '0').range = [0, 1];
    setMode(s, 'xy');
    expect(s.xAxis).toEqual({ range: null, log: false });
    expect(s.yAxes).toEqual({});
    s.xAxis.range = [0, 1];
    setXVar(s, 2);
    expect(s).toMatchObject({ xVar: 2, xAxis: { range: null, log: false } });
  });

  it('X-Y: another signal on the x axis (DC transfer curve V(out) against V(in))', () => {
    const d = load('divider_dc.raw');
    const s = initialState(d);
    setMode(s, 'xy');
    expect(s.xVar).toBe(1); // V(in), the first signal not plotted
    const f = buildFigure(d, s, words);
    expect(f).toMatchObject({ xy: true, xTitle: 'V(in)', xUnit: 'V', xLog: false });
    expect(f.panels[0].series[0].x).toBe(d.re[1]);
  });

  it('.step: one line and one colour per run, labelled with the parameter', () => {
    const r = loadFiles({ raw: buf('rc_step.raw'), log: buf('rc_step.log') });
    if (!r.ok) throw new Error(r.code);
    const m = buildFigure(r.data, initialState(r.data), words).panels[0];
    expect(m.series.map((s) => [s.label, s.start, s.end])).toEqual([
      ['V(out) r=1000', 0, 2026],
      ['V(out) r=2000', 2026, 4052],
      ['V(out) r=5000', 4052, 6078],
    ]);
    expect(new Set(m.series.map((s) => s.color)).size).toBe(3);
    // Without the .log: numbered runs.
    expect(buildFigure(load('rc_step.raw'), initialState(load('rc_step.raw')), words).panels[0].series[1].label).toBe('V(out) run 2');
  });
});
