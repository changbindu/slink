import * as THREE from 'three';
import { sceneConfig } from '../config/sceneConfig';
import type { MotionDirective } from '../behavior/BehaviorController';

/**
 * Spring-damper head control with inertia.
 * The head is never teleported to the target: a stiffness/damped spring
 * drives it, and behavior states reshape the spring + target each frame.
 * Produces the pinned position for body particle 0 each fixed step.
 */
export class HeadController {
  readonly pos = new THREE.Vector3(0, 0.65, 0);
  readonly vel = new THREE.Vector3();

  /** Effective position including recoil shake (drives visuals + body pin). */
  readonly effectivePos = new THREE.Vector3();

  private directive: MotionDirective | null = null;
  private shakePhase = Math.random() * Math.PI * 2;
  private tmp = new THREE.Vector3();

  setDirective(d: MotionDirective): void {
    this.directive = d;
  }

  /** One fixed simulation step. */
  step(h: number, now: number): void {
    const d = this.directive;
    if (!d) return;
    const k = d.stiffness;
    const c = d.damping;

    // a = k(T - H) - cV
    this.tmp.subVectors(d.headTarget, this.pos).multiplyScalar(k);
    this.tmp.addScaledVector(this.vel, -c);
    this.vel.addScaledVector(this.tmp, h);
    this.pos.addScaledVector(this.vel, h);

    // Hard safety clamps: never under the floor or out of the arena.
    const minY = 0.4;
    if (this.pos.y < minY) {
      this.pos.y = minY;
      if (this.vel.y < 0) this.vel.y *= -0.3;
    }
    const rad = Math.hypot(this.pos.x, this.pos.z);
    const maxR = sceneConfig.arenaRadius;
    if (rad > maxR) {
      const kk = maxR / rad;
      this.pos.x *= kk;
      this.pos.z *= kk;
    }

    // Recoil shake: a decaying lateral vibration added on top of the spring.
    this.effectivePos.copy(this.pos);
    if (d.shakeAmp > 0.001) {
      this.shakePhase += h * 46;
      this.tmp.set(-this.vel.z, 0, this.vel.x);
      if (this.tmp.lengthSq() < 1e-6) this.tmp.set(0, 0, 1);
      this.tmp.normalize().multiplyScalar(Math.sin(this.shakePhase) * d.shakeAmp * 0.12);
      this.effectivePos.add(this.tmp);
      void now;
    }
  }
}
