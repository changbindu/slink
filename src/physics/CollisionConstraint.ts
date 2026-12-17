import { sceneConfig } from '../config/sceneConfig';
import { snakeConfig } from '../config/snakeConfig';
import type { ParticleBody, Constraint } from './XPBDSolver';

/**
 * Ground collision: keeps body nodes above the floor with respect to their
 * local radius so the tube never visibly sinks through the ground plane.
 */
export class CollisionConstraint implements Constraint {
  solve(body: ParticleBody, _stiffness: number): void {
    const { pos, count } = body;
    for (let i = 0; i < count; i++) {
      const s = i / (count - 1);
      const floor = sceneConfig.groundY + snakeConfig.radiusAt(s) * 0.55;
      if (pos[i].y < floor) {
        pos[i].y = floor;
      }
      // Soft arena containment: nodes fold back in instead of leaving the stage.
      const rad = Math.hypot(pos[i].x, pos[i].z);
      const maxR = sceneConfig.arenaRadius;
      if (rad > maxR) {
        const k = maxR / rad;
        pos[i].x *= k;
        pos[i].z *= k;
      }
    }
  }
}
