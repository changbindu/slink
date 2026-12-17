import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { sceneConfig } from '../config/sceneConfig';
import type { CameraController } from './CameraController';

/**
 * Cinematic post stack: render -> bloom -> bokeh (macro DOF) -> output.
 * Bokeh quality degrades automatically if the frame rate stays low.
 */
export class PostProcessing {
  readonly composer: EffectComposer;
  private bokeh: BokehPass;
  private frames = 0;
  private fpsTimer = 0;
  private degraded = false;

  constructor(
    scene: THREE.Scene,
    cameraController: CameraController,
    renderer: THREE.WebGLRenderer,
  ) {
    const camera = cameraController.camera;
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));

    const bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      sceneConfig.bloomStrength,
      sceneConfig.bloomRadius,
      sceneConfig.bloomThreshold,
    );
    this.composer.addPass(bloom);

    this.bokeh = new BokehPass(scene, camera, {
      focus: sceneConfig.focusDistance,
      aperture: sceneConfig.aperture,
      maxblur: sceneConfig.maxblur,
    });
    this.composer.addPass(this.bokeh);

    this.composer.addPass(new OutputPass());

    window.addEventListener('resize', () => {
      this.composer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  /** Update dynamic DOF focus from the camera controller. */
  update(dt: number, cameraController: CameraController): void {
    const uniforms = (this.bokeh as unknown as {
      materialBokeh: { uniforms: Record<string, { value: number }> };
    }).materialBokeh.uniforms;
    if (uniforms) {
      uniforms['focus'].value += (cameraController.focusDistance - uniforms['focus'].value) * Math.min(dt * 6, 1);
      uniforms['aperture'].value = this.degraded ? 0 : sceneConfig.aperture;
    }

    // Quality watchdog: if we keep missing 40 FPS, drop bokeh after 4s.
    this.fpsTimer += dt;
    this.frames++;
    if (this.fpsTimer > 4) {
      const fps = this.frames / this.fpsTimer;
      if (!this.degraded && fps < 40) {
        this.degraded = true;
      }
      this.fpsTimer = 0;
      this.frames = 0;
    }
  }

  render(): void {
    this.composer.render();
  }
}
