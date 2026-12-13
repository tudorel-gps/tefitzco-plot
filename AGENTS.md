# Rules for AI coding agents

## The project

Tefitzco Plot (plot.tefitzco.com) is a free tool of the Tefitzco family for
engineers and students: a static website, MIT licensed. It does **one** job:
it shows LTspice simulation results (.raw files) as report-ready plots. It
does not fit measurements (that is the lab tool) and does not calculate with
units (that is calc); data moves between the tools as CSV. Read **NOTES.md
first**: it has the status, the design decisions and the known issues.

## Rules

- **MIT**: everything added must be compatible with the MIT license. Do not
  copy code, text, UI or symbols from other products. New runtime
  dependencies need a reason; they go into the license notices
  (`npm run licenses`).
- **Privacy**: no tracking, no analytics, no cookies, no accounts, no
  external requests (CDNs, fonts, APIs). Data stays in the browser. Keep
  `public/_headers` strict.
- **Maths**: every calculation is tested against reference values worked
  out by hand or taken from a cited source, with the working in a comment.
  Never take the expected value from the code's own output.
- **Languages**: every new or changed visible text has an English **and** a
  Romanian string (formal Romanian: "Alegeți", not "Alege").
- **Checks**: `npm run lint`, `npm test` and `npm run build` must pass before
  a commit.
- **Git**: small commits with clear messages. **Never push, create
  repositories or change GitHub settings unless the person asks.**
- **Notes**: always update NOTES.md (status, decisions, known issues) and
  add a line to CHANGELOG.md under "Unreleased".
- **LTspice format**: never invent format details. Anything the parser
  assumes must be checked on a real file in samples/ (generate it with
  `LTspice.exe -b`, see samples/README.md), or be marked as unverified in a
  comment with a test.
- **Honesty**: do not claim features, tests or results that do not exist;
  list what was not tested.
