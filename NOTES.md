# Tefitzco Plot: development notes

Tefitzco Plot (plot.tefitzco.com) turns LTspice simulation results into
report-ready plots. It follows the shared Tefitzco principles: MIT, static
site on Cloudflare Pages, no backend, no accounts, no tracking, no cookies;
files are read in the browser and never uploaded. Its role is narrow on
purpose: no fits of measurements (lab tool), no calculations with units
(calc); the tools exchange data as CSV.

## History

- 2026-12-13: no earlier LTspice Plot code was found (ECOSYSTEM.md only
  listed it as "Planned"). Started from
  tool-template as a new local repository, `tefitzco-plot`. Not on GitHub
  yet: create it (private) only when the owner asks.

## Status

- **Stage 0** (done): created from tool-template; name, links, role,
  "See also".
- **Stage 1** (done): .raw parser with tests on real LTspice files.
- **Stage 2** (done): parsing in a Web Worker, file drop / picker (with the
  .log for .step values), signal list with search, first SVG plot (time,
  DC sweep, AC magnitude in dB on a log axis), .step runs in colour with
  their parameter in the legend, table of values for .op, translated error
  messages, min/max decimation.
- **Stage 3** (done): stacked plots (up to 6) with a shared x axis, each
  with its own y axis and unit; Bode (magnitude in dB and unwrapped phase
  in degrees, phase ticks at 15/30/45/90°); X-Y with any signal as x.
- **Stage 4** (done): automatic or typed axis ranges (SI prefixes
  accepted), drag-to-zoom on the shared x axis, double-click / "Show
  everything" to reset, automatic y fitted to the visible part, log on x
  and y, grid and minor grid on/off, tick marks when the grid is off.
- **Stage 5** (done): cursors A and B (click, drag the line, or type the
  position), values of every line at A and B and B − A, 1/|Δt| for time;
  on Bode plots the −3 dB point(s) and, for a loop gain, phase and gain
  margins.
- **Stage 6** (done): measurements panel: min, max, p-p of every line over
  the visible range; over time also mean, RMS and frequency.
- **Stage 7** (done): .step runs: a run has one colour in every plot,
  signals of one plot differ by dash; more than 7 runs use viridis in step
  order; runs can be hidden (All / First only); the legend goes in the
  emptiest corner of the plot or under the figure, or is hidden.
- **Stage 8** (done): report style: figure title, axis titles and unit
  symbols, font size, line width, line colours (with a reset); dB and
  degrees shown with two decimals in the tables.
- **Stage 9** (done): exports: SVG, PNG 2×/4×, SVG for PDF (size in mm),
  copy the image (PNG 2×), CSV of the data in view.
- **Quality pass** (done): README deploy steps for Cloudflare Pages and a
  test that README, footer and `REPO_URL` name the same repository; AGENTS
  file map and CSP rule; built site checked for inline code (none); the
  page checked in `vite preview` with the real headers (two samples, no
  console errors, every visible control has a label). No runtime
  dependencies, so the third-party notice says so.
- **Family and launch prep** (done): the page states the role, what Plot
  does not do and the chain filters → plot → lab → calc (EN/RO); README
  "Role in the ecosystem"; the CSV export starts with three `#` comment
  lines (source file, x range) in the shared format of tefitzco-calc's
  docs/CSV-FORMAT.md, read by Lab (column choice) and Calc (`d = csv`);
  works offline after the first visit (manifest, icons, a service worker
  written by the build, the same approach as Calc). Live at
  plot.tefitzco.com (Cloudflare Pages project `tefitzco-plot`, connected to
  GitHub `main`: every push deploys).
- **Not done: the waveform-viewer text export** (File → Export data as
  text). Its exact format must come from real files, and none could be
  made: LTspice runs with administrator rights on this computer, so it
  cannot be driven from the assistant, and batch mode (`-b`) does not
  write that export. Needed: 2–3 files exported by hand (transient, AC,
  .step) in samples/.

### What exists

- `src/raw/parse.ts`: `parseRaw(bytes)` → `RawData` (variables with units,
  one typed array per variable, imaginary parts for AC, runs, warnings);
  `parseStepLog(log)` and `labelRuns()` for .step values; `splitRuns()`;
  `magDb()`, `phaseDeg()`; `RawParseError` with a `code` for translated
  messages.
- `samples/`: real LTspice 26.1.1 files and their netlists (see
  samples/README.md).
- `tests/raw.test.ts`: every sample, values worked out by hand.
- `src/raw/protocol.ts` (`loadFiles`: parse + .step labels, returns a
  result or an error code), `src/raw/worker.ts`, `src/raw/client.ts`
  (request ids; buffers are moved, not copied; main-thread fallback if a
  Worker cannot start).
- `src/plot/ticks.ts`: nice linear ticks, log ticks (decades, else
  1-2-5), minor ticks, SI prefixes, decimal separator per language, real
  minus sign, `parseSI` for typed values.
- `src/plot/decimate.ts`: min/max decimation (≤ 4 points per pixel
  column) for ordered x; `pixelDedupe` for X-Y (each pixel-to-pixel
  segment drawn once, segments wholly outside the frame skipped);
  `visibleIndexRange` (binary search) so only the visible points are
  decimated.
- `src/plot/chart.ts`: `renderFigure` → `{ svg, layout }`, one SVG with
  stacked panels (white background, real text, Okabe–Ito palette, grid,
  minor grid, log axes, a legend per panel, clip paths, left margins
  aligned); range helpers (`figureXRange`, `panelYRange`) and
  `xAtPixel` for zooming.
- `src/ui/view.ts`: plot kind, modes (stack / bode / xy), view state
  (plots, active plot, x signal, x axis, y axes by plot key, grids), signal list and search, `buildFigure`
  (lines and colours per run, magnitude and unwrapped phase). Pure
  functions, tested on the samples.
- `src/main.ts`, `index.html`: page wiring (files, list, plot, op table).

### How to run

```
npm install
npm run dev
npm test
npm run lint
npm run build
npm run preview
```

## Decisions

- **Format facts come from real files only.** Byte layout was confirmed by
  file sizes and decoded values of LTspice 26.1.1 output: real data = first
  variable float64, others float32 (also in .op); `double` = all float64;
  complex = (re, im) float64 pairs for every variable; `fastaccess` =
  column-major. See the comment at the top of `src/raw/parse.ts`.
- **.step runs** start where the sweep variable returns to its first value
  (works for downward DC sweeps too). A DC `list` sweep that repeats its
  first value would be split wrongly; not seen in practice, not handled.
- **Negative time**: some descriptions of the format say LTspice can store
  time with the sign bit set. Not seen in our files; the parser takes |t|
  for transient data, and a test checks the samples have none.
- **Memory**: float32 traces stay Float32Array (half the memory of
  converting to float64); the axis and AC data are Float64Array.
- **Truncated files**: row-major data keeps the complete points (a
  warning says how many); FastAccess cannot, because its columns would be
  incomplete, so it is refused.
- **Units** come from the variable type: time → s, frequency → Hz,
  voltage → V, device_current / current / subckt_current → A. Other types
  get no unit rather than a guessed one.
- **Sample files** are stored with `-text` in .gitattributes so the CRLF
  ASCII files stay byte-exact. Their `Title:` line was shortened to remove a
  local path.
- **Chart on white in both themes**: the plot is what goes into the report,
  so it looks the same on screen and on paper.
- **Axis prefix**: a linear axis uses one SI prefix for all its ticks,
  shown in the axis title ("time (ms)"); dB, °, % never take a prefix.
  Romanian uses a decimal comma.
- **Colours**: per signal when there is one run; per run when the file is
  stepped, so each run keeps its colour.
- **Bode**: each plot of an AC file becomes a magnitude and a phase plot
  with the same signals and colours. The phase is unwrapped run by run
  (no 360° jumps), starting in (−180°, 180°].
- **Stacked plots** share the x range and grid; tick labels and the x
  title are drawn once, under the last plot. Empty plots are left out of
  the figure. The signal list edits the plot chosen with the "Plot n"
  buttons.
- **Zoom is on x only** (all plots share it); each y axis is automatic
  over the visible x range unless a range is typed. A drag must be at
  least 5 px; shorter clicks do nothing (room for cursors in stage 5).
- **Axis settings are keyed by plot** ("1", "1:mag", "1:phase") and move
  with their plot when an earlier plot is removed. Changing the view mode
  or the X-Y signal resets the axes.
- **Log axes** are refused for dB and degrees and for data with no
  positive value; points ≤ 0 are skipped (the line is lifted). With fewer
  than three decades, ticks are 1-2-5.
- **Cursors sit on the sweep variable** (time, frequency, DC source), not
  on a pixel: values are interpolated on the full data (in log10 f on
  Bode plots), so they do not depend on zoom or decimation. In X-Y a click
  snaps to the nearest simulated point of a curve, and the cursor is a
  marker on each curve (no line). With .step, each run is read at the
  same time / frequency.
- **Clicks**: the first click places A, the second B, later clicks move
  the nearer one; a cursor line can be dragged (within 6 px); a drag
  elsewhere zooms. Double-click no longer resets the zoom (it would move
  the cursors); the **Show everything** button does.
- **−3 dB** is 20·log10(1/√2) = −3.0103 dB below the highest gain of the
  line, searched on each side of the peak (low-pass, high-pass,
  band-pass). **Margins**: phase margin = 180° + phase where |T| first
  falls through 0 dB; gain margin = −|T| where the phase first crosses
  −180° + k·360°. Computed on the whole simulated range, and labelled
  "if this is a loop gain": the tool cannot know what the signal is.
- **Measurements are integrals over time**: LTspice's step is not
  constant (waves_tran.raw: the longest step is over 10× the shortest),
  so mean and RMS use the trapezoidal rule (RMS: exact ∫y² of a straight
  segment) between interpolated window ends. A plain average of the
  points would over-weigh edges. Min and max include the interpolated
  window ends.
- **Frequency**: rising crossings of (min + max) / 2 with a 10 % p-p
  hysteresis; (crossings − 1) / time between first and last. Needs one
  full period in view. Not given over frequency or a DC sweep (mean and
  RMS are not either: only min, max, p-p there). In X-Y, measurements are
  over the whole run, since the visible window is in the x signal.
- **Colour = run, dash = signal** (with .step): reading a run across
  stacked plots needs the same colour everywhere. With several signals in a
  plot the legend lists the signals (grey, by dash) and the runs (by
  colour) apart: 2 signals × 10 runs give 12 entries, not 20. Without
  .step, colours go to signals, with dashes only after 7 signals.
- **Many runs**: up to 7, the Okabe–Ito palette; more, viridis from 0 to
  0.8 (the yellow end is too pale on white), dark to light in step order,
  so the colour also reads as the parameter's order.
- **Legend placement** ('auto'): inside each plot while it has at most 6
  entries, in the corner (top right, top left, bottom right, bottom left)
  that covers the fewest drawn points; otherwise once under the figure,
  in columns. The user can force "in the plot", "under the plot" or
  "hidden".
- **Hidden runs** are left out of the plot, the cursor table and the
  measurements; the last one shown cannot be hidden (its box is disabled).
- **Style lives in the view of one file** (title, labels, colours), except
  line width and font size, which carry over to the next file opened (a
  habit, not a property of the data). Nothing is saved between visits.
- **A unit typed by the user replaces the symbol only**: the SI prefix
  chosen for the axis stays ("sec" on a millisecond axis gives "msec"),
  so the numbers stay right. Tables keep the file's units.
- **Colours** attach to the run (with .step, the same in every plot) or to
  the signal. The defaults stay colour-blind safe; a user's choice is
  theirs.
- **Sizes are text fields**, not number fields: a number field drops
  "2,5" (decimal comma) silently, found when testing in Romanian. Values
  are clamped (font 9–20, line 0.5–4); unreadable text keeps the old one.
- **dB and degrees in tables** have two decimals: "−0.0001714 dB" was
  correct but useless in a report.
- **Exports are the figure as seen** (current width, cursors included).
  PNG is drawn from the SVG on a white canvas, 2× or 4×. SVG numbers have
  at most 2 decimals (path points 1).
- **"SVG for PDF"**: physical size in mm (default 160, a usual text width),
  `dy` instead of `dominant-baseline`, no transparency, generic fonts, no
  role attribute. Checked by printing it to PDF with headless Edge: vector
  output, no images, real selectable text, Arial embedded, Romanian
  letters right. Not tried in Inkscape, LaTeX or Word (none installed).
- **CSV for the other tools**: comma, decimal point, one header row, each
  header `name [unit]`, always with brackets (`[]` without a unit),
  because Tefitzco Calc reads a header ending in "(out)" as a unit. dB is
  not a math.js unit, so magnitude is `V(out) dB []`; phase is `[deg]`.
  With .step the first column(s) are the step parameter(s) (`r []`) or
  the run number. Every simulated point in view, not the drawing. Calc
  reads at most 1000 rows (it says so); the page warns above that.
  Checked by reading 4 exported files (transient, AC, .step, X-Y) with
  Calc's own `parseCsv`, run from outside both repositories. The lab
  tool's reader was not checked (its repository is outside what this
  work may read).
- **Clipboard**: `ClipboardItem` with a PNG promise (Safari wants the write
  to start in the click). "Refused" and "not supported" have different
  messages.
- **The axes table updates in place** instead of being rebuilt, so Tab
  moves on normally while typing (found by testing with the keyboard:
  a rebuild lost the focus).
- **X-Y decimation**: min/max per column assumes ordered x, so X-Y uses
  segment dedupe instead: a 1M-point steady-state ellipse (traced 1000
  times) became 6,391 segments instead of 953,015 with plain
  consecutive-pixel dedupe (1.1 s and a frozen page → 0.32 s).
- **`npm run preview` sends the headers of `public/_headers`**
  (vite.config.ts), so the CSP is tested locally; the Worker is a separate
  same-origin script, allowed by `script-src 'self'`.
- **Offline (PWA)**: `src/pwa.ts` and the `serviceWorker()` plugin in
  vite.config.ts, copied from Calc: install stores every built file in a
  cache named after the build; pages come from the network first (a new
  version shows at once), the stored index.html offline; other files from
  the cache first (their names carry a hash). `/sw.js` is served with
  `Cache-Control: no-cache`. Not verified offline in a real browser: the
  app's built-in browser pane loads a page's scripts around the service
  worker (Calc, already live, behaves the same there); `tests/pwa.test.ts`
  runs the worker against fakes of the browser's caches and fetch.
- **Icons**: `scripts/icons.mjs` draws them (a sine wave on axes, Calc's
  colours); the PNGs are committed.
- **Tests read files with node:fs**; the Node types are referenced only in
  the test file, so `src/` cannot use Node APIs by mistake.

## Known issues

- The legend sits top right inside the plot and can cover the lines
  (e.g. charging curves); placement options come with report styling.
- No zoom on y with the mouse (only by typing a range); no panning.
- Zoom by dragging needs a mouse or a finger drag sideways; on touch
  screens vertical drags scroll the page (not tried on a real phone).
- Some error details (damaged header) are short English technical texts
  inside the translated message.
- Not tested on real files: noise and transfer-function analyses, `.step`
  in AC or DC analyses, stepped FastAccess files, `.raw` files over a few
  hundred kB (the largest sample is 0.9 MB), files from LTspice versions
  other than 26.1.1, LTspice for macOS.
- Stage 9 checked: the five downloads caught in the page (no file saved
  to the computer); PNGs decoded again (1410×876 and 2820×1752 for a
  705×438 figure, white, the three run colours, text and diacritics
  visible); SVG for PDF printed to PDF with headless Edge; CSV read by
  Calc. Copying to the clipboard could not be tried: the desktop app's
  browser denies clipboard-write (the page showed the right message).
- Stage 8 checked in the preview: titles typed with the keyboard (focus
  kept while the figure redraws), "sec" → "msec", line width "2,5", "abc"
  and out-of-range values, a colour picked, a new file clearing the title
  but keeping the sizes, dark page theme with the white figure.
- Stage 7 checked in the preview: rc_step10 (10 runs, viridis, legend
  under the plot), rc_step with V(in) and V(out) (legend of 5 entries in
  the empty bottom-right corner), hiding runs by mouse and keyboard, the
  four legend choices.
- Stage 6 checked against hand calculations: waves_tran.raw (sine mean
  0.5 V, RMS 0.86603 V; pulse mean 0.5 V, RMS 0.99933 V; 1 kHz; a 0.2 to
  2.7 ms zoom: 0.5393 V and 0.4404 V means) in tests and in the preview;
  the 1M-point file between 0.5 and 0.6 s: 157.2 mV amplitude, 111.1 mV
  RMS (= 157.2/√2), measured in 61 ms.
- Stage 5 checked against hand calculations: tests on the real files
  (RC: fc = 159.155 Hz within 0.1 %; RLC band-pass: f1 = 983.63 Hz,
  f2 = 2575.18 Hz within 0.1 %; three-pole loop: PM 3.486° and GM
  1.742 dB, solved from the formula outside the code). In the preview:
  mouse clicks, a mouse drag of a cursor line, typed positions with the
  keyboard only, .step runs, X-Y snapping, Romanian.
- Stage 4 checked in the same preview: mouse drag zoom (y follows:
  3.16 V at 1 ms to 4.32 V at 2 ms), typed range with the keyboard only,
  log y on I(R1) (a straight line), 3 ms zoom on the 1M-point file in
  14 ms.
- Stage 3 checked in the same preview: Bode of rc_ac (phase −45° near
  159 Hz), two stacked transient plots (V and mA), X-Y of the DC sweep and
  of the 1M-point file.
- Checked in the Claude desktop preview (Chromium) under the real CSP:
  all samples, a cut file, a non-.raw file named .raw, search, keyboard
  (Tab/Space on the list), a 375 px wide viewport, English/Romanian,
  light/dark, and a 28 MB LTspice file with 1,000,018 points (load and
  first plot 166 ms, redraw 58 ms). Firefox, Safari and real phones are
  untested; real drag and drop with the mouse was simulated with a
  DataTransfer, not done by hand.

## What is next

- Open the waveform-viewer text export of LTspice, once real exported
  files are in samples/ (see Status).
- Before publishing: test in Firefox, Safari and on a phone.
