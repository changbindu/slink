import * as THREE from 'three';
import { sceneConfig } from '../config/sceneConfig';
import { clamp } from '../utils/MathUtils';
export interface MouseTarget {
  /** Mapped world position on the interaction plane. */
  position: THREE.Vector3;
  /** Smoothed velocity (world units/s). */
  speed: number;
  /** True while the pointer is inside the page. */
  valid: boolean;
  /** Seconds since the target last moved. */
  stillTime: number;
}

/**
 * Maps pointer screen coordinates to a 3D target on a virtual interaction
 * plane that faces the camera and passes near the snake's world region.
 */
export class InputManager {
  readonly target: MouseTarget = {
    position: new THREE.Vector3(0, 0.8, 0),
    speed: 0,
    valid: false,
    stillTime: 999,
  };

  private ndc = new THREE.Vector2(0, 0);
  private hasPointer = false;
  private raycaster = new THREE.Raycaster();
  private plane = new THREE.Plane();
  private planePoint = new THREE.Vector3();
  private hit = new THREE.Vector3();
  private prevHit = new THREE.Vector3();
  private rawSpeed = 0;
  private camera: THREE.PerspectiveCamera;

  /** Height of the interaction plane point (keeps targets near the snake). */
  planeHeight = 0.85;

  constructor(element: HTMLElement, camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    element.addEventListener('pointermove', (e) => {
      this.ndc.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.ndc.y = -(e.clientY / window.innerHeight) * 2 + 1;
      this.hasPointer = true;
    });
    element.addEventListener('pointerleave', () => {
      this.hasPointer = false;
    });
    window.addEventListener('blur', () => {
      this.hasPointer = false;
    });
    window.addEventListener('pointerout', (e) => {
      if (!e.relatedTarget) this.hasPointer = false;
    });
  }

  update(dt: number): void {
    const prevValid = this.target.valid;
    this.target.valid = this.hasPointer;

    if (!this.hasPointer) {
      this.target.speed = 0;
      return;
    }

    // Interaction plane: faces the camera, passes through (0, planeHeight, 0).
    const camDir = this.camera.getWorldDirection(new THREE.Vector3());
    this.plane.setFromNormalAndCoplanarPoint(camDir, this.planePoint.set(0, this.planeHeight, 0));

    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hitPoint = this.raycaster.ray.intersectPlane(this.plane, this.hit);
    if (!hitPoint) {
      this.target.valid = false;
      return;
    }

    // Keep the target inside the arena and above the ground.
    const r = Math.hypot(this.hit.x, this.hit.z);
    const maxR = sceneConfig.arenaRadius * 0.92;
    if (r > maxR) {
      const k = maxR / r;
      this.hit.x *= k;
      this.hit.z *= k;
    }
    this.hit.y = clamp(this.hit.y, 0.3, 3.4);

    if (prevValid) {
      const d = this.hit.distanceTo(this.prevHit);
      this.rawSpeed = d / Math.max(dt, 1e-4);
    }
    this.prevHit.copy(this.hit);
    this.target.position.lerp(this.hit, 1 - Math.exp(-22 * dt));
    this.target.speed += (this.rawSpeed - this.target.speed) * (1 - Math.exp(-8 * dt));
    this.target.stillTime = this.rawSpeed < 0.15 ? this.target.stillTime + dt : 0;
  }
}
