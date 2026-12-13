import './style.css';
import { WORDS, applyWords, fill, initialLang, type Lang, type Words } from './i18n';
import { nearestPoint } from './analysis/interp';
import { exportName, pdfSvgFile, svgFile, visibleCsv } from './export/files';
import { pixelMapper, renderFigure, runColors, xAtPixel, type FigureLayout, type LegendPlace } from './plot/chart';
import { formatSI, formatValue, numText, parseSI } from './plot/ticks';
import { applyTheme, loadPrefs, savePrefs, type ThemePref } from './prefs';
import { parseInWorker } from './raw/client';
import type { Analysis, RawData, RawIssue } from './raw/parse';
import type { LoadErrorCode } from './raw/protocol';
import { CALC_URL, LAB_URL, REPO_URL, TOOL_NAME } from './site';
import {
  MAX_PANELS,
  addPanel,
  bodeSummary,
  buildFigure,
  measurements,
  toggleRun,
  styleLines,
  clampStyle,
  FONT_SIZE,
  LINE_WIDTH,
  readout,
  filterSignals,
  hasPositive,
  initialState,
  logAllowed,
  modesFor,
  plotKind,
  removePanel,
  setMode,
  setXVar,
  signalIndexes,
  toggleSignal,
  yAxisOf,
  type AxisSetting,
  type FigureModel,
  type Mode,
  type ViewState,
} from './ui/view';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const langEl = $<HTMLSelectElement>('lang');
const themeEl = $<HTMLSelectElement>('theme');
const fileInput = $<HTMLInputElement>('file-input');
const statusEl = $('file-status');
const workspace = $('workspace');
const searchEl = $<HTMLInputElement>('signal-search');
const listEl = $<HTMLUListElement>('signal-list');
const noMatchEl = $('no-match');
const plotEl = $('plot');
const signalsTitle = $('signals-title');
const modeEl = $<HTMLSelectElement>('mode');
const modeWrap = $('mode-wrap');
const xvarEl = $<HTMLSelectElement>('xvar');
const xvarWrap = $('xvar-wrap');
const tabsEl = $('panel-tabs');
const addPanelBtn = $<HTMLButtonElement>('add-panel');
const removePanelBtn = $<HTMLButtonElement>('remove-panel');
const toolsEl = $('plot-tools');
const resetZoomBtn = $<HTMLButtonElement>('reset-zoom');
const zoomBox = $('zoom-box');
const zoomHint = $('zoom-hint');
const cursorPanel = $('cursor-panel');
const exportPanel = $('export-panel');
const exportStatus = $('export-status');
const expWidthEl = $<HTMLInputElement>('exp-width');
const measurePanel = $('measure-panel');
const measureWindow = $('measure-window');
const measureHead = $<HTMLTableSectionElement>('measure-head');
const measureBody = $<HTMLTableSectionElement>('measure-body');
const cursorInputs = [$<HTMLInputElement>('cursor-a'), $<HTMLInputElement>('cursor-b')];
const placeCursorsBtn = $<HTMLButtonElement>('place-cursors');
const clearCursorsBtn = $<HTMLButtonElement>('clear-cursors');
const readoutHead = $<HTMLTableSectionElement>('readout-head');
const readoutBody = $<HTMLTableSectionElement>('readout-body');
const readoutNote = $('readout-note');
const bodePanel = $('bode-results');
const bodeList = $<HTMLUListElement>('bode-list');
const axesPanel = $<HTMLDetailsElement>('axes-panel');
const axesRows = $<HTMLTableSectionElement>('axes-rows');
const gridEl = $<HTMLInputElement>('grid');
const minorGridEl = $<HTMLInputElement>('minor-grid');
const legendPlaceEl = $<HTMLSelectElement>('legend-place');
const stylePanel = $<HTMLDetailsElement>('style-panel');
const figTitleEl = $<HTMLInputElement>('fig-title');
const fontSizeEl = $<HTMLInputElement>('font-size');
const lineWidthEl = $<HTMLInputElement>('line-width');
const labelRowsEl = $<HTMLTableSectionElement>('label-rows');
const colorList = $<HTMLUListElement>('color-list');
const resetColorsBtn = $<HTMLButtonElement>('reset-colors');
const runsBox = $<HTMLFieldSetElement>('runs-box');
const runList = $<HTMLUListElement>('run-list');
const runsAllBtn = $<HTMLButtonElement>('runs-all');
const runsFirstBtn = $<HTMLButtonElement>('runs-first');
const opTable = $<HTMLTableElement>('op-table');

const prefs = loadPrefs();
let lang: Lang = initialLang(prefs.lang ?? null, navigator.languages ?? [navigator.language]);
const w = (): Words => WORDS[lang];
const fmt = () => ({ decimal: lang === 'ro' ? ',' : '.' });

/** The open file and what the person chose. */
interface Doc {
  name: string;
  logName?: string;
  stepLabelsMatched: boolean;
  data: RawData;
  view: ViewState;
}
let doc: Doc | undefined;
/** Last status message, kept as a function so it follows language changes. */
let status: { text: () => string; error: boolean } | undefined;

const ANALYSIS_KEY: Record<Analysis, keyof Words> = {
  tran: 'anTran',
  ac: 'anAc',
  dc: 'anDc',
  op: 'anOp',
  noise: 'anNoise',
  tf: 'anTf',
  unknown: 'anUnknown',
};

const ERROR_KEY: Record<LoadErrorCode, keyof Words> = {
  empty: 'errEmpty',
  notRaw: 'errNotRaw',
  badHeader: 'errBadHeader',
  noVariables: 'errNoVariables',
  noData: 'errNoData',
  truncated: 'errTruncated',
  fastaccessTruncated: 'errFastaccessTruncated',
  tooLong: 'errTooLong',
  badValue: 'errBadValue',
  internal: 'errInternal',
};

function setStatus(text: () => string, error = false): void {
  status = { text, error };
  showStatus();
}

function showStatus(): void {
  statusEl.textContent = status?.text() ?? '';
  statusEl.classList.toggle('error', !!status?.error);
}

function fileSummary(d: Doc): string {
  const nf = new Intl.NumberFormat(lang);
  const parts = [
    fill(w().fileInfo, {
      name: d.name,
      analysis: w()[ANALYSIS_KEY[d.data.analysis]],
      vars: d.data.variables.length,
      points: nf.format(d.data.numPoints),
    }),
  ];
  const runs = d.data.runs.length;
  if (runs > 1) {
    const key = d.stepLabelsMatched ? 'runsLabelled' : d.logName ? 'runsLogMismatch' : 'runsUnlabelled';
    parts.push(fill(w()[key], { runs, log: d.logName ?? '' }));
  }
  for (const issue of d.data.warnings) parts.push(issueText(issue));
  return parts.join(' · ');
}

function issueText(issue: RawIssue | { code: LoadErrorCode; detail?: string }): string {
  return fill(w()[ERROR_KEY[issue.code]], { detail: issue.detail ?? '' });
}

async function openFiles(files: File[]): Promise<void> {
  const raw = files.find((f) => /\.raw$/i.test(f.name));
  if (!raw) {
    setStatus(() => w().noRaw, true);
    return;
  }
  const base = raw.name.replace(/\.raw$/i, '').toLowerCase();
  const logs = files.filter((f) => /\.log$/i.test(f.name));
  const log = logs.find((f) => f.name.replace(/\.log$/i, '').toLowerCase() === base) ?? (logs.length === 1 ? logs[0] : undefined);
  setStatus(() => fill(w().reading, { name: raw.name }));
  let buffers: [ArrayBuffer, ArrayBuffer | undefined];
  try {
    buffers = await Promise.all([raw.arrayBuffer(), log?.arrayBuffer()]);
  } catch {
    setStatus(() => fill(w().errRead, { name: raw.name }), true);
    return;
  }
  const res = await parseInWorker({ raw: buffers[0], log: buffers[1] });
  if (!res.ok) {
    setStatus(() => `${raw.name}: ${issueText(res)}`, true);
    return;
  }
  const d: Doc = {
    name: raw.name,
    logName: log?.name,
    stepLabelsMatched: res.stepLabelsMatched,
    data: res.data,
    view: initialState(res.data),
  };
  // Line width and font size are a habit, not a property of the file: keep them.
  if (doc) {
    d.view.style.lineWidth = doc.view.style.lineWidth;
    d.view.style.fontSize = doc.view.style.fontSize;
  }
  // A field being edited would otherwise keep the old file's text.
  if (document.activeElement instanceof HTMLElement && document.activeElement.closest('.plot-area')) document.activeElement.blur();
  colorList.dataset.sig = '';
  doc = d;
  searchEl.value = '';
  setStatus(() => fileSummary(d), d.data.warnings.length > 0);
  workspace.hidden = false;
  renderAll();
}

function renderAll(): void {
  renderTools();
  renderSignals();
  renderPlot();
}

const MODE_KEY: Record<Mode, keyof Words> = { stack: 'modeStack', xy: 'modeXy', bode: 'modeBode' };

function renderTools(): void {
  if (!doc) return;
  const d = doc.data;
  const v = doc.view;
  const modes = modesFor(d);
  toolsEl.hidden = modes.length === 0;
  modeWrap.hidden = modes.length < 2;
  modeEl.replaceChildren(
    ...modes.map((m) => new Option(fill(w()[MODE_KEY[m]], { x: d.variables[0].name }), m, false, m === v.mode)),
  );
  xvarWrap.hidden = v.mode !== 'xy';
  xvarEl.replaceChildren(...d.variables.map((x, i) => new Option(x.name, String(i), false, i === v.xVar)));
  tabsEl.replaceChildren(
    ...v.panels.map((_, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = fill(w().plotN, { n: k + 1 });
      b.setAttribute('aria-pressed', String(k === v.active));
      b.addEventListener('click', () => {
        v.active = k;
        renderAll();
        tabsEl.querySelectorAll('button')[k]?.focus();
      });
      return b;
    }),
  );
  tabsEl.hidden = v.panels.length < 2;
  addPanelBtn.disabled = v.panels.length >= MAX_PANELS;
  gridEl.checked = v.grid;
  minorGridEl.checked = v.minorGrid;
  legendPlaceEl.value = v.legend;
  removePanelBtn.hidden = v.panels.length < 2;
  renderRuns();
}

/** The .step runs, each with its colour, to show or hide. */
function renderRuns(): void {
  if (!doc) return;
  const d = doc.data;
  const v = doc.view;
  runsBox.hidden = d.runs.length < 2;
  if (runsBox.hidden) return;
  const colors = runColors(d.runs.length);
  const hidden = new Set(v.hiddenRuns);
  runList.replaceChildren(
    ...d.runs.map((r, k) => {
      const li = document.createElement('li');
      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !hidden.has(k);
      // The last run shown cannot be hidden.
      cb.disabled = cb.checked && hidden.size === d.runs.length - 1;
      cb.addEventListener('change', () => {
        toggleRun(v, k, cb.checked, d.runs.length);
        renderRuns();
        runList.querySelectorAll('input')[k]?.focus();
        renderPlot();
      });
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.style.background = colors[k];
      const name = document.createElement('span');
      name.className = 'sig-name';
      name.textContent = r.label ?? fill(w().runN, { n: k + 1 });
      label.append(cb, sw, name);
      li.append(label);
      return li;
    }),
  );
}

function renderSignals(): void {
  if (!doc) return;
  const d = doc;
  const view = d.view;
  const inPanel = new Set(view.panels[view.active]);
  signalsTitle.textContent =
    view.panels.length > 1 ? fill(w().signalsIn, { n: view.active + 1 }) : w().signals;
  const all = signalIndexes(d.data);
  const shown = filterSignals(d.data, all, searchEl.value);
  listEl.replaceChildren(
    ...shown.map((i) => {
      const v = d.data.variables[i];
      const li = document.createElement('li');
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.value = String(i);
      box.checked = inPanel.has(i);
      box.addEventListener('change', () => {
        toggleSignal(view, i, box.checked);
        renderPlot();
      });
      const name = document.createElement('span');
      name.textContent = v.name;
      const unit = document.createElement('span');
      unit.className = 'unit';
      unit.textContent = v.unit;
      label.append(box, name, unit);
      li.append(label);
      return li;
    }),
  );
  noMatchEl.hidden = shown.length > 0;
}

function renderPlot(): void {
  if (!doc) return;
  const d = doc.data;
  const view = doc.view;
  const kind = plotKind(d);
  opTable.hidden = kind !== 'table';
  plotEl.hidden = kind === 'table';
  if (kind === 'table') {
    opTable.tBodies[0].replaceChildren(
      ...view.panels[0].map((i) => {
        const tr = document.createElement('tr');
        const th = document.createElement('th');
        th.scope = 'row';
        th.textContent = d.variables[i].name;
        const td = document.createElement('td');
        td.textContent = formatSI(d.re[i][0], d.variables[i].unit, fmt());
        tr.append(th, td);
        return tr;
      }),
    );
    return;
  }
  const f = buildFigure(d, view, {
    runLabel: (n) => fill(w().runN, { n }),
    magnitude: w().magnitude,
    phase: w().phase,
  });
  const width = Math.max(320, Math.floor(plotEl.clientWidth || 800));
  drawnCursorSlots = [0, 1].filter((i) => view.cursors[i] !== null);
  const { svg, layout } = renderFigure(f.panels, {
    width,
    xLog: f.xLog,
    xRange: f.xRange,
    xy: f.xy,
    xTitle: f.xTitle,
    xUnit: f.xUnit,
    grid: f.grid,
    minorGrid: f.minorGrid,
    fontSize: f.fontSize,
    lineWidth: f.lineWidth,
    title: f.title,
    xUnitLabel: f.xUnitLabel,
    format: fmt(),
    description: f.panels.map((p) => fill(w().chartDesc, { y: p.yTitle, x: f.xTitle })).join('; '),
    emptyText: w().chooseSignal,
    legend: f.legend,
    cursors: drawnCursorSlots.map((i) => ({ label: i === 0 ? 'A' : 'B', at: view.cursors[i]! })),
    paramLog: f.paramLog,
  });
  plotEl.replaceChildren(svg);
  lastLayout = f.panels.length ? layout : undefined;
  lastFigure = f;
  renderCursors(f);
  renderBode(f);
  renderMeasure(f, layout);
  renderStyle(f);
  exportPanel.hidden = f.panels.length === 0;
  resetZoomBtn.disabled = !view.xAxis.range && !Object.values(view.yAxes).some((a) => a.range);
  zoomHint.hidden = !lastLayout;
  axesPanel.hidden = !lastLayout;
  renderAxes(f, layout);
}

let lastLayout: FigureLayout | undefined;
let lastFigure: FigureModel | undefined;
/** Which cursor (0 = A, 1 = B) each drawn cursor line is. */
let drawnCursorSlots: number[] = [];

const dash = '—';
const show = (v: number, unit: string) => (Number.isFinite(v) ? formatValue(v, unit, fmt()) : dash);

/** The cursor fields and the table of values at the cursors. */
function renderCursors(f: FigureModel): void {
  if (!doc) return;
  const view = doc.view;
  cursorPanel.hidden = f.panels.length === 0;
  const r = readout(f, view, { x: 'x', magnitude: w().magnitude, phase: w().phase });
  cursorInputs.forEach((inp, i) => {
    const c = view.cursors[i];
    inp.setAttribute('aria-label', fill(w().cursorAt, { c: i === 0 ? 'A' : 'B', name: r.param.name }));
    if (document.activeElement !== inp) {
      inp.value = c === null ? '' : formatSI(c, r.param.unit, fmt());
      inp.removeAttribute('aria-invalid');
    }
  });
  clearCursorsBtn.disabled = view.cursors.every((c) => c === null);
  const th = (t: string) => {
    const e = document.createElement('th');
    e.scope = 'col';
    e.textContent = t;
    return e;
  };
  const head = document.createElement('tr');
  head.append(th(w().signal), th('A'), th('B'), th('B − A'));
  readoutHead.replaceChildren(head);
  const row = (label: string, color: string | null, a: number, b: number, dl: number, unit: string) => {
    const tr = document.createElement('tr');
    const h = document.createElement('th');
    h.scope = 'row';
    if (color) {
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.dataset.color = color;
      h.append(sw);
    }
    h.append(label);
    tr.append(h);
    for (const v of [a, b, dl]) {
      const td = document.createElement('td');
      td.textContent = show(v, unit);
      tr.append(td);
    }
    return tr;
  };
  const rows = [row(r.param.name, null, r.param.a, r.param.b, r.param.delta, r.param.unit)];
  for (const x of r.rows) rows.push(row(x.label, x.color, x.a, x.b, x.delta, x.unit));
  readoutBody.replaceChildren(...rows);
  // Swatch colours through the CSSOM (allowed by the CSP, unlike style attributes).
  readoutBody.querySelectorAll<HTMLElement>('.swatch').forEach((e) => (e.style.background = e.dataset.color ?? ''));
  readoutNote.textContent = Number.isFinite(r.param.inverse) ? `1/|Δ${r.param.name}| = ${formatSI(r.param.inverse, 'Hz', fmt())}` : '';
  readoutNote.hidden = !readoutNote.textContent;
}

/** Min, max, p-p, mean, RMS and frequency of every line over the visible range. */
function renderMeasure(f: FigureModel, L: FigureLayout): void {
  measurePanel.hidden = f.panels.length === 0;
  if (measurePanel.hidden) return;
  const rows = measurements(f, L.xRange[0], L.xRange[1], { magnitude: w().magnitude, phase: w().phase });
  measureWindow.textContent = f.xy
    ? w().measureWholeRun
    : fill(w().measureWindow, { name: f.paramName, a: show(L.xRange[0], f.paramUnit), b: show(L.xRange[1], f.paramUnit) });
  const anyTime = rows.some((r) => r.overTime);
  const cols = [w().signal, w().mMin, w().mMax, w().mPp, ...(anyTime ? [w().mMean, w().mRms, w().mFreq] : [])];
  const head = document.createElement('tr');
  for (const c of cols) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = c;
    head.append(th);
  }
  measureHead.replaceChildren(head);
  measureBody.replaceChildren(
    ...rows.map((r) => {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.scope = 'row';
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.style.background = r.color;
      th.append(sw, r.label);
      tr.append(th);
      const vals = [show(r.m.min, r.unit), show(r.m.max, r.unit), show(r.m.pp, r.unit)];
      if (anyTime) {
        if (r.overTime) {
          vals.push(show(r.m.mean, r.unit), show(r.m.rms, r.unit), show(r.m.freq, 'Hz'));
        } else vals.push(dash, dash, dash);
      }
      for (const v of vals) {
        const td = document.createElement('td');
        td.textContent = v;
        tr.append(td);
      }
      return tr;
    }),
  );
}

interface LabelRow {
  tr: HTMLTableRowElement;
  th: HTMLTableCellElement;
  text: HTMLInputElement;
  unit: HTMLInputElement;
}
const labelRows = new Map<string, LabelRow>();

/** The report style panel: title, sizes, axis titles and units, line colours. */
function renderStyle(f: FigureModel): void {
  if (!doc) return;
  const st = doc.view.style;
  stylePanel.hidden = f.panels.length === 0;
  if (stylePanel.hidden) return;
  if (document.activeElement !== figTitleEl) figTitleEl.value = st.title;
  if (document.activeElement !== fontSizeEl) fontSizeEl.value = String(st.fontSize);
  if (document.activeElement !== lineWidthEl) lineWidthEl.value = numText(st.lineWidth, st.lineWidth % 1 ? 1 : 0, fmt());

  // Axis rows: x, then each plot; kept between redraws so typing is not interrupted.
  const axes = [
    { key: 'x', name: `x: ${f.autoXTitle}`, title: f.autoXTitle, unit: f.xUnit },
    ...f.panels.map((p) => ({ key: p.key, name: `y: ${p.autoTitle}`, title: p.autoTitle, unit: p.yUnit })),
  ];
  const keys = axes.map((a) => a.key);
  for (const k of labelRows.keys()) if (!keys.includes(k)) labelRows.delete(k);
  for (const a of axes) {
    let row = labelRows.get(a.key);
    if (!row) {
      row = makeLabelRow(a.key);
      labelRows.set(a.key, row);
    }
    const cur = st.labels[a.key] ?? { text: '', unit: '' };
    row.th.textContent = a.name;
    row.text.placeholder = a.title;
    row.unit.placeholder = a.unit;
    row.text.setAttribute('aria-label', `${a.name}: ${w().axLabel}`);
    row.unit.setAttribute('aria-label', `${a.name}: ${w().axUnit}`);
    if (document.activeElement !== row.text) row.text.value = cur.text;
    if (document.activeElement !== row.unit) row.unit.value = cur.unit;
  }
  const order = axes.map((a) => labelRows.get(a.key)!.tr);
  if (order.some((tr, i) => labelRowsEl.children[i] !== tr) || labelRowsEl.children.length !== order.length) {
    labelRowsEl.replaceChildren(...order);
  }

  // Colours: one picker per run (.step) or per plotted signal.
  const lines = styleLines(doc.data, f);
  const sig = lines.map((l) => `${l.key}=${l.color}`).join(';');
  if (colorList.dataset.sig !== sig && !colorList.contains(document.activeElement)) {
    colorList.dataset.sig = sig;
    colorList.replaceChildren(
      ...lines.map((l) => {
        const li = document.createElement('li');
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'color';
        input.value = l.color.toLowerCase();
        input.setAttribute('aria-label', fill(w().colorOf, { name: l.label }));
        input.addEventListener('input', () => {
          if (!doc) return;
          doc.view.style.colors[l.key] = input.value;
          renderPlot();
        });
        const name = document.createElement('span');
        name.className = 'sig-name';
        name.textContent = l.label;
        label.append(input, name);
        li.append(label);
        return li;
      }),
    );
  }
  resetColorsBtn.disabled = Object.keys(st.colors).length === 0;
}

function makeLabelRow(key: string): LabelRow {
  const tr = document.createElement('tr');
  const th = document.createElement('th');
  th.scope = 'row';
  const cell = (input: HTMLInputElement) => {
    const td = document.createElement('td');
    td.append(input);
    return td;
  };
  const mk = (field: 'text' | 'unit') => {
    const i = document.createElement('input');
    i.type = 'text';
    i.autocomplete = 'off';
    i.addEventListener('input', () => {
      if (!doc) return;
      const cur = doc.view.style.labels[key] ?? { text: '', unit: '' };
      cur[field] = i.value;
      doc.view.style.labels[key] = cur;
      renderPlot();
    });
    return i;
  };
  const text = mk('text');
  const unit = mk('unit');
  unit.className = 'unit-input';
  tr.append(th, cell(text), cell(unit));
  return { tr, th, text, unit };
}

// ---- Exports ----------------------------------------------------------------

function currentSvgMarkup(): string | undefined {
  const svg = plotEl.querySelector('svg');
  return svg ? new XMLSerializer().serializeToString(svg) : undefined;
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function exportSaid(text: string): void {
  exportStatus.textContent = text;
}

/** The figure drawn at `scale` × its size on a white canvas, as PNG. */
async function pngBlob(scale: number): Promise<Blob> {
  const markup = currentSvgMarkup();
  const svg = plotEl.querySelector('svg');
  if (!markup || !svg) throw new Error('no figure');
  const pxW = Number(svg.getAttribute('width'));
  const pxH = Number(svg.getAttribute('height'));
  const url = URL.createObjectURL(new Blob([svgFile(markup)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.decoding = 'sync';
    await new Promise<void>((ok, fail) => {
      img.addEventListener('load', () => ok(), { once: true });
      img.addEventListener('error', () => fail(new Error('image')), { once: true });
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(pxW * scale);
    canvas.height = Math.round(pxH * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('png'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

const rawName = () => doc?.name ?? 'plot.raw';

$('exp-svg').addEventListener('click', () => {
  const m = currentSvgMarkup();
  if (!m) return;
  const name = exportName(rawName(), '.svg');
  download(new Blob([svgFile(m)], { type: 'image/svg+xml' }), name);
  exportSaid(fill(w().expSaved, { name }));
});
for (const scale of [2, 4]) {
  $(`exp-png${scale}`).addEventListener('click', async () => {
    try {
      const name = exportName(rawName(), `@${scale}x.png`);
      download(await pngBlob(scale), name);
      exportSaid(fill(w().expSaved, { name }));
    } catch {
      exportSaid(w().expFailed);
    }
  });
}
$('exp-pdf').addEventListener('click', () => {
  const m = currentSvgMarkup();
  if (!m) return;
  const mm = parseSI(expWidthEl.value);
  if (!(mm >= 20 && mm <= 1000)) {
    expWidthEl.setAttribute('aria-invalid', 'true');
    exportSaid(w().expBadWidth);
    return;
  }
  expWidthEl.removeAttribute('aria-invalid');
  const name = exportName(rawName(), '-pdf.svg');
  download(new Blob([pdfSvgFile(m, mm)], { type: 'image/svg+xml' }), name);
  exportSaid(fill(w().expSaved, { name }));
});
$('exp-copy').addEventListener('click', async () => {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
    exportSaid(w().expNoCopy);
    return;
  }
  try {
    // The promise goes straight into the item: Safari wants the write to start within the click.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob(2) })]);
    exportSaid(w().expCopied);
  } catch (e) {
    // Refused (no permission, page not focused) is not the same as unsupported.
    exportSaid(e instanceof DOMException && e.name === 'NotAllowedError' ? w().expCopyDenied : w().expNoCopy);
  }
});
$('exp-csv').addEventListener('click', () => {
  if (!doc || !lastFigure || !lastLayout) return;
  const [x0, x1] = lastLayout.xRange;
  const r = visibleCsv(doc.data, lastFigure, x0, x1, rawName());
  const name = exportName(rawName(), '.csv');
  download(new Blob([r.text], { type: 'text/csv' }), name);
  exportSaid(fill(w().expCsvSaved, { name, rows: r.rows, cols: r.columns }) + (r.rows > 1000 ? ` ${w().expCsvLong}` : ''));
});

/** −3 dB points and margins under a Bode plot. */
function renderBode(f: FigureModel): void {
  const lines = bodeSummary(f);
  bodePanel.hidden = lines.length === 0;
  bodeList.replaceChildren(
    ...lines.map((b) => {
      const li = document.createElement('li');
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.style.background = b.color;
      const name = document.createElement('strong');
      name.textContent = b.label;
      li.append(sw, name);
      const parts: string[] = [];
      if (b.cut) {
        parts.push(fill(w().bodeMax, { db: show(b.cut.maxDb, 'dB'), f: show(b.cut.maxFreq, 'Hz') }));
        const { lower, upper } = b.cut;
        if (lower !== undefined && upper !== undefined) {
          parts.push(fill(w().bodeBand, { f1: show(lower, 'Hz'), f2: show(upper, 'Hz'), bw: show(upper - lower, 'Hz') }));
        } else if (lower !== undefined || upper !== undefined) {
          parts.push(fill(w().bode3db, { f: show((lower ?? upper)!, 'Hz') }));
        } else parts.push(w().bodeNo3db);
      }
      const m = b.margins;
      const pm = m.phaseMargin !== undefined ? fill(w().bodePm, { pm: show(m.phaseMargin, '°'), f: show(m.gainCrossover!, 'Hz') }) : w().bodeNoPm;
      const gm = m.gainMargin !== undefined ? fill(w().bodeGm, { gm: show(m.gainMargin, 'dB'), f: show(m.phaseCrossover!, 'Hz') }) : w().bodeNoGm;
      const p1 = document.createElement('div');
      p1.textContent = parts.join(' · ');
      const p2 = document.createElement('div');
      p2.className = 'hint';
      p2.textContent = `${w().bodeIfLoop} ${pm} · ${gm}`;
      li.append(p1, p2);
      return li;
    }),
  );
}

interface AxisRow {
  tr: HTMLTableRowElement;
  th: HTMLTableCellElement;
  lo: HTMLInputElement;
  hi: HTMLInputElement;
  auto: HTMLButtonElement;
  log: HTMLInputElement;
}
const axisRows = new Map<string, AxisRow>();

/** The setting behind a row, looked up when used (modes replace the objects). */
function axisSetting(key: string): AxisSetting | undefined {
  if (!doc) return undefined;
  return key === 'x' ? doc.view.xAxis : yAxisOf(doc.view, key);
}

function makeAxisRow(key: string): AxisRow {
  const tr = document.createElement('tr');
  const th = document.createElement('th');
  th.scope = 'row';
  const input = () => {
    const td = document.createElement('td');
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.inputMode = 'decimal';
    inp.autocomplete = 'off';
    td.append(inp);
    tr.append(td);
    return inp;
  };
  tr.append(th);
  const lo = input();
  const hi = input();
  const apply = () => {
    const a = axisSetting(key);
    if (!a) return;
    const a0 = parseSI(lo.value);
    const a1 = parseSI(hi.value);
    const ok = a0 < a1 && (!a.log || a0 > 0);
    for (const e of [lo, hi]) {
      e.setAttribute('aria-invalid', String(!ok));
      e.title = ok ? '' : w().axInvalid;
    }
    if (!ok) return;
    a.range = [a0, a1];
    renderPlot();
  };
  lo.addEventListener('change', apply);
  hi.addEventListener('change', apply);
  const autoTd = document.createElement('td');
  const auto = document.createElement('button');
  auto.type = 'button';
  auto.addEventListener('click', () => {
    const a = axisSetting(key);
    if (!a) return;
    a.range = null;
    renderPlot();
  });
  autoTd.append(auto);
  const logTd = document.createElement('td');
  const log = document.createElement('input');
  log.type = 'checkbox';
  log.addEventListener('change', () => {
    const a = axisSetting(key);
    if (!a) return;
    a.log = log.checked;
    // A range typed for a linear axis may not fit a log one.
    if (a.log && a.range && a.range[0] <= 0) a.range = null;
    renderPlot();
  });
  logTd.append(log);
  tr.append(autoTd, logTd);
  return { tr, th, lo, hi, auto, log };
}

/**
 * The axes table: x, then each plot's y. Rows are kept and updated in
 * place (a field being edited is left alone), so typing and Tab work.
 */
function renderAxes(f: FigureModel, layout: FigureLayout): void {
  if (!doc) return;
  const view = doc.view;
  const all = f.panels.flatMap((p) => p.series);
  const specs = [
    { key: 'x', title: fill(w().axX, { title: f.xTitle }), unit: f.xUnit, shown: layout.xRange, canLog: hasPositive(all, 'x') },
    ...f.panels.map((p, i) => ({
      key: p.key,
      title: fill(w().axY, { title: p.yTitle }),
      unit: p.yUnit,
      shown: layout.panels[i].yRange,
      canLog: logAllowed(p.yUnit) && hasPositive(p.series, 'y'),
    })),
  ];
  const keys = specs.map((x) => x.key);
  for (const k of axisRows.keys()) if (!keys.includes(k)) axisRows.delete(k); // deleting while iterating a Map is safe
  const rows = specs.map((sp) => {
    let r = axisRows.get(sp.key);
    if (!r) {
      r = makeAxisRow(sp.key);
      axisRows.set(sp.key, r);
    }
    const a = sp.key === 'x' ? view.xAxis : yAxisOf(view, sp.key);
    r.th.textContent = sp.title;
    r.lo.setAttribute('aria-label', `${sp.title}: ${w().axMin}`);
    r.hi.setAttribute('aria-label', `${sp.title}: ${w().axMax}`);
    for (const [e, v] of [
      [r.lo, sp.shown[0]],
      [r.hi, sp.shown[1]],
    ] as const) {
      if (document.activeElement !== e) {
        e.value = formatSI(v, sp.unit, fmt());
        e.removeAttribute('aria-invalid');
        e.title = '';
      }
    }
    r.auto.textContent = w().axAuto;
    r.auto.setAttribute('aria-pressed', String(!a.range));
    r.log.checked = a.log && sp.canLog;
    r.log.disabled = !sp.canLog;
    r.log.setAttribute('aria-label', `${sp.title}: ${w().axLog}`);
    return r.tr;
  });
  // Re-append only when the set or order of rows changed (keeps focus).
  const current = [...axesRows.children];
  if (current.length !== rows.length || current.some((c, i) => c !== rows[i])) axesRows.replaceChildren(...rows);
}

function render(): void {
  document.documentElement.lang = lang;
  langEl.value = lang;
  applyWords(document, lang);
  showStatus();
  renderAll();
}

// Files: the picker, or a drop anywhere on the page.
fileInput.addEventListener('change', () => {
  if (fileInput.files?.length) void openFiles([...fileInput.files]);
  fileInput.value = '';
});
let dragDepth = 0;
document.addEventListener('dragenter', (e) => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  dragDepth++;
  document.body.classList.add('dragging');
});
document.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) document.body.classList.remove('dragging');
});
document.addEventListener('dragover', (e) => {
  if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
});
document.addEventListener('drop', (e) => {
  if (!e.dataTransfer?.files.length) return;
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('dragging');
  void openFiles([...e.dataTransfer.files]);
});

searchEl.addEventListener('input', renderSignals);
modeEl.addEventListener('change', () => {
  if (!doc) return;
  setMode(doc.view, modeEl.value as Mode);
  renderAll();
});
xvarEl.addEventListener('change', () => {
  if (!doc) return;
  setXVar(doc.view, Number(xvarEl.value));
  renderPlot();
});
gridEl.addEventListener('change', () => {
  if (!doc) return;
  doc.view.grid = gridEl.checked;
  renderPlot();
});
minorGridEl.addEventListener('change', () => {
  if (!doc) return;
  doc.view.minorGrid = minorGridEl.checked;
  renderPlot();
});
figTitleEl.addEventListener('input', () => {
  if (!doc) return;
  doc.view.style.title = figTitleEl.value;
  renderPlot();
});
fontSizeEl.addEventListener('change', () => {
  if (!doc) return;
  const v = parseSI(fontSizeEl.value);
  // Unreadable text keeps the previous size.
  if (Number.isFinite(v)) doc.view.style.fontSize = Math.round(clampStyle(v, FONT_SIZE));
  fontSizeEl.value = String(doc.view.style.fontSize);
  renderPlot();
});
lineWidthEl.addEventListener('change', () => {
  if (!doc) return;
  const v = parseSI(lineWidthEl.value); // accepts "2,5" as well as "2.5"
  if (Number.isFinite(v)) doc.view.style.lineWidth = clampStyle(v, LINE_WIDTH);
  lineWidthEl.value = numText(doc.view.style.lineWidth, doc.view.style.lineWidth % 1 ? 1 : 0, fmt());
  renderPlot();
});
resetColorsBtn.addEventListener('click', () => {
  if (!doc) return;
  doc.view.style.colors = {};
  renderPlot();
});
legendPlaceEl.addEventListener('change', () => {
  if (!doc) return;
  doc.view.legend = legendPlaceEl.value as LegendPlace;
  renderPlot();
});
runsAllBtn.addEventListener('click', () => {
  if (!doc) return;
  doc.view.hiddenRuns = [];
  renderRuns();
  renderPlot();
});
runsFirstBtn.addEventListener('click', () => {
  if (!doc) return;
  doc.view.hiddenRuns = doc.data.runs.map((_, k) => k).slice(1);
  renderRuns();
  renderPlot();
});

/** Show the whole data again: every range back to automatic (log choices stay). */
function resetZoom(): void {
  if (!doc) return;
  doc.view.xAxis.range = null;
  for (const a of Object.values(doc.view.yAxes)) a.range = null;
  renderPlot();
}
resetZoomBtn.addEventListener('click', resetZoom);

// Cursors typed by hand (keyboard), placed in view, or removed.
cursorInputs.forEach((inp, i) => {
  inp.addEventListener('change', () => {
    if (!doc) return;
    const t = inp.value.trim();
    const v = t === '' ? null : parseSI(t);
    if (v !== null && !Number.isFinite(v)) {
      inp.setAttribute('aria-invalid', 'true');
      return;
    }
    doc.view.cursors[i] = v;
    renderPlot();
  });
});
placeCursorsBtn.addEventListener('click', () => {
  if (!doc || !lastLayout) return;
  const L = lastLayout;
  doc.view.cursors = [xAtPixel(L, L.left + L.plotWidth / 3), xAtPixel(L, L.left + (2 * L.plotWidth) / 3)];
  if (lastFigure?.xy) {
    // In X-Y the cursors live on the sweep variable: a third and two thirds of its range.
    const p = lastFigure.panels[0]?.series[0];
    const param = p?.param;
    if (p && param) {
      const a = param[p.start];
      const b = param[p.end - 1];
      doc.view.cursors = [a + (b - a) / 3, a + (2 * (b - a)) / 3];
    }
  }
  renderPlot();
});
clearCursorsBtn.addEventListener('click', () => {
  if (!doc) return;
  doc.view.cursors = [null, null];
  renderPlot();
});

/** The sweep value under a click: x itself, or (X-Y) the nearest point of a curve in that panel. */
function paramAtClick(px: number, py: number): number | undefined {
  const L = lastLayout;
  const f = lastFigure;
  if (!L || !f) return undefined;
  if (!f.xy) return xAtPixel(L, px);
  const k = L.panels.findIndex((p) => py >= p.top && py <= p.top + p.height);
  if (k < 0) return undefined;
  const map = pixelMapper(L, k);
  let best: { at: number; dist: number } | undefined;
  for (const sr of f.panels[k].series) {
    const n = nearestPoint(sr.x, sr.y, sr.start, sr.end, map, px, py);
    if (n.index >= 0 && (!best || n.dist < best.dist)) best = { at: (sr.param ?? sr.x)[n.index], dist: n.dist };
  }
  return best?.at;
}

// On the plot: drag sideways to zoom; click to place a cursor; drag a cursor line to move it.
let drag: { id: number; x0: number; x1: number; y0: number; scale: number; box: DOMRect; cursor: number | null } | undefined;
const plotX = (clientX: number, box: DOMRect, scale: number) => (clientX - box.left) / scale;
plotEl.addEventListener('pointerdown', (e) => {
  if (!lastLayout || e.button !== 0) return;
  const svg = plotEl.querySelector('svg');
  if (!svg) return;
  const box = svg.getBoundingClientRect();
  const scale = box.width / Number(svg.getAttribute('width'));
  const x = plotX(e.clientX, box, scale);
  const y = (e.clientY - box.top) / scale;
  const L = lastLayout;
  if (x < L.left || x > L.left + L.plotWidth) return;
  // Grab a cursor line within 6 px (cursorPx follows the drawn cursors, A before B).
  let cursor: number | null = null;
  L.cursorPx.forEach((cx, i) => {
    if (cx !== null && Math.abs(cx - x) <= 6 && cursor === null) cursor = drawnCursorSlots[i];
  });
  drag = { id: e.pointerId, x0: x, x1: x, y0: y, scale, box, cursor };
  plotEl.setPointerCapture(e.pointerId);
});
plotEl.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id || !lastLayout || !doc) return;
  const L = lastLayout;
  drag.x1 = Math.max(L.left, Math.min(L.left + L.plotWidth, plotX(e.clientX, drag.box, drag.scale)));
  if (drag.cursor !== null) {
    // Move the grabbed cursor (A = slot 0, B = slot 1) with the pointer.
    doc.view.cursors[drag.cursor] = xAtPixel(L, drag.x1);
    renderPlot();
    return;
  }
  const a = Math.min(drag.x0, drag.x1) * drag.scale;
  const b = Math.max(drag.x0, drag.x1) * drag.scale;
  const first = L.panels[0];
  const last = L.panels[L.panels.length - 1];
  zoomBox.hidden = b - a < 2;
  zoomBox.style.left = `${a}px`;
  zoomBox.style.width = `${b - a}px`;
  zoomBox.style.top = `${first.top * drag.scale}px`;
  zoomBox.style.height = `${(last.top + last.height - first.top) * drag.scale}px`;
});
const endDrag = (e: PointerEvent) => {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag;
  drag = undefined;
  zoomBox.hidden = true;
  if (!doc || !lastLayout || d.cursor !== null || e.type === 'pointercancel') return;
  if (Math.abs(d.x1 - d.x0) < 5) {
    // A click: place A, then B, then move whichever is nearer.
    const at = paramAtClick(d.x0, d.y0);
    if (at === undefined) return;
    const c = doc.view.cursors;
    if (c[0] === null) c[0] = at;
    else if (c[1] === null) c[1] = at;
    else c[Math.abs(c[0] - at) <= Math.abs(c[1] - at) ? 0 : 1] = at;
    renderPlot();
    return;
  }
  const a = xAtPixel(lastLayout, Math.min(d.x0, d.x1));
  const b = xAtPixel(lastLayout, Math.max(d.x0, d.x1));
  doc.view.xAxis.range = [a, b];
  renderPlot();
};
plotEl.addEventListener('pointerup', endDrag);
plotEl.addEventListener('pointercancel', endDrag);
addPanelBtn.addEventListener('click', () => {
  if (!doc || !addPanel(doc.view)) return;
  renderAll();
  searchEl.focus();
});
removePanelBtn.addEventListener('click', () => {
  if (!doc) return;
  removePanel(doc.view);
  renderAll();
  addPanelBtn.focus();
});

// Redraw when the plot area changes width (window resize, phone rotation).
let lastWidth = 0;
let frame = 0;
new ResizeObserver(() => {
  const wNow = plotEl.clientWidth;
  if (Math.abs(wNow - lastWidth) < 2) return;
  lastWidth = wNow;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(renderPlot);
}).observe(plotEl);

document.title = TOOL_NAME;
$('tool-name').textContent = TOOL_NAME;
$<HTMLAnchorElement>('github-link').href = REPO_URL;
$<HTMLAnchorElement>('calc-link').href = CALC_URL;
$<HTMLAnchorElement>('lab-link').href = LAB_URL;
themeEl.value = prefs.theme;
applyTheme(document.documentElement, prefs.theme);

langEl.addEventListener('change', () => {
  lang = langEl.value as Lang;
  prefs.lang = lang;
  savePrefs(prefs);
  render();
});
themeEl.addEventListener('change', () => {
  prefs.theme = themeEl.value as ThemePref;
  savePrefs(prefs);
  applyTheme(document.documentElement, prefs.theme);
});

render();

// ---- offline (PWA) ---------------------------------------------------------------------------
// The service worker (written by the build, see src/pwa.ts) keeps every file
// of the app, so it opens and works without a connection after the first
// visit. Only in the built site: in development the files change all the time.
if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    // No offline copy (private window, blocked storage): the page still works online.
  });
}
