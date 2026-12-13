# Tefitzco Plot

Tefitzco Plot does one thing: it turns LTspice simulation results (.raw
files) into clean plots for reports. Free, open source (MIT), and entirely in
your browser: files never leave your computer. Planned address:
**plot.tefitzco.com**.

> **Status: in development, stage 1 of several.** The .raw parser is done and
> tested on real LTspice files. There is no file picker or plot yet. See
> [NOTES.md](NOTES.md) for the plan.

See also: [Tefitzco Calc](https://calc.tefitzco.com) (calculations with
units) and the [lab data plotter](https://lab.tefitzco.com) (plots and fits
of measurements). The tools exchange data as CSV files.

## Supported files (parser, stage 1)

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
