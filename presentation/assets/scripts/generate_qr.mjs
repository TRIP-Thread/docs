// ISO/IEC 18004 QR Code Generator (Version 2, ECC Level Q) + Independent PNG Decoder Verifier
// Target URL: http://43.201.17.144
// Outputs:
//   docs/presentation/assets/qr_trip_thread_live.svg
//   docs/presentation/assets/qr_trip_thread_live.png (1320x1320 px, exact 40px/module, 4-module quiet zone)

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.resolve(__dirname, '..');

const TARGET_URL = 'http://43.201.17.144';
const DARK_HEX = '#192B2C';
const LIGHT_HEX = '#FFFFFF';

// --- GF(256) arithmetic (primitive polynomial 0x11D) ---
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Array(ecCount).fill(0);
  for (const byte of data) {
    const factor = byte ^ res[0];
    res.shift();
    res.push(0);
    if (factor !== 0) {
      for (let i = 0; i < ecCount; i++) {
        res[i] ^= gfMul(gen[i + 1], factor);
      }
    }
  }
  return res;
}

function formatInfoBits(eccIndicator2Bit, mask3Bit) {
  const data5 = (eccIndicator2Bit << 3) | mask3Bit;
  let rem = data5 << 10;
  const gen = 0x537;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= gen << (i - 10);
  }
  return ((data5 << 10) | rem) ^ 0x5412;
}

const MASK_FNS = [
  (r, c) => (r + c) % 2 === 0,
  (r, c) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function evaluatePenalty(mat) {
  const n = mat.length;
  let penalty = 0;

  // Rule 1: adjacent modules in row/col in same color
  for (let r = 0; r < n; r++) {
    let run = 1;
    for (let c = 1; c < n; c++) {
      if (mat[r][c] === mat[r][c - 1]) {
        run++;
      } else {
        if (run >= 5) penalty += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }
  for (let c = 0; c < n; c++) {
    let run = 1;
    for (let r = 1; r < n; r++) {
      if (mat[r][c] === mat[r - 1][c]) {
        run++;
      } else {
        if (run >= 5) penalty += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }

  // Rule 2: 2x2 blocks of same color
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = mat[r][c];
      if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }

  // Rule 3: finder-like patterns
  const p1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const p2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c <= n - 11; c++) {
      let m1 = true, m2 = true;
      for (let k = 0; k < 11; k++) {
        if (mat[r][c + k] !== p1[k]) m1 = false;
        if (mat[r][c + k] !== p2[k]) m2 = false;
      }
      if (m1 || m2) penalty += 40;
    }
  }
  for (let c = 0; c < n; c++) {
    for (let r = 0; r <= n - 11; r++) {
      let m1 = true, m2 = true;
      for (let k = 0; k < 11; k++) {
        if (mat[r + k][c] !== p1[k]) m1 = false;
        if (mat[r + k][c] !== p2[k]) m2 = false;
      }
      if (m1 || m2) penalty += 40;
    }
  }

  // Rule 4: dark ratio balance
  let dark = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (mat[r][c]) dark++;
  const pct = (dark * 100) / (n * n);
  const prev5 = Math.floor(pct / 5) * 5;
  const next5 = prev5 + 5;
  const diff = Math.min(Math.abs(prev5 - 50), Math.abs(next5 - 50)) / 5;
  penalty += diff * 10;

  return penalty;
}

function buildVersion2QR(text, eccLevel = 'Q') {
  // Version 2: 25x25, total 44 codewords + 7 remainder bits
  const VERSION = 2;
  const SIZE = 25;
  const ECC_SPEC = {
    L: { indicator: 0b01, dataCW: 34, ecCW: 10 },
    M: { indicator: 0b00, dataCW: 28, ecCW: 16 },
    Q: { indicator: 0b11, dataCW: 22, ecCW: 22 },
  };
  const spec = ECC_SPEC[eccLevel];
  const bytes = Buffer.from(text, 'utf8');

  // Build bitstream: Mode(0100) + Length(8 bits) + Bytes + Terminator + Pad
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxDataBits = spec.dataCW * 8;
  if (bits.length > maxDataBits) {
    throw new Error(`Payload too long for V2-${eccLevel}: ${bits.length} > ${maxDataBits}`);
  }
  const termLen = Math.min(4, maxDataBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCodewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    dataCodewords.push(val);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataCodewords.length < spec.dataCW) {
    dataCodewords.push(padBytes[padIdx % 2]);
    padIdx++;
  }

  const ecCodewords = rsEncode(dataCodewords, spec.ecCW);
  const allCodewords = [...dataCodewords, ...ecCodewords];
  const allBits = [];
  for (const cw of allCodewords) {
    for (let i = 7; i >= 0; i--) allBits.push((cw >> i) & 1);
  }
  // Version 2 has 7 remainder bits
  for (let i = 0; i < 7; i++) allBits.push(0);

  // Build function pattern layout
  const isFunc = Array.from({ length: SIZE }, () => new Array(SIZE).fill(false));
  const baseMat = Array.from({ length: SIZE }, () => new Array(SIZE).fill(0));

  const setFunc = (r, c, val) => {
    if (r >= 0 && r < SIZE && c >= 0 && c < SIZE) {
      isFunc[r][c] = true;
      baseMat[r][c] = val ? 1 : 0;
    }
  };

  // Finder patterns + separators
  const placeFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onOuterBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(r, c, inOuter && (onOuterBorder || inInner));
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, SIZE - 7);
  placeFinder(SIZE - 7, 0);

  // Alignment pattern for V2 at (18, 18)
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
      setFunc(18 + dr, 18 + dc, dark);
    }
  }

  // Timing patterns
  for (let i = 8; i < SIZE - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Dark module at (4*version + 9, 8) = (17, 8)
  setFunc(4 * VERSION + 9, 8, 1);

  // Reserve format info cells
  const formatCoords1 = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  const formatCoords2 = [
    [24, 8], [23, 8], [22, 8], [21, 8], [20, 8], [19, 8], [18, 8],
    [8, 17], [8, 18], [8, 19], [8, 20], [8, 21], [8, 22], [8, 23], [8, 24],
  ];
  for (const [r, c] of [...formatCoords1, ...formatCoords2]) {
    setFunc(r, c, 0);
  }

  // Place data bits in zig-zag order
  let bitIdx = 0;
  let upward = true;
  for (let col = SIZE - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < SIZE; step++) {
      const row = upward ? SIZE - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (!isFunc[row][c]) {
          baseMat[row][c] = allBits[bitIdx++];
        }
      }
    }
    upward = !upward;
  }
  if (bitIdx !== allBits.length) {
    throw new Error(`Bit placement mismatch: placed ${bitIdx}, expected ${allBits.length}`);
  }

  // Evaluate all 8 masks and pick minimum penalty
  let bestMask = 0;
  let bestPenalty = Infinity;
  let bestMat = null;

  for (let mask = 0; mask < 8; mask++) {
    const mat = baseMat.map((row) => [...row]);
    const maskFn = MASK_FNS[mask];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (!isFunc[r][c] && maskFn(r, c)) {
          mat[r][c] ^= 1;
        }
      }
    }
    const fmt = formatInfoBits(spec.indicator, mask);
    for (let i = 0; i < 15; i++) {
      const bit = (fmt >> (14 - i)) & 1; // i=0 is MSB (bit 14), i=14 is LSB (bit 0)
      const [r1, c1] = formatCoords1[i];
      const [r2, c2] = formatCoords2[i];
      mat[r1][c1] = bit;
      mat[r2][c2] = bit;
    }
    const pen = evaluatePenalty(mat);
    if (pen < bestPenalty) {
      bestPenalty = pen;
      bestMask = mask;
      bestMat = mat;
    }
  }

  return { version: VERSION, eccLevel, mask: bestMask, size: SIZE, matrix: bestMat };
}

// --- Pure Node Lossless RGB PNG Writer ---
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function writeQrPng(matrix, quietModules, pxPerModule, darkHex, lightHex, outPath) {
  const n = matrix.length;
  const totalMods = n + quietModules * 2;
  const width = totalMods * pxPerModule;
  const height = width;
  const dark = hexToRgb(darkHex);
  const light = hexToRgb(lightHex);

  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter none
    const modY = Math.floor(y / pxPerModule) - quietModules;
    for (let x = 0; x < width; x++) {
      const modX = Math.floor(x / pxPerModule) - quietModules;
      const isDark = modY >= 0 && modY < n && modX >= 0 && modX < n && matrix[modY][modX] === 1;
      const rgb = isDark ? dark : light;
      const idx = rowStart + 1 + x * 3;
      raw[idx] = rgb[0];
      raw[idx + 1] = rgb[1];
      raw[idx + 2] = rgb[2];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(outPath, png);
  return { width, height, bytes: png.length };
}

function writeQrSvg(matrix, quietModules, modSize, darkHex, lightHex, outPath) {
  const n = matrix.length;
  const total = (n + quietModules * 2) * modSize;
  const rects = [];
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (matrix[r][c] === 1) {
        let run = 1;
        while (c + run < n && matrix[r][c + run] === 1) run++;
        const x = (c + quietModules) * modSize;
        const y = (r + quietModules) * modSize;
        rects.push(`    <rect x="${x}" y="${y}" width="${run * modSize}" height="${modSize}"/>`);
        c += run;
      } else {
        c++;
      }
    }
  }
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${total}" height="${total}" shape-rendering="crispEdges" role="img" aria-label="TRIP Thread 실서비스 QR 코드 (${TARGET_URL})">
  <title>TRIP Thread Live QR Code - ${TARGET_URL}</title>
  <rect id="qr-quiet-zone" x="0" y="0" width="${total}" height="${total}" fill="${lightHex}"/>
  <g id="qr-modules" fill="${darkHex}">
${rects.join('\n')}
  </g>
</svg>
`;
  fs.writeFileSync(outPath, svg, 'utf8');
  return { viewBox: total };
}

// --- Independent PNG Reader + ISO/IEC 18004 QR Decoder Verification ---
function verifyQrPngByDecoding(pngPath) {
  const buf = fs.readFileSync(pngPath);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!buf.subarray(0, 8).equals(sig)) throw new Error('Invalid PNG signature');

  let pos = 8;
  let width = 0, height = 0;
  const idatChunks = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    }
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = 1 + width * 3;
  const isPixelDark = (x, y) => {
    const idx = y * stride + 1 + x * 3;
    const lum = 0.299 * raw[idx] + 0.587 * raw[idx + 1] + 0.114 * raw[idx + 2];
    return lum < 128;
  };

  // Detect bounding box of dark modules directly from pixels
  let minX = width, maxX = -1, minY = height, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isPixelDark(x, y)) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const qrSpanX = maxX - minX + 1;
  const qrSpanY = maxY - minY + 1;
  if (qrSpanX !== qrSpanY) throw new Error(`Non-square QR bbox: ${qrSpanX}x${qrSpanY}`);

  // Measure module width from top-left finder top bar (7 dark modules)
  let barLen = 0;
  while (minX + barLen <= maxX && isPixelDark(minX + barLen, minY)) barLen++;
  const modPx = barLen / 7;
  const n = Math.round(qrSpanX / modPx);
  const quietLeftMods = minX / modPx;
  const quietTopMods = minY / modPx;
  const quietRightMods = (width - 1 - maxX) / modPx;
  const quietBottomMods = (height - 1 - maxY) / modPx;

  // Sample module centers directly from PNG pixels
  const mat = Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => {
      const sx = Math.round(minX + (c + 0.5) * modPx);
      const sy = Math.round(minY + (r + 0.5) * modPx);
      return isPixelDark(sx, sy) ? 1 : 0;
    })
  );

  // Read both copies of format info and check BCH(15,5)
  const formatCoords1 = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  const formatCoords2 = [
    [n - 1, 8], [n - 2, 8], [n - 3, 8], [n - 4, 8], [n - 5, 8], [n - 6, 8], [n - 7, 8],
    [8, n - 8], [8, n - 7], [8, n - 6], [8, n - 5], [8, n - 4], [8, n - 3], [8, n - 2], [8, n - 1],
  ];
  const readFmt = (coords) => {
    let v = 0;
    for (const [r, c] of coords) v = (v << 1) | mat[r][c];
    return v ^ 0x5412;
  };
  const fmt1 = readFmt(formatCoords1);
  const fmt2 = readFmt(formatCoords2);
  if (fmt1 !== fmt2) throw new Error(`Format info mismatch: ${fmt1.toString(2)} vs ${fmt2.toString(2)}`);

  // Verify BCH(15,5) syndrome == 0
  let bchRem = fmt1;
  for (let i = 14; i >= 10; i--) if ((bchRem >> i) & 1) bchRem ^= 0x537 << (i - 10);
  if (bchRem !== 0) throw new Error(`BCH format error: remainder=${bchRem}`);

  const eccBits = (fmt1 >> 13) & 0b11;
  const maskId = (fmt1 >> 10) & 0b111;
  const eccName = { 0b01: 'L', 0b00: 'M', 0b11: 'Q', 0b10: 'H' }[eccBits];

  // Mark function areas for Version 2 (25x25)
  const isFunc = Array.from({ length: n }, () => new Array(n).fill(false));
  const markRect = (r0, c0, r1, c1) => {
    for (let r = Math.max(0, r0); r <= Math.min(n - 1, r1); r++)
      for (let c = Math.max(0, c0); c <= Math.min(n - 1, c1); c++) isFunc[r][c] = true;
  };
  markRect(0, 0, 8, 8);
  markRect(0, n - 8, 8, n - 1);
  markRect(n - 8, 0, n - 1, 8);
  markRect(16, 16, 20, 20); // V2 alignment
  for (let i = 0; i < n; i++) { isFunc[6][i] = true; isFunc[i][6] = true; }

  // Unmask and read codewords
  const maskFn = MASK_FNS[maskId];
  const bits = [];
  let upward = true;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < n; step++) {
      const row = upward ? n - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (!isFunc[row][c]) {
          bits.push(mat[row][c] ^ (maskFn(row, c) ? 1 : 0));
        }
      }
    }
    upward = !upward;
  }

  const codewords = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    codewords.push(v);
  }

  // Verify ALL Reed-Solomon syndromes == 0 (for V2-Q: 22 EC codewords; V2-M: 16 EC codewords)
  const ecCount = { L: 10, M: 16, Q: 22, H: 28 }[eccName];
  for (let s = 0; s < ecCount; s++) {
    let val = 0;
    const root = GF_EXP[s];
    for (const cw of codewords) {
      val = gfMul(val, root) ^ cw;
    }
    if (val !== 0) throw new Error(`Reed-Solomon syndrome[${s}] != 0 (${val})`);
  }

  // Decode Byte mode payload
  const dataBits = bits.slice(0, (codewords.length - ecCount) * 8);
  const readN = (offset, len) => {
    let v = 0;
    for (let i = 0; i < len; i++) v = (v << 1) | dataBits[offset + i];
    return v;
  };
  const mode = readN(0, 4);
  if (mode !== 0b0100) throw new Error(`Unexpected mode: ${mode}`);
  const charLen = readN(4, 8);
  const outBytes = [];
  for (let i = 0; i < charLen; i++) {
    outBytes.push(readN(12 + i * 8, 8));
  }
  const decoded = Buffer.from(outBytes).toString('utf8');

  return {
    pngSize: `${width}x${height}`,
    modules: `${n}x${n}`,
    modPx,
    quietZoneModules: { left: quietLeftMods, top: quietTopMods, right: quietRightMods, bottom: quietBottomMods },
    eccName,
    maskId,
    rsSyndromesPassed: ecCount,
    decoded,
  };
}

// Run generation and verification
const qr = buildVersion2QR(TARGET_URL, 'Q');
const svgPath = path.join(ASSETS_DIR, 'qr_trip_thread_live.svg');
const pngPath = path.join(ASSETS_DIR, 'qr_trip_thread_live.png');

const svgMeta = writeQrSvg(qr.matrix, 4, 10, DARK_HEX, LIGHT_HEX, svgPath);
const pngMeta = writeQrPng(qr.matrix, 4, 40, DARK_HEX, LIGHT_HEX, pngPath);
const verify = verifyQrPngByDecoding(pngPath);

console.log('Generated QR:', {
  url: TARGET_URL,
  version: qr.version,
  ecc: qr.eccLevel,
  mask: qr.mask,
  svg: { path: svgPath, viewBox: svgMeta.viewBox },
  png: { path: pngPath, ...pngMeta },
});
console.log('Independent PNG Decode Verification:', verify);
if (verify.decoded !== TARGET_URL) {
  throw new Error(`DECODE MISMATCH: got "${verify.decoded}", expected "${TARGET_URL}"`);
}
console.log('SUCCESS: QR PNG decoded cleanly to exact URL:', verify.decoded);
