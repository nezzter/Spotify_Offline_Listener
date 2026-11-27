import { colorFromString } from "./util";

const cache = new Map<string, [number, number, number]>();

export function getDominantColor(url: string | undefined, seed: string): Promise<[number, number, number]> {
  const key = url || seed;
  const c = cache.get(key);
  if (c) return Promise.resolve(c);
  const fallback = colorFromString(seed || "x");
  if (!url) return Promise.resolve(fallback);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const done = (col: [number, number, number]) => {
      cache.set(key, col);
      resolve(col);
    };
    img.onload = () => {
      try {
        const cv = document.createElement("canvas");
        cv.width = cv.height = 24;
        const ctx = cv.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0, 24, 24);
        const d = ctx.getImageData(0, 0, 24, 24).data;
        let r = 0, g = 0, b = 0, wsum = 0;
        for (let i = 0; i < d.length; i += 4) {
          const R = d[i], G = d[i + 1], B = d[i + 2];
          const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
          const sat = mx === 0 ? 0 : (mx - mn) / mx;
          const lum = (R + G + B) / 3;
          const w = 0.15 + sat * 2 + (lum > 30 && lum < 215 ? 0.5 : 0);
          r += R * w; g += G * w; b += B * w; wsum += w;
        }
        let col: [number, number, number] = [r / wsum, g / wsum, b / wsum];
        // keep it dark enough for white text
        const lum = 0.2126 * col[0] + 0.7152 * col[1] + 0.0722 * col[2];
        const k = lum > 110 ? 110 / lum : 1;
        col = [Math.round(col[0] * k), Math.round(col[1] * k), Math.round(col[2] * k)];
        done(col);
      } catch {
        done(fallback);
      }
    };
    img.onerror = () => done(fallback);
    img.src = url;
  });
}
