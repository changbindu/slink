import * as THREE from 'three';
import type { MotionDirective } from '../behavior/BehaviorController';

/**
 * Procedural head orientation. Blends the neck direction (where the body
 * actually is), the travel direction and an aim component toward the
 * mouse target, weighted by the behavior's aim weight.
 */
const ZERO = new THREE.Vector3(0, 0, 0);

export class HeadAim {
  private neckDir = new THREE.Vector3();
  private aimDir = new THREE.Vector3();
  private travelDir = new THREE.Vector3();
  private forward = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private mat = new THREE.Matrix4();
  readonly quaternion = new THREE.Quaternion();

  update(
    nodes: THREE.Vector3[],
    headVel: THREE.Vector3,
    directive: MotionDirective,
    mouseTarget: THREE.Vector3,
    mouseValid: boolean,
  ): void {
    // Where the neck is pointing (inertial, delayed by the body sim).
    this.neckDir.subVectors(nodes[0], nodes[Math.min(6, nodes.length - 1)]);
    if (this.neckDir.lengthSq() < 1e-8) this.neckDir.set(0, 0, 1);
    this.neckDir.normalize();

    // Travel direction.
    const speed = headVel.length();
    if (speed > 0.15) {
      this.travelDir.copy(headVel).normalize();
    } else {
      this.travelDir.copy(this.neckDir);
    }

    // Aim direction.
    if (mouseValid) {
      this.aimDir.subVectors(mouseTarget, nodes[0]);
      if (this.aimDir.lengthSq() < 1e-8) this.aimDir.copy(this.neckDir);
      this.aimDir.normalize();
    } else {
      this.aimDir.copy(this.neckDir);
    }

    // Blend: neck inertia dominates, aim follows the behavior weight.
    this.forward.copy(this.neckDir)
      .lerp(this.travelDir, Math.min(speed * 0.12, 0.35))
      .lerp(this.aimDir, directive.aimWeight * 0.6);
    if (this.forward.lengthSq() < 1e-8) this.forward.set(0, 0, 1);
    this.forward.normalize();

    this.mat.lookAt(ZERO, this.forward, this.up);
    this.quaternion.setFromRotationMatrix(this.mat);
  }
}
