import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

declare global {
  interface Window {
    __slinkStaticReady?: boolean;
    __slinkStaticBounds?: { x: number; y: number; z: number };
    __slinkStaticFocus?: { x: number; y: number; z: number };
    __slinkStaticScreenBounds?: { left: number; top: number; right: number; bottom: number };
    __slinkBokehFocusDistance?: number;
  }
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
