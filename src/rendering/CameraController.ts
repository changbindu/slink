import * as THREE from 'three';
import { sceneConfig } from '../config/sceneConfig';
import { dampVec } from '../utils/MathUtils';

/**
 * Macro camera with a smoothed focus point that follows the snake's head.
 */
export class CameraController {
  readonly camera: THREE.PerspectiveCamera;
  private focus = new THREE.Vector3(0, 0.8, 0);
  private basePosition = new THREE.Vector3(...sceneConfig.cameraPosition);
  private driftPhase = Math.random() * 100;
  private viewDirection = new THREE.Vector3();
  private focusDelta = new THREE.Vector3();

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  get focusPoint(): THREE.Vector3 {
    return this.focus;
  }

  update(dt: number, now: number, headPos: THREE.Vector3, strikeActive: boolean): void {
    dampVec(this.focus, headPos, 3.2, dt);

    // Gentle handheld drift so the frame never feels frozen.
    const dx = Math.sin(now * 0.13 + this.driftPhase) * 0.35;
    const dy = Math.sin(now * 0.09 + this.driftPhase * 2.0) * 0.18;
    this.camera.position.set(
      this.basePosition.x + dx,
      this.basePosition.y + dy,
      this.basePosition.z,
    );

    // Tiny punch-in while striking.
    if (strikeActive) {
      this.camera.position.multiplyScalar(0.985);
    }

    this.camera.lookAt(this.focus);
  }

  /** Camera-space depth required by the bokeh shader's focus uniform. */
  get focusDistance(): number {
    this.camera.getWorldDirection(this.viewDirection);
    this.focusDelta.subVectors(this.focus, this.camera.position);
    return Math.max(0.1, this.focusDelta.dot(this.viewDirection));
  }
}
