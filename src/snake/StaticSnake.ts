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
    __slinkMotion?: { crawl: number; raise: number; coil: number; pathX: number; pathZ: number };
  }
}

interface RigBone {
  bone: THREE.Bone;
  restQuat: THREE.Quaternion;
  restScale: THREE.Vector3;
  localUp: THREE.Vector3;
  localBend: THREE.Vector3;
  restWorldMatrix: THREE.Matrix4;
  restWorldPos: THREE.Vector3;
  restWorldQuat: THREE.Quaternion;
  restDir: THREE.Vector3;
}

interface PathTable {
  x: Float32Array;
  z: Float32Array;
  length: number;
  step: number;
  count: number;
  maxRadius: number;
}

interface SnakeRig {
  body: RigBone[];
  head: RigBone;
  jaw: RigBone | null;
  tongue: RigBone | null;
  rootIndex: number;
  rootParentMatrix: THREE.Matrix4;
  restDist: number[];
  totalLength: number;
  groundY: number;
  neckElev: number[];
  headHoriz: number;
  headVert: number;
  headOffsetRest: THREE.Vector3;
  pathCrawl: PathTable;
  pathCoil: PathTable;
  pathRadius: number;
  targetPos: THREE.Vector3[];
  targetDir: THREE.Vector3[];
  targetWorld: THREE.Matrix4[];
}

function smoothWindow(t: number, start: number, end: number, fade: number): number {
  if (t <= start || t >= end) return 0;
  const smooth = (x: number) => x * x * (3 - 2 * x);
  return Math.min(
    smooth(Math.min(1, (t - start) / fade)),
    smooth(Math.min(1, (end - t) / fade)),
  );
}

function buildLoopPath(
  baseRadius: number,
  waves: number,
  amplitude: number,
  zScale: number,
  minPerimeter: number,
  centerX: number,
  centerZ: number,
): PathTable {
  const rawCount = 2048;
  const rawX = new Float32Array(rawCount + 1);
  const rawZ = new Float32Array(rawCount + 1);
  for (let i = 0; i <= rawCount; i++) {
    const theta = (i / rawCount) * Math.PI * 2;
    const r = baseRadius + amplitude * Math.cos(waves * theta);
    rawX[i] = r * Math.cos(theta);
    rawZ[i] = r * Math.sin(theta) * zScale;
  }
  let rawLength = 0;
  for (let i = 1; i <= rawCount; i++) {
    rawLength += Math.hypot(rawX[i] - rawX[i - 1], rawZ[i] - rawZ[i - 1]);
  }
  const scale = Math.max(1, minPerimeter / rawLength);
  for (let i = 0; i <= rawCount; i++) {
    rawX[i] *= scale;
    rawZ[i] *= scale;
  }
  rawLength = 0;
  const cumulative = new Float32Array(rawCount + 1);
  for (let i = 1; i <= rawCount; i++) {
    rawLength += Math.hypot(rawX[i] - rawX[i - 1], rawZ[i] - rawZ[i - 1]);
    cumulative[i] = rawLength;
  }

  const count = 1024;
  const x = new Float32Array(count);
  const z = new Float32Array(count);
  let maxRadius = 0;
  let cursor = 0;
  for (let j = 0; j < count; j++) {
    const target = (j / count) * rawLength;
    while (cursor < rawCount - 1 && cumulative[cursor + 1] < target) cursor++;
    const span = cumulative[cursor + 1] - cumulative[cursor];
    const f = span > 1e-8 ? (target - cumulative[cursor]) / span : 0;
    const px = rawX[cursor] + (rawX[cursor + 1] - rawX[cursor]) * f;
    const pz = rawZ[cursor] + (rawZ[cursor + 1] - rawZ[cursor]) * f;
    x[j] = centerX + px;
    z[j] = centerZ + pz;
    maxRadius = Math.max(maxRadius, Math.hypot(px, pz));
  }
  return {
    x,
    z,
    length: rawLength,
    step: rawLength / count,
    count,
    maxRadius,
  };
}

/**
 * Loads the Cyprus-derived snake asset, frames it, and drives the exported
 * skeletal rig with an autonomous path-following crawl / raise / coil cycle.
 */
export class StaticSnake {
  readonly focusPoint = new THREE.Vector3();
  private readonly framingCenter = new THREE.Vector3();
  readonly root = new THREE.Group();
  readonly bounds = new THREE.Box3();
  private samplePoints: THREE.Vector3[] = [];
  private rig: SnakeRig | null = null;

  private readonly tempHead = new THREE.Vector3();
  private readonly tempVecA = new THREE.Vector3();
  private readonly tempVecB = new THREE.Vector3();
  private readonly tempQuatA = new THREE.Quaternion();
  private readonly tempQuatB = new THREE.Quaternion();
  private readonly tempQuatDelta = new THREE.Quaternion();
  private readonly tempMatrix = new THREE.Matrix4();
  private readonly tempLocalMatrix = new THREE.Matrix4();
  private readonly tempParentInv = new THREE.Matrix4();
  private readonly tempTranslation = new THREE.Matrix4();
  private readonly tempScale = new THREE.Vector3(1, 1, 1);
  private readonly upWorld = new THREE.Vector3(0, 1, 0);
  private sampleX = 0;
  private sampleZ = 0;
  private crawlDistance = 0;
  private lastUpdateNow = 0;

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
    window.__slinkRigReady = false;
    window.__slinkStaticBounds = undefined;
    window.__slinkStaticFocus = undefined;
    window.__slinkStaticScreenBounds = undefined;
    window.__slinkMotion = undefined;
    window.__slinkHeadWorld = undefined;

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
    this.root.updateWorldMatrix(true, true);
    this.measure();
    this.collectSamplePoints();
    const leftEye = this.root.getObjectByName('EyeL');
    const rightEye = this.root.getObjectByName('EyeR');
    if (leftEye && rightEye) {
      const leftCenter = new THREE.Box3().setFromObject(leftEye).getCenter(new THREE.Vector3());
      const rightCenter = new THREE.Box3().setFromObject(rightEye).getCenter(new THREE.Vector3());
      this.focusPoint.copy(leftCenter).add(rightCenter).multiplyScalar(0.5);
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

    const makeRigBone = (bone: THREE.Bone): RigBone => {
      const restWorldQuat = new THREE.Quaternion();
      bone.getWorldQuaternion(restWorldQuat);
      const inverseWorld = restWorldQuat.clone().invert();
      const restDir = new THREE.Vector3(0, 1, 0).applyQuaternion(restWorldQuat).normalize();
      const bendWorld = new THREE.Vector3().crossVectors(restDir, this.upWorld);
      if (bendWorld.lengthSq() < 0.04) bendWorld.set(0, 0, 1);
      bendWorld.normalize();
      const restWorldMatrix = bone.matrixWorld.clone();
      const restWorldPos = new THREE.Vector3().setFromMatrixPosition(restWorldMatrix);
      return {
        bone,
        restQuat: bone.quaternion.clone(),
        restScale: bone.scale.clone(),
        localUp: this.upWorld.clone().applyQuaternion(inverseWorld).normalize(),
        localBend: bendWorld.clone().applyQuaternion(inverseWorld).normalize(),
        restWorldMatrix,
        restWorldPos,
        restWorldQuat,
        restDir,
      };
    };

    const body = bodyEntries.map((entry) => makeRigBone(entry.bone));
    const head = makeRigBone(headBone);
    const jaw = jawBone ? makeRigBone(jawBone) : null;
    const tongue = tongueBone ? makeRigBone(tongueBone) : null;

    const restDist = [0];
    for (let k = 1; k < body.length; k++) {
      restDist.push(
        restDist[k - 1] + body[k].restWorldPos.distanceTo(body[k - 1].restWorldPos),
      );
    }
    const totalLength = restDist[restDist.length - 1];
    const coilPositions = body.slice(5).map((part) => part.restWorldPos.y);
    const groundY = coilPositions.reduce((sum, value) => sum + value, 0) / Math.max(coilPositions.length, 1);
    const neckMask = [1, 1, 1, 0.75, 0.4, 0.15];
    const neckElev = body.map((part, index) =>
      index < neckMask.length
        ? Math.max(0, part.restWorldPos.y - groundY) * neckMask[index]
        : 0,
    );

    const center = this.bounds.getCenter(new THREE.Vector3());
    const pathCrawl = buildLoopPath(4.1, 5, 0.5, 0.74, totalLength * 1.22, center.x, center.z);
    const pathCoil = buildLoopPath(2.9, 8, 0.65, 0.88, totalLength * 1.08, center.x, center.z);
    const pathRadius = Math.max(pathCrawl.maxRadius, pathCoil.maxRadius) + 0.35;
    const rootBone = body[Math.floor(body.length / 2)].bone;
    const rootParentMatrix = (rootBone.parent ?? this.root).matrixWorld.clone();

    this.rig = {
      body,
      head,
      jaw,
      tongue,
      rootIndex: Math.floor(body.length / 2),
      rootParentMatrix,
      restDist,
      totalLength,
      groundY,
      neckElev,
      headHoriz: Math.hypot(head.restDir.x, head.restDir.z) || 1,
      headVert: head.restDir.y,
      headOffsetRest: this.focusPoint.clone().sub(head.restWorldPos),
      pathCrawl,
      pathCoil,
      pathRadius,
      targetPos: body.map(() => new THREE.Vector3()),
      targetDir: body.map(() => new THREE.Vector3()),
      targetWorld: body.map(() => new THREE.Matrix4()),
    };
    window.__slinkRigReady = true;
  }

  private applyBoneDelta(data: RigBone, upAngle: number, bendAngle: number): void {
    this.tempQuatA.setFromAxisAngle(data.localUp, upAngle);
    this.tempQuatB.setFromAxisAngle(data.localBend, bendAngle);
    this.tempQuatDelta.copy(this.tempQuatA).multiply(this.tempQuatB);
    data.bone.quaternion.copy(data.restQuat).multiply(this.tempQuatDelta);
  }

  private samplePath(table: PathTable, arc: number): void {
    let u = arc % table.length;
    if (u < 0) u += table.length;
    const f = u / table.step;
    const i0 = Math.floor(f) % table.count;
    const i1 = (i0 + 1) % table.count;
    const frac = f - Math.floor(f);
    this.sampleX = table.x[i0] + (table.x[i1] - table.x[i0]) * frac;
    this.sampleZ = table.z[i0] + (table.z[i1] - table.z[i0]) * frac;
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

  /** Advance the autonomous path-following crawl / raise / coil motion. */
  update(now: number): void {
    const rig = this.rig;
    if (!rig) return;
    const time = now;
    const dt = this.lastUpdateNow > 0
      ? Math.min(Math.max(now - this.lastUpdateNow, 0), 0.05)
      : 0;
    this.lastUpdateNow = now;

    const cycle = 24;
    const phase = ((time + 2) % cycle + cycle) % cycle;
    const raiseW = smoothWindow(phase, 8.5, 14.5, 1.3);
    const coilW = smoothWindow(phase, 14.0, 20.5, 1.3);
    const crawlW = Math.max(0, Math.min(1, 1 - raiseW - coilW));
    const headRaise = Math.min(1.05, 0.10 * crawlW + 1.0 * raiseW + 0.32 * coilW);

    // Head advances along the loop; every body joint follows the same path at
    // its rest arc-length offset behind the head (true path following).
    this.crawlDistance += dt * 0.95 * crawlW;
    const s = this.crawlDistance;
    for (let k = 0; k < rig.body.length; k++) {
      const arc = s - rig.restDist[k];
      this.samplePath(rig.pathCrawl, arc);
      const crawlX = this.sampleX;
      const crawlZ = this.sampleZ;
      this.samplePath(rig.pathCoil, arc);
      const coilX = this.sampleX;
      const coilZ = this.sampleZ;
      rig.targetPos[k].set(
        crawlX + (coilX - crawlX) * coilW,
        rig.groundY + headRaise * rig.neckElev[k],
        crawlZ + (coilZ - crawlZ) * coilW,
      );
    }

    for (let k = 0; k < rig.body.length; k++) {
      if (k < rig.body.length - 1) {
        rig.targetDir[k].subVectors(rig.targetPos[k + 1], rig.targetPos[k]);
      } else {
        rig.targetDir[k].subVectors(rig.targetPos[k], rig.targetPos[k - 1]);
      }
      if (rig.targetDir[k].lengthSq() < 1e-8) rig.targetDir[k].set(0, 0, 1);
      rig.targetDir[k].normalize();
    }

    for (let k = 0; k < rig.body.length; k++) {
      const part = rig.body[k];
      this.tempQuatDelta.setFromUnitVectors(part.restDir, rig.targetDir[k]);
      this.tempMatrix.compose(rig.targetPos[k], this.tempQuatDelta, this.tempScale);
      this.tempTranslation.makeTranslation(
        -part.restWorldPos.x,
        -part.restWorldPos.y,
        -part.restWorldPos.z,
      );
      this.tempMatrix.multiply(this.tempTranslation);
      this.tempMatrix.multiply(part.restWorldMatrix);
      rig.targetWorld[k].copy(this.tempMatrix);
    }

    // Set local transforms in parent-before-child order on the two branches
    // that meet at the spine root.
    const setLocalFromWorld = (bone: THREE.Bone, parentWorld: THREE.Matrix4, world: THREE.Matrix4) => {
      this.tempParentInv.copy(parentWorld).invert();
      this.tempLocalMatrix.copy(this.tempParentInv).multiply(world);
      this.tempLocalMatrix.decompose(bone.position, bone.quaternion, bone.scale);
    };
    const rootIndex = rig.rootIndex;
    const order: number[] = [rootIndex];
    for (let k = rootIndex - 1; k >= 0; k--) order.push(k);
    for (let k = rootIndex + 1; k < rig.body.length; k++) order.push(k);
    for (const k of order) {
      const bone = rig.body[k].bone;
      if (k === rootIndex) {
        setLocalFromWorld(bone, rig.rootParentMatrix, rig.targetWorld[k]);
      } else {
        const parentIndex = k < rootIndex ? k + 1 : k - 1;
        setLocalFromWorld(bone, rig.targetWorld[parentIndex], rig.targetWorld[k]);
      }
    }

    // Head bone extends forward from the neck base along the path tangent,
    // scaling the rest elevation profile with headRaise for natural lifting.
    const forward = this.tempVecA.subVectors(rig.targetPos[0], rig.targetPos[1]);
    forward.y = 0;
    if (forward.lengthSq() < 1e-8) forward.set(0, 0, 1);
    forward.normalize();

    let headYaw = 0.055 * Math.sin(time * 0.30) + 0.018 * noise1(time * 0.19 + 2.1);
    headYaw += raiseW * (
      0.30 * Math.sin(time * 0.70 + 0.4) +
      0.08 * noise1(time * 0.34 + 1.2)
    );
    headYaw += coilW * 0.12 * Math.sin(time * 0.50 + 1.5);
    headYaw += crawlW * 0.07 * Math.sin(time * 1.50);
    this.tempQuatA.setFromAxisAngle(this.upWorld, headYaw);
    forward.applyQuaternion(this.tempQuatA);

    let headPitch = 0.045 * Math.sin(time * 0.45 + 0.8) + 0.020 * noise1(time * 0.23 + 6.2);
    headPitch += raiseW * (0.060 * Math.sin(time * 0.85 + 0.3) - 0.035);
    headPitch += coilW * 0.035 * Math.sin(time * 0.60 + 2.2);
    const headDir = this.tempVecB.set(
      forward.x * rig.headHoriz,
      rig.headVert * headRaise,
      forward.z * rig.headHoriz,
    );
    const sideAxis = this.tempVecA.crossVectors(forward, this.upWorld);
    if (sideAxis.lengthSq() > 1e-6) {
      sideAxis.normalize();
      this.tempQuatB.setFromAxisAngle(sideAxis, headPitch);
      headDir.applyQuaternion(this.tempQuatB);
    }
    if (headDir.lengthSq() < 1e-8) headDir.set(0, 0, 1);
    headDir.normalize();

    this.tempQuatDelta.setFromUnitVectors(rig.head.restDir, headDir);
    this.tempMatrix.compose(rig.targetPos[0], this.tempQuatDelta, this.tempScale);
    this.tempTranslation.makeTranslation(
      -rig.head.restWorldPos.x,
      -rig.head.restWorldPos.y,
      -rig.head.restWorldPos.z,
    );
    this.tempMatrix.multiply(this.tempTranslation);
    this.tempMatrix.multiply(rig.head.restWorldMatrix);
    setLocalFromWorld(rig.head.bone, rig.targetWorld[0], this.tempMatrix);

    // Jaw and tongue keep local articulation on top of the retargeted head.
    const tongueExt = this.tongueExtension(time);
    if (rig.jaw) {
      const jaw =
        0.018 * Math.sin(time * 0.76 + 0.6) +
        0.010 * noise1(time * 0.34 + 3.4) +
        0.016 * tongueExt +
        0.020 * raiseW * Math.sin(time * 0.90 + 0.8);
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

    // Focus follows the transformed eye position analytically.
    this.tempHead.copy(rig.headOffsetRest).applyQuaternion(this.tempQuatDelta).add(rig.targetPos[0]);
    this.focusPoint.copy(this.tempHead);
    window.__slinkHeadWorld = {
      x: this.focusPoint.x,
      y: this.focusPoint.y,
      z: this.focusPoint.z,
    };
    window.__slinkMotion = {
      crawl: crawlW,
      raise: raiseW,
      coil: coilW,
      pathX: rig.targetPos[0].x,
      pathZ: rig.targetPos[0].z,
    };
  }

  /** Reframe the whole model and its crawl path using a safe bounding sphere. */
  fitCamera(): void {
    if (this.root.children.length === 0) return;
    const center = this.bounds.getCenter(this.framingCenter);
    let radiusSq = 0;
    for (const sample of this.samplePoints) {
      radiusSq = Math.max(radiusSq, sample.distanceToSquared(center));
    }
    let radius = Math.sqrt(radiusSq) || 1;
    if (this.rig) {
      const groundOffset = Math.max(0, center.y - this.rig.groundY);
      const pathRadius = Math.hypot(this.rig.pathRadius, groundOffset);
      radius = Math.max(radius, pathRadius);
    }
    const elevation = THREE.MathUtils.degToRad(16);
    const yaw = THREE.MathUtils.degToRad(30);
    const viewDir = new THREE.Vector3(
      Math.sin(yaw) * Math.cos(elevation),
      Math.sin(elevation),
      Math.cos(yaw) * Math.cos(elevation),
    );
    const verticalFov = THREE.MathUtils.degToRad(this.camera.fov);
    const aspect = Math.max(this.camera.aspect, 0.1);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov * 0.5) * aspect);
    const halfFov = Math.min(verticalFov, horizontalFov) * 0.5;
    const distance = (radius / Math.sin(halfFov)) * 1.04;

    this.placeCamera(center, viewDir, distance, radius * 2);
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
