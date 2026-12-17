import * as THREE from 'three';

/**
 * Forked tongue with a flick timeline: quick extend, wiggle, retract.
 */
export class TongueController {
  readonly group = new THREE.Group();

  private t = -1; // <0 idle
  private duration = 0.75;
  private seed = Math.random() * 10;

  constructor(material: THREE.Material) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.42, 8), material);
    stem.rotation.x = Math.PI / 2;
    stem.position.z = 0.21;
    this.group.add(stem);

    const forkGeo = new THREE.CylinderGeometry(0.016, 0.024, 0.24, 6);
    const forkL = new THREE.Mesh(forkGeo, material);
    forkL.rotation.x = Math.PI / 2;
    forkL.rotation.z = 0.28;
    forkL.position.set(-0.05, 0, 0.52);
    const forkR = new THREE.Mesh(forkGeo, material);
    forkR.rotation.x = Math.PI / 2;
    forkR.rotation.z = -0.28;
    forkR.position.set(0.05, 0, 0.52);
    this.group.add(forkL, forkR);

    // Name the forks so we can animate their spread.
    forkL.name = 'forkL';
    forkR.name = 'forkR';

    this.group.visible = false;
    this.group.scale.set(0.001, 0.001, 0.001);
  }

  trigger(): void {
    this.t = 0;
    this.duration = 0.6 + Math.random() * 0.35;
    this.seed = Math.random() * 100;
  }

  update(dt: number, now: number): void {
    if (this.t < 0) {
      this.group.visible = false;
      return;
    }
    this.t += dt;
    const p = this.t / this.duration;
    if (p >= 1) {
      this.t = -1;
      this.group.visible = false;
      return;
    }

    // Snap out, hold with wiggle, snap back.
    const extend = p < 0.25 ? p / 0.25 : 1 - Math.pow((p - 0.25) / 0.75, 2);
    const wiggle = Math.sin(now * 34 + this.seed) * 0.16 * extend;

    this.group.visible = true;
    this.group.scale.set(1, 1, Math.max(extend, 0.001));
    this.group.rotation.z = wiggle;
    this.group.rotation.y = Math.sin(now * 27 + this.seed * 2) * 0.08 * extend;

    const spread = 0.28 + extend * 0.25;
    const fl = this.group.getObjectByName('forkL');
    const fr = this.group.getObjectByName('forkR');
    if (fl) fl.rotation.z = spread;
    if (fr) fr.rotation.z = -spread;
  }
}
