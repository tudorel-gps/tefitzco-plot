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

## Deploy (Cloudflare Pages)

Build command `npm run build`, output directory `dist`, environment variable
`NODE_VERSION` = `22`; custom domain plot.tefitzco.com. `public/_headers`
sets the Content Security Policy.

## License

MIT, see [LICENSE](LICENSE). Made by Tefitzco · contact@tefitzco.com
