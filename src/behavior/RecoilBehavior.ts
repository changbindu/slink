import * as THREE from 'three';
import { behaviorConfig as cfg } from '../config/behaviorConfig';
import { BehaviorStateId, type Behavior, type BehaviorContext } from './BehaviorState';

/** Inertial backlash after the strike: head whips aside, neck oscillates. */
export class RecoilBehavior implements Behavior {
  readonly id = BehaviorStateId.Recoil;
  private side = new THREE.Vector3();
  private back = new THREE.Vector3();
  private t = 0;
  private amp: number = cfg.recoilAmplitude;
  private phase = Math.random() * Math.PI * 2;

  enter(ctx: BehaviorContext): void {
    this.t = 0;
    this.phase = Math.random() * Math.PI * 2;
    // Random sideways whip direction.
    const dir = new THREE.Vector3().subVectors(ctx.head.pos, ctx.input.position);
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    dir.normalize();
    this.side.set(-dir.z, 0, dir.x).multiplyScalar(Math.random() > 0.5 ? 1 : -1);
    this.back.copy(dir);
    this.amp = cfg.recoilAmplitude * (0.8 + Math.random() * 0.4);
  }

  update(ctx: BehaviorContext, dt: number): BehaviorStateId | null {
    this.t += dt;
    const p = Math.min(this.t / cfg.recoilDuration, 1);
    const decay = (1 - p) * (1 - p);

    // Damped oscillation of the head around a pulled-back rest point.
    const osc = Math.sin(this.t * 21 + this.phase) * decay * this.amp * 0.35;
    const headTarget = ctx.out.headTarget;
    headTarget.copy(ctx.input.position)
      .addScaledVector(this.back, 0.9 * decay + 0.3)
      .addScaledVector(this.side, osc);
    headTarget.y = ctx.head.pos.y * 0.85 + 0.4;

    ctx.out.stiffness = cfg.followStiffness * 1.6;
    ctx.out.damping = cfg.followDamping * 0.8; // loose => visible oscillation
    ctx.out.undulationFreq = cfg.undulationFrequency * 1.3;
    ctx.out.undulationAmp = cfg.undulationAmplitude * 0.8;
    ctx.out.coilAmount = 0.3 * decay;
    ctx.out.postureStiffness = 0.1;
    ctx.out.aimWeight = 0.5;
    ctx.out.jawOpen = 0.3 * decay; // brief open after the bite
    ctx.out.shakeAmp = 0.5 * decay * this.amp;

    if (this.t > cfg.recoilDuration) return BehaviorStateId.Retreat;
    return null;
  }

  exit(_ctx: BehaviorContext): void {}
}
