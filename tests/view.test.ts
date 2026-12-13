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
  readout,
  bodeSummary,
  measurements,
  toggleRun,
  styleLines,
  clampStyle,
  LINE_WIDTH,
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
      hiddenRuns: [],
      legend: 'auto',
      style: { title: '', labels: {}, colors: {}, lineWidth: 1.5, fontSize: 13 },
      cursors: [null, null],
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

describe('cursor readout (full data, interpolated)', () => {
  const rw = { x: 'x', magnitude: 'magnitude', phase: 'phase' };

  it('transient: A at 1 ms, B at 2 ms on the RC charge', () => {
    // V(out) = 5·(1 − e^(−t/1 ms)): 3.16060 V at 1 ms, 4.32332 V at 2 ms, Δ = 1.16272 V.
    // Δt = 1 ms, so 1/Δt = 1 kHz.
    const d = load('rc_tran.raw');
    const s = initialState(d);
    s.cursors = [1e-3, 2e-3];
    const r = readout(buildFigure(d, s, words), s, rw);
    expect(r.param).toMatchObject({ name: 'time', unit: 's', a: 1e-3, b: 2e-3 });
    expect(r.param.delta).toBeCloseTo(1e-3, 15);
    expect(r.param.inverse).toBeCloseTo(1000, 9);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ label: 'V(out)', unit: 'V' });
    expect(r.rows[0].a).toBeCloseTo(3.1606, 3);
    expect(r.rows[0].b).toBeCloseTo(4.32332, 3);
    expect(r.rows[0].delta).toBeCloseTo(1.16272, 3);
  });

  it('one cursor only: the other values are NaN', () => {
    const d = load('rc_tran.raw');
    const s = initialState(d);
    s.cursors = [1e-3, null];
    const r = readout(buildFigure(d, s, words), s, rw);
    expect(r.rows[0].a).toBeCloseTo(3.1606, 3);
    expect(r.rows[0].b).toBeNaN();
    expect(r.param.inverse).toBeNaN();
  });

  it('.step: each run read separately', () => {
    // At t = 1 ms with τ = R·1 µF: 5·(1 − e^(−1/τ[ms])) = 3.16060 (1k), 1.96735 (2k), 0.90635 (5k) V.
    const r0 = loadFiles({ raw: buf('rc_step.raw'), log: buf('rc_step.log') });
    if (!r0.ok) throw new Error(r0.code);
    const s = initialState(r0.data);
    s.cursors = [1e-3, null];
    const r = readout(buildFigure(r0.data, s, words), s, rw);
    expect(r.rows.map((x) => x.label)).toEqual(['V(out) r=1000', 'V(out) r=2000', 'V(out) r=5000']);
    [3.1606, 1.96735, 0.90635].forEach((v, i) => expect(r.rows[i].a).toBeCloseTo(v, 3));
  });

  it('Bode: magnitude and phase at fc = 159.155 Hz (−3.01 dB, −45°); no 1/Δ for frequencies', () => {
    const d = load('rc_ac.raw');
    const s = initialState(d);
    s.cursors = [159.155, 1591.55];
    const r = readout(buildFigure(d, s, words), s, rw);
    expect(r.rows.map((x) => [x.label, x.unit])).toEqual([
      ['V(out) (magnitude)', 'dB'],
      ['V(out) (phase)', '°'],
    ]);
    expect(r.rows[0].a).toBeCloseTo(-3.0103, 2);
    expect(r.rows[1].a).toBeCloseTo(-45, 1);
    // At 10·fc: −10·log10(1 + 100) = −20.043 dB, −atan(10) = −84.29°.
    expect(r.rows[0].b).toBeCloseTo(-20.043, 2);
    expect(r.rows[1].b).toBeCloseTo(-84.29, 1);
    expect(r.param.inverse).toBeNaN();
  });

  it('X-Y: the cursor marks a point of the sweep; the x signal is read too', () => {
    // DC sweep at V1 = 0.3 V: V(in) = 0.3 V, V(out) = 0.3·2k/3k = 0.2 V (the diode is still off).
    const d = load('divider_dc.raw');
    const s = initialState(d);
    setMode(s, 'xy');
    s.cursors = [0.3, null];
    const r = readout(buildFigure(d, s, words), s, rw);
    expect(r.rows.map((x) => x.label)).toEqual(['x: V(in)', 'V(out)']);
    expect(r.rows[0].a).toBeCloseTo(0.3, 6);
    expect(r.rows[1].a).toBeCloseTo(0.2, 3);
  });
});

describe('Bode summary', () => {
  it('one entry per line: −3 dB of the RC (159.155 Hz) and no margins', () => {
    const d = load('rc_ac.raw');
    const b = bodeSummary(buildFigure(d, initialState(d), words));
    expect(b).toHaveLength(1);
    expect(b[0].label).toBe('V(out)');
    expect(Math.abs(b[0].cut!.upper! / 159.155 - 1)).toBeLessThan(1e-3);
    expect(b[0].margins.gainMargin).toBeUndefined();
  });

  it('loop gain: margins come from the paired phase plot (PM 3.49°, GM 1.74 dB)', () => {
    const d = load('loop3.raw');
    const b = bodeSummary(buildFigure(d, initialState(d), words));
    expect(b[0].margins.phaseMargin!).toBeCloseTo(3.486, 1);
    expect(b[0].margins.gainMargin!).toBeCloseTo(1.742, 2);
  });

  it('not a Bode plot: nothing', () => {
    const d = load('rc_tran.raw');
    expect(bodeSummary(buildFigure(d, initialState(d), words))).toEqual([]);
  });
});

describe('measurements panel model', () => {
  const mw = { magnitude: 'magnitude', phase: 'phase' };
  it('transient, zoomed to 0.5..2.5 ms of the RC charge: the window is what is measured', () => {
    // V(out) = 5(1 − e^(−t/τ)), τ = 1 ms: min at 0.5 ms = 1.96735 V, max at 2.5 ms = 4.58958 V,
    // mean = 5 − 5τ(e^(−0.5) − e^(−2.5))/2 ms = 3.68899 V.
    const d = load('rc_tran.raw');
    const s = initialState(d);
    const rows = measurements(buildFigure(d, s, words), 0.5e-3, 2.5e-3, mw);
    expect(rows).toHaveLength(1);
    expect(rows[0].overTime).toBe(true);
    expect(rows[0].m.min).toBeCloseTo(1.96735, 3);
    expect(rows[0].m.max).toBeCloseTo(4.58958, 3);
    expect(rows[0].m.mean).toBeCloseTo(3.68899, 3);
  });

  it('Bode: magnitude and phase rows, not over time', () => {
    const d = load('rc_ac.raw');
    const rows = measurements(buildFigure(d, initialState(d), words), 1, 1e5, mw);
    expect(rows.map((r) => [r.label, r.unit, r.overTime])).toEqual([
      ['V(out) (magnitude)', 'dB', false],
      ['V(out) (phase)', '°', false],
    ]);
  });

  it('.step: one row per run', () => {
    const r0 = loadFiles({ raw: buf('rc_step.raw'), log: buf('rc_step.log') });
    if (!r0.ok) throw new Error(r0.code);
    const rows = measurements(buildFigure(r0.data, initialState(r0.data), words), 0, 10e-3, mw);
    expect(rows.map((r) => r.label)).toEqual(['V(out) r=1000', 'V(out) r=2000', 'V(out) r=5000']);
  });
});

describe('.step colours, dashes and runs', () => {
  const step3 = () => {
    const r = loadFiles({ raw: buf('rc_step.raw'), log: buf('rc_step.log') });
    if (!r.ok) throw new Error(r.code);
    return r.data;
  };

  it('a run keeps its colour across signals and plots; signals of one plot differ by dash', () => {
    const d = step3();
    const s = initialState(d);
    const vin = d.variables.findIndex((v) => v.name === 'V(in)');
    const ir = d.variables.findIndex((v) => v.name === 'I(R1)');
    toggleSignal(s, vin, true); // plot 1: V(out), V(in)
    addPanel(s);
    toggleSignal(s, ir, true); // plot 2: I(R1)
    const f = buildFigure(d, s, words);
    const [p1, p2] = f.panels;
    // Colour by run: r=1000, 2000, 5000 → the first three palette colours, everywhere.
    expect(p1.series.map((x) => [x.label, x.color, x.dash])).toEqual([
      // Signals keep the file's order: V(in) first (solid), V(out) dashed.
      ['V(in) r=1000', '#0072B2', null],
      ['V(in) r=2000', '#D55E00', null],
      ['V(in) r=5000', '#009E73', null],
      ['V(out) r=1000', '#0072B2', [6, 3]],
      ['V(out) r=2000', '#D55E00', [6, 3]],
      ['V(out) r=5000', '#009E73', [6, 3]],
    ]);
    expect(p2.series.map((x) => x.color)).toEqual(['#0072B2', '#D55E00', '#009E73']);
    expect(p2.series.every((x) => x.dash === null)).toBe(true);
    // Legend of plot 1: the signals by dash, then the runs by colour (5 entries, not 6).
    expect(p1.legend!.map((i) => i.label)).toEqual(['V(in)', 'V(out)', 'r=1000', 'r=2000', 'r=5000']);
    expect(p2.legend).toBeUndefined(); // one signal: one entry per line, the default
  });

  it('hidden runs are not drawn and leave the legend; the last one cannot be hidden', () => {
    const d = step3();
    const s = initialState(d);
    expect(toggleRun(s, 1, false, 3)).toBe(true);
    expect(toggleRun(s, 0, false, 3)).toBe(true);
    expect(toggleRun(s, 2, false, 3)).toBe(false); // would leave nothing
    expect(s.hiddenRuns).toEqual([0, 1]);
    const f = buildFigure(d, s, words);
    expect(f.panels[0].series.map((x) => [x.label, x.color])).toEqual([['V(out) r=5000', '#009E73']]); // keeps its colour
    expect(toggleRun(s, 0, true, 3)).toBe(true);
    expect(s.hiddenRuns).toEqual([1]);
  });

  it('10 runs (real file): viridis, dark to light in step order, all different', () => {
    const r = loadFiles({ raw: buf('rc_step10.raw'), log: buf('rc_step10.log') });
    if (!r.ok) throw new Error(r.code);
    expect(r.stepLabelsMatched).toBe(true);
    const sr = buildFigure(r.data, initialState(r.data), words).panels[0].series;
    expect(sr.map((x) => x.label)).toEqual(Array.from({ length: 10 }, (_, k) => `V(out) r=${(k + 1) * 1000}`));
    expect(sr[0].color).toBe('#440154');
    expect(new Set(sr.map((x) => x.color)).size).toBe(10);
  });

  it('without .step, signals take palette colours, and dashes once the 7 colours are used', () => {
    const d = load('rc_tran.raw');
    const s = initialState(d);
    const f = buildFigure(d, s, words);
    expect(f.panels[0].series[0]).toMatchObject({ color: '#0072B2', dash: null });
  });
});

describe('report style', () => {
  it('user titles and units replace the automatic ones; empty means automatic', () => {
    const d = load('rc_tran.raw');
    const s = initialState(d);
    s.style.title = 'RC charge, τ = 1 ms';
    s.style.labels.x = { text: 'Time', unit: 'sec' };
    s.style.labels['0'] = { text: 'Capacitor voltage', unit: '' };
    const f = buildFigure(d, s, words);
    expect(f.title).toBe('RC charge, τ = 1 ms');
    expect([f.xTitle, f.autoXTitle, f.xUnit, f.xUnitLabel]).toEqual(['Time', 'time', 's', 'sec']);
    expect([f.panels[0].yTitle, f.panels[0].autoTitle, f.panels[0].unitLabel]).toEqual(['Capacitor voltage', 'V(out)', undefined]);
    s.style.labels['0'] = { text: '  ', unit: '' };
    expect(buildFigure(d, s, words).panels[0].yTitle).toBe('V(out)');
  });

  it('a label stays with its plot when an earlier plot is removed', () => {
    const d = load('rc_tran.raw');
    const s = initialState(d);
    addPanel(s);
    addPanel(s);
    s.style.labels = { x: { text: 'T', unit: '' }, '0': { text: 'first', unit: '' }, '2': { text: 'third', unit: '' } };
    s.active = 0;
    removePanel(s);
    expect(s.style.labels).toEqual({ x: { text: 'T', unit: '' }, '1': { text: 'third', unit: '' } });
  });

  it('a colour is attached to the signal, or with .step to the run (in every plot)', () => {
    const d = load('rc_tran.raw');
    const s = initialState(d);
    const vout = d.variables.findIndex((v) => v.name === 'V(out)');
    s.style.colors[`sig:${vout}`] = '#ff0000';
    const f = buildFigure(d, s, words);
    expect(f.panels[0].series[0].color).toBe('#ff0000');
    expect(styleLines(d, f)).toEqual([{ key: `sig:${vout}`, label: 'V(out)', color: '#ff0000' }]);

    const r = loadFiles({ raw: buf('rc_step.raw'), log: buf('rc_step.log') });
    if (!r.ok) throw new Error(r.code);
    const st = initialState(r.data);
    st.style.colors['run:1'] = '#123456';
    const fs = buildFigure(r.data, st, words);
    expect(fs.panels[0].series.map((x) => x.color)).toEqual(['#0072B2', '#123456', '#009E73']);
    expect(styleLines(r.data, fs).map((l) => [l.key, l.label])).toEqual([
      ['run:0', 'r=1000'],
      ['run:1', 'r=2000'],
      ['run:2', 'r=5000'],
    ]);
  });

  it('line width and font size are kept within limits', () => {
    expect(clampStyle(10, LINE_WIDTH)).toBe(4);
    expect(clampStyle(0, LINE_WIDTH)).toBe(0.5);
    expect(clampStyle(Number.NaN, LINE_WIDTH)).toBe(1.5);
  });
});
