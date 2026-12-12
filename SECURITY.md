# Security policy

This tool is a static website: it has no server code, no accounts and no
database, and data stays in the visitor's browser. Security problems are
still possible, for example crafted input or a file that runs script in the
page, or a weakness in the Content Security Policy.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

- Email **contact@tefitzco.com** with the subject "Security: <tool name>",
  or
- use GitHub's private vulnerability reporting: the **Security** tab of the
  repository → **Report a vulnerability** (if it is enabled).

Please include what an attacker could do, the steps or a proof of concept
(for example the share link or file), and the browser you used. We will
acknowledge the report within 7 days, keep you informed, and credit you in
the changelog if you wish once a fix is released.

## Supported versions

Only the latest version (the `main` branch, which is what the live site
serves) receives fixes.

## Scope

In scope: this repository's code, its file and link formats, the headers
in `public/_headers`. Out of scope: problems in the browser itself,
in Cloudflare's infrastructure, or in third-party libraries that are already
fixed upstream (please report those to the library; we will update it).
