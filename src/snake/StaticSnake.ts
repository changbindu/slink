import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { noise1 } from '../utils/Noise';

declare global {
  interface Window {
    __slinkStaticReady?: boolean;
    __slinkStaticBounds?: { x: number; y: number; z: number };
    __slinkStaticFocus?: { x: number; y: number; z: number };
    __slinkStaticScreenBounds?: { left: number; top: number; right: number; bottom: number };
    __slinkBokehFocusDistance?: number;
    __slinkRigReady?: boolean;
    __slinkHeadWorld?: { x: number; y: number; z: number };
  }
}

interface RigBone {
  bone: THREE.Bone;
  restQuat: THREE.Quaternion;
  restScale: THREE.Vector3;
  localUp: THREE.Vector3;
  localBend: THREE.Vector3;
}

interface SnakeRig {
  body: RigBone[];
  head: RigBone | null;
  jaw: RigBone | null;
  tongue: RigBone | null;
  rootIndex: number;
  headRestWorld: THREE.Vector3;
  focusBase: THREE.Vector3;
}

/**
 * Loads and frames the authored static rattlesnake asset.
 * The GLB owns its materials; a dark scale material is used only if a mesh
 * arrives without a material assignment.
 */
export class StaticSnake {
  readonly focusPoint = new THREE.Vector3();
  private readonly framingCenter = new THREE.Vector3();
  readonly root = new THREE.Group();
  readonly bounds = new THREE.Box3();
  private samplePoints: THREE.Vector3[] = [];
  private rig: SnakeRig | null = null;
  private readonly tempHead = new THREE.Vector3();
  private readonly tempDelta = new THREE.Vector3();
  private readonly tempQuatA = new THREE.Quaternion();
  private readonly tempQuatB = new THREE.Quaternion();
  private readonly tempQuatDelta = new THREE.Quaternion();

  private readonly camera: THREE.PerspectiveCamera;
  private readonly fallbackMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x151820,
    roughness: 0.42,
    metalness: 0.02,
    clearcoat: 0.12,
    clearcoatRoughness: 0.3,
  });

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    onReady: () => void,
    onError: (error: Error) => void,
  ) {
    this.camera = camera;
    window.__slinkStaticReady = false;
    window.__slinkStaticBounds = undefined;
    window.__slinkStaticFocus = undefined;
    window.__slinkStaticScreenBounds = undefined;

    new GLTFLoader().load(
      new URL('../assets/models/staticRattlesnake.glb', import.meta.url).href,
      (gltf) => {
        this.root.add(gltf.scene);
        this.root.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const hasMaterial = Array.isArray(mesh.material)
            ? mesh.material.length > 0
            : Boolean(mesh.material);
          if (!hasMaterial) mesh.material = this.fallbackMaterial;
        });

        scene.add(this.root);
        this.centerOnGround();
        this.setupRig();
        this.fitCamera();
        window.__slinkStaticReady = true;
        window.__slinkStaticBounds = {
          x: this.bounds.max.x - this.bounds.min.x,
          y: this.bounds.max.y - this.bounds.min.y,
          z: this.bounds.max.z - this.bounds.min.z,
        };
        window.__slinkStaticFocus = {
          x: this.focusPoint.x,
          y: this.focusPoint.y,
          z: this.focusPoint.z,
        };
        onReady();
      },
      undefined,
      (cause) => {
        const error = cause instanceof Error ? cause : new Error(String(cause));
        const status = document.getElementById('load-error');
        if (status) status.textContent = 'Could not load snake model';
        console.error('Failed to load static rattlesnake GLB', error);
        onError(error);
      },
    );

    window.addEventListener('resize', () => this.fitCamera());
  }

  private measure(): void {
    this.root.updateWorldMatrix(true, true);
    this.bounds.setFromObject(this.root);
  }

  private centerOnGround(): void {
    this.measure();
    const center = this.bounds.getCenter(new THREE.Vector3());
    this.root.position.x -= center.x;
    this.root.position.y -= this.bounds.min.y;
    this.root.position.z -= center.z;
    this.measure();
    this.collectSamplePoints();
    const head = this.root.getObjectByName('SnakeHead');
    if (head) {
      new THREE.Box3().setFromObject(head).getCenter(this.focusPoint);
    } else {
      const leftEye = this.root.getObjectByName('EyeL');
      const rightEye = this.root.getObjectByName('EyeR');
      if (leftEye && rightEye) {
        const leftCenter = new THREE.Box3().setFromObject(leftEye).getCenter(new THREE.Vector3());
        const rightCenter = new THREE.Box3().setFromObject(rightEye).getCenter(new THREE.Vector3());
        this.focusPoint.copy(leftCenter).add(rightCenter).multiplyScalar(0.5);
      }
    }
  }

  private setupRig(): void {
    this.root.updateMatrixWorld(true);
    const bones: THREE.Bone[] = [];
    this.root.traverse((object) => {
      if ((object as THREE.Bone).isBone) bones.push(object as THREE.Bone);
    });
    const bodyEntries: Array<{ index: number; bone: THREE.Bone }> = [];
    for (const bone of bones) {
      const match = /^RigBody_(\d+)$/.exec(bone.name);
      if (match) bodyEntries.push({ index: Number(match[1]), bone });
    }
    bodyEntries.sort((a, b) => a.index - b.index);
    const headBone = bones.find((bone) => bone.name === 'RigHead') ?? null;
    const jawBone = bones.find((bone) => bone.name === 'RigJaw') ?? null;
    const tongueBone = bones.find((bone) => bone.name === 'RigTongue') ?? null;
    if (bodyEntries.length === 0 || !headBone) {
      console.warn('Snake rig bones were not found in GLB');
      window.__slinkRigReady = false;
      return;
    }

    const upWorld = new THREE.Vector3(0, 1, 0);
    const makeRigBone = (bone: THREE.Bone): RigBone => {
      const worldQuat = new THREE.Quaternion();
      bone.getWorldQuaternion(worldQuat);
      const inverseWorld = worldQuat.clone().invert();
      const boneDir = new THREE.Vector3(0, 1, 0).applyQuaternion(worldQuat).normalize();
      const bendWorld = new THREE.Vector3().crossVectors(boneDir, upWorld);
      if (bendWorld.lengthSq() < 0.04) bendWorld.set(0, 0, 1);
      bendWorld.normalize();
      return {
        bone,
        restQuat: bone.quaternion.clone(),
        restScale: bone.scale.clone(),
        localUp: upWorld.clone().applyQuaternion(inverseWorld).normalize(),
        localBend: bendWorld.clone().applyQuaternion(inverseWorld).normalize(),
      };
    };

    this.rig = {
      body: bodyEntries.map((entry) => makeRigBone(entry.bone)),
      head: makeRigBone(headBone),
      jaw: jawBone ? makeRigBone(jawBone) : null,
      tongue: tongueBone ? makeRigBone(tongueBone) : null,
      rootIndex: Math.floor(bodyEntries.length / 2),
      headRestWorld: headBone.getWorldPosition(new THREE.Vector3()),
      focusBase: this.focusPoint.clone(),
    };
    window.__slinkRigReady = true;
  }

  private applyBoneDelta(data: RigBone, upAngle: number, bendAngle: number): void {
    this.tempQuatA.setFromAxisAngle(data.localUp, upAngle);
    this.tempQuatB.setFromAxisAngle(data.localBend, bendAngle);
    this.tempQuatDelta.copy(this.tempQuatA).multiply(this.tempQuatB);
    data.bone.quaternion.copy(data.restQuat).multiply(this.tempQuatDelta);
  }

  private tongueExtension(time: number): number {
    const period = 5.1;
    const cycle = Math.floor(time / period);
    const start = 0.8 + 0.7 * (0.5 + 0.5 * noise1(cycle * 2.3 + 1.7));
    const local = time - cycle * period - start;
    if (local < 0 || local > 1.35) return 0;
    if (local < 0.16) {
      const x = local / 0.16;
      return x * x * (3 - 2 * x);
    }
    if (local < 0.85) return 1;
    const x = (local - 0.85) / 0.5;
    return 1 - x * x * (3 - 2 * x);
  }

  /** Advance the autonomous skeletal motion (no pointer input involved). */
  update(now: number): void {
    const rig = this.rig;
    if (!rig) return;
    const time = now;

    for (let i = 0; i < rig.body.length; i++) {
      const rel = i - rig.rootIndex;
      if (rel === 0) {
        this.applyBoneDelta(rig.body[i], 0, 0);
        continue;
      }
      const reach = Math.min(1, Math.abs(rel) / 5);
      const envelope = 0.32 + 0.68 * reach;
      const yaw = envelope * (
        0.013 * Math.sin(time * 0.92 - i * 0.41) +
        0.005 * noise1(time * 0.31 + i * 0.57)
      );
      const bend = envelope * (
        0.0055 * Math.sin(time * 0.63 - i * 0.27 + 1.2) +
        0.0025 * noise1(time * 0.25 + i * 1.33 + 4.0)
      );
      this.applyBoneDelta(rig.body[i], yaw, bend);
    }

    if (rig.head) {
      const yaw =
        0.055 * Math.sin(time * 0.33) +
        0.022 * noise1(time * 0.19 + 2.1) +
        0.010 * Math.sin(time * 0.71 + 1.4);
      const bend =
        0.032 * Math.sin(time * 0.47 + 0.8) +
        0.016 * noise1(time * 0.23 + 6.2);
      this.applyBoneDelta(rig.head, yaw, bend);
    }

    const tongueExt = this.tongueExtension(time);
    if (rig.jaw) {
      const jaw =
        0.020 * Math.sin(time * 0.76 + 0.6) +
        0.011 * noise1(time * 0.34 + 3.4) +
        0.016 * tongueExt;
      this.applyBoneDelta(rig.jaw, 0, jaw);
    }

    if (rig.tongue) {
      const scale = 0.08 + 0.92 * tongueExt;
      rig.tongue.bone.scale.set(
        rig.tongue.restScale.x,
        rig.tongue.restScale.y * scale,
        rig.tongue.restScale.z,
      );
      const wiggleYaw = 0.09 * Math.sin(time * 16.0) * tongueExt;
      const wiggleBend = 0.055 * Math.sin(time * 12.5 + 1.0) * tongueExt;
      this.applyBoneDelta(rig.tongue, wiggleYaw, wiggleBend);
    }

    // Keep the depth-of-field focus attached to the gently moving head.
    if (rig.head) {
      this.root.updateMatrixWorld(true);
      rig.head.bone.getWorldPosition(this.tempHead);
      this.tempDelta.subVectors(this.tempHead, rig.headRestWorld);
      this.focusPoint.copy(rig.focusBase).add(this.tempDelta);
      window.__slinkHeadWorld = {
        x: this.tempHead.x,
        y: this.tempHead.y,
        z: this.tempHead.z,
      };
    }
  }

  /** Reframe the whole static model on resize, including narrow portrait screens. */
  fitCamera(): void {
    if (this.root.children.length === 0) return;
    this.measure();
    const size = this.bounds.getSize(new THREE.Vector3());
    const center = this.bounds.getCenter(this.framingCenter);
    const elevation = THREE.MathUtils.degToRad(16);
    const yaw = THREE.MathUtils.degToRad(30);
    const viewDir = new THREE.Vector3(
      Math.sin(yaw) * Math.cos(elevation),
      Math.sin(elevation),
      Math.cos(yaw) * Math.cos(elevation),
    );
    const lookTarget = center.clone();
    let distance = Math.max(1, size.length() * 1.3);
    const viewWidth = window.innerWidth || 1;
    const viewHeight = window.innerHeight || 1;
    const desiredWidth = viewWidth * 0.9;
    const desiredHeight = viewHeight * 0.9;

    for (let iteration = 0; iteration < 6; iteration++) {
      this.placeCamera(lookTarget, viewDir, distance, size.length());
      const projected = this.projectBounds();
      const spanX = Math.max(projected.right - projected.left, 1);
      const spanY = Math.max(projected.bottom - projected.top, 1);
      const scale = Math.max(spanX / desiredWidth, spanY / desiredHeight);
      distance = Math.max(0.05, distance * scale);

      const centerX = (projected.left + projected.right) * 0.5;
      const centerY = (projected.top + projected.bottom) * 0.5;
      const worldPerPixel =
        (2 * distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) * 0.5)) / viewHeight;
      const camRight = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
      const camUp = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
      lookTarget.addScaledVector(camRight, (centerX - viewWidth * 0.5) * worldPerPixel);
      lookTarget.addScaledVector(camUp, -(centerY - viewHeight * 0.5) * worldPerPixel);
    }

    this.placeCamera(lookTarget, viewDir, distance, size.length());
    window.__slinkStaticScreenBounds = this.projectBounds();
  }

  private placeCamera(
    lookTarget: THREE.Vector3,
    viewDir: THREE.Vector3,
    distance: number,
    sceneSize: number,
  ): void {
    this.camera.position.copy(lookTarget).addScaledVector(viewDir, distance);
    this.camera.near = Math.max(0.02, distance / 300);
    this.camera.far = distance * 5 + sceneSize * 2;
    this.camera.lookAt(lookTarget);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
  }

  private collectSamplePoints(): void {
    this.samplePoints.length = 0;
    this.root.updateWorldMatrix(true, true);
    const world = new THREE.Vector3();
    this.root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
      const positions = mesh.geometry.attributes.position;
      const stride = Math.max(1, Math.floor(positions.count / 2500));
      for (let i = 0; i < positions.count; i += stride) {
        world.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
        this.samplePoints.push(world.clone());
      }
    });
  }

  private projectBounds(): { left: number; top: number; right: number; bottom: number } {
    const point = new THREE.Vector3();
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;

    const include = (source: THREE.Vector3) => {
      point.copy(source).project(this.camera);
      const sx = (point.x + 1) * 0.5 * window.innerWidth;
      const sy = (1 - point.y) * 0.5 * window.innerHeight;
      left = Math.min(left, sx);
      top = Math.min(top, sy);
      right = Math.max(right, sx);
      bottom = Math.max(bottom, sy);
    };

    if (this.samplePoints.length > 0) {
      for (const sample of this.samplePoints) include(sample);
    } else {
      const min = this.bounds.min;
      const max = this.bounds.max;
      for (const x of [min.x, max.x]) {
        for (const y of [min.y, max.y]) {
          for (const z of [min.z, max.z]) {
            include(point.set(x, y, z));
          }
        }
      }
    }

    return { left, top, right, bottom };
  }
}
