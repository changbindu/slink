/**
 * Global scene / camera / arena configuration.
 * All spatial units are metric-ish; the snake body radius is the natural scale reference.
 */
export const sceneConfig = {
  /** Renderer clear / fog background color (deep warm black, like the reference photo). */
  backgroundColor: 0x080605,

  /** Camera field of view (macro photography feel => narrow). */
  fov: 34,
  cameraPosition: [0.0, 3.8, 7.5] as [number, number, number],

  /** Depth of field. */
  focusDistance: 6.0,
  aperture: 2.6e-3,
  maxblur: 0.012,

  /** Bloom. */
  bloomStrength: 0.35,
  bloomRadius: 0.6,
  bloomThreshold: 0.82,

  /** Free-roam arena radius, in world units. */
  arenaRadius: 7.5,

  /** Ground plane Y. */
  groundY: 0.0,

  /** Device pixel ratio cap for performance. */
  maxPixelRatio: 1.75,
} as const;
