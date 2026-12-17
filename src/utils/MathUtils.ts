import * as THREE from 'three';

export const TAU = Math.PI * 2;

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(t: number): number {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
}

export function easeOutCubic(t: number): number {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

/**
 * Framerate-independent exponential damping towards a target.
 * `smoothing` is the time in seconds to reach ~63% of the target.
 */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function dampVec(current: THREE.Vector3, target: THREE.Vector3, lambda: number, dt: number): void {
  const t = 1 - Math.exp(-lambda * dt);
  current.lerp(target, t);
}

/** Deterministic pseudo-random in [0,1). */
export function rand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function randRange(seed: number, min: number, max: number): number {
  return min + (max - min) * rand(seed);
}
