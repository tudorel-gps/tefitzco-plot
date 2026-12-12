# Tefitzco tool template

The common starting point for every tool in the Tefitzco family of free,
open-source tools for engineers and students: Vite + TypeScript + Vitest,
English/Romanian interface, light/dark mode, the standard footer, community
files, CI and a Content Security Policy for Cloudflare Pages.

## Start a new tool

1. On GitHub, press **Use this template → Create a new repository** (or
   `gh repo create <name> --public --template tudorel-gps/tool-template`).
2. Clone it, then `npm install` and `npm run dev`.
3. Work through the checklist below, then replace this README with
   [docs/README.template.md](docs/README.template.md).

### Checklist for a new tool

Search the code for `TODO(template)`; each one marks something to change.

- [ ] `src/site.ts`: `TOOL_NAME` and `REPO_URL` (the GitHub link must match
      the real repository), and the same URL in `index.html` (`#github-link`).
- [ ] `index.html`: title, description, favicon.
- [ ] `src/i18n.ts`: the tagline and every text, in English **and** Romanian.
- [ ] `src/prefs.ts`: a storage key of the tool's own (`<tool>:prefs`).
- [ ] `package.json`: name, description, homepage, repository, bugs.
- [ ] `public/_headers`: loosen the CSP only as much as a library needs.
- [ ] `NOTES.md` and `AGENTS.md`: fill in the tool's purpose and decisions.
- [ ] `.github/ISSUE_TEMPLATE/config.yml` and `CHANGELOG.md`: links to the
      new repository.
- [ ] `.github/FUNDING.yml`: the shared Sponsors / Ko-fi handles.
- [ ] README from `docs/README.template.md`.

## What is included

```
index.html            page with header, language and theme menus, standard footer
src/main.ts           wiring: language, theme, footer link
src/i18n.ts           every visible text in English and Romanian, fill(), initialLang()
src/prefs.ts          language and theme saved in localStorage (inside try/catch)
src/site.ts           TOOL_NAME and REPO_URL
src/style.css         Tefitzco colours, light/dark themes, footer, print basics
tests/                key parity of the two languages, footer, preferences
scripts/licenses.mjs  writes public/LICENSE.txt and THIRD_PARTY_LICENSES.txt
public/_headers       Content Security Policy and security headers (Cloudflare Pages)
.github/              CI (lint, test, build), issue forms, PR checklist, FUNDING.yml
NOTES.md, AGENTS.md   templates for design notes and rules for AI coding agents
CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md, CHANGELOG.md, LICENSE (MIT)
docs/README.template.md   README skeleton for the new tool
```

## Commands

```
npm install        # once
npm run dev        # dev server, http://localhost:5173
npm test           # unit tests (Vitest)
npm run lint       # oxlint
npm run build      # license notices, type check, production build into dist/
npm run preview    # serve dist/, http://localhost:4173
```

Deploy on Cloudflare Pages with build command `npm run build` and output
directory `dist` (environment variable `NODE_VERSION` = `22`), and give the
tool its subdomain of tefitzco.com.

## Shared principles

Free and open source (MIT), no accounts, no cookies, no tracking or
analytics, no external requests: the data stays in the browser. Every
visible text in English and Romanian. Calculations tested against values
worked out by hand. See the family overview in
[tefitzco-calc/docs/ECOSYSTEM.md](https://github.com/tudorel-gps/tefitzco-calc/blob/main/docs/ECOSYSTEM.md).

## License

MIT, see [LICENSE](LICENSE). Made by Tefitzco · contact@tefitzco.com
