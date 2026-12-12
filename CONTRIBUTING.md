# Contributing

Thank you for helping. This is a small project for students and engineers,
and every careful bug report, translation fix or pull request makes it more
trustworthy. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Running the project and the tests

You need Node.js 20 or newer.

```
npm install        # once
npm run dev        # dev server with live reload, http://localhost:5173
npm test           # all unit tests (npm run test:watch keeps watching)
npm run lint       # oxlint
npm run build      # license notices, type check and production build
npm run preview    # serve the production build, http://localhost:4173
```

Before you open a pull request, `npm run lint`, `npm test` and
`npm run build` must all pass. The same three run in CI on every push and
pull request.

## How the code is organised

[NOTES.md](NOTES.md) describes the files and explains the design decisions;
read the part about the area you are changing before you change it. Keep
calculations in plain functions without DOM code, so they can be tested.

## Coding style

- TypeScript in strict mode; no `any` unless there is no other way (and then
  with a comment saying why).
- Two-space indentation, single quotes, semicolons, about 120 characters per
  line at most. oxlint (`npm run lint`, rules in `.oxlintrc.json`) checks the rest.
- Small, plain functions with a one-line comment saying what they are for.
  Names that say what a thing is (`plotSvg`, `toHash`), not how.
- No new runtime dependency without a good reason: every library ends up in
  the download of every visitor and in the license notices. Discuss it in an
  issue first.
- No tracking, analytics, cookies, external fonts, CDNs or network calls.
  The site must work offline once loaded.

### Rules for the maths

- **Every calculation is tested against a value worked out by hand** (or
  taken from a cited reference), not against what the code happens to
  print. Put the working in a comment next to the expected value, like the
  tests in `tests/examples.test.ts`.
- Test the units and the display as well as the number (`2.553 mA`, not
  just 0.002553).
- If you change how something is rounded or displayed, say so in the pull
  request and update NOTES.md.

### Text and translations

- Every piece of text a person can see exists in **English and Romanian**.
- All of it lives in `src/i18n.ts` (larger tools may add more files, listed
  in NOTES.md). Tests fail if a key is missing in one language or if the
  placeholders (`{n}`) differ.

## How to propose a change

1. For anything larger than a small fix, open an issue first and describe
   what you want to change and why, so we can agree before you spend time.
2. Fork the repository and create a branch (`fix-psi-conversion`,
   `add-log-axes`).
3. Make the change with tests, keep commits small with clear messages, and
   update NOTES.md (status, decisions or known issues) when behaviour
   changes. Add a line under "Unreleased" in [CHANGELOG.md](CHANGELOG.md).
4. Open a pull request and fill in the checklist in the template.

By contributing you agree that your contribution is released under the
[MIT License](LICENSE) of this project.

## How to add or improve a translation

**Fixing Romanian text** is very welcome. Edit the `ro` dictionary in
`src/i18n.ts`, keep the `{placeholders}` and any HTML tags as they are, and
run `npm test`.

**Adding a new language**: add its code to `Lang` and `LANGS` in
`src/i18n.ts`, add a dictionary with every key of `en`, add an `<option>`
to the language menu in `index.html`, and run `npm test`; the key-parity
test tells you what is missing.

## How to report a calculation bug

A wrong result is the most important kind of bug. Use the **"Calculation
gives a wrong result"** issue template and include:

- **the exact input** (copied as text, not a screenshot), or an exported
  file;
- **what the tool showed**;
- **the value you expected, with its unit**;
- **where the expected value comes from**: your hand calculation (show the
  steps), a textbook (title, edition, page), a datasheet, or another tool.

A minimal example helps most: remove everything that is not needed to show
the problem. A report such as "it shows *X*; I expected 220.9 ms, because
4.7 × 10³ Ω × 47 × 10⁻⁶ F = 0.2209 s" can be turned straight into a test.

For other bugs, use the bug report template and say which browser and
operating system you use.

## Security

Please do not report security problems in public issues; see
[SECURITY.md](SECURITY.md).
