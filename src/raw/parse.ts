// Parser for LTspice .raw files (binary and ASCII).
//
// Everything stated here about the format was checked against files written
// by LTspice 26.1.1 for Windows in batch mode (`LTspice.exe -b`, `-b -ascii`,
// `-FastAccess`); they are in samples/ and tests/raw.test.ts reads every one.
// Where a rule was NOT checked on a real file it says so.
//
// Layout of a file:
//   Header: "Key: value" lines (Title, Date, Plotname, Flags, No. Variables,
//   No. Points, Offset, Command), then "Variables:" followed by one line per
//   variable: <tab>index<tab>name<tab>type. Binary files have the header in
//   UTF-16LE; `-ascii` files have it in 8-bit text (seen: plain ASCII).
//   Then "Binary:\n" or "Values:\n" and the data.
//
// Binary data, point after point ("row-major"), unless the flag "fastaccess":
//   - "complex" (.ac): every value is two little-endian float64 (re, im),
//     the frequency included (its imaginary part is 0). 16 bytes/value.
//   - "double": every value is a float64.
//   - otherwise (real): variable 0 is a float64 and the others float32.
//     Checked on .tran (28 bytes/point for 6 variables), .dc (32 for 7) and
//     .op (24 for 5: so even in .op the first variable is a float64).
// "fastaccess" (only for real data: LTspice refuses to convert complex files)
// stores the same values variable after variable ("column-major"): all
// points of variable 0, then all of variable 1, and so on.
//
// ASCII data: for each point, the point index, then one value per variable,
// separated by whitespace; complex values are written "re,im".
//
// .step: flag "stepped"; the runs are simply concatenated and "No. Points"
// is the total. The file does not say where runs start nor the parameter
// values: a run starts where the sweep variable returns to its very first
// value (time 0, the start frequency, the start of the DC sweep). The
// parameter values are only in the .log file (".step r=1000" lines), see
// parseStepLog().
//
// Negative time values: some descriptions of the format say LTspice may
// store the time with its sign bit set. The files in samples/ never do, so
// this is unverified; we take |time| for transient files to be safe and
// tests check that the sample files have no negative time.

export type Analysis = 'tran' | 'ac' | 'dc' | 'op' | 'noise' | 'tf' | 'unknown';

export interface Variable {
  name: string;
  /** As written in the file: time, frequency, voltage, device_current, ... */
  type: string;
  /** SI unit for display: s, Hz, V, A, or '' when unknown. */
  unit: string;
}

export interface Run {
  /** First point index (inclusive). */
  start: number;
  /** Last point index (exclusive). */
  end: number;
  /** Parameter text from the .log (e.g. "r=1000"), when known. */
  label?: string;
}

export interface RawData {
  title: string;
  date: string;
  plotname: string;
  flags: string[];
  analysis: Analysis;
  complex: boolean;
  /** 'binary' or 'ascii'. */
  encoding: 'binary' | 'ascii';
  variables: Variable[];
  numPoints: number;
  /** Real parts, one array per variable (index 0 is the sweep axis). */
  re: (Float64Array | Float32Array)[];
  /** Imaginary parts, only for complex data. */
  im?: Float64Array[];
  /** One entry per run; a single run when the file is not stepped. */
  runs: Run[];
  /** Non-fatal problems, as message keys with details. */
  warnings: RawIssue[];
}

export type RawIssueCode =
  | 'empty'
  | 'notRaw'
  | 'badHeader'
  | 'noVariables'
  | 'noData'
  | 'truncated'
  | 'fastaccessTruncated'
  | 'tooLong'
  | 'badValue';

export interface RawIssue {
  code: RawIssueCode;
  detail?: string;
}

/** A file we cannot read. `code` selects a friendly, translated message. */
export class RawParseError extends Error {
  constructor(
    public code: RawIssueCode,
    public detail = '',
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'RawParseError';
  }
}

const UNITS: Record<string, string> = {
  time: 's',
  frequency: 'Hz',
  voltage: 'V',
  device_current: 'A',
  current: 'A',
  subckt_current: 'A',
};

/** SI unit of a variable type; '' for types we have not seen documented. */
export function unitOf(type: string): string {
  return UNITS[type.toLowerCase()] ?? '';
}

function analysisOf(plotname: string, flags: string[]): Analysis {
  const p = plotname.toLowerCase();
  if (p.includes('transient')) return 'tran';
  if (p.includes('ac analysis')) return 'ac';
  if (p.includes('dc transfer')) return 'dc';
  if (p.includes('operating point')) return 'op';
  if (p.includes('noise')) return 'noise';
  if (p.includes('transfer function')) return 'tf';
  return flags.includes('complex') ? 'ac' : 'unknown';
}

/** Is the text in `bytes` UTF-16LE? LTspice writes "T\0i\0t\0..." (no BOM seen); a BOM is accepted too. */
export function isUtf16le(bytes: Uint8Array): boolean {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return true;
  return bytes.length >= 4 && bytes[0] !== 0 && bytes[1] === 0 && bytes[2] !== 0 && bytes[3] === 0;
}

/** Decode a text file that may be UTF-16LE (LTspice .log files can be) or 8-bit. */
export function decodeText(bytes: Uint8Array): string {
  if (isUtf16le(bytes)) return new TextDecoder('utf-16le').decode(bytes).replace(/^﻿/, '');
  return new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '');
}

/**
 * Find the end of the header: the byte just after the newline that follows
 * "Binary:" or "Values:". Returns the header text and where the data starts.
 */
function splitHeader(bytes: Uint8Array): { header: string; dataStart: number; kind: 'binary' | 'ascii' } {
  const utf16 = isUtf16le(bytes);
  const step = utf16 ? 2 : 1;
  const bom = utf16 && bytes[0] === 0xff ? 2 : 0;
  const charAt = (i: number) => (utf16 ? bytes[i] | (bytes[i + 1] << 8) : bytes[i]);
  // Read line by line; the header is at most a few thousand lines.
  let lineStart = bom;
  let text = '';
  for (let i = bom; i + step - 1 < bytes.length; i += step) {
    if (charAt(i) !== 0x0a) continue;
    const line = decodeRange(bytes, lineStart, i, utf16).replace(/\r$/, '');
    text += line + '\n';
    lineStart = i + step;
    const t = line.trim().toLowerCase();
    if (t === 'binary:') return { header: text, dataStart: lineStart, kind: 'binary' };
    if (t === 'values:') return { header: text, dataStart: lineStart, kind: 'ascii' };
    if (lineStart > 4_000_000) break; // no sensible header is this long
  }
  throw new RawParseError('notRaw', 'no "Binary:" or "Values:" line');
}

function decodeRange(bytes: Uint8Array, a: number, b: number, utf16: boolean): string {
  return new TextDecoder(utf16 ? 'utf-16le' : 'latin1').decode(bytes.subarray(a, b));
}

interface Header {
  fields: Record<string, string>;
  variables: Variable[];
}

function parseHeader(text: string): Header {
  const lines = text.split('\n');
  const fields: Record<string, string> = {};
  const variables: Variable[] = [];
  let i = 0;
  for (; i < lines.length; i++) {
    const line = lines[i];
    const m = /^([A-Za-z][A-Za-z. ]*?):\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].trim().toLowerCase();
    if (key === 'variables') {
      i++;
      break;
    }
    fields[key] = m[2].trim();
  }
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (!/^\s/.test(line)) break; // "Binary:" / "Values:"
    const parts = line.trim().split(/\s+/);
    if (parts.length < 3 || !/^\d+$/.test(parts[0])) {
      throw new RawParseError('badHeader', `variable line: ${line.trim()}`);
    }
    // Names never contain whitespace in LTspice output; the type is the last word.
    const type = parts[parts.length - 1];
    const name = parts.slice(1, -1).join(' ');
    variables.push({ name, type, unit: unitOf(type) });
  }
  return { fields, variables };
}

function intField(fields: Record<string, string>, key: string): number {
  const v = fields[key];
  if (v === undefined || !/^\s*\d+\s*$/.test(v)) throw new RawParseError('badHeader', `"${key}"`);
  return Number(v);
}

/** Parse a whole .raw file. Throws RawParseError for files we cannot read. */
export function parseRaw(input: ArrayBuffer | Uint8Array): RawData {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length === 0) throw new RawParseError('empty');
  const { header, dataStart, kind } = splitHeader(bytes);
  const { fields, variables } = parseHeader(header);
  if (!('title' in fields) && !('plotname' in fields)) throw new RawParseError('notRaw', 'no Title or Plotname');
  const nVars = intField(fields, 'no. variables');
  const nPoints = intField(fields, 'no. points');
  if (nVars < 1 || variables.length === 0) throw new RawParseError('noVariables');
  if (variables.length !== nVars) {
    throw new RawParseError('badHeader', `${variables.length} variables listed, header says ${nVars}`);
  }
  const flags = (fields['flags'] ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const complex = flags.includes('complex');
  const plotname = fields['plotname'] ?? '';
  const analysis = analysisOf(plotname, flags);
  const warnings: RawIssue[] = [];

  const data =
    kind === 'binary'
      ? readBinary(bytes.subarray(dataStart), nVars, nPoints, flags, warnings)
      : readAscii(decodeRange(bytes, dataStart, bytes.length, false), nVars, nPoints, complex, warnings);

  if (analysis === 'tran') {
    const t = data.re[0];
    for (let i = 0; i < t.length; i++) if (t[i] < 0) t[i] = -t[i];
  }
  const n = data.re[0].length;
  const runs = flags.includes('stepped') ? splitRuns(data.re[0]) : [{ start: 0, end: n }];

  return {
    title: fields['title'] ?? '',
    date: fields['date'] ?? '',
    plotname,
    flags,
    analysis,
    complex,
    encoding: kind,
    variables,
    numPoints: n,
    re: data.re,
    im: data.im,
    runs,
    warnings,
  };
}

interface Columns {
  re: (Float64Array | Float32Array)[];
  im?: Float64Array[];
}

function readBinary(
  data: Uint8Array,
  nVars: number,
  nPoints: number,
  flags: string[],
  warnings: RawIssue[],
): Columns {
  const complex = flags.includes('complex');
  const double = flags.includes('double');
  const fast = flags.includes('fastaccess');
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  // Bytes of each variable's value.
  const size = (v: number) => (complex ? 16 : double || v === 0 ? 8 : 4);
  let pointBytes = 0;
  for (let v = 0; v < nVars; v++) pointBytes += size(v);

  if (nPoints === 0) throw new RawParseError('noData');
  let n = nPoints;
  const expected = pointBytes * nPoints;
  if (data.length < expected) {
    // A simulation still running, or an interrupted copy.
    if (fast) throw new RawParseError('fastaccessTruncated', `${data.length} of ${expected} bytes`);
    n = Math.floor(data.length / pointBytes);
    if (n === 0) throw new RawParseError('noData');
    warnings.push({ code: 'truncated', detail: `${n}/${nPoints}` });
  } else if (data.length > expected) {
    warnings.push({ code: 'tooLong', detail: `${data.length - expected} extra bytes` });
  }

  const re: (Float64Array | Float32Array)[] = [];
  const im: Float64Array[] | undefined = complex ? [] : undefined;
  for (let v = 0; v < nVars; v++) {
    re.push(size(v) === 4 ? new Float32Array(n) : new Float64Array(n));
    if (im) im.push(new Float64Array(n));
  }

  if (fast) {
    // Column-major: whole columns one after another.
    let off = 0;
    for (let v = 0; v < nVars; v++) {
      const s = size(v);
      const col = re[v];
      for (let p = 0; p < n; p++, off += s) {
        col[p] = s === 4 ? view.getFloat32(off, true) : view.getFloat64(off, true);
      }
    }
    return { re, im };
  }

  let off = 0;
  for (let p = 0; p < n; p++) {
    for (let v = 0; v < nVars; v++) {
      if (complex) {
        re[v][p] = view.getFloat64(off, true);
        im![v][p] = view.getFloat64(off + 8, true);
        off += 16;
      } else if (double || v === 0) {
        re[v][p] = view.getFloat64(off, true);
        off += 8;
      } else {
        re[v][p] = view.getFloat32(off, true);
        off += 4;
      }
    }
  }
  return { re, im };
}

function readAscii(text: string, nVars: number, nPoints: number, complex: boolean, warnings: RawIssue[]): Columns {
  if (nPoints === 0) throw new RawParseError('noData');
  const re: Float64Array[] = [];
  const im: Float64Array[] | undefined = complex ? [] : undefined;
  for (let v = 0; v < nVars; v++) {
    re.push(new Float64Array(nPoints));
    if (im) im.push(new Float64Array(nPoints));
  }
  const tokens = text.split(/\s+/).filter(Boolean);
  const perPoint = nVars + 1; // the index, then the values
  const n = Math.min(nPoints, Math.floor(tokens.length / perPoint));
  let k = 0;
  for (let p = 0; p < n; p++) {
    const index = tokens[k++];
    if (Number(index) !== p) throw new RawParseError('badValue', `point ${p}: index "${index}"`);
    for (let v = 0; v < nVars; v++) {
      const tok = tokens[k++];
      if (complex) {
        const c = tok.indexOf(',');
        const a = Number(c < 0 ? tok : tok.slice(0, c));
        const b = c < 0 ? 0 : Number(tok.slice(c + 1));
        if (!Number.isFinite(a) || !Number.isFinite(b)) throw new RawParseError('badValue', `point ${p}: "${tok}"`);
        re[v][p] = a;
        im![v][p] = b;
      } else {
        const a = Number(tok);
        if (!Number.isFinite(a)) throw new RawParseError('badValue', `point ${p}: "${tok}"`);
        re[v][p] = a;
      }
    }
  }
  if (n === 0) throw new RawParseError('noData');
  if (n < nPoints) {
    warnings.push({ code: 'truncated', detail: `${n}/${nPoints}` });
    for (let v = 0; v < nVars; v++) {
      re[v] = re[v].slice(0, n);
      if (im) im[v] = im[v].slice(0, n);
    }
  }
  return { re, im };
}

/** Runs of a stepped file: a new run starts where the axis returns to its first value. */
export function splitRuns(axis: ArrayLike<number>): Run[] {
  const n = axis.length;
  if (n === 0) return [];
  const first = axis[0];
  const runs: Run[] = [];
  let start = 0;
  for (let i = 1; i < n; i++) {
    if (axis[i] === first) {
      runs.push({ start, end: i });
      start = i;
    }
  }
  runs.push({ start, end: n });
  return runs;
}

/**
 * Parameter values of a .step simulation, from its LTspice .log file: one
 * entry per ".step a=1 b=2" line, e.g. "r=1000". The .raw file itself does
 * not contain them.
 */
export function parseStepLog(log: string): string[] {
  const out: string[] = [];
  for (const line of log.split(/\r?\n/)) {
    const m = /^\s*\.step\s+(.+?)\s*$/i.exec(line);
    if (m) out.push(m[1].replace(/\s+/g, ' '));
  }
  return out;
}

/** Attach .step labels to runs when the counts match; returns false otherwise. */
export function labelRuns(data: RawData, labels: string[]): boolean {
  if (labels.length !== data.runs.length) return false;
  data.runs.forEach((r, i) => (r.label = labels[i]));
  return true;
}

/** Magnitude in dB: 20·log10(|re + j·im|). */
export function magDb(re: number, im: number): number {
  return 20 * Math.log10(Math.hypot(re, im));
}

/** Phase in degrees, in (-180, 180]. */
export function phaseDeg(re: number, im: number): number {
  return (Math.atan2(im, re) * 180) / Math.PI;
}

/**
 * Continuous phase in degrees: removes the 360° jumps of atan2 between
 * neighbouring points of [start, end). The first point stays in (−180, 180].
 */
export function unwrapPhaseDeg(re: ArrayLike<number>, im: ArrayLike<number>, start: number, end: number, out: Float64Array): void {
  let offset = 0;
  let prev = Number.NaN;
  for (let i = start; i < end; i++) {
    const p = phaseDeg(re[i], im[i]);
    if (Number.isFinite(prev)) {
      const d = p + offset - prev;
      if (d > 180) offset -= 360 * Math.round(d / 360);
      else if (d < -180) offset += 360 * Math.round(-d / 360);
    }
    out[i] = p + offset;
    prev = out[i];
  }
}
