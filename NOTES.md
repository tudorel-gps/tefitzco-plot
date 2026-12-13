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
- **Stage 4** (next, waiting for the owner's go-ahead): axes: auto and
  manual range, zoom, linear/log, minor grid on linear axes.
- Later stages, in the order of the specification: axes (auto/manual, lin/log, SI
  prefixes, grids), two cursors and −3 dB / margins, measurements panel,
  .step colours and legend, report styling, exports (SVG, PNG 2x/4x,
  PDF-friendly SVG, clipboard, CSV of the visible data), min/max decimation
  for 1M+ points, the LTspice waveform-viewer text export.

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
- `src/plot/ticks.ts`: nice linear ticks, decades, SI prefixes, decimal
  separator per language, real minus sign.
- `src/plot/decimate.ts`: min/max decimation (≤ 4 points per pixel
  column) for ordered x; `pixelDedupe` for X-Y (each pixel-to-pixel
  segment drawn once).
- `src/plot/chart.ts`: `renderFigure`, one SVG with stacked panels (white
  background, real text, Okabe–Ito palette, grid, minor grid on log axes,
  a legend per panel, clip paths, left margins aligned).
- `src/ui/view.ts`: plot kind, modes (stack / bode / xy), view state
  (plots, active plot, x signal), signal list and search, `buildFigure`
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
- **X-Y decimation**: min/max per column assumes ordered x, so X-Y uses
  segment dedupe instead: a 1M-point steady-state ellipse (traced 1000
  times) became 6,391 segments instead of 953,015 with plain
  consecutive-pixel dedupe (1.1 s and a frozen page → 0.32 s).
- **`npm run preview` sends the headers of `public/_headers`**
  (vite.config.ts), so the CSP is tested locally; the Worker is a separate
  same-origin script, allowed by `script-src 'self'`.
- **Tests read files with node:fs**; the Node types are referenced only in
  the test file, so `src/` cannot use Node APIs by mistake.

## Known issues

- The legend sits top right inside the plot and can cover the lines
  (e.g. charging curves); placement options come with report styling.
- No zoom yet; the plot always shows the whole file.
- Some error details (damaged header) are short English technical texts
  inside the translated message.
- Not tested on real files: noise and transfer-function analyses, `.step`
  in AC or DC analyses, stepped FastAccess files, `.raw` files over a few
  hundred kB (the largest sample is 0.9 MB), files from LTspice versions
  other than 26.1.1, LTspice for macOS.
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

- Stage 4: axes: auto and manual range, zoom, linear/log on both axes,
  minor grid; then cursors (stage 5).
