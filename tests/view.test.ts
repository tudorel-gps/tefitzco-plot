/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadFiles, transferables } from '../src/raw/protocol';
import { parseRaw } from '../src/raw/parse';
import { buildPlot, defaultSelection, filterSignals, plotKind, signalIndexes, yValues } from '../src/ui/view';

const buf = (name: string) => {
  const b = readFileSync(new URL(`../samples/${name}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const load = (name: string) => parseRaw(new Uint8Array(buf(name)));
const run = (k: number) => `run ${k}`;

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

  it('transient: one line per signal, units from the variable types', () => {
    const d = load('rc_tran.raw');
    const m = buildPlot(d, [1, 2], run);
    expect(m.series.map((s) => s.label)).toEqual(['V(in)', 'V(out)']);
    expect(m.series[0].color).not.toBe(m.series[1].color);
    expect(m).toMatchObject({ xLog: false, xTitle: 'time', xUnit: 's', yTitle: 'V(in), V(out)', yUnit: 'V' });
    expect(buildPlot(d, [2, 4], run).yUnit).toBe(''); // V and A mixed: no single unit
  });

  it('AC: magnitude in dB over a log frequency axis', () => {
    const d = load('rc_ac.raw');
    const m = buildPlot(d, [2], run);
    expect(m).toMatchObject({ xLog: true, xUnit: 'Hz', yUnit: 'dB' });
    const y = yValues(d, 2);
    // At 1 Hz: |H| = 1/√(1 + (2π·1e-3)²) → −1.71e-4 dB.
    expect(y[0]).toBeCloseTo(-10 * Math.log10(1 + (2 * Math.PI * 1e-3) ** 2), 9);
  });

  it('.step: one line and one colour per run, labelled with the parameter', () => {
    const r = loadFiles({ raw: buf('rc_step.raw'), log: buf('rc_step.log') });
    if (!r.ok) throw new Error(r.code);
    const m = buildPlot(r.data, [2], run);
    expect(m.series.map((s) => [s.label, s.start, s.end])).toEqual([
      ['V(out) r=1000', 0, 2026],
      ['V(out) r=2000', 2026, 4052],
      ['V(out) r=5000', 4052, 6078],
    ]);
    expect(new Set(m.series.map((s) => s.color)).size).toBe(3);
    // Without the .log: numbered runs.
    expect(buildPlot(load('rc_step.raw'), [2], run).series[1].label).toBe('V(out) run 2');
  });
});
