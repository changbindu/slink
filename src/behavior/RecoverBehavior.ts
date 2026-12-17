import * as THREE from 'three';
import { behaviorConfig as cfg } from '../config/behaviorConfig';
import { BehaviorStateId, type Behavior, type BehaviorContext } from './BehaviorState';

/** Post-attack cooldown: alert, watchful, but strikes are gated. */
export class RecoverBehavior implements Behavior {
  readonly id = BehaviorStateId.Recover;
  private away = new THREE.Vector3();
  private t = 0;
  private tongueTimer = 0.8;

  enter(_ctx: BehaviorContext): void {
    this.t = 0;
  }

  update(ctx: BehaviorContext, dt: number): BehaviorStateId | null {
    this.t += dt;

    if (ctx.input.valid && ctx.distToTarget() < cfg.trackingRadius) {
      // Stay watchful, hover at tracking distance.
      ctx.awayFromTarget(this.away);
      const headTarget = ctx.out.headTarget;
      headTarget.copy(ctx.input.position).addScaledVector(this.away, cfg.keepDistance);
      headTarget.y = 0.7 + 0.3 * Math.exp(-this.t);
      ctx.out.stiffness = cfg.followStiffness * 1.1;
      ctx.out.damping = cfg.followDamping;
      ctx.out.undulationFreq = cfg.undulationFrequency;
      ctx.out.undulationAmp = cfg.undulationAmplitude * 0.8;
      ctx.out.coilAmount = Math.max(0, 0.2 - this.t * 0.2);
      ctx.out.postureStiffness = 0.08;
      ctx.out.aimWeight = 0.55;
    } else {
      ctx.out.headTarget.set(0, 0.65, 0);
      ctx.out.stiffness = cfg.followStiffness * 0.6;
      ctx.out.damping = cfg.followDamping * 0.9;
      ctx.out.aimWeight = 0.1;
    }

    this.tongueTimer -= dt;
    if (this.tongueTimer <= 0) {
      this.tongueTimer = cfg.tongueFlickInterval * 0.6 + Math.random() * cfg.tongueFlickJitter;
      ctx.requestTongue();
    }

    if (this.t > cfg.attackCooldown) return BehaviorStateId.Cruise;
    return null;
  }

  exit(_ctx: BehaviorContext): void {}
}
