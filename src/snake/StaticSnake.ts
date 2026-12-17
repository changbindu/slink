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
    center.y -= size.y * 0.3;
    const elevation = THREE.MathUtils.degToRad(20);
    const yaw = THREE.MathUtils.degToRad(38);
    const verticalProjected =
      size.x * Math.sin(yaw) * Math.sin(elevation) +
      size.y * Math.cos(elevation) +
      size.z * Math.cos(yaw) * Math.sin(elevation);
    const verticalFov = THREE.MathUtils.degToRad(this.camera.fov);
    const aspect = Math.max(this.camera.aspect, 0.1);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
    const horizontalProjected = size.x * Math.cos(yaw) + size.z * Math.sin(yaw);
    const fitWidth = horizontalProjected / (2 * Math.tan(horizontalFov / 2));
    const fitHeight = verticalProjected / (2 * Math.tan(verticalFov / 2));
    const distance = Math.max(fitWidth, fitHeight) * 1.2;

    this.camera.position.set(
      center.x + Math.sin(yaw) * Math.cos(elevation) * distance,
      center.y + Math.sin(elevation) * distance,
      center.z + Math.cos(yaw) * Math.cos(elevation) * distance,
    );
    this.camera.near = Math.max(0.03, distance / 300);
    this.camera.far = distance * 5 + size.length();
    this.camera.lookAt(center);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
    this.updateScreenBounds();
  }

  private updateScreenBounds(): void {
    const min = this.bounds.min;
    const max = this.bounds.max;
    const point = new THREE.Vector3();
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;

    for (const x of [min.x, max.x]) {
      for (const y of [min.y, max.y]) {
        for (const z of [min.z, max.z]) {
          point.set(x, y, z).project(this.camera);
          const sx = (point.x + 1) * 0.5 * window.innerWidth;
          const sy = (1 - point.y) * 0.5 * window.innerHeight;
          left = Math.min(left, sx);
          top = Math.min(top, sy);
          right = Math.max(right, sx);
          bottom = Math.max(bottom, sy);
        }
      }
    }

    window.__slinkStaticScreenBounds = { left, top, right, bottom };
  }
}
