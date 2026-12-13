// Runs loadFiles in a Web Worker; falls back to the main thread if the
// browser cannot start one.
import { loadFiles, type LoadRequest, type LoadResponse } from './protocol';

let worker: Worker | undefined;
let failed = false;

function getWorker(): Worker | undefined {
  if (worker || failed) return worker;
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  } catch {
    failed = true;
  }
  return worker;
}

export function parseInWorker(req: LoadRequest): Promise<LoadResponse> {
  const w = getWorker();
  if (!w) return Promise.resolve(loadFiles(req));
  return new Promise((resolve) => {
    w.onmessage = (e: MessageEvent<LoadResponse>) => resolve(e.data);
    w.onerror = (e) => {
      e.preventDefault();
      // A worker that cannot load (e.g. blocked by policy): parse here instead.
      worker?.terminate();
      worker = undefined;
      failed = true;
      resolve(loadFiles(req));
    };
    const transfer = [req.raw, ...(req.log ? [req.log] : [])];
    w.postMessage(req, transfer);
  });
}
