// Every text a person can see, in English and Romanian. Add a key to `en`
// first; TypeScript and tests/i18n.test.ts then insist on the Romanian one.
// Romanian uses the formal address ("Alegeți"), like the other Tefitzco tools.

export type Lang = 'en' | 'ro';
export const LANGS: readonly Lang[] = ['en', 'ro'];

const en = {
  tagline: 'LTspice results as report-ready plots',
  skip: 'Skip to the content',
  menu: 'Menu',
  language: 'Language',
  theme: 'Theme',
  themeAuto: 'Same as system',
  themeLight: 'Light',
  themeDark: 'Dark',
  role: 'Tefitzco Plot does one thing: it turns LTspice simulation results (.raw files) into clean plots for reports.',
  status: 'In development: open a file, plot its signals in stacked plots, Bode or X-Y, with zoom and cursors. Measurements, styling and exports come next.',
  dropTitle: 'Open an LTspice .raw file',
  dropHint: 'Drop it anywhere on the page, or',
  chooseFiles: 'choose files',
  dropLogHint: 'For a .step simulation, add its .log file too: the parameter values are only there.',
  dropPrivacy: 'The file is read in your browser and never uploaded.',
  reading: 'Reading {name}…',
  fileInfo: '{name}: {analysis}, {vars} variables, {points} points',
  runsLabelled: '{runs} runs (.step), parameter values from {log}',
  runsUnlabelled: '{runs} runs (.step); add the .log file to see the parameter values',
  runsLogMismatch: '{runs} runs (.step); {log} does not match this simulation',
  runN: 'run {n}',
  noRaw: 'Choose a .raw file: a .log file alone has no waveforms.',
  errRead: 'The browser could not read {name}.',
  signals: 'Signals',
  searchSignals: 'Search signals',
  noMatch: 'No signal matches.',
  chooseSignal: 'Tick a signal in the list to plot it.',
  chartDesc: '{y} versus {x}',
  opTitle: 'Operating point',
  opQuantity: 'Quantity',
  opValue: 'Value',
  anTran: 'transient analysis',
  anAc: 'AC analysis',
  anDc: 'DC sweep',
  anOp: 'operating point',
  anNoise: 'noise analysis',
  anTf: 'transfer function',
  anUnknown: 'unknown analysis',
  magnitude: 'magnitude',
  phase: 'phase',
  view: 'View',
  modeStack: 'Over {x}',
  modeXy: 'X-Y (another signal as x)',
  modeBode: 'Bode: magnitude and phase',
  xSignal: 'X axis',
  plotsGroup: 'Plots',
  plotN: 'Plot {n}',
  addPlot: 'Add a plot',
  removePlot: 'Remove this plot',
  signalsIn: 'Signals in plot {n}',
  resetZoom: 'Show everything',
  zoomHint: 'Drag sideways across a plot to zoom in. Click to place cursors A and B; drag a cursor line to move it.',
  cursors: 'Cursors',
  cursorAt: 'Cursor {c}: {name}',
  placeCursors: 'Place cursors',
  clearCursors: 'Remove cursors',
  signal: 'Signal',
  bodeTitle: 'Read from the Bode plot',
  bodeNote: 'The −3 dB points are 3.01 dB below the highest gain. Margins are computed over the whole simulated range and only mean something when the plotted signal is a loop gain.',
  bodeMax: 'highest gain {db} at {f}',
  bode3db: '−3 dB at {f}',
  bodeBand: '−3 dB at {f1} and {f2} (bandwidth {bw})',
  bodeNo3db: 'the gain does not fall 3 dB within the simulated range',
  bodeIfLoop: 'If this is a loop gain:',
  bodePm: 'phase margin {pm} at {f}',
  bodeNoPm: 'no 0 dB crossing, so no phase margin',
  bodeGm: 'gain margin {gm} at {f}',
  bodeNoGm: 'no −180° crossing, so no gain margin',
  axes: 'Axes and grid',
  axAxis: 'Axis',
  axMin: 'Minimum',
  axMax: 'Maximum',
  axAuto: 'Automatic',
  axLog: 'Logarithmic',
  axHint: 'Type values with SI prefixes if you like: 2m, 1.5k, 4.7µ. Press Enter to apply.',
  axInvalid: 'Two numbers are needed, the minimum smaller than the maximum (and above zero on a logarithmic axis).',
  axX: 'x: {title}',
  axY: 'y: {title}',
  grid: 'Grid',
  minorGrid: 'Minor grid',
  errEmpty: 'The file is empty.',
  errNotRaw: 'This is not an LTspice .raw file.',
  errBadHeader: 'The header of the file is damaged ({detail}).',
  errNoVariables: 'The file lists no variables.',
  errNoData: 'The file has no data points.',
  errTruncated: 'The file ends early: {detail} points were read. Was the simulation still running?',
  errFastaccessTruncated: 'This FastAccess file is incomplete and cannot be read.',
  errTooLong: 'The file has extra bytes after the last point; they were ignored.',
  errBadValue: 'A value in the file cannot be read ({detail}).',
  errInternal: 'Unexpected error while reading the file ({detail}).',
  seeAlso: 'See also',
  seeAlsoCalc: 'Tefitzco Calc: calculations with units',
  seeAlsoLab: 'Lab data plotter: plots and fits of measurements',
  seeAlsoCsv: 'The tools exchange data as CSV files.',
  footerMadeBy: 'Made by Tefitzco',
  footerSource: 'Source code on GitHub',
  footerLicense: 'MIT license',
  footerThirdParty: 'Third-party licenses',
  footerPrivacy: 'Runs entirely in your browser: your files never leave this page.',
};

export type Words = typeof en;

const ro: Words = {
  tagline: 'Rezultate LTspice ca grafice gata de raport',
  skip: 'Salt la conținut',
  menu: 'Meniu',
  language: 'Limba',
  theme: 'Temă',
  themeAuto: 'Ca sistemul',
  themeLight: 'Luminoasă',
  themeDark: 'Întunecată',
  role: 'Tefitzco Plot face un singur lucru: transformă rezultatele simulărilor LTspice (fișiere .raw) în grafice curate pentru rapoarte.',
  status: 'În dezvoltare: deschideți un fișier și desenați semnalele în grafice suprapuse, Bode sau X-Y, cu zoom și cursoare. Urmează măsurătorile, stilizarea și exportul.',
  dropTitle: 'Deschideți un fișier LTspice .raw',
  dropHint: 'Trageți-l oriunde pe pagină sau',
  chooseFiles: 'alegeți fișiere',
  dropLogHint: 'Pentru o simulare cu .step, adăugați și fișierul .log: valorile parametrilor se află doar acolo.',
  dropPrivacy: 'Fișierul este citit în browser și nu este încărcat nicăieri.',
  reading: 'Se citește {name}…',
  fileInfo: '{name}: {analysis}, {vars} variabile, {points} puncte',
  runsLabelled: '{runs} rulări (.step), valorile parametrilor din {log}',
  runsUnlabelled: '{runs} rulări (.step); adăugați fișierul .log pentru valorile parametrilor',
  runsLogMismatch: '{runs} rulări (.step); {log} nu corespunde acestei simulări',
  runN: 'rularea {n}',
  noRaw: 'Alegeți un fișier .raw: un fișier .log singur nu conține forme de undă.',
  errRead: 'Browserul nu a putut citi {name}.',
  signals: 'Semnale',
  searchSignals: 'Căutați semnale',
  noMatch: 'Niciun semnal nu se potrivește.',
  chooseSignal: 'Bifați un semnal din listă pentru a-l desena.',
  chartDesc: '{y} în funcție de {x}',
  opTitle: 'Punct de funcționare',
  opQuantity: 'Mărime',
  opValue: 'Valoare',
  anTran: 'regim tranzitoriu',
  anAc: 'analiză AC',
  anDc: 'baleiaj DC',
  anOp: 'punct de funcționare',
  anNoise: 'analiză de zgomot',
  anTf: 'funcție de transfer',
  anUnknown: 'analiză necunoscută',
  magnitude: 'modul',
  phase: 'fază',
  view: 'Vizualizare',
  modeStack: 'În funcție de {x}',
  modeXy: 'X-Y (alt semnal pe axa x)',
  modeBode: 'Bode: modul și fază',
  xSignal: 'Axa X',
  plotsGroup: 'Grafice',
  plotN: 'Graficul {n}',
  addPlot: 'Adăugați un grafic',
  removePlot: 'Eliminați acest grafic',
  signalsIn: 'Semnale în graficul {n}',
  resetZoom: 'Afișați tot',
  zoomHint: 'Trageți lateral peste un grafic pentru a mări. Clic pentru a plasa cursoarele A și B; trageți linia unui cursor pentru a-l muta.',
  cursors: 'Cursoare',
  cursorAt: 'Cursorul {c}: {name}',
  placeCursors: 'Plasați cursoarele',
  clearCursors: 'Eliminați cursoarele',
  signal: 'Semnal',
  bodeTitle: 'Citit din diagrama Bode',
  bodeNote: 'Punctele de −3 dB sunt cu 3,01 dB sub câștigul maxim. Marginile sunt calculate pe tot intervalul simulat și au sens doar dacă semnalul desenat este un câștig în buclă.',
  bodeMax: 'câștig maxim {db} la {f}',
  bode3db: '−3 dB la {f}',
  bodeBand: '−3 dB la {f1} și {f2} (bandă {bw})',
  bodeNo3db: 'câștigul nu scade cu 3 dB în intervalul simulat',
  bodeIfLoop: 'Dacă este un câștig în buclă:',
  bodePm: 'margine de fază {pm} la {f}',
  bodeNoPm: 'nu trece prin 0 dB, deci nu are margine de fază',
  bodeGm: 'margine de câștig {gm} la {f}',
  bodeNoGm: 'nu trece prin −180°, deci nu are margine de câștig',
  axes: 'Axe și grilă',
  axAxis: 'Axă',
  axMin: 'Minim',
  axMax: 'Maxim',
  axAuto: 'Automat',
  axLog: 'Logaritmică',
  axHint: 'Puteți scrie valori cu prefixe SI: 2m, 1,5k, 4,7µ. Apăsați Enter pentru a aplica.',
  axInvalid: 'Sunt necesare două numere, minimul mai mic decât maximul (și peste zero pe o axă logaritmică).',
  axX: 'x: {title}',
  axY: 'y: {title}',
  grid: 'Grilă',
  minorGrid: 'Grilă secundară',
  errEmpty: 'Fișierul este gol.',
  errNotRaw: 'Acesta nu este un fișier LTspice .raw.',
  errBadHeader: 'Antetul fișierului este deteriorat ({detail}).',
  errNoVariables: 'Fișierul nu conține nicio variabilă.',
  errNoData: 'Fișierul nu conține niciun punct de date.',
  errTruncated: 'Fișierul se termină prea devreme: s-au citit {detail} puncte. Simularea mai rula?',
  errFastaccessTruncated: 'Acest fișier FastAccess este incomplet și nu poate fi citit.',
  errTooLong: 'Fișierul are octeți în plus după ultimul punct; au fost ignorați.',
  errBadValue: 'O valoare din fișier nu poate fi citită ({detail}).',
  errInternal: 'Eroare neașteptată la citirea fișierului ({detail}).',
  seeAlso: 'Vedeți și',
  seeAlsoCalc: 'Tefitzco Calc: calcule cu unități de măsură',
  seeAlsoLab: 'Lab data plotter: grafice și regresii pentru măsurători',
  seeAlsoCsv: 'Uneltele schimbă date prin fișiere CSV.',
  footerMadeBy: 'Realizat de Tefitzco',
  footerSource: 'Codul sursă pe GitHub',
  footerLicense: 'Licență MIT',
  footerThirdParty: 'Licențe terțe',
  footerPrivacy: 'Totul rulează în browser: fișierele dumneavoastră nu părăsesc pagina.',
};

export const WORDS: Record<Lang, Words> = { en, ro };

/** Replace {name} placeholders; unknown ones are left as they are. */
export function fill(text: string, params: Record<string, string | number> = {}): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** The language to start in: a saved choice, else the first supported browser language, else English. */
export function initialLang(saved: string | null, browser: readonly string[]): Lang {
  if (saved && (LANGS as readonly string[]).includes(saved)) return saved as Lang;
  for (const l of browser) {
    const code = l.toLowerCase().slice(0, 2);
    if ((LANGS as readonly string[]).includes(code)) return code as Lang;
  }
  return 'en';
}

/** Put the texts of `lang` into every element marked with data-i18n attributes. */
export function applyWords(root: ParentNode, lang: Lang): void {
  const w = WORDS[lang] as Record<string, string>;
  const text = (key: string | undefined) => (key && key in w ? w[key] : undefined);
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((e) => {
    const t = text(e.dataset.i18n);
    if (t !== undefined) e.textContent = t;
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-label]').forEach((e) => {
    const t = text(e.dataset.i18nLabel);
    if (t !== undefined) e.setAttribute('aria-label', t);
  });
  root.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]').forEach((e) => {
    const t = text(e.dataset.i18nPlaceholder);
    if (t !== undefined) e.placeholder = t;
  });
}
