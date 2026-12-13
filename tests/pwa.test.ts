// Offline app (PWA): the precache list, the service worker's behaviour (run
// against small fakes of the browser's caches and fetch), the manifest and
// the page's links to it.
import { describe, it, expect } from 'vitest';
import { precacheList, serviceWorkerSource, CACHE_PREFIX } from '../src/pwa';
import manifestText from '../public/manifest.webmanifest?raw';
import headers from '../public/_headers?raw';
import html from '../index.html?raw';

describe('precache list', () => {
  it('keeps the page, scripts, styles, woff2 fonts, icons and notices; drops server files, maps and old font formats', () => {
    const files = precacheList([
      'index.html',
      'assets/index-abc.js',
      'assets/index-abc.js.map',
      'assets/index-def.css',
      'assets/KaTeX_Main-Regular-x.woff2',
            '_headers',
      'sw.js',
      'icon-192.png',
      'manifest.webmanifest',
      'LICENSE.txt',
    ]);
    expect(files).toEqual([
      'LICENSE.txt',
      'assets/KaTeX_Main-Regular-x.woff2',
      'assets/index-abc.js',
      'assets/index-def.css',
      'icon-192.png',
      'index.html',
      'manifest.webmanifest',
    ]);
  });
});

// ---- a tiny service worker host ------------------------------------------------------------

class FakeResponse {
  constructor(readonly body: string, readonly ok = true) {}
}

/** What the worker's handlers receive: waitUntil/respondWith, plus the request for fetch. */
interface FakeEvent {
  request?: { url: string; mode: string; method: string };
  waitUntil: (p: Promise<unknown>) => void;
  respondWith: (p: Promise<FakeResponse>) => void;
}

function host(network: Record<string, string>, online = true) {
  const handlers: Record<string, (e: FakeEvent) => void> = {};
  const stores = new Map<string, Map<string, FakeResponse>>();
  const path = (u: string | { url: string }) => new URL(typeof u === 'string' ? u : u.url, 'https://calc.test/').pathname.slice(1);
  const fetchFake = async (r: string | { url: string }) => {
    const p = path(r) || 'index.html'; // the server answers / with index.html
    if (!online) throw new TypeError('offline');
    if (!(p in network)) return new FakeResponse('not found', false);
    return new FakeResponse(network[p]);
  };
  const cacheFor = (name: string) => {
    const m = stores.get(name) ?? new Map<string, FakeResponse>();
    stores.set(name, m);
    return {
      addAll: async (list: string[]) => {
        for (const f of list) m.set(f, await fetchFake(f));
      },
      match: async (r: string | { url: string }) => m.get(path(r)),
    };
  };
  const self = {
    location: { origin: 'https://calc.test' },
    addEventListener: (type: string, fn: (e: FakeEvent) => void) => (handlers[type] = fn),
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined },
  };
  const caches = {
    open: async (name: string) => cacheFor(name),
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const Response = { error: () => new FakeResponse('error', false) };
  return {
    handlers,
    stores,
    setOnline: (v: boolean) => (online = v),
    load(source: string) {
      new Function('self', 'caches', 'fetch', 'Response', 'URL', source)(self, caches, fetchFake, Response, URL);
    },
    async dispatch(type: string, extra: object = {}) {
      let waited: Promise<unknown> = Promise.resolve();
      let responded: Promise<FakeResponse> | undefined;
      handlers[type]({
        ...extra,
        waitUntil: (p: Promise<unknown>) => (waited = p),
        respondWith: (p: Promise<FakeResponse>) => (responded = p),
      });
      await waited;
      return responded ? await responded : undefined;
    },
  };
}

const request = (p: string, mode = 'no-cors', method = 'GET') => ({ url: `https://calc.test/${p}`, mode, method });

describe('service worker', () => {
  const files = ['index.html', 'assets/app.js'];
  const network = { 'index.html': '<html>v1</html>', 'assets/app.js': 'app v1', 'other.txt': 'from the network' };

  it('is valid JavaScript and names its cache after the build', () => {
    const src = serviceWorkerSource(files, 'abc123');
    expect(() => new Function(src)).not.toThrow();
    expect(src).toContain(JSON.stringify(CACHE_PREFIX + 'abc123'));
  });

  it('install stores every listed file', async () => {
    const h = host(network);
    h.load(serviceWorkerSource(files, 'v1'));
    await h.dispatch('install');
    expect([...h.stores.get(CACHE_PREFIX + 'v1')!.keys()]).toEqual(files);
  });

  it('activate removes caches of older builds and leaves other caches alone', async () => {
    const h = host(network);
    h.stores.set(CACHE_PREFIX + 'old', new Map());
    h.stores.set('someone-else', new Map());
    h.load(serviceWorkerSource(files, 'v2'));
    await h.dispatch('install');
    await h.dispatch('activate');
    expect([...h.stores.keys()].sort()).toEqual(['someone-else', CACHE_PREFIX + 'v2']);
  });

  it('offline, opening the page serves the stored index.html; online, the page comes from the network', async () => {
    const server = { ...network };
    const h = host(server);
    h.load(serviceWorkerSource(files, 'v1'));
    await h.dispatch('install');
    server['index.html'] = '<html>v2</html>'; // a new version is deployed
    const online = await h.dispatch('fetch', { request: request('', 'navigate') });
    expect(online?.body).toBe('<html>v2</html>');
    h.setOnline(false);
    const offline = await h.dispatch('fetch', { request: request('some/deep/link', 'navigate') });
    expect(offline?.body).toBe('<html>v1</html>');
  });

  it('files come from the cache first, and from the network when not stored', async () => {
    const h = host(network);
    h.load(serviceWorkerSource(files, 'v1'));
    await h.dispatch('install');
    h.setOnline(false);
    expect((await h.dispatch('fetch', { request: request('assets/app.js?x=1') }))?.body).toBe('app v1');
    h.setOnline(true);
    expect((await h.dispatch('fetch', { request: request('other.txt') }))?.body).toBe('from the network');
  });

  it('leaves POST requests and other sites alone', async () => {
    const h = host(network);
    h.load(serviceWorkerSource(files, 'v1'));
    expect(await h.dispatch('fetch', { request: request('index.html', 'no-cors', 'POST') })).toBeUndefined();
    expect(await h.dispatch('fetch', { request: { url: 'https://elsewhere.test/x.js', mode: 'no-cors', method: 'GET' } })).toBeUndefined();
  });
});

describe('manifest and page', () => {
  const manifest = JSON.parse(manifestText);

  it('has what browsers need to offer installation', () => {
    expect(manifest.name).toBe('Tefitzco Plot');
    expect(manifest.start_url).toBe('./');
    expect(manifest.display).toBe('standalone');
    const sizes = manifest.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`);
    expect(sizes).toEqual(expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']));
  });

  it('every icon file is in public/', () => {
    const inPublic = Object.keys(import.meta.glob('../public/*.{png,svg}', { query: '?url', eager: true })).map((p) => p.replace('../public/', ''));
    for (const icon of manifest.icons) expect(inPublic).toContain(icon.src);
    expect(inPublic).toContain('apple-touch-icon.png');
  });

  it('the page links the manifest, icons and theme colour, matching the manifest', () => {
    expect(html).toContain('<link rel="manifest" href="./manifest.webmanifest" />');
    expect(html).toContain('<link rel="icon" href="./icon.svg"');
    expect(html).toContain('<link rel="apple-touch-icon" href="./apple-touch-icon.png" />');
    expect(html).toContain(`<meta name="theme-color" content="${manifest.theme_color}" />`);
  });

  it('the server never lets a browser keep an old sw.js', () => {
    expect(headers).toMatch(/\/sw\.js\s+Cache-Control: no-cache/);
  });
});
