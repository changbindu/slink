import * as THREE from 'three';
import { sceneConfig } from '../config/sceneConfig';

/**
 * Studio macro lighting: big soft key, warm fill, cold rim — highlighting
 * the body curvature and the glazed plastic specular.
 */
export class LightingSetup {
  readonly keyLight: THREE.DirectionalLight;

  constructor(scene: THREE.Scene) {
    // Large soft key light (shadow-casting).
    this.keyLight = new THREE.DirectionalLight(0xfff2dd, 2.2);
    this.keyLight.position.set(4.5, 9.0, 5.0);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 30;
    this.keyLight.shadow.camera.left = -10;
    this.keyLight.shadow.camera.right = 10;
    this.keyLight.shadow.camera.top = 10;
    this.keyLight.shadow.camera.bottom = -10;
    this.keyLight.shadow.bias = -0.0002;
    this.keyLight.shadow.normalBias = 0.04;
    this.keyLight.shadow.radius = 6;
    scene.add(this.keyLight);

    // Warm fill from below-left, lifting the dark side.
    const fill = new THREE.DirectionalLight(0xffb35c, 0.42);
    fill.position.set(-5.5, 2.4, 2.0);
    scene.add(fill);

    // Cool rim light from behind for the cinematic edge.
    const rim = new THREE.DirectionalLight(0x6f8cff, 0.48);
    rim.position.set(-2.5, 5.5, -7.0);
    scene.add(rim);

    // Soft ambient bounce so shadows are never crushed.
    scene.add(new THREE.AmbientLight(0x3a2f28, 0.7));

    void sceneConfig;
  }
}
