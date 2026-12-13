/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { csvHeader, csvNumber, exportName, pdfSvgFile, stepParams, svgFile, visibleCsv } from '../src/export/files';
import { loadFiles } from '../src/raw/protocol';
import { parseRaw } from '../src/raw/parse';
import { addPanel, buildFigure, initialState, setMode, toggleRun, toggleSignal } from '../src/ui/view';

const buf = (name: string) => {
  const b = readFileSync(new URL(`../samples/${name}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const load = (name: string) => parseRaw(new Uint8Array(buf(name)));
const words = { runLabel: (n: number) => `run ${n}`, magnitude: 'magnitude', phase: 'phase' };
const rows = (text: string) => text.trim().split('\n').filter((l) => !l.startsWith('#'));

describe('CSV cells and headers', () => {
  it('numbers: decimal point, chosen digits, empty for NaN', () => {
    expect(csvNumber(4.966310024261475, 7)).toBe('4.96631');
    expect(csvNumber(0.000123456789012345, 15)).toBe('0.000123456789012345');
    expect(csvNumber(-1e-12, 7)).toBe('-1e-12');
    expect(csvNumber(Number.NaN, 7)).toBe('');
  });
  it('headers always carry [unit]; dB in the name, ° as deg; quoting', () => {
    expect(csvHeader('V(out)', 'V')).toBe('V(out) [V]');
    expect(csvHeader('V(out)', '')).toBe('V(out) []');
    expect(csvHeader('V(out)', 'dB')).toBe('V(out) dB []');
    expect(csvHeader('V(out) phase', '°')).toBe('V(out) phase [deg]');
    expect(csvHeader('a,b', 'V')).toBe('"a,b [V]"');
  });
  it('.step labels to parameters', () => {
    expect(stepParams('r=1000')).toEqual([['r', 1000]]);
    expect(stepParams('a=1 b=2.5')).toEqual([
      ['a', 1],
      ['b', 2.5],
    ]);
    expect(stepParams('run 1')).toBeUndefined();
    expect(stepParams(undefined)).toBeUndefined();
  });
  it('file names', () => {
    expect(exportName('rc_tran.raw', '@2x.png')).toBe('rc_tran@2x.png');
    expect(exportName('X.RAW', '.csv')).toBe('X.csv');
  });
});

describe('CSV of the visible data (real files)', () => {
  it('transient, 1 to 2 ms: every simulated point in view, full data', () => {
    const d = load('rc_tran.raw');
    const f = buildFigure(d, initialState(d), words);
    const r = visibleCsv(d, f, 1e-3, 2e-3, 'rc_tran.raw');
    expect(r.text.split('\n').slice(0, 3)).toEqual([
      '# Tefitzco Plot export (plot.tefitzco.com)',
      '# source: rc_tran.raw (Transient Analysis)',
      '# range: time 0.001 to 0.002 s',
    ]);
    expect(visibleCsv(d, f, 0, 1, 'a\nb.raw').text.split('\n')[1]).toBe('# source: a b.raw (Transient Analysis)');
    const lines = rows(r.text);
    expect(lines[0]).toBe('time [s],V(out) [V]');
    const t = d.re[0];
    let n = 0;
    for (let i = 0; i < d.numPoints; i++) if (t[i] >= 1e-3 && t[i] <= 2e-3) n++;
    expect(r.rows).toBe(n);
    expect(lines).toHaveLength(n + 1);
    // Each row: 5·(1 − e^(−t/1 ms)) within float32 and simulator tolerance.
    for (const line of lines.slice(1)) {
      const [tt, v] = line.split(',').map(Number);
      expect(tt).toBeGreaterThanOrEqual(1e-3);
      expect(tt).toBeLessThanOrEqual(2e-3);
      expect(Math.abs(v - 5 * (1 - Math.exp(-tt / 1e-3)))).toBeLessThan(2e-3);
    }
  });

  it('Bode: frequency, magnitude in dB and phase in degrees', () => {
    const d = load('rc_ac.raw');
    const f = buildFigure(d, initialState(d), words);
    const lines = rows(visibleCsv(d, f, 100, 200).text);
    expect(lines[0]).toBe('frequency [Hz],V(out) dB [],V(out) phase [deg]');
    // The point nearest fc = 159.155 Hz: about −3 dB and −45°.
    const near = lines
      .slice(1)
      .map((l) => l.split(',').map(Number))
      .sort((a, b) => Math.abs(a[0] - 159.155) - Math.abs(b[0] - 159.155))[0];
    expect(near[1]).toBeCloseTo(-3.01, 0);
    expect(Math.abs(near[2] + 45)).toBeLessThan(2);
  });

  it('.step: the parameter column, runs one after the other; hidden runs left out', () => {
    const r0 = loadFiles({ raw: buf('rc_step.raw'), log: buf('rc_step.log') });
    if (!r0.ok) throw new Error(r0.code);
    const d = r0.data;
    const s = initialState(d);
    toggleRun(s, 1, false, 3);
    const lines = rows(visibleCsv(d, buildFigure(d, s, words), 0, 1).text);
    expect(lines[0]).toBe('r [],time [s],V(out) [V]');
    expect([...new Set(lines.slice(1).map((l) => l.split(',')[0]))]).toEqual(['1000', '5000']);
    expect(lines).toHaveLength(1 + (d.runs[0].end - d.runs[0].start) + (d.runs[2].end - d.runs[2].start));
  });

  it('.step without .log: run numbers; two signals; two plots give each signal once', () => {
    const r0 = loadFiles({ raw: buf('rc_step.raw') });
    if (!r0.ok) throw new Error(r0.code);
    const d = r0.data;
    const s = initialState(d);
    const vin = d.variables.findIndex((v) => v.name === 'V(in)');
    toggleSignal(s, vin, true);
    addPanel(s);
    toggleSignal(s, vin, true);
    const lines = rows(visibleCsv(d, buildFigure(d, s, words), 0, 1).text);
    expect(lines[0]).toBe('run [],time [s],V(in) [V],V(out) [V]');
    expect(lines[1].split(',')[0]).toBe('1');
  });

  it('X-Y: sweep, x signal, y signal; rows by the x signal in view', () => {
    const d = load('divider_dc.raw');
    const s = initialState(d);
    setMode(s, 'xy');
    const lines = rows(visibleCsv(d, buildFigure(d, s, words), 1, 2).text);
    expect(lines[0]).toBe('V1 [V],V(in) [V],V(out) [V]');
    // V(in) = V1 here, swept every 10 mV: 1.00 … 2.00 V is 101 points.
    expect(lines).toHaveLength(102);
  });
});

describe('SVG files', () => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400" viewBox="0 0 800 400" role="img" font-family="Arial, Helvetica, sans-serif"><text dominant-baseline="middle">5</text><rect fill-opacity="0.9"/></svg>';
  it('plain: an XML declaration in front', () => {
    expect(svgFile(svg).startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<svg')).toBe(true);
  });
  it('for PDF: size in mm (aspect kept), dy, no transparency, generic fonts', () => {
    const p = pdfSvgFile(svg, 160);
    expect(p).toContain('width="160mm"');
    expect(p).toContain('height="80mm"');
    expect(p).toContain('viewBox="0 0 800 400"');
    expect(p).toContain('<text dy="0.35em">');
    expect(p).not.toContain('fill-opacity');
    expect(p).not.toContain('dominant-baseline');
    expect(p).not.toContain('role=');
    expect(p).toContain('font-family="Helvetica, Arial, sans-serif"');
  });
});
