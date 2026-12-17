import * as THREE from 'three';
import { snakeConfig } from '../config/snakeConfig';
import type { InputManager } from '../core/InputManager';
import { BehaviorController } from '../behavior/BehaviorController';
import { BehaviorStateId } from '../behavior/BehaviorState';
import { SnakeDynamics } from './SnakeDynamics';
import { SnakeBody } from './SnakeBody';
import { SnakeHead } from './SnakeHead';
import { HeadController } from './HeadController';
import { HeadAim } from './HeadAim';
import type { MaterialFactory } from '../rendering/MaterialFactory';

/**
 * Top-level snake: wires behavior -> head control -> body dynamics ->
 * rendering. Simulation runs on a fixed step; geometry and visuals
 * rebuild once per rendered frame.
 */
export class Snake {
  readonly head: SnakeHead;
  readonly body: SnakeBody;
  readonly behavior: BehaviorController;
  readonly headCtl = new HeadController();
  readonly headPos = new THREE.Vector3();

  private dynamics = new SnakeDynamics();
  private aim = new HeadAim();
  private sideDir = new THREE.Vector3();
  private simNow = 0;
  private frameDt = 0.016;
  private frameNow = 0;

  constructor(scene: THREE.Scene, mats: MaterialFactory, input: InputManager) {
    this.behavior = new BehaviorController(input);
    this.headCtl.setDirective(this.behavior.directive);
    this.body = new SnakeBody(mats);
    this.head = new SnakeHead(mats);

    scene.add(this.body.mesh);
    scene.add(this.head.group);

    // Place the visual head on the initial pose.
    this.headCtl.pos.set(0, 0.65, 0);
    this.headCtl.effectivePos.copy(this.headCtl.pos);
    this.head.group.position.copy(this.headCtl.pos);
    this.headPos.copy(this.headCtl.pos);
  }

  /** Per rendered frame, BEFORE fixed steps drain. */
  frameUpdate(dt: number, now: number): void {
    this.frameDt = dt;
    this.frameNow = now;
    this.behavior.update(dt, now);
  }

  /** One fixed simulation step (called by TimeManager). */
  fixedStep(h: number): void {
    this.simNow += h;
    this.headCtl.step(h, this.simNow);
    this.dynamics.step(h, this.behavior.directive, this.headCtl.effectivePos);
  }

  /** Per rendered frame, AFTER fixed steps drain. */
  postFrame(): void {
    const nodes = this.dynamics.body.pos;
    const directive = this.behavior.directive;
    const inputTarget = this.behavior.target;
    const mouseValid = inputTarget.valid;
    const mousePos = inputTarget.position;

    // Lateral (side) direction from the neck heading, used for posture + wave.
    this.sideDir.set(nodes[0].z - nodes[5].z, 0, -(nodes[0].x - nodes[5].x));
    if (this.sideDir.lengthSq() < 1e-8) this.sideDir.set(0, 0, 1);
    this.sideDir.normalize();
    this.dynamics.setSide(this.sideDir);

    // Head orientation.
    this.aim.update(nodes, this.headCtl.vel, directive, mousePos, mouseValid);

    // Visual head.
    this.head.group.position.copy(this.headCtl.effectivePos);
    this.headPos.copy(this.headCtl.effectivePos);
    this.head.update(
      this.aim.quaternion,
      directive.jawOpen,
      mouseValid ? mousePos : null,
      this.frameDt,
    );
    if (this.behavior.consumeTongueRequest()) {
      this.head.tongue.trigger();
    }
    this.head.tongue.update(this.frameDt, this.frameNow);

    // Body mesh.
    this.body.update(nodes);

    // Sync FSM's perception of the physical head.
    this.behavior.syncHead(this.headCtl.pos, this.headCtl.vel);
  }

  get isStriking(): boolean {
    return this.behavior.stateId === BehaviorStateId.Strike;
  }

  get nodeCount(): number {
    return snakeConfig.nodeCount;
  }
}
