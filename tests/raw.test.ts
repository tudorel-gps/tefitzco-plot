/// <reference types="node" />
// The parser against REAL files written by LTspice 26.1.1 (samples/, see
// samples/README.md for how they were made). Expected values are worked out
// by hand from the circuits, never taken from the parser's own output.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  RawParseError,
  labelRuns,
  magDb,
  parseRaw,
  parseStepLog,
  phaseDeg,
  unwrapPhaseDeg,
  splitRuns,
  type RawData,
} from '../src/raw/parse';

const sample = (name: string) => new Uint8Array(readFileSync(new URL(`../samples/${name}`, import.meta.url)));
const load = (name: string) => parseRaw(sample(name));
const col = (d: RawData, name: string) => {
  const i = d.variables.findIndex((v) => v.name === name);
  if (i < 0) throw new Error(`no ${name}`);
  return i;
};

/** Linear interpolation of y(x) on increasing x within [start, end). */
function at(x: ArrayLike<number>, y: ArrayLike<number>, xq: number, start = 0, end = x.length): number {
  for (let i = start + 1; i < end; i++) {
    if (x[i] >= xq) {
      const f = (xq - x[i - 1]) / (x[i] - x[i - 1]);
      return y[i - 1] + f * (y[i] - y[i - 1]);
    }
  }
  throw new Error(`${xq} out of range`);
}

const TRAN_VARS = ['time', 'V(in)', 'V(out)', 'I(C1)', 'I(R1)', 'I(V1)'];

describe('transient, RC charge (R = 1 kΩ, C = 1 µF, 5 V step)', () => {
  // τ = RC = 1e3 · 1e-6 = 1 ms. V(out)(t) = 5·(1 − e^(−t/τ)).
  // At t = τ: 5·(1 − e^−1) = 5 · 0.632121 = 3.160603 V (63.21 % of 5 V).
  // At t = 5 ms = 5τ: 5·(1 − e^−5) = 5 · 0.993262 = 4.966310 V.
  for (const file of ['rc_tran.raw', 'rc_tran_ascii.raw', 'rc_tran_double.raw', 'rc_tran_fastaccess.raw']) {
    it(file, () => {
      const d = load(file);
      expect(d.analysis).toBe('tran');
      expect(d.complex).toBe(false);
      expect(d.variables.map((v) => v.name)).toEqual(TRAN_VARS);
      expect(d.variables.map((v) => v.unit)).toEqual(['s', 'V', 'V', 'A', 'A', 'A']);
      expect(d.numPoints).toBe(5024); // "No. Points" in the header
      expect(d.runs).toEqual([{ start: 0, end: 5024 }]);
      expect(d.warnings).toEqual([]);
      const t = d.re[0];
      const v = d.re[col(d, 'V(out)')];
      expect(t[0]).toBe(0);
      expect(t[t.length - 1]).toBeCloseTo(5e-3, 12);
      expect(Math.min(...t)).toBeGreaterThanOrEqual(0); // no negative (flagged) times in these files
      for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThan(t[i - 1]);
      expect(v[0]).toBe(0);
      expect(v[v.length - 1]).toBeCloseTo(4.96631, 4);
      const vTau = at(t, v, 1e-3);
      expect(vTau / 5).toBeCloseTo(0.632121, 3);
      // Kirchhoff: I(R1) = (V(in) − V(out)) / 1 kΩ at every point (float32 data: ~1e-6 relative).
      const vin = d.re[col(d, 'V(in)')];
      const ir = d.re[col(d, 'I(R1)')];
      for (let i = 0; i < t.length; i += 97) expect(ir[i]).toBeCloseTo((vin[i] - v[i]) / 1e3, 7);
    });
  }

  it('binary, ASCII, double and FastAccess files hold the same simulation', () => {
    const a = load('rc_tran.raw');
    const fa = load('rc_tran_fastaccess.raw');
    const asc = load('rc_tran_ascii.raw');
    // FastAccess is the same bytes, rearranged: identical values.
    for (let v = 0; v < a.re.length; v++) expect(Array.from(fa.re[v])).toEqual(Array.from(a.re[v]));
    // ASCII prints 16 significant digits: time equal to the double within
    // 1e-15 relative; V(out) has more digits than float32, so equal within
    // float32 rounding.
    const vo = col(a, 'V(out)');
    for (let i = 0; i < a.numPoints; i += 13) {
      expect(Math.abs(asc.re[0][i] - a.re[0][i])).toBeLessThanOrEqual(1e-15 * a.re[0][i]);
      expect(Math.abs(asc.re[vo][i] - a.re[vo][i])).toBeLessThan(5 * 2 ** -24);
    }
    expect(load('rc_tran_double.raw').re[vo]).toBeInstanceOf(Float64Array);
    expect(a.re[vo]).toBeInstanceOf(Float32Array);
  });
});

describe('AC, RC low-pass (R = 1 kΩ, C = 1 µF)', () => {
  // H(f) = 1 / (1 + j·2π·f·RC), fc = 1/(2π·1e-3) = 159.1549 Hz.
  // At fc: |H| = 1/√2 → 20·log10(0.70711) = −3.0103 dB, phase = −atan(1) = −45°.
  const RC = 1e-3;
  const FC = 1 / (2 * Math.PI * RC);
  for (const file of ['rc_ac.raw', 'rc_ac_ascii.raw']) {
    it(file, () => {
      const d = load(file);
      expect(d.analysis).toBe('ac');
      expect(d.complex).toBe(true);
      expect(d.variables[0]).toEqual({ name: 'frequency', type: 'frequency', unit: 'Hz' });
      expect(d.numPoints).toBe(251); // .ac dec 50 1 100k: 5 decades · 50 + 1
      const f = d.re[0];
      expect(f[0]).toBeCloseTo(1, 9);
      expect(f[250]).toBeCloseTo(1e5, 4);
      expect(d.im![0][0]).toBe(0);
      const o = col(d, 'V(out)');
      const re = d.re[o];
      const im = d.im![o];
      // Every point equals the analytic transfer function.
      for (let i = 0; i < d.numPoints; i++) {
        const w = 2 * Math.PI * f[i] * RC;
        expect(re[i]).toBeCloseTo(1 / (1 + w * w), 9);
        expect(im[i]).toBeCloseTo(-w / (1 + w * w), 9);
      }
      // Interpolated at fc on a log-frequency axis.
      const lf = Array.from(f, Math.log10);
      const db = Array.from(re, (r, i) => magDb(r, im[i]));
      const ph = Array.from(re, (r, i) => phaseDeg(r, im[i]));
      expect(at(lf, db, Math.log10(FC))).toBeCloseTo(-3.0103, 2);
      expect(at(lf, ph, Math.log10(FC))).toBeCloseTo(-45, 1);
      // The −3.0103 dB crossing lies at fc (within 0.1 %).
      const neg = db.map((x) => -x);
      const fCross = 10 ** at(neg, lf, 3.0103);
      expect(Math.abs(fCross / FC - 1)).toBeLessThan(1e-3);
      // Far above fc: −20 dB/decade and the phase tends to −90°.
      expect(db[250]).toBeCloseTo(20 * Math.log10(1 / Math.hypot(1, 2 * Math.PI * 1e5 * RC)), 6);
      expect(ph[250]).toBeLessThan(-89.9);
    });
  }
});

describe('DC sweep (1 kΩ / 2 kΩ divider with a diode, V1 from 0 to 5 V)', () => {
  for (const file of ['divider_dc.raw', 'divider_dc_ascii.raw']) {
    it(file, () => {
      const d = load(file);
      expect(d.analysis).toBe('dc');
      expect(d.variables.map((v) => v.name)).toEqual(['V1', 'V(in)', 'V(out)', 'I(D1)', 'I(R1)', 'I(R2)', 'I(V1)']);
      expect(d.variables[0].unit).toBe('V');
      expect(d.numPoints).toBe(501); // 0 to 5 V in 10 mV steps
      const x = d.re[0];
      expect(x[0]).toBe(0);
      expect(x[500]).toBeCloseTo(5, 9);
      expect(x[100]).toBeCloseTo(1, 9);
      // V(in) follows the source.
      for (let i = 0; i < 501; i += 50) expect(d.re[col(d, 'V(in)')][i]).toBeCloseTo(x[i], 5);
      // Below the diode knee it is a plain divider: V(out) = V1 · 2k/3k. At 0.3 V: 0.2 V.
      expect(d.re[col(d, 'V(out)')][30]).toBeCloseTo(0.2, 3);
      // Current balance at node out: I(R1) = I(R2) + I(D1).
      const i1 = d.re[col(d, 'I(R1)')];
      const i2 = d.re[col(d, 'I(R2)')];
      const id = d.re[col(d, 'I(D1)')];
      for (let i = 0; i < 501; i += 25) expect(i1[i]).toBeCloseTo(i2[i] + id[i], 7);
    });
  }
});

describe('operating point (9 V across 1 kΩ + 2 kΩ)', () => {
  it('divider_op.raw', () => {
    // V(out) = 9 · 2k/3k = 6 V; I = 9 V / 3 kΩ = 3 mA; I(V1) = −3 mA (into the + terminal).
    const d = load('divider_op.raw');
    expect(d.analysis).toBe('op');
    expect(d.numPoints).toBe(1);
    const v = (n: string) => d.re[col(d, n)][0];
    expect(v('V(in)')).toBe(9);
    expect(v('V(out)')).toBeCloseTo(6, 6);
    expect(v('I(R1)')).toBeCloseTo(3e-3, 9);
    expect(v('I(V1)')).toBeCloseTo(-3e-3, 9);
    expect(d.re[0]).toBeInstanceOf(Float64Array); // variable 0 is a double even in .op
  });
});

describe('.step param R list 1k 2k 5k (C = 1 µF, 5 V step, 10 ms)', () => {
  for (const file of ['rc_step.raw', 'rc_step_ascii.raw']) {
    it(file, () => {
      const d = load(file);
      expect(d.flags).toContain('stepped');
      expect(d.numPoints).toBe(6078);
      expect(d.runs.map((r) => [r.start, r.end])).toEqual([
        [0, 2026],
        [2026, 4052],
        [4052, 6078],
      ]);
      const labels = parseStepLog(readFileSync(new URL('../samples/rc_step.log', import.meta.url), 'utf8'));
      expect(labels).toEqual(['r=1000', 'r=2000', 'r=5000']);
      expect(labelRuns(d, labels)).toBe(true);
      expect(d.runs[2].label).toBe('r=5000');
      // In each run V(out) reaches 63.2 % of 5 V at t = R·C: 1, 2 and 5 ms.
      const t = d.re[0];
      const v = d.re[col(d, 'V(out)')];
      [1e-3, 2e-3, 5e-3].forEach((tau, k) => {
        const r = d.runs[k];
        expect(t[r.start]).toBe(0);
        expect(t[r.end - 1]).toBeCloseTo(10e-3, 12);
        expect(at(t, v, tau, r.start, r.end) / 5).toBeCloseTo(0.632121, 3);
      });
    });
  }

  it('labelRuns refuses a count mismatch', () => {
    const d = load('rc_step.raw');
    expect(labelRuns(d, ['r=1'])).toBe(false);
    expect(d.runs[0].label).toBeUndefined();
  });

  it('splitRuns: a run starts where the axis returns to its first value', () => {
    expect(splitRuns([0, 1, 2, 0, 1, 0, 5])).toEqual([
      { start: 0, end: 3 },
      { start: 3, end: 5 },
      { start: 5, end: 7 },
    ]);
    expect(splitRuns([5, 4, 3, 5, 4])).toEqual([
      { start: 0, end: 3 },
      { start: 3, end: 5 },
    ]); // a downward DC sweep
    expect(splitRuns([])).toEqual([]);
  });
});

describe('files we cannot read give a coded error', () => {
  const code = (bytes: Uint8Array) => {
    try {
      parseRaw(bytes);
    } catch (e) {
      expect(e).toBeInstanceOf(RawParseError);
      return (e as RawParseError).code;
    }
    return 'parsed';
  };
  const text = (s: string) => new TextEncoder().encode(s);

  it('empty file', () => expect(code(new Uint8Array())).toBe('empty'));
  it('a picture or any other file', () => expect(code(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]))).toBe('notRaw'));
  it('a .cir netlist', () => expect(code(sample('rc_tran.cir'))).toBe('notRaw'));
  it('header without a point count', () =>
    expect(code(text('Title: x\nPlotname: Transient Analysis\nFlags: real\nNo. Variables: 1\nVariables:\n\t0\ttime\ttime\nValues:\n0\t0\n'))).toBe(
      'badHeader',
    ));
  it('variable list shorter than announced', () =>
    expect(
      code(text('Title: x\nPlotname: Transient Analysis\nFlags: real\nNo. Variables: 2\nNo. Points: 1\nVariables:\n\t0\ttime\ttime\nValues:\n0\t0\n')),
    ).toBe('badHeader'));
  it('ASCII value that is not a number', () =>
    expect(
      code(
        text('Title: x\nPlotname: Transient Analysis\nFlags: real\nNo. Variables: 2\nNo. Points: 1\nVariables:\n\t0\ttime\ttime\n\t1\tV(a)\tvoltage\nValues:\n0\t0\n\tabc\n'),
      ),
    ).toBe('badValue'));

  it('a binary file cut short keeps the complete points and warns', () => {
    const full = sample('rc_tran.raw');
    const cut = full.subarray(0, full.length - 28 * 1000 - 5); // 1000 points and a bit fewer
    const d = parseRaw(cut);
    expect(d.numPoints).toBe(5024 - 1001);
    expect(d.warnings).toEqual([{ code: 'truncated', detail: '4023/5024' }]);
  });

  it('a FastAccess file cut short is refused (its columns would be incomplete)', () => {
    const full = sample('rc_tran_fastaccess.raw');
    expect(code(full.subarray(0, full.length - 100))).toBe('fastaccessTruncated');
  });

  it('a header with no data at all', () => {
    const full = sample('rc_tran.raw');
    // Header ends right after "Binary:\n" (UTF-16LE).
    const marker = new Uint8Array(Array.from(new TextEncoder().encode('Binary:\n')).flatMap((b) => [b, 0]));
    let end = -1;
    for (let i = 0; i < full.length && end < 0; i += 2) {
      if (marker.every((b, k) => full[i + k] === b)) end = i + marker.length;
    }
    expect(code(full.subarray(0, end))).toBe('noData');
  });
});

describe('phase unwrapping', () => {
  it('removes 360° jumps', () => {
    // Phase going −170°, −190°, −350°, −370°: atan2 gives −170, 170, 10, −10.
    const deg = [-170, -190, -350, -370];
    const re = deg.map((d) => Math.cos((d * Math.PI) / 180));
    const im = deg.map((d) => Math.sin((d * Math.PI) / 180));
    const out = new Float64Array(4);
    unwrapPhaseDeg(re, im, 0, 4, out);
    out.forEach((v, i) => expect(v).toBeCloseTo(deg[i], 9));
  });

  it('starts again for each run', () => {
    const out = new Float64Array(4);
    unwrapPhaseDeg([1, -1, 1, -1], [0, 1e-9, 0, -1e-9], 2, 4, out);
    expect(out[2]).toBe(0);
    expect(out[3]).toBeCloseTo(-180, 6);
  });
});
