import * as THREE from 'three';
import { behaviorConfig as cfg } from '../config/behaviorConfig';
import type { InputManager, MouseTarget } from '../core/InputManager';
import { damp } from '../utils/MathUtils';
import {
  BehaviorStateId,
  resetRaw,
  type Behavior,
  type BehaviorContext,
  type HeadState,
  type RawDirective,
} from './BehaviorState';
import { StateMachine } from './StateMachine';
import { CruiseBehavior } from './CruiseBehavior';
import { TrackBehavior } from './TrackBehavior';
import { RaiseBehavior } from './RaiseBehavior';
import { CoilBehavior } from './CoilBehavior';
import { StrikeBehavior } from './StrikeBehavior';
import { RecoilBehavior } from './RecoilBehavior';
import { RetreatBehavior } from './RetreatBehavior';
import { RecoverBehavior } from './RecoverBehavior';

/**
 * Final blended motion directive consumed by the head controller and
 * body dynamics. All numeric fields are exponentially smoothed so state
 * transitions never pop.
 */
export interface MotionDirective extends RawDirective {}

const SMOOTH_LAMBDA = 14;
const TARGET_LAMBDA = 12;

export class BehaviorController {
  readonly directive: MotionDirective = {
    headTarget: new THREE.Vector3(0, 0.7, 0),
    stiffness: cfg.followStiffness,
    damping: cfg.followDamping,
    undulationFreq: cfg.undulationFrequency,
    undulationAmp: cfg.undulationAmplitude,
    coilAmount: 0,
    postureStiffness: 0.06,
    aimWeight: 0.1,
    jawOpen: 0,
    shakeAmp: 0,
    bendSoft: 1,
  };

  /** Incremented whenever a tongue flick is requested. */
  tongueRequests = 0;

  readonly strike: StrikeBehavior;

  private fsm = new StateMachine();
  private ctx: BehaviorContext;
  private raw: RawDirective = {
    headTarget: new THREE.Vector3(),
    stiffness: 0,
    damping: 0,
    undulationFreq: 0,
    undulationAmp: 0,
    coilAmount: 0,
    postureStiffness: 0,
    aimWeight: 0,
    jawOpen: 0,
    shakeAmp: 0,
    bendSoft: 1,
  };
  private head: HeadState = { pos: new THREE.Vector3(), vel: new THREE.Vector3() };
  private cooldownUntil = 0;
  private input: InputManager;
  private tmpAway = new THREE.Vector3();

  constructor(input: InputManager) {
    this.input = input;
    const states: Behavior[] = [
      new CruiseBehavior(),
      new TrackBehavior(),
      new RaiseBehavior(),
      new CoilBehavior(),
      new StrikeBehavior(),
      new RecoilBehavior(),
      new RetreatBehavior(),
      new RecoverBehavior(),
    ];
    for (const s of states) this.fsm.add(s);
    this.strike = states[4] as StrikeBehavior;

    const ctx: BehaviorContext = {
      input: input.target as MouseTarget,
      head: this.head,
      now: 0,
      out: this.raw,
      distToTarget: () => this.input.target.position.distanceTo(this.head.pos),
      awayFromTarget: (out) => {
        const v = this.tmpAway.subVectors(this.head.pos, this.input.target.position);
        v.y = 0;
        if (v.lengthSq() < 1e-6) v.set(1, 0, 0);
        return out.copy(v.normalize());
      },
      requestTongue: () => {
        this.tongueRequests++;
      },
      canStrike: () => this.ctxNow >= this.cooldownUntil,
      beginCooldown: () => {
        this.cooldownUntil = this.ctxNow + cfg.attackCooldown;
      },
    };
    this.ctx = ctx;
    this.ctxNow = 0;

    // Seed the initial head position so the FSM starts from a sane pose.
    this.head.pos.set(0, 0.65, 0);
    resetRaw(this.raw);
    this.fsm.init(BehaviorStateId.Cruise, ctx);
  }

  private ctxNow: number;

  get stateId(): BehaviorStateId {
    return this.fsm.id;
  }

  /** Expose the mouse target for consumers (read-only usage). */
  get target(): MouseTarget {
    return this.input.target;
  }

  /** Called every rendered frame with the frame delta. */
  update(dt: number, now: number): void {
    this.ctxNow = now;
    resetRaw(this.raw);
    this.raw.headTarget.copy(this.directive.headTarget);
    const next = this.fsm.current?.update(this.ctx, dt);
    if (next) this.fsm.transition(next, this.ctx);

    // Smooth-blend raw values into the published directive.
    const d = this.directive;
    d.headTarget.lerp(this.raw.headTarget, 1 - Math.exp(-TARGET_LAMBDA * dt));
    d.stiffness = damp(d.stiffness, this.raw.stiffness, SMOOTH_LAMBDA, dt);
    d.damping = damp(d.damping, this.raw.damping, SMOOTH_LAMBDA, dt);
    d.undulationFreq = damp(d.undulationFreq, this.raw.undulationFreq, SMOOTH_LAMBDA, dt);
    d.undulationAmp = damp(d.undulationAmp, this.raw.undulationAmp, SMOOTH_LAMBDA, dt);
    d.coilAmount = damp(d.coilAmount, this.raw.coilAmount, SMOOTH_LAMBDA, dt);
    d.postureStiffness = damp(d.postureStiffness, this.raw.postureStiffness, SMOOTH_LAMBDA, dt);
    d.aimWeight = damp(d.aimWeight, this.raw.aimWeight, SMOOTH_LAMBDA, dt);
    d.jawOpen = damp(d.jawOpen, this.raw.jawOpen, 18, dt);
    d.shakeAmp = damp(d.shakeAmp, this.raw.shakeAmp, 10, dt);
    d.bendSoft = damp(d.bendSoft, this.raw.bendSoft, 20, dt);
  }

  /** Keep the FSM's notion of the head in sync with the physical head. */
  syncHead(pos: THREE.Vector3, vel: THREE.Vector3): void {
    this.head.pos.copy(pos);
    this.head.vel.copy(vel);
  }

  consumeTongueRequest(): boolean {
    if (this.tongueRequests > 0) {
      this.tongueRequests = 0;
      return true;
    }
    return false;
  }
}
