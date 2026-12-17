import { behaviorConfig as cfg } from '../config/behaviorConfig';
import { noise1 } from '../utils/Noise';
import { BehaviorStateId, type Behavior, type BehaviorContext } from './BehaviorState';

/** Default state: smooth autonomous wandering with constant gentle undulation. */
export class CruiseBehavior implements Behavior {
  readonly id = BehaviorStateId.Cruise;

  private wanderAngle = Math.random() * Math.PI * 2;
  private wanderPhase = Math.random() * 100;
  private tongueTimer = cfg.tongueFlickInterval * 0.5;

  enter(_ctx: BehaviorContext): void {
    this.wanderPhase += 13.7;
  }

  update(ctx: BehaviorContext, dt: number): BehaviorStateId | null {
    // Wander along a smooth noise-driven heading, never random per frame.
    this.wanderPhase += dt * 0.24;
    this.wanderAngle += noise1(this.wanderPhase * 2.1) * dt * 0.9;

    const radius = cfg.wanderRadius * (0.75 + 0.25 * Math.sin(this.wanderPhase * 0.53));
    const hx = Math.cos(this.wanderAngle) * radius;
    const hz = Math.sin(this.wanderAngle) * radius;
    const hy = 0.55 + 0.18 * Math.sin(this.wanderPhase * 1.7);
    ctx.out.headTarget.set(hx, hy, hz);

    ctx.out.stiffness = cfg.followStiffness * 0.55;
    ctx.out.damping = cfg.followDamping * 0.9;
    ctx.out.undulationFreq = cfg.undulationFrequency;
    ctx.out.undulationAmp = cfg.undulationAmplitude;
    ctx.out.coilAmount = 0;
    ctx.out.postureStiffness = 0.05;
    ctx.out.aimWeight = 0.12; // eyes may glance at the mouse, body keeps its own agenda

    // Occasional tongue flick.
    this.tongueTimer -= dt;
    if (this.tongueTimer <= 0) {
      this.tongueTimer = cfg.tongueFlickInterval + Math.random() * cfg.tongueFlickJitter;
      ctx.requestTongue();
    }

    if (ctx.input.valid && ctx.distToTarget() < cfg.trackingRadius) {
      return BehaviorStateId.Track;
    }
    return null;
  }

  exit(_ctx: BehaviorContext): void {}
}
