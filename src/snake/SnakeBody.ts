import * as THREE from 'three';
import { snakeConfig } from '../config/snakeConfig';
import { SnakeGeometry } from './SnakeGeometry';
import type { MaterialFactory } from '../rendering/MaterialFactory';

/**
 * The rendered body: a continuous tube rebuilt every frame from the
 * simulated centerline via a Catmull-Rom curve.
 */
export class SnakeBody {
  readonly mesh: THREE.Mesh;
  private geo: SnakeGeometry;
  private curve: THREE.CatmullRomCurve3;
  private samples: THREE.Vector3[] = [];
  private radii: number[] = [];

  constructor(mats: MaterialFactory) {
    this.geo = new SnakeGeometry(snakeConfig.renderSamples, snakeConfig.radialSegments);
    this.mesh = new THREE.Mesh(this.geo.geometry, mats.bodyMaterial);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;

    const nodes: THREE.Vector3[] = [];
    for (let i = 0; i < snakeConfig.nodeCount; i++) {
      nodes.push(new THREE.Vector3(-i * 0.1, 0.2, 0));
    }
    this.curve = new THREE.CatmullRomCurve3(nodes, false, 'centripetal', 0.5);

    for (let i = 0; i < snakeConfig.renderSamples; i++) {
      this.samples.push(new THREE.Vector3());
    }
    for (let i = 0; i < snakeConfig.renderSamples; i++) {
      const s = i / (snakeConfig.renderSamples - 1);
      this.radii.push(snakeConfig.radiusAt(s));
    }
  }

  /** Rebuild the tube from the current body nodes (allocation-free). */
  update(nodes: THREE.Vector3[]): void {
    this.curve.points = nodes;
    const n = this.samples.length;
    for (let i = 0; i < n; i++) {
      this.curve.getPoint(i / (n - 1), this.samples[i]);
    }
    this.geo.update(this.samples, this.radii);
  }
}
