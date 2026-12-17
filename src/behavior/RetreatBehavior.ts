import * as THREE from 'three';
import { behaviorConfig as cfg } from '../config/behaviorConfig';
import { BehaviorStateId, type Behavior, type BehaviorContext } from './BehaviorState';

/** Slow, continuous return to the cruising posture. */
export class RetreatBehavior implements Behavior {
  readonly id = BehaviorStateId.Retreat;
  private away = new THREE.Vector3();
  private t = 0;

  enter(_ctx: BehaviorContext): void {
    this.t = 0;
  }

  update(ctx: BehaviorContext, dt: number): BehaviorStateId | null {
    this.t += dt;
    const p = Math.min(this.t / cfg.recoveryDuration, 1);
    const ease = 1 - Math.pow(1 - p, 3);

    ctx.awayFromTarget(this.away);
    const headTarget = ctx.out.headTarget;
    headTarget.copy(ctx.input.position).addScaledVector(this.away, cfg.keepDistance * (0.8 + 0.4 * ease));
    headTarget.y = THREE.MathUtils.lerp(ctx.head.pos.y, 0.65, ease);

    ctx.out.stiffness = cfg.followStiffness * 0.9;
    ctx.out.damping = cfg.followDamping;
    ctx.out.undulationFreq = cfg.undulationFrequency * (0.8 + 0.2 * ease);
    ctx.out.undulationAmp = cfg.undulationAmplitude * (0.6 + 0.4 * ease);
    ctx.out.coilAmount = (1 - ease) * 0.3;
    ctx.out.postureStiffness = 0.06 + 0.02 * ease;
    ctx.out.aimWeight = 0.4 * (1 - ease) + 0.12;
    ctx.out.jawOpen = 0.1 * (1 - ease);
    ctx.out.shakeAmp = 0;

    if (p >= 1) return BehaviorStateId.Recover;
    return null;
  }

  exit(_ctx: BehaviorContext): void {}
}
