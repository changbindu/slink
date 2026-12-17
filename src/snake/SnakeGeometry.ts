import * as THREE from 'three';

/**
 * Continuous tube mesh built along a smoothed centerline using
 * Parallel Transport Frames (prevents cross-section twisting).
 * All buffers are pre-allocated once; per-frame updates write in place.
 */
export class SnakeGeometry {
  readonly geometry: THREE.BufferGeometry;
  readonly samples: number;
  readonly radial: number;

  private positions: Float32Array;
  private normals: Float32Array;
  private tangents: THREE.Vector3[] = [];
  private normalsPT: THREE.Vector3[] = [];
  private binormals: THREE.Vector3[] = [];
  private tmpQ = new THREE.Quaternion();
  private tmpA = new THREE.Vector3();

  constructor(samples: number, radial: number) {
    this.samples = samples;
    this.radial = radial;

    const vertCount = samples * radial;
    this.positions = new Float32Array(vertCount * 3);
    this.normals = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    for (let i = 0; i < samples; i++) {
      this.tangents.push(new THREE.Vector3(1, 0, 0));
      this.normalsPT.push(new THREE.Vector3(0, 1, 0));
      this.binormals.push(new THREE.Vector3(0, 0, 1));
      for (let j = 0; j < radial; j++) {
        uvs[(i * radial + j) * 2] = j / radial;
        uvs[(i * radial + j) * 2 + 1] = i / (samples - 1);
      }
      if (i < samples - 1) {
        for (let j = 0; j < radial; j++) {
          const a = i * radial + j;
          const b = i * radial + ((j + 1) % radial);
          const c = (i + 1) * radial + j;
          const d = (i + 1) * radial + ((j + 1) % radial);
          // Winding chosen so face normals point outward (n = binormal x tangent).
          indices.push(a, b, c, b, d, c);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(this.normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    this.geometry = geo;
  }

  /**
   * Rebuild the tube from centerline points (pre-smoothed) and radii.
   * Writes vertex data in place; no allocation.
   */
  update(points: THREE.Vector3[], radii: number[]): void {
    const n = this.samples;
    const radial = this.radial;

    // Tangents (central difference, clamped at ends).
    for (let i = 0; i < n; i++) {
      const p0 = points[Math.max(i - 1, 0)];
      const p1 = points[Math.min(i + 1, n - 1)];
      this.tangents[i].subVectors(p1, p0);
      if (this.tangents[i].lengthSq() < 1e-10) this.tangents[i].set(1, 0, 0);
      this.tangents[i].normalize();
    }

    // Parallel transport the normal along the curve.
    const t0 = this.tangents[0];
    const n0 = this.normalsPT[0];
    n0.set(0, 1, 0).addScaledVector(t0, -t0.y);
    if (n0.lengthSq() < 1e-6) n0.set(0, 0, 1);
    n0.normalize();

    for (let i = 1; i < n; i++) {
      const prevT = this.tangents[i - 1];
      const curT = this.tangents[i];
      this.tmpA.crossVectors(prevT, curT);
      const axisLen = this.tmpA.length();
      const prevN = this.normalsPT[i - 1];
      const curN = this.normalsPT[i];
      curN.copy(prevN);
      if (axisLen > 1e-8) {
        this.tmpA.multiplyScalar(1 / axisLen);
        const angle = Math.acos(Math.min(1, Math.max(-1, prevT.dot(curT))));
        this.tmpQ.setFromAxisAngle(this.tmpA, angle);
        curN.applyQuaternion(this.tmpQ);
      }
      // Re-orthogonalize against the current tangent (rotation-free frame).
      curN.addScaledVector(curT, -curN.dot(curT)).normalize();
    }

    // Write ring vertices.
    const pos = this.positions;
    const nor = this.normals;
    for (let i = 0; i < n; i++) {
      const p = points[i];
      const t = this.tangents[i];
      const nv = this.normalsPT[i];
      const b = this.binormals[i].crossVectors(t, nv);
      const r = radii[i];
      const base = i * radial * 3;
      for (let j = 0; j < radial; j++) {
        const th = (j / radial) * Math.PI * 2;
        const cos = Math.cos(th);
        const sin = Math.sin(th);
        const nx = nv.x * cos + b.x * sin;
        const ny = nv.y * cos + b.y * sin;
        const nz = nv.z * cos + b.z * sin;
        const o = base + j * 3;
        pos[o] = p.x + nx * r;
        pos[o + 1] = p.y + ny * r;
        pos[o + 2] = p.z + nz * r;
        nor[o] = nx;
        nor[o + 1] = ny;
        nor[o + 2] = nz;
      }
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.needsUpdate = true;
    this.geometry.computeBoundingSphere();
  }
}
