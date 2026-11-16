// Dev tool: generates PWA icon PNGs (pure Node, no dependencies).
// Run: node tools/gen_icons.js
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
}

const lerp = (a, b, t) => a + (b - a) * t;

function insideRoundedRect(u, v, min, max, r) {
  const x = Math.min(Math.max(u, min + r), max - r);
  const y = Math.min(Math.max(v, min + r), max - r);
  const dx = u - x;
  const dy = v - y;
  if (u >= min && u <= max && v >= min && v <= max && (dx === 0 || dy === 0)) return true;
  return dx * dx + dy * dy <= r * r;
}

function renderIcon(size, { fullBleed = false } = {}) {
  const SS = 4;
  const S = size * SS;
  const px = Buffer.alloc(S * S * 4);
  const radius = fullBleed ? 0 : 0.18 * 1;
  const margin = 0;
  const armHalf = fullBleed ? 0.30 : 0.33;
  const thickHalf = fullBleed ? 0.055 : 0.06;
  const c1 = [14, 165, 233];
  const c2 = [79, 70, 229];

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S;
      const v = (y + 0.5) / S;
      const i = (y * S + x) * 4;
      const inside = fullBleed || insideRoundedRect(u, v, margin, 1 - margin, radius);
      if (!inside) continue;

      const t = Math.min(1, Math.max(0, (u * 0.55 + v * 0.45)));
      let r = Math.round(lerp(c1[0], c2[0], t));
      let g = Math.round(lerp(c1[1], c2[1], t));
      let b = Math.round(lerp(c1[2], c2[2], t));

      const inPlus =
        (Math.abs(u - 0.5) <= armHalf && Math.abs(v - 0.5) <= thickHalf) ||
        (Math.abs(v - 0.5) <= armHalf && Math.abs(u - 0.5) <= thickHalf);
      if (inPlus) {
        r = 255;
        g = 255;
        b = 255;
      }
      px[i] = r;
      px[i + 1] = g;
      px[i + 2] = b;
      px[i + 3] = 255;
    }
  }

  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const i = ((y * SS + sy) * S + (x * SS + sx)) * 4;
          const pa = px[i + 3] / 255;
          r += px[i] * pa;
          g += px[i + 1] * pa;
          b += px[i + 2] * pa;
          a += pa;
        }
      }
      const o = (y * size + x) * 4;
      if (a > 0) {
        out[o] = Math.round(r / a);
        out[o + 1] = Math.round(g / a);
        out[o + 2] = Math.round(b / a);
      }
      out[o + 3] = Math.round((a / (SS * SS)) * 255);
    }
  }
  return encodePNG(size, size, out);
}

const outDir = path.join(__dirname, "..", "pwa", "icons");
fs.mkdirSync(outDir, { recursive: true });

const jobs = [
  ["icon-192.png", 192, {}],
  ["icon-512.png", 512, {}],
  ["maskable-512.png", 512, { fullBleed: true }],
  ["apple-touch-icon.png", 180, { fullBleed: true }],
  ["favicon-32.png", 32, {}],
];

for (const [name, size, opts] of jobs) {
  fs.writeFileSync(path.join(outDir, name), renderIcon(size, opts));
  console.log(`wrote pwa/icons/${name} (${size}x${size})`);
}
