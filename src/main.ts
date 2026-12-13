import './style.css';
import { WORDS, applyWords, fill, initialLang, type Lang, type Words } from './i18n';
import { renderFigure } from './plot/chart';
import { formatSI } from './plot/ticks';
import { applyTheme, loadPrefs, savePrefs, type ThemePref } from './prefs';
import { parseInWorker } from './raw/client';
import type { Analysis, RawData, RawIssue } from './raw/parse';
import type { LoadErrorCode } from './raw/protocol';
import { CALC_URL, LAB_URL, REPO_URL, TOOL_NAME } from './site';
import { MAX_PANELS, addPanel, buildFigure, filterSignals, initialState, modesFor, plotKind, removePanel, signalIndexes, toggleSignal, type Mode, type ViewState } from './ui/view';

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
  const svg = renderFigure(f.panels, {
    width,
    xLog: f.xLog,
    xy: f.xy,
    xTitle: f.xTitle,
    xUnit: f.xUnit,
    fontSize: 13,
    lineWidth: 1.5,
    format: fmt(),
    description: f.panels.map((p) => fill(w().chartDesc, { y: p.yTitle, x: f.xTitle })).join('; '),
    emptyText: w().chooseSignal,
  });
  plotEl.replaceChildren(svg);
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
  doc.view.mode = modeEl.value as Mode;
  renderAll();
});
xvarEl.addEventListener('change', () => {
  if (!doc) return;
  doc.view.xVar = Number(xvarEl.value);
  renderPlot();
});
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
