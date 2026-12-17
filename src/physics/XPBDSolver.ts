import * as THREE from 'three';

/**
 * A simple particle-body shared by all constraints.
 */
export interface ParticleBody {
  count: number;
  pos: THREE.Vector3[];
  prev: THREE.Vector3[];
  invMass: number[];
}

export interface Constraint {
  /** Resolve this constraint once; compliance-style stiffness in [0,1]. */
  solve(body: ParticleBody, stiffness: number): void;
}
