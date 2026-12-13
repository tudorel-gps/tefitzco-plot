import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { precacheList, serviceWorkerSource } from './src/pwa';

/** Files of public/ that the build copies as they are. */
function publicFiles(dir = 'public'): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? publicFiles(p) : [relative('public', p).replace(/\\/g, '/')];
  });
}

/** Writes sw.js with the list of this build's files, so the app works offline. */
function serviceWorker(): Plugin {
  return {
    name: 'tefitzco-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const hash = createHash('sha256');
      const built = Object.values(bundle).map((item) => {
        hash.update(item.fileName);
        hash.update(item.type === 'chunk' ? item.code : typeof item.source === 'string' ? item.source : Buffer.from(item.source));
        return item.fileName;
      });
      const copied = publicFiles();
      copied.forEach((f) => hash.update(f).update(readFileSync(join('public', f))));
      const files = precacheList([...built, ...copied]);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorkerSource(files, hash.digest('hex').slice(0, 12)) });
    },
  };
}


/** The headers of public/_headers (Cloudflare Pages), so `npm run preview` runs under the same CSP. */
function pagesHeaders(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(new URL('./public/_headers', import.meta.url), 'utf8').split(/\r?\n/)) {
    const m = /^\s+([A-Za-z-]+):\s*(.+)$/.exec(line);
    if (m && m[1] !== 'Cache-Control') out[m[1]] = m[2]; // that one is only for /sw.js
  }
  return out;
}

export default defineConfig({
  plugins: [serviceWorker()],
  base: './',
  preview: { headers: pagesHeaders() },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
