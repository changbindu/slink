import * as THREE from 'three';
import { behaviorConfig as cfg } from '../config/behaviorConfig';
import { clamp } from '../utils/MathUtils';
import { BehaviorStateId, type Behavior, type BehaviorContext } from './BehaviorState';

/** The lunge: lock a predicted target and spring the head at it, hard. */
export class StrikeBehavior implements Behavior {
  readonly id = BehaviorStateId.Strike;

  /** Locked strike point (world). */
  readonly lockedTarget = new THREE.Vector3();
  hit = false;
  private t = 0;
  private timeout = 1.0;

  enter(ctx: BehaviorContext): void {
    // Limited short-horizon prediction of the target's motion, hard-capped.
    const input = ctx.input;
    const speed = Math.min(input.speed, cfg.strikePredictionMaxSpeed);
    this.lockedTarget.copy(input.position);
    if (speed > 0.5) {
      // Estimate direction from recent motion via target velocity is unavailable
      // directly; use a small forward nudge along current head->target closing
      // direction blended with target heading from InputManager smoothing.
      const dir = new THREE.Vector3().subVectors(input.position, ctx.head.pos);
      if (dir.lengthSq() > 1e-6) {
        dir.normalize().multiplyScalar(speed * cfg.strikePredictionTime * 0.5);
        this.lockedTarget.add(dir);
      }
    }
    this.lockedTarget.y = Math.max(this.lockedTarget.y, 0.45);
    this.hit = false;
    this.t = 0;
    this.timeout = Math.max(this.lockedTarget.distanceTo(ctx.head.pos) / cfg.strikeSpeed + 0.25, 0.4);
    ctx.beginCooldown();
    ctx.out.jawOpen = 0.05;
  }

  update(ctx: BehaviorContext, dt: number): BehaviorStateId | null {
    this.t += dt;
    const toTarget = new THREE.Vector3().subVectors(this.lockedTarget, ctx.head.pos);
    const dist = toTarget.length();

    // Fast launch: extremely stiff spring toward the locked point.
    ctx.out.headTarget.copy(this.lockedTarget);
    ctx.out.stiffness = cfg.strikeStiffness;
    ctx.out.damping = cfg.strikeDamping;
    ctx.out.undulationFreq = cfg.undulationFrequency * 1.6;
    ctx.out.undulationAmp = cfg.undulationAmplitude * cfg.strikeUndulationScale;
    ctx.out.coilAmount = Math.max(0, 0.5 - this.t * 2.5); // body extends as it fires
    ctx.out.postureStiffness = 0.06;
    ctx.out.bendSoft = 0.15; // soften bending resistance so the neck can stretch
    ctx.out.aimWeight = 1.0;
    ctx.out.jawOpen = 0.45 * clamp(this.t * 8, 0, 1); // mouth opens during flight

    if (!this.hit && dist < cfg.strikeHitRadius) {
      this.hit = true;
      ctx.requestTongue(); // tongue flick + snap handled on entering RECOIL
      return BehaviorStateId.Recoil;
    }
    if (this.t > this.timeout) {
      return BehaviorStateId.Recoil; // missed
    }
    return null;
  }

  exit(ctx: BehaviorContext): void {
    void ctx;
  }
}
