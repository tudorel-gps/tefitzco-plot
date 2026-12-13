/// <reference types="node" />
// The hand-off to the next tools: these two exports are the fixtures that the
// Lab data plotter (src/lib/fixtures/) and Tefitzco Calc (tests/fixtures/)
// read in their own tests. If this fails because the export changed on
// purpose, update tests/fixtures here and the copies in both repositories.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { visibleCsv } from '../src/export/files';
import { parseRaw } from '../src/raw/parse';
import { buildFigure, initialState } from '../src/ui/view';

const words = { runLabel: (n: number) => `run ${n}`, magnitude: 'magnitude', phase: 'phase' };

function exportWhole(name: string): string {
  const b = readFileSync(new URL(`../samples/${name}.raw`, import.meta.url));
  const d = parseRaw(new Uint8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
  const f = buildFigure(d, initialState(d), words);
  const x = d.re[0];
  return visibleCsv(d, f, x[0], x[x.length - 1], `${name}.raw`).text;
}

const fixture = (name: string): string =>
  readFileSync(new URL(`fixtures/plot-${name}.csv`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('CSV hand-off fixtures', () => {
  it.each(['filters_sk_butter_ac', 'divider47_dc'])('%s.raw exports to the committed fixture', (name) => {
    expect(exportWhole(name)).toBe(fixture(name));
  });

  it('the divider export is V(out) = V(in)·2.2/6.9', () => {
    const rows = fixture('divider47_dc').trim().split('\n').filter((l) => !l.startsWith('#'));
    expect(rows[0]).toBe('V1 [V],V(out) [V]');
    for (const row of rows.slice(1)) {
      const [vin, vout] = row.split(',').map(Number);
      expect(Math.abs(vout - (vin * 2.2) / 6.9)).toBeLessThan(1e-6);
    }
  });
});
