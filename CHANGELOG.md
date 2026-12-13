# Changelog

All notable changes to this project are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project
uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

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
