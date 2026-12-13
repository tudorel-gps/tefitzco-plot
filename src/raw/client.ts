// Runs loadFiles in a Web Worker; falls back to the main thread if the
// browser cannot start one.
import { loadFiles, type LoadRequest, type LoadResponse } from './protocol';

type Pending = (r: LoadResponse) => void;

let worker: Worker | undefined;
let failed = false;
let nextId = 1;
const pending = new Map<number, Pending>();

function getWorker(): Worker | undefined {
  if (worker || failed) return worker;
  try {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.addEventListener('message', (e: MessageEvent<{ id: number; res: LoadResponse }>) => {
      pending.get(e.data.id)?.(e.data.res);
      pending.delete(e.data.id);
    });
    w.addEventListener('error', (e) => {
      // The worker cannot run (e.g. blocked by policy). Its files were moved
      // to it, so they are gone: report an error; the next file is parsed on
      // the main thread.
      e.preventDefault();
      w.terminate();
      worker = undefined;
      failed = true;
      for (const resolve of pending.values()) resolve({ ok: false, code: 'internal', detail: 'worker failed' });
      pending.clear();
    });
    worker = w;
  } catch {
    failed = true;
  }
  return worker;
}

export function parseInWorker(req: LoadRequest): Promise<LoadResponse> {
  const w = getWorker();
  if (!w) return Promise.resolve(loadFiles(req));
  return new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    // Move (not copy) the file buffers: large files would otherwise exist twice.
    w.postMessage({ id, req }, [req.raw, ...(req.log ? [req.log] : [])]);
  });
}
