import zlib from "zlib";
import fs from "fs";

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x, y);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
// scale: portion of canvas used by the artwork (smaller for maskable safe zone)
function makeIcon(size, scale) {
  const SS = 3;
  const bg = [18, 18, 18], green = [29, 185, 84], dark = [18, 18, 18];
  function sample(u, v) {
    // u,v in 0..1 -> artwork coordinates centered
    const x = (u - 0.5) / scale, y = (v - 0.5) / scale;
    const d = Math.hypot(x, y);
    if (d > 0.46) return bg;
    // three dark sound-wave arcs, Spotify-like
    const cy = 0.2;
    const dd = Math.hypot(x, y - cy);
    const ang = Math.atan2(x, -(y - cy));
    for (const r of [0.17, 0.29, 0.41]) {
      if (Math.abs(dd - r) < 0.04 && Math.abs(ang) < 1.0 - (r - 0.17) * 0.35) return dark;
    }
    return green;
  }
  return png(size, (px, py) => {
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < SS; i++) for (let j = 0; j < SS; j++) {
      const c = sample((px + (i + 0.5) / SS) / size, (py + (j + 0.5) / SS) / size);
      r += c[0]; g += c[1]; b += c[2];
    }
    const n = SS * SS;
    return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
  });
}
fs.writeFileSync("public/icons/icon-192.png", makeIcon(192, 1));
fs.writeFileSync("public/icons/icon-512.png", makeIcon(512, 1));
fs.writeFileSync("public/icons/icon-maskable-512.png", makeIcon(512, 0.72));
fs.writeFileSync("public/icons/apple-touch-icon.png", makeIcon(180, 1));
console.log("icons ok");
