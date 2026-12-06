// 產生「分享版轉盤」（docs/wheel/）的圖示（不需任何套件）：node tools/make-wheel-icons.mjs
// 圖案：橘底上一個白／淺橘相間的 8 格轉盤，深棕色外圈、中心與上方指針（和主 App 圖示同色系）。
//   wheel-180／192／512：滿版；wheel-512-maskable：內容縮到 75%，Android 裁成圓形時不會切到。
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const outDir = fileURLToPath(new URL('../docs/wheel/icons/', import.meta.url));
mkdirSync(outDir, { recursive: true });

const ORANGE = [224, 122, 58];   // #E07A3A
const WHITE = [255, 255, 255];
const PEACH = [248, 207, 172];
const BROWN = [122, 52, 18];

/** 單位座標（-1～1，y 向下）→ 顏色；scale < 1 時圖案縮小（maskable 用） */
function shade(u, v, scale) {
  const x = u / scale, y = v / scale;
  // 指針：上方的倒三角形，尖端指進轉盤
  const tipY = -0.5, baseY = -0.8, halfW = 0.13;
  if (y >= baseY && y <= tipY) {
    const t = (y - baseY) / (tipY - baseY);          // 0＝底邊、1＝尖端
    if (Math.abs(x) <= halfW * (1 - t)) return BROWN;
  }
  const r = Math.hypot(x, y);
  if (r <= 0.11) return BROWN;                        // 中心
  if (r <= 0.6) {
    const a = (Math.atan2(y, x) + Math.PI * 2.125) % (Math.PI * 2);   // 讓格線不要正對指針
    return Math.floor(a / (Math.PI / 4)) % 2 ? PEACH : WHITE;
  }
  if (r <= 0.66) return BROWN;                        // 外圈
  return ORANGE;
}

function render(size, scale) {
  const N = 4;   // 每個像素 4×4 取樣，邊緣平滑
  return (px, py) => {
    const acc = [0, 0, 0];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const u = ((px + (i + 0.5) / N) / size) * 2 - 1;
      const v = ((py + (j + 0.5) / N) / size) * 2 - 1;
      const c = shade(u, v, scale);
      acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2];
    }
    return acc.map((s) => Math.round(s / (N * N)));
  };
}

function encodePng(size, get) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const c = get(x, y);
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (b) => { let c = 0xffffffff; for (const v of b) c = crcTable[(c ^ v) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))
  ]);
}

for (const [name, size, scale] of [
  ['wheel-180.png', 180, 1], ['wheel-192.png', 192, 1], ['wheel-512.png', 512, 1], ['wheel-512-maskable.png', 512, 0.75]
]) {
  writeFileSync(join(outDir, name), encodePng(size, render(size, scale)));
  console.log('寫入', name);
}
