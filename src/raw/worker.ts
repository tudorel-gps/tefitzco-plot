// Parses .raw files off the main thread, so large files do not freeze the page.
import { loadFiles, transferables, type LoadRequest } from './protocol';

self.onmessage = (e: MessageEvent<LoadRequest>) => {
  const res = loadFiles(e.data);
  (self as unknown as Worker).postMessage(res, transferables(res));
};
