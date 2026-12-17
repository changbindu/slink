import * as THREE from 'three';
import type { MouseTarget } from '../core/InputManager';
import { behaviorConfig } from '../config/behaviorConfig';

export enum BehaviorStateId {
  Cruise = 'CRUISE',
  Track = 'TRACK',
  Raise = 'RAISE',
  Coil = 'COIL',
  Strike = 'STRIKE',
  Recoil = 'RECOIL',
  Retreat = 'RETREAT',
  Recover = 'RECOVER',
}

/** Head kinematic state, updated by the HeadController. */
export interface HeadState {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
}

/**
 * Raw (pre-smoothing) motion parameters that a behavior writes each frame.
 * The BehaviorController smooths these into the final MotionDirective.
 */
export interface RawDirective {
  headTarget: THREE.Vector3;
  stiffness: number;
  damping: number;
  undulationFreq: number;
  undulationAmp: number;
  coilAmount: number;
  postureStiffness: number;
  aimWeight: number;
  jawOpen: number;
  shakeAmp: number;
  bendSoft: number; // 1 = normal bending, 0 = fully soft (strike extension)
}

export function resetRaw(out: RawDirective): void {
  const cfg = behaviorConfig;
  out.headTarget.set(0, 0.7, 0);
  out.stiffness = cfg.followStiffness;
  out.damping = cfg.followDamping;
  out.undulationFreq = cfg.undulationFrequency;
  out.undulationAmp = cfg.undulationAmplitude;
  out.coilAmount = 0;
  out.postureStiffness = 0.06;
  out.aimWeight = 0.1;
  out.jawOpen = 0;
  out.shakeAmp = 0;
  out.bendSoft = 1;
}

/**
 * Shared context handed to behaviors every frame.
 */
export interface BehaviorContext {
  input: MouseTarget;
  head: HeadState;
  now: number;
  /** Scratch raw directive, reset each frame before behavior update. */
  out: RawDirective;
  /** Distance from head to the (valid) mouse target. */
  distToTarget(): number;
  /** Away-from-target direction (head -> away). */
  awayFromTarget(out: THREE.Vector3): THREE.Vector3;
  requestTongue(): void;
  canStrike(): boolean;
  beginCooldown(): void;
}

export interface Behavior {
  readonly id: BehaviorStateId;
  enter(ctx: BehaviorContext): void;
  /** Returns the next state id, or null to stay. */
  update(ctx: BehaviorContext, dt: number): BehaviorStateId | null;
  exit(ctx: BehaviorContext): void;
}
