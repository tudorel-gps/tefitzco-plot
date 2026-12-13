# Changelog

All notable changes to this project are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project
uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Family: the page states Plot's role, what it does not do and the chain
  filters → plot → lab → calc; README "Role in the ecosystem".
- CSV export starts with `#` comment lines (source, x range) in the shared
  Tefitzco CSV format.
- Works offline and can be installed as an app (manifest, icons, service
  worker written by the build).
- Quality pass: README deploy steps, AGENTS file map and CSP rule, test
  that README, footer and `REPO_URL` agree.
- Stage 1: parser for LTspice .raw files (`src/raw/parse.ts`): binary
  (UTF-16LE header) and ASCII; real, complex and double data; FastAccess
  layout; transient, AC, DC sweep and operating point; `.step` runs, with
  parameter values read from the LTspice .log. Coded errors for files that
  cannot be read; a binary file cut short keeps its complete points.
- Real sample files generated with LTspice 26.1.1 (`samples/`) and tests on
  every one: RC charge at t = RC (63.2 %), RC low-pass at fc (−3.01 dB, −45°).
- Stage 2: open files by drop or picker (parsed in a Web Worker), signal
  list with search, SVG plot for transient, DC and AC (magnitude in dB, log
  frequency), .step runs in colour with parameter values in the legend,
  table for .op, translated error messages, SI-prefix axes, min/max
  decimation for files with a million points.
- Stage 3: up to six stacked plots with a shared x axis and their own y
  axes; Bode plots (magnitude and unwrapped phase, phase ticks in steps of
  15/30/45/90°); X-Y plots with any signal as x, drawn fast even when the
  curve retraces itself a thousand times.
- Stage 9: exports: SVG, PNG 2×/4×, SVG for PDF (size in mm, no
  transparency, no dominant-baseline), copy image, CSV of the data in view
  (headers `name [unit]` as Tefitzco Calc reads them). SVG numbers rounded
  to 2 decimals.
- Stage 8: report style panel: figure title, axis titles and units, font
  size, line width, line colours. dB and degree values in tables have two
  decimals.
- Stage 7: .step runs keep one colour across plots, signals differ by
  dash; viridis for more than 7 runs; show or hide runs; legend in the
  emptiest corner or under the figure (or forced / hidden). New LTspice
  sample with 10 runs.
- Stage 6: measurements panel over the visible range: min, max, p-p; over
  time also mean and RMS (time-weighted) and frequency. New LTspice
  sample: a sine and a pulse with known values.
- Stage 5: cursors A and B (click, drag, or typed), values of every line
  at the cursors with B − A and 1/|Δt|; −3 dB points and loop-gain phase
  and gain margins under Bode plots. Double-click no longer resets the
  zoom (use Show everything). Two new LTspice samples: RLC band-pass and
  a three-pole loop gain.
- Stage 4: drag-to-zoom on the shared x axis (double-click to reset),
  typed axis ranges with SI prefixes, automatic y fitted to the visible
  data, logarithmic x and y axes, grid and minor grid switches; only the
  visible points are processed, so zooming a 1M-point file takes ~15 ms.
- `npm run preview` applies the CSP from `public/_headers`.
- Front page: the tool's role, "See also" links to Tefitzco Calc and the lab
  data plotter.

## [0.1.0] - 2026-12-12

### Added

- Created from tool-template: Vite + TypeScript + Vitest, oxlint,
  English/Romanian texts, light/dark theme, standard Tefitzco footer, license
  notices script, Content Security Policy for Cloudflare Pages, community
  files, CI.

[Unreleased]: https://github.com/tudorel-gps/tefitzco-plot/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/tudorel-gps/tefitzco-plot/releases/tag/v0.1.0
