// Plain SVG line charts, written for this tool. Always drawn on white with
// real <text> elements, so the same SVG serves the screen, printing and
// (later) the exports.

import { minMaxDecimate, pixelDedupe } from './decimate';
import { degreeStep, linearAxisFormat, linearTicks, logTickLabel, logTicks, type Format } from './ticks';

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

export interface Panel {
  series: Series[];
  yTitle: string;
  yUnit: string;
}

export interface FigureOptions {
  width: number;
  xLog: boolean;
  /** x is not ordered (X-Y plot): decimate by pixel, not by column. */
  xy: boolean;
  xTitle: string;
  xUnit: string;
  fontSize: number;
  lineWidth: number;
  format: Format;
  /** Accessible description of the figure. */
  description: string;
  /** Text shown when there is nothing to draw. */
  emptyText: string;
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

/** Data range of a set of series (finite values only; x > 0 on a log axis). */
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

/** Height of each panel for a figure `width` wide with `n` panels. */
export function panelHeight(width: number, n: number): number {
  if (n <= 1) return Math.round(Math.min(520, Math.max(280, width * 0.5)));
  return Math.round(Math.min(280, Math.max(170, width * 0.3)));
}

/**
 * The figure: panels stacked from top to bottom, sharing one x axis (same
 * range and grid; tick labels and title under the last panel only), each
 * with its own y axis.
 */
export function renderFigure(panels: Panel[], o: FigureOptions): SVGSVGElement {
  const fs = o.fontSize;
  const n = Math.max(1, panels.length);
  const ph = panelHeight(o.width, n);
  const gap = Math.round(fs * 0.9);
  const top = 12;
  const bottom = Math.round(fs * 3.6);
  const height = top + n * ph + (n - 1) * gap + bottom;
  const svg = el('svg', {
    xmlns: SVG_NS,
    width: o.width,
    height,
    viewBox: `0 0 ${o.width} ${height}`,
    role: 'img',
    'font-family': 'Arial, Helvetica, sans-serif',
    'font-size': fs,
  });
  el('title', {}, svg).textContent = o.description;
  el('rect', { x: 0, y: 0, width: o.width, height, fill: '#ffffff' }, svg);

  // Shared x range.
  const all = panels.flatMap((p) => p.series);
  const xr = dataRange(all, o.xLog);
  let xa = Number.isFinite(xr.x0) ? xr.x0 : o.xLog ? 1 : 0;
  let xb = Number.isFinite(xr.x1) && xr.x1 > xa ? xr.x1 : o.xLog ? xa * 10 : xa + 1;
  if (o.xy) [xa, xb] = padRange(xa, xb); // X-Y curves may touch both ends: leave a margin

  // Y axes first, to align every panel on the widest tick labels.
  const yAxes = panels.map((p) => {
    const r = dataRange(p.series, o.xLog);
    const [ya, yb] = padRange(r.y0, r.y1);
    const target = Math.max(3, Math.round(ph / 60));
    const step = p.yUnit === '°' ? degreeStep(yb - ya, target) : undefined;
    const ticks = linearTicks(ya, yb, target, step);
    return { ya, yb, ticks, fmt: linearAxisFormat(ticks, p.yUnit, o.format) };
  });
  const maxLabel = Math.max(1, ...yAxes.flatMap((a) => a.fmt.labels.map((l) => l.length)));
  const left = Math.round(fs * 2.2 + maxLabel * fs * 0.6 + 8);
  const right = 16;
  const pw = Math.max(10, o.width - left - right);

  const lx = (v: number) => (o.xLog ? Math.log10(v) : v);
  const la = lx(xa);
  const lb = lx(xb);
  const X = (v: number) => left + ((lx(v) - la) / (lb - la)) * pw;

  // x ticks (shared).
  let xUnitText = o.xUnit;
  let xMajor: number[] = [];
  let xLabels: string[] = [];
  const xMinor: number[] = [];
  if (o.xLog) {
    xMajor = logTicks(xa, xb).major;
    xLabels = xMajor.map((v) => logTickLabel(v, o.format));
    for (let e = Math.floor(Math.log10(xa)); e <= Math.ceil(Math.log10(xb)); e++) {
      for (let m = 2; m <= 9; m++) {
        const v = m * 10 ** e;
        if (v > xa && v < xb) xMinor.push(v);
      }
    }
  } else {
    const t = linearTicks(xa, xb, Math.max(3, Math.round(pw / 90)));
    const f = linearAxisFormat(t, o.xUnit, o.format);
    xMajor = t.major;
    xLabels = f.labels;
    xUnitText = f.unitText;
  }

  const labels = el('g', { fill: '#222222' }, svg);
  if (panels.length === 0) {
    text(labels, o.emptyText, { x: o.width / 2, y: top + ph / 2, 'text-anchor': 'middle', fill: '#666666' });
  }

  panels.forEach((p, k) => {
    const py0 = top + k * (ph + gap);
    const { ya, yb, ticks, fmt } = yAxes[k];
    const Y = (v: number) => py0 + ph - ((v - ya) / (yb - ya)) * ph;

    const minor = el('g', { stroke: '#eeeeee', 'stroke-width': 1 }, svg);
    for (const v of xMinor) el('line', { x1: X(v), x2: X(v), y1: py0, y2: py0 + ph }, minor);
    const grid = el('g', { stroke: '#dddddd', 'stroke-width': 1 }, svg);
    ticks.major.forEach((v, i) => {
      const y = Y(v);
      el('line', { x1: left, x2: left + pw, y1: y, y2: y }, grid);
      text(labels, fmt.labels[i], { x: left - 6, y, 'text-anchor': 'end', 'dominant-baseline': 'middle' });
    });
    xMajor.forEach((v, i) => {
      el('line', { x1: X(v), x2: X(v), y1: py0, y2: py0 + ph }, grid);
      if (k === panels.length - 1) text(labels, xLabels[i], { x: X(v), y: py0 + ph + fs + 4, 'text-anchor': 'middle' });
    });
    el('rect', { x: left, y: py0, width: pw, height: ph, fill: 'none', stroke: '#444444', 'stroke-width': 1 }, svg);
    const cy = py0 + ph / 2;
    text(labels, axisTitle(p.yTitle, fmt.unitText), {
      x: fs,
      y: cy,
      'text-anchor': 'middle',
      'dominant-baseline': 'middle',
      transform: `rotate(-90 ${fs} ${cy})`,
    });

    // Data, clipped to the panel.
    const clipId = `plot-clip-${++clipCounter}`;
    const clip = el('clipPath', { id: clipId }, el('defs', {}, svg));
    el('rect', { x: left, y: py0, width: pw, height: ph }, clip);
    const lines = el('g', { 'clip-path': `url(#${clipId})`, fill: 'none', 'stroke-width': o.lineWidth, 'stroke-linejoin': 'round' }, svg);
    for (const s of p.series) {
      const d = o.xy
        ? pixelDedupe(s.x, s.y, s.start, s.end, (x, y) => [X(x), Y(y)])
        : minMaxDecimate(s.x, s.y, s.start, s.end, pw, (v) => X(v) - left);
      let path = '';
      let pen = false;
      for (let i = 0; i < d.x.length; i++) {
        const xv = d.x[i];
        const yv = d.y[i];
        if (!Number.isFinite(yv) || !Number.isFinite(xv) || (o.xLog && xv <= 0)) {
          pen = false;
          continue;
        }
        path += `${pen ? 'L' : 'M'}${X(xv).toFixed(1)} ${Y(yv).toFixed(1)}`;
        pen = true;
      }
      el('path', { d: path, stroke: s.color }, lines);
    }

    // Legend (top right, inside the panel) when there is more than one line.
    if (p.series.length > 1) {
      const rowH = fs * 1.4;
      const textW = Math.max(...p.series.map((s) => s.label.length)) * fs * 0.6;
      const w = 28 + textW + 10;
      const h = rowH * p.series.length + 6;
      const gx = left + pw - w - 6;
      const gy = py0 + 6;
      const g = el('g', {}, svg);
      el('rect', { x: gx, y: gy, width: w, height: h, fill: '#ffffff', 'fill-opacity': 0.9, stroke: '#bbbbbb' }, g);
      p.series.forEach((s, i) => {
        const ry = gy + 3 + rowH * (i + 0.5);
        el('line', { x1: gx + 6, x2: gx + 22, y1: ry, y2: ry, stroke: s.color, 'stroke-width': Math.max(2, o.lineWidth) }, g);
        text(g, s.label, { x: gx + 28, y: ry, 'dominant-baseline': 'middle', fill: '#222222' });
      });
    }
  });

  if (panels.length > 0) {
    text(labels, axisTitle(o.xTitle, xUnitText), { x: left + pw / 2, y: height - fs * 0.6, 'text-anchor': 'middle' });
  }
  return svg;
}
