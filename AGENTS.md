# AGENTS.md: Tefitzco Plot

Instructions for AI coding agents (OpenCode, Claude Code, others) working
in this repository. Read this file, then `NOTES.md`, before changing
anything. The family's plan and the next tasks are in
`tefitzco-calc/docs/ROADMAP.md`.

- **Site:** https://plot.tefitzco.com (live, Cloudflare Pages project `tefitzco-plot`, connected to GitHub `main`)
- **Repository:** https://github.com/tudorel-gps/tefitzco-plot

## What it does

Report-ready plots of LTspice simulation results: opens `.raw` files
(binary, ASCII, double, FastAccess, `.step` runs with the `.log`), plots
time, AC (Bode: dB and phase), DC and X-Y, cursors and measurements (−3 dB
points, margins, mean, RMS, frequency), exports SVG, PNG, SVG for PDF and
the data in view as CSV in the family format. Parsing runs in a Web
Worker. Offline (PWA).

## What it does not do

It does not fit measured data (Lab), does not calculate with units (Calc),
does not read CSV and does not run simulations.

## Structure

```
src/raw/        .raw/.log reader (parse.ts) in a Web Worker (worker.ts,
                client.ts, protocol.ts)
src/plot/       SVG figure (chart.ts), ticks and number formats, decimation
src/analysis/   interpolation, Bode readings, measurements
src/ui/view.ts  view state → figure (no DOM); src/main.ts the page
src/export/     SVG, SVG for PDF, CSV (visibleCsv)
src/i18n.ts     EN/RO; src/site.ts links
samples/        real LTspice files and their netlists (samples/README.md)
tests/          Vitest; tests/fixtures/ = the CSV exports other tools read
```

## Commands

```
npm ci             # install exactly what package-lock.json lists
npm run dev        # http://localhost:5173
npm test           # Vitest, once
npm run lint       # oxlint, zero warnings allowed
npm run build      # license notices, tsc --noEmit, vite build → dist/
npm run preview    # serve dist/ with the same headers, http://localhost:4173
```
Node 20.19+ or 22.12+ (CI uses 22).

## What is verified

- 147 tests, lint and build pass (13 Dec 2026).
- The parser on real LTspice 26.1.1 files in `samples/`; Bode readings and
  measurements against hand calculations (NOTES.md, Stages 3 to 9).
- The CSV export of two new samples is pinned (`tests/chain.test.ts`) and
  read by Lab and Calc.

## What is not verified

- Noise and transfer-function analyses, `.step` in AC/DC, files from other
  LTspice versions or macOS, files over a few MB in tests.
- Firefox, Safari, real phones.

## Rules specific to this repository

- **CSP**: no inline styles or `style` attributes; set styles through
  `element.style` (CSSOM).
- **LTspice format**: never invent format details. Anything the parser
  assumes must be checked on a real file in `samples/` (made with
  `LTspice.exe -b`, listed in `samples/README.md`) or marked unverified.

## The family rules (the same in every Tefitzco repository)

- **One job per tool.** If a feature belongs to another tool of the chain,
  it goes there. The family, its statuses and the "see also" links are
  listed in `tefitzco-hub/src/data/tools.json` and `docs/ECOSYSTEM.md`.
- **Static site, privacy first.** Vite + TypeScript, no backend, no
  accounts, no cookies, no analytics, no external requests (no CDNs, web
  fonts or APIs). Data stays in the browser. `public/_headers` holds a
  strict Content Security Policy; keep it strict (no inline scripts, no
  `unsafe-eval`; `style-src 'unsafe-inline'` only where a library needs it
  and the file says why).
- **MIT.** Everything added must be compatible with MIT. Do not copy code,
  text, UI or symbols from other products. A new runtime dependency needs a
  reason and must end up in `public/THIRD_PARTY_LICENSES.txt`
  (`npm run licenses`, which the build also runs).
- **Two languages.** Every visible text exists in English and Romanian.
  Romanian uses the formal address ("Alegeți", "Vedeți și", not "Alege",
  "Vezi și"). Data files (CSV, exports) are language-neutral.
- **Same look.** Header with language and theme switches, the shared
  palette, light and dark themes, and the same footer: "Made by Tefitzco ·
  contact@tefitzco.com · Source code on GitHub · MIT license · Third-party
  licenses" plus one privacy sentence. A "See also" section links only to
  tools that are live (no 404s).
- **Maths is tested against references.** Every calculation has a test
  whose expected value was worked out by hand, by an independent script or
  taken from a cited source, with the working in a comment. Never take the
  expected value from the code's own output.
- **Checks before every commit:** `npm run lint`, `npm test`,
  `npm run build`. CI (`.github/workflows/ci.yml`) runs the same on Ubuntu,
  Node 22. Check the exit code: `npm run lint | tail` hides a failure.
- **Git.** Small commits with clear messages, on `main` unless the person
  asks otherwise. Commit email: the private GitHub address
  `198116007+tudorel-gps@users.noreply.github.com`, name `tudorel-gps`
  (`git config user.email ...` in each clone). Never force-push, never
  delete branches or files the task did not ask for, never push, create
  repositories or change GitHub settings unless the person asks.
- **Notes.** Keep `NOTES.md` (status, decisions, what is verified and what
  is not, known issues) and `CHANGELOG.md` ("Unreleased") current.
- **Honesty.** Do not claim features, tests or results that do not exist.
  Say what was not tested (browsers, devices, real hardware).

## The shared CSV format

The tools hand data to each other as CSV, specified in
`tefitzco-calc/docs/CSV-FORMAT.md` (read it before touching an import or
an export). In short: UTF-8 without BOM, LF; `#` comment lines above
exactly one header row; comma separator; dot decimals, optional exponent,
no units or thousands separators in cells, no empty cells; header cells
`name [unit]` with the unit always in brackets (`[]` when there is none);
dB is part of the name (`V(out) dB []`), phase is `[deg]`; RFC 4180 quotes
when a cell contains a comma or a quote; the first column is the
independent variable; `# range: NAME FROM to TO UNIT` tells Lab which
column is x.

Writers: Tefitzco Plot, Filter Studio. Readers: Lab, Calc. Each writer
pins its export with a fixture test, and the readers test byte-for-byte
copies of those fixtures (`chain.test.ts` in plot, filters, lab and calc).
When an export changes on purpose, update the fixture in the writer and
the copies in Lab (`src/lib/fixtures/`) and Calc (`tests/fixtures/`) in
the same change.

## Publishing (Cloudflare Pages)

Every tool is a static build: build command `npm run build`, output
directory `dist`, environment variable `NODE_VERSION` = `22`.

- **Projects connected to GitHub** (calc, lab, plot today): every push to
  `main` deploys to production; other branches get preview URLs. So a push
  to `main` **is** a release: run the three checks first.
- **A new project with wrangler** (direct upload, no GitHub connection
  needed). The person logs in once; the agent must not handle tokens:
  ```
  npm run build
  npx wrangler login                      # the person, in a browser
  npx wrangler pages project create <project> --production-branch main
  npx wrangler pages deploy dist --project-name <project> --branch main
  ```
  Then the custom domain, in the Cloudflare dashboard: **Workers & Pages →
  <project> → Custom domains → Set up a custom domain →
  `<tool>.tefitzco.com`**. `tefitzco.com` is on Cloudflare DNS, so the
  CNAME is added for you. (As of December 2026 wrangler has no command to
  attach a custom domain to a Pages project; check `npx wrangler pages
  --help` in case that changed.) Wrangler is not installed globally on the
  author's machine; `npx wrangler` fetches it.
- **After a deploy**: the page loads, `LICENSE.txt` and
  `THIRD_PARTY_LICENSES.txt` answer 200, and the response carries the
  `Content-Security-Policy` header (browser tools → Network → Headers, or
  `curl -sI https://<tool>.tefitzco.com`). Then set the tool `live` with its
  URL in the hub's `tools.json`, and add it to the "See also" of its
  neighbours.

## Traps met so far

- **Paths with spaces (Windows).** The checkouts live in
  `Documents/Default Project/`. Node scripts must turn `import.meta.url`
  into a path with `fileURLToPath`, never `.pathname` (it keeps `%20`;
  Calc's build broke on that until December 2026).
- **Line endings.** Repositories with `.gitattributes` (`eol=lf`) are
  stable. Lab and the hub have none: a build on Windows can rewrite
  `public/THIRD_PARTY_LICENSES.txt` with other line endings only. If
  `git diff` shows no content change, `git checkout -- <file>`.
- **Local DNS.** On the author's machine `lab.` and `plot.tefitzco.com` did
  not resolve locally while they were live. Check with
  `curl --resolve <host>:443:104.21.7.147 https://<host>` or another
  network before concluding a site is down.
- **LTspice files.** `LTspice.exe` is in
  `%LOCALAPPDATA%\Programs\ADI\LTspice\` (version 26.1.1); run netlists
  with `LTspice.exe -b file.cir`. The `.raw` header's `Title:` line and the
  `.log` file contain the full local path: rewrite the Title to
  `* <name>.cir` and do not commit `.log`/`.op.raw` unless a test needs
  them. Inductors get `Rser=1m` by default; write `Rser=0` when comparing
  with ideal maths. Ask for double precision with
  `.options numdgt=16 plotwinsize=0`.
- **oxlint's Vitest rules.** Every `it` needs an `expect` (`expect-expect`),
  and `expect()` takes one argument (`valid-expect`: no message argument;
  use `it.each` names instead).
- **Fixtures in TypeScript tests.** Not every repo has `@types/node`;
  import fixtures with Vite's `?raw` (`import text from './x.csv?raw'`) or
  `import.meta.glob`, which work everywhere.
