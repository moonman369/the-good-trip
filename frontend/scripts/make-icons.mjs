// Draws the app icons (sun over a temple on the dark hero colour) as PNGs, with no dependencies.
// Usage: node scripts/make-icons.mjs   -> public/icon-192.png, icon-512.png, apple-touch-icon.png
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const BG = hex("#110e12"), SUN = hex("#f39b54"), TEMPLE = hex("#562845"), GROUND = hex("#271936"), FLAG = hex("#ffcf81");

// Shapes in a 100x100 space; the safe zone for maskable icons is the central 80%.
function colour(x, y) {
  const inTri = (ax, ay, bx, by, cx, cy) => {
    const s = (px, py, qx, qy, rx, ry) => (px - rx) * (qy - ry) - (qx - rx) * (py - ry);
    const d1 = s(x, y, ax, ay, bx, by), d2 = s(x, y, bx, by, cx, cy), d3 = s(x, y, cx, cy, ax, ay);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  if (y > 74) return GROUND;
  if (inTri(62, 24, 62, 30, 70, 27)) return FLAG;
  if (x >= 61.5 && x <= 62.5 && y >= 24 && y <= 40) return TEMPLE;
  if (inTri(50, 40, 74, 40, 62, 31) || (x >= 50 && x <= 74 && y >= 40 && y <= 74)) return TEMPLE; // shikhara
  if ((x >= 28 && x <= 50 && y >= 56 && y <= 74) || inTri(30, 56, 48, 56, 39, 47)) return TEMPLE; // small shrine
  if ((x - 50) ** 2 + (y - 50) ** 2 <= 28 ** 2) return SUN;
  return BG;
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (const b of buf) {
    c = (crc ^ b) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  const SS = 3; // 3x3 supersampling for smooth edges
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const c = colour(((x + (sx + 0.5) / SS) / size) * 100, ((y + (sy + 0.5) / SS) / size) * 100);
          for (let i = 0; i < 3; i++) acc[i] += c[i];
        }
      for (let i = 0; i < 3; i++) raw[y * (size * 3 + 1) + 1 + x * 3 + i] = Math.round(acc[i] / (SS * SS));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolour RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

for (const [name, size] of [["icon-192.png", 192], ["icon-512.png", 512], ["apple-touch-icon.png", 180]]) {
  writeFileSync(new URL(`../public/${name}`, import.meta.url), png(size));
  console.log(`wrote public/${name}`);
}
