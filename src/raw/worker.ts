// Parses .raw files off the main thread, so large files do not freeze the page.
import { loadFiles, transferables, type LoadRequest } from './protocol';

self.addEventListener('message', (e: MessageEvent<{ id: number; req: LoadRequest }>) => {
  const res = loadFiles(e.data.req);
  (self as unknown as Worker).postMessage({ id: e.data.id, res }, transferables(res));
});
