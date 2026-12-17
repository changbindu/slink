/**
 * Snake physical configuration.
 * Lengths are expressed in world units; 1 unit ~= one head length.
 */
export const snakeConfig = {
  /** Number of dynamic body nodes (centerline particles). */
  nodeCount: 64,

  /** Radial segments of the tube cross-section. */
  radialSegments: 20,

  /** Smooth samples of the rendered centerline (>= nodeCount). */
  renderSamples: 110,

  /** Total body length in world units (~10 head lengths). */
  bodyLength: 11.0,

  /** Body base radius (world units). */
  bodyRadius: 0.4,

  /**
   * Radius profile along the body, s in [0,1] from head to tail.
   * Thick behind the neck, gentle taper, tail shrinks to near zero.
   */
  radiusAt(s: number): number {
    const neck = 0.92 + 0.08 * Math.exp(-s * 22.0); // slight bulge behind head
    const taper = 1.0 - 0.88 * Math.pow(s, 1.45);
    return this.bodyRadius * neck * Math.max(taper, 0.035);
  },

  /** Simulation. */
  simHz: 120,
  constraintIterations: 10,
  linearDamping: 0.06,
  gravity: -14.0,

  /** Relative stiffness of constraints, [0,1]. */
  distanceStiffness: 1.0,
  bendingStiffness: 0.32,

  /** Undulation defaults (state values override these). */
  undulationFrequency: 2.4,
  undulationAmplitude: 0.16,

  /** Head mesh scale (world units, approximate head length). */
  headScale: 1.0,
} as const;
