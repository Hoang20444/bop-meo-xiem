// Generates valid hand-drawn-style Siamese Cat PNG icons for PWA & iOS Home Screen.
// Pure Node.js (zero native dependencies): rasterizes anti-aliased shapes + zlib/CRC32 PNG encoding.

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const OUT_DIR = path.resolve(process.cwd(), "public", "icons");
fs.mkdirSync(OUT_DIR, { recursive: true });

// Palette (matches src/app/globals.css)
const PAPER = [0xfb, 0xf6, 0xec, 255];
const INK = [0x26, 0x1f, 0x1b, 255];
const CREAM = [0xf3, 0xe5, 0xcf, 255];
const SHADE = [0xe3, 0xce, 0xae, 255];
const COCOA = [0x4a, 0x34, 0x2a, 255];
const EYE = [0x3b, 0x76, 0xc8, 255];
const BLUSH = [0xe9, 0x96, 0x8a, 255];
const TANGERINE = [0xf2, 0x7d, 0x42, 255];
const WHITE = [0xff, 0xfc, 0xf5, 255];

// CRC32 table for PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// Simple seeded hash for organic paper grain & subtle hand-drawn wobble
function hash2(x, y) {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy || 1e-6;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function pointInTri(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

function sdEllipse(px, py, cx, cy, rx, ry) {
  const nx = (px - cx) / rx;
  const ny = (py - cy) / ry;
  return (Math.hypot(nx, ny) - 1) * Math.min(rx, ry);
}

function renderCatIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const ss = 2; // 2x supersampling for crisp smooth felt-tip edges
  const scale = maskable ? 0.8 : 0.9;

  function sample(ux, uy) {
    // ux, uy in [-1, 1] centered
    const x = ux / scale;
    const y = (uy - 0.03) / scale;

    // Tiny subtle organic wobble for human feel
    const wobble =
      Math.sin(x * 7.2 + y * 5.1) * 0.008 +
      Math.cos(x * 11.3 - y * 6.4) * 0.005;

    // Base warm paper background
    let r = PAPER[0];
    let g = PAPER[1];
    let b = PAPER[2];

    const blend = (col, a = 1) => {
      r = r * (1 - a) + col[0] * a;
      g = g * (1 - a) + col[1] * a;
      b = b * (1 - a) + col[2] * a;
    };

    // Slight cotton paper grain
    const grain = (hash2(Math.floor(ux * size * 0.5), Math.floor(uy * size * 0.5)) - 0.5) * 6;
    r = Math.max(0, Math.min(255, r + grain));
    g = Math.max(0, Math.min(255, g + grain));
    b = Math.max(0, Math.min(255, b + grain));

    // Off-register tangerine circle behind head (signature Indie Zine look)
    const bgCirc = Math.hypot(x - 0.07, y - 0.05) - 0.62 + wobble;
    if (bgCirc < 0) blend(TANGERINE, 0.22);

    // Coordinates for slightly lopsided Siamese ears
    const lEarIn = pointInTri(x, y, -0.58, -0.1, -0.54, -0.82, -0.1, -0.34);
    const rEarIn = pointInTri(x, y, 0.57, -0.14, 0.5, -0.78, 0.08, -0.36);

    // Ear ink borders
    const lEarEdge = Math.min(
      distToSegment(x, y, -0.58, -0.1, -0.54, -0.82),
      distToSegment(x, y, -0.54, -0.82, -0.1, -0.34),
    );
    const rEarEdge = Math.min(
      distToSegment(x, y, 0.57, -0.14, 0.5, -0.78),
      distToSegment(x, y, 0.5, -0.78, 0.08, -0.36),
    );

    // Draw ears (cocoa points)
    if (lEarIn || rEarIn) blend(COCOA, 1);

    // Inner ear blush chalk
    if (pointInTri(x, y, -0.49, -0.22, -0.47, -0.64, -0.2, -0.34)) blend(BLUSH, 0.55);
    if (pointInTri(x, y, 0.48, -0.24, 0.44, -0.62, 0.18, -0.35)) blend(BLUSH, 0.55);

    if (lEarEdge < 0.038 || rEarEdge < 0.038) blend(INK, 1);

    // Head off-register cream shade
    if (sdEllipse(x - 0.04, y - 0.06, 0, 0.14, 0.64, 0.52) < wobble) {
      blend(SHADE, 0.9);
    }
    // Head main cream fill
    const headD = sdEllipse(x, y, 0, 0.12, 0.64, 0.51) + wobble;
    if (headD < 0) blend(CREAM, 1);

    // Siamese face mask (cocoa oval center)
    const maskD = sdEllipse(x, y, 0.01, 0.19, 0.38, 0.28) + wobble * 1.4;
    if (maskD < 0 && headD < 0) blend(COCOA, 0.96);

    // Cheek blush chalk (softly tucked below eyes on the outer mask cheeks)
    if (sdEllipse(x, y, -0.35, 0.28, 0.105, 0.06) < 0 && headD < 0) blend(BLUSH, 0.62);
    if (sdEllipse(x, y, 0.36, 0.28, 0.105, 0.06) < 0 && headD < 0) blend(BLUSH, 0.62);

    // Head ink outline (slightly softer hand-inked felt-tip weight)
    if (Math.abs(headD) < 0.036) blend(INK, 1);

    // Bright sapphire-blue Siamese eyes
    const lEyeD = sdEllipse(x, y, -0.19, 0.13, 0.115, 0.12);
    const rEyeD = sdEllipse(x, y, 0.2, 0.12, 0.112, 0.118);
    if (lEyeD < 0) blend(EYE, 1);
    if (rEyeD < 0) blend(EYE, 1);

    // Eye pupils (slightly playful)
    if (sdEllipse(x, y, -0.18, 0.13, 0.056, 0.068) < 0) blend(INK, 1);
    if (sdEllipse(x, y, 0.19, 0.12, 0.055, 0.068) < 0) blend(INK, 1);

    // Eye catchlights (chalk dot)
    if (sdEllipse(x, y, -0.22, 0.085, 0.034, 0.034) < 0) blend(WHITE, 1);
    if (sdEllipse(x, y, 0.155, 0.075, 0.034, 0.034) < 0) blend(WHITE, 1);

    // Tiny nose (blush chalk triangle-ish oval)
    if (sdEllipse(x, y, 0.005, 0.245, 0.055, 0.038) < 0) blend(BLUSH, 1);

    // Cute tiny 'w' mouth (light cream line on cocoa mask)
    const m1 = distToSegment(x, y, -0.075, 0.305, -0.02, 0.34);
    const m2 = distToSegment(x, y, -0.02, 0.34, 0.005, 0.295);
    const m3 = distToSegment(x, y, 0.005, 0.295, 0.03, 0.34);
    const m4 = distToSegment(x, y, 0.03, 0.34, 0.085, 0.3);
    if (Math.min(m1, m2, m3, m4) < 0.022) blend(CREAM, 0.95);

    // Whiskers (asymmetric felt-tip marks)
    const wl1 = distToSegment(x, y, -0.46, 0.18, -0.78, 0.11);
    const wl2 = distToSegment(x, y, -0.47, 0.26, -0.8, 0.29);
    const wr1 = distToSegment(x, y, 0.46, 0.17, 0.79, 0.09);
    const wr2 = distToSegment(x, y, 0.46, 0.26, 0.78, 0.31);
    if (Math.min(wl1, wl2, wr1, wr2) < 0.021) blend(INK, 0.95);

    return [r, g, b, 255];
  }

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const ux = ((px + (sx + 0.5) / ss) / size) * 2 - 1;
          const uy = ((py + (sy + 0.5) / ss) / size) * 2 - 1;
          const [r, g, b] = sample(ux, uy);
          sr += r;
          sg += g;
          sb += b;
        }
      }
      const idx = (py * size + px) * 4;
      const denom = ss * ss;
      buf[idx] = Math.round(sr / denom);
      buf[idx + 1] = Math.round(sg / denom);
      buf[idx + 2] = Math.round(sb / denom);
      buf[idx + 3] = 255;
    }
  }

  return encodePNG(size, size, buf);
}

const specs = [
  { name: "icon-192.png", size: 192, maskable: false },
  { name: "icon-512.png", size: 512, maskable: false },
  { name: "apple-touch-icon.png", size: 180, maskable: true },
];

for (const spec of specs) {
  const png = renderCatIcon(spec.size, spec.maskable);
  const outPath = path.join(OUT_DIR, spec.name);
  fs.writeFileSync(outPath, png);
  console.log(`Generated ${outPath} (${spec.size}x${spec.size}, ${png.length} bytes)`);
}
