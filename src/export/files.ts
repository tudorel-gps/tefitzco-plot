// What the export buttons write. Pure text functions (testable without a
// browser); main.ts turns them into downloads, PNGs and the clipboard.

import type { RawData } from '../raw/parse';
import type { FigureModel } from '../ui/view';

/** The figure as a standalone SVG file. */
export function svgFile(svgMarkup: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${svgMarkup}\n`;
}

/**
 * An SVG meant to be turned into PDF (Inkscape, LaTeX via svg/inkscape,
 * Word, LibreOffice, a browser's "print to PDF"). Differences from the
 * plain SVG, each one a feature some converters get wrong:
 * - a physical size (mm), so it lands in the document at the intended size;
 * - text centred vertically with dy instead of dominant-baseline;
 * - no transparency (the legend box is solid white);
 * - only generic fonts (Helvetica, Arial, sans-serif);
 * - no accessibility attributes that some importers show as text.
 */
export function pdfSvgFile(svgMarkup: string, widthMm: number): string {
  const size = /<svg\b[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"/.exec(svgMarkup);
  let s = svgMarkup;
  if (size) {
    const w = Number(size[1]);
    const h = Number(size[2]);
    const hMm = (widthMm * h) / w;
    s = s.replace(/(<svg\b[^>]*?)\bwidth="[\d.]+"/, `$1width="${fmtMm(widthMm)}mm"`);
    s = s.replace(/(<svg\b[^>]*?)\bheight="[\d.]+"/, `$1height="${fmtMm(hMm)}mm"`);
  }
  s = s
    .replace(/ dominant-baseline="middle"/g, ' dy="0.35em"')
    .replace(/ fill-opacity="[\d.]+"/g, '')
    .replace(/ font-family="[^"]*"/g, ' font-family="Helvetica, Arial, sans-serif"')
    .replace(/ role="img"/g, '');
  return svgFile(s);
}

const fmtMm = (v: number) => String(Math.round(v * 10) / 10);

/** A CSV cell for a number: decimal point, enough digits for the data, nothing for NaN. */
export function csvNumber(v: number, digits: number): string {
  if (!Number.isFinite(v)) return '';
  return String(Number(v.toPrecision(digits)));
}

/**
 * A column header that Tefitzco Calc and spreadsheets read: "name [unit]".
 * The brackets are always written ("[]" without a unit), because a name
 * ending in parentheses, like V(out), would otherwise be read as a unit.
 * dB is not a unit to math.js (Calc), so it goes into the name; ° is "deg".
 */
export function csvHeader(name: string, unit: string): string {
  let n = name;
  let u = unit;
  if (u === 'dB') {
    n = `${n} dB`;
    u = '';
  } else if (u === '°') u = 'deg';
  const text = `${n} [${u}]`;
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** "r=1000" or "a=1 b=2.5" → [["r", 1000]] / [["a", 1], ["b", 2.5]]; undefined if not of that form. */
export function stepParams(label: string | undefined): [string, number][] | undefined {
  if (!label) return undefined;
  const parts = label.trim().split(/\s+/);
  const out: [string, number][] = [];
  for (const p of parts) {
    const m = /^([^=]+)=(.+)$/.exec(p);
    if (!m) return undefined;
    const v = Number(m[2]);
    if (!Number.isFinite(v)) return undefined;
    out.push([m[1], v]);
  }
  return out.length ? out : undefined;
}

export interface CsvResult {
  text: string;
  rows: number;
  columns: number;
}

/**
 * The data in view as CSV (comma, decimal point, one header row): the
 * sweep variable, the x signal in X-Y, then every plotted signal once (on
 * Bode plots: magnitude in dB and phase in degrees). Full data, not the
 * decimated drawing: every simulated point whose sweep value (X-Y: whose x
 * signal) is inside [x0, x1]. With .step, runs follow one another and the
 * first columns give the step parameter(s), or the run number.
 */
/** A comment line of the Tefitzco CSV format: one line, no control characters. */
function csvComment(text: string): string {
  const clean = [...text].map((ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch)).join('');
  return `# ${clean.replace(/ {2,}/g, ' ').trim()}`;
}

/**
 * The data in view as a file in the Tefitzco CSV format (tefitzco-calc
 * docs/CSV-FORMAT.md): comment lines, one `name [unit]` header row, comma,
 * decimal point. `source` is the .raw file's name, for the comments.
 */
export function visibleCsv(d: RawData, f: FigureModel, x0: number, x1: number, source = ''): CsvResult {
  const stepped = d.runs.length > 1;
  // Precision of each source: the sweep variable, double-precision files,
  // ASCII files and complex values are float64; other columns float32.
  const wide = d.encoding === 'ascii' || d.complex || d.flags.includes('double');
  const digitsOf = (v: number) => (v === 0 || wide ? 15 : 7);

  // Value columns: each plotted line's data once, whatever the run.
  interface Col {
    header: string;
    y: ArrayLike<number>;
    digits: number;
  }
  const cols: Col[] = [];
  const seen = new Set<ArrayLike<number>>();
  const byName = new Map(d.variables.map((v, i) => [v.name, i]));
  for (const p of f.panels) {
    for (const sr of p.series) {
      if (seen.has(sr.y)) continue;
      seen.add(sr.y);
      const v = sr.signal ?? -1;
      const name = v >= 0 ? d.variables[v].name : sr.label;
      const label = p.part === 'phase' ? `${name} phase` : name;
      cols.push({ header: csvHeader(label, p.yUnit), y: sr.y, digits: p.part ? 10 : digitsOf(v) });
    }
  }

  // Runs actually drawn (hidden ones are left out), in file order.
  const runStarts = new Set(f.panels.flatMap((p) => p.series.map((s) => s.start)));
  const runs = d.runs.map((r, k) => ({ ...r, k })).filter((r) => runStarts.has(r.start));
  const params = runs.map((r) => stepParams(r.label));
  const named = stepped && params.every((p) => p !== undefined) && params.every((p) => p!.map((x) => x[0]).join() === params[0]!.map((x) => x[0]).join());

  const header: string[] = [];
  if (stepped) {
    if (named) for (const [n] of params[0]!) header.push(csvHeader(n, ''));
    else header.push(csvHeader('run', ''));
  }
  const sweep = d.re[0];
  header.push(csvHeader(d.variables[0].name, d.variables[0].unit));
  const xSig = f.xy ? (f.panels[0]?.series[0]?.x ?? null) : null;
  const xVar = f.xy ? (byName.get(f.autoXTitle) ?? -1) : -1;
  if (xSig) header.push(csvHeader(f.autoXTitle, f.xUnit));
  for (const c of cols) header.push(c.header);

  const sweepName = d.variables[0].name;
  const sweepUnit = d.variables[0].unit;
  const rangeOf = f.xy ? f.autoXTitle : sweepName;
  const rangeUnit = f.xy ? f.xUnit : sweepUnit;
  const lines = [
    csvComment('Tefitzco Plot export (plot.tefitzco.com)'),
    csvComment(`source: ${source || 'LTspice .raw file'} (${d.plotname})`),
    csvComment(`range: ${rangeOf} ${csvNumber(x0, 15)} to ${csvNumber(x1, 15)}${rangeUnit ? ` ${rangeUnit}` : ''}`),
    header.join(','),
  ];
  let rows = 0;
  runs.forEach((r, ri) => {
    const lead: string[] = stepped ? (named ? params[ri]!.map(([, v]) => csvNumber(v, 15)) : [String(r.k + 1)]) : [];
    for (let i = r.start; i < r.end; i++) {
      const inView = xSig ? xSig[i] >= x0 && xSig[i] <= x1 : sweep[i] >= x0 && sweep[i] <= x1;
      if (!inView) continue;
      const cells = [...lead, csvNumber(sweep[i], 15)];
      if (xSig) cells.push(csvNumber(xSig[i], digitsOf(xVar)));
      for (const c of cols) cells.push(csvNumber(c.y[i], c.digits));
      lines.push(cells.join(','));
      rows++;
    }
  });
  return { text: `${lines.join('\n')}\n`, rows, columns: header.length };
}

/** A file name from the .raw name: "rc_tran.raw" + "@2x.png" → "rc_tran@2x.png". */
export function exportName(rawName: string, suffix: string): string {
  const base = rawName.replace(/\.raw$/i, '') || 'plot';
  return `${base}${suffix}`;
}
