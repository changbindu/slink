import * as THREE from 'three';
import { snakeConfig } from '../config/snakeConfig';
import { sceneConfig } from '../config/sceneConfig';
import { smoothstep, TAU } from '../utils/MathUtils';
import { noise1 } from '../utils/Noise';
import type { ParticleBody } from '../physics/XPBDSolver';
import { DistanceConstraint, BendingConstraint } from '../physics/DistanceConstraint';
import { CollisionConstraint } from '../physics/CollisionConstraint';
import type { MotionDirective } from '../behavior/BehaviorController';

/**
 * Hybrid body dynamics: Verlet integration + XPBD constraints
 * (distance, bending, posture targets, ground collision) + a traveling
 * undulation wave. The head particle is pinned by the HeadController.
 */
export class SnakeDynamics {
  readonly body: ParticleBody;
  private distanceC: DistanceConstraint;
  private bendingC: BendingConstraint;
  private collisionC = new CollisionConstraint();
  private restSpacing: number;

  private phase = Math.random() * TAU;
  private nodePhase: Float32Array;
  private posture: THREE.Vector3[] = [];
  private sideDir = new THREE.Vector3(0, 0, 1);
  private tmpV = new THREE.Vector3();
  private tmpAnchor = new THREE.Vector3();
  private tmpCtrl = new THREE.Vector3();
  private tmpA2 = new THREE.Vector3();
  private tmpB2 = new THREE.Vector3();
  private frontCount: number;

  constructor() {
    const n = snakeConfig.nodeCount;
    this.restSpacing = snakeConfig.bodyLength / (n - 1);
    this.frontCount = Math.max(8, Math.floor(n * 0.34));

    const pos: THREE.Vector3[] = [];
    const prev: THREE.Vector3[] = [];
    const invMass: number[] = [];
    for (let i = 0; i < n; i++) {
      // Initial straight pose along +X.
      const p = new THREE.Vector3(-i * this.restSpacing * 0.35, snakeConfig.radiusAt(i / (n - 1)) * 0.55, 0);
      pos.push(p.clone());
      prev.push(p.clone());
      invMass.push(i === 0 ? 0 : 1); // head particle is pinned
      this.posture.push(new THREE.Vector3());
    }
    this.body = { count: n, pos, prev, invMass };

    this.distanceC = new DistanceConstraint(this.restSpacing);
    this.bendingC = new BendingConstraint(this.restSpacing);

    // Per-node phase jitter so the wave never looks mechanical.
    this.nodePhase = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.nodePhase[i] = noise1(i * 0.37) * 0.6;
    }
  }

  /** Set the lateral direction used for posture S-curves and undulation. */
  setSide(dir: THREE.Vector3): void {
    this.sideDir.copy(dir);
  }

  /** One fixed simulation step. headPos is the pinned effective head position. */
  step(h: number, dir: MotionDirective, headPos: THREE.Vector3): void {
    const { pos, prev, count } = this.body;
    const dampFactor = 1 - snakeConfig.linearDamping * h * 60;
    this.phase += h * dir.undulationFreq * TAU;

    // --- Integrate (Verlet) ---
    for (let i = 1; i < count; i++) {
      const s = i / (count - 1);
      const p = pos[i];
      const pv = prev[i];

      const vx = (p.x - pv.x) * dampFactor;
      const vy = (p.y - pv.y) * dampFactor;
      const vz = (p.z - pv.z) * dampFactor;
      pv.copy(p);

      // Gravity.
      let ax = 0;
      let ay = snakeConfig.gravity;
      let az = 0;

      // Traveling undulation wave, lateral. Envelope: stable near the head,
      // strongest mid-body/tail. Low-frequency noise keeps it organic.
      const env = smoothstep((s - 0.15) / 0.45);
      const arg = this.phase * 0.16 + s * snakeConfig.bodyLength * 0.85 + this.nodePhase[i];
      const wave = Math.sin(this.phase - s * snakeConfig.bodyLength * 2.4 + this.nodePhase[i] + noise1(arg * 0.5) * 0.7);
      const amp = dir.undulationAmp * env * (1 + 0.3 * noise1(this.phase * 0.1 + i));
      // Positional amplitude converted to an equivalent acceleration for Verlet.
      const latA = wave * amp / (h * h);
      ax += this.sideDir.x * latA;
      az += this.sideDir.z * latA;

      // Low-frequency vertical swell.
      ay += Math.sin(this.phase * 0.31 + s * 5.0) * 0.25 * env;

      p.x += vx + ax * h * h;
      p.y += vy + ay * h * h;
      p.z += vz + az * h * h;
    }
    pos[0].copy(headPos);
    prev[0].copy(headPos);

    // --- Posture targets (raise + S-coil), computed from the actual head pose ---
    this.computePosture(dir);

    // --- XPBD solve ---
    const iter = snakeConfig.constraintIterations;
    const bend = snakeConfig.bendingStiffness * (0.35 + 0.65 * dir.bendSoft);
    for (let it = 0; it < iter; it++) {
      this.distanceC.solve(this.body, snakeConfig.distanceStiffness);
      this.bendingC.solve(this.body, bend);
      this.solvePosture(dir);
      this.collisionC.solve(this.body, 1);
    }
  }

  private computePosture(dir: MotionDirective): void {
    const { pos, count } = this.body;
    const front = this.frontCount;
    // Anchor = a mid-front node, resting near the ground.
    this.tmpAnchor.copy(pos[Math.min(front, count - 1)]);
    const floor = sceneConfig.groundY + snakeConfig.radiusAt(front / (count - 1)) * 0.55;
    if (this.tmpAnchor.y < floor) this.tmpAnchor.y = floor;
    const head = pos[0];

    // Quadratic Bezier arch: ground anchor -> raised control -> head.
    // This gives a smooth neck arch instead of a straight (folding) line.
    this.tmpCtrl.addVectors(this.tmpAnchor, head).multiplyScalar(0.5);
    this.tmpCtrl.y += head.y * 0.35 + 0.2;
    // S-bow of the coil bends the arch sideways at its middle.
    const bow = dir.coilAmount * 1.2;
    this.tmpCtrl.x += this.sideDir.x * bow;
    this.tmpCtrl.z += this.sideDir.z * bow;

    for (let i = 1; i <= front; i++) {
      const u = 1 - i / front; // 1 at the head, 0 at the anchor
      const iu = 1 - u;
      const p = this.posture[i];
      // B(u) = (1-u)^2 A + 2(1-u)u C + u^2 H
      this.tmpA2.copy(this.tmpAnchor).multiplyScalar(iu * iu);
      this.tmpB2.copy(this.tmpCtrl).multiplyScalar(2 * iu * u);
      p.copy(head).multiplyScalar(u * u).add(this.tmpA2).add(this.tmpB2);
      // Keep above ground.
      const fl = sceneConfig.groundY + snakeConfig.radiusAt(i / (count - 1)) * 0.55;
      if (p.y < fl) p.y = fl;
    }
  }

  private solvePosture(dir: MotionDirective): void {
    if (dir.postureStiffness <= 0.001) return;
    const { pos, invMass } = this.body;
    const front = this.frontCount;
    const k = dir.postureStiffness;
    for (let i = 1; i <= front; i++) {
      if (invMass[i] === 0) continue;
      // Weight concentrated toward the head so the back of the neck stays free.
      const u = 1 - i / front;
      const w = (u * u * 0.85 + 0.15);
      const p = pos[i];
      const t = this.posture[i];
      // Reuse tmp vector without allocating.
      this.tmpV.subVectors(t, p).multiplyScalar(k * w * invMass[i]);
      p.add(this.tmpV);
    }
  }
}
