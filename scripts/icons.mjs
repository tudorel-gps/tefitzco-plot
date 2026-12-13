// Draws the app icons (PNG and SVG) into public/: a dark rounded square with
// a pair of axes and a sine wave, a simulation result. Adapted from Tefitzco
// Calc's scripts/icons.mjs. Run it after changing the design:
// node scripts/icons.mjs. The files are committed, so the build does not need
// this script.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const BG = [0x22, 0x33, 0x44];
const FG = [0xff, 0xff, 0xff];
const ACCENT = [0x7f, 0xc4, 0xff];

/** The drawing in a unit square (y down). `scale` shrinks it about the centre (maskable icons need a safe zone). */
function shapes(scale) {
  const s = (x, y) => [0.5 + (x - 0.5) * scale, 0.5 + (y - 0.5) * scale];
  const axes = [s(0.2, 0.2), s(0.2, 0.8), s(0.84, 0.8)];
  const curve = [];
  for (let i = 0; i <= 80; i++) {
    const t = i / 80;
    curve.push(s(0.2 + 0.6 * t, 0.5 - 0.22 * Math.sin(3 * Math.PI * t)));
  }
  const level = [s(0.2, 0.5), s(0.84, 0.5)];
  return { axes, curve, level, dots: [], width: 0.05 * scale, thin: 0.022 * scale, dot: 0 };
}

function distToSegment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function nearPolyline(px, py, pts, half) {
  for (let i = 1; i < pts.length; i++) if (distToSegment(px, py, pts[i - 1], pts[i]) <= half) return true;
  return false;
}

function insideRoundedSquare(x, y, r) {
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  return Math.hypot(x - cx, y - cy) <= r;
}

/** RGBA pixels, 4×4 supersampled. */
function render(size, { maskable }) {
  const g = shapes(maskable ? 0.72 : 1);
  const radius = maskable ? 0 : 0.18;
  const px = new Uint8Array(size * size * 4);
  const N = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, gg = 0, b = 0, a = 0;
      for (let sy = 0; sy < N; sy++) {
        for (let sx = 0; sx < N; sx++) {
          const u = (x + (sx + 0.5) / N) / size;
          const v = (y + (sy + 0.5) / N) / size;
          if (!insideRoundedSquare(u, v, radius)) continue;
          let c = BG;
          // Dashed final level, then the axes, then the curve on top.
          if (g.level && Math.abs(v - g.level[0][1]) <= g.thin / 2 && u >= g.level[0][0] && u <= g.level[1][0] && Math.floor((u - g.level[0][0]) / 0.05) % 2 === 0) c = ACCENT;
          if (nearPolyline(u, v, g.axes, g.thin)) c = FG;
          if (nearPolyline(u, v, g.curve, g.width / 2)) c = FG;
          if (g.dots.some(([dx, dy]) => Math.hypot(u - dx, v - dy) <= g.dot)) c = ACCENT;
          r += c[0]; gg += c[1]; b += c[2]; a += 255;
        }
      }
      const n = N * N;
      const covered = a / 255;
      const i = (y * size + x) * 4;
      px[i] = covered ? Math.round(r / covered) : 0;
      px[i + 1] = covered ? Math.round(gg / covered) : 0;
      px[i + 2] = covered ? Math.round(b / covered) : 0;
      px[i + 3] = Math.round(a / n);
    }
  }
  return px;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // no filter
    Buffer.from(pixels.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

for (const [file, size, maskable] of [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-maskable-512.png', 512, true],
  ['apple-touch-icon.png', 180, true],
]) {
  writeFileSync(`public/${file}`, png(size, render(size, { maskable })));
  console.log(`public/${file}`);
}

// The same drawing as SVG, for the favicon.
const g = shapes(1);
const pts = (list) => list.map(([x, y]) => `${(x * 100).toFixed(1)},${(y * 100).toFixed(1)}`).join(' ');
const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
writeFileSync(
  'public/icon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<rect width="100" height="100" rx="18" fill="${hex(BG)}"/>
${g.level ? `<line x1="${(g.level[0][0] * 100).toFixed(1)}" y1="${(g.level[0][1] * 100).toFixed(1)}" x2="${(g.level[1][0] * 100).toFixed(1)}" y2="${(g.level[1][1] * 100).toFixed(1)}" stroke="${hex(ACCENT)}" stroke-width="${(g.thin * 100).toFixed(1)}" stroke-dasharray="5 5"/>\n` : ''}<polyline points="${pts(g.axes)}" fill="none" stroke="${hex(FG)}" stroke-width="${(g.thin * 200).toFixed(1)}" stroke-linejoin="round"/>
<polyline points="${pts(g.curve)}" fill="none" stroke="${hex(FG)}" stroke-width="${(g.width * 100).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>
${g.dots.map(([x, y]) => `<circle cx="${(x * 100).toFixed(1)}" cy="${(y * 100).toFixed(1)}" r="${(g.dot * 100).toFixed(1)}" fill="${hex(ACCENT)}"/>\n`).join('')}</svg>
`,
);
console.log('public/icon.svg');
