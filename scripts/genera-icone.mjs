// Genera le icone PNG della PWA (nessuna dipendenza: PNG scritto a mano con zlib).
// Uso: node scripts/genera-icone.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const OUT = resolve(import.meta.dirname, '../public/icons');
const BLU = [47, 111, 228]; const BIANCO = [255, 255, 255];

function crc32(buf) {
  let c; const t = [];
  for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  let crc = 0xffffffff;
  for (const b of buf) crc = t[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(tipo, dati) {
  const len = Buffer.alloc(4); len.writeUInt32BE(dati.length);
  const td = Buffer.concat([Buffer.from(tipo), dati]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** Auto stilizzata bianca su fondo blu; maskable = margine di sicurezza più ampio. */
function icona(size, maskable) {
  const s = size / 24; const pad = maskable ? 0.18 : 0;
  const dentro = (x, y) => {
    const X = (x / s - 12) / (1 - pad * 2) + 12; const Y = (y / s - 12) / (1 - pad * 2) + 12;
    const corpo = Y >= 11 && Y <= 16.5 && X >= 4.5 && X <= 19.5;
    const tetto = Y >= 7 && Y < 11 && X >= 7.5 - (Y - 7) * 0.6 && X <= 16.5 + (Y - 7) * 0.6;
    const ruota = (cx) => (X - cx) ** 2 + (Y - 16.8) ** 2 <= 2.3 ** 2;
    return corpo || tetto || ruota(8) || ruota(16);
  };
  const righe = [];
  for (let y = 0; y < size; y++) {
    const r = Buffer.alloc(1 + size * 3);
    for (let x = 0; x < size; x++) r.set(dentro(x + 0.5, y + 0.5) ? BIANCO : BLU, 1 + x * 3);
    righe.push(r);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(righe))), chunk('IEND', Buffer.alloc(0))]);
}

for (const [nome, size, mask] of [['icon-192.png', 192, false], ['icon-512.png', 512, false], ['maskable-512.png', 512, true], ['apple-180.png', 180, true]]) {
  writeFileSync(resolve(OUT, nome), icona(size, mask));
  console.log('Scritto', nome);
}
