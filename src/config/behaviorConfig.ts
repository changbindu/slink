/**
 * Behavior / interaction configuration.
 * All distances are in head-lengths (world units).
 */
export const behaviorConfig = {
  /** Perception radii. */
  awarenessRadius: 9.0,
  trackingRadius: 7.0,
  alertRadius: 3.6,
  strikeRadius: 2.4,
  strikeHitRadius: 0.55,
  keepDistance: 2.6,

  /** Head spring defaults. */
  followStiffness: 26.0,
  followDamping: 8.5,

  /** Cruise. */
  cruiseSpeed: 0.85,
  wanderRadius: 5.5,

  /** Undulation per state. */
  undulationFrequency: 2.6,
  undulationAmplitude: 0.17,
  strikeUndulationScale: 0.35,

  /** Posture. */
  raiseHeight: 1.9,
  coilCurvature: 1.0,
  postureStiffness: 0.24,
  postureFrontRatio: 0.34,

  /** Attack timing. */
  windupDuration: 0.45,
  windupJitter: 0.18,
  strikeSpeed: 16.0,
  strikeStiffness: 260.0,
  strikeDamping: 14.0,
  strikePredictionTime: 0.12,
  strikePredictionMaxSpeed: 4.0,
  recoilAmplitude: 2.4,
  recoilDuration: 0.55,
  recoveryDuration: 1.5,
  attackCooldown: 3.2,

  /** Dwell time in RAISE before winding up. */
  raiseDwellTime: 0.55,

  /** Mouse speed (units/s) above which strike is suppressed. */
  strikeTargetSpeedGuard: 6.5,

  /** Tongue. */
  tongueFlickInterval: 2.6,
  tongueFlickJitter: 1.8,
} as const;
