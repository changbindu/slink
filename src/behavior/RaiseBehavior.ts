import * as THREE from 'three';
import { behaviorConfig as cfg } from '../config/behaviorConfig';
import { BehaviorStateId, type Behavior, type BehaviorContext } from './BehaviorState';

/** Alert posture: the front section lifts up and faces the target. */
export class RaiseBehavior implements Behavior {
  readonly id = BehaviorStateId.Raise;
  private away = new THREE.Vector3();
  private t = 0;
  private tongueTimer = 1.2;

  enter(_ctx: BehaviorContext): void {
    this.t = 0;
  }

  update(ctx: BehaviorContext, dt: number): BehaviorStateId | null {
    const dist = ctx.distToTarget();
    if (!ctx.input.valid) return BehaviorStateId.Cruise;
    if (dist > cfg.alertRadius * 1.4) {
      return dist < cfg.trackingRadius ? BehaviorStateId.Track : BehaviorStateId.Cruise;
    }

    this.t += dt;
    const ramp = Math.min(this.t / 0.9, 1);
    const ease = ramp * ramp * (3 - 2 * ramp);

    ctx.awayFromTarget(this.away);
    const headTarget = ctx.out.headTarget;
    headTarget.copy(ctx.input.position).addScaledVector(this.away, cfg.keepDistance * 0.8);
    headTarget.y = cfg.raiseHeight * ease;

    ctx.out.stiffness = cfg.followStiffness * 1.5;
    ctx.out.damping = cfg.followDamping * 1.15;
    ctx.out.undulationFreq = cfg.undulationFrequency * 0.7;
    ctx.out.undulationAmp = cfg.undulationAmplitude * 0.5;
    ctx.out.coilAmount = 0.25 * ease;
    ctx.out.postureStiffness = 0.12 + 0.1 * ease;
    ctx.out.aimWeight = 0.9;

    this.tongueTimer -= dt;
    if (this.tongueTimer <= 0) {
      this.tongueTimer = 1.4 + Math.random();
      ctx.requestTongue();
    }

    const calm = ctx.input.speed < cfg.strikeTargetSpeedGuard;
    if (this.t > cfg.raiseDwellTime && dist < cfg.strikeRadius && calm && ctx.canStrike()) {
      return BehaviorStateId.Coil;
    }
    return null;
  }

  exit(_ctx: BehaviorContext): void {}
}
