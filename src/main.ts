import './style.css';
import { WORDS, applyWords, fill, initialLang, type Lang, type Words } from './i18n';
import { renderFigure, xAtPixel, type FigureLayout } from './plot/chart';
import { formatSI, parseSI } from './plot/ticks';
import { applyTheme, loadPrefs, savePrefs, type ThemePref } from './prefs';
import { parseInWorker } from './raw/client';
import type { Analysis, RawData, RawIssue } from './raw/parse';
import type { LoadErrorCode } from './raw/protocol';
import { CALC_URL, LAB_URL, REPO_URL, TOOL_NAME } from './site';
import {
  MAX_PANELS,
  addPanel,
  buildFigure,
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
const axesPanel = $<HTMLDetailsElement>('axes-panel');
const axesRows = $<HTMLTableSectionElement>('axes-rows');
const gridEl = $<HTMLInputElement>('grid');
const minorGridEl = $<HTMLInputElement>('minor-grid');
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
  removePanelBtn.hidden = v.panels.length < 2;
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
  const { svg, layout } = renderFigure(f.panels, {
    width,
    xLog: f.xLog,
    xRange: f.xRange,
    xy: f.xy,
    xTitle: f.xTitle,
    xUnit: f.xUnit,
    grid: f.grid,
    minorGrid: f.minorGrid,
    fontSize: 13,
    lineWidth: 1.5,
    format: fmt(),
    description: f.panels.map((p) => fill(w().chartDesc, { y: p.yTitle, x: f.xTitle })).join('; '),
    emptyText: w().chooseSignal,
  });
  plotEl.replaceChildren(svg);
  lastLayout = f.panels.length ? layout : undefined;
  resetZoomBtn.disabled = !view.xAxis.range && !Object.values(view.yAxes).some((a) => a.range);
  zoomHint.hidden = !lastLayout;
  axesPanel.hidden = !lastLayout;
  renderAxes(f, layout);
}

let lastLayout: FigureLayout | undefined;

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

/** Show the whole data again: every range back to automatic (log choices stay). */
function resetZoom(): void {
  if (!doc) return;
  doc.view.xAxis.range = null;
  for (const a of Object.values(doc.view.yAxes)) a.range = null;
  renderPlot();
}
resetZoomBtn.addEventListener('click', resetZoom);
plotEl.addEventListener('dblclick', resetZoom);

// Drag across the plot to zoom the shared x axis.
let drag: { id: number; x0: number; x1: number; scale: number; box: DOMRect } | undefined;
const plotX = (clientX: number, box: DOMRect, scale: number) => (clientX - box.left) / scale;
plotEl.addEventListener('pointerdown', (e) => {
  if (!lastLayout || e.button !== 0) return;
  const svg = plotEl.querySelector('svg');
  if (!svg) return;
  const box = svg.getBoundingClientRect();
  const scale = box.width / Number(svg.getAttribute('width'));
  const x = plotX(e.clientX, box, scale);
  const L = lastLayout;
  if (x < L.left || x > L.left + L.plotWidth) return;
  drag = { id: e.pointerId, x0: x, x1: x, scale, box };
  plotEl.setPointerCapture(e.pointerId);
});
plotEl.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id || !lastLayout) return;
  const L = lastLayout;
  drag.x1 = Math.max(L.left, Math.min(L.left + L.plotWidth, plotX(e.clientX, drag.box, drag.scale)));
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
  if (!doc || !lastLayout || Math.abs(d.x1 - d.x0) < 5) return;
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
