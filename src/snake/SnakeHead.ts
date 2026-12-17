import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { MaterialFactory } from '../rendering/MaterialFactory';
import { TongueController } from './TongueController';

/**
 * Procedural glazed-toy snake head. Forward axis is +Z.
 * All parts are individually transformable for eye tracking, jaw
 * articulation and tongue flicks. (A Blender GLB head can replace this
 * rig later; the update() contract stays the same.)
 */
export class SnakeHead {
  readonly group = new THREE.Group();
  readonly tongue: TongueController;

  private jawPivot = new THREE.Group();
  private eyeL = new THREE.Group();
  private eyeR = new THREE.Group();
  private lookTargetLocal = new THREE.Vector3();
  private eyeYaw = 0;
  private eyePitch = 0;

  constructor(private mats: MaterialFactory) {
    const headMat = mats.headMaterial;
    const jawMat = mats.jawMaterial;

    // Skull: elongated glossy capsule-ish dome.
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.5, 28, 22), headMat);
    skull.scale.set(0.85, 0.72, 1.35);
    skull.position.set(0, 0.06, 0.12);
    skull.castShadow = true;
    this.group.add(skull);

    // Snout.
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.3, 22, 18), headMat);
    snout.scale.set(0.82, 0.6, 1.15);
    snout.position.set(0, -0.02, 0.62);
    snout.castShadow = true;
    this.group.add(snout);

    // Brow ridges (subtle, cute plastic look).
    const browGeo = new THREE.SphereGeometry(0.11, 14, 12);
    const browL = new THREE.Mesh(browGeo, headMat);
    browL.scale.set(1, 0.5, 1.4);
    browL.position.set(-0.24, 0.3, 0.4);
    const browR = new THREE.Mesh(browGeo, headMat);
    browR.scale.copy(browL.scale);
    browR.position.set(0.24, 0.3, 0.4);
    this.group.add(browL, browR);

    // Lower jaw on a hinge.
    this.jawPivot.position.set(0, -0.16, 0.05);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.42, 22, 16), jawMat);
    jaw.scale.set(0.74, 0.38, 1.2);
    jaw.position.set(0, -0.05, 0.38);
    jaw.castShadow = true;
    this.jawPivot.add(jaw);
    this.group.add(this.jawPivot);

    // Eyes: glossy dark spheres + baked glints, each on its own gimbal.
    const eyeGeo = new THREE.SphereGeometry(0.15, 20, 16);
    const glintGeo = new THREE.SphereGeometry(0.045, 10, 8);
    for (const side of [-1, 1]) {
      const eye = side < 0 ? this.eyeL : this.eyeR;
      const ball = new THREE.Mesh(eyeGeo, mats.eyeMaterial);
      const glint = new THREE.Mesh(glintGeo, mats.glintMaterial);
      glint.position.set(0.06, 0.06, 0.12);
      eye.add(ball, glint);
      eye.position.set(side * 0.3, 0.2, 0.34);
      this.group.add(eye);
    }

    // Tongue at the front of the mouth.
    this.tongue = new TongueController(mats.tongueMaterial);
    this.tongue.group.position.set(0, -0.1, 0.72);
    this.group.add(this.tongue.group);

    // Replace the procedural fallback with the Blender-made serpent head.
    this.loadGLB(new URL('../assets/models/snakeHead.glb', import.meta.url).href);
  }

  private loadGLB(url: string): void {
    new GLTFLoader().load(url, (gltf) => {
      const root = gltf.scene;

      // Assign our glazed-serpent materials by part name.
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = true;
        if (o.name === 'Jaw') {
          mesh.material = this.mats.jawMaterial;
        } else if (o.name === 'EyeL' || o.name === 'EyeR') {
          mesh.material = this.mats.eyeMaterial;
        } else {
          mesh.material = this.mats.headMaterial;
        }
      });

      // Snake head modeled at ~2 units length; widen past the neck (V-shape).
      root.scale.setScalar(0.85);
      root.position.z = -0.14; // skull rear wraps over the neck fold

      // Swap visuals: keep only the tongue from the procedural rig.
      for (const child of [...this.group.children]) {
        if (child !== this.tongue.group) this.group.remove(child);
      }
      this.group.add(root);

      // Rebind rig references to the GLB nodes.
      const jaw = root.getObjectByName('Jaw');
      if (jaw) this.jawPivot = jaw as unknown as THREE.Group;
      const eyeL = root.getObjectByName('EyeL');
      const eyeR = root.getObjectByName('EyeR');
      if (eyeL) this.eyeL = eyeL as unknown as THREE.Group;
      if (eyeR) this.eyeR = eyeR as unknown as THREE.Group;

      // Vertical slit pupils + small glints (local +Z = forward).
      const glintGeo = new THREE.SphereGeometry(0.03, 10, 8);
      const pupilGeo = new THREE.CircleGeometry(0.17, 20);
      for (const eye of [this.eyeL, this.eyeR]) {
        const pupil = new THREE.Mesh(pupilGeo, this.mats.pupilMaterial);
        pupil.scale.set(0.36, 1.2, 1);
        pupil.position.set(0, 0, 0.2);
        const glint = new THREE.Mesh(glintGeo, this.mats.glintMaterial);
        glint.position.set(0.08, 0.1, 0.21);
        eye.add(pupil, glint);
      }

      // Move the tongue to the GLB snout tip.
      this.tongue.group.position.set(0, -0.12, 0.85);
    });
  }

  /**
   * Per-frame update.
   * @param headQuat world orientation of the head
   * @param jawOpen 0..1
   * @param lookTargetWorld world point the eyes track (may be null)
   * @param dt frame delta
   */
  update(headQuat: THREE.Quaternion, jawOpen: number, lookTargetWorld: THREE.Vector3 | null, dt: number): void {
    this.group.quaternion.copy(headQuat);

    // Jaw hinge.
    this.jawPivot.rotation.x = jawOpen * 0.55;

    // Eye tracking: rotate both eyes toward the target, clamped.
    let desiredYaw = 0;
    let desiredPitch = 0;
    if (lookTargetWorld) {
      this.lookTargetLocal.copy(lookTargetWorld);
      this.group.worldToLocal(this.lookTargetLocal);
      const dx = this.lookTargetLocal.x;
      const dy = this.lookTargetLocal.y - 0.2;
      const dz = this.lookTargetLocal.z - 0.34;
      desiredYaw = Math.atan2(dx, Math.max(Math.abs(dz), 0.2) * Math.sign(dz || 1));
      desiredPitch = Math.atan2(dy, Math.max(Math.hypot(dx, dz), 0.3));
      desiredYaw = THREE.MathUtils.clamp(desiredYaw, -0.55, 0.55);
      desiredPitch = THREE.MathUtils.clamp(desiredPitch, -0.3, 0.35);
    }
    const lambda = 10;
    const t = 1 - Math.exp(-lambda * dt);
    this.eyeYaw += (desiredYaw - this.eyeYaw) * t;
    this.eyePitch += (desiredPitch - this.eyePitch) * t;
    this.eyeL.rotation.set(this.eyePitch, this.eyeYaw, 0);
    this.eyeR.rotation.set(this.eyePitch, this.eyeYaw, 0);
  }
}
