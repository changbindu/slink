import type { ParticleBody, Constraint } from './XPBDSolver';

/**
 * Distance constraint between consecutive particles (XPBD style).
 * Keeps the body from stretching or compressing.
 */
export class DistanceConstraint implements Constraint {
  private restLength: number;

  constructor(restLength: number) {
    this.restLength = restLength;
  }

  solve(body: ParticleBody, stiffness: number): void {
    const { pos, invMass } = body;
    const rest = this.restLength;
    for (let i = 0; i < body.count - 1; i++) {
      const w1 = invMass[i];
      const w2 = invMass[i + 1];
      const wSum = w1 + w2;
      if (wSum === 0) continue;
      const dx = pos[i + 1].x - pos[i].x;
      const dy = pos[i + 1].y - pos[i].y;
      const dz = pos[i + 1].z - pos[i].z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 1e-8) continue;
      const diff = ((d - rest) / d) * stiffness / wSum;
      const cx = dx * diff;
      const cy = dy * diff;
      const cz = dz * diff;
      pos[i].x += cx * w1;
      pos[i].y += cy * w1;
      pos[i].z += cz * w1;
      pos[i + 1].x -= cx * w2;
      pos[i + 1].y -= cy * w2;
      pos[i + 1].z -= cz * w2;
    }
  }
}

/**
 * Bend resistance: keeps particle i and i+2 within reach, producing smooth
 * curvature and preventing sharp kinks while still allowing S-shaped bends.
 */
export class BendingConstraint implements Constraint {
  private restLength: number;

  constructor(restLength: number) {
    this.restLength = restLength;
  }

  solve(body: ParticleBody, stiffness: number): void {
    const { pos, invMass } = body;
    const rest = this.restLength * 2;
    for (let i = 0; i < body.count - 2; i++) {
      const w1 = invMass[i];
      const w2 = invMass[i + 2];
      const wSum = w1 + w2;
      if (wSum === 0) continue;
      const dx = pos[i + 2].x - pos[i].x;
      const dy = pos[i + 2].y - pos[i].y;
      const dz = pos[i + 2].z - pos[i].z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 1e-8) continue;
      // Only resist over-extension (compression = tighter bends, allowed).
      if (d <= rest) continue;
      const diff = ((d - rest) / d) * stiffness / wSum;
      const cx = dx * diff;
      const cy = dy * diff;
      const cz = dz * diff;
      pos[i].x += cx * w1;
      pos[i].y += cy * w1;
      pos[i].z += cz * w1;
      pos[i + 2].x -= cx * w2;
      pos[i + 2].y -= cy * w2;
      pos[i + 2].z -= cz * w2;
    }
  }
}
