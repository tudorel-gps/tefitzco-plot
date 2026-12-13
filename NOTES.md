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
- **Stage 3** (next, waiting for the owner's go-ahead): Bode with phase,
  X-Y, stacked plots with a shared x axis.
- Later stages, in the order of the specification: Bode / DC / X-Y plots,
  stacked plots with a shared axis, axes (auto/manual, lin/log, SI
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
- `src/plot/decimate.ts`: min/max decimation (≤ 4 points per pixel column).
- `src/plot/chart.ts`: the SVG chart (white background, real text,
  Okabe–Ito palette, grid, minor grid on log axes, legend, clip path).
- `src/ui/view.ts`: plot kind, signal list, default choice, search, lines
  and colours per run. Pure functions, tested on the samples.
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
- **AC files** show the magnitude in dB for now; the phase comes with the
  Bode plot in stage 3.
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
- Checked in the Claude desktop preview (Chromium) under the real CSP:
  all samples, a cut file, a non-.raw file named .raw, search, keyboard
  (Tab/Space on the list), a 375 px wide viewport, English/Romanian,
  light/dark, and a 28 MB LTspice file with 1,000,018 points (load and
  first plot 166 ms, redraw 58 ms). Firefox, Safari and real phones are
  untested; real drag and drop with the mouse was simulated with a
  DataTransfer, not done by hand.

## What is next

- Stage 3: Bode (dB and phase vs log frequency), X-Y, several stacked
  plots with a shared x axis, each with its own y axis and units.
