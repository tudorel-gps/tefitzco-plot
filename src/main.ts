import './style.css';
import { WORDS, applyWords, fill, initialLang, type Lang, type Words } from './i18n';
import { renderChart } from './plot/chart';
import { formatSI } from './plot/ticks';
import { applyTheme, loadPrefs, savePrefs, type ThemePref } from './prefs';
import { parseInWorker } from './raw/client';
import type { Analysis, RawData, RawIssue } from './raw/parse';
import type { LoadErrorCode } from './raw/protocol';
import { CALC_URL, LAB_URL, REPO_URL, TOOL_NAME } from './site';
import { buildPlot, defaultSelection, filterSignals, plotKind, signalIndexes } from './ui/view';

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
const plotEmptyEl = $('plot-empty');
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
  selected: Set<number>;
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
    selected: new Set(plotKind(res.data) === 'table' ? signalIndexes(res.data) : defaultSelection(res.data)),
  };
  doc = d;
  searchEl.value = '';
  setStatus(() => fileSummary(d), d.data.warnings.length > 0);
  workspace.hidden = false;
  renderSignals();
  renderPlot();
}

function renderSignals(): void {
  if (!doc) return;
  const d = doc;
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
      box.checked = d.selected.has(i);
      box.addEventListener('change', () => {
        if (box.checked) d.selected.add(i);
        else d.selected.delete(i);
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
  // Keep the order of the file, not the order of clicking.
  const selected = signalIndexes(d).filter((i) => doc!.selected.has(i));
  const kind = plotKind(d);
  opTable.hidden = kind !== 'table';
  plotEl.hidden = kind === 'table';
  plotEmptyEl.hidden = selected.length > 0;
  if (kind === 'table') {
    opTable.tBodies[0].replaceChildren(
      ...selected.map((i) => {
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
  if (selected.length === 0) {
    plotEl.replaceChildren();
    return;
  }
  const m = buildPlot(d, selected, (n) => fill(w().runN, { n }));
  const width = Math.max(320, Math.floor(plotEl.clientWidth || 800));
  const height = Math.round(Math.min(520, Math.max(300, width * 0.55)));
  const yTitle = kind === 'freq' ? `${m.yTitle} ${w().magnitude}` : m.yTitle;
  const svg = renderChart(m.series, {
    width,
    height,
    xLog: m.xLog,
    xTitle: m.xTitle,
    xUnit: m.xUnit,
    yTitle,
    yUnit: m.yUnit,
    fontSize: 13,
    lineWidth: 1.5,
    format: fmt(),
    description: fill(w().chartDesc, { y: yTitle, x: m.xTitle }),
  });
  plotEl.replaceChildren(svg);
}

function render(): void {
  document.documentElement.lang = lang;
  langEl.value = lang;
  applyWords(document, lang);
  showStatus();
  renderPlot();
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
