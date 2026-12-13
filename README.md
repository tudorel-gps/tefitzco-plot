# Tefitzco Plot

Tefitzco Plot does one thing: it turns LTspice simulation results (.raw
files) into clean plots for reports. Free, open source (MIT), and entirely in
your browser: files never leave your computer. Planned address:
**plot.tefitzco.com**.

> **Status: in development, stage 9 of several.** Open a .raw file (and its
> .log for .step values), pick signals from a searchable list, and plot
> them in stacked plots, as a Bode plot or as X-Y, zoom, set the axes and
> read values with two cursors and measurements, style the figure for a
> report and export it (SVG, PNG, SVG for PDF, clipboard, CSV).
> See [NOTES.md](NOTES.md) for the plan.

## Role in the ecosystem

The Tefitzco tools form a chain. Each does one job and passes its data to the next as a CSV file in one shared format ([CSV-FORMAT.md](https://github.com/tudorel-gps/tefitzco-calc/blob/main/docs/CSV-FORMAT.md)):

```
filters → plot → lab → calc
```

- Filters: design a filter (a separate project, made by someone else).
- **Tefitzco Plot**: present LTspice simulation results as report-ready plots. ← this tool
- [Lab data plotter](https://lab.tefitzco.com): analyse measurements: fits with uncertainties, plots, a millimetre graph-paper guide.
- [Tefitzco Calc](https://calc.tefitzco.com): calculate: formulas, units, complex numbers, uncertainties; plots only of functions and small tables.

What Tefitzco Plot does **not** do: fits and regressions on measurements
(use Lab), calculations with units (use Calc), filter design (Filters).
Its CSV export ("CSV of the data in view") is the way into Lab and Calc.

## Usage

1. Drop an LTspice `.raw` file anywhere on the page, or press **choose
   files**. For a `.step` simulation, select the `.log` file too.
2. Tick signals in the list (the search box filters it). `.op` files show
   a table.
3. **Add a plot** stacks another plot under the first, on the same x axis
   with its own y axis; the **Plot n** buttons choose which plot the list
   edits. Put signals with different units in different plots.
4. **View**: transient and DC files plot over time / the swept source, or
   **X-Y** with any signal on the x axis. AC files are shown as Bode plots:
   magnitude (dB) and phase (°) over a logarithmic frequency axis.
5. **Zoom**: drag sideways across a plot; **Show everything** goes
   back. **Axes and grid** lets you type exact ranges
   (SI prefixes work: `2m`, `1.5k`, `4.7µ`), switch any axis to
   logarithmic, and turn the grid and minor grid on or off.
6. **Cursors**: click the plot to place A, then B; drag a cursor line to
   move it, or type its position. The table gives every line at A and B,
   B − A, and 1/|Δt| for time. Under a Bode plot: the −3 dB point(s) and,
   if the signal is a loop gain, the phase and gain margins.
7. **Measurements**: min, max and peak-to-peak of every line over what is
   in view; over time also the mean, RMS (both averaged over time, as the
   simulation step is not constant) and frequency.
8. **.step runs**: each run keeps one colour in every plot; several
   signals in one plot are told apart by dashes. Tick runs on or off in
   **Runs (.step)**. The legend finds the emptiest corner of the plot, or
   goes under it when long; **Axes and grid → Legend** can force either,
   or hide it.
9. **Report style**: a title, your own axis titles and unit symbols (the SI
   prefix stays), font size, line width and line colours. The figure is
   always on white, also with the dark page theme.
10. **Export**: SVG, PNG at 2× or 4×, **SVG for PDF** (a size in mm, made
    for Inkscape, LaTeX and Word), **Copy image**, and **CSV of the data in
    view**: every simulated point in view, comma-separated with a decimal
    point and units in the header (`time [s]`), which Tefitzco Calc reads
    (up to 1000 rows).

Large files are fine: the file is parsed in a background worker and lines
are drawn from at most four points per pixel column, peaks kept.

See also: [Tefitzco Calc](https://calc.tefitzco.com) (calculations with
units) and the [lab data plotter](https://lab.tefitzco.com) (plots and fits
of measurements). The tools exchange data as CSV files.

## Supported files

LTspice `.raw` files:

- binary (UTF-16LE header, "Binary:") and ASCII (`-ascii`, "Values:");
- transient (`.tran`), AC (`.ac`, complex), DC sweep (`.dc`), operating
  point (`.op`);
- single-precision traces with a double time axis (the default), all-double
  files (flag `double`), FastAccess files (flag `fastaccess`);
- `.step` simulations: the runs are split; their parameter values come from
  the LTspice `.log` file, because the .raw file does not contain them.

Files that cannot be read give a coded error (empty, not a .raw file,
damaged header, no data, bad value). A binary file cut short (a simulation
still running) keeps its complete points, with a warning.

Not yet: the text/CSV export of the LTspice waveform viewer, noise and
transfer-function analyses (read, but not tested on real files), ngspice
files.

## Commands

```
npm install        # once
npm run dev        # dev server, http://localhost:5173
npm test           # unit tests (Vitest), including the real LTspice samples
npm run lint       # oxlint
npm run build      # license notices, type check, production build into dist/
npm run preview    # serve dist/, http://localhost:4173
```

## Deploying on Cloudflare Pages

It is a static site, so any static host works. On Cloudflare Pages
(dashboard names as of December 2026):

1. In the Cloudflare dashboard: **Workers & Pages → Create → Pages →
   Connect to Git**, and pick the repository.
2. Build settings: framework preset **None** (or Vite), build command
   `npm run build`, build output directory `dist`, environment variable
   `NODE_VERSION` = `22`.
3. Save and deploy. Every push to `main` deploys again; other branches get
   preview URLs.
4. Custom domain **plot.tefitzco.com**: in the Pages project, **Custom
   domains → Set up a custom domain**, enter `plot.tefitzco.com`, and
   confirm. If `tefitzco.com` uses Cloudflare DNS the record is added for
   you; otherwise add a `CNAME` record `plot` → `<project>.pages.dev`.
5. Check the result: the page loads, a sample opens, and the response has
   the `Content-Security-Policy` header (browser developer tools → Network
   → the page → Headers).
6. Offline: after the first visit the site works without a connection (a
   service worker written by the build keeps its files). `/sw.js` is sent
   with `Cache-Control: no-cache` (public/_headers), so a new deploy is
   picked up on the next visit.

`public/_headers` sets security headers (including a Content Security
Policy) that Cloudflare Pages applies; other hosts ignore the file. The
policy allows only the site itself: no CDNs, no external fonts, no
analytics. `npm run preview` serves `dist/` with the same headers, so a
policy problem shows up there before deploying.

### The GitHub link

The footer's "Source code on GitHub" link comes from one constant,
`REPO_URL` in `src/site.ts`. **It must match the real repository name**: if
the repository is renamed, moved to another account or organization, or you
deploy a fork, change it there, in the copy in `index.html` and in this
README (a test checks that the three agree): currently
https://github.com/tudorel-gps/tefitzco-plot (private until published).

## Contributing

Bug reports, translations and pull requests are welcome. Please read
[CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).
A plot that shows a wrong value, or a .raw file that does not open, is the
most valuable bug report: attach the file (or the circuit that makes it) if
you can. Security issues: see [SECURITY.md](SECURITY.md). Changes are
listed in [CHANGELOG.md](CHANGELOG.md).

## License and third-party notices

MIT, see [LICENSE](LICENSE). The built site carries `LICENSE.txt` and
`THIRD_PARTY_LICENSES.txt` (made by `npm run licenses` from the runtime
dependencies; there are none at the moment, so it says so). LTspice is a
product of Analog Devices; this tool is not made by or affiliated with
Analog Devices and only reads the files LTspice writes. Made by Tefitzco ·
contact@tefitzco.com
