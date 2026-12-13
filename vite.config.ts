import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

/** The headers of public/_headers (Cloudflare Pages), so `npm run preview` runs under the same CSP. */
function pagesHeaders(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(new URL('./public/_headers', import.meta.url), 'utf8').split(/\r?\n/)) {
    const m = /^\s+([A-Za-z-]+):\s*(.+)$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

export default defineConfig({
  base: './',
  preview: { headers: pagesHeaders() },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
