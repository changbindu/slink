import * as THREE from 'three';
import { sceneConfig } from '../config/sceneConfig';

/**
 * Owns the renderer, scene, camera, environment and ground.
 */
export class SceneManager {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  constructor(canvasContainer: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, sceneConfig.maxPixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    canvasContainer.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(sceneConfig.backgroundColor);
    this.scene.fog = new THREE.FogExp2(sceneConfig.backgroundColor, 0.004);

    this.camera = new THREE.PerspectiveCamera(
      sceneConfig.fov,
      window.innerWidth / window.innerHeight,
      0.1,
      120,
    );
    this.camera.position.set(...sceneConfig.cameraPosition);

    // Dark studio IBL with a few narrow softboxes for restrained scale highlights.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(this.buildEnvScene(), 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.5;
    pmrem.dispose();

    this.buildGround();
    window.addEventListener('resize', () => this.onResize());
  }

  /** Dark studio environment with softbox emitters for IBL. */
  private buildEnvScene(): THREE.Scene {
    const env = new THREE.Scene();
    env.background = new THREE.Color(0x0a0a0c);

    const box = (w: number, h: number, x: number, y: number, z: number, r: number, g: number, b: number) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(r, g, b) }),
      );
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      env.add(m);
    };

    box(9, 6, 0, 8, 2, 6.0, 5.4, 4.4); // big warm key softbox overhead
    box(5, 2.5, -7, 2.5, 4, 3.0, 1.7, 0.7); // warm amber strip, left
    box(6, 2, 5, 4, -6, 1.2, 1.6, 3.0); // cool blue rim, back right
    box(3, 3, 3, 2, 7, 3.5, 3.3, 3.0); // small white front fill
    return env;
  }

  private buildGround(): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshStandardMaterial({
        color: 0x08090c,
        roughness: 0.72,
        metalness: 0.02,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = sceneConfig.groundY;
    ground.receiveShadow = true;
    this.scene.add(ground);

  }

  private onResize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, sceneConfig.maxPixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
