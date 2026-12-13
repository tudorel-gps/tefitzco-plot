// Messages between the page and the parsing worker. The work itself is a
// plain function (loadFiles) so tests can call it without a Worker.

import { RawParseError, labelRuns, parseRaw, parseStepLog, decodeText, type RawData, type RawIssueCode } from './parse';

export interface LoadRequest {
  raw: ArrayBuffer;
  /** The LTspice .log of the same simulation, for .step values. Optional. */
  log?: ArrayBuffer;
}

export type LoadErrorCode = RawIssueCode | 'internal';

export type LoadResponse =
  | { ok: true; data: RawData; stepLabelsMatched: boolean }
  | { ok: false; code: LoadErrorCode; detail: string };

export function loadFiles(req: LoadRequest): LoadResponse {
  try {
    const data = parseRaw(new Uint8Array(req.raw));
    let stepLabelsMatched = false;
    if (req.log && data.runs.length > 1) {
      stepLabelsMatched = labelRuns(data, parseStepLog(decodeText(new Uint8Array(req.log))));
    }
    return { ok: true, data, stepLabelsMatched };
  } catch (e) {
    if (e instanceof RawParseError) return { ok: false, code: e.code, detail: e.detail };
    return { ok: false, code: 'internal', detail: e instanceof Error ? e.message : String(e) };
  }
}

/** The buffers of the result, moved (not copied) to the page. */
export function transferables(res: LoadResponse): ArrayBuffer[] {
  if (!res.ok) return [];
  const set = new Set<ArrayBuffer>();
  for (const a of res.data.re) set.add(a.buffer as ArrayBuffer);
  for (const a of res.data.im ?? []) set.add(a.buffer as ArrayBuffer);
  return [...set];
}
