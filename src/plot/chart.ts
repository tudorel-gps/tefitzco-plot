// A plain SVG line chart, written for this tool. Always drawn on white with
// real <text> elements, so the same SVG serves the screen, printing and
// (later) the exports.

import { minMaxDecimate } from './decimate';
import { linearAxisFormat, linearTicks, logTickLabel, logTicks, type Format } from './ticks';

/**
 * Colour-blind-safe palette: the eight colours proposed by Okabe and Ito
 * ("Color Universal Design", 2002), reordered for contrast on white; the
 * yellow (#F0E442) is left out because it is too pale on white.
 */
export const PALETTE = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#000000'];

export interface Series {
  label: string;
  color: string;
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  /** Point range [start, end) to draw: one .step run, or everything. */
  start: number;
  end: number;
}

export interface ChartOptions {
  width: number;
  height: number;
  xLog: boolean;
  xTitle: string;
  xUnit: string;
  yTitle: string;
  yUnit: string;
  fontSize: number;
  lineWidth: number;
  format: Format;
  /** Accessible description of the chart. */
  description: string;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
let clipCounter = 0;

function el<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number>,
  parent?: Element,
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.appendChild(e);
  return e;
}

function text(parent: Element, content: string, attrs: Record<string, string | number>): SVGTextElement {
  const t = el('text', attrs, parent);
  t.textContent = content;
  return t;
}

/** Data range of all series (finite values only; x > 0 on a log axis). */
export function dataRange(series: Series[], xLog: boolean) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const s of series) {
    for (let i = s.start; i < s.end; i++) {
      const x = s.x[i];
      const y = s.y[i];
      if (!Number.isFinite(x) || !Number.isFinite(y) || (xLog && x <= 0)) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return { x0, x1, y0, y1 };
}

/** Padded y range: 5 % above and below, and a sensible span for flat lines. */
export function padRange(y0: number, y1: number): [number, number] {
  if (!Number.isFinite(y0) || !Number.isFinite(y1)) return [0, 1];
  if (y1 === y0) {
    const d = y0 === 0 ? 1 : Math.abs(y0) * 0.1;
    return [y0 - d, y1 + d];
  }
  const p = (y1 - y0) * 0.05;
  return [y0 - p, y1 + p];
}

const axisTitle = (title: string, unit: string) => (unit ? `${title} (${unit})` : title);

export function renderChart(series: Series[], o: ChartOptions): SVGSVGElement {
  const fs = o.fontSize;
  const svg = el('svg', {
    xmlns: SVG_NS,
    width: o.width,
    height: o.height,
    viewBox: `0 0 ${o.width} ${o.height}`,
    role: 'img',
    'font-family': 'Arial, Helvetica, sans-serif',
    'font-size': fs,
  });
  el('title', {}, svg).textContent = o.description;
  el('rect', { x: 0, y: 0, width: o.width, height: o.height, fill: '#ffffff' }, svg);

  const r = dataRange(series, o.xLog);
  const [ya, yb] = padRange(r.y0, r.y1);
  const xa = Number.isFinite(r.x0) ? r.x0 : o.xLog ? 1 : 0;
  const xb = Number.isFinite(r.x1) && r.x1 > xa ? r.x1 : o.xLog ? xa * 10 : xa + 1;

  const yTicks = linearTicks(ya, yb, Math.max(3, Math.round(o.height / 70)));
  const yFmt = linearAxisFormat(yTicks, o.yUnit, o.format);
  const maxLabel = Math.max(...yFmt.labels.map((l) => l.length), 1);
  const left = Math.round(fs * 2.2 + maxLabel * fs * 0.6 + 8);
  const right = 16;
  const top = 12;
  const bottom = Math.round(fs * 3.6);
  const pw = Math.max(10, o.width - left - right);
  const ph = Math.max(10, o.height - top - bottom);

  const lx = (v: number) => (o.xLog ? Math.log10(v) : v);
  const la = lx(xa);
  const lb = lx(xb);
  const X = (v: number) => left + ((lx(v) - la) / (lb - la)) * pw;
  const Y = (v: number) => top + ph - ((v - ya) / (yb - ya)) * ph;

  // Grid and ticks.
  const grid = el('g', { stroke: '#dddddd', 'stroke-width': 1 }, svg);
  const labels = el('g', { fill: '#222222' }, svg);
  for (let i = 0; i < yTicks.major.length; i++) {
    const py = Y(yTicks.major[i]);
    el('line', { x1: left, x2: left + pw, y1: py, y2: py }, grid);
    text(labels, yFmt.labels[i], { x: left - 6, y: py, 'text-anchor': 'end', 'dominant-baseline': 'middle' });
  }
  let xUnitText = o.xUnit;
  if (o.xLog) {
    const t = logTicks(xa, xb);
    for (const v of t.major) {
      el('line', { x1: X(v), x2: X(v), y1: top, y2: top + ph }, grid);
      text(labels, logTickLabel(v, o.format), { x: X(v), y: top + ph + fs + 4, 'text-anchor': 'middle' });
    }
    // Minor grid at 2..9 × each decade.
    const minor = el('g', { stroke: '#eeeeee', 'stroke-width': 1 }, svg);
    grid.before(minor);
    for (let e = Math.floor(Math.log10(xa)); e <= Math.ceil(Math.log10(xb)); e++) {
      for (let m = 2; m <= 9; m++) {
        const v = m * 10 ** e;
        if (v > xa && v < xb) el('line', { x1: X(v), x2: X(v), y1: top, y2: top + ph }, minor);
      }
    }
  } else {
    const t = linearTicks(xa, xb, Math.max(3, Math.round(pw / 90)));
    const f = linearAxisFormat(t, o.xUnit, o.format);
    xUnitText = f.unitText;
    t.major.forEach((v, i) => {
      el('line', { x1: X(v), x2: X(v), y1: top, y2: top + ph }, grid);
      text(labels, f.labels[i], { x: X(v), y: top + ph + fs + 4, 'text-anchor': 'middle' });
    });
  }

  // Frame and axis titles.
  el('rect', { x: left, y: top, width: pw, height: ph, fill: 'none', stroke: '#444444', 'stroke-width': 1 }, svg);
  text(labels, axisTitle(o.xTitle, xUnitText), { x: left + pw / 2, y: o.height - fs * 0.6, 'text-anchor': 'middle' });
  const cy = top + ph / 2;
  text(labels, axisTitle(o.yTitle, yFmt.unitText), {
    x: fs,
    y: cy,
    'text-anchor': 'middle',
    'dominant-baseline': 'middle',
    transform: `rotate(-90 ${fs} ${cy})`,
  });

  // Data, clipped to the plot area.
  const clipId = `plot-clip-${++clipCounter}`;
  const clip = el('clipPath', { id: clipId }, el('defs', {}, svg));
  el('rect', { x: left, y: top, width: pw, height: ph }, clip);
  const lines = el('g', { 'clip-path': `url(#${clipId})`, fill: 'none', 'stroke-width': o.lineWidth, 'stroke-linejoin': 'round' }, svg);
  for (const s of series) {
    const d = minMaxDecimate(s.x, s.y, s.start, s.end, pw, (v) => X(v) - left);
    let path = '';
    let pen = false;
    for (let i = 0; i < d.x.length; i++) {
      const xv = d.x[i];
      const yv = d.y[i];
      if (!Number.isFinite(yv) || (o.xLog && xv <= 0)) {
        pen = false;
        continue;
      }
      path += `${pen ? 'L' : 'M'}${X(xv).toFixed(1)} ${Y(yv).toFixed(1)}`;
      pen = true;
    }
    el('path', { d: path, stroke: s.color }, lines);
  }

  // Legend (top right, inside the plot) when there is more than one line.
  if (series.length > 1) {
    const rowH = fs * 1.4;
    const textW = Math.max(...series.map((s) => s.label.length)) * fs * 0.6;
    const w = 28 + textW + 10;
    const h = rowH * series.length + 6;
    const gx = left + pw - w - 6;
    const gy = top + 6;
    const g = el('g', {}, svg);
    el('rect', { x: gx, y: gy, width: w, height: h, fill: '#ffffff', 'fill-opacity': 0.9, stroke: '#bbbbbb' }, g);
    series.forEach((s, i) => {
      const ry = gy + 3 + rowH * (i + 0.5);
      el('line', { x1: gx + 6, x2: gx + 22, y1: ry, y2: ry, stroke: s.color, 'stroke-width': Math.max(2, o.lineWidth) }, g);
      text(g, s.label, { x: gx + 28, y: ry, 'dominant-baseline': 'middle', fill: '#222222' });
    });
  }
  return svg;
}
