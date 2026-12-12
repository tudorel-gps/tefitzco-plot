// Writes public/LICENSE.txt (this project's license) and
// public/THIRD_PARTY_LICENSES.txt (the licenses of every library that ends up
// in the built site: the "dependencies" in package.json and everything they
// depend on), from the license files shipped in node_modules.
// Run with: npm run licenses (the build runs it too).
//
// devDependencies (Vite, TypeScript, Vitest, oxlint) are build tools and are
// not shipped to visitors, so they are not listed.

import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const nm = join(root, 'node_modules');
const project = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

// Extra notices that are not in a license file, e.g. fonts with their own license.
// Example: { after: 'katex', text: 'KaTeX fonts: SIL Open Font License 1.1 ...' }
const EXTRA_NOTICES = [];

// Packages that ship no license file: where to find the text instead.
// Example: { seedrandom: { file: 'seedrandom.js', note: 'From the header of seedrandom.js.' } }
const LICENSE_IN_SOURCE = {};

/** All runtime packages, in a stable order. */
function runtimePackages() {
  const seen = new Set();
  const visit = (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    const pkg = readPackage(name);
    for (const dep of Object.keys(pkg.dependencies ?? {})) visit(dep);
  };
  for (const dep of Object.keys(project.dependencies ?? {})) visit(dep);
  return [...seen].sort();
}

function readPackage(name) {
  const file = join(nm, name, 'package.json');
  if (!existsSync(file)) throw new Error(`${name} is not installed; run npm install.`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

function licenseText(name, pkg) {
  const dir = join(nm, name);
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|notice|copying)(\.(md|txt))?$/i.test(f)).sort();
  if (files.length) return files.map((f) => readFileSync(join(dir, f), 'utf8').trim()).join('\n\n');
  const src = LICENSE_IN_SOURCE[name];
  if (!src) throw new Error(`No license file found for ${name}; add it to LICENSE_IN_SOURCE in scripts/licenses.mjs.`);
  const header = /^\/\*([\s\S]*?)\*\//.exec(readFileSync(join(dir, src.file), 'utf8'))?.[1] ?? '';
  if (!header.trim()) throw new Error(`No license header in ${name}/${src.file}.`);
  return `${src.note}\n\n${header.trim()}\n\n(${pkg.license})`;
}

function section(name) {
  const pkg = readPackage(name);
  const repo = typeof pkg.repository === 'string' ? pkg.repository : (pkg.repository?.url ?? '');
  return [
    '='.repeat(78),
    `${name} ${pkg.version} (${pkg.license})`,
    repo.replace(/^git\+/, '').replace(/^git:\/\//, 'https://').replace(/\.git$/, ''),
    '='.repeat(78),
    '',
    licenseText(name, pkg),
    '',
  ].join('\n');
}

const packages = runtimePackages();
const parts = [
  `Third-party software in this website
====================================

The website includes the following open-source libraries. Their licenses
and notices are reproduced below as their terms require.
`,
];
if (!packages.length) parts.push('No third-party libraries are included at the moment.\n');
for (const name of packages) {
  parts.push(section(name));
  for (const extra of EXTRA_NOTICES.filter((e) => e.after === name)) parts.push(extra.text);
}

mkdirSync(join(root, 'public'), { recursive: true });
writeFileSync(join(root, 'public', 'THIRD_PARTY_LICENSES.txt'), parts.join('\n'));
writeFileSync(join(root, 'public', 'LICENSE.txt'), readFileSync(join(root, 'LICENSE'), 'utf8'));
console.log(`Wrote public/THIRD_PARTY_LICENSES.txt (${packages.length} packages) and public/LICENSE.txt`);
