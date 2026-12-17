import * as THREE from 'three';
import { behaviorConfig as cfg } from '../config/behaviorConfig';
import { BehaviorStateId, type Behavior, type BehaviorContext } from './BehaviorState';

/** S-shaped windup: coil the neck, hold a tense pause, then strike. */
export class CoilBehavior implements Behavior {
  readonly id = BehaviorStateId.Coil;
  private away = new THREE.Vector3();
  private t = 0;
  private windup: number = cfg.windupDuration;

  enter(_ctx: BehaviorContext): void {
    this.t = 0;
    this.windup = cfg.windupDuration + Math.random() * cfg.windupJitter;
  }

  update(ctx: BehaviorContext, dt: number): BehaviorStateId | null {
    const dist = ctx.distToTarget();
    if (!ctx.input.valid) return BehaviorStateId.Retreat;
    if (dist > cfg.strikeRadius * 1.7) {
      return BehaviorStateId.Raise; // abort the strike, back off to alert
    }

    this.t += dt;
    const coil = Math.min(this.t / 0.3, 1);

    ctx.awayFromTarget(this.away);
    const headTarget = ctx.out.headTarget;
    // Pull the head slightly back and keep it locked onto the target.
    headTarget.copy(ctx.input.position).addScaledVector(this.away, cfg.keepDistance * 0.45);
    headTarget.y = cfg.raiseHeight * 0.95;

    ctx.out.stiffness = cfg.followStiffness * 2.0;
    ctx.out.damping = cfg.followDamping * 1.3;
    ctx.out.undulationFreq = cfg.undulationFrequency * 0.5;
    ctx.out.undulationAmp = cfg.undulationAmplitude * 0.3;
    ctx.out.coilAmount = cfg.coilCurvature * coil;
    ctx.out.postureStiffness = 0.16 + 0.1 * coil;
    ctx.out.aimWeight = 1.0;
    ctx.out.jawOpen = 0.12; // slight pre-strike jaw part

    const calm = ctx.input.speed < cfg.strikeTargetSpeedGuard;
    if (this.t > this.windup && dist < cfg.strikeRadius * 1.3 && calm && ctx.canStrike()) {
      return BehaviorStateId.Strike;
    }
    return null;
  }

  exit(_ctx: BehaviorContext): void {}
}
