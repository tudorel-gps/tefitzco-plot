// Plain SVG line charts, written for this tool. Always drawn on white with
// real <text> elements, so the same SVG serves the screen, printing and
// (later) the exports.

import { interpAt } from '../analysis/interp';
import { minMaxDecimate, pixelDedupe, visibleIndexRange } from './decimate';
import {
  degreeStep,
  linearAxisFormat,
  linearMinorTicks,
  linearTicks,
  logMinorTicks,
  logTickLabel,
  logTicks,
  type Format,
} from './ticks';

/**
 * Colour-blind-safe palette: the eight colours proposed by Okabe and Ito
 * ("Color Universal Design", 2002), reordered for contrast on white; the
 * yellow (#F0E442) is left out because it is too pale on white.
 */
export const PALETTE = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#000000'];

/**
 * Dash patterns (in units of the line width) that tell lines of the same
 * colour apart: with .step, colour is the run and the dash is the signal.
 */
export const DASHES: (number[] | null)[] = [null, [6, 3], [1.5, 2.5], [8, 3, 1.5, 3]];

/**
 * Viridis (van der Walt and Smith, matplotlib), as stops every 0.1. A
 * sequential scale that stays readable for colour-blind readers and in
 * grey print; it is used for many .step runs, ordered like the runs.
 */
const VIRIDIS = ['#440154', '#482475', '#414487', '#355f8d', '#2a788e', '#21918c', '#22a884', '#44bf70', '#7ad151', '#bddf26', '#fde725'];

/** Colour at t in [0, 1] of viridis, interpolated in RGB between the stops. */
export function viridis(t: number): string {
  const u = Math.max(0, Math.min(1, t)) * (VIRIDIS.length - 1);
  const i = Math.min(VIRIDIS.length - 2, Math.floor(u));
  const f = u - i;
  const rgb = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  const a = rgb(VIRIDIS[i]);
  const b = rgb(VIRIDIS[i + 1]);
  return `#${a.map((v, k) => Math.round(v + f * (b[k] - v)).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Colours for n .step runs: the qualitative palette while it lasts (7),
 * else viridis from dark violet to green (stopping at 0.8: the yellow end
 * is too pale on white), so neighbouring runs get neighbouring colours.
 */
export function runColors(n: number): string[] {
  if (n <= PALETTE.length) return PALETTE.slice(0, n);
  return Array.from({ length: n }, (_, k) => viridis((0.8 * k) / (n - 1)));
}

export interface LegendItem {
  label: string;
  color: string;
  dash?: number[] | null;
}

/** Where the legend goes: inside the plot in its emptiest corner, under the figure, or nowhere. */
export type LegendPlace = 'auto' | 'inside' | 'below' | 'off';

export interface Series {
  label: string;
  color: string;
  /** Dash pattern in line widths, or null/undefined for solid. */
  dash?: number[] | null;
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  /** Point range [start, end) to draw: one .step run, or everything. */
  start: number;
  end: number;
  /** The sweep variable (time, frequency, DC source) of each point: cursors are placed on it. */
  param?: ArrayLike<number>;
  /** Index of the plotted variable in the file (for exports). */
  signal?: number;
}

export interface Panel {
  series: Series[];
  yTitle: string;
  yUnit: string;
  /** Manual range, or null for automatic (fitted to the visible data). */
  yRange: [number, number] | null;
  yLog: boolean;
  /** Legend entries; by default one per series when there is more than one. */
  legend?: LegendItem[];
  /** The unit symbol to print in the axis title instead of yUnit (the SI prefix stays). */
  unitLabel?: string;
}

/** The legend entries of a panel (none for a single line). */
export function legendItems(p: Panel): LegendItem[] {
  if (p.legend) return p.legend;
  return p.series.length > 1 ? p.series.map((s) => ({ label: s.label, color: s.color, dash: s.dash })) : [];
}

/** More entries than this: in 'auto', the legend goes under the figure. */
export const INSIDE_MAX = 6;

/**
 * The corner of a w × h plot where a legend box of bw × bh covers the
 * fewest drawn points (pixel positions relative to the plot's top left).
 * Ties keep the earlier corner: top right, top left, bottom right, bottom left.
 */
export function bestCorner(points: [number, number][], w: number, h: number, bw: number, bh: number, pad = 6): { x: number; y: number } {
  const corners = [
    { x: w - bw - pad, y: pad },
    { x: pad, y: pad },
    { x: w - bw - pad, y: h - bh - pad },
    { x: pad, y: h - bh - pad },
  ];
  let best = corners[0];
  let bestN = Infinity;
  for (const c of corners) {
    let k = 0;
    for (const [px, py] of points) if (px >= c.x && px <= c.x + bw && py >= c.y && py <= c.y + bh) k++;
    if (k < bestN) {
      bestN = k;
      best = c;
    }
  }
  return best;
}

export interface FigureOptions {
  width: number;
  xLog: boolean;
  /** Manual x range (zoom), or null for the whole data. */
  xRange: [number, number] | null;
  /** x is not ordered (X-Y plot): decimate by pixel, not by column. */
  xy: boolean;
  xTitle: string;
  xUnit: string;
  grid: boolean;
  minorGrid: boolean;
  fontSize: number;
  lineWidth: number;
  format: Format;
  /** Accessible description of the figure. */
  description: string;
  /** Text shown when there is nothing to draw. */
  emptyText: string;
  /** Cursors, as values of the sweep variable (series.param). */
  cursors?: { label: string; at: number }[];
  /** Interpolate the sweep variable in log10 (frequency on a Bode plot). */
  paramLog?: boolean;
  legend?: LegendPlace;
  /** Figure title, centred above the plots; empty for none. */
  title?: string;
  /** The unit symbol to print in the x axis title instead of xUnit. */
  xUnitLabel?: string;
}

/** Where things were drawn: lets the page turn a mouse position into data. */
export interface FigureLayout {
  left: number;
  plotWidth: number;
  xRange: [number, number];
  xLog: boolean;
  panels: { top: number; height: number; yRange: [number, number]; yLog: boolean }[];
  /** Pixel x of each cursor's line (stacked plots; null in X-Y or when off-screen). */
  cursorPx: (number | null)[];
}

/** Pixel position of a data point in panel k of a drawn figure. */
export function pixelMapper(L: FigureLayout, k: number): (x: number, y: number) => [number, number] {
  const p = L.panels[k];
  const lx = (v: number) => (L.xLog ? Math.log10(v) : v);
  const ly = (v: number) => (p.yLog ? Math.log10(v) : v);
  const [xa, xb] = L.xRange.map(lx);
  const [ya, yb] = p.yRange.map(ly);
  return (x, y) => [L.left + ((lx(x) - xa) / (xb - xa)) * L.plotWidth, p.top + p.height - ((ly(y) - ya) / (yb - ya)) * p.height];
}

const SVG_NS = 'http://www.w3.org/2000/svg';
let clipCounter = 0;

function el<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number>,
  parent?: Element,
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, attrText(v));
  parent?.appendChild(e);
  return e;
}

/** Numbers in attributes with at most 2 decimals: 1/100 px is far below what any output shows. */
export function attrText(v: string | number): string {
  return typeof v === 'number' ? String(Math.round(v * 100) / 100) : v;
}

function text(parent: Element, content: string, attrs: Record<string, string | number>): SVGTextElement {
  const t = el('text', attrs, parent);
  t.textContent = content;
  return t;
}

const usable = (v: number, log: boolean) => Number.isFinite(v) && (!log || v > 0);

/** Range of x over all series (finite values; positive ones on a log axis). */
export function xDataRange(series: Series[], xLog: boolean): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of series) {
    for (let i = s.start; i < s.end; i++) {
      const x = s.x[i];
      if (!usable(x, xLog) || !Number.isFinite(s.y[i])) continue;
      if (x < lo) lo = x;
      if (x > hi) hi = x;
    }
  }
  return [lo, hi];
}

/**
 * Range of y over the points whose x is in [x0, x1] (what is visible), so an
 * automatic y axis follows a zoom. `ordered` x allows a binary search.
 */
export function yDataRange(series: Series[], x0: number, x1: number, xLog: boolean, yLog: boolean, ordered: boolean): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of series) {
    const [i0, i1] = ordered ? visibleIndexRange(s.x, s.start, s.end, x0, x1) : [s.start, s.end];
    for (let i = i0; i < i1; i++) {
      const x = s.x[i];
      const y = s.y[i];
      if (!(x >= x0 && x <= x1) || !usable(x, xLog) || !usable(y, yLog)) continue;
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
  }
  return [lo, hi];
}

/** Padded range: 5 % on each side (in log space for log axes), and a sensible span for a flat line. */
export function padRange(y0: number, y1: number, log = false): [number, number] {
  if (log) {
    if (!(y0 > 0) || !(y1 > 0)) return [1, 10];
    const [a, b] = padRange(Math.log10(y0), Math.log10(y1));
    return [10 ** a, 10 ** b];
  }
  if (!Number.isFinite(y0) || !Number.isFinite(y1)) return [0, 1];
  if (y1 === y0) {
    const d = y0 === 0 ? 1 : Math.abs(y0) * 0.1;
    return [y0 - d, y1 + d];
  }
  const p = (y1 - y0) * 0.05;
  return [y0 - p, y1 + p];
}

/** The x range drawn: the manual one if valid, else the data (padded for X-Y). */
export function figureXRange(series: Series[], o: Pick<FigureOptions, 'xLog' | 'xRange' | 'xy'>): [number, number] {
  const r = o.xRange;
  if (r && r[1] > r[0] && (!o.xLog || r[0] > 0)) return r;
  const [lo, hi] = xDataRange(series, o.xLog);
  if (!Number.isFinite(lo)) return o.xLog ? [1, 10] : [0, 1];
  if (hi === lo || o.xy) return padRange(lo, hi, o.xLog);
  return [lo, hi];
}

/** The y range drawn for a panel: the manual one if valid, else the visible data, padded. */
export function panelYRange(p: Panel, x0: number, x1: number, xLog: boolean, ordered: boolean): [number, number] {
  const r = p.yRange;
  if (r && r[1] > r[0] && (!p.yLog || r[0] > 0)) return r;
  const [lo, hi] = yDataRange(p.series, x0, x1, xLog, p.yLog, ordered);
  return padRange(lo, hi, p.yLog);
}

const axisTitle = (title: string, unit: string) => (unit ? `${title} (${unit})` : title);

/**
 * The unit part of an axis title with the symbol replaced by the user's,
 * keeping the SI prefix chosen for the axis: "ms" with s → sec gives "msec".
 */
export function relabelUnit(unitText: string, unit: string, label: string | undefined): string {
  if (!label) return unitText;
  if (unit && unitText.endsWith(unit)) return unitText.slice(0, unitText.length - unit.length) + label;
  return unitText ? `${unitText} ${label}` : label;
}

/** Height of each panel for a figure `width` wide with `n` panels. */
export function panelHeight(width: number, n: number): number {
  if (n <= 1) return Math.round(Math.min(520, Math.max(280, width * 0.5)));
  return Math.round(Math.min(280, Math.max(170, width * 0.3)));
}

interface AxisTicks {
  major: number[];
  labels: string[];
  minor: number[];
  unitText: string;
}

function axisTicks(a: number, b: number, log: boolean, unit: string, f: Format, target: number): AxisTicks {
  if (log) {
    const major = logTicks(a, b).major;
    return { major, labels: major.map((v) => logTickLabel(v, f)), minor: logMinorTicks(a, b, major), unitText: unit };
  }
  const deg = unit === '°';
  const t = linearTicks(a, b, target, deg ? degreeStep(b - a, target) : undefined);
  const fm = linearAxisFormat(t, unit, f);
  return { major: t.major, labels: fm.labels, minor: linearMinorTicks(a, b, t.step, deg), unitText: fm.unitText };
}

/**
 * The figure: panels stacked from top to bottom, sharing one x axis (same
 * range and grid; tick labels and title under the last panel only), each
 * with its own y axis.
 */
export function renderFigure(panels: Panel[], o: FigureOptions): { svg: SVGSVGElement; layout: FigureLayout } {
  const fs = o.fontSize;
  const n = Math.max(1, panels.length);
  const ph = panelHeight(o.width, n);
  const gap = Math.round(fs * 0.9);
  const title = (o.title ?? '').trim();
  const top = 12 + (title ? Math.round(fs * 2) : 0);
  const rowH = fs * 1.4;
  const swatchW = 30;
  const charW = fs * 0.6;

  // Legend: inside each plot when short enough, else once under the figure
  // (the entries of every plot, each once), in as many columns as fit.
  const place = o.legend ?? 'auto';
  const perPanel = panels.map(legendItems);
  const inside = place === 'inside' || (place === 'auto' && perPanel.every((l) => l.length <= INSIDE_MAX));
  const below: LegendItem[] = [];
  if (place !== 'off' && !inside) {
    const seen = new Set<string>();
    for (const it of perPanel.flat()) {
      const key = `${it.label}|${it.color}|${(it.dash ?? []).join(',')}`;
      if (!seen.has(key)) {
        seen.add(key);
        below.push(it);
      }
    }
  }
  const itemW = swatchW + Math.max(0, ...below.map((i) => i.label.length)) * charW + 18;
  const cols = Math.max(1, Math.floor((o.width - 40) / itemW));
  const belowRows = Math.ceil(below.length / cols);
  const bottom = Math.round(fs * 3.6) + (belowRows ? Math.round(belowRows * rowH + fs * 0.4) : 0);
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
  if (title) text(svg, title, { x: o.width / 2, y: 12 + fs * 1.1, 'text-anchor': 'middle', 'font-size': Math.round(fs * 1.25), 'font-weight': 'bold', fill: '#111111' });

  const [xa, xb] = figureXRange(
    panels.flatMap((p) => p.series),
    o,
  );
  const ordered = !o.xy;

  // y axes first, to align every panel on the widest tick labels.
  const target = Math.max(3, Math.round(ph / 60));
  const yAxes = panels.map((p) => {
    const [ya, yb] = panelYRange(p, xa, xb, o.xLog, ordered);
    return { ya, yb, t: axisTicks(ya, yb, p.yLog, p.yUnit, o.format, target) };
  });
  const maxLabel = Math.max(1, ...yAxes.flatMap((a) => a.t.labels.map((l) => l.length)));
  const left = Math.round(fs * 2.2 + maxLabel * fs * 0.6 + 8);
  const right = 16;
  const pw = Math.max(10, o.width - left - right);

  const lx = (v: number) => (o.xLog ? Math.log10(v) : v);
  const la = lx(xa);
  const lb = lx(xb);
  const X = (v: number) => left + ((lx(v) - la) / (lb - la)) * pw;
  const xt = axisTicks(xa, xb, o.xLog, o.xUnit, o.format, Math.max(3, Math.round(pw / 90)));

  const labels = el('g', { fill: '#222222' }, svg);
  if (panels.length === 0) {
    text(labels, o.emptyText, { x: o.width / 2, y: top + ph / 2, 'text-anchor': 'middle', fill: '#666666' });
  }
  const layout: FigureLayout = { left, plotWidth: pw, xRange: [xa, xb], xLog: o.xLog, panels: [], cursorPx: [] };
  const cursors = o.cursors ?? [];
  const pLog = o.paramLog ?? false;

  panels.forEach((p, k) => {
    const py0 = top + k * (ph + gap);
    const { ya, yb, t } = yAxes[k];
    layout.panels.push({ top: py0, height: ph, yRange: [ya, yb], yLog: p.yLog });
    const ly = (v: number) => (p.yLog ? Math.log10(v) : v);
    const lya = ly(ya);
    const lyb = ly(yb);
    const Y = (v: number) => py0 + ph - ((ly(v) - lya) / (lyb - lya)) * ph;
    const inX = (v: number) => v >= xa && v <= xb;
    const inY = (v: number) => v >= ya && v <= yb;

    // Grids: minor (lighter) under major.
    if (o.minorGrid) {
      const minor = el('g', { stroke: '#eeeeee', 'stroke-width': 1 }, svg);
      for (const v of xt.minor.filter(inX)) el('line', { x1: X(v), x2: X(v), y1: py0, y2: py0 + ph }, minor);
      for (const v of t.minor.filter(inY)) el('line', { x1: left, x2: left + pw, y1: Y(v), y2: Y(v) }, minor);
    }
    const grid = el('g', { stroke: o.grid ? '#dddddd' : '#444444', 'stroke-width': 1 }, svg);
    const tick = 6;
    t.major.forEach((v, i) => {
      const y = Y(v);
      if (o.grid) el('line', { x1: left, x2: left + pw, y1: y, y2: y }, grid);
      else el('line', { x1: left, x2: left + tick, y1: y, y2: y }, grid);
      text(labels, t.labels[i], { x: left - 6, y, 'text-anchor': 'end', 'dominant-baseline': 'middle' });
    });
    xt.major.forEach((v, i) => {
      const x = X(v);
      if (o.grid) el('line', { x1: x, x2: x, y1: py0, y2: py0 + ph }, grid);
      else el('line', { x1: x, x2: x, y1: py0 + ph - tick, y2: py0 + ph }, grid);
      if (k === panels.length - 1) text(labels, xt.labels[i], { x, y: py0 + ph + fs + 4, 'text-anchor': 'middle' });
    });
    el('rect', { x: left, y: py0, width: pw, height: ph, fill: 'none', stroke: '#444444', 'stroke-width': 1 }, svg);
    const cy = py0 + ph / 2;
    text(labels, axisTitle(p.yTitle, relabelUnit(t.unitText, p.yUnit, p.unitLabel)), {
      x: fs,
      y: cy,
      'text-anchor': 'middle',
      'dominant-baseline': 'middle',
      transform: `rotate(-90 ${fs} ${cy})`,
    });

    // Data, clipped to the panel; only the visible part is decimated.
    const clipId = `plot-clip-${++clipCounter}`;
    const clip = el('clipPath', { id: clipId }, el('defs', {}, svg));
    el('rect', { x: left, y: py0, width: pw, height: ph }, clip);
    const lines = el('g', { 'clip-path': `url(#${clipId})`, fill: 'none', 'stroke-width': o.lineWidth, 'stroke-linejoin': 'round' }, svg);
    const ok = (xv: number, yv: number) => usable(xv, o.xLog) && usable(yv, p.yLog);
    // Drawn points relative to the panel, for placing the legend where it hides least.
    const drawn: [number, number][] = [];
    for (const s of p.series) {
      let d;
      if (o.xy) {
        const box = { x0: left, y0: py0, x1: left + pw, y1: py0 + ph };
        d = pixelDedupe(s.x, s.y, s.start, s.end, (xv, yv) => (ok(xv, yv) ? [X(xv), Y(yv)] : [Number.NaN, Number.NaN]), box);
      } else {
        const [i0, i1] = visibleIndexRange(s.x, s.start, s.end, xa, xb);
        d = minMaxDecimate(s.x, s.y, i0, i1, pw, (v) => X(v) - left);
      }
      let path = '';
      let pen = false;
      for (let i = 0; i < d.x.length; i++) {
        const xv = d.x[i];
        const yv = d.y[i];
        if (!ok(xv, yv)) {
          pen = false;
          continue;
        }
        // Keep far-away points finite for the SVG parser; the clip hides them.
        const px = Math.max(-1e5, Math.min(1e5, X(xv)));
        const py = Math.max(-1e5, Math.min(1e5, Y(yv)));
        path += `${pen ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`;
        pen = true;
        drawn.push([px - left, py - py0]);
      }
      const attrs: Record<string, string | number> = { d: path, stroke: s.color };
      if (s.dash) attrs['stroke-dasharray'] = s.dash.map((v) => v * o.lineWidth).join(' ');
      el('path', attrs, lines);
    }

    // Cursor markers: where each line is at each cursor (full data, interpolated).
    const marks = el('g', { 'clip-path': `url(#${clipId})` }, svg);
    for (const c of cursors) {
      for (const sr of p.series) {
        const param = sr.param ?? sr.x;
        const yv = interpAt(param, sr.y, sr.start, sr.end, c.at, pLog);
        const xv = o.xy ? interpAt(param, sr.x, sr.start, sr.end, c.at, pLog) : c.at;
        if (!ok(xv, yv)) continue;
        el('circle', { cx: X(xv).toFixed(1), cy: Y(yv).toFixed(1), r: 3.5, fill: '#ffffff', stroke: sr.color, 'stroke-width': 1.5 }, marks);
        if (o.xy) text(marks, c.label, { x: (X(xv) + 6).toFixed(1), y: (Y(yv) - 6).toFixed(1), fill: '#222222', 'font-weight': 'bold' });
      }
    }

    // Legend inside the panel, in the corner that hides the fewest drawn points.
    const items = perPanel[k];
    if (inside && items.length > 0) {
      const w = swatchW + Math.max(...items.map((s) => s.label.length)) * charW + 10;
      const h = rowH * items.length + 6;
      const c = bestCorner(drawn, pw, ph, w, h);
      const g = el('g', {}, svg);
      el('rect', { x: left + c.x, y: py0 + c.y, width: w, height: h, fill: '#ffffff', 'fill-opacity': 0.9, stroke: '#bbbbbb' }, g);
      items.forEach((s, i) => legendRow(g, s, left + c.x + 6, py0 + c.y + 3 + rowH * (i + 0.5)));
    }
  });

  // Cursor lines across every panel (not in X-Y, where the cursor is a point on each curve).
  if (panels.length > 0) {
    const y0 = top;
    const y1 = top + n * ph + (n - 1) * gap;
    for (const c of cursors) {
      const onScreen = !o.xy && c.at >= xa && c.at <= xb && (!o.xLog || c.at > 0);
      layout.cursorPx.push(onScreen ? X(c.at) : null);
      if (!onScreen) continue;
      const cx = X(c.at).toFixed(1);
      el('line', { x1: cx, x2: cx, y1: y0, y2: y1, stroke: '#333333', 'stroke-width': 1, 'stroke-dasharray': '5 3' }, svg);
      el('rect', { x: X(c.at) - fs * 0.55, y: y0, width: fs * 1.1, height: fs * 1.25, fill: '#333333' }, svg);
      text(svg, c.label, { x: cx, y: y0 + fs * 0.95, 'text-anchor': 'middle', fill: '#ffffff', 'font-weight': 'bold' });
    }
  }

  if (panels.length > 0) {
    const titleY = top + n * ph + (n - 1) * gap + Math.round(fs * 3.6) - fs * 0.6;
    text(labels, axisTitle(o.xTitle, relabelUnit(xt.unitText, o.xUnit, o.xUnitLabel)), { x: left + pw / 2, y: titleY, 'text-anchor': 'middle' });
    // Legend under the figure, filled row by row, centred.
    const g = el('g', {}, svg);
    const used = Math.min(cols, below.length) * itemW;
    const x0 = Math.max(4, (o.width - used) / 2);
    below.forEach((it, i) => legendRow(g, it, x0 + (i % cols) * itemW, titleY + fs * 0.4 + rowH * (Math.floor(i / cols) + 0.5)));
  }
  return { svg, layout };

  function legendRow(g: SVGElement, it: LegendItem, x: number, y: number): void {
    const lw = Math.max(2, o.lineWidth);
    const a: Record<string, string | number> = { x1: x, x2: x + swatchW - 8, y1: y, y2: y, stroke: it.color, 'stroke-width': lw };
    if (it.dash) a['stroke-dasharray'] = it.dash.map((v) => v * lw).join(' ');
    el('line', a, g);
    text(g, it.label, { x: x + swatchW - 2, y, 'dominant-baseline': 'middle', fill: '#222222' });
  }
}

/** The data x under a pixel x of the figure (for zooming with the mouse). */
export function xAtPixel(layout: FigureLayout, px: number): number {
  const f = (px - layout.left) / layout.plotWidth;
  const [a, b] = layout.xRange;
  return layout.xLog ? 10 ** (Math.log10(a) + f * (Math.log10(b) - Math.log10(a))) : a + f * (b - a);
}
