import * as THREE from 'three';
import { behaviorConfig as cfg } from '../config/behaviorConfig';
import { BehaviorStateId, type Behavior, type BehaviorContext } from './BehaviorState';

/** Noticed the target: turn towards it, follow at a respectful distance. */
export class TrackBehavior implements Behavior {
  readonly id = BehaviorStateId.Track;
  private away = new THREE.Vector3();

  enter(_ctx: BehaviorContext): void {}

  update(ctx: BehaviorContext, _dt: number): BehaviorStateId | null {
    const dist = ctx.distToTarget();
    if (!ctx.input.valid || dist > cfg.awarenessRadius) {
      return BehaviorStateId.Cruise;
    }

    ctx.awayFromTarget(this.away);
    const headTarget = ctx.out.headTarget;
    headTarget.copy(ctx.input.position).addScaledVector(this.away, cfg.keepDistance);
    headTarget.y = 0.7;

    ctx.out.stiffness = cfg.followStiffness * 1.2;
    ctx.out.damping = cfg.followDamping;
    ctx.out.undulationFreq = cfg.undulationFrequency * 1.15;
    ctx.out.undulationAmp = cfg.undulationAmplitude;
    ctx.out.coilAmount = 0.08;
    ctx.out.postureStiffness = 0.1;
    ctx.out.aimWeight = 0.65;

    if (dist < cfg.alertRadius) {
      return BehaviorStateId.Raise;
    }
    return null;
  }

  exit(_ctx: BehaviorContext): void {}
}
