/**
 * Lightweight deterministic value noise (1D / 2D) + fbm.
 * No allocation per call; suitable for per-frame use.
 */

function hash1(x: number): number {
  const s = Math.sin(x * 127.1) * 43758.5453;
  return s - Math.floor(s);
}

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

export function noise1(x: number): number {
  const i = Math.floor(x);
  const f = fade(x - i);
  const a = hash1(i);
  const b = hash1(i + 1);
  return (a + (b - a) * f) * 2 - 1; // [-1, 1]
}

export function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  const top = a + (b - a) * fx;
  const bot = c + (d - c) * fx;
  return (top + (bot - top) * fy) * 2 - 1; // [-1, 1]
}

export function fbm1(x: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += noise1(x * freq) * amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum / 0.875;
}
